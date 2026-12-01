<?php

declare(strict_types=1);

require dirname(__DIR__) . '/src/Database.php';
require dirname(__DIR__) . '/src/Services/CircuitOpenException.php';
require dirname(__DIR__) . '/src/Services/TransientValidationException.php';
require dirname(__DIR__) . '/src/Services/CircuitBreaker.php';
require dirname(__DIR__) . '/src/Services/CodeValidationService.php';

use App\Database;
use App\Services\CircuitBreaker;
use App\Services\CircuitOpenException;
use App\Services\CodeValidationService;
use App\Services\TransientValidationException;

$workerId = 'worker-' . getmypid();
foreach ($argv ?? [] as $arg) {
    if (str_starts_with($arg, '--worker-id=')) {
        $workerId = substr($arg, strlen('--worker-id='));
    }
}

$log = static function (string $msg) use ($workerId): void {
    fwrite(STDOUT, '[' . gmdate('H:i:s') . "][{$workerId}] {$msg}\n");
};

$pdo = null;
for ($i = 1; $i <= 20; $i++) {
    try {
        $pdo = Database::connection();
        break;
    } catch (Throwable) {
        $log("Waiting for PostgreSQL ({$i}/20)...");
        sleep(2);
    }
}

if ($pdo === null) {
    fwrite(STDERR, "[{$workerId}] Failed to connect to PostgreSQL.\n");
    exit(1);
}

$encSecret = Database::keyEncryptionSecret();
$validator = new CodeValidationService($pdo);
$log('Started and polling import_job_chunks queue (with circuit breaker & retries)...');

$lastRecovery = 0;

while (true) {
    try {
        // Periodically recover stale processing chunks (e.g. after abrupt crash)
        if (time() - $lastRecovery >= 60) {
            $pdo->exec(
                "UPDATE import_job_chunks
                 SET status = 'retrying', worker_id = NULL, started_at = NULL, next_retry_at = NOW()
                 WHERE status = 'processing'
                   AND started_at < NOW() - INTERVAL '5 minutes'
                   AND attempts < max_attempts"
            );
            $lastRecovery = time();
        }

        // Atomically claim next eligible pending or due retrying chunk
        $pdo->beginTransaction();
        $claimStmt = $pdo->prepare(
            "WITH next_chunk AS (
                SELECT id
                FROM import_job_chunks
                WHERE status = 'pending'
                   OR (status = 'retrying' AND (next_retry_at IS NULL OR next_retry_at <= NOW()))
                ORDER BY created_at ASC, chunk_index ASC
                FOR UPDATE SKIP LOCKED
                LIMIT 1
            )
            UPDATE import_job_chunks c
            SET status = 'processing',
                worker_id = :worker_id,
                attempts = c.attempts + 1,
                started_at = NOW()
            FROM next_chunk
            WHERE c.id = next_chunk.id
            RETURNING c.id, c.job_id, c.chunk_index, c.row_count, c.payload, c.attempts, c.max_attempts"
        );
        $claimStmt->execute(['worker_id' => $workerId]);
        $chunk = $claimStmt->fetch();

        if (!$chunk) {
            $pdo->commit();
            usleep(250_000);
            continue;
        }

        $pdo->prepare(
            "UPDATE import_jobs
             SET status = CASE WHEN status = 'queued' THEN 'processing' ELSE status END,
                 started_at = COALESCE(started_at, NOW()),
                 updated_at = NOW()
             WHERE id = :job_id"
        )->execute(['job_id' => $chunk['job_id']]);

        $pdo->commit();

        $t0 = microtime(true);
        processChunk($pdo, $validator, $chunk, $encSecret, $workerId, $log);
        $ms = (int)round((microtime(true) - $t0) * 1000);
        $log("Handled job={$chunk['job_id']} chunk=#{$chunk['chunk_index']} attempt={$chunk['attempts']}/{$chunk['max_attempts']} in {$ms}ms");
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        fwrite(STDERR, "[{$workerId}] Loop error: {$e->getMessage()}\n");
        sleep(1);
    }
}

