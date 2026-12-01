<?php

declare(strict_types=1);

namespace App\Services;

use PDO;
use Throwable;

/**
 * Shared PostgreSQL-backed Circuit Breaker (CLOSED -> OPEN -> HALF_OPEN -> CLOSED).
 *
 * Persisting state in PostgreSQL allows all parallel background workers and API
 * requests to observe the same breaker state without needing Redis.
 */
final class CircuitBreaker
{
    public function __construct(
        private readonly PDO $pdo,
        private readonly string $serviceName = 'code_validation_service'
    ) {
    }

    public function getStatus(): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT service_name, state, failure_count, success_count,
                    failure_threshold, recovery_timeout_seconds, simulated_mode,
                    last_failure_reason, opened_at, updated_at,
                    EXTRACT(EPOCH FROM (NOW() - COALESCE(opened_at, NOW())))::int AS seconds_since_open
             FROM circuit_breakers
             WHERE service_name = :name
             LIMIT 1'
        );
        $stmt->execute(['name' => $this->serviceName]);
        $row = $stmt->fetch();

        if (!$row) {
            return [
                'service_name'             => $this->serviceName,
                'state'                    => 'CLOSED',
                'failure_count'            => 0,
                'success_count'            => 0,
                'failure_threshold'        => 5,
                'recovery_timeout_seconds' => 25,
                'simulated_mode'           => 'healthy',
                'last_failure_reason'      => null,
                'opened_at'                => null,
                'updated_at'               => null,
                'seconds_until_half_open'  => 0,
            ];
        }

        $secondsUntilHalfOpen = 0;
        if ($row['state'] === 'OPEN' && $row['opened_at'] !== null) {
            $elapsed = max(0, (int)$row['seconds_since_open']);
            $secondsUntilHalfOpen = max(0, (int)$row['recovery_timeout_seconds'] - $elapsed);
        }

        return [
            'service_name'             => $row['service_name'],
            'state'                    => $row['state'],
            'failure_count'            => (int)$row['failure_count'],
            'success_count'            => (int)$row['success_count'],
            'failure_threshold'        => (int)$row['failure_threshold'],
            'recovery_timeout_seconds' => (int)$row['recovery_timeout_seconds'],
            'simulated_mode'           => $row['simulated_mode'],
            'last_failure_reason'      => $row['last_failure_reason'],
            'opened_at'                => $row['opened_at'],
            'updated_at'               => $row['updated_at'],
            'seconds_until_half_open'  => $secondsUntilHalfOpen,
        ];
    }

    /**
     * @template T
     * @param callable(): T $operation
     * @return T
     */
    public function execute(callable $operation): mixed
    {
        $status = $this->getStatus();

        if ($status['state'] === 'OPEN') {
            if ($status['seconds_until_half_open'] > 0) {
                throw new CircuitOpenException(
                    "Circuit breaker OPEN for '{$this->serviceName}'. Fast-failing; retry in {$status['seconds_until_half_open']}s."
                );
            }

            // Transition OPEN -> HALF_OPEN to allow a recovery probe
            $this->pdo->prepare(
                "UPDATE circuit_breakers
                 SET state = 'HALF_OPEN', updated_at = NOW()
                 WHERE service_name = :name AND state = 'OPEN'"
            )->execute(['name' => $this->serviceName]);
        }

        try {
            $result = $operation();
            $this->recordSuccess();
            return $result;
        } catch (TransientValidationException $e) {
            $this->recordFailure($e->getMessage());
            throw $e;
        }
    }

    public function recordSuccess(): void
    {
        $this->pdo->prepare(
            "UPDATE circuit_breakers
             SET state = 'CLOSED',
                 failure_count = 0,
                 success_count = success_count + 1,
                 opened_at = NULL,
                 last_failure_reason = NULL,
                 updated_at = NOW()
             WHERE service_name = :name"
        )->execute(['name' => $this->serviceName]);
    }

    public function recordFailure(string $reason): void
    {
        $this->pdo->prepare(
            "UPDATE circuit_breakers
             SET failure_count = failure_count + 1,
                 last_failure_reason = :reason,
                 state = CASE
                     WHEN state = 'HALF_OPEN' OR failure_count + 1 >= failure_threshold THEN 'OPEN'
                     ELSE 'CLOSED'
                 END,
                 opened_at = CASE
                     WHEN state = 'HALF_OPEN' OR failure_count + 1 >= failure_threshold THEN NOW()
                     ELSE opened_at
                 END,
                 updated_at = NOW()
             WHERE service_name = :name"
        )->execute([
            'name'   => $this->serviceName,
            'reason' => mb_substr($reason, 0, 500),
        ]);
    }

    public function setSimulatedMode(string $mode): array
    {
        if (!in_array($mode, ['healthy', 'flaky', 'outage'], true)) {
            $mode = 'healthy';
        }

        if ($mode === 'healthy') {
            $this->pdo->prepare(
                "UPDATE circuit_breakers
                 SET simulated_mode = 'healthy',
                     state = 'CLOSED',
                     failure_count = 0,
                     opened_at = NULL,
                     last_failure_reason = NULL,
                     updated_at = NOW()
                 WHERE service_name = :name"
            )->execute(['name' => $this->serviceName]);
        } else {
            $this->pdo->prepare(
                "UPDATE circuit_breakers
                 SET simulated_mode = :mode, updated_at = NOW()
                 WHERE service_name = :name"
            )->execute([
                'mode' => $mode,
                'name' => $this->serviceName,
            ]);
        }

        return $this->getStatus();
    }

    public static function logCompensation(
        PDO $pdo,
        string $entityType,
        string $entityId,
        string $action,
        string $reason,
        array $metadata = []
    ): void {
        try {
            $stmt = $pdo->prepare(
                'INSERT INTO compensation_logs (entity_type, entity_id, action, reason, metadata)
                 VALUES (:entity_type, :entity_id, :action, :reason, :metadata)'
            );
            $stmt->execute([
                'entity_type' => $entityType,
                'entity_id'   => $entityId,
                'action'      => $action,
                'reason'      => mb_substr($reason, 0, 500),
                'metadata'    => json_encode($metadata, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
            ]);
        } catch (Throwable) {
            // Never fail business flow due to audit log write failure
        }
    }
}
