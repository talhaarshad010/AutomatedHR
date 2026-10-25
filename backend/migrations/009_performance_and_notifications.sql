-- Migration for Prompts 45 and 47: Performance Management and Notifications

-- 1. Create performance_review table
CREATE TABLE IF NOT EXISTS public.performance_review (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id UUID NOT NULL REFERENCES public.employee(id) ON DELETE CASCADE,
    reviewer_id UUID NOT NULL, -- FK to auth.users in Supabase, but typically treated as UUID here
    review_period_start DATE NOT NULL,
    review_period_end DATE NOT NULL,
    review_type VARCHAR(50) NOT NULL CHECK (review_type IN ('Probation', 'Quarterly', 'Annual', 'Ad Hoc')),
    overall_rating INT CHECK (overall_rating >= 1 AND overall_rating <= 5),
    manager_feedback TEXT,
    employee_feedback TEXT,
    goals TEXT,
    achievements TEXT,
    areas_for_improvement TEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Pending', 'Submitted', 'Acknowledged')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_perf_review_employee ON public.performance_review(employee_id);

-- 2. Create notification table
CREATE TABLE IF NOT EXISTS public.notification (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_user_id UUID NOT NULL,
    notification_type VARCHAR(100) NOT NULL,
    title VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    related_entity_type VARCHAR(100),
    related_entity_id UUID,
    is_read BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    read_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_notif_recipient ON public.notification(recipient_user_id);
CREATE INDEX IF NOT EXISTS idx_notif_is_read ON public.notification(is_read);
CREATE INDEX IF NOT EXISTS idx_notif_created ON public.notification(created_at);

-- Row Level Security (RLS) policies (Optional, depending on your setup)
-- ALTER TABLE public.notification ENABLE ROW LEVEL SECURITY;
-- CREATE POLICY "Users can view their own notifications" ON public.notification FOR SELECT USING (auth.uid() = recipient_user_id);
