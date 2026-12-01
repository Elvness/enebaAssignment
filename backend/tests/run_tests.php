<?php

declare(strict_types=1);

/**
 * Eneba Marketplace — End-to-End & Resilience Test Suite
 *
 * Covers:
 *  1. Database-driven Homepage blocks
 *  2. Typo-tolerant Search (pg_trgm)
 *  3. Store Filtering, Sorting & Pagination
 *  4. Authentication & Protected Routes
 *  5. Cart, Idempotent Checkout & Decrypted Digital Key Delivery
 *  6. Per-User Rate Limiting Isolation (User A throttled -> User B unaffected)
 *  7. Seller Account & Chunked Parallel CSV Upload (600 rows, duplicates & invalid codes)
 *  8. Code Validation Circuit Breaker (CLOSED -> OPEN), Retries & Compensating Rollbacks
 *  9. Checkout Compensating Swap (revoked key disabled & healthy key delivered)
 *
 * Run inside Docker:
 *   docker compose exec backend php /app/tests/run_tests.php
 */

require dirname(__DIR__) . '/src/Database.php';

use App\Database;

$baseUrl = rtrim(getenv('TEST_API_URL') ?: 'http://127.0.0.1:8080', '/');
$pdo     = Database::connection();

$passed = 0;
$failed = 0;

function assertTrue(bool $cond, string $message): void
{
    if (!$cond) {
        throw new RuntimeException("Assertion failed: {$message}");
    }
}

function assertEquals(mixed $expected, mixed $actual, string $message): void
{
    if ($expected !== $actual) {
        $exp = json_encode($expected);
        $act = json_encode($actual);
        throw new RuntimeException("Assertion failed ({$message}): expected {$exp}, got {$act}");
    }
}

function apiRequest(
    string $method,
    string $path,
    ?array $jsonBody = null,
    ?string $token = null,
    array $extraHeaders = []
): array {
    global $baseUrl;
    $headers = array_merge(['Accept: application/json'], $extraHeaders);
    $content = null;

    if ($token !== null) {
        $headers[] = "Authorization: Bearer {$token}";
    }
    if ($jsonBody !== null) {
        $headers[] = 'Content-Type: application/json';
        $content   = json_encode($jsonBody);
    }

    $ctx = stream_context_create([
        'http' => [
            'method'        => $method,
            'header'        => implode("\r\n", $headers) . "\r\n",
            'content'       => $content ?? '',
            'ignore_errors' => true,
            'timeout'       => 15,
        ],
    ]);

    $raw = @file_get_contents($baseUrl . $path, false, $ctx);
    $responseHeaders = $http_response_header ?? [];
    $status = 0;
    $parsedHeaders = [];

    foreach ($responseHeaders as $idx => $line) {
        if ($idx === 0 && preg_match('#HTTP/\S+\s+(\d{3})#', $line, $m)) {
            $status = (int)$m[1];
        } elseif (str_contains($line, ':')) {
            [$k, $v] = explode(':', $line, 2);
            $parsedHeaders[strtolower(trim($k))] = trim($v);
        }
    }

    return [
        'status'  => $status,
        'headers' => $parsedHeaders,
        'body'    => is_string($raw) ? (json_decode($raw, true) ?? ['raw' => $raw]) : [],
    ];
}

function uploadCsv(string $path, string $filename, string $csvContent, string $token, array $fields = []): array
{
    global $baseUrl;
    $boundary = '----EnebaTestBoundary' . bin2hex(random_bytes(8));
    $body     = '';

    foreach ($fields as $name => $value) {
        $body .= "--{$boundary}\r\n";
        $body .= "Content-Disposition: form-data; name=\"{$name}\"\r\n\r\n";
        $body .= "{$value}\r\n";
    }

    $body .= "--{$boundary}\r\n";
    $body .= "Content-Disposition: form-data; name=\"file\"; filename=\"{$filename}\"\r\n";
    $body .= "Content-Type: text/csv\r\n\r\n";
    $body .= $csvContent . "\r\n";
    $body .= "--{$boundary}--\r\n";

    $ctx = stream_context_create([
        'http' => [
            'method'        => 'POST',
            'header'        => "Authorization: Bearer {$token}\r\nContent-Type: multipart/form-data; boundary={$boundary}\r\n",
            'content'       => $body,
            'ignore_errors' => true,
            'timeout'       => 20,
        ],
    ]);

    $raw = @file_get_contents($baseUrl . $path, false, $ctx);
    $status = 0;
    foreach ($http_response_header ?? [] as $idx => $line) {
        if ($idx === 0 && preg_match('#HTTP/\S+\s+(\d{3})#', $line, $m)) {
            $status = (int)$m[1];
        }
    }

    return [
        'status' => $status,
        'body'   => is_string($raw) ? (json_decode($raw, true) ?? []) : [],
    ];
}

