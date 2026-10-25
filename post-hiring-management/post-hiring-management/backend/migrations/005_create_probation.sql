-- ============================================================
-- Migration 005: Create the `probation` table
-- ============================================================

DO $$ BEGIN
    CREATE TYPE probation_status AS ENUM ('Pending', 'Confirmed', 'Extended', 'Terminated');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS probation (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id      UUID NOT NULL REFERENCES employee(id) ON DELETE CASCADE,
    start_date       DATE NOT NULL,
    end_date         DATE NOT NULL,
    manager_feedback TEXT,
    hr_feedback      TEXT,
    final_status     probation_status NOT NULL DEFAULT 'Pending',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT chk_probation_dates CHECK (end_date > start_date)
);

DROP TRIGGER IF EXISTS trg_probation_updated_at ON probation;
CREATE TRIGGER trg_probation_updated_at
    BEFORE UPDATE ON probation
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_probation_employee ON probation(employee_id);
CREATE INDEX IF NOT EXISTS idx_probation_status ON probation(final_status);
CREATE INDEX IF NOT EXISTS idx_probation_end_date ON probation(end_date);
