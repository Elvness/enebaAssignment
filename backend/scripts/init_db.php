<?php

declare(strict_types=1);

require dirname(__DIR__) . '/src/Database.php';

use App\Database;

if (getenv('AUTO_MIGRATE') !== 'true') {
    exit(0);
}

$maxAttempts = 15;
$pdo = null;

for ($attempt = 1; $attempt <= $maxAttempts; $attempt++) {
    try {
        $pdo = Database::connection();
        break;
    } catch (Throwable $e) {
        fwrite(STDERR, "[init_db] Waiting for PostgreSQL (attempt {$attempt}/{$maxAttempts})...\n");
        sleep(2);
    }
}

if ($pdo === null) {
    fwrite(STDERR, "[init_db] Could not connect to PostgreSQL.\n");
    exit(1);
}

$exists = $pdo->query("SELECT to_regclass('public.users')")->fetchColumn();
if ($exists === null || $exists === false) {
    fwrite(STDOUT, "[init_db] Initializing schema from db.sql...\n");
    $schemaPath = '/app/sql/db.sql';
    if (is_file($schemaPath)) {
        $pdo->exec((string)file_get_contents($schemaPath));
    }
}

// Apply additive migrations idempotently
foreach (['002_seller_imports.sql', '003_resilience_rate_limit.sql', '004_admin_and_discounts.sql'] as $migrationFile) {
    $migrationPath = '/app/sql/' . $migrationFile;
    if (is_file($migrationPath)) {
        fwrite(STDOUT, "[init_db] Ensuring migration {$migrationFile} is applied...\n");
        $pdo->exec((string)file_get_contents($migrationPath));
    }
}

$productCount = (int)$pdo->query('SELECT COUNT(*) FROM products')->fetchColumn();
if ($productCount === 0) {
    fwrite(STDOUT, "[init_db] Seeding initial catalog from seed.sql...\n");
    $seedPath = '/app/sql/seed.sql';
    if (is_file($seedPath)) {
        $pdo->exec((string)file_get_contents($seedPath));
    }
}

fwrite(STDOUT, "[init_db] Database ready.\n");