function runScenario(string $name, callable $fn): void
{
    global $passed, $failed;
    try {
        $t0 = microtime(true);
        $fn();
        $ms = (int)round((microtime(true) - $t0) * 1000);
        echo "[PASS] {$name} ({$ms}ms)\n";
        $passed++;
    } catch (Throwable $e) {
        echo "[FAIL] {$name}: {$e->getMessage()}\n";
        $failed++;
    }
}

$runId = substr(bin2hex(random_bytes(4)), 0, 8);
$userAToken = '';
$userBToken = '';
$userAEmail = "test-a-{$runId}@eneba.test";
$userBEmail = "test-b-{$runId}@eneba.test";

echo "=== Eneba Marketplace Backend Test Suite ({$baseUrl}) ===\n\n";

// Reset rate limits and ensure healthy validator before starting
$pdo->exec('DELETE FROM rate_limits');
$pdo->exec("UPDATE circuit_breakers SET state = 'CLOSED', failure_count = 0, simulated_mode = 'healthy', opened_at = NULL WHERE service_name = 'code_validation_service'");

// Scenario 1: Database-Driven Homepage
runScenario('1. Database-driven Homepage blocks', function (): void {
    $res = apiRequest('GET', '/api/homepage');
    assertEquals(200, $res['status'], 'HTTP 200');
    $sections = $res['body']['sections'] ?? [];
    assertTrue(count($sections) >= 4, 'At least 4 homepage blocks from DB');
    $types = array_column($sections, 'section_type');
    assertTrue(in_array('hero_banner', $types, true), 'Includes hero_banner');
    assertTrue(in_array('product_grid', $types, true), 'Includes product_grid');
});

// Scenario 2: Typo-Tolerant Search (pg_trgm)
runScenario('2. Typo-tolerant Search (pg_trgm)', function (): void {
    $res = apiRequest('GET', '/api/search?q=' . urlencode('eldn rng'));
    assertEquals(200, $res['status'], 'HTTP 200');
    $slugs = array_column($res['body']['results'] ?? [], 'slug');
    assertTrue(in_array('elden-ring-steam', $slugs, true), 'Matches Elden Ring despite typos');

    $res2 = apiRequest('GET', '/api/search?q=' . urlencode('cyberpnk'));
    $slugs2 = array_column($res2['body']['results'] ?? [], 'slug');
    assertTrue(in_array('cyberpunk-2077-ultimate', $slugs2, true), 'Matches Cyberpunk despite typo');
});

// Scenario 3: Store Filtering, Sorting & Pagination
runScenario('3. Store catalog filters & price_asc sorting', function (): void {
    $res = apiRequest('GET', '/api/products?max_price=20&sort=price_asc&limit=10');
    assertEquals(200, $res['status'], 'HTTP 200');
    $items = $res['body']['items'] ?? [];
    assertTrue(count($items) > 0, 'Returns products under €20');
    $prev = 0.0;
    foreach ($items as $item) {
        assertTrue($item['min_price'] <= 20.0, 'Respects max_price <= 20');
        assertTrue($item['min_price'] >= $prev, 'Sorted ascending by price');
        $prev = (float)$item['min_price'];
    }
});

// Scenario 4: Authentication & Protected Routes
runScenario('4. Auth registration, login & protected route enforcement', function () use (&$userAToken, &$userBToken, $userAEmail, $userBEmail): void {
    $unauth = apiRequest('GET', '/api/orders');
    assertEquals(401, $unauth['status'], 'Guest blocked from /api/orders');

    $regA = apiRequest('POST', '/api/auth/register', [
        'name'     => 'Test Buyer A',
        'email'    => $userAEmail,
        'password' => 'Secret123!',
    ]);
    assertEquals(201, $regA['status'], 'User A registered');
    $userAToken = (string)$regA['body']['token'];

    $dup = apiRequest('POST', '/api/auth/register', [
        'name'     => 'Duplicate A',
        'email'    => $userAEmail,
        'password' => 'Secret123!',
    ]);
    assertEquals(409, $dup['status'], 'Duplicate email rejected');

    $regB = apiRequest('POST', '/api/auth/register', [
        'name'     => 'Test Buyer B',
        'email'    => $userBEmail,
        'password' => 'Secret123!',
    ]);
    assertEquals(201, $regB['status'], 'User B registered');
    $userBToken = (string)$regB['body']['token'];

    $me = apiRequest('GET', '/api/auth/me', null, $userAToken);
    assertEquals(200, $me['status'], 'Authenticated /api/auth/me works');
    assertEquals($userAEmail, $me['body']['user']['email'], 'Matches User A email');
});

