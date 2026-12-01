<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Auth;
use App\Database;
use App\Response;
use PDO;

final class SellerController
{
    public static function findSellerByUserId(PDO $pdo, string $userId): ?array
    {
        $stmt = $pdo->prepare(
            'SELECT id, user_id, name, slug, rating, is_verified, is_active, created_at
             FROM sellers
             WHERE user_id = :user_id
             LIMIT 1'
        );
        $stmt->execute(['user_id' => $userId]);
        $row = $stmt->fetch();
        return $row ?: null;
    }

    public static function requireSeller(PDO $pdo, string $userId): array
    {
        $seller = self::findSellerByUserId($pdo, $userId);
        if ($seller === null) {
            Response::error('Seller account required. Please activate your seller account first.', 403);
        }
        return $seller;
    }

    public static function me(): void
    {
        $user   = Auth::requireUser();
        $pdo    = Database::connection();
        $seller = self::findSellerByUserId($pdo, $user['id']);

        if ($seller === null) {
            Response::json([
                'seller' => null,
                'stats'  => null,
                'offers' => [],
            ]);
        }

        $offersStmt = $pdo->prepare(
            "SELECT
                o.id,
                o.price,
                o.currency,
                o.is_active,
                o.updated_at,
                p.id AS product_id,
                p.name AS product_name,
                p.slug AS product_slug,
                p.thumbnail_url,
                r.name AS region_name,
                r.code AS region_code,
                (SELECT COUNT(*) FROM digital_keys dk WHERE dk.offer_id = o.id AND dk.status = 'available') AS available_keys,
                (SELECT COUNT(*) FROM digital_keys dk WHERE dk.offer_id = o.id AND dk.status = 'sold') AS sold_keys
             FROM offers o
             JOIN products p ON p.id = o.product_id
             JOIN regions r ON r.id = o.region_id
             WHERE o.seller_id = :seller_id
             ORDER BY o.updated_at DESC"
        );
        $offersStmt->execute(['seller_id' => $seller['id']]);
        $offers = array_map(static function (array $row): array {
            return [
                'id'             => $row['id'],
                'price'          => (float)$row['price'],
                'currency'       => trim($row['currency']),
                'is_active'      => (bool)$row['is_active'],
                'updated_at'     => $row['updated_at'],
                'product_id'     => $row['product_id'],
                'product_name'   => $row['product_name'],
                'product_slug'   => $row['product_slug'],
                'thumbnail_url'  => $row['thumbnail_url'],
                'region_name'    => $row['region_name'],
                'region_code'    => $row['region_code'],
                'available_keys' => (int)$row['available_keys'],
                'sold_keys'      => (int)$row['sold_keys'],
            ];
        }, $offersStmt->fetchAll());

        $availableTotal = 0;
        $soldTotal = 0;
        foreach ($offers as $of) {
            $availableTotal += $of['available_keys'];
            $soldTotal += $of['sold_keys'];
        }

        $jobsCountStmt = $pdo->prepare('SELECT COUNT(*) FROM import_jobs WHERE seller_id = :seller_id');
        $jobsCountStmt->execute(['seller_id' => $seller['id']]);

        Response::json([
            'seller' => [
                'id'          => $seller['id'],
                'name'        => $seller['name'],
                'slug'        => $seller['slug'],
                'rating'      => (float)$seller['rating'],
                'is_verified' => (bool)$seller['is_verified'],
                'is_active'   => (bool)$seller['is_active'],
                'created_at'  => $seller['created_at'],
            ],
            'stats' => [
                'total_offers'   => count($offers),
                'available_keys' => $availableTotal,
                'sold_keys'      => $soldTotal,
                'total_imports'  => (int)$jobsCountStmt->fetchColumn(),
            ],
            'offers' => $offers,
        ]);
    }

    public static function register(): void
    {
        $user = Auth::requireUser();
        $body = Response::readJsonBody();
        $name = trim((string)($body['store_name'] ?? ''));

        if (mb_strlen($name) < 3 || mb_strlen($name) > 150) {
            Response::error('Store name must be between 3 and 150 characters.', 422);
        }

        $pdo = Database::connection();

        if (self::findSellerByUserId($pdo, $user['id']) !== null) {
            Response::error('You already have an active seller account.', 409);
        }

        $baseSlug = strtolower(trim((string)preg_replace('/[^a-zA-Z0-9]+/', '-', $name), '-'));
        if ($baseSlug === '') {
            $baseSlug = 'seller';
        }
        $slug = $baseSlug . '-' . substr(bin2hex(random_bytes(3)), 0, 6);

        $stmt = $pdo->prepare(
            "INSERT INTO sellers (user_id, name, slug, rating, is_verified, is_active)
             VALUES (:user_id, :name, :slug, 5.00, TRUE, TRUE)
             RETURNING id, user_id, name, slug, rating, is_verified, is_active, created_at"
        );
        $stmt->execute([
            'user_id' => $user['id'],
            'name'    => $name,
            'slug'    => $slug,
        ]);
        $seller = $stmt->fetch();

        Response::json([
            'seller' => [
                'id'          => $seller['id'],
                'name'        => $seller['name'],
                'slug'        => $seller['slug'],
                'rating'      => (float)$seller['rating'],
                'is_verified' => (bool)$seller['is_verified'],
                'is_active'   => (bool)$seller['is_active'],
                'created_at'  => $seller['created_at'],
            ],
        ], 201);
    }

    public static function catalogOptions(): void
    {
        Auth::requireUser();
        $pdo = Database::connection();

        $products = $pdo->query(
            'SELECT id, name, slug FROM products WHERE is_active = TRUE ORDER BY name ASC'
        )->fetchAll();

        $regions = $pdo->query(
            'SELECT id, name, code FROM regions ORDER BY name ASC'
        )->fetchAll();

        Response::json([
            'products' => $products,
            'regions'  => $regions,
        ]);
    }
}
