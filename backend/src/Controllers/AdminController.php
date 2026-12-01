<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Auth;
use App\Database;
use App\Response;
use App\Services\CircuitBreaker;

final class AdminController
{
    public static function overview(): void
    {
        Auth::requireAdmin();
        $pdo = Database::connection();

        $kpis = [
            'total_revenue'    => (float)$pdo->query("SELECT COALESCE(SUM(total), 0) FROM orders WHERE status = 'completed'")->fetchColumn(),
            'total_discount'   => (float)$pdo->query("SELECT COALESCE(SUM(discount_amount), 0) FROM orders WHERE status = 'completed'")->fetchColumn(),
            'total_orders'     => (int)$pdo->query('SELECT COUNT(*) FROM orders')->fetchColumn(),
            'total_users'      => (int)$pdo->query('SELECT COUNT(*) FROM users')->fetchColumn(),
            'total_sellers'    => (int)$pdo->query('SELECT COUNT(*) FROM sellers WHERE is_active = TRUE')->fetchColumn(),
            'total_products'   => (int)$pdo->query('SELECT COUNT(*) FROM products WHERE is_active = TRUE')->fetchColumn(),
            'available_keys'   => (int)$pdo->query("SELECT COUNT(*) FROM digital_keys WHERE status = 'available'")->fetchColumn(),
            'sold_keys'        => (int)$pdo->query("SELECT COUNT(*) FROM digital_keys WHERE status = 'sold'")->fetchColumn(),
            'active_discounts' => (int)$pdo->query('SELECT COUNT(*) FROM discount_codes WHERE is_active = TRUE')->fetchColumn(),
        ];

        $recentOrders = $pdo->query(
            "SELECT
                o.id, o.order_number, o.status, o.subtotal, o.discount_code,
                o.discount_amount, o.total, o.currency, o.created_at,
                u.name AS buyer_name, u.email AS buyer_email,
                (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS item_count
             FROM orders o
             JOIN users u ON u.id = o.user_id
             ORDER BY o.created_at DESC
             LIMIT 15"
        )->fetchAll();

        $formattedOrders = array_map(static function (array $row): array {
            return [
                'id'              => $row['id'],
                'order_number'    => $row['order_number'],
                'status'          => $row['status'],
                'subtotal'        => (float)$row['subtotal'],
                'discount_code'   => $row['discount_code'],
                'discount_amount' => (float)$row['discount_amount'],
                'total'           => (float)$row['total'],
                'currency'        => trim($row['currency']),
                'created_at'      => $row['created_at'],
                'buyer_name'      => $row['buyer_name'],
                'buyer_email'     => $row['buyer_email'],
                'item_count'      => (int)$row['item_count'],
            ];
        }, $recentOrders);

        $breaker = new CircuitBreaker($pdo, 'code_validation_service');

        Response::json([
            'kpis'            => $kpis,
            'recent_orders'   => $formattedOrders,
            'circuit_breaker' => $breaker->getStatus(),
        ]);
    }

    public static function listUsers(): void
    {
        Auth::requireAdmin();
        $pdo = Database::connection();

        $rows = $pdo->query(
            "SELECT
                u.id, u.name, u.email, u.status, COALESCE(u.role, 'user') AS role, u.created_at,
                s.name AS seller_name,
                (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count
             FROM users u
             LEFT JOIN sellers s ON s.user_id = u.id
             ORDER BY u.created_at DESC
             LIMIT 100"
        )->fetchAll();

        $users = array_map(static function (array $row): array {
            return [
                'id'          => $row['id'],
                'name'        => $row['name'],
                'email'       => $row['email'],
                'status'      => $row['status'],
                'role'        => $row['role'],
                'seller_name' => $row['seller_name'],
                'order_count' => (int)$row['order_count'],
                'created_at'  => $row['created_at'],
            ];
        }, $rows);

        Response::json(['users' => $users]);
    }

    public static function updateUser(array $params): void
    {
        $admin  = Auth::requireAdmin();
        $userId = trim((string)($params['id'] ?? ''));
        $body   = Response::readJsonBody();

        if ($userId === '') {
            Response::error('User ID is required.', 400);
        }
        if ($userId === $admin['id'] && isset($body['status']) && $body['status'] !== 'active') {
            Response::error('You cannot suspend your own admin account.', 422);
        }

        $pdo = Database::connection();

        $updates = [];
        $bind    = ['id' => $userId];

        if (isset($body['status'])) {
            $status = (string)$body['status'];
            if (!in_array($status, ['active', 'suspended'], true)) {
                Response::error('Status must be active or suspended.', 422);
            }
            $updates[]      = 'status = :status';
            $bind['status'] = $status;
        }

        if (isset($body['role'])) {
            $role = (string)$body['role'];
            if (!in_array($role, ['user', 'admin'], true)) {
                Response::error('Role must be user or admin.', 422);
            }
            $updates[]    = 'role = :role';
            $bind['role'] = $role;
        }

        if (empty($updates)) {
            Response::error('Provide status or role to update.', 422);
        }

        $sql = 'UPDATE users SET ' . implode(', ', $updates) . ', updated_at = NOW() WHERE id = :id RETURNING id, name, email, status, role, created_at';
        $stmt = $pdo->prepare($sql);
        $stmt->execute($bind);
        $updated = $stmt->fetch();

        if (!$updated) {
            Response::error('User not found.', 404);
        }

        Response::json(['user' => $updated]);
    }

    public static function listDiscounts(): void
    {
        Auth::requireAdmin();
        $pdo = Database::connection();

        $rows = $pdo->query(
            'SELECT id, code, description, discount_type, discount_value, min_order_amount,
                    max_uses, used_count, is_active, starts_at, ends_at, created_at
             FROM discount_codes
             ORDER BY created_at DESC'
        )->fetchAll();

        $discounts = array_map([self::class, 'formatDiscount'], $rows);
        Response::json(['discounts' => $discounts]);
    }

    public static function createDiscount(): void
    {
        Auth::requireAdmin();
        $body = Response::readJsonBody();

        $code        = strtoupper(trim((string)($body['code'] ?? '')));
        $description = trim((string)($body['description'] ?? ''));
        $type        = strtolower(trim((string)($body['discount_type'] ?? 'percentage')));
        $value       = (float)($body['discount_value'] ?? 0);
        $minOrder    = max(0.0, (float)($body['min_order_amount'] ?? 0));
        $maxUsesRaw  = $body['max_uses'] ?? null;
        $maxUses     = ($maxUsesRaw !== null && $maxUsesRaw !== '') ? (int)$maxUsesRaw : null;

        if (!preg_match('/^[A-Z0-9_\-]{3,50}$/', $code)) {
            Response::error('Code must be 3-50 characters (A-Z, 0-9, -, _).', 422);
        }
        if (!in_array($type, ['percentage', 'fixed'], true)) {
            Response::error('discount_type must be percentage or fixed.', 422);
        }
        if ($value <= 0 || ($type === 'percentage' && $value > 100)) {
            Response::error('Invalid discount_value (must be > 0, and <= 100 for percentage).', 422);
        }
        if ($maxUses !== null && $maxUses < 1) {
            Response::error('max_uses must be at least 1 or left empty.', 422);
        }

        $pdo = Database::connection();

        $dup = $pdo->prepare('SELECT id FROM discount_codes WHERE UPPER(code) = :code LIMIT 1');
        $dup->execute(['code' => $code]);
        if ($dup->fetch()) {
            Response::error("Discount code '{$code}' already exists.", 409);
        }

        $stmt = $pdo->prepare(
            'INSERT INTO discount_codes (code, description, discount_type, discount_value, min_order_amount, max_uses, is_active)
             VALUES (:code, :description, :type, :value, :min_order, :max_uses, TRUE)
             RETURNING id, code, description, discount_type, discount_value, min_order_amount,
                       max_uses, used_count, is_active, starts_at, ends_at, created_at'
        );
        $stmt->execute([
            'code'        => $code,
            'description' => $description !== '' ? $description : null,
            'type'        => $type,
            'value'       => round($value, 2),
            'min_order'   => round($minOrder, 2),
            'max_uses'    => $maxUses,
        ]);

        Response::json(['discount' => self::formatDiscount($stmt->fetch())], 201);
    }

    public static function toggleDiscount(array $params): void
    {
        Auth::requireAdmin();
        $id = trim((string)($params['id'] ?? ''));
        if ($id === '') {
            Response::error('Discount ID is required.', 400);
        }

        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'UPDATE discount_codes
             SET is_active = NOT is_active, updated_at = NOW()
             WHERE id = :id
             RETURNING id, code, description, discount_type, discount_value, min_order_amount,
                       max_uses, used_count, is_active, starts_at, ends_at, created_at'
        );
        $stmt->execute(['id' => $id]);
        $row = $stmt->fetch();

        if (!$row) {
            Response::error('Discount code not found.', 404);
        }

        Response::json(['discount' => self::formatDiscount($row)]);
    }

    public static function listProducts(): void
    {
        Auth::requireAdmin();
        $pdo = Database::connection();

        $rows = $pdo->query(
            "SELECT
                p.id, p.name, p.slug, p.product_type, p.developer, p.publisher,
                p.release_date, p.thumbnail_url, p.is_active, p.created_at,
                c.name AS category_name,
                (SELECT COUNT(*) FROM offers o WHERE o.product_id = p.id AND o.is_active = TRUE) AS offer_count,
                (
                    SELECT COUNT(*)
                    FROM digital_keys dk
                    JOIN offers o ON o.id = dk.offer_id
                    WHERE o.product_id = p.id AND dk.status = 'available'
                ) AS available_keys
             FROM products p
             LEFT JOIN categories c ON c.id = p.category_id
             ORDER BY p.created_at DESC"
        )->fetchAll();

        $products = array_map(static function (array $row): array {
            return [
                'id'             => $row['id'],
                'name'           => $row['name'],
                'slug'           => $row['slug'],
                'product_type'   => $row['product_type'],
                'developer'      => $row['developer'],
                'publisher'      => $row['publisher'],
                'release_date'   => $row['release_date'],
                'thumbnail_url'  => $row['thumbnail_url'],
                'category_name'  => $row['category_name'],
                'is_active'      => (bool)$row['is_active'],
                'offer_count'    => (int)$row['offer_count'],
                'available_keys' => (int)$row['available_keys'],
                'created_at'     => $row['created_at'],
            ];
        }, $rows);

        Response::json(['products' => $products]);
    }

    public static function createProduct(): void
    {
        Auth::requireAdmin();
        $body = Response::readJsonBody();

        $name         = trim((string)($body['name'] ?? ''));
        $slugInput    = trim((string)($body['slug'] ?? ''));
        $categoryId   = trim((string)($body['category_id'] ?? ''));
        $description  = trim((string)($body['description'] ?? ''));
        $developer    = trim((string)($body['developer'] ?? ''));
        $publisher    = trim((string)($body['publisher'] ?? ''));
        $releaseDate  = trim((string)($body['release_date'] ?? ''));
        $productType  = trim((string)($body['product_type'] ?? 'game_key'));
        $thumbnailUrl = trim((string)($body['thumbnail_url'] ?? ''));
        $platformIds  = is_array($body['platform_ids'] ?? null) ? $body['platform_ids'] : [];
        $regionIds    = is_array($body['region_ids'] ?? null) ? $body['region_ids'] : [];

        if (mb_strlen($name) < 2 || mb_strlen($name) > 255) {
            Response::error('Product name must be between 2 and 255 characters.', 422);
        }

        $slug = $slugInput !== ''
            ? strtolower(trim((string)preg_replace('/[^a-zA-Z0-9\-]+/', '-', $slugInput), '-'))
            : strtolower(trim((string)preg_replace('/[^a-zA-Z0-9]+/', '-', $name), '-'));

        if ($slug === '') {
            Response::error('Valid product slug is required.', 422);
        }

        $pdo = Database::connection();

        $dup = $pdo->prepare('SELECT id FROM products WHERE slug = :slug LIMIT 1');
        $dup->execute(['slug' => $slug]);
        if ($dup->fetch()) {
            Response::error("Product slug '{$slug}' already exists.", 409);
        }

        $pdo->beginTransaction();

        $stmt = $pdo->prepare(
            'INSERT INTO products (category_id, name, slug, description, developer, publisher, release_date, product_type, thumbnail_url, is_active)
             VALUES (:category_id, :name, :slug, :description, :developer, :publisher, :release_date, :product_type, :thumbnail_url, TRUE)
             RETURNING id, name, slug, product_type, developer, publisher, release_date, thumbnail_url, is_active, created_at'
        );
        $stmt->execute([
            'category_id'   => $categoryId !== '' ? $categoryId : null,
            'name'          => $name,
            'slug'          => $slug,
            'description'   => $description !== '' ? $description : null,
            'developer'     => $developer !== '' ? $developer : null,
            'publisher'     => $publisher !== '' ? $publisher : null,
            'release_date'  => $releaseDate !== '' ? $releaseDate : null,
            'product_type'  => $productType !== '' ? $productType : 'game_key',
            'thumbnail_url' => $thumbnailUrl !== '' ? $thumbnailUrl : null,
        ]);
        $product = $stmt->fetch();

        $ppStmt = $pdo->prepare('INSERT INTO product_platforms (product_id, platform_id) VALUES (:pid, :plid) ON CONFLICT DO NOTHING');
        foreach ($platformIds as $plId) {
            if (is_string($plId) && $plId !== '') {
                $ppStmt->execute(['pid' => $product['id'], 'plid' => $plId]);
            }
        }

        $prStmt = $pdo->prepare('INSERT INTO product_regions (product_id, region_id) VALUES (:pid, :rid) ON CONFLICT DO NOTHING');
        foreach ($regionIds as $rId) {
            if (is_string($rId) && $rId !== '') {
                $prStmt->execute(['pid' => $product['id'], 'rid' => $rId]);
            }
        }

        $pdo->commit();

        Response::json([
            'product' => [
                'id'             => $product['id'],
                'name'           => $product['name'],
                'slug'           => $product['slug'],
                'product_type'   => $product['product_type'],
                'developer'      => $product['developer'],
                'publisher'      => $product['publisher'],
                'release_date'   => $product['release_date'],
                'thumbnail_url'  => $product['thumbnail_url'],
                'is_active'      => (bool)$product['is_active'],
                'offer_count'    => 0,
                'available_keys' => 0,
                'created_at'     => $product['created_at'],
            ],
        ], 201);
    }

    public static function toggleProduct(array $params): void
    {
        Auth::requireAdmin();
        $id = trim((string)($params['id'] ?? ''));
        if ($id === '') {
            Response::error('Product ID is required.', 400);
        }

        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'UPDATE products SET is_active = NOT is_active, updated_at = NOW()
             WHERE id = :id
             RETURNING id, name, slug, is_active'
        );
        $stmt->execute(['id' => $id]);
        $row = $stmt->fetch();
        if (!$row) {
            Response::error('Product not found.', 404);
        }

        Response::json([
            'product' => [
                'id'        => $row['id'],
                'name'      => $row['name'],
                'slug'      => $row['slug'],
                'is_active' => (bool)$row['is_active'],
            ],
        ]);
    }