// Scenario 5: Cart, Idempotent Checkout & Digital Key Delivery
runScenario('5. Cart, idempotent checkout & decrypted key delivery', function () use ($userAToken): void {
    $prod = apiRequest('GET', '/api/products/hollow-knight-steam');
    assertEquals(200, $prod['status'], 'Product detail loaded');
    $offerId = (string)$prod['body']['offers'][0]['id'];

    $add = apiRequest('POST', '/api/cart/items', ['offer_id' => $offerId], $userAToken);
    assertEquals(201, $add['status'], 'Offer added to cart');
    assertEquals(1, $add['body']['count'], 'Cart count is 1');

    $ikey = 'test-idem-' . bin2hex(random_bytes(6));
    $chk1 = apiRequest('POST', '/api/checkout', [
        'payment_method'  => 'simulated_card',
        'idempotency_key' => $ikey,
    ], $userAToken);
    assertEquals(201, $chk1['status'], 'First checkout succeeded');
    $orderId1 = (string)$chk1['body']['order']['id'];
    $key1     = (string)$chk1['body']['order']['items'][0]['digital_key'];
    assertTrue(str_starts_with($key1, 'ENB-'), 'Decrypted digital key returned');

    // Replay same idempotency key -> must return identical order without double charge
    $chk2 = apiRequest('POST', '/api/checkout', [
        'payment_method'  => 'simulated_card',
        'idempotency_key' => $ikey,
    ], $userAToken);
    assertEquals(200, $chk2['status'], 'Idempotent replay returns 200');
    assertEquals($orderId1, (string)$chk2['body']['order']['id'], 'Same order ID returned');
});

// Scenario 6: Per-User Rate Limiting Isolation
runScenario('6. Per-user rate limiting isolation (User A 429, User B 200)', function () use ($userAToken, $userBToken): void {
    $hit429 = false;
    for ($i = 1; $i <= 65; $i++) {
        $res = apiRequest('GET', '/api/search?q=elden', null, $userAToken);
        if ($res['status'] === 429) {
            $hit429 = true;
            assertTrue(isset($res['headers']['retry-after']), 'Retry-After header present');
            assertEquals('0', $res['headers']['x-ratelimit-remaining'] ?? '', 'Remaining is 0');
            break;
        }
    }
    assertTrue($hit429, 'User A hit 429 after exceeding 60 req/min search limit');

    // User B must have a separate bucket and still get 200 OK
    $resB = apiRequest('GET', '/api/search?q=elden', null, $userBToken);
    assertEquals(200, $resB['status'], 'User B unaffected by User A rate limit');
});

// Clear search rate limit for User A before remaining tests
$pdo->exec('DELETE FROM rate_limits');

