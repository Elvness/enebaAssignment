<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Database;
use App\Response;

final class SearchController
{
    public static function search(): void
    {
        $q     = trim((string)($_GET['q'] ?? ''));
        $limit = min(20, max(1, (int)($_GET['limit'] ?? 8)));

        if ($q === '') {
            Response::json(['query' => '', 'results' => []]);
        }

        $pdo = Database::connection();
        $stmt = $pdo->prepare(
            "SELECT
                p.id,
                p.name,
                p.slug,
                p.thumbnail_url,
                p.product_type,
                c.name AS category_name,
                GREATEST(
                    CASE WHEN p.name ILIKE :q_prefix THEN 1.2 ELSE 0.0 END,
                    CASE WHEN p.name ILIKE :q_contains THEN 0.9 ELSE 0.0 END,
                    word_similarity(:q_ws, p.name),
                    similarity(p.name, :q_sim)
                ) AS score,
                (
                    SELECT MIN(o.price)
                    FROM offers o
                    WHERE o.product_id = p.id
                      AND o.is_active = TRUE
                      AND EXISTS (SELECT 1 FROM digital_keys dk WHERE dk.offer_id = o.id AND dk.status = 'available')
                ) AS min_price,
                (
                    SELECT COALESCE(json_agg(DISTINCT jsonb_build_object('name', pl.name, 'slug', pl.slug)), '[]'::json)
                    FROM product_platforms pp
                    JOIN platforms pl ON pl.id = pp.platform_id
                    WHERE pp.product_id = p.id
                ) AS platforms
             FROM products p
             LEFT JOIN categories c ON c.id = p.category_id
             WHERE p.is_active = TRUE
               AND (
                   p.name ILIKE :q_where_like
                   OR word_similarity(:q_where_ws, p.name) >= 0.28
                   OR similarity(p.name, :q_where_sim) >= 0.16
                   OR COALESCE(p.developer, '') ILIKE :q_dev
                   OR COALESCE(p.publisher, '') ILIKE :q_pub
               )
             ORDER BY score DESC, p.name ASC
             LIMIT :limit"
        );

        $stmt->bindValue(':q_prefix', $q . '%');
        $stmt->bindValue(':q_contains', '%' . $q . '%');
        $stmt->bindValue(':q_ws', $q);
        $stmt->bindValue(':q_sim', $q);
        $stmt->bindValue(':q_where_like', '%' . $q . '%');
        $stmt->bindValue(':q_where_ws', $q);
        $stmt->bindValue(':q_where_sim', $q);
        $stmt->bindValue(':q_dev', '%' . $q . '%');
        $stmt->bindValue(':q_pub', '%' . $q . '%');
        $stmt->bindValue(':limit', $limit, \PDO::PARAM_INT);
        $stmt->execute();

        $results = array_map(static function (array $row): array {
            return [
                'id'            => $row['id'],
                'name'          => $row['name'],
                'slug'          => $row['slug'],
                'thumbnail_url' => $row['thumbnail_url'],
                'product_type'  => $row['product_type'],
                'category_name' => $row['category_name'],
                'min_price'     => $row['min_price'] !== null ? (float)$row['min_price'] : null,
                'currency'      => 'EUR',
                'platforms'     => json_decode((string)$row['platforms'], true) ?: [],
                'score'         => round((float)$row['score'], 3),
            ];
        }, $stmt->fetchAll());

        Response::json([
            'query'   => $q,
            'results' => $results,
        ]);
    }
}
