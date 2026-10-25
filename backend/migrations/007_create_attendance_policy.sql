-- ============================================================
-- Migration 007: Create `attendance_policy` table
-- ============================================================
-- Configurable attendance policy — no hardcoded 09:00 AM.

CREATE TABLE IF NOT EXISTS attendance_policy (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    office_start_time     TIME NOT NULL DEFAULT '09:00:00',
    grace_period_minutes  INT NOT NULL DEFAULT 15 CHECK (grace_period_minutes >= 0),
    office_timezone       VARCHAR(50) NOT NULL DEFAULT 'Asia/Karachi',
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_attendance_policy_updated_at ON attendance_policy;
CREATE TRIGGER trg_attendance_policy_updated_at
    BEFORE UPDATE ON attendance_policy
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Seed the default policy row (singleton pattern)
INSERT INTO attendance_policy (office_start_time, grace_period_minutes, office_timezone)
VALUES ('09:00:00', 15, 'Asia/Karachi')
ON CONFLICT DO NOTHING;
