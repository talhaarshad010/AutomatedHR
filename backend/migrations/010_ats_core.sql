-- ============================================================
-- Migration 010: ATS core — profiles, jobs, applications,
-- interview rounds, scoring settings, activity feed.
-- Links into the post-hiring module through `candidate`.
-- ============================================================

-- ── Role helpers ─────────────────────────────────────────────

CREATE OR REPLACE FUNCTION app_role()
RETURNS TEXT AS $$
    SELECT COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '');
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION is_staff()
RETURNS BOOLEAN AS $$
    SELECT app_role() IN ('hr_admin', 'hiring_manager', 'it_admin');
$$ LANGUAGE sql STABLE;

-- ── Candidate bridge: link to auth user ──────────────────────

ALTER TABLE candidate ADD COLUMN IF NOT EXISTS user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE candidate ADD COLUMN IF NOT EXISTS cnic VARCHAR(20);

-- ── Profile (one per auth user) ──────────────────────────────

CREATE TABLE IF NOT EXISTS profile (
    user_id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name        VARCHAR(200) NOT NULL,
    cnic             VARCHAR(20),
    phone            VARCHAR(30),
    headline         VARCHAR(200),
    location         VARCHAR(150),
    links            JSONB NOT NULL DEFAULT '{}',
    resume_path      TEXT,
    resume_filename  TEXT,
    resume_text      TEXT,
    parsed_profile   JSONB,
    skills           TEXT[] NOT NULL DEFAULT '{}',
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_profile_updated_at ON profile;
CREATE TRIGGER trg_profile_updated_at
    BEFORE UPDATE ON profile
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ── Job postings ─────────────────────────────────────────────

DO $$ BEGIN
    CREATE TYPE job_status AS ENUM ('Draft', 'Published', 'Closed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE SEQUENCE IF NOT EXISTS job_req_seq START WITH 1001;

CREATE TABLE IF NOT EXISTS job_posting (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    req_code         VARCHAR(20) NOT NULL UNIQUE DEFAULT ('REQ-' || nextval('job_req_seq')::TEXT),
    title            VARCHAR(200) NOT NULL,
    department       VARCHAR(100),
    location         VARCHAR(150),
    work_mode        VARCHAR(20) NOT NULL DEFAULT 'Onsite' CHECK (work_mode IN ('Onsite', 'Remote', 'Hybrid')),
    employment_type  VARCHAR(20) NOT NULL DEFAULT 'Full-Time',
    salary_min       NUMERIC(15, 2),
    salary_max       NUMERIC(15, 2),
    description      TEXT NOT NULL DEFAULT '',
    requirements     TEXT[] NOT NULL DEFAULT '{}',
    skills           TEXT[] NOT NULL DEFAULT '{}',
    min_years        INT NOT NULL DEFAULT 0 CHECK (min_years >= 0),
    degree           VARCHAR(50),
    custom_questions JSONB NOT NULL DEFAULT '[]',
    parsed_jd        JSONB,
    status           job_status NOT NULL DEFAULT 'Draft',
    created_by       UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    published_at     TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_job_posting_updated_at ON job_posting;
CREATE TRIGGER trg_job_posting_updated_at
    BEFORE UPDATE ON job_posting
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_job_posting_status ON job_posting(status);

-- ── Applications ─────────────────────────────────────────────

DO $$ BEGIN
    CREATE TYPE application_status AS ENUM (
        'Applied', 'Screening', 'HR_Round', 'Technical_Round', 'CEO_Round',
        'Finalist', 'Offered', 'Hired', 'Rejected', 'Withdrawn'
    );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE screening_status AS ENUM ('Pending', 'Processing', 'Completed', 'Failed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS application (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id      UUID NOT NULL REFERENCES candidate(id) ON DELETE CASCADE,
    job_id            UUID NOT NULL REFERENCES job_posting(id) ON DELETE CASCADE,
    status            application_status NOT NULL DEFAULT 'Applied',
    screening_status  screening_status NOT NULL DEFAULT 'Pending',
    screening_error   TEXT,
    answers           JSONB NOT NULL DEFAULT '{}',
    resume_path       TEXT,
    resume_filename   TEXT,
    resume_text       TEXT,
    match_score       NUMERIC(5, 2),
    score_breakdown   JSONB,
    explanation       TEXT,
    knockout_failed   BOOLEAN NOT NULL DEFAULT false,
    knockout_reason   TEXT,
    interview_score   NUMERIC(4, 2),   -- average of evaluated rounds, 0–10
    combined_score    NUMERIC(5, 2),   -- 0–100
    rejection_reason  TEXT,
    offer_id          UUID REFERENCES offer(id) ON DELETE SET NULL,
    applied_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_application_candidate_job UNIQUE (candidate_id, job_id)
);

DROP TRIGGER IF EXISTS trg_application_updated_at ON application;
CREATE TRIGGER trg_application_updated_at
    BEFORE UPDATE ON application
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_application_job ON application(job_id);
CREATE INDEX IF NOT EXISTS idx_application_candidate ON application(candidate_id);
CREATE INDEX IF NOT EXISTS idx_application_status ON application(status);
CREATE INDEX IF NOT EXISTS idx_application_score ON application(match_score DESC NULLS LAST);

-- ── Interview rounds ─────────────────────────────────────────

DO $$ BEGIN
    CREATE TYPE round_type AS ENUM ('HR', 'Technical', 'CEO');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE round_status AS ENUM ('Scheduled', 'Completed', 'Cancelled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS interview_round (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id    UUID NOT NULL REFERENCES application(id) ON DELETE CASCADE,
    round_type        round_type NOT NULL,
    scheduled_at      TIMESTAMPTZ NOT NULL,
    duration_minutes  INT NOT NULL DEFAULT 45 CHECK (duration_minutes > 0),
    interviewer_id    UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    interviewer_name  VARCHAR(150),
    meeting_link      TEXT,
    notes             TEXT,
    status            round_status NOT NULL DEFAULT 'Scheduled',
    transcript        TEXT,
    evaluation        JSONB,
    score             NUMERIC(4, 2) CHECK (score IS NULL OR (score >= 0 AND score <= 10)),
    passed            BOOLEAN,
    evaluated_at      TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_round_per_application UNIQUE (application_id, round_type)
);

DROP TRIGGER IF EXISTS trg_interview_round_updated_at ON interview_round;
CREATE TRIGGER trg_interview_round_updated_at
    BEFORE UPDATE ON interview_round
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE INDEX IF NOT EXISTS idx_round_scheduled ON interview_round(scheduled_at);

-- ── Human-in-the-loop score overrides (active learning) ──────

CREATE TABLE IF NOT EXISTS score_override (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id  UUID NOT NULL REFERENCES application(id) ON DELETE CASCADE,
    reviewer_id     UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    original_score  NUMERIC(5, 2) NOT NULL,
    override_score  NUMERIC(5, 2) NOT NULL CHECK (override_score >= 0 AND override_score <= 100),
    delta           NUMERIC(5, 2) NOT NULL,
    features        JSONB NOT NULL DEFAULT '{}',
    reason          TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── System settings (single row) ─────────────────────────────

CREATE TABLE IF NOT EXISTS system_settings (
    id                  SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    weights             JSONB NOT NULL DEFAULT
        '{"skills": 0.30, "experience_context": 0.50, "years": 0.10, "education": 0.10}',
    resume_weight       NUMERIC(3, 2) NOT NULL DEFAULT 0.40 CHECK (resume_weight >= 0 AND resume_weight <= 1),
    promotion_threshold INT NOT NULL DEFAULT 70 CHECK (promotion_threshold BETWEEN 0 AND 100),
    auto_email          BOOLEAN NOT NULL DEFAULT true,
    model_version       VARCHAR(20) NOT NULL DEFAULT 'v1.0',
    updated_by          UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO system_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ── Activity feed ────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS activity_log (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id  UUID REFERENCES application(id) ON DELETE CASCADE,
    actor_id        UUID,
    actor_name      VARCHAR(150),
    category        VARCHAR(30) NOT NULL DEFAULT 'pipeline',  -- pipeline | engine | email | settings
    event           VARCHAR(200) NOT NULL,
    details         JSONB NOT NULL DEFAULT '{}',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_activity_application ON activity_log(application_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_created ON activity_log(created_at DESC);

-- ── Storage buckets (private) ────────────────────────────────

INSERT INTO storage.buckets (id, name, public)
VALUES ('post_hiring_docs', 'post_hiring_docs', false),
       ('resumes', 'resumes', false)
ON CONFLICT (id) DO NOTHING;

-- ══════════════════════════════════════════════════════════════
-- Row-Level Security
-- The API uses the service-role key; these policies protect any
-- direct client access with a user's JWT.
-- ══════════════════════════════════════════════════════════════

ALTER TABLE candidate ENABLE ROW LEVEL SECURITY;
ALTER TABLE profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_posting ENABLE ROW LEVEL SECURITY;
ALTER TABLE application ENABLE ROW LEVEL SECURITY;
ALTER TABLE interview_round ENABLE ROW LEVEL SECURITY;
ALTER TABLE score_override ENABLE ROW LEVEL SECURITY;
ALTER TABLE system_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE performance_review ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification ENABLE ROW LEVEL SECURITY;

-- Own-candidate helper
CREATE OR REPLACE FUNCTION my_candidate_id()
RETURNS UUID AS $$
    SELECT id FROM candidate WHERE user_id = auth.uid();
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE POLICY candidate_staff_all ON candidate FOR ALL USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY candidate_self_select ON candidate FOR SELECT USING (user_id = auth.uid());

CREATE POLICY profile_staff_select ON profile FOR SELECT USING (is_staff());
CREATE POLICY profile_self_all ON profile FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY job_staff_all ON job_posting FOR ALL USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY job_public_select ON job_posting FOR SELECT USING (status = 'Published');

CREATE POLICY application_staff_all ON application FOR ALL USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY application_self_select ON application FOR SELECT USING (candidate_id = my_candidate_id());

CREATE POLICY round_staff_all ON interview_round FOR ALL USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY round_self_select ON interview_round FOR SELECT
    USING (application_id IN (SELECT id FROM application WHERE candidate_id = my_candidate_id()));

CREATE POLICY override_staff_all ON score_override FOR ALL USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY settings_staff_select ON system_settings FOR SELECT USING (is_staff());
CREATE POLICY settings_hr_update ON system_settings FOR UPDATE USING (is_hr_admin()) WITH CHECK (is_hr_admin());
CREATE POLICY activity_staff_select ON activity_log FOR SELECT USING (is_staff());

CREATE POLICY perf_staff_all ON performance_review FOR ALL USING (is_staff()) WITH CHECK (is_staff());
CREATE POLICY notification_self ON notification FOR ALL
    USING (recipient_user_id = auth.uid()) WITH CHECK (recipient_user_id = auth.uid());

-- ── Replace the always-true "self" policies from migration 008 ──

DROP POLICY IF EXISTS offer_candidate_select ON offer;
CREATE POLICY offer_candidate_select ON offer FOR SELECT USING (candidate_id = my_candidate_id());

DROP POLICY IF EXISTS doc_candidate_select ON document_verification;
DROP POLICY IF EXISTS doc_candidate_insert ON document_verification;
CREATE POLICY doc_candidate_select ON document_verification FOR SELECT USING (candidate_id = my_candidate_id());
CREATE POLICY doc_candidate_insert ON document_verification FOR INSERT WITH CHECK (candidate_id = my_candidate_id());

DROP POLICY IF EXISTS employee_self_select ON employee;
CREATE POLICY employee_self_select ON employee FOR SELECT USING (candidate_id = my_candidate_id());

DROP POLICY IF EXISTS attendance_self ON attendance;
CREATE POLICY attendance_self ON attendance FOR SELECT
    USING (employee_id IN (SELECT id FROM employee WHERE candidate_id = my_candidate_id()));

DROP POLICY IF EXISTS leave_balance_self ON leave_balance;
CREATE POLICY leave_balance_self ON leave_balance FOR SELECT
    USING (employee_id IN (SELECT id FROM employee WHERE candidate_id = my_candidate_id()));

DROP POLICY IF EXISTS leave_request_self ON leave_request;
CREATE POLICY leave_request_self ON leave_request FOR ALL
    USING (employee_id IN (SELECT id FROM employee WHERE candidate_id = my_candidate_id()))
    WITH CHECK (employee_id IN (SELECT id FROM employee WHERE candidate_id = my_candidate_id()));

DROP POLICY IF EXISTS probation_self_select ON probation;
CREATE POLICY probation_self_select ON probation FOR SELECT
    USING (employee_id IN (SELECT id FROM employee WHERE candidate_id = my_candidate_id()));
