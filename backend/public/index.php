<?php

declare(strict_types=1);

// Simple PSR-4 autoloader for App\ namespace (zero Composer dependencies required)
spl_autoload_register(static function (string $class): void {
    $prefix = 'App\\';
    if (!str_starts_with($class, $prefix)) {
        return;
    }
    $relative = str_replace('\\', DIRECTORY_SEPARATOR, substr($class, strlen($prefix)));
    $file = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'src' . DIRECTORY_SEPARATOR . $relative . '.php';
    if (is_file($file)) {
        require $file;
    }
});

use App\Controllers\AdminController;
use App\Controllers\AuthController;
use App\Controllers\CartController;
use App\Controllers\CheckoutController;
use App\Controllers\DiscountController;
use App\Controllers\HomepageController;
use App\Controllers\ImportController;
use App\Controllers\OrderController;
use App\Controllers\ProductController;
use App\Controllers\ProfileController;
use App\Controllers\ResilienceController;
use App\Controllers\SearchController;
use App\Controllers\SellerController;
use App\Database;
use App\Response;
use App\Router;
use App\Services\RateLimiter;

// CORS headers
$corsOrigin = getenv('CORS_ORIGIN') ?: '*';
header('Access-Control-Allow-Origin: ' . $corsOrigin);
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Idempotency-Key');
header('Access-Control-Expose-Headers: X-RateLimit-Policy, X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After');
header('Access-Control-Max-Age: 86400');

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

set_exception_handler(static function (Throwable $e): void {
    error_log('[API Error] ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
    Response::error('Internal server error.', 500, [
        'message' => getenv('APP_DEBUG') === 'true' ? $e->getMessage() : 'An unexpected error occurred.',
    ]);
});

$router = new Router();

// Health check
$router->get('/api/health', static function (): void {
    $pdo = Database::connection();
    $pdo->query('SELECT 1');
    Response::json(['status' => 'ok', 'service' => 'eneba-php-api']);
});

// Authentication
$router->post('/api/auth/register',        [AuthController::class, 'register']);
$router->post('/api/auth/login',           [AuthController::class, 'login']);
$router->post('/api/auth/logout',          [AuthController::class, 'logout']);
$router->get('/api/auth/me',               [AuthController::class, 'me']);
$router->post('/api/auth/forgot-password', [AuthController::class, 'forgotPassword']);
$router->post('/api/auth/reset-password',  [AuthController::class, 'resetPassword']);

// User Profile & Sessions (authenticated)
$router->get('/api/profile',                  [ProfileController::class, 'show']);
$router->post('/api/profile',                 [ProfileController::class, 'update']);
$router->post('/api/profile/password',        [ProfileController::class, 'changePassword']);
$router->delete('/api/profile/sessions/{id}', [ProfileController::class, 'revokeSession']);

// Homepage (100% database-driven blocks)
$router->get('/api/homepage', [HomepageController::class, 'index']);

// Store / Catalog & Product Detail
$router->get('/api/products/filters', [ProductController::class, 'filters']);
$router->get('/api/products',         [ProductController::class, 'list']);
$router->get('/api/products/{slug}',  [ProductController::class, 'show']);

// Global Typo-Tolerant Search (pg_trgm)
$router->get('/api/search', [SearchController::class, 'search']);

// Cart (authenticated)
$router->get('/api/cart',                    [CartController::class, 'show']);
$router->post('/api/cart/items',             [CartController::class, 'addItem']);
$router->delete('/api/cart/items/{offerId}', [CartController::class, 'removeItem']);
$router->post('/api/cart/sync',              [CartController::class, 'sync']);

// Checkout, Discounts & Orders (authenticated)
$router->post('/api/discounts/validate', [DiscountController::class, 'validate']);
$router->post('/api/checkout',           [CheckoutController::class, 'checkout']);
$router->get('/api/orders',              [OrderController::class, 'index']);
$router->get('/api/orders/{id}',         [OrderController::class, 'show']);
$router->get('/api/orders/{id}/receipt', [OrderController::class, 'receipt']);

// Admin Dashboard (admin role required)
$router->get('/api/admin/overview',                      [AdminController::class, 'overview']);
$router->get('/api/admin/users',                         [AdminController::class, 'listUsers']);
$router->post('/api/admin/users/{id}/status',            [AdminController::class, 'updateUser']);
$router->get('/api/admin/discounts',                     [AdminController::class, 'listDiscounts']);
$router->post('/api/admin/discounts',                    [AdminController::class, 'createDiscount']);
$router->post('/api/admin/discounts/{id}/toggle',        [AdminController::class, 'toggleDiscount']);
$router->get('/api/admin/products',                      [AdminController::class, 'listProducts']);
$router->post('/api/admin/products',                     [AdminController::class, 'createProduct']);
$router->post('/api/admin/products/{id}/toggle',         [AdminController::class, 'toggleProduct']);
$router->get('/api/admin/homepage',                      [AdminController::class, 'listHomepageSections']);
$router->post('/api/admin/homepage/sections',            [AdminController::class, 'createHomepageSection']);
$router->post('/api/admin/homepage/sections/{id}/toggle',[AdminController::class, 'toggleHomepageSection']);
$router->post('/api/admin/homepage/sections/{id}/items', [AdminController::class, 'addHomepageItem']);

// Seller Portal & Async Chunked CSV Imports (authenticated)
$router->get('/api/seller/me',           [SellerController::class, 'me']);
$router->post('/api/seller/register',    [SellerController::class, 'register']);
$router->get('/api/seller/catalog',      [SellerController::class, 'catalogOptions']);
$router->post('/api/seller/imports',     [ImportController::class, 'upload']);
$router->get('/api/seller/imports',      [ImportController::class, 'list']);
$router->get('/api/seller/imports/{id}', [ImportController::class, 'show']);

// System Resilience, Circuit Breaker & Compensation Logs (authenticated)
$router->get('/api/system/resilience',      [ResilienceController::class, 'status']);
$router->post('/api/system/validator/mode', [ResilienceController::class, 'setValidatorMode']);

$method  = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';

// Enforce per-user (or per-IP fallback) rate limits before dispatching
RateLimiter::enforce($method, $uriPath);

$router->dispatch($method, $uriPath);
