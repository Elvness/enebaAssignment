<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Auth;
use App\Database;
use App\Response;
use App\Services\CircuitBreaker;

final class ResilienceController
{
    public static function status(): void
    {
        Auth::requireUser();
        $pdo     = Database::connection();
        $breaker = new CircuitBreaker($pdo, 'code_validation_service');

        $logsStmt = $pdo->query(
            'SELECT id, entity_type, entity_id, action, reason, metadata, created_at
             FROM compensation_logs
             ORDER BY created_at DESC
             LIMIT 20'
        );
        $logs = array_map(static function (array $row): array {
            $meta = is_string($row['metadata']) ? json_decode($row['metadata'], true) : ($row['metadata'] ?? []);
            return [
                'id'          => $row['id'],
                'entity_type' => $row['entity_type'],
                'entity_id'   => $row['entity_id'],
                'action'      => $row['action'],
                'reason'      => $row['reason'],
                'metadata'    => is_array($meta) ? $meta : [],
                'created_at'  => $row['created_at'],
            ];
        }, $logsStmt->fetchAll());

        Response::json([
            'circuit_breaker'   => $breaker->getStatus(),
            'compensation_logs' => $logs,
        ]);
    }

    public static function setValidatorMode(): void
    {
        Auth::requireUser();
        $body = Response::readJsonBody();
        $mode = strtolower(trim((string)($body['mode'] ?? 'healthy')));

        if (!in_array($mode, ['healthy', 'flaky', 'outage'], true)) {
            Response::error('mode must be one of: healthy, flaky, outage.', 422);
        }

        $pdo     = Database::connection();
        $breaker = new CircuitBreaker($pdo, 'code_validation_service');
        $status  = $breaker->setSimulatedMode($mode);

        Response::json(['circuit_breaker' => $status]);
    }
}