// Scenario 7: Seller Account + Chunked Parallel CSV Upload
runScenario('7. Seller activation & chunked parallel CSV upload (600 rows)', function () use ($userAToken, $runId): void {
    $reg = apiRequest('POST', '/api/seller/register', ['store_name' => "TestSeller {$runId}"], $userAToken);
    assertEquals(201, $reg['status'], 'Seller account activated');

    // Build 600-row CSV: 595 valid, 3 duplicates, 2 invalid revoked keys
    $lines = ['product_slug,region_code,price,currency,digital_key'];
    for ($i = 1; $i <= 595; $i++) {
        $lines[] = sprintf('stardew-valley-steam,GLOBAL,8.99,EUR,TST-%s-%05d', strtoupper($runId), $i);
    }
    for ($d = 1; $d <= 3; $d++) {
        $lines[] = sprintf('stardew-valley-steam,GLOBAL,8.99,EUR,TST-%s-%05d', strtoupper($runId), $d);
    }
    $lines[] = 'stardew-valley-steam,GLOBAL,8.99,EUR,REVOKED-KEY-00001';
    $lines[] = 'stardew-valley-steam,GLOBAL,8.99,EUR,INVALID-KEY-00002';

    $up = uploadCsv('/api/seller/imports', 'test-600.csv', implode("\n", $lines), $userAToken, [
        'chunk_size' => '100',
    ]);
    assertEquals(202, $up['status'], 'Upload accepted asynchronously (202)');
    $jobId = (string)$up['body']['job']['id'];
    assertEquals(6, (int)$up['body']['job']['total_chunks'], 'Split into 6 chunks of 100 rows');

    // Poll up to 20s for background worker pool to complete
    $finalJob = null;
    for ($wait = 0; $wait < 40; $wait++) {
        usleep(500_000);
        $poll = apiRequest('GET', "/api/seller/imports/{$jobId}", null, $userAToken);
        $st = $poll['body']['job']['status'] ?? '';
        if (in_array($st, ['completed', 'completed_with_errors', 'failed'], true)) {
            $finalJob = $poll['body']['job'];
            break;
        }
    }

    assertTrue($finalJob !== null, 'Background worker pool finished job within 20s');
    assertEquals('completed_with_errors', $finalJob['status'], 'Marked completed_with_errors due to 2 revoked keys');
    assertEquals(595, (int)$finalJob['inserted_rows'], 'Inserted 595 valid keys');
    assertEquals(3, (int)$finalJob['duplicate_rows'], 'Skipped 3 duplicate keys');
    assertEquals(2, (int)$finalJob['failed_rows'], 'Rejected 2 revoked/invalid keys');
});

// Scenario 8: Circuit Breaker Outage -> Automatic Exponential-Backoff Retry -> Recovery
runScenario('8. Circuit breaker trips on outage, logs compensations & recovers automatically', function () use ($userAToken, $runId): void {
    $outage = apiRequest('POST', '/api/system/validator/mode', ['mode' => 'outage'], $userAToken);
    assertEquals(200, $outage['status'], 'Validator set to outage');

    $lines = ['product_slug,region_code,price,currency,digital_key'];
    for ($i = 1; $i <= 50; $i++) {
        $lines[] = sprintf('stardew-valley-steam,GLOBAL,8.99,EUR,CBR-%s-%05d', strtoupper($runId), $i);
    }

    $up = uploadCsv('/api/seller/imports', 'outage-test.csv', implode("\n", $lines), $userAToken, [
        'chunk_size' => '25',
    ]);
    assertEquals(202, $up['status'], 'Outage CSV queued');
    $jobId = (string)$up['body']['job']['id'];

    // Wait briefly for worker to hit outage and schedule automatic retry
    sleep(1);
    $res = apiRequest('GET', '/api/system/resilience', null, $userAToken);
    assertTrue(($res['body']['circuit_breaker']['failure_count'] ?? 0) >= 1 || ($res['body']['circuit_breaker']['state'] ?? '') === 'OPEN', 'Circuit breaker recorded upstream failure');
    assertTrue(count($res['body']['compensation_logs'] ?? []) >= 1, 'Compensation log recorded rollback_and_auto_retry');

    // Recover validator to healthy — workers must pick up retrying chunks AUTOMATICALLY (no manual retry call!)
    apiRequest('POST', '/api/system/validator/mode', ['mode' => 'healthy'], $userAToken);

    $recovered = false;
    for ($w = 0; $w < 30; $w++) {
        usleep(500_000);
        $poll = apiRequest('GET', "/api/seller/imports/{$jobId}", null, $userAToken);
        if (($poll['body']['job']['status'] ?? '') === 'completed') {
            $recovered = true;
            assertEquals(50, (int)$poll['body']['job']['inserted_rows'], 'All 50 keys inserted automatically after recovery');
            break;
        }
    }
    assertTrue($recovered, 'Job recovered automatically without manual retry');
});

