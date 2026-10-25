-- ============================================================
-- Migration 002: Create the `document_verification` table
-- ============================================================

DO $$ BEGIN
    CREATE TYPE document_type AS ENUM ('CNIC', 'Resume', 'Degree', 'Other');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE verification_status AS ENUM ('Pending', 'Verified', 'Rejected');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS document_verification (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id        UUID NOT NULL REFERENCES candidate(id) ON DELETE CASCADE,
    document_type       document_type NOT NULL,
    file_url            TEXT NOT NULL,
    verification_status verification_status NOT NULL DEFAULT 'Pending',
    hr_remarks          TEXT,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- One record per document type per candidate
    CONSTRAINT uq_candidate_document UNIQUE (candidate_id, document_type)
);

DROP TRIGGER IF EXISTS trg_doc_verification_updated_at ON document_verification;
CREATE TRIGGER trg_doc_verification_updated_at
    BEFORE UPDATE ON document_verification
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_doc_candidate ON document_verification(candidate_id);
CREATE INDEX IF NOT EXISTS idx_doc_status ON document_verification(verification_status);
