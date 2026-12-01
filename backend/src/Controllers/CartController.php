<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Auth;
use App\Database;
use App\Response;
use PDO;

final class CartController
{
    public static function getOrCreateActiveCartId(PDO $pdo, string $userId): string
    {
        $stmt = $pdo->prepare(
            "SELECT id FROM carts WHERE user_id = :user_id AND status = 'active' LIMIT 1"
        );
        $stmt->execute(['user_id' => $userId]);
        $cartId = $stmt->fetchColumn();

        if ($cartId !== false) {
            return (string)$cartId;
        }

        $insert = $pdo->prepare(
            "INSERT INTO carts (user_id, status) VALUES (:user_id, 'active') RETURNING id"
        );
        $insert->execute(['user_id' => $userId]);
        return (string)$insert->fetchColumn();
    }

    public static function fetchCartPayload(PDO $pdo, string $userId): array
    {
        $cartId = self::getOrCreateActiveCartId($pdo, $userId);

        $stmt = $pdo->prepare(
            "SELECT
                ci.id AS cart_item_id,
                ci.offer_id,
                ci.quantity,
                o.price,
                o.currency,
                o.is_active AS offer_active,
                p.id AS product_id,
                p.name AS product_name,
                p.slug AS product_slug,
                p.thumbnail_url,
                s.id AS seller_id,
                s.name AS seller_name,
                s.rating AS seller_rating,
                s.is_verified AS seller_verified,
                r.name AS region_name,
                r.code AS region_code,
                (
                    SELECT COUNT(*)
                    FROM digital_keys dk
                    WHERE dk.offer_id = o.id AND dk.status = 'available'
                ) AS available_keys
             FROM cart_items ci
             JOIN offers o ON o.id = ci.offer_id
             JOIN products p ON p.id = o.product_id
             JOIN sellers s ON s.id = o.seller_id
             JOIN regions r ON r.id = o.region_id
             WHERE ci.cart_id = :cart_id
             ORDER BY ci.created_at DESC"
        );
        $stmt->execute(['cart_id' => $cartId]);
        $rows = $stmt->fetchAll();

        $items = [];
        $subtotal = 0.0;

        foreach ($rows as $row) {
            $price = (float)$row['price'];
            $subtotal += $price;
            $items[] = [
                'cart_item_id'    => $row['cart_item_id'],
                'offer_id'        => $row['offer_id'],
                'quantity'        => (int)$row['quantity'],
                'price'           => $price,
                'currency'        => trim($row['currency']),
                'available_keys'  => (int)$row['available_keys'],
                'is_available'    => (bool)$row['offer_active'] && (int)$row['available_keys'] > 0,
                'product_id'      => $row['product_id'],
                'product_name'    => $row['product_name'],
                'product_slug'    => $row['product_slug'],
                'thumbnail_url'   => $row['thumbnail_url'],
                'seller_id'       => $row['seller_id'],
                'seller_name'     => $row['seller_name'],
                'seller_rating'   => (float)$row['seller_rating'],
                'seller_verified' => (bool)$row['seller_verified'],
                'region_name'     => $row['region_name'],
                'region_code'     => $row['region_code'],
            ];
        }

        return [
            'cart_id'  => $cartId,
            'items'    => $items,
            'count'    => count($items),
            'subtotal' => round($subtotal, 2),
            'total'    => round($subtotal, 2),
            'currency' => 'EUR',
        ];
    }

    public static function show(): void
    {
        $user = Auth::requireUser();
        $pdo  = Database::connection();
        Response::json(self::fetchCartPayload($pdo, $user['id']));
    }

    public static function addItem(): void
    {
        $user    = Auth::requireUser();
        $body    = Response::readJsonBody();
        $offerId = trim((string)($body['offer_id'] ?? ''));

        if ($offerId === '') {
            Response::error('offer_id is required.', 422);
        }

        $pdo = Database::connection();

        $check = $pdo->prepare(
            "SELECT o.id,
                    (SELECT COUNT(*) FROM digital_keys dk WHERE dk.offer_id = o.id AND dk.status = 'available') AS available_keys
             FROM offers o
             WHERE o.id = :offer_id AND o.is_active = TRUE
             LIMIT 1"
        );
        $check->execute(['offer_id' => $offerId]);
        $offer = $check->fetch();

        if (!$offer) {
            Response::error('Selected offer is no longer available.', 404);
        }
        if ((int)$offer['available_keys'] < 1) {
            Response::error('This offer is currently out of stock.', 409);
        }

        $cartId = self::getOrCreateActiveCartId($pdo, $user['id']);

        $insert = $pdo->prepare(
            "INSERT INTO cart_items (cart_id, offer_id, quantity)
             VALUES (:cart_id, :offer_id, 1)
             ON CONFLICT (cart_id, offer_id) DO NOTHING"
        );
        $insert->execute([
            'cart_id'  => $cartId,
            'offer_id' => $offerId,
        ]);

        $pdo->prepare('UPDATE carts SET updated_at = NOW() WHERE id = :id')->execute(['id' => $cartId]);

        Response::json(self::fetchCartPayload($pdo, $user['id']), 201);
    }

    public static function removeItem(array $params): void
    {
        $user    = Auth::requireUser();
        $offerId = trim((string)($params['offerId'] ?? ''));

        if ($offerId === '') {
            Response::error('offerId is required.', 400);
        }

        $pdo    = Database::connection();
        $cartId = self::getOrCreateActiveCartId($pdo, $user['id']);

        $del = $pdo->prepare(
            'DELETE FROM cart_items WHERE cart_id = :cart_id AND offer_id = :offer_id'
        );
        $del->execute([
            'cart_id'  => $cartId,
            'offer_id' => $offerId,
        ]);

        $pdo->prepare('UPDATE carts SET updated_at = NOW() WHERE id = :id')->execute(['id' => $cartId]);

        Response::json(self::fetchCartPayload($pdo, $user['id']));
    }

    public static function sync(): void
    {
        $user     = Auth::requireUser();
        $body     = Response::readJsonBody();
        $offerIds = $body['offer_ids'] ?? [];

        if (!is_array($offerIds)) {
            Response::error('offer_ids must be an array.', 422);
        }

        $pdo    = Database::connection();
        $cartId = self::getOrCreateActiveCartId($pdo, $user['id']);

        $insert = $pdo->prepare(
            "INSERT INTO cart_items (cart_id, offer_id, quantity)
             SELECT :cart_id, o.id, 1
             FROM offers o
             WHERE o.id = :offer_id
               AND o.is_active = TRUE
               AND EXISTS (SELECT 1 FROM digital_keys dk WHERE dk.offer_id = o.id AND dk.status = 'available')
             ON CONFLICT (cart_id, offer_id) DO NOTHING"
        );

        foreach ($offerIds as $rawId) {
            if (is_string($rawId) && preg_match('/^[0-9a-fA-F\-]{36}$/', $rawId)) {
                $insert->execute([
                    'cart_id'  => $cartId,
                    'offer_id' => $rawId,
                ]);
            }
        }

        $pdo->prepare('UPDATE carts SET updated_at = NOW() WHERE id = :id')->execute(['id' => $cartId]);

        Response::json(self::fetchCartPayload($pdo, $user['id']));
    }
}
