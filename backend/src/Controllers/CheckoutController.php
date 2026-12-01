<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Auth;
use App\Database;
use App\Response;
use App\Services\CircuitBreaker;
use App\Services\CircuitOpenException;
use App\Services\CodeValidationService;
use App\Services\TransientValidationException;
use Throwable;

final class CheckoutController
{
    public static function checkout(): void
    {
        $user           = Auth::requireUser();
        $body           = Response::readJsonBody();
        $provider       = trim((string)($body['payment_method'] ?? 'simulated_card'));
        $idempotencyKey = trim((string)($body['idempotency_key'] ?? ''));
        $discountCode   = strtoupper(trim((string)($body['discount_code'] ?? '')));

        $allowedProviders = ['simulated_card', 'eneba_wallet_test', 'paypal_sandbox'];
        if (!in_array($provider, $allowedProviders, true)) {
            $provider = 'simulated_card';
        }

        if ($idempotencyKey === '') {
            $idempotencyKey = bin2hex(random_bytes(16));
        }

        $pdo = Database::connection();

        // Idempotency check: return existing order if this payment key already succeeded
        $existingPay = $pdo->prepare(
            'SELECT p.order_id FROM payments p
             JOIN orders o ON o.id = p.order_id
             WHERE p.idempotency_key = :ikey AND o.user_id = :user_id
             LIMIT 1'
        );
        $existingPay->execute([
            'ikey'    => $idempotencyKey,
            'user_id' => $user['id'],
        ]);
        $existingOrderId = $existingPay->fetchColumn();
        if ($existingOrderId !== false) {
            Response::json([
                'order' => OrderController::fetchOrderById($pdo, (string)$existingOrderId, $user['id']),
            ]);
        }

        try {
            $pdo->beginTransaction();

            $cartStmt = $pdo->prepare(
                "SELECT id FROM carts WHERE user_id = :user_id AND status = 'active' FOR UPDATE"
            );
            $cartStmt->execute(['user_id' => $user['id']]);
            $cartId = $cartStmt->fetchColumn();

            if ($cartId === false) {
                $pdo->rollBack();
                Response::error('Your cart is empty.', 400);
            }

            $itemsStmt = $pdo->prepare(
                "SELECT
                    ci.offer_id,
                    o.product_id,
                    o.seller_id,
                    o.price,
                    o.currency,
                    o.is_active AS offer_active,
                    p.name AS product_name,
                    s.name AS seller_name,
                    r.name AS region_name
                 FROM cart_items ci
                 JOIN offers o ON o.id = ci.offer_id
                 JOIN products p ON p.id = o.product_id
                 JOIN sellers s ON s.id = o.seller_id
                 JOIN regions r ON r.id = o.region_id
                 WHERE ci.cart_id = :cart_id"
            );
            $itemsStmt->execute(['cart_id' => $cartId]);
            $cartItems = $itemsStmt->fetchAll();

            if (empty($cartItems)) {
                $pdo->rollBack();
                Response::error('Your cart is empty.', 400);
            }

            $subtotal = 0.0;
            $reservedKeys = [];
            $validator = new CodeValidationService($pdo);
            $encSecret = Database::keyEncryptionSecret();

            // Atomically lock and reserve 1 available digital key per offer (FOR UPDATE SKIP LOCKED)
            $lockKeyStmt = $pdo->prepare(
                "SELECT id, pgp_sym_decrypt(encrypted_key, :secret) AS plain_key
                 FROM digital_keys
                 WHERE offer_id = :offer_id AND status = 'available'
                 ORDER BY created_at ASC
                 FOR UPDATE SKIP LOCKED
                 LIMIT 1"
            );
            $markReservedStmt = $pdo->prepare(
                "UPDATE digital_keys
                 SET status = 'reserved', reserved_at = NOW()
                 WHERE id = :id"
            );
            $markDisabledStmt = $pdo->prepare(
                "UPDATE digital_keys
                 SET status = 'disabled', reserved_at = NULL
                 WHERE id = :id"
            );

            foreach ($cartItems as $item) {
                if (!(bool)$item['offer_active']) {
                    $pdo->rollBack();
                    Response::error("Offer for '{$item['product_name']}' is no longer active.", 409);
                }

                // Reserve & validate key with compensating swap on revoked keys and retry on transient errors
                $validatedKeyId = null;
                for ($swapAttempt = 0; $swapAttempt < 3; $swapAttempt++) {
                    $lockKeyStmt->execute([
                        'offer_id' => $item['offer_id'],
                        'secret'   => $encSecret,
                    ]);
                    $keyRow = $lockKeyStmt->fetch();

                    if (!$keyRow) {
                        $pdo->rollBack();
                        Response::error("Sorry, '{$item['product_name']}' from {$item['seller_name']} just sold out.", 409);
                    }

                    $candidateId  = (string)$keyRow['id'];
                    $candidateKey = (string)$keyRow['plain_key'];

                    // Retry transient validation failures up to 2 times before compensating
                    $valResult = null;
                    for ($vTry = 1; $vTry <= 2; $vTry++) {
                        try {
                            $valResult = $validator->validateKey($candidateKey);
                            break;
                        } catch (TransientValidationException $te) {
                            if ($vTry === 2) {
                                throw $te;
                            }
                            usleep(150_000);
                        }
                    }

                    if ($valResult !== null && $valResult['valid']) {
                        $markReservedStmt->execute(['id' => $candidateId]);
                        $validatedKeyId = $candidateId;
                        break;
                    }

                    // Compensating operation: disable defective/revoked key and try next available key
                    $markDisabledStmt->execute(['id' => $candidateId]);
                    CircuitBreaker::logCompensation(
                        $pdo,
                        'digital_key',
                        $candidateId,
                        'disable_invalid_key_and_swap',
                        (string)($valResult['reason'] ?? 'Validation failed'),
                        ['offer_id' => $item['offer_id'], 'product_name' => $item['product_name']]
                    );
                }

                if ($validatedKeyId === null) {
                    $pdo->rollBack();
                    Response::error("No valid keys currently available for '{$item['product_name']}'.", 409);
                }

                $reservedKeys[$item['offer_id']] = $validatedKeyId;
                $subtotal += (float)$item['price'];
            }

            $subtotal = round($subtotal, 2);
            $discountCodeId = null;
            $appliedCode    = null;
            $discountAmount = 0.0;
            $finalTotal     = $subtotal;

            if ($discountCode !== '') {
                $discEval = DiscountController::evaluate($pdo, $discountCode, $subtotal, true);
                if (!$discEval['valid']) {
                    $pdo->rollBack();
                    Response::error($discEval['error'] ?? 'Invalid discount code.', 422);
                }
                $discountCodeId = (string)$discEval['discount']['id'];
                $appliedCode    = (string)$discEval['discount']['code'];
                $discountAmount = (float)$discEval['discount_amount'];
                $finalTotal     = (float)$discEval['final_total'];

                $pdo->prepare(
                    'UPDATE discount_codes SET used_count = used_count + 1, updated_at = NOW() WHERE id = :id'
                )->execute(['id' => $discountCodeId]);
            }

            $orderNumber = 'ENB-' . gmdate('Ymd') . '-' . strtoupper(substr(bin2hex(random_bytes(4)), 0, 6));

            // Create order
            $orderStmt = $pdo->prepare(
                "INSERT INTO orders (user_id, order_number, status, subtotal, discount_code_id, discount_code, discount_amount, total, currency)
                 VALUES (:user_id, :order_number, 'completed', :subtotal, :discount_code_id, :discount_code, :discount_amount, :total, 'EUR')
                 RETURNING id"
            );
            $orderStmt->execute([
                'user_id'          => $user['id'],
                'order_number'     => $orderNumber,
                'subtotal'         => $subtotal,
                'discount_code_id' => $discountCodeId,
                'discount_code'    => $appliedCode,
                'discount_amount'  => $discountAmount,
                'total'            => $finalTotal,
            ]);
            $orderId = (string)$orderStmt->fetchColumn();

            // Record simulated payment
            $providerRef = 'SIM-' . strtoupper(bin2hex(random_bytes(6)));
            $payStmt = $pdo->prepare(
                "INSERT INTO payments (order_id, provider, provider_reference, amount, currency, status, idempotency_key, paid_at)
                 VALUES (:order_id, :provider, :provider_ref, :amount, 'EUR', 'paid', :ikey, NOW())"
            );
            $payStmt->execute([
                'order_id'     => $orderId,
                'provider'     => $provider,
                'provider_ref' => $providerRef,
                'amount'       => $finalTotal,
                'ikey'         => $idempotencyKey,
            ]);

            // Create order_items, mark keys as sold, and create deliveries
            $orderItemStmt = $pdo->prepare(
                "INSERT INTO order_items (order_id, product_id, offer_id, seller_id, product_name, seller_name, unit_price, quantity, region_name)
                 VALUES (:order_id, :product_id, :offer_id, :seller_id, :product_name, :seller_name, :unit_price, 1, :region_name)
                 RETURNING id"
            );
            $markSoldStmt = $pdo->prepare(
                "UPDATE digital_keys SET status = 'sold' WHERE id = :id"
            );
            $deliveryStmt = $pdo->prepare(
                "INSERT INTO deliveries (order_item_id, digital_key_id, delivered_at, status)
                 VALUES (:order_item_id, :digital_key_id, NOW(), 'delivered')"
            );

            foreach ($cartItems as $item) {
                $orderItemStmt->execute([
                    'order_id'     => $orderId,
                    'product_id'   => $item['product_id'],
                    'offer_id'     => $item['offer_id'],
                    'seller_id'    => $item['seller_id'],
                    'product_name' => $item['product_name'],
                    'seller_name'  => $item['seller_name'],
                    'unit_price'   => (float)$item['price'],
                    'region_name'  => $item['region_name'],
                ]);
                $orderItemId = (string)$orderItemStmt->fetchColumn();
                $keyId = $reservedKeys[$item['offer_id']];

                $markSoldStmt->execute(['id' => $keyId]);
                $deliveryStmt->execute([
                    'order_item_id'  => $orderItemId,
                    'digital_key_id' => $keyId,
                ]);
            }

            // Close cart
            $pdo->prepare("UPDATE carts SET status = 'completed', updated_at = NOW() WHERE id = :id")
                ->execute(['id' => $cartId]);

            $pdo->commit();

            Response::json([
                'order' => OrderController::fetchOrderById($pdo, $orderId, $user['id']),
            ], 201);
        } catch (CircuitOpenException|TransientValidationException $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            CircuitBreaker::logCompensation(
                $pdo,
                'checkout',
                $user['id'],
                'rollback_checkout_on_validator_outage',
                $e->getMessage(),
                ['idempotency_key' => $idempotencyKey]
            );
            Response::error(
                'Key validation service is temporarily unavailable; your payment was not charged and reserved keys were released. Please retry shortly.',
                503
            );
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
            Response::error('Checkout failed: ' . $e->getMessage(), 500);
        }
    }
}
