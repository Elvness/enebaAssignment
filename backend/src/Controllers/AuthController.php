<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Auth;
use App\Database;
use App\Response;

final class AuthController
{
    public static function register(): void
    {
        $body     = Response::readJsonBody();
        $name     = trim((string)($body['name'] ?? ''));
        $email    = strtolower(trim((string)($body['email'] ?? '')));
        $password = (string)($body['password'] ?? '');

        if (mb_strlen($name) < 2 || mb_strlen($name) > 100) {
            Response::error('Name must be between 2 and 100 characters.', 422);
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Response::error('Please provide a valid email address.', 422);
        }
        if (strlen($password) < 6) {
            Response::error('Password must be at least 6 characters long.', 422);
        }

        $pdo = Database::connection();

        $exists = $pdo->prepare('SELECT id FROM users WHERE LOWER(email) = :email LIMIT 1');
        $exists->execute(['email' => $email]);
        if ($exists->fetch()) {
            Response::error('An account with this email already exists.', 409);
        }

        $hash = password_hash($password, PASSWORD_BCRYPT);
        $stmt = $pdo->prepare(
            'INSERT INTO users (name, email, password, status, role)
             VALUES (:name, :email, :password, \'active\', \'user\')
             RETURNING id, name, email, status, role, created_at'
        );
        $stmt->execute([
            'name'     => $name,
            'email'    => $email,
            'password' => $hash,
        ]);
        $user = $stmt->fetch();

        $session = Auth::createSession($user['id']);

        Response::json([
            'user'       => $user,
            'token'      => $session['token'],
            'expires_at' => $session['expires_at'],
        ], 201);
    }

    public static function login(): void
    {
        $body     = Response::readJsonBody();
        $email    = strtolower(trim((string)($body['email'] ?? '')));
        $password = (string)($body['password'] ?? '');

        if ($email === '' || $password === '') {
            Response::error('Email and password are required.', 422);
        }

        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'SELECT id, name, email, password, status, COALESCE(role, \'user\') AS role, created_at
             FROM users
             WHERE LOWER(email) = :email
             LIMIT 1'
        );
        $stmt->execute(['email' => $email]);
        $user = $stmt->fetch();

        if (!$user || !password_verify($password, $user['password'])) {
            Response::error('Invalid email or password.', 401);
        }

        if ($user['status'] !== 'active') {
            Response::error('This account is currently disabled.', 403);
        }

        $session = Auth::createSession($user['id']);
        unset($user['password']);

        Response::json([
            'user'       => $user,
            'token'      => $session['token'],
            'expires_at' => $session['expires_at'],
        ]);
    }

    public static function logout(): void
    {
        $token = Auth::extractBearerToken();
        if ($token !== null) {
            $pdo = Database::connection();
            $stmt = $pdo->prepare('DELETE FROM user_sessions WHERE token_hash = :token_hash');
            $stmt->execute(['token_hash' => Auth::hashToken($token)]);
        }

        Response::json(['message' => 'Signed out successfully.']);
    }

    public static function me(): void
    {
        $user = Auth::requireUser();
        unset($user['session_id']);
        Response::json(['user' => $user]);
    }

    public static function forgotPassword(): void
    {
        $body  = Response::readJsonBody();
        $email = strtolower(trim((string)($body['email'] ?? '')));

        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Response::error('Please provide a valid email address.', 422);
        }

        $pdo  = Database::connection();
        $stmt = $pdo->prepare('SELECT id, email FROM users WHERE LOWER(email) = :email AND status = \'active\' LIMIT 1');
        $stmt->execute(['email' => $email]);
        $user = $stmt->fetch();

        if (!$user) {
            // Avoid leaking account existence while keeping UX clear
            Response::json([
                'message' => 'If an account exists for that email, a password reset token has been generated.',
            ]);
        }

        $plainToken = bin2hex(random_bytes(20));
        $tokenHash  = Auth::hashToken($plainToken);

        $upsert = $pdo->prepare(
            'INSERT INTO password_reset_tokens (email, token, created_at)
             VALUES (:email, :token, NOW())
             ON CONFLICT (email)
             DO UPDATE SET token = EXCLUDED.token, created_at = NOW()'
        );
        $upsert->execute([
            'email' => $user['email'],
            'token' => $tokenHash,
        ]);

        // Returned for demo/local testing where no SMTP server is configured
        Response::json([
            'message'          => 'Password reset token generated (valid for 30 minutes).',
            'demo_reset_token' => $plainToken,
            'expires_in_min'   => 30,
        ]);
    }

    public static function resetPassword(): void
    {
        $body        = Response::readJsonBody();
        $email       = strtolower(trim((string)($body['email'] ?? '')));
        $plainToken  = trim((string)($body['token'] ?? ''));
        $newPassword = (string)($body['new_password'] ?? '');

        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            Response::error('Please provide a valid email address.', 422);
        }
        if ($plainToken === '') {
            Response::error('Reset token is required.', 422);
        }
        if (strlen($newPassword) < 6) {
            Response::error('New password must be at least 6 characters long.', 422);
        }

        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            "SELECT email, token, created_at
             FROM password_reset_tokens
             WHERE LOWER(email) = :email
               AND created_at >= NOW() - INTERVAL '30 minutes'
             LIMIT 1"
        );
        $stmt->execute(['email' => $email]);
        $record = $stmt->fetch();

        if (!$record || !hash_equals((string)$record['token'], Auth::hashToken($plainToken))) {
            Response::error('Invalid or expired password reset token.', 400);
        }

        $pdo->beginTransaction();

        $newHash = password_hash($newPassword, PASSWORD_BCRYPT);
        $uStmt = $pdo->prepare(
            'UPDATE users SET password = :password, updated_at = NOW() WHERE LOWER(email) = :email RETURNING id'
        );
        $uStmt->execute([
            'password' => $newHash,
            'email'    => $email,
        ]);
        $userId = $uStmt->fetchColumn();

        if ($userId === false) {
            $pdo->rollBack();
            Response::error('User account not found.', 404);
        }

        // Invalidate reset token and revoke all existing sessions for security
        $pdo->prepare('DELETE FROM password_reset_tokens WHERE LOWER(email) = :email')
            ->execute(['email' => $email]);
        $pdo->prepare('DELETE FROM user_sessions WHERE user_id = :user_id')
            ->execute(['user_id' => $userId]);

        $pdo->commit();

        Response::json(['message' => 'Password updated successfully. Please sign in with your new password.']);
    }
}
