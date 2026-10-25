-- ============================================================
-- Migration 004: Create the `employee` table
-- ============================================================

DO $$ BEGIN
    CREATE TYPE employment_type AS ENUM ('Full-Time', 'Part-Time', 'Contract');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE employee_status AS ENUM ('Active', 'Probation', 'Terminated');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Sequence for auto-incrementing employee IDs (EMP-1001, EMP-1002, ...)
CREATE SEQUENCE IF NOT EXISTS employee_id_seq START WITH 1001;

CREATE TABLE IF NOT EXISTS employee (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id    UUID NOT NULL UNIQUE REFERENCES candidate(id) ON DELETE CASCADE,  -- 1-to-1
    employee_id     VARCHAR(20) NOT NULL UNIQUE DEFAULT ('EMP-' || nextval('employee_id_seq')::TEXT),
    department      VARCHAR(100) NOT NULL,
    designation     VARCHAR(100) NOT NULL,
    joining_date    DATE NOT NULL,
    employment_type employment_type NOT NULL DEFAULT 'Full-Time',
    status          employee_status NOT NULL DEFAULT 'Probation',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_employee_updated_at ON employee;
CREATE TRIGGER trg_employee_updated_at
    BEFORE UPDATE ON employee
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_employee_department ON employee(department);
CREATE INDEX IF NOT EXISTS idx_employee_status ON employee(status);
