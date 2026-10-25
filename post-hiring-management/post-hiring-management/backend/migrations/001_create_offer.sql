-- ============================================================
-- Migration 001: Create the `offer` table
-- ============================================================

-- Enum type for offer status
DO $$ BEGIN
    CREATE TYPE offer_status AS ENUM ('Draft', 'Sent', 'Accepted', 'Rejected');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Enum type for email delivery status
DO $$ BEGIN
    CREATE TYPE email_delivery_status AS ENUM ('Pending', 'Sent', 'Failed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS offer (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id    UUID NOT NULL REFERENCES candidate(id) ON DELETE CASCADE,
    salary          NUMERIC(15, 2) NOT NULL CHECK (salary > 0),
    joining_date    DATE NOT NULL,
    expiry_date     DATE NOT NULL,
    designation     VARCHAR(150) NOT NULL,
    department      VARCHAR(100) NOT NULL,
    storage_path    TEXT,                                     -- Supabase Storage path (not a URL)
    status          offer_status NOT NULL DEFAULT 'Draft',
    email_delivery_status email_delivery_status NOT NULL DEFAULT 'Pending',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- A candidate can have at most one 'Sent' or 'Accepted' offer
    CONSTRAINT uq_candidate_active_offer
        EXCLUDE USING btree (candidate_id WITH =)
        WHERE (status IN ('Sent', 'Accepted'))
);

-- Auto-update `updated_at` on row change
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_offer_updated_at ON offer;
CREATE TRIGGER trg_offer_updated_at
    BEFORE UPDATE ON offer
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Indexes
CREATE INDEX IF NOT EXISTS idx_offer_candidate ON offer(candidate_id);
CREATE INDEX IF NOT EXISTS idx_offer_status ON offer(status);
