-- Migration 002: Seller Accounts + Async Chunked CSV Import Queue
-- Safe and idempotent for both fresh and existing databases.

-- 1. Link sellers to user accounts
ALTER TABLE sellers
    ADD COLUMN IF NOT EXISTS user_id UUID UNIQUE REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_sellers_user_id ON sellers(user_id);

-- Ensure a seller cannot accidentally create duplicate active offers for the same product+region
CREATE UNIQUE INDEX IF NOT EXISTS idx_offers_seller_product_region
    ON offers(seller_id, product_id, region_id);

-- 2. Parent CSV Import Jobs table
CREATE TABLE IF NOT EXISTS import_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    seller_id UUID NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    filename VARCHAR(255) NOT NULL,
    status VARCHAR(25) NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'processing', 'completed', 'completed_with_errors', 'failed')),
    chunk_size INTEGER NOT NULL DEFAULT 250,
    total_rows INTEGER NOT NULL DEFAULT 0,
    processed_rows INTEGER NOT NULL DEFAULT 0,
    inserted_rows INTEGER NOT NULL DEFAULT 0,
    duplicate_rows INTEGER NOT NULL DEFAULT 0,
    failed_rows INTEGER NOT NULL DEFAULT 0,
    total_chunks INTEGER NOT NULL DEFAULT 0,
    completed_chunks INTEGER NOT NULL DEFAULT 0,
    failed_chunks INTEGER NOT NULL DEFAULT 0,
    error_summary JSONB NOT NULL DEFAULT '[]'::jsonb,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_import_jobs_seller_created
    ON import_jobs(seller_id, created_at DESC);

-- 3. Chunk Queue table (consumed concurrently by parallel workers via FOR UPDATE SKIP LOCKED)
CREATE TABLE IF NOT EXISTS import_job_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id UUID NOT NULL REFERENCES import_jobs(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    row_count INTEGER NOT NULL DEFAULT 0,
    inserted_count INTEGER NOT NULL DEFAULT 0,
    duplicate_count INTEGER NOT NULL DEFAULT 0,
    failed_count INTEGER NOT NULL DEFAULT 0,
    payload JSONB NOT NULL,
    errors JSONB NOT NULL DEFAULT '[]'::jsonb,
    worker_id VARCHAR(64),
    attempts INTEGER NOT NULL DEFAULT 0,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (job_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_import_chunks_queue
    ON import_job_chunks(status, created_at ASC, chunk_index ASC)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_import_chunks_job
    ON import_job_chunks(job_id, chunk_index ASC);
