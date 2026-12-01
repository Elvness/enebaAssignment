<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Auth;
use App\Database;
use App\Response;

final class ProfileController
{
    public static function show(): void
    {
        $authUser = Auth::requireUser();
        $pdo      = Database::connection();

        $uStmt = $pdo->prepare(
            "SELECT id, name, email, status, COALESCE(role, 'user') AS role,
                    email_verified_at, created_at, updated_at
             FROM users
             WHERE id = :id
             LIMIT 1"
        );
        $uStmt->execute(['id' => $authUser['id']]);
        $user = $uStmt->fetch();

        if (!$user) {
            Response::error('User not found.', 404);
        }

        $statsStmt = $pdo->prepare(
            "SELECT
                COUNT(*) AS total_orders,
                COALESCE(SUM(total), 0) AS total_spent,
                COALESCE(SUM(discount_amount), 0) AS total_saved
             FROM orders
             WHERE user_id = :user_id AND status = 'completed'"
        );
        $statsStmt->execute(['user_id' => $user['id']]);
        $orderStats = $statsStmt->fetch();

        $keysStmt = $pdo->prepare(
            "SELECT COUNT(*)
             FROM deliveries d
             JOIN order_items oi ON oi.id = d.order_item_id
             JOIN orders o ON o.id = oi.order_id
             WHERE o.user_id = :user_id AND d.status = 'delivered'"
        );
        $keysStmt->execute(['user_id' => $user['id']]);
        $deliveredKeys = (int)$keysStmt->fetchColumn();

        $seller = SellerController::findSellerByUserId($pdo, $user['id']);

        $sessStmt = $pdo->prepare(
            'SELECT id, created_at, expires_at
             FROM user_sessions
             WHERE user_id = :user_id AND expires_at > NOW()
             ORDER BY created_at DESC'
        );
        $sessStmt->execute(['user_id' => $user['id']]);
        $sessions = array_map(static function (array $row) use ($authUser): array {
            return [
                'id'         => $row['id'],
                'created_at' => $row['created_at'],
                'expires_at' => $row['expires_at'],
                'is_current' => $row['id'] === ($authUser['session_id'] ?? null),
            ];
        }, $sessStmt->fetchAll());

        Response::json([
            'user' => $user,
            'stats' => [
                'total_orders'    => (int)($orderStats['total_orders'] ?? 0),
                'total_spent'     => (float)($orderStats['total_spent'] ?? 0),
                'total_saved'     => (float)($orderStats['total_saved'] ?? 0),
                'delivered_keys'  => $deliveredKeys,
                'active_sessions' => count($sessions),
            ],
            'seller' => $seller ? [
                'id'          => $seller['id'],
                'name'        => $seller['name'],
                'slug'        => $seller['slug'],
                'rating'      => (float)$seller['rating'],
                'is_verified' => (bool)$seller['is_verified'],
            ] : null,
            'sessions' => $sessions,
        ]);
    }

    public static function update(): void
    {
        $authUser = Auth::requireUser();
        $body     = Response::readJsonBody();

        $name  = trim((string)($body['name'] ?? ''));
        $email = strtolower(trim((string)($body['email'] ?? '')));

        if (mb_strlen($name) < 2 || mb_strlen($name) > 100) {
            Response::error('Display name must be between 2 and 100 characters.', 422);
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Response::error('Please provide a valid email address.', 422);
        }

        $pdo = Database::connection();

        $dup = $pdo->prepare('SELECT id FROM users WHERE LOWER(email) = :email AND id <> :id LIMIT 1');
        $dup->execute(['email' => $email, 'id' => $authUser['id']]);
        if ($dup->fetch()) {
            Response::error('That email address is already in use by another account.', 409);
        }

        $stmt = $pdo->prepare(
            "UPDATE users
             SET name = :name, email = :email, updated_at = NOW()
             WHERE id = :id
             RETURNING id, name, email, status, COALESCE(role, 'user') AS role,
                       email_verified_at, created_at, updated_at"
        );
        $stmt->execute([
            'name'  => $name,
            'email' => $email,
            'id'    => $authUser['id'],
        ]);

        Response::json([
            'user'    => $stmt->fetch(),
            'message' => 'Profile updated successfully.',
        ]);
    }

    public static function changePassword(): void
    {
        $authUser        = Auth::requireUser();
        $body            = Response::readJsonBody();
        $currentPassword = (string)($body['current_password'] ?? '');
        $newPassword     = (string)($body['new_password'] ?? '');

        if ($currentPassword === '') {
            Response::error('Current password is required.', 422);
        }
        if (strlen($newPassword) < 6) {
            Response::error('New password must be at least 6 characters long.', 422);
        }

        $pdo  = Database::connection();
        $stmt = $pdo->prepare('SELECT password FROM users WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $authUser['id']]);
        $currentHash = (string)$stmt->fetchColumn();

        if (!password_verify($currentPassword, $currentHash)) {
            Response::error('Current password is incorrect.', 401);
        }

        $pdo->prepare('UPDATE users SET password = :password, updated_at = NOW() WHERE id = :id')
            ->execute([
                'password' => password_hash($newPassword, PASSWORD_BCRYPT),
                'id'       => $authUser['id'],
            ]);

        // Revoke other active sessions while keeping current session signed in
        if (!empty($authUser['session_id'])) {
            $pdo->prepare('DELETE FROM user_sessions WHERE user_id = :uid AND id <> :sid')
                ->execute([
                    'uid' => $authUser['id'],
                    'sid' => $authUser['session_id'],
                ]);
        }

        Response::json(['message' => 'Password changed successfully. Other sessions have been signed out.']);
    }

    public static function revokeSession(array $params): void
    {
        $authUser  = Auth::requireUser();
        $sessionId = trim((string)($params['id'] ?? ''));

        if ($sessionId === '') {
            Response::error('Session ID is required.', 400);
        }

        $pdo = Database::connection();
        $del = $pdo->prepare('DELETE FROM user_sessions WHERE id = :id AND user_id = :user_id');
        $del->execute([
            'id'      => $sessionId,
            'user_id' => $authUser['id'],
        ]);

        if ($del->rowCount() === 0) {
            Response::error('Session not found.', 404);
        }

        Response::json(['message' => 'Session revoked.']);
    }
}
