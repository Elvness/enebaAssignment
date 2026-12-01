<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Database;
use App\Response;

final class ProductController
{
    public static function filters(): void
    {
        $pdo = Database::connection();

        $categories = $pdo->query(
            'SELECT id, parent_id, name, slug FROM categories WHERE is_active = TRUE ORDER BY name ASC'
        )->fetchAll();

        $platforms = $pdo->query(
            'SELECT id, name, slug FROM platforms ORDER BY name ASC'
        )->fetchAll();

        $regions = $pdo->query(
            'SELECT id, name, code FROM regions ORDER BY name ASC'
        )->fetchAll();

        $priceBounds = $pdo->query(
            "SELECT COALESCE(MIN(price), 0) AS min_price, COALESCE(MAX(price), 100) AS max_price
             FROM offers
             WHERE is_active = TRUE"
        )->fetch();

        Response::json([
            'categories' => $categories,
            'platforms'  => $platforms,
            'regions'    => $regions,
            'price_range' => [
                'min' => (float)$priceBounds['min_price'],
                'max' => (float)$priceBounds['max_price'],
            ],
        ]);
    }

    public static function list(): void
    {
        $pdo = Database::connection();

        $q        = trim((string)($_GET['q'] ?? ''));
        $category = trim((string)($_GET['category'] ?? ''));
        $platform = trim((string)($_GET['platform'] ?? ''));
        $region   = trim((string)($_GET['region'] ?? ''));
        $minPrice = isset($_GET['min_price']) && $_GET['min_price'] !== '' ? (float)$_GET['min_price'] : null;
        $maxPrice = isset($_GET['max_price']) && $_GET['max_price'] !== '' ? (float)$_GET['max_price'] : null;
        $sort     = trim((string)($_GET['sort'] ?? 'popular'));
        $page     = max(1, (int)($_GET['page'] ?? 1));
        $limit    = min(48, max(1, (int)($_GET['limit'] ?? 12)));
        $offset   = ($page - 1) * $limit;

        $where  = ['p.is_active = TRUE'];
        $params = [];

        if ($category !== '') {
            $where[] = '(c.slug = :category OR c.parent_id IN (SELECT id FROM categories WHERE slug = :category_parent))';
            $params['category']        = $category;
            $params['category_parent'] = $category;
        }

        if ($platform !== '') {
            $where[] = 'EXISTS (
                SELECT 1 FROM product_platforms pp
                JOIN platforms pl ON pl.id = pp.platform_id
                WHERE pp.product_id = p.id AND pl.slug = :platform
            )';
            $params['platform'] = $platform;
        }

