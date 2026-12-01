<?php

declare(strict_types=1);

namespace App;

use PDO;
use RuntimeException;

final class Database
{
    private static ?PDO $pdo = null;

    public static function connection(): PDO
    {
        if (self::$pdo !== null) {
            return self::$pdo;
        }

        $databaseUrl = getenv('DATABASE_URL');
        if ($databaseUrl !== false && $databaseUrl !== '') {
            $parts = parse_url($databaseUrl);
            if ($parts === false) {
                throw new RuntimeException('Invalid DATABASE_URL configuration.');
            }
            $host = $parts['host'] ?? 'localhost';
            $port = $parts['port'] ?? 5432;
            $db   = ltrim($parts['path'] ?? '/eneba', '/');
            $user = isset($parts['user']) ? urldecode($parts['user']) : 'postgres';
            $pass = isset($parts['pass']) ? urldecode($parts['pass']) : '';
            parse_str($parts['query'] ?? '', $query);
            $sslmode = $query['sslmode'] ?? (getenv('DB_SSLMODE') ?: 'prefer');
        } else {
            $host    = getenv('DB_HOST') ?: 'localhost';
            $port    = getenv('DB_PORT') ?: '5432';
            $db      = getenv('DB_NAME') ?: 'eneba';
            $user    = getenv('DB_USER') ?: 'postgres';
            $pass    = getenv('DB_PASS') ?: 'postgres';
            $sslmode = getenv('DB_SSLMODE') ?: 'prefer';
        }

        $dsn = sprintf('pgsql:host=%s;port=%s;dbname=%s;sslmode=%s', $host, $port, $db, $sslmode);

        self::$pdo = new PDO($dsn, $user, $pass, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);

        return self::$pdo;
    }

    public static function keyEncryptionSecret(): string
    {
        $secret = getenv('KEY_ENCRYPTION_SECRET');
        return ($secret !== false && $secret !== '') ? $secret : 'eneba-demo-key-secret-2027';
    }
}