function processChunk(
    PDO $pdo,
    CodeValidationService $validator,
    array $chunk,
    string $encSecret,
    string $workerId,
    callable $log
): void {
    $chunkId     = (string)$chunk['id'];
    $jobId       = (string)$chunk['job_id'];
    $attempts    = (int)$chunk['attempts'];
    $maxAttempts = max(5, (int)($chunk['max_attempts'] ?? 5));
    $rows        = is_string($chunk['payload']) ? json_decode($chunk['payload'], true) : $chunk['payload'];
    if (!is_array($rows)) {
        $rows = [];
    }

    try {
        $jobStmt = $pdo->prepare('SELECT seller_id FROM import_jobs WHERE id = :id LIMIT 1');
        $jobStmt->execute(['id' => $jobId]);
        $sellerId = (string)$jobStmt->fetchColumn();

        if ($sellerId === '') {
            throw new RuntimeException('Parent import job not found.');
        }

        // 1. Validate all codes in this chunk via CodeValidationService (protected by CircuitBreaker)
        $rawCodes = array_map(static fn(array $r): string => (string)($r['digital_key'] ?? ''), $rows);
        $validationResult = $validator->validateBatch($rawCodes);
        $invalidCodeMap   = $validationResult['invalid'];

        // 2. Load lookup maps for products & regions
        $productMap = [];
        foreach ($pdo->query('SELECT id, slug FROM products WHERE is_active = TRUE') as $p) {
            $productMap[strtolower($p['slug'])] = $p['id'];
        }
        $regionMap = [];
        foreach ($pdo->query('SELECT id, code FROM regions') as $r) {
            $regionMap[strtoupper($r['code'])] = $r['id'];
        }

        $offerCache = [];
        $offerUpsertStmt = $pdo->prepare(
            "INSERT INTO offers (product_id, seller_id, region_id, price, currency, condition, is_active)
             VALUES (:product_id, :seller_id, :region_id, :price, :currency, 'digital', TRUE)
             ON CONFLICT (seller_id, product_id, region_id)
             DO UPDATE SET
                 price = EXCLUDED.price,
                 currency = EXCLUDED.currency,
                 is_active = TRUE,
                 updated_at = NOW()
             RETURNING id"
        );

        $validKeys = [];
        $errors    = [];
        $failed    = 0;

        // Wrap offer upserts + key inserts + rollup in a single atomic transaction
        // so any mid-chunk failure compensates completely without partial state.
        $pdo->beginTransaction();

        foreach ($rows as $idx => $row) {
            $line        = (int)($row['line'] ?? ($idx + 1));
            $productSlug = strtolower(trim((string)($row['product_slug'] ?? '')));
            $regionCode  = strtoupper(trim((string)($row['region_code'] ?? 'GLOBAL')));
            $price       = isset($row['price']) && $row['price'] !== null ? (float)$row['price'] : -1.0;
            $currency    = strtoupper(trim((string)($row['currency'] ?? 'EUR')));
            $digitalKey  = trim((string)($row['digital_key'] ?? ''));

            if (isset($invalidCodeMap[$idx])) {
                $failed++;
                if (count($errors) < 25) {
                    $errors[] = "Line {$line}: {$invalidCodeMap[$idx]}";
                }
                continue;
            }
            if ($productSlug === '' || !isset($productMap[$productSlug])) {
                $failed++;
                if (count($errors) < 25) {
                    $errors[] = "Line {$line}: Unknown product_slug '{$productSlug}'";
                }
                continue;
            }
            if (!isset($regionMap[$regionCode])) {
                $failed++;
                if (count($errors) < 25) {
                    $errors[] = "Line {$line}: Unknown region_code '{$regionCode}'";
                }
                continue;
            }
            if ($price < 0) {
                $failed++;
                if (count($errors) < 25) {
                    $errors[] = "Line {$line}: Invalid or missing price";
                }
                continue;
            }
            if (strlen($currency) !== 3) {
                $currency = 'EUR';
            }

            $productId = $productMap[$productSlug];
            $regionId  = $regionMap[$regionCode];
            $cacheKey  = "{$productId}|{$regionId}";

            if (!isset($offerCache[$cacheKey])) {
                $offerUpsertStmt->execute([
                    'product_id' => $productId,
                    'seller_id'  => $sellerId,
                    'region_id'  => $regionId,
                    'price'      => round($price, 2),
                    'currency'   => $currency,
                ]);
                $offerCache[$cacheKey] = (string)$offerUpsertStmt->fetchColumn();
            }

            $validKeys[] = [
                'offer_id' => $offerCache[$cacheKey],
                'key'      => $digitalKey,
                'hash'     => hash('sha256', $digitalKey),
            ];
        }

        $inserted   = 0;
        $duplicates = 0;

        foreach (array_chunk($validKeys, 50) as $batch) {
            $placeholders = [];
            $params       = [];
            foreach ($batch as $idx => $item) {
                $placeholders[] = "(:o{$idx}, pgp_sym_encrypt(:k{$idx}, :s{$idx}), :h{$idx}, 'available')";
                $params["o{$idx}"] = $item['offer_id'];
                $params["k{$idx}"] = $item['key'];
                $params["s{$idx}"] = $encSecret;
                $params["h{$idx}"] = $item['hash'];
            }

            $sql = 'INSERT INTO digital_keys (offer_id, encrypted_key, key_hash, status) VALUES '
                . implode(', ', $placeholders)
                . ' ON CONFLICT (key_hash) DO NOTHING';

            $insStmt = $pdo->prepare($sql);
            $insStmt->execute($params);
            $batchInserted = $insStmt->rowCount();
            $inserted     += $batchInserted;
            $duplicates   += count($batch) - $batchInserted;
        }

        $processedInChunk = count($rows);

        $pdo->prepare(
            "UPDATE import_job_chunks
             SET status = 'completed',
                 inserted_count = :inserted,
                 duplicate_count = :duplicates,
                 failed_count = :failed,
                 errors = :errors,
                 last_error = NULL,
                 next_retry_at = NULL,
                 completed_at = NOW()
             WHERE id = :id"
        )->execute([
            'inserted'   => $inserted,
            'duplicates' => $duplicates,
            'failed'     => $failed,
            'errors'     => json_encode($errors, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
            'id'         => $chunkId,
        ]);

        $pdo->prepare(
            "UPDATE import_jobs
             SET processed_rows = processed_rows + :processed,
                 inserted_rows = inserted_rows + :inserted,
                 duplicate_rows = duplicate_rows + :duplicates,
                 failed_rows = failed_rows + :failed,
                 completed_chunks = completed_chunks + 1,
                 error_summary = CASE
                     WHEN jsonb_array_length(error_summary) < 30 AND jsonb_array_length(:errors::jsonb) > 0
                     THEN error_summary || :errors2::jsonb
                     ELSE error_summary
                 END,
                 status = CASE
                     WHEN completed_chunks + 1 + failed_chunks >= total_chunks THEN
                         CASE WHEN failed_rows + :failed2 > 0 OR failed_chunks > 0 THEN 'completed_with_errors' ELSE 'completed' END
                     ELSE 'processing'
                 END,
                 completed_at = CASE
                     WHEN completed_chunks + 1 + failed_chunks >= total_chunks THEN NOW()
                     ELSE completed_at
                 END,
                 updated_at = NOW()
             WHERE id = :job_id"
        )->execute([
            'processed'  => $processedInChunk,
            'inserted'   => $inserted,
            'duplicates' => $duplicates,
            'failed'     => $failed,
            'failed2'    => $failed,
            'errors'     => json_encode($errors, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
            'errors2'    => json_encode($errors, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
            'job_id'     => $jobId,
        ]);

        $pdo->commit();
    } catch (Throwable $e) {
        // Automatic compensating rollback + exponential backoff retry for ANY failed chunk
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }

        if ($attempts < $maxAttempts) {
            // Fast exponential backoff: 2s, 4s, 8s, 16s (or aligned with circuit breaker recovery)
            $backoffSeconds = (int)(2 * (2 ** ($attempts - 1)));
            if ($e instanceof CircuitOpenException) {
                $cbStatus = $validator->circuitBreaker()->getStatus();
                $backoffSeconds = max($backoffSeconds, (int)($cbStatus['seconds_until_half_open'] ?? 0) + 1);
            }
            $backoffSeconds = min(60, max(2, $backoffSeconds));

            $pdo->prepare(
                "UPDATE import_job_chunks
                 SET status = 'retrying',
                     last_error = :err,
                     next_retry_at = NOW() + (:sec || ' seconds')::interval,
                     errors = :errors
                 WHERE id = :id"
            )->execute([
                'err'    => $e->getMessage(),
                'sec'    => (string)$backoffSeconds,
                'errors' => json_encode(["Auto-retry {$attempts}/{$maxAttempts} scheduled in {$backoffSeconds}s: {$e->getMessage()}"]),
                'id'     => $chunkId,
            ]);

            CircuitBreaker::logCompensation(
                $pdo,
                'import_chunk',
                $chunkId,
                'rollback_and_auto_retry',
                $e->getMessage(),
                [
                    'job_id'          => $jobId,
                    'chunk_index'     => (int)$chunk['chunk_index'],
                    'attempt'         => $attempts,
                    'max_attempts'    => $maxAttempts,
                    'backoff_seconds' => $backoffSeconds,
                    'worker_id'       => $workerId,
                ]
            );
            $log("Chunk #{$chunk['chunk_index']} compensated & auto-retry {$attempts}/{$maxAttempts} scheduled in {$backoffSeconds}s: {$e->getMessage()}");
            return;
        }

        markChunkDeadLetter($pdo, $chunk, $jobId, $chunkId, $workerId, $e->getMessage());
    }
}

function markChunkDeadLetter(PDO $pdo, array $chunk, string $jobId, string $chunkId, string $workerId, string $reason): void
{
    $errMsg = "Chunk #{$chunk['chunk_index']} failed permanently ({$workerId}): {$reason}";
    $pdo->prepare(
        "UPDATE import_job_chunks
         SET status = 'failed',
             failed_count = row_count,
             last_error = :err,
             errors = :errors,
             next_retry_at = NULL,
             completed_at = NOW()
         WHERE id = :id"
    )->execute([
        'err'    => $reason,
        'errors' => json_encode([$errMsg]),
        'id'     => $chunkId,
    ]);

    $pdo->prepare(
        "UPDATE import_jobs
         SET processed_rows = processed_rows + :row_count,
             failed_rows = failed_rows + :row_count2,
             failed_chunks = failed_chunks + 1,
             error_summary = CASE
                 WHEN jsonb_array_length(error_summary) < 30 THEN error_summary || :err_arr::jsonb
                 ELSE error_summary
             END,
             status = CASE
                 WHEN completed_chunks + failed_chunks + 1 >= total_chunks THEN 'completed_with_errors'
                 ELSE 'processing'
             END,
             completed_at = CASE
                 WHEN completed_chunks + failed_chunks + 1 >= total_chunks THEN NOW()
                 ELSE completed_at
             END,
             updated_at = NOW()
         WHERE id = :job_id"
    )->execute([
        'row_count'  => (int)$chunk['row_count'],
        'row_count2' => (int)$chunk['row_count'],
        'err_arr'    => json_encode([$errMsg]),
        'job_id'     => $jobId,
    ]);

    CircuitBreaker::logCompensation(
        $pdo,
        'import_chunk',
        $chunkId,
        'dead_letter_after_retries_exhausted',
        $reason,
        [
            'job_id'      => $jobId,
            'chunk_index' => (int)$chunk['chunk_index'],
            'worker_id'   => $workerId,
        ]
    );
}