        if ($region !== '') {
            $where[] = 'EXISTS (
                SELECT 1 FROM product_regions pr
                JOIN regions r ON r.id = pr.region_id
                WHERE pr.product_id = p.id AND UPPER(r.code) = UPPER(:region)
            )';
            $params['region'] = $region;
        }

        $scoreExpr = '0::real';
        if ($q !== '') {
            $where[] = '(
                p.name ILIKE :q_like
                OR word_similarity(:q_ws, p.name) >= 0.30
                OR similarity(p.name, :q_sim) >= 0.18
                OR COALESCE(p.developer, \'\') ILIKE :q_dev
                OR COALESCE(p.publisher, \'\') ILIKE :q_pub
            )';
            $params['q_like'] = '%' . $q . '%';
            $params['q_ws']   = $q;
            $params['q_sim']  = $q;
            $params['q_dev']  = '%' . $q . '%';
            $params['q_pub']  = '%' . $q . '%';

            $scoreExpr = 'GREATEST(
                CASE WHEN p.name ILIKE :q_exact THEN 1.0 ELSE 0.0 END,
                word_similarity(:q_score_ws, p.name),
                similarity(p.name, :q_score_sim)
            )';
            $params['q_exact']     = '%' . $q . '%';
            $params['q_score_ws']  = $q;
            $params['q_score_sim'] = $q;
        }

        $baseCte = "
            WITH product_stats AS (
                SELECT
                    p.id,
                    p.name,
                    p.slug,
                    p.description,
                    p.developer,
                    p.publisher,
                    p.release_date,
                    p.product_type,
                    p.thumbnail_url,
                    p.created_at,
                    c.name AS category_name,
                    c.slug AS category_slug,
                    $scoreExpr AS relevance_score,
                    (
                        SELECT MIN(o.price)
                        FROM offers o
                        WHERE o.product_id = p.id
                          AND o.is_active = TRUE
                          AND EXISTS (SELECT 1 FROM digital_keys dk WHERE dk.offer_id = o.id AND dk.status = 'available')
                    ) AS min_price,
                    (
                        SELECT COUNT(*)
                        FROM offers o
                        WHERE o.product_id = p.id
                          AND o.is_active = TRUE
                          AND EXISTS (SELECT 1 FROM digital_keys dk WHERE dk.offer_id = o.id AND dk.status = 'available')
                    ) AS offer_count,
                    (
                        SELECT COALESCE(json_agg(DISTINCT jsonb_build_object('name', pl.name, 'slug', pl.slug)), '[]'::json)
                        FROM product_platforms pp
                        JOIN platforms pl ON pl.id = pp.platform_id
                        WHERE pp.product_id = p.id
                    ) AS platforms,
                    (
                        SELECT COALESCE(json_agg(DISTINCT jsonb_build_object('name', r.name, 'code', r.code)), '[]'::json)
                        FROM product_regions pr
                        JOIN regions r ON r.id = pr.region_id
                        WHERE pr.product_id = p.id
                    ) AS regions
                FROM products p
                LEFT JOIN categories c ON c.id = p.category_id
                WHERE " . implode(' AND ', $where) . "
            )
        ";

        $priceWhere = ['1=1'];
        if ($minPrice !== null) {
            $priceWhere[] = 'min_price >= :min_price';
            $params['min_price'] = $minPrice;
        }
        if ($maxPrice !== null) {
            $priceWhere[] = 'min_price <= :max_price';
            $params['max_price'] = $maxPrice;
        }
        $outerWhere = implode(' AND ', $priceWhere);

        $orderBy = match ($sort) {
            'price_asc'  => 'min_price ASC NULLS LAST, name ASC',
            'price_desc' => 'min_price DESC NULLS LAST, name ASC',
            'newest'     => 'release_date DESC NULLS LAST, created_at DESC',
            'name_asc'   => 'name ASC',
            default      => $q !== '' ? 'relevance_score DESC, offer_count DESC, name ASC' : 'offer_count DESC, release_date DESC NULLS LAST',
        };

        $countStmt = $pdo->prepare($baseCte . " SELECT COUNT(*) FROM product_stats WHERE $outerWhere");
        $countStmt->execute($params);
        $total = (int)$countStmt->fetchColumn();

        $listSql = $baseCte . "
            SELECT * FROM product_stats
            WHERE $outerWhere
            ORDER BY $orderBy
            LIMIT :limit OFFSET :offset
        ";
        $listStmt = $pdo->prepare($listSql);
        foreach ($params as $key => $val) {
            $listStmt->bindValue(':' . $key, $val);
        }
        $listStmt->bindValue(':limit', $limit, \PDO::PARAM_INT);
        $listStmt->bindValue(':offset', $offset, \PDO::PARAM_INT);
        $listStmt->execute();
        $rows = $listStmt->fetchAll();

        $items = array_map(static function (array $row): array {
            return [
                'id'            => $row['id'],
                'name'          => $row['name'],
                'slug'          => $row['slug'],
                'description'   => $row['description'],
                'developer'     => $row['developer'],
                'publisher'     => $row['publisher'],
                'release_date'  => $row['release_date'],
                'product_type'  => $row['product_type'],
                'thumbnail_url' => $row['thumbnail_url'],
                'category_name' => $row['category_name'],
                'category_slug' => $row['category_slug'],
                'min_price'     => $row['min_price'] !== null ? (float)$row['min_price'] : null,
                'currency'      => 'EUR',
                'offer_count'   => (int)$row['offer_count'],
                'platforms'     => json_decode((string)$row['platforms'], true) ?: [],
                'regions'       => json_decode((string)$row['regions'], true) ?: [],
            ];
        }, $rows);

        Response::json([
            'items' => $items,
            'pagination' => [
                'page'        => $page,
                'limit'       => $limit,
                'total'       => $total,
                'total_pages' => max(1, (int)ceil($total / $limit)),
            ],
        ]);
    }

    public static function show(array $params): void
    {
        $slug = trim((string)($params['slug'] ?? ''));
        if ($slug === '') {
            Response::error('Product slug is required.', 400);
        }

        $pdo = Database::connection();

        $stmt = $pdo->prepare(
            "SELECT
                p.id, p.name, p.slug, p.description, p.developer, p.publisher,
                p.release_date, p.product_type, p.thumbnail_url,
                c.name AS category_name, c.slug AS category_slug,
                (
                    SELECT COALESCE(json_agg(DISTINCT jsonb_build_object('name', pl.name, 'slug', pl.slug)), '[]'::json)
                    FROM product_platforms pp
                    JOIN platforms pl ON pl.id = pp.platform_id
                    WHERE pp.product_id = p.id
                ) AS platforms,
                (
                    SELECT COALESCE(json_agg(DISTINCT jsonb_build_object('name', r.name, 'code', r.code)), '[]'::json)
                    FROM product_regions pr
                    JOIN regions r ON r.id = pr.region_id
                    WHERE pr.product_id = p.id
                ) AS regions
             FROM products p
             LEFT JOIN categories c ON c.id = p.category_id
             WHERE p.slug = :slug AND p.is_active = TRUE
             LIMIT 1"
        );
        $stmt->execute(['slug' => $slug]);
        $product = $stmt->fetch();

        if (!$product) {
            Response::error('Product not found.', 404);
        }

        $offersStmt = $pdo->prepare(
            "SELECT
                o.id,
                o.price,
                o.currency,
                o.condition,
                s.id AS seller_id,
                s.name AS seller_name,
                s.slug AS seller_slug,
                s.rating AS seller_rating,
                s.is_verified AS seller_verified,
                r.id AS region_id,
                r.name AS region_name,
                r.code AS region_code,
                (
                    SELECT COUNT(*)
                    FROM digital_keys dk
                    WHERE dk.offer_id = o.id AND dk.status = 'available'
                ) AS available_keys
             FROM offers o
             JOIN sellers s ON s.id = o.seller_id AND s.is_active = TRUE
             JOIN regions r ON r.id = o.region_id
             WHERE o.product_id = :product_id AND o.is_active = TRUE
             ORDER BY available_keys DESC, o.price ASC"
        );
        $offersStmt->execute(['product_id' => $product['id']]);
        $offers = array_map(static function (array $row): array {
            return [
                'id'             => $row['id'],
                'price'          => (float)$row['price'],
                'currency'       => trim($row['currency']),
                'condition'      => $row['condition'],
                'available_keys' => (int)$row['available_keys'],
                'seller'         => [
                    'id'          => $row['seller_id'],
                    'name'        => $row['seller_name'],
                    'slug'        => $row['seller_slug'],
                    'rating'      => (float)$row['seller_rating'],
                    'is_verified' => (bool)$row['seller_verified'],
                ],
                'region'         => [
                    'id'   => $row['region_id'],
                    'name' => $row['region_name'],
                    'code' => $row['region_code'],
                ],
            ];
        }, $offersStmt->fetchAll());

        Response::json([
            'product' => [
                'id'            => $product['id'],
                'name'          => $product['name'],
                'slug'          => $product['slug'],
                'description'   => $product['description'],
                'developer'     => $product['developer'],
                'publisher'     => $product['publisher'],
                'release_date'  => $product['release_date'],
                'product_type'  => $product['product_type'],
                'thumbnail_url' => $product['thumbnail_url'],
                'category_name' => $product['category_name'],
                'category_slug' => $product['category_slug'],
                'platforms'     => json_decode((string)$product['platforms'], true) ?: [],
                'regions'       => json_decode((string)$product['regions'], true) ?: [],
            ],
            'offers' => $offers,
        ]);
    }
}
