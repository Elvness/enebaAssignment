<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Auth;
use App\Database;
use App\Response;
use Throwable;

final class ImportController
{
    private const MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
    private const MIN_CHUNK_SIZE = 25;
    private const MAX_CHUNK_SIZE = 1000;
    private const DEFAULT_CHUNK_SIZE = 250;

    /**
     * Accepts a multipart CSV upload, streams rows line-by-line (O(1) memory),
     * splits them into chunks in `import_job_chunks`, and returns 202 Accepted
     * for asynchronous parallel processing by background workers.
     */
    public static function upload(): void
    {
        $user   = Auth::requireUser();
        $pdo    = Database::connection();
        $seller = SellerController::requireSeller($pdo, $user['id']);

        if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
            Response::error('CSV file is required (multipart field "file").', 422);
        }

        $file = $_FILES['file'];
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            Response::error('File upload failed with error code ' . (int)($file['error'] ?? -1) . '.', 400);
        }

        $size = (int)($file['size'] ?? 0);
        if ($size <= 0) {
            Response::error('Uploaded CSV file is empty.', 422);
        }
        if ($size > self::MAX_FILE_BYTES) {
            Response::error('CSV file exceeds maximum allowed size of 25 MB.', 413);
        }

        $filename = basename((string)($file['name'] ?? 'upload.csv'));
        $tmpPath  = (string)$file['tmp_name'];

        $chunkSize = (int)($_POST['chunk_size'] ?? self::DEFAULT_CHUNK_SIZE);
        $chunkSize = max(self::MIN_CHUNK_SIZE, min(self::MAX_CHUNK_SIZE, $chunkSize));

        $defaultProductSlug = trim((string)($_POST['default_product_slug'] ?? ''));
        $defaultRegionCode  = strtoupper(trim((string)($_POST['default_region_code'] ?? 'GLOBAL')));
        $defaultPriceRaw    = trim((string)($_POST['default_price'] ?? ''));
        $defaultPrice       = $defaultPriceRaw !== '' ? (float)$defaultPriceRaw : null;
        $defaultCurrency    = strtoupper(trim((string)($_POST['default_currency'] ?? 'EUR')));
        if (strlen($defaultCurrency) !== 3) {
            $defaultCurrency = 'EUR';
        }

        $handle = fopen($tmpPath, 'rb');
        if ($handle === false) {
            Response::error('Unable to read uploaded CSV file.', 500);
        }

        // Read header row and strip UTF-8 BOM if present
        $rawHeader = fgetcsv($handle);
        if ($rawHeader === false || empty($rawHeader)) {
            fclose($handle);
            Response::error('CSV file has no readable header or rows.', 422);
        }

        $rawHeader[0] = preg_replace('/^\xEF\xBB\xBF/', '', (string)$rawHeader[0]);
        $normalizedHeaders = array_map(
            static fn($h) => strtolower(trim((string)$h)),
            $rawHeader
        );

        // Determine if first row is a header row or direct data (single-column key list)
        $knownHeaders = ['product_slug', 'region_code', 'price', 'currency', 'digital_key', 'key', 'code'];
        $hasHeaderRow = count(array_intersect($normalizedHeaders, $knownHeaders)) > 0;

        $colMap = [];
        if ($hasHeaderRow) {
            foreach ($normalizedHeaders as $idx => $name) {
                $colMap[$name] = $idx;
            }
        } else {
            // Rewind so the first line is treated as data (single-column digital_key)
            rewind($handle);
            $colMap = ['digital_key' => 0];
        }

        $keyCol = $colMap['digital_key'] ?? $colMap['key'] ?? $colMap['code'] ?? null;
        if ($keyCol === null) {
            fclose($handle);
            Response::error(
                'CSV must contain a "digital_key" (or "key"/"code") column.',
                422
            );
        }

        try {
            $pdo->beginTransaction();

            $jobStmt = $pdo->prepare(
                "INSERT INTO import_jobs (seller_id, user_id, filename, status, chunk_size)
                 VALUES (:seller_id, :user_id, :filename, 'queued', :chunk_size)
                 RETURNING id"
            );
            $jobStmt->execute([
                'seller_id'  => $seller['id'],
                'user_id'    => $user['id'],
                'filename'   => $filename,
                'chunk_size' => $chunkSize,
            ]);
            $jobId = (string)$jobStmt->fetchColumn();

            $chunkInsert = $pdo->prepare(
                "INSERT INTO import_job_chunks (job_id, chunk_index, status, row_count, payload)
                 VALUES (:job_id, :chunk_index, 'pending', :row_count, :payload)"
            );

            $buffer     = [];
            $totalRows  = 0;
            $chunkIndex = 0;
            $lineNum    = $hasHeaderRow ? 1 : 0;

            while (($row = fgetcsv($handle)) !== false) {
                $lineNum++;
                if ($row === [null] || (count($row) === 1 && trim((string)$row[0]) === '')) {
                    continue;
                }

                $digitalKey  = trim((string)($row[$keyCol] ?? ''));
                $productSlug = isset($colMap['product_slug'])
                    ? trim((string)($row[$colMap['product_slug']] ?? ''))
                    : $defaultProductSlug;
                $regionCode = isset($colMap['region_code'])
                    ? strtoupper(trim((string)($row[$colMap['region_code']] ?? '')))
                    : $defaultRegionCode;
                $priceVal = isset($colMap['price']) && trim((string)($row[$colMap['price']] ?? '')) !== ''
                    ? (float)$row[$colMap['price']]
                    : $defaultPrice;
                $currency = isset($colMap['currency']) && trim((string)($row[$colMap['currency']] ?? '')) !== ''
                    ? strtoupper(trim((string)$row[$colMap['currency']]))
                    : $defaultCurrency;

                if ($productSlug === '') {
                    $productSlug = $defaultProductSlug;
                }
                if ($regionCode === '') {
                    $regionCode = $defaultRegionCode ?: 'GLOBAL';
                }

                $buffer[] = [
                    'line'         => $lineNum,
                    'product_slug' => $productSlug,
                    'region_code'  => $regionCode,
                    'price'        => $priceVal,
                    'currency'     => $currency,
                    'digital_key'  => $digitalKey,
                ];
                $totalRows++;

                if (count($buffer) >= $chunkSize) {
                    $chunkInsert->execute([
                        'job_id'      => $jobId,
                        'chunk_index' => $chunkIndex,
                        'row_count'   => count($buffer),
                        'payload'     => json_encode($buffer, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                    ]);
                    $buffer = [];
                    $chunkIndex++;
                }
            }

            if (!empty($buffer)) {
                $chunkInsert->execute([
                    'job_id'      => $jobId,
                    'chunk_index' => $chunkIndex,
                    'row_count'   => count($buffer),
                    'payload'     => json_encode($buffer, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
                ]);
                $chunkIndex++;
            }

            fclose($handle);

            if ($totalRows === 0) {
                $pdo->rollBack();
                Response::error('CSV file contained 0 data rows.', 422);
            }

            $pdo->prepare(
                'UPDATE import_jobs
                 SET total_rows = :total_rows, total_chunks = :total_chunks, updated_at = NOW()
                 WHERE id = :id'
            )->execute([
                'total_rows'   => $totalRows,
                'total_chunks' => $chunkIndex,
                'id'           => $jobId,
            ]);

            $pdo->commit();

            Response::json([
                'job' => self::fetchJob($pdo, $jobId, $seller['id'], false),
            ], 202);
        } catch (Throwable $e) {
            if (is_resource($handle)) {
                fclose($handle);
            }
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            Response::error('Failed to enqueue CSV import: ' . $e->getMessage(), 500);
        }
    }

    public static function list(): void
    {
        $user   = Auth::requireUser();
        $pdo    = Database::connection();
        $seller = SellerController::requireSeller($pdo, $user['id']);

        $stmt = $pdo->prepare(
            'SELECT id, filename, status, chunk_size, total_rows, processed_rows,
                    inserted_rows, duplicate_rows, failed_rows, total_chunks,
                    completed_chunks, failed_chunks, error_summary,
                    started_at, completed_at, created_at, updated_at
             FROM import_jobs
             WHERE seller_id = :seller_id
             ORDER BY created_at DESC
             LIMIT 30'
        );
        $stmt->execute(['seller_id' => $seller['id']]);
        $jobs = array_map([self::class, 'formatJob'], $stmt->fetchAll());

        Response::json(['jobs' => $jobs]);
    }

    public static function show(array $params): void
    {
        $user   = Auth::requireUser();
        $pdo    = Database::connection();
        $seller = SellerController::requireSeller($pdo, $user['id']);
        $jobId  = trim((string)($params['id'] ?? ''));

        if ($jobId === '') {
            Response::error('Job ID is required.', 400);
        }

        $job = self::fetchJob($pdo, $jobId, $seller['id'], true);
        if ($job === null) {
            Response::error('Import job not found.', 404);
        }

        Response::json(['job' => $job]);
    }

    private static function fetchJob(\PDO $pdo, string $jobId, string $sellerId, bool $includeChunks): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT id, filename, status, chunk_size, total_rows, processed_rows,
                    inserted_rows, duplicate_rows, failed_rows, total_chunks,
                    completed_chunks, failed_chunks, error_summary,
                    started_at, completed_at, created_at, updated_at
             FROM import_jobs
             WHERE id = :id AND seller_id = :seller_id
             LIMIT 1'
        );
        $stmt->execute(['id' => $jobId, 'seller_id' => $sellerId]);
        $row = $stmt->fetch();
        if (!$row) {
            return null;
        }

        $formatted = self::formatJob($row);

        if ($includeChunks) {
            $cStmt = $pdo->prepare(
                'SELECT id, chunk_index, status, row_count, inserted_count, duplicate_count,
                        failed_count, worker_id, attempts, max_attempts, next_retry_at, last_error,
                        errors, started_at, completed_at
                 FROM import_job_chunks
                 WHERE job_id = :job_id
                 ORDER BY chunk_index ASC'
            );
            $cStmt->execute(['job_id' => $jobId]);
            $formatted['chunks'] = array_map(static function (array $c): array {
                $errors = is_string($c['errors']) ? json_decode($c['errors'], true) : ($c['errors'] ?? []);
                return [
                    'id'              => $c['id'],
                    'chunk_index'     => (int)$c['chunk_index'],
                    'status'          => $c['status'],
                    'row_count'       => (int)$c['row_count'],
                    'inserted_count'  => (int)$c['inserted_count'],
                    'duplicate_count' => (int)$c['duplicate_count'],
                    'failed_count'    => (int)$c['failed_count'],
                    'worker_id'       => $c['worker_id'],
                    'attempts'        => (int)$c['attempts'],
                    'max_attempts'    => (int)($c['max_attempts'] ?? 3),
                    'next_retry_at'   => $c['next_retry_at'],
                    'last_error'      => $c['last_error'],
                    'errors'          => is_array($errors) ? $errors : [],
                    'started_at'      => $c['started_at'],
                    'completed_at'    => $c['completed_at'],
                ];
            }, $cStmt->fetchAll());
        }

        return $formatted;
    }

    private static function formatJob(array $row): array
    {
        $totalRows = (int)$row['total_rows'];
        $processed = (int)$row['processed_rows'];
        $progress  = $totalRows > 0 ? min(100, (int)round(($processed / $totalRows) * 100)) : 0;
        $errors    = is_string($row['error_summary'])
            ? json_decode($row['error_summary'], true)
            : ($row['error_summary'] ?? []);

        return [
            'id'               => $row['id'],
            'filename'         => $row['filename'],
            'status'           => $row['status'],
            'chunk_size'       => (int)$row['chunk_size'],
            'total_rows'       => $totalRows,
            'processed_rows'   => $processed,
            'inserted_rows'    => (int)$row['inserted_rows'],
            'duplicate_rows'   => (int)$row['duplicate_rows'],
            'failed_rows'      => (int)$row['failed_rows'],
            'total_chunks'     => (int)$row['total_chunks'],
            'completed_chunks' => (int)$row['completed_chunks'],
            'failed_chunks'    => (int)$row['failed_chunks'],
            'progress_percent' => $progress,
            'error_summary'    => is_array($errors) ? $errors : [],
            'started_at'       => $row['started_at'],
            'completed_at'     => $row['completed_at'],
            'created_at'       => $row['created_at'],
            'updated_at'       => $row['updated_at'],
        ];
    }
}