// Scenario 9: Checkout Compensating Key Swap on Revoked Key
runScenario('9. Checkout disables revoked key & swaps in healthy key automatically', function () use ($userBToken, $pdo, $runId): void {
    $encSecret = Database::keyEncryptionSecret();
    $offerId = (string)$pdo->query("SELECT id FROM offers WHERE is_active = TRUE LIMIT 1")->fetchColumn();

    // Insert a revoked key with an older timestamp so FOR UPDATE picks it first
    $badKey = 'REVOKED-SWAP-' . strtoupper($runId);
    $stmt = $pdo->prepare(
        "INSERT INTO digital_keys (offer_id, encrypted_key, key_hash, status, created_at)
         VALUES (:offer_id, pgp_sym_encrypt(:k, :s), encode(digest(:k2, 'sha256'), 'hex'), 'available', NOW() - INTERVAL '10 years')
         RETURNING id"
    );
    $stmt->execute(['offer_id' => $offerId, 'k' => $badKey, 's' => $encSecret, 'k2' => $badKey]);
    $badKeyId = (string)$stmt->fetchColumn();

    apiRequest('POST', '/api/cart/items', ['offer_id' => $offerId], $userBToken);
    $chk = apiRequest('POST', '/api/checkout', [
        'payment_method'  => 'eneba_wallet_test',
        'idempotency_key' => 'swap-' . $runId,
    ], $userBToken);
    assertEquals(201, $chk['status'], 'Checkout succeeded via compensating swap');

    $deliveredKey = (string)$chk['body']['order']['items'][0]['digital_key'];
    assertTrue($deliveredKey !== $badKey, 'Buyer did NOT receive the revoked key');

    $badStatus = (string)$pdo->query("SELECT status FROM digital_keys WHERE id = '{$badKeyId}'")->fetchColumn();
    assertEquals('disabled', $badStatus, 'Revoked key was automatically marked disabled');
});

// Scenario 10: Admin RBAC, Promo Code Creation & Discounted Checkout
runScenario('10. Admin RBAC, discount code creation & discounted purchase', function () use ($userAToken, $userBToken, $runId): void {
    // Non-admin user must receive 403 Forbidden
    $forbidden = apiRequest('GET', '/api/admin/overview', null, $userAToken);
    assertEquals(403, $forbidden['status'], 'Regular user blocked from /api/admin/overview (403)');

    // Sign in as seeded admin
    $adminLogin = apiRequest('POST', '/api/auth/login', [
        'email'    => 'admin@eneba.local',
        'password' => 'Admin1234!',
    ]);
    assertEquals(200, $adminLogin['status'], 'Admin login succeeded');
    $adminToken = (string)$adminLogin['body']['token'];
    assertEquals('admin', $adminLogin['body']['user']['role'], 'Admin role returned');

    // Create a 20% off promo code with max_uses = 1
    $promoCode = 'TEST20-' . strtoupper(substr($runId, 0, 4));
    $created = apiRequest('POST', '/api/admin/discounts', [
        'code'             => $promoCode,
        'description'      => 'Automated test promo',
        'discount_type'    => 'percentage',
        'discount_value'   => 20,
        'min_order_amount' => 5,
        'max_uses'         => 1,
    ], $adminToken);
    assertEquals(201, $created['status'], 'Admin created promo code');

    // Buyer adds offer to cart, validates promo code, and checks out
    $prod = apiRequest('GET', '/api/products/elden-ring-steam');
    $offer = $prod['body']['offers'][0];
    apiRequest('POST', '/api/cart/items', ['offer_id' => $offer['id']], $userBToken);

    $val = apiRequest('POST', '/api/discounts/validate', [
        'code'     => $promoCode,
        'subtotal' => (float)$offer['price'],
    ], $userBToken);
    assertEquals(200, $val['status'], 'Promo code validated');
    $expectedDiscount = round((float)$offer['price'] * 0.20, 2);
    assertEquals($expectedDiscount, (float)$val['body']['discount_amount'], 'Exact 20% discount computed');

    $chk = apiRequest('POST', '/api/checkout', [
        'payment_method'  => 'simulated_card',
        'idempotency_key' => 'disc-' . $runId,
        'discount_code'   => $promoCode,
    ], $userBToken);
    assertEquals(201, $chk['status'], 'Discounted checkout succeeded');
    assertEquals($promoCode, $chk['body']['order']['discount_code'], 'Order recorded discount_code');
    assertEquals($expectedDiscount, (float)$chk['body']['order']['discount_amount'], 'Order recorded discount_amount');

    // Second validation must fail because max_uses = 1 is now exhausted
    $exhausted = apiRequest('POST', '/api/discounts/validate', [
        'code'     => $promoCode,
        'subtotal' => 50,
    ], $userAToken);
    assertEquals(422, $exhausted['status'], 'Exhausted max_uses promo code rejected');
});

