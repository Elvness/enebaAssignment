-- Eneba Marketplace Seed Data
-- Designed for db.sql (PostgreSQL with pgcrypto & pg_trgm)
-- Idempotent: safe to re-run without duplicating rows.

DO $$
DECLARE
    v_enc_key TEXT := COALESCE(NULLIF(current_setting('app.key_encryption_secret', true), ''), 'eneba-demo-key-secret-2027');

    -- Categories
    cat_games UUID := '11111111-1111-4111-8111-111111111101';
    cat_action UUID := '11111111-1111-4111-8111-111111111102';
    cat_rpg UUID := '11111111-1111-4111-8111-111111111103';
    cat_sports UUID := '11111111-1111-4111-8111-111111111104';
    cat_giftcards UUID := '11111111-1111-4111-8111-111111111105';
    cat_indie UUID := '11111111-1111-4111-8111-111111111106';

    -- Platforms
    plat_steam UUID := '22222222-2222-4222-8222-222222222201';
    plat_psn UUID := '22222222-2222-4222-8222-222222222202';
    plat_xbox UUID := '22222222-2222-4222-8222-222222222203';
    plat_nintendo UUID := '22222222-2222-4222-8222-222222222204';
    plat_rockstar UUID := '22222222-2222-4222-8222-222222222205';
    plat_ea UUID := '22222222-2222-4222-8222-222222222206';
    plat_gog UUID := '22222222-2222-4222-8222-222222222207';

    -- Regions
    reg_global UUID := '33333333-3333-4333-8333-333333333301';
    reg_eu UUID := '33333333-3333-4333-8333-333333333302';
    reg_us UUID := '33333333-3333-4333-8333-333333333303';
    reg_uk UUID := '33333333-3333-4333-8333-333333333304';

    -- Sellers
    sel_nordic UUID := '44444444-4444-4444-8444-444444444401';
    sel_pixel UUID := '44444444-4444-4444-8444-444444444402';
    sel_hyper UUID := '44444444-4444-4444-8444-444444444403';
    sel_vault UUID := '44444444-4444-4444-8444-444444444404';
    sel_baltic UUID := '44444444-4444-4444-8444-444444444405';

    -- Products
    p_elden UUID := '55555555-5555-4555-8555-555555555501';
    p_cyberpunk UUID := '55555555-5555-4555-8555-555555555502';
    p_rdr2 UUID := '55555555-5555-4555-8555-555555555503';
    p_fifa UUID := '55555555-5555-4555-8555-555555555504';
    p_bg3 UUID := '55555555-5555-4555-8555-555555555505';
    p_witcher3 UUID := '55555555-5555-4555-8555-555555555506';
    p_minecraft UUID := '55555555-5555-4555-8555-555555555507';
    p_gta5 UUID := '55555555-5555-4555-8555-555555555508';
    p_hollow UUID := '55555555-5555-4555-8555-555555555509';
    p_helldivers UUID := '55555555-5555-4555-8555-555555555510';
    p_psn50 UUID := '55555555-5555-4555-8555-555555555511';
    p_xboxgp UUID := '55555555-5555-4555-8555-555555555512';
    p_zelda UUID := '55555555-5555-4555-8555-555555555513';
    p_stardew UUID := '55555555-5555-4555-8555-555555555514';
    p_sekiro UUID := '55555555-5555-4555-8555-555555555515';
    p_steam20 UUID := '55555555-5555-4555-8555-555555555516';

    -- Demo user (password: Demo1234!)
    u_demo UUID := '66666666-6666-4666-8666-666666666601';

    -- Homepage sections
    sec_hero UUID := '77777777-7777-4777-8777-777777777701';
    sec_categories UUID := '77777777-7777-4777-8777-777777777702';
    sec_bestsellers UUID := '77777777-7777-4777-8777-777777777703';
    sec_deals UUID := '77777777-7777-4777-8777-777777777704';
    sec_giftcards UUID := '77777777-7777-4777-8777-777777777705';

    rec RECORD;
    v_key_plain TEXT;
    i INT;
