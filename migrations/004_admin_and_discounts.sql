-- Migration 004: Admin RBAC Role & Purchase Discount Codes
-- Idempotent and safe for fresh or existing databases.

-- 1. Add role column to users
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'user';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'users_role_check'
    ) THEN
        ALTER TABLE users
            ADD CONSTRAINT users_role_check CHECK (role IN ('user', 'admin'));
    END IF;
END $$;

-- Seed a default Admin user (admin@eneba.local / Admin1234!)
INSERT INTO users (id, name, email, password, email_verified_at, status, role)
VALUES (
    '66666666-6666-4666-8666-666666666602',
    'Eneba Admin',
    'admin@eneba.local',
    crypt('Admin1234!', gen_salt('bf', 10)),
    NOW(),
    'active',
    'admin'
)
ON CONFLICT (email) DO UPDATE SET role = 'admin';

-- 2. Discount Codes table
CREATE TABLE IF NOT EXISTS discount_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(50) UNIQUE NOT NULL,
    description TEXT,
    discount_type VARCHAR(20) NOT NULL CHECK (discount_type IN ('percentage', 'fixed')),
    discount_value NUMERIC(12,2) NOT NULL CHECK (discount_value > 0),
    min_order_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (min_order_amount >= 0),
    max_uses INTEGER CHECK (max_uses IS NULL OR max_uses > 0),
    used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_discount_codes_code_active
    ON discount_codes(code, is_active);

-- 3. Track applied discount on orders
ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS discount_code_id UUID REFERENCES discount_codes(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS discount_code VARCHAR(50),
    ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0);

-- 4. Seed starter promo codes
INSERT INTO discount_codes (code, description, discount_type, discount_value, min_order_amount, max_uses, is_active) VALUES
    ('ENEBA10', '10% off any digital key purchase', 'percentage', 10.00, 0.00, NULL, TRUE),
    ('SAVE5',   '€5.00 off orders of €20.00 or more', 'fixed', 5.00, 20.00, 500, TRUE),
    ('VIP25',   '25% off orders of €35.00 or more (limited)', 'percentage', 25.00, 35.00, 50, TRUE)
ON CONFLICT (code) DO NOTHING;
