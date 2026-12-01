<?php

declare(strict_types=1);

namespace App\Services;

use PDO;

/**
 * Game Access Code Validation Service protected by a CircuitBreaker.
 *
 * Performs:
 *  1. Local syntactic validation (format, length, disallowed prefixes).
 *  2. Simulated upstream publisher/DRM verification wrapped in CircuitBreaker
 *     so upstream outages fast-fail and trigger chunk retries / compensations.
 */
final class CodeValidationService
{
    private CircuitBreaker $breaker;

    public function __construct(private readonly PDO $pdo)
    {
        $this->breaker = new CircuitBreaker($pdo, 'code_validation_service');
    }

    public function circuitBreaker(): CircuitBreaker
    {
        return $this->breaker;
    }

    /**
     * Validates a single key. Returns ['valid' => bool, 'reason' => ?string].
     *
     * Throws CircuitOpenException or TransientValidationException when the
     * upstream validation gateway is degraded/unavailable (retriable!).
     */
    public function validateKey(string $code): array
    {
        $normalized = strtoupper(trim($code));

        // 1. Permanent local format validation (does NOT trip circuit breaker)
        if (strlen($normalized) < 8 || strlen($normalized) > 64) {
            return ['valid' => false, 'reason' => 'Code length must be between 8 and 64 characters.'];
        }
        if (!preg_match('/^[A-Z0-9\-]+$/', $normalized)) {
            return ['valid' => false, 'reason' => 'Code contains invalid characters (use A-Z, 0-9, hyphens).'];
        }
        if (str_starts_with($normalized, 'INVALID-') || str_starts_with($normalized, 'REVOKED-')) {
            return ['valid' => false, 'reason' => 'Code rejected by publisher revocation list.'];
        }

        // 2. Upstream DRM/Publisher verification protected by Circuit Breaker
        return $this->breaker->execute(function () use ($normalized): array {
            $status = $this->breaker->getStatus();
            $mode   = $status['simulated_mode'] ?? 'healthy';

            if ($mode === 'outage') {
                throw new TransientValidationException(
                    'Upstream publisher key validation service is unreachable (503 Service Unavailable).'
                );
            }

            if ($mode === 'flaky' && random_int(1, 100) <= 45) {
                throw new TransientValidationException(
                    'Upstream publisher key validation timed out (simulated flaky network).'
                );
            }

            if (str_starts_with($normalized, 'TRANSIENT-') || str_starts_with($normalized, 'FAIL-')) {
                throw new TransientValidationException(
                    "Upstream validator returned transient 502 error for key prefix '{$normalized}'."
                );
            }

            return ['valid' => true, 'reason' => null];
        });
    }

    /**
     * Batch-validates keys for a CSV chunk (1 upstream health/breaker check per batch
     * plus per-key syntactic & revocation checks for high throughput).
     *
     * @param string[] $codes
     * @return array{valid_indices: int[], invalid: array<int, string>}
     */
    public function validateBatch(array $codes): array
    {
        // First check upstream gateway through CircuitBreaker once per batch
        $this->breaker->execute(function () use ($codes): bool {
            $status = $this->breaker->getStatus();
            $mode   = $status['simulated_mode'] ?? 'healthy';

            if ($mode === 'outage') {
                throw new TransientValidationException(
                    'Upstream publisher key validation service is unreachable (503 Service Unavailable).'
                );
            }

            if ($mode === 'flaky' && random_int(1, 100) <= 45) {
                throw new TransientValidationException(
                    'Upstream publisher key validation timed out (simulated flaky network).'
                );
            }

            foreach ($codes as $code) {
                $upper = strtoupper(trim($code));
                if (str_starts_with($upper, 'TRANSIENT-') || str_starts_with($upper, 'FAIL-')) {
                    throw new TransientValidationException(
                        "Upstream validator rejected batch with transient 502 on key '{$upper}'."
                    );
                }
            }

            return true;
        });

        $validIndices = [];
        $invalid      = [];

        foreach ($codes as $idx => $code) {
            $normalized = strtoupper(trim($code));
            if (strlen($normalized) < 8 || strlen($normalized) > 64) {
                $invalid[$idx] = 'Code length must be 8-64 characters';
            } elseif (!preg_match('/^[A-Z0-9\-]+$/', $normalized)) {
                $invalid[$idx] = 'Code contains invalid characters (only A-Z, 0-9, -)';
            } elseif (str_starts_with($normalized, 'INVALID-') || str_starts_with($normalized, 'REVOKED-')) {
                $invalid[$idx] = 'Code is on publisher revocation list';
            } else {
                $validIndices[] = $idx;
            }
        }

        return [
            'valid_indices' => $validIndices,
            'invalid'       => $invalid,
        ];
    }
}