BEGIN
    -- 1. Demo User (bcrypt hash for 'Demo1234!')
    INSERT INTO users (id, name, email, password, email_verified_at, status)
    VALUES (
        u_demo,
        'Alex Gamer',
        'demo@eneba.local',
        crypt('Demo1234!', gen_salt('bf', 10)),
        NOW(),
        'active'
    )
    ON CONFLICT (email) DO NOTHING;

    -- 2. Categories
    INSERT INTO categories (id, parent_id, name, slug, description) VALUES
        (cat_games, NULL, 'Games', 'games', 'Digital PC and console game keys'),
        (cat_action, cat_games, 'Action & Adventure', 'action-adventure', 'Fast-paced action, shooters, and open-world adventures'),
        (cat_rpg, cat_games, 'RPG', 'rpg', 'Deep role-playing worlds and story-driven epics'),
        (cat_sports, cat_games, 'Sports & Racing', 'sports-racing', 'Competitive sports simulations and motorsport'),
        (cat_indie, cat_games, 'Indie', 'indie', 'Critically acclaimed independent masterpieces'),
        (cat_giftcards, NULL, 'Gift Cards & Subscriptions', 'gift-cards', 'Wallet top-ups and gaming memberships')
    ON CONFLICT (slug) DO NOTHING;

    -- 3. Platforms
    INSERT INTO platforms (id, name, slug) VALUES
        (plat_steam, 'Steam', 'steam'),
        (plat_psn, 'PlayStation', 'playstation'),
        (plat_xbox, 'Xbox Live', 'xbox'),
        (plat_nintendo, 'Nintendo Switch', 'nintendo'),
        (plat_rockstar, 'Rockstar', 'rockstar'),
        (plat_ea, 'EA App', 'ea-app'),
        (plat_gog, 'GOG.com', 'gog')
    ON CONFLICT (slug) DO NOTHING;

    -- 4. Regions
    INSERT INTO regions (id, name, code) VALUES
        (reg_global, 'GLOBAL', 'GLOBAL'),
        (reg_eu, 'EUROPE', 'EU'),
        (reg_us, 'UNITED STATES', 'US'),
        (reg_uk, 'UNITED KINGDOM', 'UK')
    ON CONFLICT (code) DO NOTHING;

    -- 5. Sellers
    INSERT INTO sellers (id, name, slug, rating, is_verified, is_active) VALUES
        (sel_nordic, 'NordicKeys', 'nordic-keys', 4.96, TRUE, TRUE),
        (sel_pixel, 'PixelVault Digital', 'pixelvault-digital', 4.89, TRUE, TRUE),
        (sel_hyper, 'HyperPlay Store', 'hyperplay-store', 4.78, TRUE, TRUE),
        (sel_vault, 'KeyForge EU', 'keyforge-eu', 4.92, TRUE, TRUE),
        (sel_baltic, 'BalticGames Hub', 'balticgames-hub', 4.65, FALSE, TRUE)
    ON CONFLICT (slug) DO NOTHING;

    -- 6. Products
    INSERT INTO products (id, category_id, name, slug, description, developer, publisher, release_date, product_type, thumbnail_url) VALUES
        (p_elden, cat_rpg, 'Elden Ring (PC) Steam Key', 'elden-ring-steam',
         'Rise, Tarnished, and be guided by grace to brandish the power of the Elden Ring and become an Elden Lord in the Lands Between. Built by FromSoftware and George R. R. Martin.',
         'FromSoftware', 'Bandai Namco', '2022-02-25', 'game_key',
         'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1245620/library_600x900_2x.jpg'),

        (p_cyberpunk, cat_rpg, 'Cyberpunk 2077: Ultimate Edition (PC) GOG Key', 'cyberpunk-2077-ultimate',
         'Immerse yourself in the dark future of Night City. Includes the base game Cyberpunk 2077 plus the acclaimed spy-thriller expansion Phantom Liberty.',
         'CD PROJEKT RED', 'CD PROJEKT RED', '2023-12-05', 'game_key',
         'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1091500/library_600x900_2x.jpg'),

        (p_rdr2, cat_action, 'Red Dead Redemption 2 (PC) Rockstar Key', 'red-dead-redemption-2',
         'America, 1899. Arthur Morgan and the Van der Linde gang are outlaws on the run. Winner of over 175 Game of the Year Awards.',
         'Rockstar Games', 'Rockstar Games', '2019-11-05', 'game_key',
         'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1174180/library_600x900_2x.jpg'),

        (p_fifa, cat_sports, 'EA SPORTS FC 25 (PC) EA App Key', 'ea-sports-fc-25',
         'Team up with friends in 5v5 Rush, manage your club to victory with FC IQ tactical overhaul, and experience authentic football across the world''s biggest competitions.',
         'EA Vancouver', 'Electronic Arts', '2024-09-27', 'game_key',
         'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2669320/library_600x900_2x.jpg'),

        (p_bg3, cat_rpg, 'Baldur''s Gate 3 (PC) Steam Key', 'baldurs-gate-3-steam',
         'Gather your party and return to the Forgotten Realms in a tale of fellowship and betrayal, sacrifice and survival, and the lure of absolute power.',
         'Larian Studios', 'Larian Studios', '2023-08-03', 'game_key',
         'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1086940/library_600x900_2x.jpg'),

        (p_witcher3, cat_rpg, 'The Witcher 3: Wild Hunt - Complete Edition', 'witcher-3-complete-edition',
         'Become a professional monster slayer and embark on an adventure of epic proportions. Includes Hearts of Stone and Blood and Wine expansions.',
         'CD PROJEKT RED', 'CD PROJEKT RED', '2016-08-30', 'game_key',
         'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/292030/library_600x900_2x.jpg'),

        (p_minecraft, cat_indie, 'Minecraft: Java & Bedrock Edition (PC) Key', 'minecraft-java-bedrock',
         'Create, explore, survive, repeat. Get both Minecraft: Java Edition and Bedrock Edition for Windows in one bundle.',
         'Mojang Studios', 'Xbox Game Studios', '2022-06-07', 'game_key',
         'https://images.igdb.com/igdb/image/upload/t_cover_big/co8fu7.jpg'),

        (p_gta5, cat_action, 'Grand Theft Auto V: Premium Edition (PC) Key', 'gta-v-premium-edition',
         'Experience the critically acclaimed open-world story of Los Santos plus full access to Grand Theft Auto Online and the Criminal Enterprise Starter Pack.',
         'Rockstar North', 'Rockstar Games', '2018-04-20', 'game_key',
         'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/271590/library_600x900_2x.jpg'),

        (p_hollow, cat_indie, 'Hollow Knight (PC) Steam Key', 'hollow-knight-steam',
         'Forge your own path in Hollow Knight! An epic action adventure through a vast ruined kingdom of insects and heroes.',
         'Team Cherry', 'Team Cherry', '2017-02-24', 'game_key',
         'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/367520/library_600x900_2x.jpg'),

        (p_helldivers, cat_action, 'HELLDIVERS 2 (PC) Steam Key', 'helldivers-2-steam',
         'The Galaxy''s Last Line of Offence. Enlist in the Helldivers and join the fight for freedom across a hostile galaxy in a fast, frantic, and ferocious third-person shooter.',
         'Arrowhead Game Studios', 'PlayStation Publishing', '2024-02-08', 'game_key',
         'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/553850/library_600x900_2x.jpg'),

        (p_psn50, cat_giftcards, 'PlayStation Network Card 50 EUR PSN Key', 'psn-card-50-eur',
         'Top up your PlayStation Store wallet instantly with 50 EUR. Buy the latest PS5 & PS4 games, DLCs, in-game currency, and PlayStation Plus memberships.',
         'Sony Interactive Entertainment', 'Sony Interactive Entertainment', '2024-01-01', 'gift_card',
         'https://images.unsplash.com/photo-1606144042614-b2417e99c4e3?auto=format&fit=crop&w=600&q=80'),

        (p_xboxgp, cat_giftcards, 'Xbox Game Pass Ultimate 3 Months Key', 'xbox-game-pass-ultimate-3m',
         'Play hundreds of high-quality games on console, PC, and cloud. Includes Xbox Live Gold, EA Play membership, and day-one releases.',
         'Microsoft', 'Xbox Game Studios', '2024-01-01', 'subscription',
         'https://images.unsplash.com/photo-1621259182978-fbf93132d53d?auto=format&fit=crop&w=600&q=80'),

        (p_zelda, cat_action, 'The Legend of Zelda: Tears of the Kingdom Switch Key', 'zelda-tears-of-the-kingdom',
         'An epic adventure across the land and skies of Hyrule awaits. Harness Link''s new abilities to fuse weapons and construct vehicles.',
         'Nintendo EPD', 'Nintendo', '2023-05-12', 'game_key',
         'https://images.igdb.com/igdb/image/upload/t_cover_big/co5vmg.jpg'),

        (p_stardew, cat_indie, 'Stardew Valley (PC) Steam Key', 'stardew-valley-steam',
         'You''ve inherited your grandfather''s old farm plot in Stardew Valley. Armed with hand-me-down tools and a few coins, you set out to begin your new life.',
         'ConcernedApe', 'ConcernedApe', '2016-02-26', 'game_key',
         'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/413150/library_600x900_2x.jpg'),

        (p_sekiro, cat_action, 'Sekiro: Shadows Die Twice - GOTY Edition Steam Key', 'sekiro-shadows-die-twice',
         'Carve your own clever path to vengeance in the award-winning adventure from FromSoftware. Includes Boss Rush modes and Remnants.',
         'FromSoftware', 'Activision', '2019-03-22', 'game_key',
         'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/814380/library_600x900_2x.jpg'),

        (p_steam20, cat_giftcards, 'Steam Gift Card 20 EUR Key', 'steam-gift-card-20-eur',
         'Add 20 EUR directly to your Steam Wallet. Redeemable for thousands of PC games, software, hardware, and in-game items.',
         'Valve', 'Valve', '2024-01-01', 'gift_card',
         'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=600&q=80')
    ON CONFLICT (slug) DO NOTHING;

    -- 7. Product <-> Platform mappings
    INSERT INTO product_platforms (product_id, platform_id) VALUES
        (p_elden, plat_steam),
        (p_cyberpunk, plat_gog),
        (p_cyberpunk, plat_steam),
        (p_rdr2, plat_rockstar),
        (p_fifa, plat_ea),
        (p_bg3, plat_steam),
        (p_witcher3, plat_gog),
        (p_witcher3, plat_steam),
        (p_minecraft, plat_xbox),
        (p_gta5, plat_rockstar),
        (p_hollow, plat_steam),
        (p_helldivers, plat_steam),
        (p_psn50, plat_psn),
        (p_xboxgp, plat_xbox),
        (p_zelda, plat_nintendo),
        (p_stardew, plat_steam),
        (p_sekiro, plat_steam),
        (p_steam20, plat_steam)
    ON CONFLICT DO NOTHING;

    -- 8. Product <-> Region mappings
    INSERT INTO product_regions (product_id, region_id) VALUES
        (p_elden, reg_global), (p_elden, reg_eu),
        (p_cyberpunk, reg_global), (p_cyberpunk, reg_eu),
        (p_rdr2, reg_global), (p_rdr2, reg_eu),
        (p_fifa, reg_global), (p_fifa, reg_eu),
        (p_bg3, reg_global), (p_bg3, reg_eu),
        (p_witcher3, reg_global),
        (p_minecraft, reg_global), (p_minecraft, reg_us),
        (p_gta5, reg_global), (p_gta5, reg_eu),
        (p_hollow, reg_global),
        (p_helldivers, reg_eu), (p_helldivers, reg_us),
        (p_psn50, reg_eu),
        (p_xboxgp, reg_global), (p_xboxgp, reg_eu),
        (p_zelda, reg_eu), (p_zelda, reg_us),
        (p_stardew, reg_global),
        (p_sekiro, reg_global), (p_sekiro, reg_eu),
        (p_steam20, reg_eu), (p_steam20, reg_global)
    ON CONFLICT DO NOTHING;

    -- 9. Multi-seller Offers (3 sellers per top product so buyers can compare!)
    INSERT INTO offers (id, product_id, seller_id, region_id, price, currency, condition, is_active) VALUES
        -- Elden Ring
        ('88888888-8888-4888-8888-888888880101', p_elden, sel_nordic, reg_global, 34.49, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888880102', p_elden, sel_pixel,  reg_global, 36.20, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888880103', p_elden, sel_vault,  reg_eu,     33.15, 'EUR', 'digital', TRUE),

        -- Cyberpunk 2077
        ('88888888-8888-4888-8888-888888880201', p_cyberpunk, sel_pixel,  reg_global, 38.99, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888880202', p_cyberpunk, sel_nordic, reg_eu,     37.40, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888880203', p_cyberpunk, sel_hyper,  reg_global, 41.50, 'EUR', 'digital', TRUE),

        -- Red Dead Redemption 2
        ('88888888-8888-4888-8888-888888880301', p_rdr2, sel_hyper,  reg_global, 16.85, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888880302', p_rdr2, sel_nordic, reg_global, 17.99, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888880303', p_rdr2, sel_baltic, reg_eu,     15.95, 'EUR', 'digital', TRUE),

        -- EA SPORTS FC 25
        ('88888888-8888-4888-8888-888888880401', p_fifa, sel_vault,  reg_eu,     27.90, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888880402', p_fifa, sel_nordic, reg_global, 29.50, 'EUR', 'digital', TRUE),

        -- Baldur's Gate 3
        ('88888888-8888-4888-8888-888888880501', p_bg3, sel_nordic, reg_global, 46.90, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888880502', p_bg3, sel_pixel,  reg_eu,     45.20, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888880503', p_bg3, sel_hyper,  reg_global, 48.99, 'EUR', 'digital', TRUE),

        -- Witcher 3
        ('88888888-8888-4888-8888-888888880601', p_witcher3, sel_vault,  reg_global, 9.49,  'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888880602', p_witcher3, sel_baltic, reg_global, 8.99,  'EUR', 'digital', TRUE),

        -- Minecraft
        ('88888888-8888-4888-8888-888888880701', p_minecraft, sel_nordic, reg_global, 18.75, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888880702', p_minecraft, sel_pixel,  reg_us,     17.90, 'EUR', 'digital', TRUE),

        -- GTA V
        ('88888888-8888-4888-8888-888888880801', p_gta5, sel_hyper,  reg_global, 11.45, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888880802', p_gta5, sel_nordic, reg_eu,     10.99, 'EUR', 'digital', TRUE),

        -- Hollow Knight
        ('88888888-8888-4888-8888-888888880901', p_hollow, sel_pixel,  reg_global, 7.25, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888880902', p_hollow, sel_vault,  reg_global, 7.80, 'EUR', 'digital', TRUE),

        -- Helldivers 2
        ('88888888-8888-4888-8888-888888881001', p_helldivers, sel_nordic, reg_eu, 29.85, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888881002', p_helldivers, sel_hyper,  reg_us, 31.10, 'EUR', 'digital', TRUE),

        -- PSN 50 EUR
        ('88888888-8888-4888-8888-888888881101', p_psn50, sel_nordic, reg_eu, 44.99, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888881102', p_psn50, sel_vault,  reg_eu, 45.75, 'EUR', 'digital', TRUE),

        -- Xbox Game Pass Ultimate
        ('88888888-8888-4888-8888-888888881201', p_xboxgp, sel_pixel,  reg_global, 28.49, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888881202', p_xboxgp, sel_nordic, reg_eu,     27.99, 'EUR', 'digital', TRUE),

        -- Zelda TOTK
        ('88888888-8888-4888-8888-888888881301', p_zelda, sel_vault,  reg_eu, 49.90, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888881302', p_zelda, sel_nordic, reg_us, 52.40, 'EUR', 'digital', TRUE),

        -- Stardew Valley
        ('88888888-8888-4888-8888-888888881401', p_stardew, sel_baltic, reg_global, 9.20, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888881402', p_stardew, sel_nordic, reg_global, 9.75, 'EUR', 'digital', TRUE),

        -- Sekiro
        ('88888888-8888-4888-8888-888888881501', p_sekiro, sel_pixel,  reg_global, 24.90, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888881502', p_sekiro, sel_vault,  reg_eu,     23.80, 'EUR', 'digital', TRUE),

        -- Steam 20 EUR
        ('88888888-8888-4888-8888-888888881601', p_steam20, sel_nordic, reg_eu,     18.95, 'EUR', 'digital', TRUE),
        ('88888888-8888-4888-8888-888888881602', p_steam20, sel_hyper,  reg_global, 19.49, 'EUR', 'digital', TRUE)
    ON CONFLICT (id) DO NOTHING;

    -- 10. Encrypted Digital Keys (5 available keys per offer using pgcrypto pgp_sym_encrypt)
    FOR rec IN SELECT id FROM offers LOOP
        FOR i IN 1..5 LOOP
            v_key_plain := 'ENB-'
                || UPPER(SUBSTR(MD5(rec.id::text || '-A-' || i::text), 1, 5)) || '-'
                || UPPER(SUBSTR(MD5(rec.id::text || '-B-' || i::text), 1, 5)) || '-'
                || UPPER(SUBSTR(MD5(rec.id::text || '-C-' || i::text), 1, 5));

            INSERT INTO digital_keys (offer_id, encrypted_key, key_hash, status)
            VALUES (
                rec.id,
                pgp_sym_encrypt(v_key_plain, v_enc_key),
                encode(digest(v_key_plain, 'sha256'), 'hex'),
                'available'
            )
            ON CONFLICT (key_hash) DO NOTHING;
        END LOOP;
    END LOOP;

    -- 11. Database-Driven Homepage Sections (Nothing hardcoded on frontend!)
    INSERT INTO homepage_sections (id, title, section_type, position, is_active, configuration) VALUES
        (sec_hero, 'Featured Spotlight', 'hero_banner', 1, TRUE,
         '{"subtitle": "Instant digital delivery • Trusted marketplace sellers", "autoplayMs": 6000}'::jsonb),

        (sec_categories, 'Browse by Category', 'category_strip', 2, TRUE,
         '{"subtitle": "Jump straight into your favorite genres and top-ups"}'::jsonb),

        (sec_bestsellers, 'Top Best Sellers', 'product_grid', 3, TRUE,
         '{"subtitle": "Most popular digital keys on Eneba right now", "ctaLabel": "Explore all games", "ctaUrl": "/store?sort=popular"}'::jsonb),

        (sec_deals, 'Hot Deals Under €20', 'deals_grid', 4, TRUE,
         '{"subtitle": "Unbeatable prices from verified sellers", "badge": "HOT DEAL", "ctaLabel": "See all deals", "ctaUrl": "/store?max_price=20&sort=price_asc"}'::jsonb),

        (sec_giftcards, 'Gift Cards & Subscriptions', 'product_grid', 5, TRUE,
         '{"subtitle": "Top up PlayStation, Steam, and Xbox wallets for less", "ctaLabel": "All gift cards", "ctaUrl": "/store?category=gift-cards"}'::jsonb)
    ON CONFLICT (id) DO NOTHING;

    -- 12. Homepage Items
    INSERT INTO homepage_items (id, section_id, product_id, title, image_url, target_url, position, metadata) VALUES
        -- Hero Banner slides
        ('99999999-9999-4999-8999-999999990101', sec_hero, p_elden,
         'Elden Ring — Rise, Tarnished',
         'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1245620/library_hero.jpg',
         '/product/elden-ring-steam', 1,
         '{"eyebrow": "GAME OF THE YEAR", "description": "Compare verified sellers and get instant Steam key delivery from €33.15.", "ctaText": "Shop Elden Ring", "discountTag": "-45%"}'::jsonb),

        ('99999999-9999-4999-8999-999999990102', sec_hero, p_cyberpunk,
         'Cyberpunk 2077: Ultimate Edition',
         'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1091500/library_hero.jpg',
         '/product/cyberpunk-2077-ultimate', 2,
         '{"eyebrow": "COMPLETE NIGHT CITY", "description": "Includes base game + Phantom Liberty expansion. Instant digital key.", "ctaText": "Compare Offers", "discountTag": "-38%"}'::jsonb),

        ('99999999-9999-4999-8999-999999990103', sec_hero, p_helldivers,
         'HELLDIVERS 2 — Spread Democracy',
         'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/553850/library_hero.jpg',
         '/product/helldivers-2-steam', 3,
         '{"eyebrow": "CO-OP HIT", "description": "Squad up with friends across the galaxy. Instant Steam activation.", "ctaText": "Get Your Key", "discountTag": "-25%"}'::jsonb),

        -- Category Strip items
        ('99999999-9999-4999-8999-999999990201', sec_categories, NULL, 'Action & Adventure', NULL, '/store?category=action-adventure', 1, '{"icon": "swords", "accent": "#E41B88", "tagline": "Open worlds & shooters"}'::jsonb),
        ('99999999-9999-4999-8999-999999990202', sec_categories, NULL, 'RPG', NULL, '/store?category=rpg', 2, '{"icon": "sparkles", "accent": "#8B5CF6", "tagline": "Epic story-driven quests"}'::jsonb),
        ('99999999-9999-4999-8999-999999990203', sec_categories, NULL, 'Sports & Racing', NULL, '/store?category=sports-racing', 3, '{"icon": "trophy", "accent": "#10B981", "tagline": "Football & motorsport"}'::jsonb),
        ('99999999-9999-4999-8999-999999990204', sec_categories, NULL, 'Indie Gems', NULL, '/store?category=indie', 4, '{"icon": "gamepad", "accent": "#F59E0B", "tagline": "Critically acclaimed hits"}'::jsonb),
        ('99999999-9999-4999-8999-999999990205', sec_categories, NULL, 'Gift Cards', NULL, '/store?category=gift-cards', 5, '{"icon": "gift", "accent": "#FAD318", "tagline": "PSN, Xbox & Steam"}'::jsonb),

        -- Best Sellers items
        ('99999999-9999-4999-8999-999999990301', sec_bestsellers, p_elden,      NULL, NULL, '/product/elden-ring-steam', 1, '{"badge": "BESTSELLER", "cashback": "10%"}'::jsonb),
        ('99999999-9999-4999-8999-999999990302', sec_bestsellers, p_bg3,        NULL, NULL, '/product/baldurs-gate-3-steam', 2, '{"badge": "TOP RATED", "cashback": "8%"}'::jsonb),
        ('99999999-9999-4999-8999-999999990303', sec_bestsellers, p_cyberpunk,  NULL, NULL, '/product/cyberpunk-2077-ultimate', 3, '{"badge": "HOT", "cashback": "10%"}'::jsonb),
        ('99999999-9999-4999-8999-999999990304', sec_bestsellers, p_helldivers, NULL, NULL, '/product/helldivers-2-steam', 4, '{"badge": "TRENDING", "cashback": "7%"}'::jsonb),

        -- Hot Deals Under €20
        ('99999999-9999-4999-8999-999999990401', sec_deals, p_rdr2,     NULL, NULL, '/product/red-dead-redemption-2', 1, '{"badge": "-73%", "cashback": "10%"}'::jsonb),
        ('99999999-9999-4999-8999-999999990402', sec_deals, p_witcher3, NULL, NULL, '/product/witcher-3-complete-edition', 2, '{"badge": "-80%", "cashback": "10%"}'::jsonb),
        ('99999999-9999-4999-8999-999999990403', sec_deals, p_gta5,     NULL, NULL, '/product/gta-v-premium-edition', 3, '{"badge": "-65%", "cashback": "8%"}'::jsonb),
        ('99999999-9999-4999-8999-999999990404', sec_deals, p_hollow,   NULL, NULL, '/product/hollow-knight-steam', 4, '{"badge": "-50%", "cashback": "5%"}'::jsonb),

        -- Gift Cards & Subscriptions
        ('99999999-9999-4999-8999-999999990501', sec_giftcards, p_psn50,   NULL, NULL, '/product/psn-card-50-eur', 1, '{"badge": "INSTANT", "cashback": "5%"}'::jsonb),
        ('99999999-9999-4999-8999-999999990502', sec_giftcards, p_xboxgp,  NULL, NULL, '/product/xbox-game-pass-ultimate-3m', 2, '{"badge": "POPULAR", "cashback": "8%"}'::jsonb),
        ('99999999-9999-4999-8999-999999990503', sec_giftcards, p_steam20, NULL, NULL, '/product/steam-gift-card-20-eur', 3, '{"badge": "SAVE 5%", "cashback": "5%"}'::jsonb),
        ('99999999-9999-4999-8999-999999990504', sec_giftcards, p_minecraft, NULL, NULL, '/product/minecraft-java-bedrock', 4, '{"badge": "BUNDLE", "cashback": "6%"}'::jsonb)
    ON CONFLICT (id) DO NOTHING;
END $$;