// Scenario 11: Password Reset Flow (password_reset_tokens + session revocation)
runScenario('11. Password reset token generation, password update & session revocation', function () use ($runId): void {
    $email = "reset-{$runId}@eneba.test";
    $reg = apiRequest('POST', '/api/auth/register', [
        'name'     => 'Reset Tester',
        'email'    => $email,
        'password' => 'OldPass123!',
    ]);
    assertEquals(201, $reg['status'], 'User registered');
    $oldToken = (string)$reg['body']['token'];

    $forgot = apiRequest('POST', '/api/auth/forgot-password', ['email' => $email]);
    assertEquals(200, $forgot['status'], 'Forgot password generated token');
    $resetToken = (string)($forgot['body']['demo_reset_token'] ?? '');
    assertTrue($resetToken !== '', 'Demo reset token returned');

    $reset = apiRequest('POST', '/api/auth/reset-password', [
        'email'        => $email,
        'token'        => $resetToken,
        'new_password' => 'NewPass456!',
    ]);
    assertEquals(200, $reset['status'], 'Password updated cleanly');

    // Old session must be revoked
    $oldMe = apiRequest('GET', '/api/auth/me', null, $oldToken);
    assertEquals(401, $oldMe['status'], 'Old session revoked after password reset');

    // New password must work
    $newLogin = apiRequest('POST', '/api/auth/login', [
        'email'    => $email,
        'password' => 'NewPass456!',
    ]);
    assertEquals(200, $newLogin['status'], 'Login succeeded with new password');
});

// Scenario 12: Admin Products CRUD, Homepage CMS & Order Receipt Download
runScenario('12. Admin catalog/CMS creation & order invoice receipt download', function () use ($userBToken, $runId): void {
    $adminLogin = apiRequest('POST', '/api/auth/login', [
        'email'    => 'admin@eneba.local',
        'password' => 'Admin1234!',
    ]);
    $adminToken = (string)$adminLogin['body']['token'];

    $prodRes = apiRequest('POST', '/api/admin/products', [
        'name'         => "Test Game {$runId}",
        'slug'         => "test-game-{$runId}",
        'product_type' => 'game_key',
        'developer'    => 'Test Studio',
    ], $adminToken);
    assertEquals(201, $prodRes['status'], 'Admin created product');

    $secRes = apiRequest('POST', '/api/admin/homepage/sections', [
        'title'        => "Flash Block {$runId}",
        'section_type' => 'deals_grid',
        'position'     => 99,
    ], $adminToken);
    assertEquals(201, $secRes['status'], 'Admin created homepage section');
    $secId = (string)$secRes['body']['section']['id'];

    $toggleSec = apiRequest('POST', "/api/admin/homepage/sections/{$secId}/toggle", [], $adminToken);
    assertEquals(200, $toggleSec['status'], 'Admin toggled homepage section');
    assertEquals(false, $toggleSec['body']['section']['is_active'], 'Section hidden cleanly');

    // Download receipt for User B's latest order
    $orders = apiRequest('GET', '/api/orders', null, $userBToken);
    $orderId = (string)$orders['body']['orders'][0]['id'];
    $receipt = apiRequest('GET', "/api/orders/{$orderId}/receipt", null, $userBToken);
    assertEquals(200, $receipt['status'], 'Receipt endpoint returned 200');
    assertTrue(str_contains((string)($receipt['body']['raw'] ?? ''), 'INVOICE / RECEIPT'), 'Receipt text contains invoice header');
});

// Scenario 13: User Profile View, Update & Session Listing
runScenario('13. User profile view, display name update & active sessions', function () use ($userAToken, $userAEmail): void {
    $prof = apiRequest('GET', '/api/profile', null, $userAToken);
    assertEquals(200, $prof['status'], 'Profile loaded');
    assertEquals($userAEmail, $prof['body']['user']['email'], 'Profile matches user email');
    assertTrue(count($prof['body']['sessions'] ?? []) >= 1, 'Lists at least 1 active session');

    $upd = apiRequest('POST', '/api/profile', [
        'name'  => 'Updated Buyer A',
        'email' => $userAEmail,
    ], $userAToken);
    assertEquals(200, $upd['status'], 'Profile updated');
    assertEquals('Updated Buyer A', $upd['body']['user']['name'], 'Display name updated');
});

echo "\n=== Summary: {$passed} passed, {$failed} failed ===\n";
exit($failed > 0 ? 1 : 0);
