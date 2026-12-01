-- Migration 003: Per-User Rate Limiting, Circuit Breaker, Chunk Retries & Compensation Logs
-- Idempotent and safe to run on existing databases.

-- 1. Per-user / per-IP sliding/fixed window rate limiting
CREATE TABLE IF NOT EXISTS rate_limits (
    bucket_key VARCHAR(160) NOT NULL,
    window_start TIMESTAMPTZ NOT NULL,
    request_count INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (bucket_key, window_start)
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_window
    ON rate_limits(window_start);

-- 2. Shared Circuit Breaker state (shared across API & parallel worker processes)
CREATE TABLE IF NOT EXISTS circuit_breakers (
    service_name VARCHAR(80) PRIMARY KEY,
    state VARCHAR(20) NOT NULL DEFAULT 'CLOSED'
        CHECK (state IN ('CLOSED', 'OPEN', 'HALF_OPEN')),
    failure_count INTEGER NOT NULL DEFAULT 0,
    success_count INTEGER NOT NULL DEFAULT 0,
    failure_threshold INTEGER NOT NULL DEFAULT 5,
    recovery_timeout_seconds INTEGER NOT NULL DEFAULT 25,
    simulated_mode VARCHAR(20) NOT NULL DEFAULT 'healthy'
        CHECK (simulated_mode IN ('healthy', 'flaky', 'outage')),
    last_failure_reason TEXT,
    opened_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO circuit_breakers (service_name, state, failure_threshold, recovery_timeout_seconds, simulated_mode)
VALUES ('code_validation_service', 'CLOSED', 5, 25, 'healthy')
ON CONFLICT (service_name) DO NOTHING;

-- 3. Compensation & Retry Audit Log
CREATE TABLE IF NOT EXISTS compensation_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type VARCHAR(40) NOT NULL,
    entity_id VARCHAR(80) NOT NULL,
    action VARCHAR(80) NOT NULL,
    reason TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_compensation_logs_created
    ON compensation_logs(created_at DESC);

-- 4. Extend import_job_chunks for automatic exponential-backoff retries
ALTER TABLE import_job_chunks
    ADD COLUMN IF NOT EXISTS max_attempts INTEGER NOT NULL DEFAULT 5,
    ADD COLUMN IF NOT EXISTS next_retry_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_error TEXT;

-- Update status check constraint on import_job_chunks to allow 'retrying'
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'import_job_chunks_status_check'
    ) THEN
        ALTER TABLE import_job_chunks DROP CONSTRAINT import_job_chunks_status_check;
    END IF;
    ALTER TABLE import_job_chunks
        ADD CONSTRAINT import_job_chunks_status_check
        CHECK (status IN ('pending', 'retrying', 'processing', 'completed', 'failed'));
END $$;

CREATE INDEX IF NOT EXISTS idx_import_chunks_retry_queue
    ON import_job_chunks(status, next_retry_at, created_at, chunk_index)
    WHERE status IN ('pending', 'retrying');
