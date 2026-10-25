-- ============================================================
-- Migration 000: Create the mock `candidate` table (ATS Bridge)
-- Run this FIRST if you are setting up a fresh database without the ATS!
-- ============================================================

CREATE TABLE IF NOT EXISTS candidate (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    first_name      VARCHAR(100) NOT NULL,
    last_name       VARCHAR(100) NOT NULL,
    email           VARCHAR(255) NOT NULL UNIQUE,
    phone           VARCHAR(20),
    resume_url      TEXT,
    applied_job     VARCHAR(150),
    status          VARCHAR(50) DEFAULT 'Interviewing',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Auto-update `updated_at` on row change
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_candidate_updated_at ON candidate;
CREATE TRIGGER trg_candidate_updated_at
    BEFORE UPDATE ON candidate
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
