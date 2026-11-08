-- ============================================================
-- Migration 011: per-job scoring weights, plain numeric employee
-- IDs, detailed employee records, undo history, email templates
-- and outbox, payroll.
-- ============================================================

-- ── Per-job scoring weights ──────────────────────────────────
ALTER TABLE job_posting ADD COLUMN IF NOT EXISTS scoring_weights JSONB;

-- ── Plain numeric employee IDs (e.g. 2115) ───────────────────
CREATE SEQUENCE IF NOT EXISTS employee_number_seq START WITH 2101;
UPDATE employee SET employee_id = nextval('employee_number_seq')::TEXT WHERE employee_id !~ '^[0-9]+$';
ALTER TABLE employee ALTER COLUMN employee_id SET DEFAULT nextval('employee_number_seq')::TEXT;

-- ── Detailed employee record ──────────────────────────────────
-- Name, email, phone and CNIC stay on `candidate` (single source of truth).
ALTER TABLE employee
    ADD COLUMN IF NOT EXISTS date_of_birth            DATE,
    ADD COLUMN IF NOT EXISTS gender                   VARCHAR(20),
    ADD COLUMN IF NOT EXISTS marital_status           VARCHAR(20),
    ADD COLUMN IF NOT EXISTS nationality              VARCHAR(60),
    ADD COLUMN IF NOT EXISTS blood_group              VARCHAR(5),
    ADD COLUMN IF NOT EXISTS personal_email           VARCHAR(255),
    ADD COLUMN IF NOT EXISTS address                  TEXT,
    ADD COLUMN IF NOT EXISTS city                     VARCHAR(100),
    ADD COLUMN IF NOT EXISTS highest_qualification    VARCHAR(150),
    ADD COLUMN IF NOT EXISTS emergency_contact_name   VARCHAR(150),
    ADD COLUMN IF NOT EXISTS emergency_contact_relation VARCHAR(60),
    ADD COLUMN IF NOT EXISTS emergency_contact_phone  VARCHAR(30),
    ADD COLUMN IF NOT EXISTS manager_name             VARCHAR(150),
    ADD COLUMN IF NOT EXISTS work_location            VARCHAR(150),
    ADD COLUMN IF NOT EXISTS confirmation_date        DATE,
    ADD COLUMN IF NOT EXISTS basic_salary             NUMERIC(15, 2),
    ADD COLUMN IF NOT EXISTS allowances               NUMERIC(15, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS bank_name                VARCHAR(100),
    ADD COLUMN IF NOT EXISTS bank_account_title       VARCHAR(150),
    ADD COLUMN IF NOT EXISTS bank_account_number      VARCHAR(40),
    ADD COLUMN IF NOT EXISTS tax_number               VARCHAR(40),
    ADD COLUMN IF NOT EXISTS notes                    TEXT;

-- Salary defaults to the accepted offer
UPDATE employee e SET basic_salary = o.salary
FROM offer o
WHERE o.candidate_id = e.candidate_id AND o.status = 'Accepted' AND e.basic_salary IS NULL;

ALTER TABLE attendance ADD COLUMN IF NOT EXISTS notes TEXT;

-- ── Undo history ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS change_log (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    label       VARCHAR(255) NOT NULL,
    actor_id    UUID,
    actor_name  VARCHAR(150),
    entries     JSONB NOT NULL DEFAULT '[]',
    undone_at   TIMESTAMPTZ,
    undone_by   VARCHAR(150),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_change_log_created ON change_log(created_at DESC);

-- ── Email templates ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS email_template (
    key            VARCHAR(50) PRIMARY KEY,
    name           VARCHAR(120) NOT NULL,
    description    TEXT NOT NULL DEFAULT '',
    subject        VARCHAR(255) NOT NULL,
    body           TEXT NOT NULL,
    delivery_mode  VARCHAR(10) NOT NULL DEFAULT 'draft' CHECK (delivery_mode IN ('auto', 'draft', 'off')),
    use_ai         BOOLEAN NOT NULL DEFAULT false,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_email_template_updated_at ON email_template;
CREATE TRIGGER trg_email_template_updated_at BEFORE UPDATE ON email_template
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

INSERT INTO email_template (key, name, description, subject, body, delivery_mode, use_ai) VALUES
('application_received', 'Application received', 'When a candidate applies for a job.', 'Application received: {{job_title}}',
 E'Dear {{name}},\n\nThank you for applying for the {{job_title}} role. We have received your application and our team will review it shortly.\n\nRegards,\nHR Team', 'auto', false),
('interview_scheduled', 'Interview scheduled', 'When an interview round is booked.', 'Interview scheduled: {{job_title}}',
 E'Dear {{name}},\n\nYour {{round}} for the {{job_title}} role is scheduled for {{when}} ({{duration}} minutes) with {{interviewer}}.\n{{meeting_link}}\n\nRegards,\nHR Team', 'auto', false),
('interview_rescheduled', 'Interview rescheduled', 'When an interview time changes.', 'Interview rescheduled: {{job_title}}',
 E'Dear {{name}},\n\nYour {{round}} for the {{job_title}} role has moved to {{when}}.\n\nRegards,\nHR Team', 'auto', false),
('interview_cancelled', 'Interview cancelled', 'When an interview is cancelled.', 'Interview cancelled: {{job_title}}',
 E'Dear {{name}},\n\nYour {{round}} for the {{job_title}} role has been cancelled. Our team will contact you with next steps.\n\nRegards,\nHR Team', 'auto', false),
('round_passed', 'Interview round passed', 'When a candidate passes an interview round.', 'You have advanced: {{job_title}}',
 E'Dear {{name}},\n\nCongratulations, you passed the {{round}} for the {{job_title}} role. We will schedule your next round soon.\n\nRegards,\nHR Team', 'auto', false),
('finalist', 'Candidate is a finalist', 'When a candidate passes the final round.', 'Great news on your application: {{job_title}}',
 E'Dear {{name}},\n\nYou have successfully completed all interview rounds for the {{job_title}} role. Our team will be in touch shortly about next steps.\n\nRegards,\nHR Team', 'auto', false),
('application_rejected', 'Application unsuccessful', 'When a candidate is rejected.', 'Update on your application: {{job_title}}',
 E'Dear {{name}},\n\nThank you for your interest in the {{job_title}} role. After careful review we have decided not to move forward at this time. We encourage you to apply for future openings.\n\nRegards,\nHR Team', 'draft', false),
('onboarding_welcome', 'Onboarding welcome', 'When onboarding completes and the employee record is created.', 'Welcome to the team, {{name}}',
 E'Dear {{name}},\n\nWelcome to the team as {{designation}} in {{department}}. Your employee ID is {{employee_code}}.\n\nRegards,\nHR Team', 'draft', true),
('probation_confirmed', 'Probation completion letter', 'When probation is marked Confirmed.', 'Confirmation of employment',
 E'Dear {{name}},\n\nWe are pleased to confirm that you have successfully completed your probation as {{designation}}.\n\nRegards,\nHR Team', 'draft', true),
('probation_extended', 'Probation extension letter', 'When probation is marked Extended.', 'Extension of probation period',
 E'Dear {{name}},\n\nYour probation as {{designation}} has been extended. Your manager will discuss the next steps with you.\n\nRegards,\nHR Team', 'draft', true),
('probation_terminated', 'Probation termination letter', 'When probation is marked Terminated.', 'Outcome of your probation',
 E'Dear {{name}},\n\nFollowing the review of your probation as {{designation}}, we regret to inform you that your employment will not be confirmed.\n\nRegards,\nHR Team', 'draft', true),
('attendance_warning', 'Attendance warning', 'When an employee reaches 3 late marks or 3 absences in a month.', 'Attendance notice for {{month}}',
 E'Dear {{name}},\n\nOur records show {{count}} {{issue}} days in {{month}}. Please speak to your manager if there is anything we should know.\n\nRegards,\nHR Team', 'draft', true)
ON CONFLICT (key) DO NOTHING;

-- ── Email drafts and sent mail ───────────────────────────────
CREATE TABLE IF NOT EXISTS email_outbox (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    template_key    VARCHAR(50),
    recipient_email VARCHAR(255) NOT NULL,
    recipient_name  VARCHAR(200),
    subject         VARCHAR(255) NOT NULL,
    body            TEXT NOT NULL,
    status          VARCHAR(15) NOT NULL DEFAULT 'Draft'
                    CHECK (status IN ('Draft', 'Sent', 'Undelivered', 'Failed', 'Discarded')),
    ai_generated    BOOLEAN NOT NULL DEFAULT false,
    related_type    VARCHAR(30),
    related_id      UUID,
    dedupe_key      VARCHAR(120) UNIQUE,
    error           TEXT,
    sent_at         TIMESTAMPTZ,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_outbox_status ON email_outbox(status, created_at DESC);

DROP TRIGGER IF EXISTS trg_email_outbox_updated_at ON email_outbox;
CREATE TRIGGER trg_email_outbox_updated_at BEFORE UPDATE ON email_outbox
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ── Payroll ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS payroll_run (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    period        DATE NOT NULL UNIQUE,  -- first day of the month
    status        VARCHAR(15) NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Submitted', 'Approved')),
    working_days  INT NOT NULL,
    ai_summary    TEXT,
    prepared_by   VARCHAR(150),
    approved_by   VARCHAR(150),
    approved_at   TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_payroll_run_updated_at ON payroll_run;
CREATE TRIGGER trg_payroll_run_updated_at BEFORE UPDATE ON payroll_run
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TABLE IF NOT EXISTS payroll_item (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_id         UUID NOT NULL REFERENCES payroll_run(id) ON DELETE CASCADE,
    employee_id    UUID NOT NULL REFERENCES employee(id) ON DELETE CASCADE,
    employee_code  VARCHAR(20) NOT NULL,
    employee_name  VARCHAR(200) NOT NULL,
    department     VARCHAR(100),
    designation    VARCHAR(100),
    bank_account   VARCHAR(40),
    basic_salary   NUMERIC(15, 2) NOT NULL DEFAULT 0,
    allowances     NUMERIC(15, 2) NOT NULL DEFAULT 0,
    payable_days   INT NOT NULL DEFAULT 0,
    present_days   INT NOT NULL DEFAULT 0,
    late_days      INT NOT NULL DEFAULT 0,
    leave_days     INT NOT NULL DEFAULT 0,
    absent_days    INT NOT NULL DEFAULT 0,
    unmarked_days  INT NOT NULL DEFAULT 0,
    deductions     NUMERIC(15, 2) NOT NULL DEFAULT 0,
    adjustment     NUMERIC(15, 2) NOT NULL DEFAULT 0,
    net_pay        NUMERIC(15, 2) NOT NULL DEFAULT 0,
    notes          TEXT,
    flags          JSONB NOT NULL DEFAULT '[]',
    CONSTRAINT uq_payroll_item UNIQUE (run_id, employee_id)
);

-- ── RLS: the API uses the service role; block direct client access ──
ALTER TABLE change_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_template ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_run ENABLE ROW LEVEL SECURITY;
ALTER TABLE payroll_item ENABLE ROW LEVEL SECURITY;

CREATE POLICY change_log_staff_select ON change_log FOR SELECT USING (is_staff());
CREATE POLICY email_template_staff_select ON email_template FOR SELECT USING (is_staff());
CREATE POLICY email_outbox_staff_select ON email_outbox FOR SELECT USING (is_staff());
CREATE POLICY payroll_run_hr_select ON payroll_run FOR SELECT USING (is_hr_admin());
CREATE POLICY payroll_item_hr_select ON payroll_item FOR SELECT USING (is_hr_admin());
