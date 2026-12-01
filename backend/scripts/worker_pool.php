<?php

declare(strict_types=1);

/**
 * Parallel Worker Pool Supervisor
 *
 * Spawns N concurrent PHP worker processes (default: 4) so large chunked CSV
 * uploads are processed in parallel across CPU cores via PostgreSQL's
 * FOR UPDATE SKIP LOCKED queue.
 */

$concurrency = (int)(getenv('WORKER_CONCURRENCY') ?: 4);
$concurrency = max(1, min(16, $concurrency));

$workerScript = __DIR__ . '/worker.php';
$phpBinary    = PHP_BINARY ?: 'php';

fwrite(STDOUT, "[worker_pool] Starting {$concurrency} parallel CSV import workers...\n");

/** @var array<int, array{proc: resource, id: string}> */
$workers = [];

$spawn = static function (int $slot) use ($phpBinary, $workerScript): array {
    $workerId = "worker-{$slot}";
    $cmd = [$phpBinary, $workerScript, "--worker-id={$workerId}"];
    $descriptors = [
        0 => ['pipe', 'r'],
        1 => STDOUT,
        2 => STDERR,
    ];
    $proc = proc_open($cmd, $descriptors, $pipes);
    if (!is_resource($proc)) {
        throw new RuntimeException("Failed to spawn {$workerId}");
    }
    fclose($pipes[0]);
    return ['proc' => $proc, 'id' => $workerId];
};

for ($i = 1; $i <= $concurrency; $i++) {
    $workers[$i] = $spawn($i);
}

// Monitor and auto-restart workers if any exit unexpectedly
while (true) {
    foreach ($workers as $slot => $info) {
        $status = proc_get_status($info['proc']);
        if (!$status['running']) {
            proc_close($info['proc']);
            fwrite(STDERR, "[worker_pool] {$info['id']} exited (code {$status['exitcode']}). Restarting...\n");
            sleep(1);
            $workers[$slot] = $spawn($slot);
        }
    }
    sleep(1);
}