    public static function listHomepageSections(): void
    {
        Auth::requireAdmin();
        $pdo = Database::connection();

        $rows = $pdo->query(
            'SELECT
                hs.id, hs.title, hs.section_type, hs.position, hs.is_active, hs.configuration,
                (SELECT COUNT(*) FROM homepage_items hi WHERE hi.section_id = hs.id) AS item_count
             FROM homepage_sections hs
             ORDER BY hs.position ASC, hs.title ASC'
        )->fetchAll();

        $sections = array_map(static function (array $row): array {
            $cfg = is_string($row['configuration']) ? json_decode($row['configuration'], true) : ($row['configuration'] ?? []);
            return [
                'id'            => $row['id'],
                'title'         => $row['title'],
                'section_type'  => $row['section_type'],
                'position'      => (int)$row['position'],
                'is_active'     => (bool)$row['is_active'],
                'configuration' => is_array($cfg) ? $cfg : [],
                'item_count'    => (int)$row['item_count'],
            ];
        }, $rows);

        Response::json(['sections' => $sections]);
    }

    public static function createHomepageSection(): void
    {
        Auth::requireAdmin();
        $body = Response::readJsonBody();

        $title       = trim((string)($body['title'] ?? ''));
        $sectionType = trim((string)($body['section_type'] ?? 'product_grid'));
        $position    = (int)($body['position'] ?? 10);
        $subtitle    = trim((string)($body['subtitle'] ?? ''));
        $ctaLabel    = trim((string)($body['cta_label'] ?? ''));
        $ctaUrl      = trim((string)($body['cta_url'] ?? '/store'));

        if (mb_strlen($title) < 2 || mb_strlen($title) > 150) {
            Response::error('Section title must be between 2 and 150 characters.', 422);
        }
        if (!in_array($sectionType, ['hero_banner', 'category_strip', 'product_grid', 'deals_grid'], true)) {
            Response::error('Invalid section_type.', 422);
        }

        $config = [];
        if ($subtitle !== '') {
            $config['subtitle'] = $subtitle;
        }
        if ($ctaLabel !== '') {
            $config['ctaLabel'] = $ctaLabel;
            $config['ctaUrl']   = $ctaUrl !== '' ? $ctaUrl : '/store';
        }

        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'INSERT INTO homepage_sections (title, section_type, position, is_active, configuration)
             VALUES (:title, :section_type, :position, TRUE, :configuration)
             RETURNING id, title, section_type, position, is_active, configuration'
        );
        $stmt->execute([
            'title'         => $title,
            'section_type'  => $sectionType,
            'position'      => $position,
            'configuration' => json_encode($config, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
        ]);
        $row = $stmt->fetch();

        Response::json([
            'section' => [
                'id'            => $row['id'],
                'title'         => $row['title'],
                'section_type'  => $row['section_type'],
                'position'      => (int)$row['position'],
                'is_active'     => (bool)$row['is_active'],
                'configuration' => $config,
                'item_count'    => 0,
            ],
        ], 201);
    }

