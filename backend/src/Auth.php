<?php

declare(strict_types=1);

namespace App;

final class Auth
{
    public static function extractBearerToken(): ?string
    {
        $header = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
        if ($header === '' && function_exists('getallheaders')) {
            $headers = getallheaders();
            $header = $headers['Authorization'] ?? $headers['authorization'] ?? '';
        }

        if (preg_match('/^Bearer\s+([A-Za-z0-9._\-]+)$/i', trim($header), $matches)) {
            return $matches[1];
        }

        return null;
    }

    public static function hashToken(string $plainToken): string
    {
        return hash('sha256', $plainToken);
    }

    public static function currentUser(): ?array
    {
        $token = self::extractBearerToken();
        if ($token === null) {
            return null;
        }

        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'SELECT u.id, u.name, u.email, u.status, COALESCE(u.role, \'user\') AS role, u.created_at, s.id AS session_id
             FROM user_sessions s
             JOIN users u ON u.id = s.user_id
             WHERE s.token_hash = :token_hash
               AND s.expires_at > NOW()
               AND u.status = \'active\'
             LIMIT 1'
        );
        $stmt->execute(['token_hash' => self::hashToken($token)]);
        $row = $stmt->fetch();

        return $row ?: null;
    }

    public static function requireUser(): array
    {
        $user = self::currentUser();
        if ($user === null) {
            Response::error('Authentication required. Please sign in to continue.', 401);
        }
        return $user;
    }

    public static function requireAdmin(): array
    {
        $user = self::requireUser();
        if (($user['role'] ?? 'user') !== 'admin') {
            Response::error('Administrator access required.', 403);
        }
        return $user;
    }

    public static function createSession(string $userId): array
    {
        $plainToken = bin2hex(random_bytes(32));
        $tokenHash  = self::hashToken($plainToken);
        $expiresAt  = gmdate('Y-m-d H:i:sP', time() + 60 * 60 * 24 * 7); // 7 days

        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'INSERT INTO user_sessions (user_id, token_hash, expires_at)
             VALUES (:user_id, :token_hash, :expires_at)'
        );
        $stmt->execute([
            'user_id'    => $userId,
            'token_hash' => $tokenHash,
            'expires_at' => $expiresAt,
        ]);

        return [
            'token'      => $plainToken,
            'expires_at' => $expiresAt,
        ];
    }
}
