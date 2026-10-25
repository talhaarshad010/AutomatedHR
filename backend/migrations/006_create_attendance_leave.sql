-- ============================================================
-- Migration 006: Create attendance, leave_balance, leave_request
-- ============================================================

-- ── attendance_status enum ───────────────────────────────────
DO $$ BEGIN
    CREATE TYPE attendance_status AS ENUM ('Present', 'Absent', 'Late', 'Leave');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ── leave_type enum ──────────────────────────────────────────
DO $$ BEGIN
    CREATE TYPE leave_type AS ENUM ('Sick', 'Casual', 'Annual');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ── leave_request_status enum ────────────────────────────────
DO $$ BEGIN
    CREATE TYPE leave_request_status AS ENUM ('Pending', 'Approved', 'Rejected');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;


-- ── attendance table ─────────────────────────────────────────

CREATE TABLE IF NOT EXISTS attendance (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id    UUID NOT NULL REFERENCES employee(id) ON DELETE CASCADE,
    date           DATE NOT NULL,
    check_in_time  TIMESTAMPTZ,
    check_out_time TIMESTAMPTZ,
    status         attendance_status NOT NULL DEFAULT 'Absent',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- One attendance record per employee per day
    CONSTRAINT uq_employee_attendance_date UNIQUE (employee_id, date)
);

DROP TRIGGER IF EXISTS trg_attendance_updated_at ON attendance;
CREATE TRIGGER trg_attendance_updated_at
    BEFORE UPDATE ON attendance
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_attendance_employee ON attendance(employee_id);
CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance(date);
CREATE INDEX IF NOT EXISTS idx_attendance_status ON attendance(status);


-- ── leave_balance table ──────────────────────────────────────

CREATE TABLE IF NOT EXISTS leave_balance (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id     UUID NOT NULL REFERENCES employee(id) ON DELETE CASCADE,
    leave_type      leave_type NOT NULL,
    total_allocated INT NOT NULL DEFAULT 0,
    used            INT NOT NULL DEFAULT 0,
    remaining       INT NOT NULL DEFAULT 0,

    CONSTRAINT chk_remaining_non_negative CHECK (remaining >= 0),
    CONSTRAINT uq_employee_leave_type UNIQUE (employee_id, leave_type)
);

CREATE INDEX IF NOT EXISTS idx_leave_balance_employee ON leave_balance(employee_id);


-- ── leave_request table ──────────────────────────────────────

CREATE TABLE IF NOT EXISTS leave_request (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id  UUID NOT NULL REFERENCES employee(id) ON DELETE CASCADE,
    leave_type   leave_type NOT NULL,
    start_date   DATE NOT NULL,
    end_date     DATE NOT NULL,
    reason       TEXT NOT NULL,
    status       leave_request_status NOT NULL DEFAULT 'Pending',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT chk_leave_dates CHECK (end_date >= start_date)
);

DROP TRIGGER IF EXISTS trg_leave_request_updated_at ON leave_request;
CREATE TRIGGER trg_leave_request_updated_at
    BEFORE UPDATE ON leave_request
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_leave_request_employee ON leave_request(employee_id);
CREATE INDEX IF NOT EXISTS idx_leave_request_status ON leave_request(status);