    public static function toggleHomepageSection(array $params): void
    {
        Auth::requireAdmin();
        $id = trim((string)($params['id'] ?? ''));
        if ($id === '') {
            Response::error('Section ID is required.', 400);
        }

        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'UPDATE homepage_sections SET is_active = NOT is_active
             WHERE id = :id
             RETURNING id, title, section_type, position, is_active'
        );
        $stmt->execute(['id' => $id]);
        $row = $stmt->fetch();
        if (!$row) {
            Response::error('Homepage section not found.', 404);
        }

        Response::json([
            'section' => [
                'id'           => $row['id'],
                'title'        => $row['title'],
                'section_type' => $row['section_type'],
                'position'     => (int)$row['position'],
                'is_active'    => (bool)$row['is_active'],
            ],
        ]);
    }

    public static function addHomepageItem(array $params): void
    {
        Auth::requireAdmin();
        $sectionId = trim((string)($params['id'] ?? ''));
        $body      = Response::readJsonBody();

        $productId = trim((string)($body['product_id'] ?? ''));
        $title     = trim((string)($body['title'] ?? ''));
        $targetUrl = trim((string)($body['target_url'] ?? ''));
        $position  = (int)($body['position'] ?? 1);
        $badge     = trim((string)($body['badge'] ?? ''));

        if ($sectionId === '') {
            Response::error('Section ID is required.', 400);
        }
        if ($productId === '' && $title === '') {
            Response::error('Provide either a product_id or title for the homepage item.', 422);
        }

        $meta = [];
        if ($badge !== '') {
            $meta['badge'] = $badge;
        }

        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            'INSERT INTO homepage_items (section_id, product_id, title, target_url, position, metadata)
             VALUES (:section_id, :product_id, :title, :target_url, :position, :metadata)
             RETURNING id, section_id, product_id, title, target_url, position'
        );
        $stmt->execute([
            'section_id' => $sectionId,
            'product_id' => $productId !== '' ? $productId : null,
            'title'      => $title !== '' ? $title : null,
            'target_url' => $targetUrl !== '' ? $targetUrl : null,
            'position'   => $position,
            'metadata'   => json_encode($meta, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
        ]);

        Response::json(['item' => $stmt->fetch()], 201);
    }

    private static function formatDiscount(array $row): array
    {
        return [
            'id'               => $row['id'],
            'code'             => $row['code'],
            'description'      => $row['description'],
            'discount_type'    => $row['discount_type'],
            'discount_value'   => (float)$row['discount_value'],
            'min_order_amount' => (float)$row['min_order_amount'],
            'max_uses'         => $row['max_uses'] !== null ? (int)$row['max_uses'] : null,
            'used_count'       => (int)$row['used_count'],
            'is_active'        => (bool)$row['is_active'],
            'starts_at'        => $row['starts_at'],
            'ends_at'          => $row['ends_at'],
            'created_at'       => $row['created_at'],
        ];
    }
}
