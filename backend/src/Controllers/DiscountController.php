<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Auth;
use App\Database;
use App\Response;
use PDO;

final class DiscountController
{
    /**
     * Evaluates a discount code against a subtotal.
     * When $forUpdate is true (inside checkout transaction), locks the row to
     * prevent concurrent over-redemption of max_uses.
     *
     * @return array{valid: bool, error?: string, discount?: array, discount_amount?: float, final_total?: float}
     */
    public static function evaluate(PDO $pdo, string $rawCode, float $subtotal, bool $forUpdate = false): array
    {
        $code = strtoupper(trim($rawCode));
        if ($code === '') {
            return ['valid' => false, 'error' => 'Please enter a discount code.'];
        }

        $lockSql = $forUpdate ? ' FOR UPDATE' : '';
        $stmt = $pdo->prepare(
            "SELECT id, code, description, discount_type, discount_value,
                    min_order_amount, max_uses, used_count, is_active, starts_at, ends_at
             FROM discount_codes
             WHERE UPPER(code) = :code
             LIMIT 1{$lockSql}"
        );
        $stmt->execute(['code' => $code]);
        $row = $stmt->fetch();

        if (!$row) {
            return ['valid' => false, 'error' => "Discount code '{$code}' does not exist."];
        }
        if (!(bool)$row['is_active']) {
            return ['valid' => false, 'error' => "Discount code '{$code}' is no longer active."];
        }

        $now = time();
        if ($row['starts_at'] !== null && strtotime((string)$row['starts_at']) > $now) {
            return ['valid' => false, 'error' => "Discount code '{$code}' is not active yet."];
        }
        if ($row['ends_at'] !== null && strtotime((string)$row['ends_at']) < $now) {
            return ['valid' => false, 'error' => "Discount code '{$code}' has expired."];
        }
        if ($row['max_uses'] !== null && (int)$row['used_count'] >= (int)$row['max_uses']) {
            return ['valid' => false, 'error' => "Discount code '{$code}' has reached its usage limit."];
        }

        $minAmount = (float)$row['min_order_amount'];
        if ($subtotal < $minAmount) {
            return [
                'valid' => false,
                'error' => sprintf("Code '%s' requires a minimum order of €%.2f.", $code, $minAmount),
            ];
        }

        $value = (float)$row['discount_value'];
        if ($row['discount_type'] === 'percentage') {
            $discountAmount = round($subtotal * min(100.0, $value) / 100.0, 2);
        } else {
            $discountAmount = round(min($subtotal, $value), 2);
        }

        $finalTotal = round(max(0.0, $subtotal - $discountAmount), 2);

        return [
            'valid'           => true,
            'discount'        => [
                'id'               => $row['id'],
                'code'             => $row['code'],
                'description'      => $row['description'],
                'discount_type'    => $row['discount_type'],
                'discount_value'   => $value,
                'min_order_amount' => $minAmount,
                'max_uses'         => $row['max_uses'] !== null ? (int)$row['max_uses'] : null,
                'used_count'       => (int)$row['used_count'],
            ],
            'discount_amount' => $discountAmount,
            'final_total'     => $finalTotal,
        ];
    }

    public static function validate(): void
    {
        $user = Auth::requireUser();
        $body = Response::readJsonBody();
        $code = trim((string)($body['code'] ?? ''));

        $pdo = Database::connection();

        if (isset($body['subtotal']) && is_numeric($body['subtotal'])) {
            $subtotal = max(0.0, (float)$body['subtotal']);
        } else {
            $cart     = CartController::fetchCartPayload($pdo, $user['id']);
            $subtotal = (float)$cart['subtotal'];
        }

        $result = self::evaluate($pdo, $code, $subtotal, false);
        if (!$result['valid']) {
            Response::error($result['error'] ?? 'Invalid discount code.', 422);
        }

        Response::json([
            'valid'           => true,
            'discount'        => $result['discount'],
            'subtotal'        => round($subtotal, 2),
            'discount_amount' => $result['discount_amount'],
            'final_total'     => $result['final_total'],
            'currency'        => 'EUR',
        ]);
    }
}
