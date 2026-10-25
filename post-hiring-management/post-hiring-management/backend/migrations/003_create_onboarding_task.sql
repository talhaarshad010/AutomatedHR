-- ============================================================
-- Migration 003: Create the `onboarding_task` table
-- ============================================================

DO $$ BEGIN
    CREATE TYPE task_category AS ENUM ('HR', 'IT', 'Manager', 'Employee');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE task_status AS ENUM ('Pending', 'In Progress', 'Completed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS onboarding_task (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    candidate_id     UUID NOT NULL REFERENCES candidate(id) ON DELETE CASCADE,
    assigned_user_id UUID NOT NULL,                      -- FK to auth.users
    task_name        VARCHAR(200) NOT NULL,
    category         task_category NOT NULL,
    due_date         DATE NOT NULL,
    status           task_status NOT NULL DEFAULT 'Pending',
    completion_date  DATE,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_onboarding_task_updated_at ON onboarding_task;
CREATE TRIGGER trg_onboarding_task_updated_at
    BEFORE UPDATE ON onboarding_task
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Heavy indexing for Kanban board queries
CREATE INDEX IF NOT EXISTS idx_onboarding_candidate ON onboarding_task(candidate_id);
CREATE INDEX IF NOT EXISTS idx_onboarding_assigned ON onboarding_task(assigned_user_id);
CREATE INDEX IF NOT EXISTS idx_onboarding_status ON onboarding_task(status);
