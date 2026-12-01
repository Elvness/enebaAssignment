<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Auth;
use App\Database;
use App\Response;
use PDO;

final class OrderController
{
    public static function index(): void
    {
        $user = Auth::requireUser();
        $pdo  = Database::connection();

        $stmt = $pdo->prepare(
            "SELECT
                o.id, o.order_number, o.status, o.subtotal, o.discount_code, o.discount_amount,
                o.total, o.currency, o.created_at,
                pay.provider AS payment_provider,
                pay.provider_reference,
                pay.status AS payment_status,
                pay.paid_at
             FROM orders o
             LEFT JOIN payments pay ON pay.order_id = o.id
             WHERE o.user_id = :user_id
             ORDER BY o.created_at DESC"
        );
        $stmt->execute(['user_id' => $user['id']]);
        $orders = $stmt->fetchAll();

        $result = [];
        foreach ($orders as $order) {
            $result[] = self::hydrateOrder($pdo, $order);
        }

        Response::json(['orders' => $result]);
    }

    public static function show(array $params): void
    {
        $user    = Auth::requireUser();
        $orderId = trim((string)($params['id'] ?? ''));

        if ($orderId === '') {
            Response::error('Order ID is required.', 400);
        }

        $pdo   = Database::connection();
        $order = self::fetchOrderById($pdo, $orderId, $user['id']);

        if ($order === null) {
            Response::error('Order not found.', 404);
        }

        Response::json(['order' => $order]);
    }

    public static function receipt(array $params): void
    {
        $user    = Auth::requireUser();
        $orderId = trim((string)($params['id'] ?? ''));

        if ($orderId === '') {
            Response::error('Order ID is required.', 400);
        }

        $pdo   = Database::connection();
        $order = self::fetchOrderById($pdo, $orderId, $user['id']);

        if ($order === null) {
            Response::error('Order not found.', 404);
        }

        $lines = [
            '============================================================',
            '                  ENEBA DIGITAL MARKETPLACE                 ',
            '                    INVOICE / RECEIPT                       ',
            '============================================================',
            'Order Number : ' . $order['order_number'],
            'Order Date   : ' . $order['created_at'],
            'Order Status : ' . strtoupper((string)$order['status']),
            'Buyer        : ' . $user['name'] . ' <' . $user['email'] . '>',
            'Payment      : ' . ($order['payment_provider'] ?? 'simulated') . ' (' . ($order['provider_reference'] ?? 'N/A') . ')',
            '------------------------------------------------------------',
            'ITEMS & DIGITAL ACTIVATION KEYS',
            '------------------------------------------------------------',
        ];

        foreach ($order['items'] as $idx => $item) {
            $num = $idx + 1;
            $lines[] = sprintf('%d. %s', $num, $item['product_name']);
            $lines[] = sprintf(
                '   Seller: %s | Region: %s | Qty: %d | Price: €%.2f',
                $item['seller_name'],
                $item['region_name'] ?? 'GLOBAL',
                $item['quantity'],
                $item['unit_price']
            );
            if (!empty($item['digital_key'])) {
                $lines[] = '   Digital Key: ' . $item['digital_key'];
            }
        }

        $lines[] = '------------------------------------------------------------';
        $lines[] = sprintf('Subtotal     : €%.2f', $order['subtotal']);
        if (!empty($order['discount_code']) && $order['discount_amount'] > 0) {
            $lines[] = sprintf('Discount (%s): -€%.2f', $order['discount_code'], $order['discount_amount']);
        }
        $lines[] = sprintf('TOTAL PAID   : €%.2f %s', $order['total'], $order['currency']);
        $lines[] = '============================================================';
        $lines[] = 'Thank you for shopping on Eneba!';

        $text = implode("\n", $lines) . "\n";

        http_response_code(200);
        header('Content-Type: text/plain; charset=utf-8');
        header('Content-Disposition: attachment; filename="invoice-' . $order['order_number'] . '.txt"');
        echo $text;
        exit;
    }

    public static function fetchOrderById(PDO $pdo, string $orderId, string $userId): ?array
    {
        $stmt = $pdo->prepare(
            "SELECT
                o.id, o.order_number, o.status, o.subtotal, o.discount_code, o.discount_amount,
                o.total, o.currency, o.created_at,
                pay.provider AS payment_provider,
                pay.provider_reference,
                pay.status AS payment_status,
                pay.paid_at
             FROM orders o
             LEFT JOIN payments pay ON pay.order_id = o.id
             WHERE o.id = :order_id AND o.user_id = :user_id
             LIMIT 1"
        );
        $stmt->execute([
            'order_id' => $orderId,
            'user_id'  => $userId,
        ]);
        $order = $stmt->fetch();

        if (!$order) {
            return null;
        }

        return self::hydrateOrder($pdo, $order);
    }

    private static function hydrateOrder(PDO $pdo, array $order): array
    {
        $secret = Database::keyEncryptionSecret();

        $itemsStmt = $pdo->prepare(
            "SELECT
                oi.id,
                oi.product_id,
                oi.offer_id,
                oi.product_name,
                oi.seller_name,
                oi.unit_price,
                oi.quantity,
                oi.region_name,
                p.slug AS product_slug,
                p.thumbnail_url,
                d.status AS delivery_status,
                d.delivered_at,
                pgp_sym_decrypt(dk.encrypted_key, :secret) AS digital_key
             FROM order_items oi
             LEFT JOIN products p ON p.id = oi.product_id
             LEFT JOIN deliveries d ON d.order_item_id = oi.id
             LEFT JOIN digital_keys dk ON dk.id = d.digital_key_id
             WHERE oi.order_id = :order_id"
        );
        $itemsStmt->execute([
            'order_id' => $order['id'],
            'secret'   => $secret,
        ]);

        $items = array_map(static function (array $row): array {
            return [
                'id'              => $row['id'],
                'product_id'      => $row['product_id'],
                'product_slug'    => $row['product_slug'],
                'product_name'    => $row['product_name'],
                'thumbnail_url'   => $row['thumbnail_url'],
                'seller_name'     => $row['seller_name'],
                'unit_price'      => (float)$row['unit_price'],
                'quantity'        => (int)$row['quantity'],
                'region_name'     => $row['region_name'],
                'delivery_status' => $row['delivery_status'],
                'delivered_at'    => $row['delivered_at'],
                'digital_key'     => $row['digital_key'],
            ];
        }, $itemsStmt->fetchAll());

        return [
            'id'                 => $order['id'],
            'order_number'       => $order['order_number'],
            'status'             => $order['status'],
            'subtotal'           => (float)$order['subtotal'],
            'discount_code'      => $order['discount_code'] ?? null,
            'discount_amount'    => (float)($order['discount_amount'] ?? 0),
            'total'              => (float)$order['total'],
            'currency'           => trim($order['currency']),
            'created_at'         => $order['created_at'],
            'payment_provider'   => $order['payment_provider'],
            'provider_reference' => $order['provider_reference'],
            'payment_status'     => $order['payment_status'],
            'paid_at'            => $order['paid_at'],
            'items'              => $items,
        ];
    }
}
