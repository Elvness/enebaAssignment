<?php

declare(strict_types=1);

namespace App\Controllers;

use App\Database;
use App\Response;

final class HomepageController
{
    public static function index(): void
    {
        $pdo = Database::connection();

        $sectionsStmt = $pdo->query(
            "SELECT id, title, section_type, position, configuration, starts_at, ends_at
             FROM homepage_sections
             WHERE is_active = TRUE
               AND (starts_at IS NULL OR starts_at <= NOW())
               AND (ends_at IS NULL OR ends_at >= NOW())
             ORDER BY position ASC"
        );
        $sections = $sectionsStmt->fetchAll();

        $itemsStmt = $pdo->query(
            "SELECT
                hi.id,
                hi.section_id,
                hi.product_id,
                hi.title,
                hi.image_url,
                hi.target_url,
                hi.position,
                hi.metadata,
                p.name AS product_name,
                p.slug AS product_slug,
                p.thumbnail_url AS product_thumbnail,
                p.product_type,
                c.name AS category_name,
                c.slug AS category_slug,
                (
                    SELECT MIN(o.price)
                    FROM offers o
                    WHERE o.product_id = p.id
                      AND o.is_active = TRUE
                      AND EXISTS (
                          SELECT 1 FROM digital_keys dk
                          WHERE dk.offer_id = o.id AND dk.status = 'available'
                      )
                ) AS min_price,
                (
                    SELECT COUNT(*)
                    FROM offers o
                    WHERE o.product_id = p.id
                      AND o.is_active = TRUE
                      AND EXISTS (
                          SELECT 1 FROM digital_keys dk
                          WHERE dk.offer_id = o.id AND dk.status = 'available'
                      )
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
             FROM homepage_items hi
             LEFT JOIN products p ON p.id = hi.product_id AND p.is_active = TRUE
             LEFT JOIN categories c ON c.id = p.category_id
             ORDER BY hi.position ASC"
        );
        $allItems = $itemsStmt->fetchAll();

        $itemsBySection = [];
        foreach ($allItems as $row) {
            $meta = is_string($row['metadata']) ? json_decode($row['metadata'], true) : ($row['metadata'] ?? []);
            $item = [
                'id'         => $row['id'],
                'title'      => $row['title'] ?: $row['product_name'],
                'image_url'  => $row['image_url'] ?: $row['product_thumbnail'],
                'target_url' => $row['target_url'] ?: ($row['product_slug'] ? '/product/' . $row['product_slug'] : '/store'),
                'position'   => (int)$row['position'],
                'metadata'   => $meta ?: [],
                'product'    => null,
            ];

            if ($row['product_id'] !== null && $row['product_slug'] !== null) {
                $item['product'] = [
                    'id'            => $row['product_id'],
                    'name'          => $row['product_name'],
                    'slug'          => $row['product_slug'],
                    'thumbnail_url' => $row['product_thumbnail'],
                    'product_type'  => $row['product_type'],
                    'category_name' => $row['category_name'],
                    'category_slug' => $row['category_slug'],
                    'min_price'     => $row['min_price'] !== null ? (float)$row['min_price'] : null,
                    'currency'      => 'EUR',
                    'offer_count'   => (int)$row['offer_count'],
                    'platforms'     => json_decode((string)$row['platforms'], true) ?: [],
                    'regions'       => json_decode((string)$row['regions'], true) ?: [],
                ];
            }

            $itemsBySection[$row['section_id']][] = $item;
        }

        $blocks = [];
        foreach ($sections as $sec) {
            $config = is_string($sec['configuration']) ? json_decode($sec['configuration'], true) : ($sec['configuration'] ?? []);
            $blocks[] = [
                'id'            => $sec['id'],
                'title'         => $sec['title'],
                'section_type'  => $sec['section_type'],
                'position'      => (int)$sec['position'],
                'configuration' => $config ?: [],
                'items'         => $itemsBySection[$sec['id']] ?? [],
            ];
        }

        Response::json(['sections' => $blocks]);
    }
}
