<?php

declare(strict_types=1);

namespace App\Services;

use App\Auth;
use App\Database;
use App\Response;
use Throwable;

/**
 * Per-user (and per-IP fallback) PostgreSQL-backed rate limiter.
 *
 * Uses atomic UPSERT per (bucket_key, window_start) so limits are enforced
 * consistently across multiple PHP workers / container replicas.
 */
final class RateLimiter
{
    /**
     * Route group policies: [maxRequests, windowSeconds]
     */
    private const POLICIES = [
        'auth'       => [20, 60],
        'csv_upload' => [10, 60],
        'checkout'   => [15, 60],
        'search'     => [60, 60],
        'default'    => [120, 60],
    ];

    public static function enforce(string $method, string $uriPath): void
    {
        if ($uriPath === '/api/health') {
            return;
        }

        $policyName = self::resolvePolicy($method, $uriPath);
        [$limit, $windowSeconds] = self::POLICIES[$policyName];

        // Identify caller separately per authenticated user, falling back to client IP
        $user = null;
        try {
            $user = Auth::currentUser();
        } catch (Throwable) {
            $user = null;
        }

        $identity  = $user !== null ? 'user:' . $user['id'] : 'ip:' . self::clientIp();
        $bucketKey = "{$policyName}:{$identity}";

        $now         = time();
        $windowEpoch = (int)(floor($now / $windowSeconds) * $windowSeconds);
        $resetEpoch  = $windowEpoch + $windowSeconds;
        $windowStart = gmdate('Y-m-d H:i:sP', $windowEpoch);

        try {
            $pdo = Database::connection();

            // Opportunistic cleanup of expired buckets (~2% of requests)
            if (random_int(1, 50) === 1) {
                $pdo->exec("DELETE FROM rate_limits WHERE window_start < NOW() - INTERVAL '5 minutes'");
            }

            $stmt = $pdo->prepare(
                "INSERT INTO rate_limits (bucket_key, window_start, request_count)
                 VALUES (:bucket_key, :window_start, 1)
                 ON CONFLICT (bucket_key, window_start)
                 DO UPDATE SET request_count = rate_limits.request_count + 1
                 RETURNING request_count"
            );
            $stmt->execute([
                'bucket_key'   => $bucketKey,
                'window_start' => $windowStart,
            ]);
            $count = (int)$stmt->fetchColumn();
        } catch (Throwable) {
            // Fail-open if rate_limits table is not yet migrated during startup
            return;
        }

        $remaining = max(0, $limit - $count);
        $retryAfter = max(1, $resetEpoch - $now);

        header('X-RateLimit-Policy: ' . $policyName);
        header('X-RateLimit-Limit: ' . $limit);
        header('X-RateLimit-Remaining: ' . $remaining);
        header('X-RateLimit-Reset: ' . $resetEpoch);

        if ($count > $limit) {
            header('Retry-After: ' . $retryAfter);
            Response::error(
                "Rate limit exceeded for policy '{$policyName}'. Please retry in {$retryAfter}s.",
                429,
                [
                    'policy'      => $policyName,
                    'limit'       => $limit,
                    'retry_after' => $retryAfter,
                ]
            );
        }
    }

    private static function resolvePolicy(string $method, string $path): string
    {
        if (str_starts_with($path, '/api/auth/login') || str_starts_with($path, '/api/auth/register')) {
            return 'auth';
        }
        if ($method === 'POST' && $path === '/api/seller/imports') {
            return 'csv_upload';
        }
        if ($method === 'POST' && $path === '/api/checkout') {
            return 'checkout';
        }
        if ($path === '/api/search') {
            return 'search';
        }
        return 'default';
    }

    private static function clientIp(): string
    {
        $forwarded = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '';
        if ($forwarded !== '') {
            $parts = explode(',', $forwarded);
            return trim($parts[0]);
        }
        return $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    }
}
