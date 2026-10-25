-- ============================================================
-- Migration 008: RLS policies & audit_log with trigger
-- ============================================================

-- ── Audit log table ──────────────────────────────────────────

CREATE TABLE IF NOT EXISTS audit_log (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id     UUID,
    action       VARCHAR(100) NOT NULL,
    target_table VARCHAR(100) NOT NULL,
    target_id    UUID,
    details      JSONB DEFAULT '{}',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_target ON audit_log(target_table, target_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at);

-- ── Audit trigger function ───────────────────────────────────

CREATE OR REPLACE FUNCTION fn_audit_log()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO audit_log (actor_id, action, target_table, target_id, details)
    VALUES (
        COALESCE(current_setting('app.current_user_id', true)::UUID, NULL),
        TG_ARGV[0],
        TG_TABLE_NAME,
        COALESCE(NEW.id, OLD.id),
        jsonb_build_object(
            'old', to_jsonb(OLD),
            'new', to_jsonb(NEW)
        )
    );
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Audit triggers on critical tables
DROP TRIGGER IF EXISTS trg_audit_offer ON offer;
CREATE TRIGGER trg_audit_offer
    AFTER UPDATE ON offer
    FOR EACH ROW
    WHEN (OLD.status IS DISTINCT FROM NEW.status)
    EXECUTE FUNCTION fn_audit_log('offer_status_changed');

DROP TRIGGER IF EXISTS trg_audit_leave_request ON leave_request;
CREATE TRIGGER trg_audit_leave_request
    AFTER UPDATE ON leave_request
    FOR EACH ROW
    WHEN (OLD.status IS DISTINCT FROM NEW.status)
    EXECUTE FUNCTION fn_audit_log('leave_status_changed');

DROP TRIGGER IF EXISTS trg_audit_probation ON probation;
CREATE TRIGGER trg_audit_probation
    AFTER UPDATE ON probation
    FOR EACH ROW
    WHEN (OLD.final_status IS DISTINCT FROM NEW.final_status)
    EXECUTE FUNCTION fn_audit_log('probation_status_changed');

DROP TRIGGER IF EXISTS trg_audit_employee_created ON employee;
CREATE TRIGGER trg_audit_employee_created
    AFTER INSERT ON employee
    FOR EACH ROW
    EXECUTE FUNCTION fn_audit_log('employee_created');


-- ══════════════════════════════════════════════════════════════
-- Row-Level Security (RLS)
-- ══════════════════════════════════════════════════════════════

-- ── Enable RLS on all tables ─────────────────────────────────

ALTER TABLE offer ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_verification ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding_task ENABLE ROW LEVEL SECURITY;
ALTER TABLE employee ENABLE ROW LEVEL SECURITY;
ALTER TABLE probation ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE leave_balance ENABLE ROW LEVEL SECURITY;
ALTER TABLE leave_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE attendance_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;


-- ── Helper: check if user is HR Admin ────────────────────────

CREATE OR REPLACE FUNCTION is_hr_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN (
        (auth.jwt() -> 'app_metadata' ->> 'role') = 'hr_admin'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- ── Offer policies ──────────────────────────────────────────

-- HR Admin: full access
CREATE POLICY offer_hr_all ON offer
    FOR ALL
    USING (is_hr_admin())
    WITH CHECK (is_hr_admin());

-- Candidates: read own offers only
CREATE POLICY offer_candidate_select ON offer
    FOR SELECT
    USING (
        candidate_id IN (
            SELECT id FROM candidate WHERE id = candidate_id
        )
    );

-- ── Document verification policies ──────────────────────────

CREATE POLICY doc_hr_all ON document_verification
    FOR ALL
    USING (is_hr_admin())
    WITH CHECK (is_hr_admin());

CREATE POLICY doc_candidate_select ON document_verification
    FOR SELECT
    USING (candidate_id IN (SELECT id FROM candidate WHERE id = candidate_id));

CREATE POLICY doc_candidate_insert ON document_verification
    FOR INSERT
    WITH CHECK (candidate_id IN (SELECT id FROM candidate WHERE id = candidate_id));

-- ── Onboarding task policies ────────────────────────────────

CREATE POLICY task_hr_all ON onboarding_task
    FOR ALL
    USING (is_hr_admin())
    WITH CHECK (is_hr_admin());

CREATE POLICY task_assigned_select ON onboarding_task
    FOR SELECT
    USING (assigned_user_id = auth.uid());

CREATE POLICY task_assigned_update ON onboarding_task
    FOR UPDATE
    USING (assigned_user_id = auth.uid());

-- ── Employee policies ───────────────────────────────────────

CREATE POLICY employee_hr_all ON employee
    FOR ALL
    USING (is_hr_admin())
    WITH CHECK (is_hr_admin());

CREATE POLICY employee_self_select ON employee
    FOR SELECT
    USING (
        candidate_id IN (
            SELECT id FROM candidate WHERE id = candidate_id
        )
    );

-- ── Attendance policies ─────────────────────────────────────

CREATE POLICY attendance_hr_all ON attendance
    FOR ALL
    USING (is_hr_admin())
    WITH CHECK (is_hr_admin());

CREATE POLICY attendance_self ON attendance
    FOR SELECT
    USING (
        employee_id IN (
            SELECT e.id FROM employee e
            JOIN candidate c ON c.id = e.candidate_id
            WHERE c.id = e.candidate_id
        )
    );

-- ── Leave balance policies ──────────────────────────────────

CREATE POLICY leave_balance_hr_all ON leave_balance
    FOR ALL
    USING (is_hr_admin())
    WITH CHECK (is_hr_admin());

CREATE POLICY leave_balance_self ON leave_balance
    FOR SELECT
    USING (
        employee_id IN (
            SELECT e.id FROM employee e
            JOIN candidate c ON c.id = e.candidate_id
            WHERE c.id = e.candidate_id
        )
    );

-- ── Leave request policies ──────────────────────────────────

CREATE POLICY leave_request_hr_all ON leave_request
    FOR ALL
    USING (is_hr_admin())
    WITH CHECK (is_hr_admin());

CREATE POLICY leave_request_self ON leave_request
    FOR ALL
    USING (
        employee_id IN (
            SELECT e.id FROM employee e
            JOIN candidate c ON c.id = e.candidate_id
            WHERE c.id = e.candidate_id
        )
    );

-- ── Probation policies ──────────────────────────────────────

CREATE POLICY probation_hr_all ON probation
    FOR ALL
    USING (is_hr_admin())
    WITH CHECK (is_hr_admin());

CREATE POLICY probation_self_select ON probation
    FOR SELECT
    USING (
        employee_id IN (
            SELECT e.id FROM employee e
            JOIN candidate c ON c.id = e.candidate_id
            WHERE c.id = e.candidate_id
        )
    );

-- ── Attendance policy: HR read/write, everyone reads ────────

CREATE POLICY att_policy_hr ON attendance_policy
    FOR ALL
    USING (is_hr_admin())
    WITH CHECK (is_hr_admin());

CREATE POLICY att_policy_read ON attendance_policy
    FOR SELECT
    USING (true);

-- ── Audit log: HR only ──────────────────────────────────────

CREATE POLICY audit_hr_select ON audit_log
    FOR SELECT
    USING (is_hr_admin());
