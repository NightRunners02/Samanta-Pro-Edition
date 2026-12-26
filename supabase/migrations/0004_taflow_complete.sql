-- ============================================================================
-- TAFlow — 0004_taflow_complete.sql
-- Consolidated, Idempotent Supabase Migration (Schema, RLS, RPC, Triggers, Storage, Realtime & Seed)
-- ============================================================================

-- ============================================================================
-- SECTION 1: EXTENSIONS & CORE UTILITY FUNCTIONS
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- SECTION 2: COMPLETE POSTGRESQL SCHEMA (22 TABLES)
-- ============================================================================

-- 1. roles
CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE CHECK (code IN ('super_admin', 'program_admin', 'supervisor', 'examiner', 'student')),
  name TEXT NOT NULL,
  description TEXT,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. departments (Faculties)
CREATE TABLE IF NOT EXISTS public.departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  dean_name TEXT,
  dean_nip TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.departments
  ADD COLUMN IF NOT EXISTS dean_nip TEXT;

-- 3. programs (Study Programs / Prodi)
CREATE TABLE IF NOT EXISTS public.programs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id UUID NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  degree_level TEXT NOT NULL DEFAULT 'S1' CHECK (degree_level IN ('D3', 'D4', 'S1', 'S2', 'S3')),
  min_sks INTEGER NOT NULL DEFAULT 110 CHECK (min_sks >= 0),
  min_gpa NUMERIC(3,2) NOT NULL DEFAULT 2.75 CHECK (min_gpa >= 0 AND min_gpa <= 4.00),
  max_plagiarism_pct NUMERIC(5,2) NOT NULL DEFAULT 25.00 CHECK (max_plagiarism_pct >= 0 AND max_plagiarism_pct <= 100),
  max_supervisors INTEGER NOT NULL DEFAULT 2 CHECK (max_supervisors BETWEEN 1 AND 3),
  min_guidance_sessions INTEGER NOT NULL DEFAULT 8 CHECK (min_guidance_sessions >= 1),
  allow_proposed_supervisor BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_programs_department ON public.programs(department_id);

-- 4. academic_periods
CREATE TABLE IF NOT EXISTS public.academic_periods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  semester TEXT NOT NULL CHECK (semester IN ('Ganjil', 'Genap', 'Pendek')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  submission_open DATE,
  submission_close DATE,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_period_dates CHECK (end_date >= start_date)
);

-- 5. profiles (Linked 1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role_id UUID REFERENCES public.roles(id) ON DELETE SET NULL,
  role_code TEXT NOT NULL DEFAULT 'student' CHECK (role_code IN ('super_admin', 'program_admin', 'supervisor', 'examiner', 'student')),
  full_name TEXT NOT NULL,
  nim_nip TEXT UNIQUE,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  department_id UUID REFERENCES public.departments(id) ON DELETE SET NULL,
  program_id UUID REFERENCES public.programs(id) ON DELETE SET NULL,
  entry_year INTEGER,
  semester INTEGER DEFAULT 7,
  gpa NUMERIC(3,2) DEFAULT 0.00 CHECK (gpa >= 0 AND gpa <= 4.00),
  completed_sks INTEGER DEFAULT 0 CHECK (completed_sks >= 0),
  academic_status TEXT NOT NULL DEFAULT 'active' CHECK (academic_status IN ('active', 'leave', 'graduated', 'inactive')),
  title_prefix TEXT,
  title_suffix TEXT,
  position TEXT,
  research_field TEXT,
  consultation_schedule TEXT,
  max_supervisee_quota INTEGER NOT NULL DEFAULT 10 CHECK (max_supervisee_quota >= 0),
  max_examiner_quota INTEGER NOT NULL DEFAULT 10 CHECK (max_examiner_quota >= 0),
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  notification_prefs JSONB NOT NULL DEFAULT '{"email": true, "realtime": true, "schedule_alerts": true, "review_alerts": true}'::jsonb,
  privacy_prefs JSONB NOT NULL DEFAULT '{"show_email": true, "show_phone": false}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role_code);
CREATE INDEX IF NOT EXISTS idx_profiles_program ON public.profiles(program_id);

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS max_examiner_quota INTEGER NOT NULL DEFAULT 10 CHECK (max_examiner_quota >= 0);
CREATE INDEX IF NOT EXISTS idx_profiles_nim_nip ON public.profiles(nim_nip);

-- 6. submission_requirements (Configurable by Admin per program & stage)
CREATE TABLE IF NOT EXISTS public.submission_requirements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID REFERENCES public.programs(id) ON DELETE CASCADE,
  stage TEXT NOT NULL CHECK (stage IN ('title_submission', 'seminar_proposal', 'defense_registration', 'yudisium')),
  title TEXT NOT NULL,
  description TEXT,
  requirement_type TEXT NOT NULL DEFAULT 'academic' CHECK (requirement_type IN ('academic', 'administrative', 'document', 'guidance')),
  rule_key TEXT,
  rule_value TEXT,
  is_required BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_requirements_stage ON public.submission_requirements(stage, program_id);

-- 7. thesis_submissions
CREATE TABLE IF NOT EXISTS public.thesis_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  program_id UUID REFERENCES public.programs(id) ON DELETE SET NULL,
  period_id UUID REFERENCES public.academic_periods(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  abstract TEXT,
  background TEXT NOT NULL,
  problem_statement TEXT NOT NULL,
  research_objectives TEXT NOT NULL,
  research_methodology TEXT NOT NULL,
  research_field TEXT NOT NULL,
  proposed_supervisor_1 UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  proposed_supervisor_2 UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  proposal_document_id UUID,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'under_review', 'approved', 'rejected', 'revision_required')),
  current_stage TEXT NOT NULL DEFAULT 'title_submission' CHECK (
    current_stage IN (
      'title_submission',
      'supervisor_assignment',
      'consultation',
      'proposal_seminar',
      'defense_registration',
      'final_defense',
      'final_assessment',
      'plagiarism_verification',
      'yudisium',
      'completed'
    )
  ),
  reviewer_notes TEXT,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_thesis_student ON public.thesis_submissions(student_id);
CREATE INDEX IF NOT EXISTS idx_thesis_program ON public.thesis_submissions(program_id);
CREATE INDEX IF NOT EXISTS idx_thesis_status ON public.thesis_submissions(status);

-- 8. thesis_supervisors
CREATE TABLE IF NOT EXISTS public.thesis_supervisors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lecturer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  supervisor_role TEXT NOT NULL CHECK (supervisor_role IN ('primary', 'secondary')),
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'replaced', 'completed')),
  notes TEXT,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (thesis_id, supervisor_role),
  UNIQUE (thesis_id, lecturer_id)
);

CREATE INDEX IF NOT EXISTS idx_supervisors_lecturer ON public.thesis_supervisors(lecturer_id);
CREATE INDEX IF NOT EXISTS idx_supervisors_student ON public.thesis_supervisors(student_id);

-- 9. thesis_documents (Document Center + Version History)
CREATE TABLE IF NOT EXISTS public.thesis_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thesis_id UUID REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (
    category IN (
      'proposal',
      'chapter_1',
      'chapter_2',
      'chapter_3',
      'chapter_4',
      'chapter_5',
      'full_thesis',
      'research_letter',
      'payment_receipt',
      'seminar_document',
      'defense_document',
      'thesis_revision',
      'plagiarism_report',
      'graduation_document',
      'supporting_document'
    )
  ),
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  bucket_name TEXT NOT NULL,
  mime_type TEXT,
  file_size BIGINT NOT NULL DEFAULT 0,
  version_number INTEGER NOT NULL DEFAULT 1,
  parent_document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL,
  is_latest BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'under_review', 'approved', 'rejected', 'revision_required')),
  revision_notes TEXT,
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
DECLARE
  v_conname TEXT;
BEGIN
  FOR v_conname IN
    SELECT c.conname FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public' AND t.relname = 'thesis_documents' AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%category%'
  LOOP
    EXECUTE format('ALTER TABLE public.thesis_documents DROP CONSTRAINT IF EXISTS %I;', v_conname);
  END LOOP;
  ALTER TABLE public.thesis_documents ADD CONSTRAINT thesis_documents_category_check CHECK (
    category IN (
      'proposal', 'chapter_1', 'chapter_2', 'chapter_3', 'chapter_4', 'chapter_5',
      'full_thesis', 'research_letter', 'payment_receipt', 'seminar_document',
      'defense_document', 'thesis_revision', 'plagiarism_report', 'graduation_document',
      'supporting_document'
    )
  );
END $$;

CREATE INDEX IF NOT EXISTS idx_documents_student ON public.thesis_documents(student_id);
CREATE INDEX IF NOT EXISTS idx_documents_thesis ON public.thesis_documents(thesis_id);
CREATE INDEX IF NOT EXISTS idx_documents_category ON public.thesis_documents(category);

-- 10. document_reviews
CREATE TABLE IF NOT EXISTS public.document_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES public.thesis_documents(id) ON DELETE CASCADE,
  reviewer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  decision TEXT NOT NULL CHECK (
    decision IN (
      'waiting_review', 'waiting_confirmation', 'confirmed',
      'approved', 'rejected', 'revision_required', 'comment'
    )
  ),
  comments TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
DECLARE
  v_conname TEXT;
BEGIN
  FOR v_conname IN
    SELECT c.conname FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public' AND t.relname = 'document_reviews' AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%decision%'
  LOOP
    EXECUTE format('ALTER TABLE public.document_reviews DROP CONSTRAINT IF EXISTS %I;', v_conname);
  END LOOP;
  ALTER TABLE public.document_reviews ADD CONSTRAINT document_reviews_decision_check CHECK (
    decision IN (
      'waiting_review', 'waiting_confirmation', 'confirmed',
      'approved', 'rejected', 'revision_required', 'comment'
    )
  );
END $$;

CREATE INDEX IF NOT EXISTS idx_doc_reviews_doc ON public.document_reviews(document_id);

-- 11. thesis_progress (Sequential Chapters 1 to 5)
CREATE TABLE IF NOT EXISTS public.thesis_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  chapter_number INTEGER NOT NULL CHECK (chapter_number BETWEEN 1 AND 5),
  chapter_title TEXT NOT NULL,
  progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  status TEXT NOT NULL DEFAULT 'locked' CHECK (
    status IN (
      'locked', 'active', 'waiting_review', 'needs_revision', 'waiting_confirmation', 'confirmed',
      'not_started', 'in_progress', 'submitted', 'approved'
    )
  ),
  latest_document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL,
  reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  submitted_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  revision_count INTEGER NOT NULL DEFAULT 0,
  feedback TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (thesis_id, chapter_number)
);

ALTER TABLE public.thesis_progress
  ADD COLUMN IF NOT EXISTS reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

DO $$
DECLARE
  v_conname TEXT;
BEGIN
  FOR v_conname IN
    SELECT c.conname FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public' AND t.relname = 'thesis_progress' AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.thesis_progress DROP CONSTRAINT IF EXISTS %I;', v_conname);
  END LOOP;
  ALTER TABLE public.thesis_progress ADD CONSTRAINT thesis_progress_status_check CHECK (
    status IN (
      'locked', 'active', 'waiting_review', 'needs_revision', 'waiting_confirmation', 'confirmed',
      'not_started', 'in_progress', 'submitted', 'approved'
    )
  );
  -- Idempotently normalize legacy not_started / in_progress statuses with explicit WHERE clauses
  UPDATE public.thesis_progress
  SET status = 'active', progress_percent = 0
  WHERE chapter_number = 1 AND status IN ('not_started', 'in_progress');

  UPDATE public.thesis_progress tp
  SET status = 'locked', progress_percent = 0
  WHERE tp.chapter_number > 1
    AND tp.status IN ('not_started', 'in_progress')
    AND NOT EXISTS (
      SELECT 1 FROM public.thesis_progress prev
      WHERE prev.thesis_id = tp.thesis_id
        AND prev.chapter_number = tp.chapter_number - 1
        AND prev.status IN ('confirmed', 'approved')
    );

  UPDATE public.thesis_progress tp
  SET status = 'active', progress_percent = 0
  WHERE tp.chapter_number > 1
    AND tp.status IN ('not_started', 'in_progress', 'locked')
    AND EXISTS (
      SELECT 1 FROM public.thesis_progress prev
      WHERE prev.thesis_id = tp.thesis_id
        AND prev.chapter_number = tp.chapter_number - 1
        AND prev.status IN ('confirmed', 'approved')
    );
END $$;

CREATE INDEX IF NOT EXISTS idx_progress_student ON public.thesis_progress(student_id);

-- 12. supervision_sessions (Thesis Guidance)
CREATE TABLE IF NOT EXISTS public.supervision_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lecturer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  chapter_number INTEGER CHECK (chapter_number BETWEEN 1 AND 5),
  topic TEXT NOT NULL,
  scheduled_date DATE NOT NULL,
  scheduled_time TIME NOT NULL,
  alternative_date DATE,
  alternative_time TIME,
  student_notes TEXT,
  lecturer_notes TEXT,
  attachment_document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'scheduled', 'completed', 'rejected', 'rescheduled')),
  revision_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_guidance_student ON public.supervision_sessions(student_id);
CREATE INDEX IF NOT EXISTS idx_guidance_lecturer ON public.supervision_sessions(lecturer_id);

-- 13. seminar_registrations
CREATE TABLE IF NOT EXISTS public.seminar_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_id UUID REFERENCES public.academic_periods(id) ON DELETE SET NULL,
  proposal_document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL,
  supporting_document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL,
  requirements_checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
  supervisor_approved BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'verification', 'approved', 'scheduled', 'completed', 'rejected', 'revision_required')),
  admin_notes TEXT,
  verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_seminar_student ON public.seminar_registrations(student_id);
CREATE INDEX IF NOT EXISTS idx_seminar_thesis ON public.seminar_registrations(thesis_id);

ALTER TABLE public.seminar_registrations
  ADD COLUMN IF NOT EXISTS proposal_document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS supporting_document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL;

-- 14. defense_registrations
CREATE TABLE IF NOT EXISTS public.defense_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_id UUID REFERENCES public.academic_periods(id) ON DELETE SET NULL,
  full_thesis_document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL,
  supporting_document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL,
  requirements_checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
  supervisor_1_approved BOOLEAN NOT NULL DEFAULT FALSE,
  supervisor_2_approved BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'verification', 'approved', 'scheduled', 'completed', 'rejected', 'revision_required')),
  admin_notes TEXT,
  verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_defense_student ON public.defense_registrations(student_id);
CREATE INDEX IF NOT EXISTS idx_defense_thesis ON public.defense_registrations(thesis_id);

ALTER TABLE public.defense_registrations
  ADD COLUMN IF NOT EXISTS full_thesis_document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS supporting_document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL;

-- 15. exam_schedules
CREATE TABLE IF NOT EXISTS public.exam_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  exam_type TEXT NOT NULL CHECK (exam_type IN ('seminar', 'defense')),
  seminar_registration_id UUID REFERENCES public.seminar_registrations(id) ON DELETE SET NULL,
  defense_registration_id UUID REFERENCES public.defense_registrations(id) ON DELETE SET NULL,
  exam_date DATE NOT NULL,
  start_time TIME NOT NULL,
  end_time TIME NOT NULL,
  room_name TEXT NOT NULL,
  meeting_link TEXT,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'ongoing', 'completed', 'cancelled', 'rescheduled')),
  notes TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_exam_time CHECK (end_time > start_time)
);

CREATE INDEX IF NOT EXISTS idx_schedules_date ON public.exam_schedules(exam_date, room_name);
CREATE INDEX IF NOT EXISTS idx_schedules_student ON public.exam_schedules(student_id);

-- 16. examiner_assignments
CREATE TABLE IF NOT EXISTS public.examiner_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES public.exam_schedules(id) ON DELETE CASCADE,
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  lecturer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  examiner_role TEXT NOT NULL CHECK (examiner_role IN ('chair', 'examiner_1', 'examiner_2', 'supervisor_1', 'supervisor_2')),
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'revision_required')),
  revision_notes TEXT,
  assigned_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (schedule_id, lecturer_id)
);

CREATE INDEX IF NOT EXISTS idx_examiners_lecturer ON public.examiner_assignments(lecturer_id);

-- 17. exam_scores
CREATE TABLE IF NOT EXISTS public.exam_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES public.exam_schedules(id) ON DELETE CASCADE,
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  examiner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  presentation_score NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (presentation_score BETWEEN 0 AND 100),
  substance_score NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (substance_score BETWEEN 0 AND 100),
  methodology_score NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (methodology_score BETWEEN 0 AND 100),
  results_score NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (results_score BETWEEN 0 AND 100),
  mastery_score NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (mastery_score BETWEEN 0 AND 100),
  revision_score NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (revision_score BETWEEN 0 AND 100),
  weighted_total NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (weighted_total BETWEEN 0 AND 100),
  evaluation_notes TEXT,
  revision_notes TEXT,
  is_finalized BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (schedule_id, examiner_id)
);

CREATE INDEX IF NOT EXISTS idx_scores_thesis ON public.exam_scores(thesis_id);

-- 18. plagiarism_checks
CREATE TABLE IF NOT EXISTS public.plagiarism_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL,
  supporting_document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL,
  similarity_percent NUMERIC(5,2) CHECK (similarity_percent BETWEEN 0 AND 100),
  max_allowed_percent NUMERIC(5,2) NOT NULL DEFAULT 25.00,
  tool_used TEXT DEFAULT 'Manual Verification (Document Upload)',
  status TEXT NOT NULL DEFAULT 'not_submitted' CHECK (status IN ('not_submitted', 'pending_verification', 'approved', 'rejected', 'revision_required')),
  reviewer_notes TEXT,
  verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_plagiarism_student ON public.plagiarism_checks(student_id);
CREATE INDEX IF NOT EXISTS idx_plagiarism_thesis ON public.plagiarism_checks(thesis_id);

ALTER TABLE public.plagiarism_checks
  ADD COLUMN IF NOT EXISTS document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS supporting_document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS submission_mode TEXT NOT NULL DEFAULT 'url',
  ADD COLUMN IF NOT EXISTS has_submitted_url BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS url_received_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS url_version INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS checked_by_name TEXT,
  ADD COLUMN IF NOT EXISTS recommendation TEXT,
  ADD COLUMN IF NOT EXISTS is_result_published BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS published_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

DO $$
DECLARE
  v_conname TEXT;
BEGIN
  FOR v_conname IN
    SELECT c.conname FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public' AND t.relname = 'plagiarism_checks' AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.plagiarism_checks DROP CONSTRAINT IF EXISTS %I;', v_conname);
  END LOOP;
  ALTER TABLE public.plagiarism_checks ADD CONSTRAINT plagiarism_checks_status_check
    CHECK (status IN ('not_submitted', 'pending_verification', 'under_verification', 'approved', 'rejected', 'revision_required'));
END $$;

-- 18b. plagiarism_submission_urls (STRICT ADMIN-ONLY; NEVER EXPOSED TO STUDENTS OR REALTIME)
CREATE TABLE IF NOT EXISTS public.plagiarism_submission_urls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plagiarism_check_id UUID NOT NULL REFERENCES public.plagiarism_checks(id) ON DELETE CASCADE,
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  document_url TEXT NOT NULL CHECK (document_url ~* '^https?://[^\s]+$'),
  version_number INTEGER NOT NULL DEFAULT 1,
  is_latest BOOLEAN NOT NULL DEFAULT TRUE,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_plag_urls_check ON public.plagiarism_submission_urls(plagiarism_check_id, version_number DESC);
CREATE INDEX IF NOT EXISTS idx_plag_urls_thesis ON public.plagiarism_submission_urls(thesis_id);

-- 18c. plagiarism_internal_reviews (STRICT ADMIN-ONLY DRAFT REVIEW BEFORE PUBLISH; NEVER IN REALTIME)
CREATE TABLE IF NOT EXISTS public.plagiarism_internal_reviews (
  plagiarism_check_id UUID PRIMARY KEY REFERENCES public.plagiarism_checks(id) ON DELETE CASCADE,
  draft_similarity_percent NUMERIC(5,2) CHECK (draft_similarity_percent BETWEEN 0 AND 100),
  draft_reviewer_notes TEXT,
  draft_recommendation TEXT,
  checked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  checked_by_name TEXT,
  checked_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 18d. plagiarism_status_logs (Audit history; students only read public entries without raw URLs)
CREATE TABLE IF NOT EXISTS public.plagiarism_status_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plagiarism_check_id UUID NOT NULL REFERENCES public.plagiarism_checks(id) ON DELETE CASCADE,
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT,
  actor_role TEXT,
  notes TEXT,
  is_public BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_plag_logs_check ON public.plagiarism_status_logs(plagiarism_check_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_plag_logs_student ON public.plagiarism_status_logs(student_id, created_at DESC);

-- 19. graduation_records (Yudisium)
CREATE TABLE IF NOT EXISTS public.graduation_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_id UUID REFERENCES public.academic_periods(id) ON DELETE SET NULL,
  yudisium_period TEXT,
  checklist JSONB NOT NULL DEFAULT '{}'::jsonb,
  final_score NUMERIC(5,2),
  final_grade TEXT,
  status TEXT NOT NULL DEFAULT 'incomplete' CHECK (status IN ('incomplete', 'submitted', 'under_verification', 'revision_required', 'approved', 'graduated')),
  graduation_date DATE,
  certificate_number TEXT,
  admin_notes TEXT,
  validated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  validated_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_graduation_student ON public.graduation_records(student_id);

-- 20. notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'general',
  entity_type TEXT,
  entity_id UUID,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT,
  actor_role TEXT,
  source_category TEXT NOT NULL DEFAULT 'sistem' CHECK (source_category IN ('mahasiswa', 'dosen_pembimbing', 'dosen_penguji', 'sistem')),
  target_page TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS actor_name TEXT,
  ADD COLUMN IF NOT EXISTS actor_role TEXT,
  ADD COLUMN IF NOT EXISTS source_category TEXT NOT NULL DEFAULT 'sistem',
  ADD COLUMN IF NOT EXISTS target_page TEXT;

DO $$
DECLARE
  v_conname TEXT;
BEGIN
  FOR v_conname IN
    SELECT c.conname FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public' AND t.relname = 'notifications' AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%source_category%'
  LOOP
    EXECUTE format('ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS %I;', v_conname);
  END LOOP;
  ALTER TABLE public.notifications ADD CONSTRAINT notifications_source_category_check
    CHECK (source_category IN ('mahasiswa', 'dosen_pembimbing', 'dosen_penguji', 'sistem'));
END $$;

CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_source_cat ON public.notifications(user_id, source_category, is_read, created_at DESC);

-- 21. activity_logs (Immutable audit log)
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_created ON public.activity_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_user ON public.activity_logs(user_id);

-- 22. system_settings (Singleton configuration table)
CREATE TABLE IF NOT EXISTS public.system_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_name TEXT NOT NULL DEFAULT 'TAFlow',
  logo_url TEXT,
  favicon_url TEXT,
  active_period_id UUID REFERENCES public.academic_periods(id) ON DELETE SET NULL,
  max_supervisors INTEGER NOT NULL DEFAULT 2,
  max_examiners INTEGER NOT NULL DEFAULT 3,
  default_min_sks INTEGER NOT NULL DEFAULT 110,
  default_min_gpa NUMERIC(3,2) NOT NULL DEFAULT 2.75,
  default_max_plagiarism_pct NUMERIC(5,2) NOT NULL DEFAULT 25.00,
  max_upload_mb INTEGER NOT NULL DEFAULT 25,
  allowed_file_formats TEXT[] NOT NULL DEFAULT ARRAY['pdf', 'docx', 'png', 'jpg'],
  scoring_weights JSONB NOT NULL DEFAULT '{"presentation": 15, "substance": 25, "methodology": 20, "results": 20, "mastery": 15, "revision": 5}'::jsonb,
  email_config JSONB NOT NULL DEFAULT '{"sender_name": "TAFlow Academic", "sender_email": "noreply@taflow.ac.id", "smtp_enabled": false}'::jsonb,
  notification_settings JSONB NOT NULL DEFAULT '{"notify_on_submission": true, "notify_on_schedule": true, "notify_on_grade": true}'::jsonb,
  certificate_config JSONB NOT NULL DEFAULT '{"template_style": "academic_navy", "university_name": "TAFlow Academic University", "university_subtitle": "Terakreditasi Institusi · Layanan Akademik Terintegrasi", "city": "Indonesia", "certificate_title": "SERTIFIKAT KELULUSAN TUGAS AKHIR", "number_format": "{SEQ}/SERT-TA/{PRODI}/{YEAR}", "signatory_name": "", "signatory_title": "", "signatory_nip": "", "logo_url": null, "signature_image_url": null, "stamp_image_url": null, "show_official_stamp": true, "default_issue_mode": "graduation_date"}'::jsonb,
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.system_settings
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS favicon_url TEXT,
  ADD COLUMN IF NOT EXISTS certificate_config JSONB NOT NULL DEFAULT '{"template_style": "academic_navy", "university_name": "TAFlow Academic University", "university_subtitle": "Terakreditasi Institusi · Layanan Akademik Terintegrasi", "city": "Indonesia", "certificate_title": "SERTIFIKAT KELULUSAN TUGAS AKHIR", "number_format": "{SEQ}/SERT-TA/{PRODI}/{YEAR}", "signatory_name": "", "signatory_title": "", "signatory_nip": "", "logo_url": null, "signature_image_url": null, "stamp_image_url": null, "show_official_stamp": true, "default_issue_mode": "graduation_date"}'::jsonb;

-- 23. official_decrees (SK Pembimbing & SK Penguji with Version History)
CREATE TABLE IF NOT EXISTS public.official_decrees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  decree_type TEXT NOT NULL CHECK (decree_type IN ('sk_pembimbing', 'sk_penguji')),
  letter_number TEXT NOT NULL,
  issued_date DATE NOT NULL DEFAULT CURRENT_DATE,
  issued_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  issuer_name TEXT NOT NULL,
  issuer_title TEXT NOT NULL,
  issuer_nip TEXT,
  institution_name TEXT NOT NULL,
  faculty_name TEXT NOT NULL,
  program_name TEXT NOT NULL,
  version_number INTEGER NOT NULL DEFAULT 1 CHECK (version_number >= 1),
  is_latest BOOLEAN NOT NULL DEFAULT TRUE,
  needs_reissue BOOLEAN NOT NULL DEFAULT FALSE,
  assignment_hash TEXT,
  snapshot_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  bucket_name TEXT NOT NULL DEFAULT 'official-decrees',
  file_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_size BIGINT NOT NULL DEFAULT 0,
  verification_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (thesis_id, decree_type, version_number)
);

ALTER TABLE public.official_decrees
  ADD COLUMN IF NOT EXISTS verification_code TEXT;

CREATE INDEX IF NOT EXISTS idx_official_decrees_student ON public.official_decrees(student_id, decree_type, is_latest);
CREATE INDEX IF NOT EXISTS idx_official_decrees_thesis ON public.official_decrees(thesis_id, decree_type, version_number DESC);

-- Deduplicate any legacy letter_number before enforcing unique constraint
DO $$
BEGIN
  UPDATE public.official_decrees d
  SET letter_number = d.letter_number || '-' || SUBSTRING(d.id::text, 1, 6)
  WHERE d.id IN (
    SELECT dup.id FROM (
      SELECT od.id, ROW_NUMBER() OVER (PARTITION BY od.letter_number ORDER BY od.created_at ASC, od.id ASC) AS rn
      FROM public.official_decrees od
    ) dup
    WHERE dup.rn > 1
  );

  UPDATE public.official_decrees od
  SET verification_code = UPPER(
    SUBSTRING(REPLACE(od.thesis_id::text, '-', ''), 1, 4) || '-' ||
    CASE WHEN od.decree_type = 'sk_pembimbing' THEN 'PB' ELSE 'PG' END || '-' ||
    LPAD(od.version_number::text, 2, '0') || '-' ||
    SUBSTRING(REPLACE(od.id::text, '-', ''), 1, 6)
  )
  WHERE od.verification_code IS NULL OR TRIM(od.verification_code) = '';
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_official_decrees_letter_number_unique ON public.official_decrees(letter_number);
CREATE UNIQUE INDEX IF NOT EXISTS idx_official_decrees_verification_code ON public.official_decrees(verification_code) WHERE verification_code IS NOT NULL;

-- 23b. decree_number_sequences (Atomic Sequential Decree Numbering without Burning Unused Numbers)
CREATE TABLE IF NOT EXISTS public.decree_number_sequences (
  sequence_key TEXT PRIMARY KEY,
  last_seq INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 24. graduation_certificates (Sertifikat Kelulusan Tugas Akhir with QR Verification & Version History)
CREATE TABLE IF NOT EXISTS public.graduation_certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  thesis_submission_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  graduation_record_id UUID NOT NULL REFERENCES public.graduation_records(id) ON DELETE CASCADE,
  certificate_number TEXT NOT NULL UNIQUE,
  certificate_type TEXT NOT NULL DEFAULT 'Sertifikat Kelulusan Tugas Akhir',
  issue_date DATE NOT NULL DEFAULT CURRENT_DATE,
  graduation_date DATE NOT NULL,
  certificate_status TEXT NOT NULL DEFAULT 'valid' CHECK (certificate_status IN ('valid', 'revoked')),
  pdf_storage_path TEXT NOT NULL,
  verification_code TEXT NOT NULL UNIQUE,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  is_latest BOOLEAN NOT NULL DEFAULT TRUE,
  issued_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT,
  certificate_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (graduation_record_id, version)
);

CREATE INDEX IF NOT EXISTS idx_grad_certs_student ON public.graduation_certificates(student_id, is_latest, version DESC);
CREATE INDEX IF NOT EXISTS idx_grad_certs_record ON public.graduation_certificates(graduation_record_id, version DESC);
CREATE INDEX IF NOT EXISTS idx_grad_certs_verify ON public.graduation_certificates(verification_code);

-- 25. thesis_revisions (Post-Exam Revision Submissions & Supervisor/Examiner Verification)
CREATE TABLE IF NOT EXISTS public.thesis_revisions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  schedule_id UUID REFERENCES public.exam_schedules(id) ON DELETE SET NULL,
  document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL,
  student_notes TEXT,
  examiner_notes TEXT,
  supervisor_notes TEXT,
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  confirmed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('none', 'pending', 'submitted', 'under_review', 'needs_revision', 'confirmed', 'approved', 'completed')),
  submitted_at TIMESTAMPTZ,
  reviewed_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (thesis_id)
);

-- Idempotent column & constraint upgrade for existing databases
ALTER TABLE public.thesis_revisions
  ADD COLUMN IF NOT EXISTS supervisor_notes TEXT,
  ADD COLUMN IF NOT EXISTS confirmed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;

DO $$
DECLARE
  v_con_name TEXT;
BEGIN
  FOR v_con_name IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'public'
      AND rel.relname = 'thesis_revisions'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.thesis_revisions DROP CONSTRAINT IF EXISTS %I;', v_con_name);
  END LOOP;

  ALTER TABLE public.thesis_revisions
    ADD CONSTRAINT thesis_revisions_status_check
    CHECK (status IN ('none', 'pending', 'submitted', 'under_review', 'needs_revision', 'confirmed', 'approved', 'completed'));
EXCEPTION WHEN duplicate_object THEN
  NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_thesis_revisions_student ON public.thesis_revisions(student_id);
CREATE INDEX IF NOT EXISTS idx_thesis_revisions_schedule ON public.thesis_revisions(schedule_id);

-- 25b. thesis_revision_logs (Audit Trail of Status Revision Changes)
CREATE TABLE IF NOT EXISTS public.thesis_revision_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  revision_id UUID NOT NULL REFERENCES public.thesis_revisions(id) ON DELETE CASCADE,
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT,
  actor_role TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_thesis_revision_logs_thesis ON public.thesis_revision_logs(thesis_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_thesis_revision_logs_rev ON public.thesis_revision_logs(revision_id, created_at DESC);

-- 26. password_reset_challenges (Server-generated anti-bot math CAPTCHA for self-service recovery)
CREATE TABLE IF NOT EXISTS public.password_reset_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question TEXT NOT NULL,
  expected_answer INTEGER NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pwd_reset_challenges_expires ON public.password_reset_challenges(expires_at);

-- 27. password_reset_attempts (Rate limiting & temporary lockout tracking)
CREATE TABLE IF NOT EXISTS public.password_reset_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope TEXT NOT NULL,
  attempt_key TEXT NOT NULL,
  failed_count INTEGER NOT NULL DEFAULT 0,
  window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (scope, attempt_key)
);

-- 28. password_reset_tokens (Short-lived single-use SHA-256 recovery tokens)
CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  account_type TEXT NOT NULL CHECK (account_type IN ('student', 'lecturer')),
  token_hash TEXT NOT NULL UNIQUE,
  client_key TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pwd_reset_tokens_user ON public.password_reset_tokens(user_id, expires_at DESC);

-- 29. defense_requirement_statuses (Verified Checklist Persyaratan Ujian Tugas Akhir per student & thesis)
CREATE TABLE IF NOT EXISTS public.defense_requirement_statuses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requirement_id UUID NOT NULL REFERENCES public.submission_requirements(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'belum_terpenuhi' CHECK (status IN ('belum_terpenuhi', 'menunggu_verifikasi', 'perlu_revisi', 'terpenuhi')),
  student_note TEXT,
  evidence_document_id UUID REFERENCES public.thesis_documents(id) ON DELETE SET NULL,
  verifier_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  verifier_role TEXT,
  verifier_notes TEXT,
  requested_at TIMESTAMPTZ,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (thesis_id, requirement_id)
);

CREATE INDEX IF NOT EXISTS idx_def_req_status_thesis ON public.defense_requirement_statuses(thesis_id, status);
CREATE INDEX IF NOT EXISTS idx_def_req_status_student ON public.defense_requirement_statuses(student_id);

-- 30. defense_checklist_logs (Audit history of defense checklist verification changes)
CREATE TABLE IF NOT EXISTS public.defense_checklist_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checklist_id UUID REFERENCES public.defense_requirement_statuses(id) ON DELETE CASCADE,
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requirement_id UUID NOT NULL REFERENCES public.submission_requirements(id) ON DELETE CASCADE,
  previous_status TEXT,
  new_status TEXT NOT NULL,
  changed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  changed_by_name TEXT,
  changed_by_role TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_def_chk_logs_thesis ON public.defense_checklist_logs(thesis_id, created_at DESC);

-- 31. document_verifications (Official Academic Report & Document QR Verification Registry + Issuance History)
CREATE TABLE IF NOT EXISTS public.document_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_category TEXT NOT NULL DEFAULT 'academic_report' CHECK (document_category IN ('academic_report', 'sk_pembimbing', 'sk_penguji', 'certificate')),
  document_number TEXT NOT NULL UNIQUE,
  verification_code TEXT NOT NULL UNIQUE,
  document_type TEXT NOT NULL,
  report_type TEXT,
  document_title TEXT NOT NULL,
  institution_name TEXT NOT NULL,
  faculty_name TEXT,
  faculty_code TEXT,
  program_name TEXT,
  program_code TEXT,
  stamp_unit TEXT,
  signer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  signer_name TEXT NOT NULL,
  signer_title TEXT NOT NULL,
  signer_nip TEXT,
  issued_date DATE NOT NULL DEFAULT CURRENT_DATE,
  issued_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  authenticity_status TEXT NOT NULL DEFAULT 'valid' CHECK (authenticity_status IN ('valid', 'superseded', 'revoked')),
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_doc_verifications_code ON public.document_verifications(verification_code);
CREATE INDEX IF NOT EXISTS idx_doc_verifications_number ON public.document_verifications(document_number);
CREATE INDEX IF NOT EXISTS idx_doc_verifications_report ON public.document_verifications(report_type, issued_date DESC);

-- Attach updated_at triggers
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'departments', 'programs', 'academic_periods', 'profiles', 'submission_requirements',
    'thesis_submissions', 'thesis_documents', 'thesis_progress', 'supervision_sessions',
    'seminar_registrations', 'defense_registrations', 'exam_schedules', 'exam_scores',
    'plagiarism_checks', 'graduation_records', 'system_settings', 'official_decrees',
    'graduation_certificates', 'thesis_revisions', 'password_reset_attempts',
    'defense_requirement_statuses', 'decree_number_sequences', 'document_verifications'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();', tbl, tbl);
  END LOOP;
END $$;

-- ============================================================================
-- SECTION 3: HELPER ROLE & CONTEXT FUNCTIONS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role_code FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_user_program_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT program_id FROM public.profiles WHERE id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() = 'super_admin', FALSE);
$$;

CREATE OR REPLACE FUNCTION public.is_program_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() IN ('super_admin', 'program_admin'), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.is_lecturer()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() IN ('supervisor', 'examiner'), FALSE);
$$;

CREATE OR REPLACE FUNCTION public.is_assigned_supervisor(p_thesis_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.thesis_supervisors
    WHERE thesis_id = p_thesis_id
      AND lecturer_id = auth.uid()
      AND status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_assigned_examiner(p_thesis_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.examiner_assignments
    WHERE thesis_id = p_thesis_id
      AND lecturer_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_strict_examiner(p_thesis_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_user_role() <> 'supervisor', TRUE)
    AND (
      public.current_user_role() = 'examiner'
      OR NOT public.is_assigned_supervisor(p_thesis_id)
    )
    AND EXISTS (
      SELECT 1 FROM public.examiner_assignments
      WHERE thesis_id = p_thesis_id
        AND lecturer_id = auth.uid()
        AND examiner_role IN ('chair', 'examiner_1', 'examiner_2')
    );
$$;

CREATE OR REPLACE FUNCTION public.can_student_bootstrap_decree(p_thesis_id UUID, p_decree_type TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_decree_type = 'sk_pembimbing' THEN (
      EXISTS (
        SELECT 1 FROM public.thesis_submissions t
        WHERE t.id = p_thesis_id
          AND t.student_id = auth.uid()
          AND t.status = 'approved'
      )
      AND EXISTS (
        SELECT 1 FROM public.thesis_supervisors ts
        WHERE ts.thesis_id = p_thesis_id
          AND ts.status = 'active'
      )
    )
    WHEN p_decree_type = 'sk_penguji' THEN (
      EXISTS (
        SELECT 1 FROM public.thesis_submissions t
        WHERE t.id = p_thesis_id
          AND t.student_id = auth.uid()
          AND t.status = 'approved'
      )
      AND EXISTS (
        SELECT 1
        FROM public.exam_schedules es
        JOIN public.examiner_assignments ea ON ea.schedule_id = es.id
        WHERE es.thesis_id = p_thesis_id
          AND es.exam_type = 'defense'
          AND es.status <> 'cancelled'
      )
      AND (
        NOT EXISTS (SELECT 1 FROM public.defense_registrations dr WHERE dr.thesis_id = p_thesis_id)
        OR EXISTS (
          SELECT 1 FROM public.defense_registrations dr
          WHERE dr.thesis_id = p_thesis_id
            AND dr.status IN ('approved', 'scheduled', 'completed')
        )
      )
    )
    ELSE FALSE
  END;
$$;

-- ============================================================================
-- SECTION 4: AUTH SIGNUP & WORKFLOW PROGRESSION TRIGGERS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student_role_id UUID;
  v_department_id UUID;
  v_program_id UUID;
  v_entry_year INTEGER;
  v_full_name TEXT;
  v_nim TEXT;
BEGIN
  SELECT id INTO v_student_role_id FROM public.roles WHERE code = 'student' LIMIT 1;

  v_full_name := COALESCE(NULLIF(TRIM(NEW.raw_user_meta_data->>'full_name'), ''), split_part(NEW.email, '@', 1));
  v_nim := NULLIF(TRIM(NEW.raw_user_meta_data->>'nim_nip'), '');

  BEGIN
    v_department_id := NULLIF(NEW.raw_user_meta_data->>'department_id', '')::UUID;
  EXCEPTION WHEN OTHERS THEN
    v_department_id := NULL;
  END;

  BEGIN
    v_program_id := NULLIF(NEW.raw_user_meta_data->>'program_id', '')::UUID;
  EXCEPTION WHEN OTHERS THEN
    v_program_id := NULL;
  END;

  BEGIN
    v_entry_year := NULLIF(NEW.raw_user_meta_data->>'entry_year', '')::INTEGER;
  EXCEPTION WHEN OTHERS THEN
    v_entry_year := EXTRACT(YEAR FROM NOW())::INTEGER;
  END;

  INSERT INTO public.profiles (
    id, role_id, role_code, full_name, nim_nip, email,
    department_id, program_id, entry_year, academic_status, is_active
  ) VALUES (
    NEW.id,
    v_student_role_id,
    'student', -- Hardcoded: registrations NEVER grant admin or lecturer access
    v_full_name,
    v_nim,
    NEW.email,
    v_department_id,
    v_program_id,
    COALESCE(v_entry_year, EXTRACT(YEAR FROM NOW())::INTEGER),
    'active',
    TRUE
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.handle_thesis_approved()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_titles TEXT[] := ARRAY[
    'BAB I – Pendahuluan',
    'BAB II – Tinjauan Pustaka',
    'BAB III – Metodologi Penelitian',
    'BAB IV – Hasil dan Pembahasan',
    'BAB V – Kesimpulan dan Saran'
  ];
  i INTEGER;
BEGIN
  IF NEW.status = 'approved' AND (OLD.status IS DISTINCT FROM 'approved') THEN
    NEW.approved_at := COALESCE(NEW.approved_at, NOW());
    IF NEW.current_stage = 'title_submission' THEN
      NEW.current_stage := 'supervisor_assignment';
    END IF;

    FOR i IN 1..5 LOOP
      INSERT INTO public.thesis_progress (
        thesis_id, student_id, chapter_number, chapter_title, status, progress_percent
      )
      VALUES (
        NEW.id,
        NEW.student_id,
        i,
        v_titles[i],
        CASE WHEN i = 1 THEN 'active' ELSE 'locked' END,
        0
      )
      ON CONFLICT (thesis_id, chapter_number) DO NOTHING;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_thesis_approved ON public.thesis_submissions;
CREATE TRIGGER trg_thesis_approved
  BEFORE UPDATE ON public.thesis_submissions
  FOR EACH ROW EXECUTE FUNCTION public.handle_thesis_approved();

-- Enforce strict sequential step-by-step chapter progression & progress_percent integrity
CREATE OR REPLACE FUNCTION public.enforce_chapter_sequence()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev_status TEXT;
BEGIN
  IF NEW.chapter_number > 1 AND NEW.status IN (
    'active', 'waiting_review', 'needs_revision', 'waiting_confirmation', 'confirmed',
    'in_progress', 'submitted', 'approved'
  ) THEN
    SELECT status INTO v_prev_status
    FROM public.thesis_progress
    WHERE thesis_id = NEW.thesis_id
      AND chapter_number = NEW.chapter_number - 1
    LIMIT 1;

    IF v_prev_status IS NULL OR v_prev_status NOT IN ('confirmed', 'approved') THEN
      RAISE EXCEPTION 'Bab % belum dapat diakses atau diperiksa sebelum Bab % berstatus Dikonfirmasi oleh dosen pembimbing.',
        NEW.chapter_number, NEW.chapter_number - 1;
    END IF;
  END IF;

  IF NEW.status IN ('confirmed', 'approved') THEN
    NEW.progress_percent := 100;
    NEW.approved_at := COALESCE(NEW.approved_at, NOW());
  ELSE
    NEW.progress_percent := 0;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_chapter_sequence ON public.thesis_progress;
CREATE TRIGGER trg_enforce_chapter_sequence
  BEFORE INSERT OR UPDATE ON public.thesis_progress
  FOR EACH ROW EXECUTE FUNCTION public.enforce_chapter_sequence();

-- Automatically unlock next chapter once previous chapter is confirmed by supervisor
CREATE OR REPLACE FUNCTION public.unlock_next_thesis_chapter()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IN ('confirmed', 'approved')
     AND (OLD.status IS NULL OR OLD.status NOT IN ('confirmed', 'approved'))
     AND NEW.chapter_number < 5 THEN
    UPDATE public.thesis_progress
    SET status = 'active'
    WHERE thesis_id = NEW.thesis_id
      AND chapter_number = NEW.chapter_number + 1
      AND status IN ('locked', 'not_started');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_unlock_next_thesis_chapter ON public.thesis_progress;
CREATE TRIGGER trg_unlock_next_thesis_chapter
  AFTER UPDATE ON public.thesis_progress
  FOR EACH ROW EXECUTE FUNCTION public.unlock_next_thesis_chapter();

CREATE OR REPLACE FUNCTION public.handle_supervisor_assigned()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.thesis_submissions
  SET current_stage = 'consultation'
  WHERE id = NEW.thesis_id
    AND current_stage IN ('title_submission', 'supervisor_assignment');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_supervisor_assigned ON public.thesis_supervisors;
CREATE TRIGGER trg_supervisor_assigned
  AFTER INSERT ON public.thesis_supervisors
  FOR EACH ROW EXECUTE FUNCTION public.handle_supervisor_assigned();

CREATE OR REPLACE FUNCTION public.handle_supervisor_changed_mark_reissue()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_thesis_id UUID := COALESCE(NEW.thesis_id, OLD.thesis_id);
BEGIN
  IF v_thesis_id IS NOT NULL THEN
    UPDATE public.official_decrees
    SET needs_reissue = TRUE
    WHERE thesis_id = v_thesis_id
      AND decree_type = 'sk_pembimbing'
      AND is_latest = TRUE;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_supervisors_mark_decree_reissue ON public.thesis_supervisors;
CREATE TRIGGER trg_supervisors_mark_decree_reissue
  AFTER INSERT OR UPDATE OR DELETE ON public.thesis_supervisors
  FOR EACH ROW EXECUTE FUNCTION public.handle_supervisor_changed_mark_reissue();

CREATE OR REPLACE FUNCTION public.handle_examiner_changed_mark_reissue()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_thesis_id UUID := COALESCE(NEW.thesis_id, OLD.thesis_id);
  v_schedule_id UUID := COALESCE(NEW.schedule_id, OLD.schedule_id);
BEGIN
  IF v_thesis_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.exam_schedules es
    WHERE es.id = v_schedule_id AND es.exam_type = 'defense'
  ) THEN
    UPDATE public.official_decrees
    SET needs_reissue = TRUE
    WHERE thesis_id = v_thesis_id
      AND decree_type = 'sk_penguji'
      AND is_latest = TRUE;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_examiners_mark_decree_reissue ON public.examiner_assignments;
CREATE TRIGGER trg_examiners_mark_decree_reissue
  AFTER INSERT OR UPDATE OR DELETE ON public.examiner_assignments
  FOR EACH ROW EXECUTE FUNCTION public.handle_examiner_changed_mark_reissue();

-- Mark SK Penguji needs_reissue when schedule date/time/room changes (excluding automatic status->completed)
CREATE OR REPLACE FUNCTION public.handle_exam_schedule_changed_mark_reissue()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.exam_type = 'defense' AND (
    NEW.exam_date IS DISTINCT FROM OLD.exam_date
    OR NEW.start_time IS DISTINCT FROM OLD.start_time
    OR NEW.end_time IS DISTINCT FROM OLD.end_time
    OR NEW.room_name IS DISTINCT FROM OLD.room_name
  ) THEN
    UPDATE public.official_decrees
    SET needs_reissue = TRUE
    WHERE thesis_id = NEW.thesis_id
      AND decree_type = 'sk_penguji'
      AND is_latest = TRUE;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_exam_schedules_mark_decree_reissue ON public.exam_schedules;
CREATE TRIGGER trg_exam_schedules_mark_decree_reissue
  AFTER UPDATE ON public.exam_schedules
  FOR EACH ROW EXECUTE FUNCTION public.handle_exam_schedule_changed_mark_reissue();

-- Automatic Audit Log for Thesis Revision Status Transitions
CREATE OR REPLACE FUNCTION public.trg_fn_log_thesis_revision_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id UUID;
  v_actor public.profiles%ROWTYPE;
  v_notes TEXT;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.status IS NOT DISTINCT FROM OLD.status
     AND NEW.examiner_notes IS NOT DISTINCT FROM OLD.examiner_notes
     AND NEW.supervisor_notes IS NOT DISTINCT FROM OLD.supervisor_notes
     AND NEW.document_id IS NOT DISTINCT FROM OLD.document_id
  THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'submitted' THEN
    v_actor_id := COALESCE(auth.uid(), NEW.student_id);
    v_notes := NEW.student_notes;
  ELSE
    v_actor_id := COALESCE(auth.uid(), NEW.confirmed_by, NEW.reviewed_by, NEW.student_id);
    v_notes := COALESCE(NULLIF(TRIM(COALESCE(NEW.supervisor_notes, '')), ''), NULLIF(TRIM(COALESCE(NEW.examiner_notes, '')), ''), NEW.student_notes);
  END IF;

  IF v_actor_id IS NOT NULL THEN
    SELECT * INTO v_actor FROM public.profiles WHERE id = v_actor_id;
  END IF;

  INSERT INTO public.thesis_revision_logs (
    revision_id, thesis_id, student_id, previous_status, new_status,
    actor_id, actor_name, actor_role, notes
  ) VALUES (
    NEW.id,
    NEW.thesis_id,
    NEW.student_id,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.status ELSE NULL END,
    NEW.status,
    v_actor_id,
    COALESCE(v_actor.full_name, CASE WHEN NEW.status = 'submitted' THEN 'Mahasiswa' ELSE 'Dosen Pemeriksa' END),
    COALESCE(v_actor.role_code, CASE WHEN NEW.status = 'submitted' THEN 'student' ELSE 'supervisor' END),
    v_notes
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_log_thesis_revision_status ON public.thesis_revisions;
CREATE TRIGGER trg_log_thesis_revision_status
  AFTER INSERT OR UPDATE ON public.thesis_revisions
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_log_thesis_revision_status();

CREATE OR REPLACE FUNCTION public.prevent_self_role_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role_code IS DISTINCT FROM OLD.role_code OR NEW.role_id IS DISTINCT FROM OLD.role_id THEN
    IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role') AND NOT public.is_super_admin() THEN
      IF public.current_user_role() NOT IN ('super_admin', 'program_admin') THEN
        RAISE EXCEPTION 'Direct role modification is prohibited';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_role_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_role_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_self_role_escalation();

-- ============================================================================
-- SECTION 5: SECURE RPC FUNCTIONS
-- ============================================================================

-- Resolve NIM/NIP to email for login without exposing profiles publicly
CREATE OR REPLACE FUNCTION public.login_lookup_email(p_identifier TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT;
BEGIN
  IF p_identifier LIKE '%@%' THEN
    RETURN LOWER(TRIM(p_identifier));
  END IF;

  SELECT email INTO v_email
  FROM public.profiles
  WHERE LOWER(nim_nip) = LOWER(TRIM(p_identifier))
    AND is_active = TRUE
  LIMIT 1;

  RETURN v_email;
END;
$$;

GRANT EXECUTE ON FUNCTION public.login_lookup_email(TEXT) TO anon, authenticated;

-- Direct student registration RPC (optional/dummy email, zero email rate limit, instant confirmation, always student role)
CREATE OR REPLACE FUNCTION public.register_student_account(
  p_full_name TEXT,
  p_nim TEXT,
  p_password TEXT,
  p_department_id UUID,
  p_program_id UUID,
  p_entry_year INTEGER DEFAULT NULL,
  p_email TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_user_id UUID := gen_random_uuid();
  v_instance_id UUID;
  v_clean_name TEXT := TRIM(COALESCE(p_full_name, ''));
  v_clean_nim TEXT := TRIM(COALESCE(p_nim, ''));
  v_clean_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
  v_entry_year INTEGER := COALESCE(p_entry_year, EXTRACT(YEAR FROM NOW())::INTEGER);
  v_nim_slug TEXT;
BEGIN
  IF v_clean_name = '' THEN
    RAISE EXCEPTION 'Nama lengkap wajib diisi.';
  END IF;

  IF v_clean_nim = '' THEN
    RAISE EXCEPTION 'NIM wajib diisi.';
  END IF;

  IF LENGTH(COALESCE(p_password, '')) < 8 THEN
    RAISE EXCEPTION 'Kata sandi minimal 8 karakter.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE LOWER(nim_nip) = LOWER(v_clean_nim)) THEN
    RAISE EXCEPTION 'NIM % sudah terdaftar. Silakan masuk menggunakan NIM Anda.', v_clean_nim;
  END IF;

  IF v_clean_email = '' THEN
    v_nim_slug := LOWER(REGEXP_REPLACE(v_clean_nim, '[^a-zA-Z0-9._-]', '', 'g'));
    IF v_nim_slug = '' THEN
      v_nim_slug := REPLACE(v_user_id::text, '-', '');
    END IF;
    v_clean_email := v_nim_slug || '@taflow.ac.id';
    IF EXISTS (SELECT 1 FROM auth.users WHERE LOWER(email) = v_clean_email) THEN
      v_clean_email := v_nim_slug || '.' || SUBSTRING(REPLACE(v_user_id::text, '-', '') FROM 1 FOR 6) || '@taflow.ac.id';
    END IF;
  ELSE
    IF POSITION('@' IN v_clean_email) = 0 THEN
      v_clean_email := REGEXP_REPLACE(v_clean_email, '[^a-zA-Z0-9._-]', '', 'g') || '@taflow.ac.id';
    ELSIF POSITION('.' IN SPLIT_PART(v_clean_email, '@', 2)) = 0 THEN
      v_clean_email := v_clean_email || '.id';
    END IF;

    IF EXISTS (SELECT 1 FROM auth.users WHERE LOWER(email) = v_clean_email)
       OR EXISTS (SELECT 1 FROM public.profiles WHERE LOWER(email) = v_clean_email) THEN
      RAISE EXCEPTION 'Email % sudah terdaftar. Gunakan email lain atau kosongkan kolom email.', v_clean_email;
    END IF;
  END IF;

  SELECT COALESCE((SELECT instance_id FROM auth.users LIMIT 1), '00000000-0000-0000-0000-000000000000'::uuid)
  INTO v_instance_id;

  INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    email_change,
    email_change_token_new,
    recovery_token
  ) VALUES (
    v_instance_id,
    v_user_id,
    'authenticated',
    'authenticated',
    v_clean_email,
    crypt(p_password, gen_salt('bf')),
    NOW(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'full_name', v_clean_name,
      'nim_nip', v_clean_nim,
      'department_id', p_department_id,
      'program_id', p_program_id,
      'entry_year', v_entry_year
    ),
    NOW(),
    NOW(),
    '',
    '',
    '',
    ''
  );

  INSERT INTO auth.identities (
    id,
    user_id,
    provider_id,
    identity_data,
    provider,
    last_sign_in_at,
    created_at,
    updated_at
  ) VALUES (
    gen_random_uuid(),
    v_user_id,
    v_user_id::text,
    jsonb_build_object(
      'sub', v_user_id::text,
      'email', v_clean_email,
      'email_verified', true,
      'phone_verified', false
    ),
    'email',
    NOW(),
    NOW(),
    NOW()
  );

  RETURN jsonb_build_object(
    'user_id', v_user_id,
    'email', v_clean_email,
    'nim_nip', v_clean_nim
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_student_account(TEXT, TEXT, TEXT, UUID, UUID, INTEGER, TEXT) TO anon, authenticated;

-- Admin-only account creation RPC (optional/dummy email, zero email rate limit, preserves admin session)
CREATE OR REPLACE FUNCTION public.admin_create_user_account(
  p_full_name TEXT,
  p_nim_nip TEXT,
  p_password TEXT,
  p_role_code TEXT DEFAULT 'student',
  p_department_id UUID DEFAULT NULL,
  p_program_id UUID DEFAULT NULL,
  p_entry_year INTEGER DEFAULT NULL,
  p_email TEXT DEFAULT NULL,
  p_semester INTEGER DEFAULT 7,
  p_completed_sks INTEGER DEFAULT 0,
  p_gpa NUMERIC DEFAULT 0.00,
  p_academic_status TEXT DEFAULT 'active',
  p_position TEXT DEFAULT NULL,
  p_research_field TEXT DEFAULT NULL,
  p_max_supervisee_quota INTEGER DEFAULT 10,
  p_consultation_schedule TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_caller_role TEXT;
  v_user_id UUID := gen_random_uuid();
  v_instance_id UUID;
  v_role_id UUID;
  v_clean_name TEXT := TRIM(COALESCE(p_full_name, ''));
  v_clean_nim_nip TEXT := TRIM(COALESCE(p_nim_nip, ''));
  v_clean_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
  v_slug TEXT;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role NOT IN ('super_admin', 'program_admin') THEN
    RAISE EXCEPTION 'Unauthorized: hanya administrator yang dapat menambahkan akun.';
  END IF;

  IF v_caller_role = 'program_admin' AND p_role_code IN ('super_admin', 'program_admin') THEN
    RAISE EXCEPTION 'Unauthorized: Admin Prodi tidak dapat membuat akun Administrator.';
  END IF;

  SELECT id INTO v_role_id FROM public.roles WHERE code = p_role_code LIMIT 1;
  IF v_role_id IS NULL THEN
    RAISE EXCEPTION 'Role tidak valid: %', p_role_code;
  END IF;

  IF v_clean_name = '' OR v_clean_nim_nip = '' THEN
    RAISE EXCEPTION 'Nama lengkap dan NIM/NIP wajib diisi.';
  END IF;

  IF LENGTH(COALESCE(p_password, '')) < 8 THEN
    RAISE EXCEPTION 'Kata sandi minimal 8 karakter.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.profiles WHERE LOWER(nim_nip) = LOWER(v_clean_nim_nip)) THEN
    RAISE EXCEPTION 'NIM / NIP / NIDN % sudah terdaftar.', v_clean_nim_nip;
  END IF;

  IF v_clean_email = '' THEN
    v_slug := LOWER(REGEXP_REPLACE(v_clean_nim_nip, '[^a-zA-Z0-9._-]', '', 'g'));
    IF v_slug = '' THEN
      v_slug := REPLACE(v_user_id::text, '-', '');
    END IF;
    v_clean_email := v_slug || '@taflow.ac.id';
    IF EXISTS (SELECT 1 FROM auth.users WHERE LOWER(email) = v_clean_email) THEN
      v_clean_email := v_slug || '.' || SUBSTRING(REPLACE(v_user_id::text, '-', '') FROM 1 FOR 6) || '@taflow.ac.id';
    END IF;
  ELSE
    IF POSITION('@' IN v_clean_email) = 0 THEN
      v_clean_email := REGEXP_REPLACE(v_clean_email, '[^a-zA-Z0-9._-]', '', 'g') || '@taflow.ac.id';
    ELSIF POSITION('.' IN SPLIT_PART(v_clean_email, '@', 2)) = 0 THEN
      v_clean_email := v_clean_email || '.id';
    END IF;

    IF EXISTS (SELECT 1 FROM auth.users WHERE LOWER(email) = v_clean_email)
       OR EXISTS (SELECT 1 FROM public.profiles WHERE LOWER(email) = v_clean_email) THEN
      RAISE EXCEPTION 'Email % sudah terdaftar.', v_clean_email;
    END IF;
  END IF;

  SELECT COALESCE((SELECT instance_id FROM auth.users LIMIT 1), '00000000-0000-0000-0000-000000000000'::uuid)
  INTO v_instance_id;

  INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    email_change,
    email_change_token_new,
    recovery_token
  ) VALUES (
    v_instance_id,
    v_user_id,
    'authenticated',
    'authenticated',
    v_clean_email,
    crypt(p_password, gen_salt('bf')),
    NOW(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'full_name', v_clean_name,
      'nim_nip', v_clean_nim_nip,
      'department_id', p_department_id,
      'program_id', p_program_id,
      'entry_year', COALESCE(p_entry_year, EXTRACT(YEAR FROM NOW())::INTEGER)
    ),
    NOW(),
    NOW(),
    '',
    '',
    '',
    ''
  );

  INSERT INTO auth.identities (
    id,
    user_id,
    provider_id,
    identity_data,
    provider,
    last_sign_in_at,
    created_at,
    updated_at
  ) VALUES (
    gen_random_uuid(),
    v_user_id,
    v_user_id::text,
    jsonb_build_object(
      'sub', v_user_id::text,
      'email', v_clean_email,
      'email_verified', true,
      'phone_verified', false
    ),
    'email',
    NOW(),
    NOW(),
    NOW()
  );

  UPDATE public.profiles
  SET
    role_code = p_role_code,
    role_id = v_role_id,
    department_id = COALESCE(p_department_id, department_id),
    program_id = COALESCE(p_program_id, program_id),
    semester = COALESCE(p_semester, semester),
    completed_sks = COALESCE(p_completed_sks, completed_sks),
    gpa = COALESCE(p_gpa, gpa),
    academic_status = COALESCE(NULLIF(p_academic_status, ''), academic_status),
    position = p_position,
    research_field = p_research_field,
    max_supervisee_quota = COALESCE(p_max_supervisee_quota, max_supervisee_quota),
    consultation_schedule = p_consultation_schedule
  WHERE id = v_user_id;

  RETURN jsonb_build_object(
    'user_id', v_user_id,
    'email', v_clean_email,
    'nim_nip', v_clean_nim_nip
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_create_user_account(TEXT, TEXT, TEXT, TEXT, UUID, UUID, INTEGER, TEXT, INTEGER, INTEGER, NUMERIC, TEXT, TEXT, TEXT, INTEGER, TEXT) TO authenticated;

-- Admin-only email update RPC (syncs auth.users, auth.identities, and public.profiles)
CREATE OR REPLACE FUNCTION public.admin_update_user_email(p_target_user_id UUID, p_new_email TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_caller_role TEXT;
  v_caller_program UUID;
  v_target_role TEXT;
  v_target_program UUID;
  v_clean_email TEXT := LOWER(TRIM(COALESCE(p_new_email, '')));
  v_actor_name TEXT;
BEGIN
  v_caller_role := public.current_user_role();
  v_caller_program := public.current_user_program_id();

  IF v_caller_role NOT IN ('super_admin', 'program_admin') THEN
    RAISE EXCEPTION 'Unauthorized: hanya administrator yang dapat mengubah email pengguna.';
  END IF;

  SELECT role_code, program_id INTO v_target_role, v_target_program
  FROM public.profiles
  WHERE id = p_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengguna tidak ditemukan.';
  END IF;

  IF v_caller_role = 'program_admin' THEN
    IF v_target_role IN ('super_admin', 'program_admin') THEN
      RAISE EXCEPTION 'Unauthorized: Admin Prodi tidak dapat mengubah akun Administrator.';
    END IF;
    IF v_caller_program IS NOT NULL AND v_target_program IS NOT NULL AND v_target_program <> v_caller_program THEN
      RAISE EXCEPTION 'Unauthorized: pengguna berada di luar program studi Anda.';
    END IF;
  END IF;

  IF v_clean_email = '' THEN
    RAISE EXCEPTION 'Email tidak boleh kosong.';
  END IF;

  IF POSITION('@' IN v_clean_email) = 0 THEN
    v_clean_email := REGEXP_REPLACE(v_clean_email, '[^a-zA-Z0-9._-]', '', 'g') || '@taflow.ac.id';
  ELSIF POSITION('.' IN SPLIT_PART(v_clean_email, '@', 2)) = 0 THEN
    v_clean_email := v_clean_email || '.id';
  END IF;

  IF EXISTS (
    SELECT 1 FROM auth.users WHERE LOWER(email) = v_clean_email AND id <> p_target_user_id
  ) OR EXISTS (
    SELECT 1 FROM public.profiles WHERE LOWER(email) = v_clean_email AND id <> p_target_user_id
  ) THEN
    RAISE EXCEPTION 'Email % sudah digunakan oleh akun lain.', v_clean_email;
  END IF;

  UPDATE auth.users
  SET
    email = v_clean_email,
    email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
    updated_at = NOW()
  WHERE id = p_target_user_id;

  UPDATE auth.identities
  SET
    identity_data = COALESCE(identity_data, '{}'::jsonb) || jsonb_build_object('email', v_clean_email, 'email_verified', true),
    updated_at = NOW()
  WHERE user_id = p_target_user_id AND provider = 'email';

  UPDATE public.profiles
  SET email = v_clean_email
  WHERE id = p_target_user_id;

  SELECT full_name INTO v_actor_name FROM public.profiles WHERE id = auth.uid();

  INSERT INTO public.activity_logs (user_id, actor_name, actor_role, action, entity, entity_id, metadata)
  VALUES (
    auth.uid(),
    COALESCE(v_actor_name, 'Administrator'),
    v_caller_role,
    'email_updated',
    'profiles',
    p_target_user_id,
    jsonb_build_object('new_email', v_clean_email)
  );

  RETURN v_clean_email;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_user_email(UUID, TEXT) TO authenticated;

-- Password strength validator shared by Admin Reset & Self-Service Password Reset
CREATE OR REPLACE FUNCTION public.validate_taflow_password_strength(p_password TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_pwd TEXT := COALESCE(p_password, '');
BEGIN
  IF LENGTH(v_pwd) < 8 THEN
    RETURN 'Password minimal 8 karakter.';
  END IF;
  IF v_pwd !~ '[A-Z]' THEN
    RETURN 'Password harus mengandung minimal 1 huruf besar (A-Z).';
  END IF;
  IF v_pwd !~ '[a-z]' THEN
    RETURN 'Password harus mengandung minimal 1 huruf kecil (a-z).';
  END IF;
  IF v_pwd !~ '[0-9]' THEN
    RETURN 'Password harus mengandung minimal 1 angka (0-9).';
  END IF;
  RETURN NULL;
END;
$$;

-- Rate-limit helper: check if scope+key is currently locked
CREATE OR REPLACE FUNCTION public.check_password_reset_lock(p_scope TEXT, p_key TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_locked_until TIMESTAMPTZ;
  v_mins INTEGER;
BEGIN
  IF NULLIF(TRIM(COALESCE(p_key, '')), '') IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT locked_until INTO v_locked_until
  FROM public.password_reset_attempts
  WHERE scope = p_scope AND attempt_key = p_key;

  IF v_locked_until IS NOT NULL AND v_locked_until > NOW() THEN
    v_mins := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_locked_until - NOW())) / 60.0)::INTEGER);
    RETURN 'Terlalu banyak percobaan gagal. Silakan coba lagi dalam ' || v_mins || ' menit.';
  END IF;

  RETURN NULL;
END;
$$;

-- Rate-limit helper: record failed attempt and enforce cooldown lock
CREATE OR REPLACE FUNCTION public.record_password_reset_failure(
  p_scope TEXT,
  p_key TEXT,
  p_max_attempts INTEGER DEFAULT 5,
  p_window_minutes INTEGER DEFAULT 15,
  p_lock_minutes INTEGER DEFAULT 15
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.password_reset_attempts%ROWTYPE;
  v_new_count INTEGER;
BEGIN
  IF NULLIF(TRIM(COALESCE(p_key, '')), '') IS NULL THEN
    RETURN;
  END IF;

  SELECT * INTO v_existing
  FROM public.password_reset_attempts
  WHERE scope = p_scope AND attempt_key = p_key
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.password_reset_attempts (scope, attempt_key, failed_count, window_started_at, locked_until)
    VALUES (p_scope, p_key, 1, NOW(), CASE WHEN p_max_attempts <= 1 THEN NOW() + make_interval(mins => p_lock_minutes) ELSE NULL END);
    RETURN;
  END IF;

  IF v_existing.window_started_at < NOW() - make_interval(mins => p_window_minutes)
     OR (v_existing.locked_until IS NOT NULL AND v_existing.locked_until <= NOW()) THEN
    v_new_count := 1;
    UPDATE public.password_reset_attempts
    SET
      failed_count = v_new_count,
      window_started_at = NOW(),
      locked_until = CASE WHEN v_new_count >= p_max_attempts THEN NOW() + make_interval(mins => p_lock_minutes) ELSE NULL END
    WHERE id = v_existing.id;
  ELSE
    v_new_count := v_existing.failed_count + 1;
    UPDATE public.password_reset_attempts
    SET
      failed_count = v_new_count,
      locked_until = CASE WHEN v_new_count >= p_max_attempts THEN NOW() + make_interval(mins => p_lock_minutes) ELSE locked_until END
    WHERE id = v_existing.id;
  END IF;
END;
$$;

-- Rate-limit helper: clear attempt counter after successful verification
CREATE OR REPLACE FUNCTION public.clear_password_reset_attempts(p_scope TEXT, p_key TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NULLIF(TRIM(COALESCE(p_key, '')), '') IS NULL THEN
    RETURN;
  END IF;

  DELETE FROM public.password_reset_attempts
  WHERE scope = p_scope AND attempt_key = p_key;
END;
$$;

-- Stage 0: Create single-use server-backed anti-bot arithmetic CAPTCHA
CREATE OR REPLACE FUNCTION public.create_password_reset_challenge()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_a INTEGER := 10 + FLOOR(RANDOM() * 20)::INTEGER;
  v_b INTEGER := 1 + FLOOR(RANDOM() * 15)::INTEGER;
  v_use_add BOOLEAN := (RANDOM() >= 0.35);
  v_question TEXT;
  v_answer INTEGER;
  v_challenge_id UUID;
BEGIN
  DELETE FROM public.password_reset_challenges
  WHERE expires_at < NOW() - INTERVAL '1 hour';

  IF v_use_add THEN
    v_question := v_a::text || ' + ' || v_b::text || ' = ?';
    v_answer := v_a + v_b;
  ELSE
    IF v_a <= v_b THEN
      v_a := v_b + 5;
    END IF;
    v_question := v_a::text || ' - ' || v_b::text || ' = ?';
    v_answer := v_a - v_b;
  END IF;

  INSERT INTO public.password_reset_challenges (question, expected_answer, expires_at)
  VALUES (v_question, v_answer, NOW() + INTERVAL '5 minutes')
  RETURNING id INTO v_challenge_id;

  RETURN jsonb_build_object(
    'challenge_id', v_challenge_id,
    'question', v_question
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_password_reset_challenge() TO anon, authenticated;

-- Stage 1: Verify identity (NIM or NIDN/NIP + Full Name + Anti-bot challenge, NO email/OTP/WhatsApp)
CREATE OR REPLACE FUNCTION public.verify_account_for_password_reset(
  p_account_type TEXT,
  p_identifier TEXT,
  p_full_name TEXT,
  p_challenge_id UUID,
  p_challenge_answer INTEGER,
  p_client_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_account_type TEXT := LOWER(TRIM(COALESCE(p_account_type, '')));
  v_identifier TEXT := TRIM(COALESCE(p_identifier, ''));
  v_norm_name TEXT := REGEXP_REPLACE(LOWER(TRIM(COALESCE(p_full_name, ''))), '\s+', ' ', 'g');
  v_client_key TEXT := NULLIF(TRIM(COALESCE(p_client_key, '')), '');
  v_attempt_key TEXT;
  v_lock_msg TEXT;
  v_challenge public.password_reset_challenges%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_raw_token TEXT;
  v_token_hash TEXT;
BEGIN
  IF v_account_type NOT IN ('student', 'lecturer') THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Jenis akun tidak valid.');
  END IF;

  IF v_identifier = '' OR v_norm_name = '' THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Nomor identitas dan Nama Lengkap wajib diisi.');
  END IF;

  v_attempt_key := v_account_type || ':' || LOWER(v_identifier);

  v_lock_msg := public.check_password_reset_lock('client', v_client_key);
  IF v_lock_msg IS NOT NULL THEN
    RETURN jsonb_build_object('success', FALSE, 'locked', TRUE, 'error', v_lock_msg);
  END IF;

  v_lock_msg := public.check_password_reset_lock('identify', v_attempt_key);
  IF v_lock_msg IS NOT NULL THEN
    RETURN jsonb_build_object('success', FALSE, 'locked', TRUE, 'error', v_lock_msg);
  END IF;

  IF p_challenge_id IS NULL OR p_challenge_answer IS NULL THEN
    PERFORM public.record_password_reset_failure('client', v_client_key, 8, 15, 10);
    RETURN jsonb_build_object('success', FALSE, 'error', 'Silakan selesaikan verifikasi keamanan (CAPTCHA) terlebih dahulu.');
  END IF;

  SELECT * INTO v_challenge
  FROM public.password_reset_challenges
  WHERE id = p_challenge_id
  FOR UPDATE;

  IF NOT FOUND OR v_challenge.used_at IS NOT NULL OR v_challenge.expires_at <= NOW() OR v_challenge.expected_answer <> p_challenge_answer THEN
    IF FOUND AND v_challenge.used_at IS NULL THEN
      UPDATE public.password_reset_challenges
      SET used_at = NOW()
      WHERE id = v_challenge.id;
    END IF;

    PERFORM public.record_password_reset_failure('client', v_client_key, 8, 15, 10);
    INSERT INTO public.activity_logs (user_id, actor_name, actor_role, action, entity, metadata)
    VALUES (
      NULL,
      COALESCE(NULLIF(TRIM(p_full_name), ''), 'Guest'),
      'anonymous',
      'self_password_reset_failed',
      'auth_users',
      jsonb_build_object('reason', 'invalid_captcha', 'account_type', v_account_type, 'identifier', v_identifier)
    );
    RETURN jsonb_build_object('success', FALSE, 'error', 'Jawaban verifikasi keamanan (CAPTCHA) tidak sesuai atau sudah kedaluwarsa. Silakan coba lagi.');
  END IF;

  UPDATE public.password_reset_challenges
  SET used_at = NOW()
  WHERE id = v_challenge.id;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE is_active = TRUE
    AND LOWER(TRIM(COALESCE(nim_nip, ''))) = LOWER(v_identifier)
    AND REGEXP_REPLACE(LOWER(TRIM(COALESCE(full_name, ''))), '\s+', ' ', 'g') = v_norm_name
    AND (
      (v_account_type = 'student' AND role_code = 'student')
      OR (v_account_type = 'lecturer' AND role_code IN ('supervisor', 'examiner', 'program_admin'))
    )
  LIMIT 1;

  IF NOT FOUND THEN
    PERFORM public.record_password_reset_failure('identify', v_attempt_key, 5, 15, 15);
    PERFORM public.record_password_reset_failure('client', v_client_key, 8, 15, 10);
    INSERT INTO public.activity_logs (user_id, actor_name, actor_role, action, entity, metadata)
    VALUES (
      NULL,
      TRIM(p_full_name),
      'anonymous',
      'self_password_reset_failed',
      'auth_users',
      jsonb_build_object('reason', 'identity_mismatch', 'account_type', v_account_type, 'identifier', v_identifier)
    );
    RETURN jsonb_build_object(
      'success', FALSE,
      'error', CASE
        WHEN v_account_type = 'student' THEN 'Data mahasiswa tidak ditemukan atau Nama Lengkap tidak sesuai dengan NIM yang dimasukkan.'
        ELSE 'Data dosen / tenaga kependidikan tidak ditemukan atau Nama Lengkap tidak sesuai dengan NIDN/NIP yang dimasukkan.'
      END
    );
  END IF;

  PERFORM public.clear_password_reset_attempts('identify', v_attempt_key);
  PERFORM public.clear_password_reset_attempts('client', v_client_key);

  UPDATE public.password_reset_tokens
  SET used_at = NOW()
  WHERE user_id = v_profile.id AND used_at IS NULL;

  v_raw_token := encode(gen_random_bytes(32), 'hex');
  v_token_hash := encode(digest(v_raw_token, 'sha256'), 'hex');

  INSERT INTO public.password_reset_tokens (user_id, account_type, token_hash, client_key, expires_at)
  VALUES (v_profile.id, v_account_type, v_token_hash, v_client_key, NOW() + INTERVAL '10 minutes');

  RETURN jsonb_build_object(
    'success', TRUE,
    'reset_token', v_raw_token,
    'account_type', v_account_type,
    'identifier', v_profile.nim_nip,
    'full_name', v_profile.full_name,
    'expires_in_seconds', 600
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_account_for_password_reset(TEXT, TEXT, TEXT, UUID, INTEGER, TEXT) TO anon, authenticated;

-- Stage 2 & 3: Validate strength, verify single-use SHA-256 token, update password in auth.users, log audit event
CREATE OR REPLACE FUNCTION public.complete_self_password_reset(
  p_reset_token TEXT,
  p_new_password TEXT,
  p_confirm_password TEXT,
  p_client_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_clean_token TEXT := TRIM(COALESCE(p_reset_token, ''));
  v_client_key TEXT := NULLIF(TRIM(COALESCE(p_client_key, '')), '');
  v_lock_msg TEXT;
  v_pwd_error TEXT;
  v_token_hash TEXT;
  v_token_row public.password_reset_tokens%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
BEGIN
  v_lock_msg := public.check_password_reset_lock('reset_token', v_client_key);
  IF v_lock_msg IS NOT NULL THEN
    RETURN jsonb_build_object('success', FALSE, 'locked', TRUE, 'error', v_lock_msg);
  END IF;

  IF COALESCE(p_new_password, '') <> COALESCE(p_confirm_password, '') THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Password Baru dan Konfirmasi Password Baru tidak sama.');
  END IF;

  v_pwd_error := public.validate_taflow_password_strength(p_new_password);
  IF v_pwd_error IS NOT NULL THEN
    RETURN jsonb_build_object('success', FALSE, 'error', v_pwd_error);
  END IF;

  IF v_clean_token = '' THEN
    PERFORM public.record_password_reset_failure('reset_token', v_client_key, 5, 15, 15);
    RETURN jsonb_build_object('success', FALSE, 'error', 'Token pemulihan tidak ditemukan. Silakan ulangi tahap identifikasi akun.');
  END IF;

  v_token_hash := encode(digest(v_clean_token, 'sha256'), 'hex');

  SELECT * INTO v_token_row
  FROM public.password_reset_tokens
  WHERE token_hash = v_token_hash
  FOR UPDATE;

  IF NOT FOUND OR v_token_row.used_at IS NOT NULL OR v_token_row.expires_at <= NOW() THEN
    PERFORM public.record_password_reset_failure('reset_token', v_client_key, 5, 15, 15);
    INSERT INTO public.activity_logs (user_id, actor_name, actor_role, action, entity, metadata)
    VALUES (
      NULL,
      'Guest',
      'anonymous',
      'self_password_reset_failed',
      'auth_users',
      jsonb_build_object('reason', 'invalid_or_expired_token')
    );
    RETURN jsonb_build_object('success', FALSE, 'error', 'Sesi pemulihan password sudah kedaluwarsa atau tidak valid. Silakan ulangi tahap identifikasi akun.');
  END IF;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_token_row.user_id
    AND is_active = TRUE
    AND role_code <> 'super_admin';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Akun tidak aktif atau tidak diizinkan melakukan pemulihan mandiri.');
  END IF;

  UPDATE public.password_reset_tokens
  SET used_at = NOW()
  WHERE id = v_token_row.id;

  UPDATE auth.users
  SET
    encrypted_password = crypt(p_new_password, gen_salt('bf')),
    email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
    updated_at = NOW()
  WHERE id = v_profile.id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', FALSE, 'error', 'Data autentikasi pengguna tidak ditemukan.');
  END IF;

  PERFORM public.clear_password_reset_attempts('reset_token', v_client_key);
  PERFORM public.clear_password_reset_attempts('client', v_client_key);

  INSERT INTO public.activity_logs (user_id, actor_name, actor_role, action, entity, entity_id, metadata)
  VALUES (
    v_profile.id,
    v_profile.full_name,
    v_profile.role_code,
    'self_password_reset_success',
    'auth_users',
    v_profile.id,
    jsonb_build_object(
      'method', 'self_service_identity',
      'account_type', v_token_row.account_type,
      'identifier', v_profile.nim_nip
    )
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'message', 'Password berhasil diperbarui. Silakan masuk menggunakan password baru.',
    'identifier', v_profile.nim_nip
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.complete_self_password_reset(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- Superadmin-only password reset RPC for Student & Lecturer Management
CREATE OR REPLACE FUNCTION public.admin_reset_user_password(
  p_target_user_id UUID,
  p_new_password TEXT,
  p_confirm_password TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_caller_role TEXT;
  v_actor_name TEXT;
  v_target public.profiles%ROWTYPE;
  v_pwd_error TEXT;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role <> 'super_admin' THEN
    RAISE EXCEPTION 'Unauthorized: hanya Superadmin yang dapat mereset password pengguna.';
  END IF;

  IF COALESCE(p_new_password, '') <> COALESCE(p_confirm_password, '') THEN
    RAISE EXCEPTION 'Password Baru dan Konfirmasi Password Baru tidak sama.';
  END IF;

  v_pwd_error := public.validate_taflow_password_strength(p_new_password);
  IF v_pwd_error IS NOT NULL THEN
    RAISE EXCEPTION '%', v_pwd_error;
  END IF;

  SELECT * INTO v_target
  FROM public.profiles
  WHERE id = p_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akun pengguna tidak ditemukan.';
  END IF;

  IF v_target.role_code NOT IN ('student', 'supervisor', 'examiner') THEN
    RAISE EXCEPTION 'Reset password dari menu ini hanya berlaku untuk akun Mahasiswa dan Dosen.';
  END IF;

  UPDATE auth.users
  SET
    encrypted_password = crypt(p_new_password, gen_salt('bf')),
    email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
    updated_at = NOW()
  WHERE id = p_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akun autentikasi pengguna tidak ditemukan.';
  END IF;

  SELECT full_name INTO v_actor_name FROM public.profiles WHERE id = auth.uid();

  INSERT INTO public.activity_logs (user_id, actor_name, actor_role, action, entity, entity_id, metadata)
  VALUES (
    auth.uid(),
    COALESCE(v_actor_name, 'Superadmin'),
    'super_admin',
    'admin_password_reset',
    'auth_users',
    p_target_user_id,
    jsonb_build_object(
      'target_name', v_target.full_name,
      'target_role', v_target.role_code,
      'target_identifier', v_target.nim_nip
    )
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'message', 'Password akun berhasil diperbarui.'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_reset_user_password(UUID, TEXT, TEXT) TO authenticated;

-- Admin-only role assignment RPC
CREATE OR REPLACE FUNCTION public.admin_update_user_role(p_target_user_id UUID, p_new_role_code TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role TEXT;
  v_role_id UUID;
  v_actor_name TEXT;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role NOT IN ('super_admin', 'program_admin') THEN
    RAISE EXCEPTION 'Unauthorized: only administrators can change roles';
  END IF;

  IF v_caller_role = 'program_admin' AND p_new_role_code IN ('super_admin', 'program_admin') THEN
    RAISE EXCEPTION 'Unauthorized: Program Admin cannot grant admin roles';
  END IF;

  SELECT id INTO v_role_id FROM public.roles WHERE code = p_new_role_code;
  IF v_role_id IS NULL THEN
    RAISE EXCEPTION 'Invalid role code: %', p_new_role_code;
  END IF;

  UPDATE public.profiles
  SET role_code = p_new_role_code,
      role_id = v_role_id
  WHERE id = p_target_user_id;

  SELECT full_name INTO v_actor_name FROM public.profiles WHERE id = auth.uid();

  INSERT INTO public.activity_logs (user_id, actor_name, actor_role, action, entity, entity_id, metadata)
  VALUES (
    auth.uid(),
    COALESCE(v_actor_name, 'Administrator'),
    v_caller_role,
    'role_updated',
    'profiles',
    p_target_user_id,
    jsonb_build_object('new_role', p_new_role_code)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_user_role(UUID, TEXT) TO authenticated;

-- Immutable activity logging RPC
CREATE OR REPLACE FUNCTION public.log_user_activity(
  p_action TEXT,
  p_entity TEXT,
  p_entity_id UUID DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT;
  v_role TEXT;
BEGIN
  SELECT full_name, role_code INTO v_name, v_role
  FROM public.profiles
  WHERE id = auth.uid();

  INSERT INTO public.activity_logs (user_id, actor_name, actor_role, action, entity, entity_id, metadata)
  VALUES (
    auth.uid(),
    COALESCE(v_name, 'System User'),
    COALESCE(v_role, 'unknown'),
    p_action,
    p_entity,
    p_entity_id,
    COALESCE(p_metadata, '{}'::jsonb)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.log_user_activity(TEXT, TEXT, UUID, JSONB) TO authenticated;

-- Lecturer availability & quota summary RPC (safe for all authenticated roles including students)
CREATE OR REPLACE FUNCTION public.get_lecturer_quota_summary()
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  title_prefix TEXT,
  title_suffix TEXT,
  role_code TEXT,
  program_name TEXT,
  research_field TEXT,
  consultation_schedule TEXT,
  max_quota INTEGER,
  active_count INTEGER,
  available_quota INTEGER,
  is_available BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH active_loads AS (
    SELECT tsup.lecturer_id, COUNT(*)::INTEGER AS cnt
    FROM public.thesis_supervisors tsup
    WHERE tsup.status = 'active'
    GROUP BY tsup.lecturer_id
  )
  SELECT
    p.id,
    p.full_name,
    p.title_prefix,
    p.title_suffix,
    p.role_code,
    prog.name AS program_name,
    p.research_field,
    p.consultation_schedule,
    COALESCE(p.max_supervisee_quota, 10)::INTEGER AS max_quota,
    COALESCE(al.cnt, 0)::INTEGER AS active_count,
    GREATEST(0, COALESCE(p.max_supervisee_quota, 10) - COALESCE(al.cnt, 0))::INTEGER AS available_quota,
    (COALESCE(al.cnt, 0) < COALESCE(p.max_supervisee_quota, 10)) AS is_available
  FROM public.profiles p
  LEFT JOIN public.programs prog ON prog.id = p.program_id
  LEFT JOIN active_loads al ON al.lecturer_id = p.id
  WHERE p.role_code IN ('supervisor', 'examiner')
    AND p.is_active = TRUE
  ORDER BY
    (COALESCE(al.cnt, 0) < COALESCE(p.max_supervisee_quota, 10)) DESC,
    GREATEST(0, COALESCE(p.max_supervisee_quota, 10) - COALESCE(al.cnt, 0)) DESC,
    p.full_name ASC;
$$;

GRANT EXECUTE ON FUNCTION public.get_lecturer_quota_summary() TO authenticated;

-- Exam Schedule Conflict Detection RPC
CREATE OR REPLACE FUNCTION public.check_exam_schedule_conflicts(
  p_exam_date DATE,
  p_start_time TIME,
  p_end_time TIME,
  p_room_name TEXT,
  p_student_id UUID,
  p_lecturer_ids UUID[],
  p_exclude_schedule_id UUID DEFAULT NULL
)
RETURNS TABLE (
  conflict_type TEXT,
  conflict_detail TEXT,
  schedule_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- 1. Room conflict
  RETURN QUERY
  SELECT
    'room_conflict'::TEXT,
    format('Room %s is already booked on %s (%s - %s)', es.room_name, es.exam_date, es.start_time, es.end_time),
    es.id
  FROM public.exam_schedules es
  WHERE es.exam_date = p_exam_date
    AND LOWER(TRIM(es.room_name)) = LOWER(TRIM(p_room_name))
    AND es.status NOT IN ('cancelled')
    AND (p_exclude_schedule_id IS NULL OR es.id <> p_exclude_schedule_id)
    AND (p_start_time < es.end_time AND p_end_time > es.start_time);

  -- 2. Student conflict
  RETURN QUERY
  SELECT
    'student_conflict'::TEXT,
    format('Student already has an exam scheduled on %s (%s - %s)', es.exam_date, es.start_time, es.end_time),
    es.id
  FROM public.exam_schedules es
  WHERE es.exam_date = p_exam_date
    AND es.student_id = p_student_id
    AND es.status NOT IN ('cancelled')
    AND (p_exclude_schedule_id IS NULL OR es.id <> p_exclude_schedule_id)
    AND (p_start_time < es.end_time AND p_end_time > es.start_time);

  -- 3. Lecturer / Examiner conflict
  RETURN QUERY
  SELECT
    'lecturer_conflict'::TEXT,
    format('Lecturer %s already assigned to an overlapping exam (%s - %s)', p.full_name, es.start_time, es.end_time),
    es.id
  FROM public.examiner_assignments ea
  JOIN public.exam_schedules es ON es.id = ea.schedule_id
  JOIN public.profiles p ON p.id = ea.lecturer_id
  WHERE es.exam_date = p_exam_date
    AND ea.lecturer_id = ANY(p_lecturer_ids)
    AND es.status NOT IN ('cancelled')
    AND (p_exclude_schedule_id IS NULL OR es.id <> p_exclude_schedule_id)
    AND (p_start_time < es.end_time AND p_end_time > es.start_time);
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_exam_schedule_conflicts(DATE, TIME, TIME, TEXT, UUID, UUID[], UUID) TO authenticated;

-- Real-Time Asia/Jakarta (WIB, UTC+7) Exam Schedule Auto-Completion Sync
CREATE OR REPLACE FUNCTION public.sync_completed_exam_schedules()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_updated_count INTEGER := 0;
BEGIN
  UPDATE public.exam_schedules es
  SET status = 'completed',
      updated_at = NOW()
  WHERE es.status IN ('scheduled', 'rescheduled', 'ongoing')
    AND ((es.exam_date::text || ' ' || es.end_time::text)::timestamp AT TIME ZONE 'Asia/Jakarta') <= NOW();

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  RETURN v_updated_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.sync_completed_exam_schedules() TO authenticated;

-- Helper: Roman numeral month & clean institutional letter number builder (SK/{FAK}/{INST}/{SEQ}/{ROMAN}/{YEAR})
CREATE OR REPLACE FUNCTION public.build_decree_letter_number(
  p_seq INTEGER,
  p_faculty_code TEXT,
  p_inst_code TEXT,
  p_issued_date DATE
)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_months TEXT[] := ARRAY['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
  v_month_idx INTEGER;
  v_year TEXT;
BEGIN
  v_month_idx := GREATEST(1, LEAST(12, EXTRACT(MONTH FROM COALESCE(p_issued_date, CURRENT_DATE))::INTEGER));
  v_year := TO_CHAR(COALESCE(p_issued_date, CURRENT_DATE), 'YYYY');
  RETURN format(
    'SK/%s/%s/%s/%s/%s',
    COALESCE(NULLIF(UPPER(TRIM(p_faculty_code)), ''), 'FT'),
    COALESCE(NULLIF(UPPER(TRIM(p_inst_code)), ''), 'TAFLOW'),
    LPAD(GREATEST(1, p_seq)::TEXT, 3, '0'),
    v_months[v_month_idx],
    v_year
  );
END;
$$;

-- Read-Only Peek Next Decree Letter Number (NEVER increments or burns a sequence number)
CREATE OR REPLACE FUNCTION public.peek_next_decree_letter_number(
  p_decree_type TEXT,
  p_thesis_id UUID,
  p_issued_date DATE DEFAULT CURRENT_DATE
)
RETURNS TEXT
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_faculty_code TEXT;
  v_inst_code TEXT;
  v_year TEXT;
  v_seq_key TEXT;
  v_last_seq INTEGER := 0;
  v_existing_count INTEGER := 0;
  v_next_seq INTEGER := 1;
  v_candidate TEXT;
BEGIN
  SELECT COALESCE(d.code, sd.code, 'FT')
  INTO v_faculty_code
  FROM public.thesis_submissions ts
  LEFT JOIN public.programs p ON p.id = ts.program_id
  LEFT JOIN public.departments d ON d.id = p.department_id
  LEFT JOIN public.profiles st ON st.id = ts.student_id
  LEFT JOIN public.departments sd ON sd.id = st.department_id
  WHERE ts.id = p_thesis_id
  LIMIT 1;

  SELECT REGEXP_REPLACE(UPPER(COALESCE(cfg.app_name, 'TAFLOW')), '[^A-Z0-9]', '', 'g')
  INTO v_inst_code
  FROM public.system_settings cfg
  ORDER BY cfg.updated_at DESC NULLS LAST
  LIMIT 1;

  v_faculty_code := COALESCE(NULLIF(v_faculty_code, ''), 'FT');
  v_inst_code := COALESCE(NULLIF(LEFT(v_inst_code, 8), ''), 'TAFLOW');
  v_year := TO_CHAR(COALESCE(p_issued_date, CURRENT_DATE), 'YYYY');
  v_seq_key := format('SK:%s:%s', v_faculty_code, v_year);

  SELECT COALESCE(dns.last_seq, 0) INTO v_last_seq
  FROM public.decree_number_sequences dns
  WHERE dns.sequence_key = v_seq_key;

  SELECT COUNT(*)::INTEGER INTO v_existing_count
  FROM public.official_decrees od
  WHERE EXTRACT(YEAR FROM od.issued_date)::TEXT = v_year;

  v_next_seq := GREATEST(COALESCE(v_last_seq, 0), COALESCE(v_existing_count, 0)) + 1;

  LOOP
    v_candidate := public.build_decree_letter_number(v_next_seq, v_faculty_code, v_inst_code, p_issued_date);
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.official_decrees od WHERE od.letter_number = v_candidate
    );
    v_next_seq := v_next_seq + 1;
  END LOOP;

  RETURN v_candidate;
END;
$$;

GRANT EXECUTE ON FUNCTION public.peek_next_decree_letter_number(TEXT, UUID, DATE) TO authenticated;

-- Atomic Official Decree Persistence (locks sequence, stores verification_code & supersedes older active record cleanly)
DROP FUNCTION IF EXISTS public.save_official_decree(
  UUID, UUID, TEXT, TEXT, DATE, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, JSONB, TEXT, TEXT, TEXT, BIGINT
);

CREATE OR REPLACE FUNCTION public.save_official_decree(
  p_thesis_id UUID,
  p_student_id UUID,
  p_decree_type TEXT,
  p_letter_number TEXT,
  p_issued_date DATE,
  p_issued_by UUID,
  p_issuer_name TEXT,
  p_issuer_title TEXT,
  p_issuer_nip TEXT,
  p_institution_name TEXT,
  p_faculty_name TEXT,
  p_program_name TEXT,
  p_version_number INTEGER,
  p_assignment_hash TEXT,
  p_snapshot_data JSONB,
  p_bucket_name TEXT,
  p_file_path TEXT,
  p_file_name TEXT,
  p_file_size BIGINT,
  p_verification_code TEXT DEFAULT NULL
)
RETURNS public.official_decrees
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_is_admin BOOLEAN := public.is_program_admin();
  v_existing_v1 public.official_decrees%ROWTYPE;
  v_inserted public.official_decrees%ROWTYPE;
  v_faculty_code TEXT;
  v_year TEXT;
  v_seq_key TEXT;
  v_parsed_seq INTEGER := 0;
  v_clean_letter TEXT := TRIM(COALESCE(p_letter_number, ''));
  v_clean_verif TEXT := UPPER(TRIM(COALESCE(p_verification_code, '')));
BEGIN
  IF p_decree_type NOT IN ('sk_pembimbing', 'sk_penguji') THEN
    RAISE EXCEPTION 'Tipe Surat Keputusan tidak valid.';
  END IF;

  IF NOT v_is_admin THEN
    IF NOT (
      p_student_id = auth.uid()
      AND p_version_number = 1
      AND public.can_student_bootstrap_decree(p_thesis_id, p_decree_type)
    ) THEN
      RAISE EXCEPTION 'Unauthorized: hanya admin yang dapat menerbitkan ulang Surat Keputusan.';
    END IF;
  END IF;

  v_faculty_code := COALESCE(NULLIF(UPPER(TRIM(p_snapshot_data->>'faculty_code')), ''), 'FT');
  v_year := TO_CHAR(COALESCE(p_issued_date, CURRENT_DATE), 'YYYY');
  v_seq_key := format('SK:%s:%s', v_faculty_code, v_year);

  -- Acquire transaction-scoped advisory locks for both thesis+type and numbering sequence
  PERFORM pg_advisory_xact_lock(hashtext('official_decree_' || p_thesis_id::text || '_' || p_decree_type));
  PERFORM pg_advisory_xact_lock(hashtext('decree_seq_' || v_seq_key));

  -- Idempotency guard for initial automatic issuance (strictly 1 active SK if none issued)
  IF p_version_number = 1 THEN
    SELECT od.* INTO v_existing_v1
    FROM public.official_decrees od
    WHERE od.thesis_id = p_thesis_id
      AND od.decree_type = p_decree_type
      AND od.is_latest = TRUE
    ORDER BY od.version_number DESC
    LIMIT 1;

    IF FOUND THEN
      RETURN v_existing_v1;
    END IF;
  END IF;

  -- Re-check unique letter_number
  IF v_clean_letter = '' OR EXISTS (SELECT 1 FROM public.official_decrees od WHERE od.letter_number = v_clean_letter) THEN
    RAISE EXCEPTION 'LETTER_NUMBER_CONFLICT: Nomor surat % sudah digunakan.', v_clean_letter;
  END IF;

  IF v_clean_verif = '' THEN
    v_clean_verif := UPPER(
      SUBSTRING(REPLACE(p_thesis_id::text, '-', ''), 1, 4) || '-' ||
      CASE WHEN p_decree_type = 'sk_pembimbing' THEN 'PB' ELSE 'PG' END || '-V' ||
      p_version_number::text || '-' ||
      UPPER(encode(gen_random_bytes(3), 'hex'))
    );
  END IF;

  WHILE EXISTS (SELECT 1 FROM public.official_decrees od WHERE od.verification_code = v_clean_verif) LOOP
    v_clean_verif := v_clean_verif || '-' || UPPER(encode(gen_random_bytes(2), 'hex'));
  END LOOP;

  -- Mark prior active decrees as inactive archive (with explicit WHERE clause)
  UPDATE public.official_decrees od
  SET is_latest = FALSE,
      needs_reissue = FALSE,
      updated_at = NOW()
  WHERE od.thesis_id = p_thesis_id
    AND od.decree_type = p_decree_type
    AND od.is_latest = TRUE;

  INSERT INTO public.official_decrees (
    thesis_id, student_id, decree_type, letter_number, issued_date, issued_by,
    issuer_name, issuer_title, issuer_nip, institution_name, faculty_name, program_name,
    version_number, is_latest, needs_reissue, assignment_hash, snapshot_data,
    bucket_name, file_path, file_name, file_size, verification_code
  ) VALUES (
    p_thesis_id, p_student_id, p_decree_type, v_clean_letter, COALESCE(p_issued_date, CURRENT_DATE), p_issued_by,
    p_issuer_name, p_issuer_title, p_issuer_nip, p_institution_name, p_faculty_name, p_program_name,
    p_version_number, TRUE, FALSE, p_assignment_hash, COALESCE(p_snapshot_data, '{}'::jsonb),
    COALESCE(NULLIF(p_bucket_name, ''), 'official-decrees'), p_file_path, p_file_name, COALESCE(p_file_size, 0),
    v_clean_verif
  )
  RETURNING * INTO v_inserted;

  -- Advance sequence counter ONLY after row is committed into official_decrees
  BEGIN
    v_parsed_seq := COALESCE(NULLIF(SPLIT_PART(v_clean_letter, '/', 4), '')::INTEGER, 0);
  EXCEPTION WHEN OTHERS THEN
    v_parsed_seq := 0;
  END;

  INSERT INTO public.decree_number_sequences (sequence_key, last_seq, updated_at)
  VALUES (v_seq_key, GREATEST(1, v_parsed_seq), NOW())
  ON CONFLICT (sequence_key) DO UPDATE
  SET last_seq = GREATEST(public.decree_number_sequences.last_seq + 1, EXCLUDED.last_seq),
      updated_at = NOW();

  RETURN v_inserted;
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_official_decree(
  UUID, UUID, TEXT, TEXT, DATE, UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, TEXT, JSONB, TEXT, TEXT, TEXT, BIGINT, TEXT
) TO authenticated;

-- Register Academic Report Issuance & QR Verification Record Atomically
CREATE OR REPLACE FUNCTION public.register_academic_report_verification(
  p_report_type TEXT,
  p_document_type TEXT,
  p_document_title TEXT,
  p_institution_name TEXT,
  p_faculty_name TEXT DEFAULT NULL,
  p_faculty_code TEXT DEFAULT NULL,
  p_program_name TEXT DEFAULT NULL,
  p_program_code TEXT DEFAULT NULL,
  p_stamp_unit TEXT DEFAULT NULL,
  p_signer_name TEXT DEFAULT NULL,
  p_signer_title TEXT DEFAULT NULL,
  p_signer_nip TEXT DEFAULT NULL,
  p_issued_date DATE DEFAULT CURRENT_DATE,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS public.document_verifications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_caller public.profiles%ROWTYPE;
  v_months TEXT[] := ARRAY['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
  v_issued DATE := COALESCE(p_issued_date, CURRENT_DATE);
  v_month_idx INTEGER;
  v_year TEXT;
  v_unit_code TEXT;
  v_inst_code TEXT;
  v_seq_key TEXT;
  v_last_seq INTEGER := 0;
  v_next_seq INTEGER := 1;
  v_doc_num TEXT;
  v_verif_code TEXT;
  v_inserted public.document_verifications%ROWTYPE;
BEGIN
  IF NOT public.is_program_admin() THEN
    RAISE EXCEPTION 'Unauthorized: hanya Administrator yang dapat menerbitkan laporan akademik resmi.';
  END IF;

  SELECT p.* INTO v_caller FROM public.profiles p WHERE p.id = auth.uid();

  v_month_idx := GREATEST(1, LEAST(12, EXTRACT(MONTH FROM v_issued)::INTEGER));
  v_year := TO_CHAR(v_issued, 'YYYY');
  v_unit_code := COALESCE(
    NULLIF(REGEXP_REPLACE(UPPER(TRIM(COALESCE(p_program_code, ''))), '[^A-Z0-9]', '', 'g'), ''),
    NULLIF(REGEXP_REPLACE(UPPER(TRIM(COALESCE(p_faculty_code, ''))), '[^A-Z0-9]', '', 'g'), ''),
    'AKAD'
  );
  v_inst_code := COALESCE(
    NULLIF(LEFT(REGEXP_REPLACE(UPPER(COALESCE(p_institution_name, 'TAFLOW')), '[^A-Z0-9]', '', 'g'), 8), ''),
    'TAFLOW'
  );
  v_seq_key := format('LAP:%s:%s', v_unit_code, v_year);

  PERFORM pg_advisory_xact_lock(hashtext('report_seq_' || v_seq_key));

  SELECT COALESCE(dns.last_seq, 0) INTO v_last_seq
  FROM public.decree_number_sequences dns
  WHERE dns.sequence_key = v_seq_key;

  v_next_seq := GREATEST(0, COALESCE(v_last_seq, 0)) + 1;

  LOOP
    v_doc_num := format(
      'LAP/%s/%s/%s/%s/%s',
      v_unit_code,
      v_inst_code,
      LPAD(v_next_seq::TEXT, 3, '0'),
      v_months[v_month_idx],
      v_year
    );
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.document_verifications dv WHERE dv.document_number = v_doc_num
    );
    v_next_seq := v_next_seq + 1;
  END LOOP;

  LOOP
    v_verif_code := 'TFR-' || UPPER(encode(gen_random_bytes(5), 'hex'));
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.document_verifications dv WHERE dv.verification_code = v_verif_code
    );
  END LOOP;

  INSERT INTO public.document_verifications (
    document_category, document_number, verification_code, document_type, report_type,
    document_title, institution_name, faculty_name, faculty_code, program_name, program_code,
    stamp_unit, signer_id, signer_name, signer_title, signer_nip, issued_date, issued_by,
    authenticity_status, metadata
  ) VALUES (
    'academic_report',
    v_doc_num,
    v_verif_code,
    COALESCE(NULLIF(TRIM(p_document_type), ''), 'Laporan Akademik TA'),
    p_report_type,
    COALESCE(NULLIF(TRIM(p_document_title), ''), 'Laporan Akademik'),
    COALESCE(NULLIF(TRIM(p_institution_name), ''), 'TAFlow Academic'),
    NULLIF(TRIM(COALESCE(p_faculty_name, '')), ''),
    NULLIF(TRIM(COALESCE(p_faculty_code, '')), ''),
    NULLIF(TRIM(COALESCE(p_program_name, '')), ''),
    NULLIF(TRIM(COALESCE(p_program_code, '')), ''),
    NULLIF(TRIM(COALESCE(p_stamp_unit, '')), ''),
    CASE
      WHEN COALESCE(NULLIF(TRIM(p_signer_name), ''), '') = COALESCE(v_caller.full_name, '') THEN v_caller.id
      ELSE NULL
    END,
    COALESCE(NULLIF(TRIM(p_signer_name), ''), v_caller.full_name, 'Administrator Akademik'),
    COALESCE(NULLIF(TRIM(p_signer_title), ''), 'Administrator Akademik TA FLOW'),
    NULLIF(TRIM(COALESCE(p_signer_nip, '')), ''),
    v_issued,
    auth.uid(),
    'valid',
    COALESCE(p_metadata, '{}'::jsonb)
  )
  RETURNING * INTO v_inserted;

  INSERT INTO public.decree_number_sequences (sequence_key, last_seq, updated_at)
  VALUES (v_seq_key, v_next_seq, NOW())
  ON CONFLICT (sequence_key) DO UPDATE
  SET last_seq = GREATEST(public.decree_number_sequences.last_seq, EXCLUDED.last_seq),
      updated_at = NOW();

  INSERT INTO public.activity_logs (user_id, actor_name, actor_role, action, entity, entity_id, metadata)
  VALUES (
    auth.uid(),
    COALESCE(v_caller.full_name, 'Administrator'),
    COALESCE(v_caller.role_code, 'program_admin'),
    'issue_academic_report_pdf',
    'document_verifications',
    v_inserted.id,
    jsonb_build_object(
      'document_number', v_inserted.document_number,
      'verification_code', v_inserted.verification_code,
      'report_type', p_report_type
    )
  );

  RETURN v_inserted;
END;
$$;

GRANT EXECUTE ON FUNCTION public.register_academic_report_verification(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, DATE, JSONB
) TO authenticated;

-- Public-safe Certificate QR Verification RPC (exposes ONLY fields required to validate authenticity)
CREATE OR REPLACE FUNCTION public.verify_graduation_certificate(p_code TEXT)
RETURNS TABLE (
  certificate_number TEXT,
  certificate_type TEXT,
  student_name TEXT,
  student_nim TEXT,
  program_name TEXT,
  thesis_title TEXT,
  graduation_date DATE,
  issue_date DATE,
  certificate_status TEXT,
  verification_code TEXT,
  version INTEGER,
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT,
  university_name TEXT,
  faculty_name TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    gc.certificate_number,
    gc.certificate_type,
    COALESCE(NULLIF(gc.certificate_metadata->>'student_name', ''), p.full_name) AS student_name,
    COALESCE(NULLIF(gc.certificate_metadata->>'student_nim', ''), p.nim_nip, '-') AS student_nim,
    COALESCE(
      NULLIF(gc.certificate_metadata->>'program_name', ''),
      CONCAT_WS(' ', prog.degree_level, prog.name),
      'Program Studi'
    ) AS program_name,
    COALESCE(NULLIF(gc.certificate_metadata->>'thesis_title', ''), ts.title) AS thesis_title,
    gc.graduation_date,
    gc.issue_date,
    gc.certificate_status,
    gc.verification_code,
    gc.version,
    gc.revoked_at,
    gc.revocation_reason,
    COALESCE(NULLIF(gc.certificate_metadata->>'university_name', ''), 'TAFlow Academic') AS university_name,
    COALESCE(NULLIF(gc.certificate_metadata->>'faculty_name', ''), dept.name, 'Fakultas') AS faculty_name
  FROM public.graduation_certificates gc
  JOIN public.profiles p ON p.id = gc.student_id
  JOIN public.thesis_submissions ts ON ts.id = gc.thesis_submission_id
  LEFT JOIN public.programs prog ON prog.id = COALESCE(ts.program_id, p.program_id)
  LEFT JOIN public.departments dept ON dept.id = COALESCE(prog.department_id, p.department_id)
  WHERE UPPER(TRIM(gc.verification_code)) = UPPER(TRIM(p_code))
     OR UPPER(TRIM(gc.certificate_number)) = UPPER(TRIM(p_code))
  ORDER BY gc.version DESC
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.verify_graduation_certificate(TEXT) TO anon, authenticated;

-- Unified Public-safe Official Document QR Verification RPC (Certificates, SK Pembimbing/Penguji & Academic Reports)
CREATE OR REPLACE FUNCTION public.verify_official_document(p_code TEXT)
RETURNS TABLE (
  document_category TEXT,
  document_number TEXT,
  document_type TEXT,
  document_title TEXT,
  signer_name TEXT,
  signer_title TEXT,
  signer_nip TEXT,
  issued_date DATE,
  authenticity_status TEXT,
  status_detail TEXT,
  verification_code TEXT,
  version_number INTEGER,
  institution_name TEXT,
  faculty_name TEXT,
  program_name TEXT,
  subject_name TEXT,
  subject_nim TEXT,
  extra_info TEXT,
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_clean TEXT := UPPER(TRIM(COALESCE(p_code, '')));
BEGIN
  IF v_clean = '' THEN
    RETURN;
  END IF;

  -- 1. Check Graduation Certificates
  RETURN QUERY
  SELECT
    'certificate'::TEXT,
    gc.certificate_number,
    gc.certificate_type,
    COALESCE(NULLIF(gc.certificate_metadata->>'thesis_title', ''), ts.title) AS document_title,
    COALESCE(NULLIF(gc.certificate_metadata->>'signatory_name', ''), dept.dean_name, 'Pejabat Akademik Berwenang') AS signer_name,
    COALESCE(NULLIF(gc.certificate_metadata->>'signatory_title', ''), 'Dekan ' || COALESCE(dept.name, 'Fakultas Akademik')) AS signer_title,
    NULLIF(
      CASE
        WHEN COALESCE(NULLIF(TRIM(gc.certificate_metadata->>'signatory_nip'), ''), '') <> ''
          THEN TRIM(gc.certificate_metadata->>'signatory_nip')
        WHEN COALESCE(NULLIF(TRIM(gc.certificate_metadata->>'signatory_name'), ''), '') = ''
          OR TRIM(gc.certificate_metadata->>'signatory_name') = TRIM(COALESCE(dept.dean_name, ''))
          THEN TRIM(COALESCE(dept.dean_nip, ''))
        ELSE ''
      END,
      ''
    ) AS signer_nip,
    gc.issue_date,
    CASE
      WHEN gc.certificate_status = 'revoked' THEN 'revoked'
      WHEN NOT gc.is_latest THEN 'superseded'
      ELSE 'valid'
    END AS authenticity_status,
    CASE
      WHEN gc.certificate_status = 'revoked' THEN 'Sertifikat dibatalkan oleh Administrator'
      WHEN NOT gc.is_latest THEN 'Arsip resmi — telah digantikan oleh versi sertifikat terbaru'
      ELSE 'Valid — Dokumen kelulusan resmi terverifikasi'
    END AS status_detail,
    gc.verification_code,
    gc.version,
    COALESCE(NULLIF(gc.certificate_metadata->>'university_name', ''), 'TAFlow Academic'),
    COALESCE(NULLIF(gc.certificate_metadata->>'faculty_name', ''), dept.name, 'Fakultas'),
    COALESCE(NULLIF(gc.certificate_metadata->>'program_name', ''), CONCAT_WS(' ', prog.degree_level, prog.name), 'Program Studi'),
    COALESCE(NULLIF(gc.certificate_metadata->>'student_name', ''), p.full_name),
    COALESCE(NULLIF(gc.certificate_metadata->>'student_nim', ''), p.nim_nip, '-'),
    CASE WHEN gc.graduation_date IS NOT NULL THEN 'Tanggal Kelulusan: ' || TO_CHAR(gc.graduation_date, 'DD-MM-YYYY') ELSE NULL END,
    gc.revoked_at,
    gc.revocation_reason
  FROM public.graduation_certificates gc
  JOIN public.profiles p ON p.id = gc.student_id
  JOIN public.thesis_submissions ts ON ts.id = gc.thesis_submission_id
  LEFT JOIN public.programs prog ON prog.id = COALESCE(ts.program_id, p.program_id)
  LEFT JOIN public.departments dept ON dept.id = COALESCE(prog.department_id, p.department_id)
  WHERE UPPER(TRIM(gc.verification_code)) = v_clean
     OR UPPER(TRIM(gc.certificate_number)) = v_clean
  ORDER BY gc.version DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN;
  END IF;

  -- 2. Check Official Decrees (SK Pembimbing & SK Penguji)
  RETURN QUERY
  SELECT
    od.decree_type::TEXT,
    od.letter_number,
    CASE
      WHEN od.decree_type = 'sk_pembimbing' THEN 'SK Pembimbing Tugas Akhir'
      ELSE 'SK Penguji Sidang Tugas Akhir'
    END::TEXT,
    COALESCE(NULLIF(od.snapshot_data->>'thesis_title', ''), 'Surat Keputusan Akademik') AS document_title,
    od.issuer_name,
    od.issuer_title,
    NULLIF(TRIM(COALESCE(od.issuer_nip, '')), ''),
    od.issued_date,
    CASE WHEN od.is_latest THEN 'valid' ELSE 'superseded' END::TEXT,
    CASE
      WHEN od.is_latest THEN 'Valid — Surat Keputusan resmi aktif dan terverifikasi'
      ELSE 'Arsip resmi — telah digantikan oleh penerbitan ulang SK versi terbaru'
    END::TEXT,
    COALESCE(od.verification_code, od.letter_number),
    od.version_number,
    od.institution_name,
    od.faculty_name,
    od.program_name,
    COALESCE(NULLIF(od.snapshot_data->>'student_name', ''), st.full_name),
    COALESCE(NULLIF(od.snapshot_data->>'student_nim', ''), st.nim_nip, '-'),
    NULLIF(CONCAT_WS(' · ', NULLIF(od.snapshot_data->>'period_name', ''), NULLIF(od.snapshot_data->>'academic_year', '')), ''),
    NULL::TIMESTAMPTZ,
    NULL::TEXT
  FROM public.official_decrees od
  JOIN public.profiles st ON st.id = od.student_id
  WHERE UPPER(TRIM(COALESCE(od.verification_code, ''))) = v_clean
     OR UPPER(TRIM(od.letter_number)) = v_clean
  ORDER BY od.version_number DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN;
  END IF;

  -- 3. Check Academic Reports & Registered Official Verifications
  RETURN QUERY
  SELECT
    dv.document_category,
    dv.document_number,
    dv.document_type,
    dv.document_title,
    dv.signer_name,
    dv.signer_title,
    NULLIF(TRIM(COALESCE(dv.signer_nip, '')), ''),
    dv.issued_date,
    dv.authenticity_status,
    CASE
      WHEN dv.authenticity_status = 'revoked' THEN 'Dokumen dinyatakan tidak berlaku oleh Administrator'
      WHEN dv.authenticity_status = 'superseded' THEN 'Arsip resmi — telah digantikan oleh versi laporan terbaru'
      ELSE 'Valid — Dokumen laporan akademik resmi terverifikasi'
    END::TEXT,
    dv.verification_code,
    1::INTEGER,
    dv.institution_name,
    COALESCE(dv.faculty_name, 'Fakultas Akademik'),
    COALESCE(dv.program_name, 'Semua Program Studi'),
    NULLIF(COALESCE(dv.metadata->>'period_label', ''), ''),
    NULLIF(COALESCE(dv.metadata->>'date_range_label', ''), ''),
    NULLIF(
      CONCAT_WS(' · ',
        CASE WHEN dv.stamp_unit IS NOT NULL THEN 'Unit Stempel: ' || dv.stamp_unit ELSE NULL END,
        CASE WHEN (dv.metadata->>'row_count') IS NOT NULL THEN (dv.metadata->>'row_count') || ' data terekam' ELSE NULL END
      ),
      ''
    ),
    dv.revoked_at,
    dv.revocation_reason
  FROM public.document_verifications dv
  WHERE UPPER(TRIM(dv.verification_code)) = v_clean
     OR UPPER(TRIM(dv.document_number)) = v_clean
  ORDER BY dv.created_at DESC
  LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_official_document(TEXT) TO anon, authenticated;

-- Admin-only Certificate Template & Signatory Settings RPC
CREATE OR REPLACE FUNCTION public.save_certificate_config(p_config JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role TEXT;
  v_settings_id UUID;
  v_updated JSONB;
BEGIN
  v_caller_role := public.current_user_role();
  IF v_caller_role NOT IN ('super_admin', 'program_admin') THEN
    RAISE EXCEPTION 'Unauthorized: hanya administrator yang dapat mengubah pengaturan sertifikat.';
  END IF;

  SELECT id INTO v_settings_id
  FROM public.system_settings
  ORDER BY updated_at DESC NULLS LAST
  LIMIT 1;

  IF v_settings_id IS NULL THEN
    INSERT INTO public.system_settings (certificate_config, updated_by)
    VALUES (COALESCE(p_config, '{}'::jsonb), auth.uid())
    RETURNING certificate_config INTO v_updated;
  ELSE
    UPDATE public.system_settings
    SET certificate_config = COALESCE(certificate_config, '{}'::jsonb) || COALESCE(p_config, '{}'::jsonb),
        updated_by = auth.uid()
    WHERE id = v_settings_id
    RETURNING certificate_config INTO v_updated;
  END IF;

  RETURN v_updated;
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_certificate_config(JSONB) TO authenticated;

-- ============================================================================
-- SECTION 5B: DEFENSE CHECKLIST EVALUATION, VALIDATION & SUPERADMIN NOTIFICATIONS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_student_defense_checklist(
  p_thesis_id UUID,
  p_student_id UUID DEFAULT NULL
)
RETURNS TABLE (
  requirement_id UUID,
  title TEXT,
  description TEXT,
  requirement_type TEXT,
  rule_key TEXT,
  rule_value TEXT,
  is_required BOOLEAN,
  sort_order INTEGER,
  evaluation_mode TEXT,
  status TEXT,
  detail_text TEXT,
  student_note TEXT,
  verifier_notes TEXT,
  verifier_role TEXT,
  verified_at TIMESTAMPTZ,
  requested_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_thesis public.thesis_submissions%ROWTYPE;
  v_student_id UUID;
  v_profile public.profiles%ROWTYPE;
  v_program public.programs%ROWTYPE;
  v_settings public.system_settings%ROWTYPE;
  v_req RECORD;
  v_manual public.defense_requirement_statuses%ROWTYPE;
  v_confirmed_ch INTEGER;
  v_needs_rev_ch INTEGER;
  v_waiting_ch INTEGER;
  v_target_ch INTEGER;
  v_completed_sess INTEGER;
  v_pending_sess INTEGER;
  v_target_sess INTEGER;
  v_target_sks INTEGER;
  v_target_gpa NUMERIC;
  v_def_reg public.defense_registrations%ROWTYPE;
  v_has_sec_sup BOOLEAN;
  v_plag_status TEXT;
  v_eval_mode TEXT;
  v_status TEXT;
  v_detail TEXT;
BEGIN
  SELECT t.* INTO v_thesis FROM public.thesis_submissions t WHERE t.id = p_thesis_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_student_id := COALESCE(p_student_id, v_thesis.student_id);

  IF auth.uid() IS NOT NULL
     AND auth.uid() <> v_student_id
     AND NOT public.is_program_admin()
     AND NOT public.is_assigned_supervisor(p_thesis_id)
     AND NOT public.is_assigned_examiner(p_thesis_id) THEN
    RAISE EXCEPTION 'Unauthorized: tidak memiliki akses ke checklist mahasiswa ini.';
  END IF;

  SELECT p.* INTO v_profile FROM public.profiles p WHERE p.id = v_student_id;
  SELECT pr.* INTO v_program FROM public.programs pr WHERE pr.id = COALESCE(v_thesis.program_id, v_profile.program_id);
  SELECT cfg.* INTO v_settings FROM public.system_settings cfg ORDER BY cfg.updated_at DESC NULLS LAST LIMIT 1;

  SELECT COUNT(*) FILTER (WHERE tp.status IN ('confirmed', 'approved')),
         COUNT(*) FILTER (WHERE tp.status = 'needs_revision'),
         COUNT(*) FILTER (WHERE tp.status IN ('waiting_review', 'waiting_confirmation'))
  INTO v_confirmed_ch, v_needs_rev_ch, v_waiting_ch
  FROM public.thesis_progress tp
  WHERE tp.thesis_id = p_thesis_id;

  SELECT COUNT(*) FILTER (WHERE ss.status = 'completed'),
         COUNT(*) FILTER (WHERE ss.status IN ('requested', 'scheduled', 'rescheduled'))
  INTO v_completed_sess, v_pending_sess
  FROM public.supervision_sessions ss
  WHERE ss.thesis_id = p_thesis_id;

  SELECT dr.* INTO v_def_reg
  FROM public.defense_registrations dr
  WHERE dr.thesis_id = p_thesis_id
  ORDER BY dr.created_at DESC
  LIMIT 1;

  SELECT EXISTS (
    SELECT 1 FROM public.thesis_supervisors tsup
    WHERE tsup.thesis_id = p_thesis_id
      AND tsup.supervisor_role = 'secondary'
      AND tsup.status = 'active'
  ) INTO v_has_sec_sup;

  SELECT pc.status INTO v_plag_status
  FROM public.plagiarism_checks pc
  WHERE pc.thesis_id = p_thesis_id
  ORDER BY pc.created_at DESC
  LIMIT 1;

  FOR v_req IN
    SELECT sr.*
    FROM public.submission_requirements sr
    WHERE sr.stage = 'defense_registration'
      AND sr.is_active = TRUE
      AND (sr.program_id IS NULL OR sr.program_id = COALESCE(v_thesis.program_id, v_profile.program_id))
    ORDER BY sr.sort_order ASC, sr.created_at ASC
  LOOP
    SELECT drs.* INTO v_manual
    FROM public.defense_requirement_statuses drs
    WHERE drs.thesis_id = p_thesis_id
      AND drs.requirement_id = v_req.id
    LIMIT 1;

    v_eval_mode := 'verification';
    v_status := COALESCE(v_manual.status, 'belum_terpenuhi');
    v_detail := NULL;

    IF v_req.rule_key = 'chapters_approved' THEN
      v_eval_mode := 'system';
      v_target_ch := COALESCE(NULLIF(TRIM(v_req.rule_value), '')::INTEGER, 5);
      IF v_manual.status IN ('perlu_revisi', 'belum_terpenuhi') AND v_manual.verified_at IS NOT NULL THEN
        v_status := v_manual.status;
      ELSIF v_confirmed_ch >= v_target_ch THEN
        v_status := 'terpenuhi';
      ELSIF v_needs_rev_ch > 0 THEN
        v_status := 'perlu_revisi';
      ELSIF v_waiting_ch > 0 THEN
        v_status := 'menunggu_verifikasi';
      ELSE
        v_status := 'belum_terpenuhi';
      END IF;
      v_detail := format('%s/%s Bab dikonfirmasi pembimbing', v_confirmed_ch, v_target_ch);

    ELSIF v_req.rule_key = 'min_guidance' THEN
      v_eval_mode := 'system';
      v_target_sess := COALESCE(NULLIF(TRIM(v_req.rule_value), '')::INTEGER, v_program.min_guidance_sessions, 8);
      IF v_manual.status IN ('perlu_revisi', 'belum_terpenuhi') AND v_manual.verified_at IS NOT NULL THEN
        v_status := v_manual.status;
      ELSIF v_completed_sess >= v_target_sess THEN
        v_status := 'terpenuhi';
      ELSIF (v_completed_sess + v_pending_sess) >= v_target_sess THEN
        v_status := 'menunggu_verifikasi';
      ELSE
        v_status := 'belum_terpenuhi';
      END IF;
      v_detail := format('%s/%s sesi bimbingan selesai', v_completed_sess, v_target_sess);

    ELSIF v_req.rule_key = 'min_sks' THEN
      v_eval_mode := 'system';
      v_target_sks := COALESCE(NULLIF(TRIM(v_req.rule_value), '')::INTEGER, v_program.min_sks, v_settings.default_min_sks, 110);
      IF v_manual.status IN ('perlu_revisi', 'belum_terpenuhi') AND v_manual.verified_at IS NOT NULL THEN
        v_status := v_manual.status;
      ELSIF COALESCE(v_profile.completed_sks, 0) >= v_target_sks THEN
        v_status := 'terpenuhi';
      ELSE
        v_status := 'belum_terpenuhi';
      END IF;
      v_detail := format('%s/%s SKS lulus tercatat', COALESCE(v_profile.completed_sks, 0), v_target_sks);

    ELSIF v_req.rule_key = 'min_gpa' THEN
      v_eval_mode := 'system';
      v_target_gpa := COALESCE(NULLIF(TRIM(v_req.rule_value), '')::NUMERIC, v_program.min_gpa, v_settings.default_min_gpa, 2.75);
      IF v_manual.status IN ('perlu_revisi', 'belum_terpenuhi') AND v_manual.verified_at IS NOT NULL THEN
        v_status := v_manual.status;
      ELSIF COALESCE(v_profile.gpa, 0) >= v_target_gpa THEN
        v_status := 'terpenuhi';
      ELSE
        v_status := 'belum_terpenuhi';
      END IF;
      v_detail := format('IPK %s (minimal %s)', TO_CHAR(COALESCE(v_profile.gpa, 0), 'FM990.00'), TO_CHAR(v_target_gpa, 'FM990.00'));

    ELSIF v_req.rule_key = 'supervisor_approval' THEN
      v_eval_mode := 'system';
      IF v_manual.status IN ('perlu_revisi', 'belum_terpenuhi') AND v_manual.verified_at IS NOT NULL THEN
        v_status := v_manual.status;
      ELSIF COALESCE(v_def_reg.supervisor_1_approved, FALSE)
            AND (NOT v_has_sec_sup OR COALESCE(v_def_reg.supervisor_2_approved, FALSE)) THEN
        v_status := 'terpenuhi';
      ELSE
        v_status := 'belum_terpenuhi';
      END IF;
      v_detail := CASE
        WHEN v_status = 'terpenuhi' THEN 'Seluruh pembimbing aktif telah memberikan ACC Ujian TA'
        WHEN COALESCE(v_def_reg.supervisor_1_approved, FALSE) AND v_has_sec_sup THEN 'Pembimbing 1 sudah ACC, menunggu ACC Pembimbing 2'
        ELSE 'Menunggu ACC Ujian TA dari dosen pembimbing'
      END;

    ELSIF v_req.rule_key = 'plagiarism_approved' THEN
      v_eval_mode := 'system';
      IF v_manual.status IN ('perlu_revisi', 'belum_terpenuhi') AND v_manual.verified_at IS NOT NULL THEN
        v_status := v_manual.status;
      ELSIF v_plag_status = 'approved' THEN
        v_status := 'terpenuhi';
      ELSIF v_plag_status = 'pending_verification' THEN
        v_status := 'menunggu_verifikasi';
      ELSIF v_plag_status IN ('revision_required', 'rejected') THEN
        v_status := 'perlu_revisi';
      ELSE
        v_status := 'belum_terpenuhi';
      END IF;
      v_detail := COALESCE('Status plagiasi: ' || v_plag_status, 'Belum ada pengajuan plagiasi');
    END IF;

    requirement_id := v_req.id;
    title := v_req.title;
    description := v_req.description;
    requirement_type := v_req.requirement_type;
    rule_key := v_req.rule_key;
    rule_value := v_req.rule_value;
    is_required := v_req.is_required;
    sort_order := v_req.sort_order;
    evaluation_mode := v_eval_mode;
    status := v_status;
    detail_text := v_detail;
    student_note := v_manual.student_note;
    verifier_notes := v_manual.verifier_notes;
    verifier_role := v_manual.verifier_role;
    verified_at := v_manual.verified_at;
    requested_at := v_manual.requested_at;
    RETURN NEXT;
  END LOOP;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_student_defense_checklist(UUID, UUID) TO authenticated;

-- Computes strict upload eligibility from all active REQUIRED defense_registration checklist items
CREATE OR REPLACE FUNCTION public.is_defense_upload_eligible(
  p_thesis_id UUID,
  p_student_id UUID DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_thesis public.thesis_submissions%ROWTYPE;
BEGIN
  IF p_thesis_id IS NULL THEN
    RETURN FALSE;
  END IF;

  SELECT t.* INTO v_thesis FROM public.thesis_submissions t WHERE t.id = p_thesis_id;
  IF NOT FOUND OR v_thesis.status <> 'approved' THEN
    RETURN FALSE;
  END IF;

  RETURN NOT EXISTS (
    SELECT 1
    FROM public.get_student_defense_checklist(p_thesis_id, COALESCE(p_student_id, v_thesis.student_id)) c
    WHERE c.is_required = TRUE
      AND c.status <> 'terpenuhi'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_defense_upload_eligible(UUID, UUID) TO authenticated;

-- Student submits a verification request for a manual/administrative checklist item (CANNOT mark terpenuhi)
CREATE OR REPLACE FUNCTION public.request_defense_requirement_check(
  p_thesis_id UUID,
  p_requirement_id UUID,
  p_note TEXT DEFAULT NULL,
  p_document_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_thesis public.thesis_submissions%ROWTYPE;
  v_req public.submission_requirements%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_prev_status TEXT;
  v_row public.defense_requirement_statuses%ROWTYPE;
BEGIN
  SELECT t.* INTO v_thesis FROM public.thesis_submissions t WHERE t.id = p_thesis_id;
  IF NOT FOUND OR v_thesis.student_id <> auth.uid() THEN
    RAISE EXCEPTION 'Unauthorized: hanya mahasiswa pemilik tugas akhir yang dapat mengajukan verifikasi persyaratan.';
  END IF;

  SELECT sr.* INTO v_req
  FROM public.submission_requirements sr
  WHERE sr.id = p_requirement_id
    AND sr.stage = 'defense_registration'
    AND sr.is_active = TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Persyaratan ujian tugas akhir tidak ditemukan atau tidak aktif.';
  END IF;

  IF v_req.rule_key IN ('chapters_approved', 'min_guidance', 'min_sks', 'min_gpa', 'supervisor_approval', 'plagiarism_approved') THEN
    RAISE EXCEPTION 'Persyaratan sistem ini diperbarui otomatis oleh alur akademik dan tidak dapat diajukan manual.';
  END IF;

  SELECT p.* INTO v_profile FROM public.profiles p WHERE p.id = auth.uid();

  SELECT drs.status INTO v_prev_status
  FROM public.defense_requirement_statuses drs
  WHERE drs.thesis_id = p_thesis_id AND drs.requirement_id = p_requirement_id;

  INSERT INTO public.defense_requirement_statuses (
    thesis_id, student_id, requirement_id, status, student_note, evidence_document_id, requested_at
  ) VALUES (
    p_thesis_id, auth.uid(), p_requirement_id, 'menunggu_verifikasi',
    NULLIF(TRIM(COALESCE(p_note, '')), ''), p_document_id, NOW()
  )
  ON CONFLICT (thesis_id, requirement_id) DO UPDATE SET
    status = 'menunggu_verifikasi',
    student_note = COALESCE(NULLIF(TRIM(COALESCE(p_note, '')), ''), public.defense_requirement_statuses.student_note),
    evidence_document_id = COALESCE(p_document_id, public.defense_requirement_statuses.evidence_document_id),
    verifier_notes = CASE WHEN public.defense_requirement_statuses.status = 'perlu_revisi' THEN public.defense_requirement_statuses.verifier_notes ELSE NULL END,
    requested_at = NOW()
  RETURNING * INTO v_row;

  INSERT INTO public.defense_checklist_logs (
    checklist_id, thesis_id, student_id, requirement_id, previous_status, new_status,
    changed_by, changed_by_name, changed_by_role, notes
  ) VALUES (
    v_row.id, p_thesis_id, auth.uid(), p_requirement_id, COALESCE(v_prev_status, 'belum_terpenuhi'), 'menunggu_verifikasi',
    auth.uid(), COALESCE(v_profile.full_name, 'Mahasiswa'), COALESCE(v_profile.role_code, 'student'),
    NULLIF(TRIM(COALESCE(p_note, '')), '')
  );

  RETURN jsonb_build_object(
    'id', v_row.id,
    'status', v_row.status,
    'eligible', public.is_defense_upload_eligible(p_thesis_id, auth.uid())
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_defense_requirement_check(UUID, UUID, TEXT, UUID) TO authenticated;

-- Authorized verifier (Admin / Superadmin / Assigned Supervisor) updates requirement status + audit log
CREATE OR REPLACE FUNCTION public.verify_defense_requirement(
  p_thesis_id UUID,
  p_student_id UUID,
  p_requirement_id UUID,
  p_status TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller public.profiles%ROWTYPE;
  v_req public.submission_requirements%ROWTYPE;
  v_prev_status TEXT;
  v_row public.defense_requirement_statuses%ROWTYPE;
  v_clean_notes TEXT := NULLIF(TRIM(COALESCE(p_notes, '')), '');
  v_eligible BOOLEAN;
BEGIN
  SELECT p.* INTO v_caller FROM public.profiles p WHERE p.id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unauthorized: pengguna tidak ditemukan.';
  END IF;

  IF v_caller.role_code NOT IN ('super_admin', 'program_admin') AND NOT public.is_assigned_supervisor(p_thesis_id) THEN
    RAISE EXCEPTION 'Unauthorized: hanya Administrator atau Dosen Pembimbing terkait yang berwenang memverifikasi persyaratan ujian.';
  END IF;

  IF p_status NOT IN ('belum_terpenuhi', 'menunggu_verifikasi', 'perlu_revisi', 'terpenuhi') THEN
    RAISE EXCEPTION 'Status verifikasi tidak valid: %', p_status;
  END IF;

  IF p_status = 'perlu_revisi' AND v_clean_notes IS NULL THEN
    RAISE EXCEPTION 'Catatan perbaikan wajib diisi saat menandai persyaratan Perlu Revisi.';
  END IF;

  SELECT sr.* INTO v_req FROM public.submission_requirements sr WHERE sr.id = p_requirement_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Persyaratan tidak ditemukan.';
  END IF;

  SELECT drs.status INTO v_prev_status
  FROM public.defense_requirement_statuses drs
  WHERE drs.thesis_id = p_thesis_id AND drs.requirement_id = p_requirement_id;

  INSERT INTO public.defense_requirement_statuses (
    thesis_id, student_id, requirement_id, status, verifier_id, verifier_role, verifier_notes, verified_at
  ) VALUES (
    p_thesis_id, p_student_id, p_requirement_id, p_status,
    v_caller.id, v_caller.role_code, v_clean_notes, NOW()
  )
  ON CONFLICT (thesis_id, requirement_id) DO UPDATE SET
    status = EXCLUDED.status,
    verifier_id = EXCLUDED.verifier_id,
    verifier_role = EXCLUDED.verifier_role,
    verifier_notes = EXCLUDED.verifier_notes,
    verified_at = NOW()
  RETURNING * INTO v_row;

  INSERT INTO public.defense_checklist_logs (
    checklist_id, thesis_id, student_id, requirement_id, previous_status, new_status,
    changed_by, changed_by_name, changed_by_role, notes
  ) VALUES (
    v_row.id, p_thesis_id, p_student_id, p_requirement_id, COALESCE(v_prev_status, 'belum_terpenuhi'), p_status,
    v_caller.id, v_caller.full_name, v_caller.role_code, v_clean_notes
  );

  -- Notify student directly about checklist status update
  INSERT INTO public.notifications (
    user_id, title, message, category, entity_type, entity_id,
    actor_id, actor_name, actor_role, source_category, target_page
  ) VALUES (
    p_student_id,
    CASE p_status
      WHEN 'terpenuhi' THEN 'Persyaratan Ujian Terpenuhi: ' || v_req.title
      WHEN 'perlu_revisi' THEN 'Persyaratan Ujian Perlu Revisi: ' || v_req.title
      ELSE 'Status Persyaratan Ujian Diperbarui: ' || v_req.title
    END,
    COALESCE(v_clean_notes, v_caller.full_name || ' memperbarui status checklist "' || v_req.title || '" menjadi ' || REPLACE(p_status, '_', ' ') || '.'),
    'defense',
    'defense_requirement_statuses',
    v_row.id,
    v_caller.id,
    v_caller.full_name,
    v_caller.role_code,
    CASE v_caller.role_code
      WHEN 'supervisor' THEN 'dosen_pembimbing'
      WHEN 'examiner' THEN 'dosen_penguji'
      ELSE 'sistem'
    END,
    'defense'
  );

  v_eligible := public.is_defense_upload_eligible(p_thesis_id, p_student_id);

  RETURN jsonb_build_object(
    'id', v_row.id,
    'status', v_row.status,
    'eligible', v_eligible
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_defense_requirement(UUID, UUID, UUID, TEXT, TEXT) TO authenticated;

-- Backend guard: prevent uploading full_thesis / defense_document when checklist is incomplete
CREATE OR REPLACE FUNCTION public.enforce_defense_upload_checklist()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.category IN ('full_thesis', 'defense_document') THEN
    IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role') AND NOT public.is_program_admin() THEN
      IF NEW.thesis_id IS NULL OR NOT public.is_defense_upload_eligible(NEW.thesis_id, NEW.student_id) THEN
        RAISE EXCEPTION 'Fitur unggah berkas sidang akhir belum tersedia. Silakan lengkapi seluruh Checklist Persyaratan Ujian Tugas Akhir terlebih dahulu.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_defense_upload_checklist ON public.thesis_documents;
CREATE TRIGGER trg_enforce_defense_upload_checklist
  BEFORE INSERT ON public.thesis_documents
  FOR EACH ROW EXECUTE FUNCTION public.enforce_defense_upload_checklist();

-- Backend guard: prevent submitting defense_registrations or forging supervisor/admin fields
CREATE OR REPLACE FUNCTION public.enforce_defense_registration_checklist()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role') AND NOT public.is_program_admin() THEN
    -- Prevent students from approving their own registration or forging supervisor flags
    IF auth.uid() = NEW.student_id THEN
      IF NEW.status NOT IN ('draft', 'submitted') THEN
        RAISE EXCEPTION 'Unauthorized: mahasiswa hanya dapat menyimpan draft atau mengirim pendaftaran ujian TA.';
      END IF;
      IF TG_OP = 'INSERT' THEN
        NEW.supervisor_1_approved := FALSE;
        NEW.supervisor_2_approved := FALSE;
      ELSE
        NEW.supervisor_1_approved := OLD.supervisor_1_approved;
        NEW.supervisor_2_approved := OLD.supervisor_2_approved;
      END IF;
    END IF;

    IF NEW.status IN ('submitted', 'verification', 'approved', 'scheduled', 'completed') THEN
      IF NOT public.is_defense_upload_eligible(NEW.thesis_id, NEW.student_id) THEN
        RAISE EXCEPTION 'Fitur unggah berkas sidang akhir belum tersedia. Silakan lengkapi seluruh Checklist Persyaratan Ujian Tugas Akhir terlebih dahulu.';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_defense_registration_checklist ON public.defense_registrations;
CREATE TRIGGER trg_enforce_defense_registration_checklist
  BEFORE INSERT OR UPDATE ON public.defense_registrations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_defense_registration_checklist();

-- Unified helper: send notification to all active Superadmins without duplicates or self-spam
CREATE OR REPLACE FUNCTION public.notify_superadmins(
  p_actor_id UUID,
  p_actor_name TEXT,
  p_actor_role TEXT,
  p_source_category TEXT,
  p_title TEXT,
  p_message TEXT,
  p_category TEXT,
  p_entity_type TEXT,
  p_entity_id UUID,
  p_target_page TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin RECORD;
  v_resolved_name TEXT := NULLIF(TRIM(COALESCE(p_actor_name, '')), '');
  v_resolved_role TEXT := NULLIF(TRIM(COALESCE(p_actor_role, '')), '');
  v_cat TEXT := CASE
    WHEN p_source_category IN ('mahasiswa', 'dosen_pembimbing', 'dosen_penguji', 'sistem') THEN p_source_category
    ELSE 'sistem'
  END;
BEGIN
  IF p_actor_id IS NOT NULL AND (v_resolved_name IS NULL OR v_resolved_role IS NULL) THEN
    SELECT full_name, role_code INTO v_resolved_name, v_resolved_role
    FROM public.profiles
    WHERE id = p_actor_id;
  END IF;

  FOR v_admin IN
    SELECT id FROM public.profiles
    WHERE role_code = 'super_admin' AND is_active = TRUE
  LOOP
    IF p_actor_id IS NOT NULL AND v_admin.id = p_actor_id AND v_resolved_role = 'super_admin' THEN
      CONTINUE;
    END IF;

    INSERT INTO public.notifications (
      user_id, title, message, category, entity_type, entity_id,
      actor_id, actor_name, actor_role, source_category, target_page
    ) VALUES (
      v_admin.id,
      p_title,
      p_message,
      COALESCE(p_category, 'general'),
      p_entity_type,
      p_entity_id,
      p_actor_id,
      COALESCE(v_resolved_name, 'Pengguna Sistem'),
      COALESCE(v_resolved_role, 'student'),
      v_cat,
      p_target_page
    );
  END LOOP;
END;
$$;

-- RPC for Examiner document views so Superadmin gets notified when Examiner inspects student documents
CREATE OR REPLACE FUNCTION public.log_examiner_document_view(
  p_thesis_id UUID,
  p_document_id UUID,
  p_document_title TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_examiner public.profiles%ROWTYPE;
  v_student_name TEXT;
  v_doc_title TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN;
  END IF;

  SELECT * INTO v_examiner FROM public.profiles WHERE id = auth.uid();
  IF NOT FOUND OR v_examiner.role_code NOT IN ('examiner', 'supervisor') THEN
    RETURN;
  END IF;

  IF NOT public.is_assigned_examiner(p_thesis_id) THEN
    RETURN;
  END IF;

  SELECT p.full_name INTO v_student_name
  FROM public.thesis_submissions ts
  JOIN public.profiles p ON p.id = ts.student_id
  WHERE ts.id = p_thesis_id;

  SELECT COALESCE(NULLIF(TRIM(p_document_title), ''), td.title, 'Naskah Tugas Akhir')
  INTO v_doc_title
  FROM public.thesis_documents td
  WHERE td.id = p_document_id;

  INSERT INTO public.activity_logs (user_id, actor_name, actor_role, action, entity, entity_id, metadata)
  VALUES (
    v_examiner.id,
    v_examiner.full_name,
    v_examiner.role_code,
    'examiner_view_document',
    'thesis_documents',
    p_document_id,
    jsonb_build_object('thesis_id', p_thesis_id, 'document_title', COALESCE(v_doc_title, p_document_title))
  );

  PERFORM public.notify_superadmins(
    v_examiner.id,
    v_examiner.full_name,
    v_examiner.role_code,
    'dosen_penguji',
    'Penguji Membuka Dokumen Mahasiswa',
    format('%s membuka "%s" milik mahasiswa %s.', v_examiner.full_name, COALESCE(v_doc_title, 'Naskah TA'), COALESCE(v_student_name, 'Mahasiswa')),
    'examination',
    'thesis_documents',
    p_document_id,
    'examiners'
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.log_examiner_document_view(UUID, UUID, TEXT) TO authenticated;

-- RPC for assigned examiners / admins to submit or update exam scores atomically without RLS edge-case failures
CREATE OR REPLACE FUNCTION public.submit_exam_score(
  p_schedule_id UUID,
  p_thesis_id UUID,
  p_presentation_score NUMERIC,
  p_substance_score NUMERIC,
  p_methodology_score NUMERIC,
  p_results_score NUMERIC,
  p_mastery_score NUMERIC,
  p_revision_score NUMERIC,
  p_weighted_total NUMERIC,
  p_evaluation_notes TEXT DEFAULT NULL,
  p_revision_notes TEXT DEFAULT NULL,
  p_approval_status TEXT DEFAULT 'approved',
  p_assignment_id UUID DEFAULT NULL
)
RETURNS public.exam_scores
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_caller public.profiles%ROWTYPE;
  v_assignment public.examiner_assignments%ROWTYPE;
  v_student_id UUID;
  v_saved public.exam_scores%ROWTYPE;
  v_clean_approval TEXT := CASE WHEN p_approval_status = 'revision_required' THEN 'revision_required' ELSE 'approved' END;
  v_eval_notes TEXT := NULLIF(TRIM(COALESCE(p_evaluation_notes, '')), '');
  v_rev_notes TEXT := NULLIF(TRIM(COALESCE(p_revision_notes, '')), '');
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk menyimpan nilai ujian.';
  END IF;

  SELECT * INTO v_caller FROM public.profiles WHERE id = v_caller_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil penilai tidak ditemukan.';
  END IF;

  IF v_caller.role_code = 'supervisor' THEN
    RAISE EXCEPTION 'Dosen Pembimbing tidak diperkenankan menginput nilai ujian akademik.';
  END IF;

  SELECT * INTO v_assignment
  FROM public.examiner_assignments
  WHERE schedule_id = p_schedule_id
    AND thesis_id = p_thesis_id
    AND lecturer_id = v_caller_id
    AND examiner_role IN ('chair', 'examiner_1', 'examiner_2')
  LIMIT 1;

  IF NOT FOUND AND v_caller.role_code NOT IN ('super_admin', 'program_admin') THEN
    RAISE EXCEPTION 'Anda tidak terdaftar sebagai Dosen Penguji yang berwenang untuk jadwal ujian ini.';
  END IF;

  IF p_presentation_score < 0 OR p_presentation_score > 100
     OR p_substance_score < 0 OR p_substance_score > 100
     OR p_methodology_score < 0 OR p_methodology_score > 100
     OR p_results_score < 0 OR p_results_score > 100
     OR p_mastery_score < 0 OR p_mastery_score > 100
     OR p_revision_score < 0 OR p_revision_score > 100
     OR p_weighted_total < 0 OR p_weighted_total > 100 THEN
    RAISE EXCEPTION 'Seluruh komponen nilai harus berada di rentang 0 sampai 100.';
  END IF;

  INSERT INTO public.exam_scores (
    schedule_id,
    thesis_id,
    examiner_id,
    presentation_score,
    substance_score,
    methodology_score,
    results_score,
    mastery_score,
    revision_score,
    weighted_total,
    evaluation_notes,
    revision_notes,
    is_finalized
  )
  VALUES (
    p_schedule_id,
    p_thesis_id,
    v_caller_id,
    p_presentation_score,
    p_substance_score,
    p_methodology_score,
    p_results_score,
    p_mastery_score,
    p_revision_score,
    p_weighted_total,
    v_eval_notes,
    v_rev_notes,
    TRUE
  )
  ON CONFLICT (schedule_id, examiner_id) DO UPDATE
  SET
    thesis_id = EXCLUDED.thesis_id,
    presentation_score = EXCLUDED.presentation_score,
    substance_score = EXCLUDED.substance_score,
    methodology_score = EXCLUDED.methodology_score,
    results_score = EXCLUDED.results_score,
    mastery_score = EXCLUDED.mastery_score,
    revision_score = EXCLUDED.revision_score,
    weighted_total = EXCLUDED.weighted_total,
    evaluation_notes = EXCLUDED.evaluation_notes,
    revision_notes = EXCLUDED.revision_notes,
    is_finalized = TRUE,
    updated_at = NOW()
  RETURNING * INTO v_saved;

  IF p_assignment_id IS NOT NULL THEN
    UPDATE public.examiner_assignments
    SET approval_status = v_clean_approval,
        revision_notes = v_rev_notes
    WHERE id = p_assignment_id
      AND lecturer_id = v_caller_id;
  ELSIF v_assignment.id IS NOT NULL THEN
    UPDATE public.examiner_assignments
    SET approval_status = v_clean_approval,
        revision_notes = v_rev_notes
    WHERE id = v_assignment.id;
  END IF;

  IF v_clean_approval = 'revision_required' THEN
    SELECT student_id INTO v_student_id
    FROM public.thesis_submissions
    WHERE id = p_thesis_id;

    IF v_student_id IS NOT NULL THEN
      INSERT INTO public.thesis_revisions (
        thesis_id,
        student_id,
        schedule_id,
        status,
        examiner_notes,
        reviewed_by,
        reviewed_at
      )
      VALUES (
        p_thesis_id,
        v_student_id,
        p_schedule_id,
        'needs_revision',
        COALESCE(v_rev_notes, 'Silakan unggah dokumen revisi sesuai catatan penguji.'),
        v_caller_id,
        NOW()
      )
      ON CONFLICT (thesis_id) DO UPDATE
      SET
        schedule_id = EXCLUDED.schedule_id,
        status = 'needs_revision',
        examiner_notes = EXCLUDED.examiner_notes,
        reviewed_by = EXCLUDED.reviewed_by,
        reviewed_at = EXCLUDED.reviewed_at,
        updated_at = NOW();
    END IF;
  END IF;

  RETURN v_saved;
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_exam_score(UUID, UUID, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, UUID) TO authenticated;

-- Trigger 1: thesis_submissions -> Superadmin
CREATE OR REPLACE FUNCTION public.trg_fn_notify_superadmin_thesis()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student public.profiles%ROWTYPE;
  v_reviewer public.profiles%ROWTYPE;
BEGIN
  SELECT * INTO v_student FROM public.profiles WHERE id = NEW.student_id;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'submitted' THEN
      PERFORM public.notify_superadmins(
        NEW.student_id, v_student.full_name, 'student', 'mahasiswa',
        'Pengajuan Judul Tugas Akhir Baru',
        format('%s (%s) mengajukan judul TA: "%s".', COALESCE(v_student.full_name, 'Mahasiswa'), COALESCE(v_student.nim_nip, '-'), NEW.title),
        'submission', 'thesis_submissions', NEW.id, 'submissions'
      );
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NEW.status = 'submitted' THEN
      PERFORM public.notify_superadmins(
        NEW.student_id, v_student.full_name, 'student', 'mahasiswa',
        CASE WHEN OLD.status = 'revision_required' THEN 'Pengajuan Ulang Revisi Judul TA' ELSE 'Pengajuan Judul Tugas Akhir Dikirim' END,
        format('%s mengirimkan pengajuan judul "%s".', COALESCE(v_student.full_name, 'Mahasiswa'), NEW.title),
        'submission', 'thesis_submissions', NEW.id, 'submissions'
      );
    ELSIF NEW.status IN ('approved', 'rejected', 'revision_required', 'under_review') THEN
      IF NEW.reviewed_by IS NOT NULL THEN
        SELECT * INTO v_reviewer FROM public.profiles WHERE id = NEW.reviewed_by;
      END IF;
      PERFORM public.notify_superadmins(
        COALESCE(NEW.reviewed_by, NEW.student_id),
        COALESCE(v_reviewer.full_name, v_student.full_name),
        COALESCE(v_reviewer.role_code, 'student'),
        CASE WHEN v_reviewer.role_code = 'supervisor' THEN 'dosen_pembimbing' ELSE 'mahasiswa' END,
        'Status Pengajuan Judul: ' || UPPER(REPLACE(NEW.status, '_', ' ')),
        format('Judul "%s" milik %s berstatus %s.', NEW.title, COALESCE(v_student.full_name, 'Mahasiswa'), REPLACE(NEW.status, '_', ' ')),
        'submission', 'thesis_submissions', NEW.id, 'submissions'
      );
    END IF;
  ELSIF NEW.current_stage IS DISTINCT FROM OLD.current_stage AND NEW.current_stage = 'completed' THEN
    PERFORM public.notify_superadmins(
      NEW.student_id, v_student.full_name, 'student', 'mahasiswa',
      'Tahapan Tugas Akhir Selesai',
      format('%s telah menyelesaikan seluruh tahapan Tugas Akhir.', COALESCE(v_student.full_name, 'Mahasiswa')),
      'graduation', 'thesis_submissions', NEW.id, 'admin-yudisium'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_superadmin_thesis ON public.thesis_submissions;
CREATE TRIGGER trg_notify_superadmin_thesis
  AFTER INSERT OR UPDATE ON public.thesis_submissions
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_superadmin_thesis();

-- Trigger 2: thesis_documents -> Superadmin (non-chapter documents; chapters handled by thesis_progress trigger)
CREATE OR REPLACE FUNCTION public.trg_fn_notify_superadmin_documents()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student public.profiles%ROWTYPE;
  v_actor public.profiles%ROWTYPE;
BEGIN
  IF NEW.category IN ('chapter_1', 'chapter_2', 'chapter_3', 'chapter_4', 'chapter_5') THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_student FROM public.profiles WHERE id = NEW.student_id;
  SELECT * INTO v_actor FROM public.profiles WHERE id = COALESCE(NEW.uploaded_by, NEW.student_id);

  IF TG_OP = 'INSERT' THEN
    IF COALESCE(v_actor.role_code, 'student') = 'student' THEN
      PERFORM public.notify_superadmins(
        NEW.student_id, v_student.full_name, 'student', 'mahasiswa',
        CASE WHEN NEW.version_number > 1 THEN 'Mengirimkan Revisi Dokumen TA' ELSE 'Mengunggah Dokumen Tugas Akhir' END,
        format('%s mengunggah %s (%s · v%s).', COALESCE(v_student.full_name, 'Mahasiswa'), NEW.title, NEW.category, NEW.version_number),
        'document', 'thesis_documents', NEW.id,
        CASE
          WHEN NEW.category IN ('full_thesis', 'defense_document') THEN 'admin-defense'
          WHEN NEW.category = 'plagiarism_report' THEN 'admin-plagiarism'
          WHEN NEW.category = 'graduation_document' THEN 'admin-yudisium'
          WHEN NEW.category = 'thesis_revision' THEN 'examiners'
          ELSE 'document-verification'
        END
      );
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('approved', 'rejected', 'revision_required') THEN
    PERFORM public.notify_superadmins(
      COALESCE(auth.uid(), NEW.student_id),
      COALESCE((SELECT full_name FROM public.profiles WHERE id = auth.uid()), v_student.full_name),
      COALESCE((SELECT role_code FROM public.profiles WHERE id = auth.uid()), 'student'),
      CASE (SELECT role_code FROM public.profiles WHERE id = auth.uid())
        WHEN 'supervisor' THEN 'dosen_pembimbing'
        WHEN 'examiner' THEN 'dosen_penguji'
        ELSE 'mahasiswa'
      END,
      'Status Dokumen: ' || UPPER(REPLACE(NEW.status, '_', ' ')),
      format('Dokumen "%s" milik %s diperbarui menjadi %s.', NEW.title, COALESCE(v_student.full_name, 'Mahasiswa'), REPLACE(NEW.status, '_', ' ')),
      'document', 'thesis_documents', NEW.id, 'document-verification'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_superadmin_documents ON public.thesis_documents;
CREATE TRIGGER trg_notify_superadmin_documents
  AFTER INSERT OR UPDATE ON public.thesis_documents
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_superadmin_documents();

-- Trigger 3: thesis_progress (BAB I–V upload, revision, supervisor feedback & confirmation) -> Superadmin
CREATE OR REPLACE FUNCTION public.trg_fn_notify_superadmin_progress()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student public.profiles%ROWTYPE;
  v_reviewer public.profiles%ROWTYPE;
  v_actor_id UUID;
BEGIN
  IF TG_OP = 'INSERT' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_student FROM public.profiles WHERE id = NEW.student_id;

  IF NEW.status = 'waiting_review' AND (OLD.status IS DISTINCT FROM 'waiting_review' OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at) THEN
    PERFORM public.notify_superadmins(
      NEW.student_id, v_student.full_name, 'student', 'mahasiswa',
      CASE WHEN COALESCE(NEW.revision_count, 0) > 0 OR OLD.status = 'needs_revision'
        THEN format('Mengirimkan Revisi %s', NEW.chapter_title)
        ELSE format('Mengunggah %s', NEW.chapter_title)
      END,
      format('%s (%s) mengunggah dokumen %s untuk pemeriksaan dosen pembimbing.', COALESCE(v_student.full_name, 'Mahasiswa'), COALESCE(v_student.nim_nip, '-'), NEW.chapter_title),
      'chapter_progress', 'thesis_progress', NEW.id, 'submissions'
    );
  ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('needs_revision', 'waiting_confirmation', 'confirmed', 'approved') THEN
    v_actor_id := COALESCE(NEW.approved_by, NEW.reviewer_id, auth.uid());
    IF v_actor_id IS NOT NULL THEN
      SELECT * INTO v_reviewer FROM public.profiles WHERE id = v_actor_id;
    END IF;
    PERFORM public.notify_superadmins(
      COALESCE(v_reviewer.id, NEW.student_id),
      COALESCE(v_reviewer.full_name, 'Dosen Pembimbing'),
      COALESCE(v_reviewer.role_code, 'supervisor'),
      CASE WHEN COALESCE(v_reviewer.role_code, 'supervisor') = 'supervisor' THEN 'dosen_pembimbing' ELSE 'sistem' END,
      CASE
        WHEN NEW.status IN ('confirmed', 'approved') THEN format('Konfirmasi Selesai: %s', NEW.chapter_title)
        WHEN NEW.status = 'needs_revision' THEN format('Permintaan Revisi: %s', NEW.chapter_title)
        ELSE format('Pembaruan Status: %s', NEW.chapter_title)
      END,
      format('%s memperbarui %s milik %s menjadi %s.%s',
        COALESCE(v_reviewer.full_name, 'Dosen Pembimbing'),
        NEW.chapter_title,
        COALESCE(v_student.full_name, 'Mahasiswa'),
        REPLACE(NEW.status, '_', ' '),
        CASE WHEN NULLIF(TRIM(COALESCE(NEW.feedback, '')), '') IS NOT NULL THEN ' Catatan: ' || LEFT(TRIM(NEW.feedback), 140) ELSE '' END
      ),
      'chapter_progress', 'thesis_progress', NEW.id, 'submissions'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_superadmin_progress ON public.thesis_progress;
CREATE TRIGGER trg_notify_superadmin_progress
  AFTER INSERT OR UPDATE ON public.thesis_progress
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_superadmin_progress();

-- Trigger 4: supervision_sessions (Guidance requests & supervisor responses) -> Superadmin
CREATE OR REPLACE FUNCTION public.trg_fn_notify_superadmin_guidance()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student public.profiles%ROWTYPE;
  v_lecturer public.profiles%ROWTYPE;
BEGIN
  SELECT * INTO v_student FROM public.profiles WHERE id = NEW.student_id;
  SELECT * INTO v_lecturer FROM public.profiles WHERE id = NEW.lecturer_id;

  IF TG_OP = 'INSERT' THEN
    PERFORM public.notify_superadmins(
      NEW.student_id, v_student.full_name, 'student', 'mahasiswa',
      'Permohonan Sesi Bimbingan Baru',
      format('%s mengajukan bimbingan "%s" kepada %s (%s).', COALESCE(v_student.full_name, 'Mahasiswa'), NEW.topic, COALESCE(v_lecturer.full_name, 'Pembimbing'), NEW.scheduled_date),
      'guidance', 'supervision_sessions', NEW.id, 'admin-guidance'
    );
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('scheduled', 'rescheduled', 'completed', 'rejected') THEN
    PERFORM public.notify_superadmins(
      NEW.lecturer_id, v_lecturer.full_name, COALESCE(v_lecturer.role_code, 'supervisor'), 'dosen_pembimbing',
      'Pembimbing Memperbarui Bimbingan: ' || UPPER(REPLACE(NEW.status, '_', ' ')),
      format('%s mengubah status bimbingan "%s" (%s) menjadi %s.', COALESCE(v_lecturer.full_name, 'Dosen Pembimbing'), NEW.topic, COALESCE(v_student.full_name, 'Mahasiswa'), NEW.status),
      'guidance', 'supervision_sessions', NEW.id, 'admin-guidance'
    );
  ELSIF NEW.revision_history IS DISTINCT FROM OLD.revision_history AND NEW.status = 'requested' THEN
    PERFORM public.notify_superadmins(
      NEW.student_id, v_student.full_name, 'student', 'mahasiswa',
      'Mahasiswa Memperbarui Catatan Bimbingan',
      format('%s mengirim pembaruan/revisi sesi bimbingan "%s".', COALESCE(v_student.full_name, 'Mahasiswa'), NEW.topic),
      'guidance', 'supervision_sessions', NEW.id, 'admin-guidance'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_superadmin_guidance ON public.supervision_sessions;
CREATE TRIGGER trg_notify_superadmin_guidance
  AFTER INSERT OR UPDATE ON public.supervision_sessions
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_superadmin_guidance();

-- Trigger 5: defense_registrations (Submit, update docs, supervisor ACC, status decision) -> Superadmin
CREATE OR REPLACE FUNCTION public.trg_fn_notify_superadmin_defense()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student public.profiles%ROWTYPE;
  v_actor public.profiles%ROWTYPE;
BEGIN
  SELECT * INTO v_student FROM public.profiles WHERE id = NEW.student_id;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'submitted' THEN
      PERFORM public.notify_superadmins(
        NEW.student_id, v_student.full_name, 'student', 'mahasiswa',
        'Pendaftaran Ujian Tugas Akhir Dikirim',
        format('%s (%s) mengirimkan berkas pendaftaran Sidang Akhir.', COALESCE(v_student.full_name, 'Mahasiswa'), COALESCE(v_student.nim_nip, '-')),
        'defense', 'defense_registrations', NEW.id, 'admin-defense'
      );
    ELSIF NEW.supervisor_1_approved OR NEW.supervisor_2_approved THEN
      SELECT * INTO v_actor FROM public.profiles WHERE id = auth.uid();
      PERFORM public.notify_superadmins(
        COALESCE(v_actor.id, auth.uid()), COALESCE(v_actor.full_name, 'Dosen Pembimbing'), COALESCE(v_actor.role_code, 'supervisor'), 'dosen_pembimbing',
        'ACC Kesiapan Ujian TA oleh Pembimbing',
        format('%s memberikan persetujuan kesiapan Ujian Tugas Akhir untuk %s.', COALESCE(v_actor.full_name, 'Dosen Pembimbing'), COALESCE(v_student.full_name, 'Mahasiswa')),
        'defense', 'defense_registrations', NEW.id, 'admin-defense'
      );
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW.supervisor_1_approved IS TRUE AND OLD.supervisor_1_approved IS FALSE)
     OR (NEW.supervisor_2_approved IS TRUE AND OLD.supervisor_2_approved IS FALSE) THEN
    SELECT * INTO v_actor FROM public.profiles WHERE id = auth.uid();
    PERFORM public.notify_superadmins(
      COALESCE(v_actor.id, auth.uid()), COALESCE(v_actor.full_name, 'Dosen Pembimbing'), COALESCE(v_actor.role_code, 'supervisor'), 'dosen_pembimbing',
      'ACC Kesiapan Ujian TA oleh Pembimbing',
      format('%s memberikan persetujuan kesiapan Ujian Tugas Akhir untuk %s.', COALESCE(v_actor.full_name, 'Dosen Pembimbing'), COALESCE(v_student.full_name, 'Mahasiswa')),
      'defense', 'defense_registrations', NEW.id, 'admin-defense'
    );
  END IF;

  IF NEW.status = 'submitted' AND (OLD.status IS DISTINCT FROM 'submitted' OR NEW.full_thesis_document_id IS DISTINCT FROM OLD.full_thesis_document_id OR NEW.supporting_document_id IS DISTINCT FROM OLD.supporting_document_id) THEN
    PERFORM public.notify_superadmins(
      NEW.student_id, v_student.full_name, 'student', 'mahasiswa',
      CASE WHEN OLD.status IN ('revision_required', 'rejected') THEN 'Pembaruan Berkas Pendaftaran Sidang Akhir' ELSE 'Berkas Pendaftaran Sidang Akhir Dikirim' END,
      format('%s (%s) mengirim atau memperbarui berkas pendaftaran Sidang Akhir.', COALESCE(v_student.full_name, 'Mahasiswa'), COALESCE(v_student.nim_nip, '-')),
      'defense', 'defense_registrations', NEW.id, 'admin-defense'
    );
  ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('approved', 'rejected', 'revision_required', 'scheduled', 'completed') THEN
    SELECT * INTO v_actor FROM public.profiles WHERE id = COALESCE(NEW.verified_by, auth.uid());
    PERFORM public.notify_superadmins(
      COALESCE(v_actor.id, NEW.student_id),
      COALESCE(v_actor.full_name, v_student.full_name),
      COALESCE(v_actor.role_code, 'student'),
      'mahasiswa',
      'Status Pendaftaran Ujian TA: ' || UPPER(REPLACE(NEW.status, '_', ' ')),
      format('Pendaftaran Ujian TA %s berstatus %s.', COALESCE(v_student.full_name, 'Mahasiswa'), REPLACE(NEW.status, '_', ' ')),
      'defense', 'defense_registrations', NEW.id, 'admin-defense'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_superadmin_defense ON public.defense_registrations;
CREATE TRIGGER trg_notify_superadmin_defense
  AFTER INSERT OR UPDATE ON public.defense_registrations
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_superadmin_defense();

-- Trigger 6: defense_requirement_statuses (Checklist updates) -> Superadmin
CREATE OR REPLACE FUNCTION public.trg_fn_notify_superadmin_checklist()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student public.profiles%ROWTYPE;
  v_req public.submission_requirements%ROWTYPE;
  v_verifier public.profiles%ROWTYPE;
BEGIN
  SELECT * INTO v_student FROM public.profiles WHERE id = NEW.student_id;
  SELECT * INTO v_req FROM public.submission_requirements WHERE id = NEW.requirement_id;

  IF NEW.status = 'menunggu_verifikasi' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'menunggu_verifikasi' OR NEW.requested_at IS DISTINCT FROM OLD.requested_at) THEN
    PERFORM public.notify_superadmins(
      NEW.student_id, v_student.full_name, 'student', 'mahasiswa',
      'Permintaan Verifikasi Checklist Ujian TA',
      format('%s mengajukan pemeriksaan persyaratan "%s".', COALESCE(v_student.full_name, 'Mahasiswa'), COALESCE(v_req.title, 'Persyaratan Ujian')),
      'defense', 'defense_requirement_statuses', NEW.id, 'admin-defense'
    );
  ELSIF NEW.status IN ('terpenuhi', 'perlu_revisi', 'belum_terpenuhi') AND (TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status) THEN
    IF NEW.verifier_id IS NOT NULL THEN
      SELECT * INTO v_verifier FROM public.profiles WHERE id = NEW.verifier_id;
    END IF;
    PERFORM public.notify_superadmins(
      COALESCE(v_verifier.id, NEW.student_id),
      COALESCE(v_verifier.full_name, v_student.full_name),
      COALESCE(v_verifier.role_code, 'student'),
      CASE WHEN v_verifier.role_code = 'supervisor' THEN 'dosen_pembimbing' ELSE 'mahasiswa' END,
      'Checklist Ujian TA: ' || UPPER(REPLACE(NEW.status, '_', ' ')),
      format('Persyaratan "%s" milik %s berstatus %s.', COALESCE(v_req.title, 'Checklist'), COALESCE(v_student.full_name, 'Mahasiswa'), REPLACE(NEW.status, '_', ' ')),
      'defense', 'defense_requirement_statuses', NEW.id, 'admin-defense'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_superadmin_checklist ON public.defense_requirement_statuses;
CREATE TRIGGER trg_notify_superadmin_checklist
  AFTER INSERT OR UPDATE ON public.defense_requirement_statuses
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_superadmin_checklist();

-- Trigger 7: examiner_assignments (Examiner assigned & approval/revision notes) -> Superadmin
CREATE OR REPLACE FUNCTION public.trg_fn_notify_superadmin_examiner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lecturer public.profiles%ROWTYPE;
  v_student_name TEXT;
BEGIN
  SELECT * INTO v_lecturer FROM public.profiles WHERE id = NEW.lecturer_id;
  SELECT p.full_name INTO v_student_name
  FROM public.thesis_submissions ts
  JOIN public.profiles p ON p.id = ts.student_id
  WHERE ts.id = NEW.thesis_id;

  IF TG_OP = 'INSERT' THEN
    PERFORM public.notify_superadmins(
      NEW.lecturer_id, v_lecturer.full_name, COALESCE(v_lecturer.role_code, 'examiner'), 'dosen_penguji',
      'Penugasan Dewan Penguji Ujian TA',
      format('%s ditugaskan sebagai %s untuk ujian %s.', COALESCE(v_lecturer.full_name, 'Dosen Penguji'), REPLACE(NEW.examiner_role, '_', ' '), COALESCE(v_student_name, 'Mahasiswa')),
      'examination', 'examiner_assignments', NEW.id, 'examiners'
    );
    RETURN NEW;
  END IF;

  IF NEW.approval_status IS DISTINCT FROM OLD.approval_status OR NEW.revision_notes IS DISTINCT FROM OLD.revision_notes THEN
    PERFORM public.notify_superadmins(
      NEW.lecturer_id, v_lecturer.full_name, COALESCE(v_lecturer.role_code, 'examiner'), 'dosen_penguji',
      CASE
        WHEN NEW.approval_status = 'revision_required' THEN 'Penguji Mengirim Catatan Revisi Ujian'
        WHEN NEW.approval_status = 'approved' THEN 'Penguji Menyetujui Hasil Ujian TA'
        ELSE 'Pembaruan Evaluasi Penguji'
      END,
      format('%s memperbarui evaluasi ujian %s (%s).', COALESCE(v_lecturer.full_name, 'Dosen Penguji'), COALESCE(v_student_name, 'Mahasiswa'), REPLACE(NEW.approval_status, '_', ' ')),
      'examination', 'examiner_assignments', NEW.id, 'examiners'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_superadmin_examiner ON public.examiner_assignments;
CREATE TRIGGER trg_notify_superadmin_examiner
  AFTER INSERT OR UPDATE ON public.examiner_assignments
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_superadmin_examiner();

-- Trigger 8: exam_scores (Examiner score input, update, finalization) -> Superadmin
CREATE OR REPLACE FUNCTION public.trg_fn_notify_superadmin_scores()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_examiner public.profiles%ROWTYPE;
  v_student_name TEXT;
BEGIN
  SELECT * INTO v_examiner FROM public.profiles WHERE id = NEW.examiner_id;
  SELECT p.full_name INTO v_student_name
  FROM public.thesis_submissions ts
  JOIN public.profiles p ON p.id = ts.student_id
  WHERE ts.id = NEW.thesis_id;

  IF TG_OP = 'INSERT' THEN
    PERFORM public.notify_superadmins(
      NEW.examiner_id, v_examiner.full_name, COALESCE(v_examiner.role_code, 'examiner'), 'dosen_penguji',
      'Penguji Menginput Nilai Ujian TA',
      format('%s menginput nilai Ujian TA untuk %s (Skor terbobot: %s).', COALESCE(v_examiner.full_name, 'Dosen Penguji'), COALESCE(v_student_name, 'Mahasiswa'), NEW.weighted_total),
      'score', 'exam_scores', NEW.id, 'scores'
    );
  ELSIF NEW.weighted_total IS DISTINCT FROM OLD.weighted_total OR NEW.is_finalized IS DISTINCT FROM OLD.is_finalized OR NEW.evaluation_notes IS DISTINCT FROM OLD.evaluation_notes THEN
    PERFORM public.notify_superadmins(
      NEW.examiner_id, v_examiner.full_name, COALESCE(v_examiner.role_code, 'examiner'), 'dosen_penguji',
      CASE WHEN NEW.is_finalized AND NOT OLD.is_finalized THEN 'Penguji Memfinalisasi Nilai Ujian TA' ELSE 'Penguji Memperbarui Nilai Ujian TA' END,
      format('%s memperbarui nilai Ujian TA %s menjadi %s.', COALESCE(v_examiner.full_name, 'Dosen Penguji'), COALESCE(v_student_name, 'Mahasiswa'), NEW.weighted_total),
      'score', 'exam_scores', NEW.id, 'scores'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_superadmin_scores ON public.exam_scores;
CREATE TRIGGER trg_notify_superadmin_scores
  AFTER INSERT OR UPDATE ON public.exam_scores
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_superadmin_scores();

-- Trigger 9: thesis_revisions (Student sends revision / Supervisor or Examiner reviews/confirms) -> Superadmin
CREATE OR REPLACE FUNCTION public.trg_fn_notify_superadmin_revisions()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student public.profiles%ROWTYPE;
  v_actor public.profiles%ROWTYPE;
  v_source_cat TEXT;
  v_title TEXT;
  v_msg TEXT;
BEGIN
  SELECT * INTO v_student FROM public.profiles WHERE id = NEW.student_id;

  IF NEW.status = 'submitted' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'submitted' OR NEW.document_id IS DISTINCT FROM OLD.document_id) THEN
    PERFORM public.notify_superadmins(
      NEW.student_id, v_student.full_name, 'student', 'mahasiswa',
      'Mahasiswa Mengirim Dokumen Revisi TA',
      format('%s mengunggah dokumen revisi pasca-ujian untuk diperiksa.', COALESCE(v_student.full_name, 'Mahasiswa')),
      'thesis_revision', 'thesis_revisions', NEW.id, 'examiners'
    );
  ELSIF NEW.status IN ('under_review', 'needs_revision', 'confirmed', 'approved', 'completed')
    AND (
      TG_OP = 'INSERT'
      OR OLD.status IS DISTINCT FROM NEW.status
      OR NEW.examiner_notes IS DISTINCT FROM OLD.examiner_notes
      OR NEW.supervisor_notes IS DISTINCT FROM OLD.supervisor_notes
    ) THEN
    IF COALESCE(NEW.confirmed_by, NEW.reviewed_by, auth.uid()) IS NOT NULL THEN
      SELECT * INTO v_actor FROM public.profiles WHERE id = COALESCE(NEW.confirmed_by, NEW.reviewed_by, auth.uid());
    END IF;
    v_source_cat := CASE WHEN v_actor.role_code = 'supervisor' THEN 'dosen_pembimbing' ELSE 'dosen_penguji' END;
    v_title := CASE
      WHEN NEW.status IN ('confirmed', 'approved') THEN 'Revisi TA Dikonfirmasi Dosen'
      WHEN NEW.status = 'completed' THEN 'Revisi Tugas Akhir Selesai'
      WHEN NEW.status = 'under_review' THEN 'Revisi TA Sedang Diperiksa Dosen'
      ELSE 'Dosen Meminta Perbaikan Revisi TA'
    END;
    v_msg := format(
      '%s memperbarui status revisi TA %s menjadi %s.',
      COALESCE(v_actor.full_name, 'Dosen Pemeriksa'),
      COALESCE(v_student.full_name, 'Mahasiswa'),
      REPLACE(NEW.status, '_', ' ')
    );

    PERFORM public.notify_superadmins(
      COALESCE(v_actor.id, NEW.confirmed_by, NEW.reviewed_by, auth.uid()),
      COALESCE(v_actor.full_name, 'Dosen Pemeriksa'),
      COALESCE(v_actor.role_code, 'supervisor'),
      v_source_cat,
      v_title,
      v_msg,
      'thesis_revision', 'thesis_revisions', NEW.id, 'scores'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_superadmin_revisions ON public.thesis_revisions;
CREATE TRIGGER trg_notify_superadmin_revisions
  AFTER INSERT OR UPDATE ON public.thesis_revisions
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_superadmin_revisions();

-- Trigger 10: plagiarism_checks -> Superadmin (URL-only safe messages; NEVER include raw URLs)
CREATE OR REPLACE FUNCTION public.trg_fn_notify_superadmin_plagiarism()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student public.profiles%ROWTYPE;
  v_status_label TEXT;
BEGIN
  SELECT * INTO v_student FROM public.profiles WHERE id = NEW.student_id;

  v_status_label := CASE NEW.status
    WHEN 'pending_verification' THEN 'Menunggu Verifikasi Admin'
    WHEN 'under_verification' THEN 'Sedang Diverifikasi'
    WHEN 'revision_required' THEN 'Perlu Perbaikan URL'
    WHEN 'rejected' THEN 'Ditolak'
    WHEN 'approved' THEN 'Selesai Diverifikasi'
    ELSE 'Belum Mengirim URL'
  END;

  IF NEW.status = 'pending_verification' AND (
    TG_OP = 'INSERT'
    OR OLD.status IS DISTINCT FROM 'pending_verification'
    OR NEW.url_version IS DISTINCT FROM OLD.url_version
  ) THEN
    PERFORM public.notify_superadmins(
      NEW.student_id, v_student.full_name, 'student', 'mahasiswa',
      'Pengajuan URL Verifikasi Plagiasi',
      format('%s (%s) mengirim URL dokumen tugas akhir untuk verifikasi plagiasi (versi #%s). Buka menu Verifikasi Plagiasi untuk memeriksa.',
        COALESCE(v_student.full_name, 'Mahasiswa'),
        COALESCE(v_student.nim_nip, '-'),
        GREATEST(COALESCE(NEW.url_version, 1), 1)
      ),
      'plagiarism', 'plagiarism_checks', NEW.id, 'admin-plagiarism'
    );
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('under_verification', 'approved', 'rejected', 'revision_required') THEN
    PERFORM public.notify_superadmins(
      COALESCE(NEW.verified_by, NEW.student_id),
      COALESCE((SELECT full_name FROM public.profiles WHERE id = NEW.verified_by), v_student.full_name),
      COALESCE((SELECT role_code FROM public.profiles WHERE id = NEW.verified_by), 'program_admin'),
      'sistem',
      'Status Verifikasi Plagiasi: ' || v_status_label,
      format('Status verifikasi plagiasi %s diperbarui menjadi %s.', COALESCE(v_student.full_name, 'Mahasiswa'), v_status_label),
      'plagiarism', 'plagiarism_checks', NEW.id, 'admin-plagiarism'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_superadmin_plagiarism ON public.plagiarism_checks;
CREATE TRIGGER trg_notify_superadmin_plagiarism
  AFTER INSERT OR UPDATE ON public.plagiarism_checks
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_superadmin_plagiarism();

-- Trigger 11: graduation_records (Yudisium) -> Superadmin
CREATE OR REPLACE FUNCTION public.trg_fn_notify_superadmin_graduation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_student public.profiles%ROWTYPE;
BEGIN
  SELECT * INTO v_student FROM public.profiles WHERE id = NEW.student_id;

  IF NEW.status = 'submitted' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'submitted') THEN
    PERFORM public.notify_superadmins(
      NEW.student_id, v_student.full_name, 'student', 'mahasiswa',
      'Pengajuan Berkas Yudisium Dikirim',
      format('%s (%s) mengajukan pendaftaran dan berkas Yudisium.', COALESCE(v_student.full_name, 'Mahasiswa'), COALESCE(v_student.nim_nip, '-')),
      'graduation', 'graduation_records', NEW.id, 'admin-yudisium'
    );
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('under_verification', 'revision_required', 'approved', 'graduated') THEN
    PERFORM public.notify_superadmins(
      COALESCE(NEW.validated_by, NEW.student_id),
      COALESCE((SELECT full_name FROM public.profiles WHERE id = NEW.validated_by), v_student.full_name),
      COALESCE((SELECT role_code FROM public.profiles WHERE id = NEW.validated_by), 'student'),
      'mahasiswa',
      'Status Yudisium: ' || UPPER(REPLACE(NEW.status, '_', ' ')),
      format('Status Yudisium %s diperbarui menjadi %s.', COALESCE(v_student.full_name, 'Mahasiswa'), REPLACE(NEW.status, '_', ' ')),
      'graduation', 'graduation_records', NEW.id, 'admin-yudisium'
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_superadmin_graduation ON public.graduation_records;
CREATE TRIGGER trg_notify_superadmin_graduation
  AFTER INSERT OR UPDATE ON public.graduation_records
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_notify_superadmin_graduation();

-- ============================================================================
-- SECTION 6: ROW LEVEL SECURITY (RLS) ON ALL 32 TABLES (IDEMPOTENT)
-- ============================================================================

ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.thesis_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.thesis_supervisors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.thesis_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.thesis_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supervision_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seminar_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.defense_registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.examiner_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plagiarism_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.graduation_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;

-- Reference Tables
DROP POLICY IF EXISTS "roles_read_all" ON public.roles;
CREATE POLICY "roles_read_all" ON public.roles FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "roles_super_admin_write" ON public.roles;
CREATE POLICY "roles_super_admin_write" ON public.roles FOR ALL USING (public.is_super_admin());

DROP POLICY IF EXISTS "departments_read_all" ON public.departments;
CREATE POLICY "departments_read_all" ON public.departments FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "departments_super_admin_write" ON public.departments;
CREATE POLICY "departments_super_admin_write" ON public.departments FOR ALL USING (public.is_program_admin());

DROP POLICY IF EXISTS "programs_read_all" ON public.programs;
CREATE POLICY "programs_read_all" ON public.programs FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "programs_admin_write" ON public.programs;
CREATE POLICY "programs_admin_write" ON public.programs FOR ALL USING (public.is_program_admin());

DROP POLICY IF EXISTS "periods_read_all" ON public.academic_periods;
CREATE POLICY "periods_read_all" ON public.academic_periods FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "periods_admin_write" ON public.academic_periods;
CREATE POLICY "periods_admin_write" ON public.academic_periods FOR ALL USING (public.is_program_admin());

DROP POLICY IF EXISTS "settings_read_all" ON public.system_settings;
CREATE POLICY "settings_read_all" ON public.system_settings FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "settings_admin_write" ON public.system_settings;
CREATE POLICY "settings_admin_write" ON public.system_settings FOR ALL USING (public.is_super_admin());

DROP POLICY IF EXISTS "requirements_read_all" ON public.submission_requirements;
CREATE POLICY "requirements_read_all" ON public.submission_requirements FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "requirements_admin_write" ON public.submission_requirements;
CREATE POLICY "requirements_admin_write" ON public.submission_requirements FOR ALL USING (
  public.is_super_admin() OR (public.is_program_admin() AND (program_id IS NULL OR program_id = public.current_user_program_id()))
);

-- Profiles RLS
DROP POLICY IF EXISTS "profiles_select_policy" ON public.profiles;
CREATE POLICY "profiles_select_policy" ON public.profiles FOR SELECT USING (
  id = auth.uid()
  OR public.is_super_admin()
  OR (public.is_program_admin() AND (program_id = public.current_user_program_id() OR role_code IN ('supervisor', 'examiner')))
  OR role_code IN ('supervisor', 'examiner')
  OR EXISTS (
    SELECT 1 FROM public.thesis_supervisors ts
    WHERE ts.student_id = profiles.id AND ts.lecturer_id = auth.uid() AND ts.status = 'active'
  )
  OR EXISTS (
    SELECT 1 FROM public.examiner_assignments ea
    JOIN public.thesis_submissions t ON t.id = ea.thesis_id
    WHERE t.student_id = profiles.id AND ea.lecturer_id = auth.uid()
  )
  OR EXISTS (
    SELECT 1 FROM public.supervision_sessions ss
    WHERE ss.student_id = profiles.id AND ss.lecturer_id = auth.uid()
  )
);

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own" ON public.profiles FOR UPDATE USING (
  id = auth.uid()
  OR public.is_super_admin()
  OR (
    public.is_program_admin()
    AND role_code IN ('student', 'supervisor', 'examiner')
    AND (program_id IS NULL OR program_id = public.current_user_program_id())
  )
) WITH CHECK (
  id = auth.uid()
  OR public.is_super_admin()
  OR (
    public.is_program_admin()
    AND role_code IN ('student', 'supervisor', 'examiner')
    AND (program_id IS NULL OR program_id = public.current_user_program_id())
  )
);

DROP POLICY IF EXISTS "profiles_insert_admin" ON public.profiles;
CREATE POLICY "profiles_insert_admin" ON public.profiles FOR INSERT WITH CHECK (
  public.is_super_admin() OR public.is_program_admin()
);

-- Thesis Submissions RLS
DROP POLICY IF EXISTS "thesis_select" ON public.thesis_submissions;
CREATE POLICY "thesis_select" ON public.thesis_submissions FOR SELECT USING (
  student_id = auth.uid()
  OR public.is_super_admin()
  OR (public.is_program_admin() AND program_id = public.current_user_program_id())
  OR public.is_assigned_supervisor(id)
  OR public.is_assigned_examiner(id)
  OR proposed_supervisor_1 = auth.uid()
  OR proposed_supervisor_2 = auth.uid()
);

DROP POLICY IF EXISTS "thesis_insert_student" ON public.thesis_submissions;
CREATE POLICY "thesis_insert_student" ON public.thesis_submissions FOR INSERT WITH CHECK (
  student_id = auth.uid() OR public.is_program_admin()
);

DROP POLICY IF EXISTS "thesis_update" ON public.thesis_submissions;
CREATE POLICY "thesis_update" ON public.thesis_submissions FOR UPDATE USING (
  (student_id = auth.uid() AND status IN ('draft', 'submitted', 'revision_required'))
  OR public.is_super_admin()
  OR (public.is_program_admin() AND program_id = public.current_user_program_id())
  OR public.is_assigned_supervisor(id)
  OR proposed_supervisor_1 = auth.uid()
);

DROP POLICY IF EXISTS "thesis_delete" ON public.thesis_submissions;
CREATE POLICY "thesis_delete" ON public.thesis_submissions FOR DELETE USING (
  (student_id = auth.uid() AND status = 'draft') OR public.is_super_admin()
);

-- Thesis Supervisors RLS
DROP POLICY IF EXISTS "supervisors_select" ON public.thesis_supervisors;
CREATE POLICY "supervisors_select" ON public.thesis_supervisors FOR SELECT USING (
  student_id = auth.uid()
  OR lecturer_id = auth.uid()
  OR public.is_super_admin()
  OR public.is_program_admin()
);

DROP POLICY IF EXISTS "supervisors_admin_write" ON public.thesis_supervisors;
CREATE POLICY "supervisors_admin_write" ON public.thesis_supervisors FOR ALL USING (
  public.is_program_admin()
);

-- Thesis Documents RLS
DROP POLICY IF EXISTS "documents_select" ON public.thesis_documents;
CREATE POLICY "documents_select" ON public.thesis_documents FOR SELECT USING (
  student_id = auth.uid()
  OR uploaded_by = auth.uid()
  OR public.is_super_admin()
  OR public.is_program_admin()
  OR (thesis_id IS NOT NULL AND (public.is_assigned_supervisor(thesis_id) OR public.is_assigned_examiner(thesis_id)))
);

DROP POLICY IF EXISTS "documents_insert" ON public.thesis_documents;
CREATE POLICY "documents_insert" ON public.thesis_documents FOR INSERT WITH CHECK (
  student_id = auth.uid() OR uploaded_by = auth.uid() OR public.is_program_admin()
);

DROP POLICY IF EXISTS "documents_update" ON public.thesis_documents;
CREATE POLICY "documents_update" ON public.thesis_documents FOR UPDATE USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR (thesis_id IS NOT NULL AND public.is_assigned_supervisor(thesis_id))
);

DROP POLICY IF EXISTS "documents_delete" ON public.thesis_documents;
CREATE POLICY "documents_delete" ON public.thesis_documents FOR DELETE USING (
  (student_id = auth.uid() AND status IN ('pending', 'revision_required'))
  OR public.is_program_admin()
);

-- Document Reviews RLS
DROP POLICY IF EXISTS "doc_reviews_select" ON public.document_reviews;
CREATE POLICY "doc_reviews_select" ON public.document_reviews FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.thesis_documents td
    WHERE td.id = document_id
      AND (
        td.student_id = auth.uid()
        OR public.is_program_admin()
        OR (td.thesis_id IS NOT NULL AND (public.is_assigned_supervisor(td.thesis_id) OR public.is_assigned_examiner(td.thesis_id)))
      )
  )
);

DROP POLICY IF EXISTS "doc_reviews_insert" ON public.document_reviews;
CREATE POLICY "doc_reviews_insert" ON public.document_reviews FOR INSERT WITH CHECK (
  reviewer_id = auth.uid() AND (public.is_program_admin() OR public.is_lecturer())
);

-- Thesis Progress (Chapters) RLS
DROP POLICY IF EXISTS "progress_select" ON public.thesis_progress;
CREATE POLICY "progress_select" ON public.thesis_progress FOR SELECT USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(thesis_id)
  OR public.is_assigned_examiner(thesis_id)
);

DROP POLICY IF EXISTS "progress_write" ON public.thesis_progress;
CREATE POLICY "progress_write" ON public.thesis_progress FOR ALL USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(thesis_id)
);

-- Supervision Sessions (Guidance) RLS
DROP POLICY IF EXISTS "guidance_select" ON public.supervision_sessions;
CREATE POLICY "guidance_select" ON public.supervision_sessions FOR SELECT USING (
  student_id = auth.uid()
  OR lecturer_id = auth.uid()
  OR public.is_assigned_supervisor(thesis_id)
  OR public.is_program_admin()
);

DROP POLICY IF EXISTS "guidance_insert" ON public.supervision_sessions;
CREATE POLICY "guidance_insert" ON public.supervision_sessions FOR INSERT WITH CHECK (
  student_id = auth.uid() OR lecturer_id = auth.uid() OR public.is_program_admin()
);

DROP POLICY IF EXISTS "guidance_update" ON public.supervision_sessions;
CREATE POLICY "guidance_update" ON public.supervision_sessions FOR UPDATE USING (
  student_id = auth.uid()
  OR lecturer_id = auth.uid()
  OR public.is_assigned_supervisor(thesis_id)
  OR public.is_program_admin()
);

-- Seminar Registrations RLS
DROP POLICY IF EXISTS "seminar_select" ON public.seminar_registrations;
CREATE POLICY "seminar_select" ON public.seminar_registrations FOR SELECT USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(thesis_id)
  OR public.is_assigned_examiner(thesis_id)
);

DROP POLICY IF EXISTS "seminar_write" ON public.seminar_registrations;
CREATE POLICY "seminar_write" ON public.seminar_registrations FOR ALL USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(thesis_id)
);

-- Defense Registrations RLS
DROP POLICY IF EXISTS "defense_select" ON public.defense_registrations;
CREATE POLICY "defense_select" ON public.defense_registrations FOR SELECT USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(thesis_id)
  OR public.is_assigned_examiner(thesis_id)
);

DROP POLICY IF EXISTS "defense_write" ON public.defense_registrations;
CREATE POLICY "defense_write" ON public.defense_registrations FOR ALL USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(thesis_id)
);

-- Exam Schedules & Examiners RLS
DROP POLICY IF EXISTS "schedules_select" ON public.exam_schedules;
CREATE POLICY "schedules_select" ON public.exam_schedules FOR SELECT USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(thesis_id)
  OR public.is_assigned_examiner(thesis_id)
);

DROP POLICY IF EXISTS "schedules_admin_write" ON public.exam_schedules;
CREATE POLICY "schedules_admin_write" ON public.exam_schedules FOR ALL USING (
  public.is_program_admin()
);

DROP POLICY IF EXISTS "examiners_select" ON public.examiner_assignments;
CREATE POLICY "examiners_select" ON public.examiner_assignments FOR SELECT USING (
  lecturer_id = auth.uid()
  OR public.is_program_admin()
  OR EXISTS (SELECT 1 FROM public.thesis_submissions t WHERE t.id = thesis_id AND t.student_id = auth.uid())
);

DROP POLICY IF EXISTS "examiners_write" ON public.examiner_assignments;
CREATE POLICY "examiners_write" ON public.examiner_assignments FOR ALL USING (
  public.is_program_admin() OR lecturer_id = auth.uid()
);

-- Exam Scores RLS (Students can view their scores; ONLY assigned strict examiners or admins can grade)
DROP POLICY IF EXISTS "scores_select" ON public.exam_scores;
CREATE POLICY "scores_select" ON public.exam_scores FOR SELECT USING (
  examiner_id = auth.uid()
  OR public.is_program_admin()
  OR EXISTS (SELECT 1 FROM public.thesis_submissions t WHERE t.id = thesis_id AND t.student_id = auth.uid())
  OR public.is_assigned_supervisor(thesis_id)
);

DROP POLICY IF EXISTS "scores_insert_examiner" ON public.exam_scores;
CREATE POLICY "scores_insert_examiner" ON public.exam_scores FOR INSERT WITH CHECK (
  public.is_program_admin()
  OR (
    examiner_id = auth.uid()
    AND (
      public.is_strict_examiner(thesis_id)
      OR EXISTS (
        SELECT 1 FROM public.examiner_assignments ea
        WHERE ea.schedule_id = exam_scores.schedule_id
          AND ea.thesis_id = exam_scores.thesis_id
          AND ea.lecturer_id = auth.uid()
          AND ea.examiner_role IN ('chair', 'examiner_1', 'examiner_2')
          AND COALESCE(public.current_user_role() <> 'supervisor', TRUE)
      )
    )
  )
);

DROP POLICY IF EXISTS "scores_update_examiner" ON public.exam_scores;
CREATE POLICY "scores_update_examiner" ON public.exam_scores FOR UPDATE USING (
  public.is_program_admin()
  OR (
    examiner_id = auth.uid()
    AND (
      public.is_strict_examiner(thesis_id)
      OR EXISTS (
        SELECT 1 FROM public.examiner_assignments ea
        WHERE ea.schedule_id = exam_scores.schedule_id
          AND ea.thesis_id = exam_scores.thesis_id
          AND ea.lecturer_id = auth.uid()
          AND ea.examiner_role IN ('chair', 'examiner_1', 'examiner_2')
          AND COALESCE(public.current_user_role() <> 'supervisor', TRUE)
      )
    )
  )
) WITH CHECK (
  public.is_program_admin()
  OR (
    examiner_id = auth.uid()
    AND (
      public.is_strict_examiner(thesis_id)
      OR EXISTS (
        SELECT 1 FROM public.examiner_assignments ea
        WHERE ea.schedule_id = exam_scores.schedule_id
          AND ea.thesis_id = exam_scores.thesis_id
          AND ea.lecturer_id = auth.uid()
          AND ea.examiner_role IN ('chair', 'examiner_1', 'examiner_2')
          AND COALESCE(public.current_user_role() <> 'supervisor', TRUE)
      )
    )
  )
);

-- Thesis Revisions RLS (Post-Exam Revision Workflow: Student, Assigned Supervisors, Assigned Examiners, Admin)
ALTER TABLE public.thesis_revisions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "thesis_revisions_select" ON public.thesis_revisions;
CREATE POLICY "thesis_revisions_select" ON public.thesis_revisions FOR SELECT USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(thesis_id)
  OR public.is_assigned_examiner(thesis_id)
);

DROP POLICY IF EXISTS "thesis_revisions_insert" ON public.thesis_revisions;
CREATE POLICY "thesis_revisions_insert" ON public.thesis_revisions FOR INSERT WITH CHECK (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(thesis_id)
  OR public.is_strict_examiner(thesis_id)
);

DROP POLICY IF EXISTS "thesis_revisions_update" ON public.thesis_revisions;
CREATE POLICY "thesis_revisions_update" ON public.thesis_revisions FOR UPDATE USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(thesis_id)
  OR public.is_strict_examiner(thesis_id)
);

-- Thesis Revision Logs RLS (Append-only audit trail via trigger)
ALTER TABLE public.thesis_revision_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "thesis_revision_logs_select" ON public.thesis_revision_logs;
CREATE POLICY "thesis_revision_logs_select" ON public.thesis_revision_logs FOR SELECT USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(thesis_id)
  OR public.is_assigned_examiner(thesis_id)
);

-- Plagiarism Checks RLS (No raw URL stored here; writes only by Admin or SECURITY DEFINER RPC)
DROP POLICY IF EXISTS "plagiarism_select" ON public.plagiarism_checks;
CREATE POLICY "plagiarism_select" ON public.plagiarism_checks FOR SELECT USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(thesis_id)
);

DROP POLICY IF EXISTS "plagiarism_insert_student" ON public.plagiarism_checks;
CREATE POLICY "plagiarism_insert_student" ON public.plagiarism_checks FOR INSERT WITH CHECK (
  public.is_program_admin()
);

DROP POLICY IF EXISTS "plagiarism_update" ON public.plagiarism_checks;
CREATE POLICY "plagiarism_update" ON public.plagiarism_checks FOR UPDATE USING (
  public.is_program_admin()
) WITH CHECK (
  public.is_program_admin()
);

DROP POLICY IF EXISTS "plagiarism_delete_admin" ON public.plagiarism_checks;
CREATE POLICY "plagiarism_delete_admin" ON public.plagiarism_checks FOR DELETE USING (
  public.is_program_admin()
);

-- STRICT ADMIN-ONLY RLS for raw plagiarism submission URLs (students NEVER SELECT/INSERT/UPDATE directly)
ALTER TABLE public.plagiarism_submission_urls ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "plag_urls_admin_only" ON public.plagiarism_submission_urls;
CREATE POLICY "plag_urls_admin_only" ON public.plagiarism_submission_urls FOR ALL
  USING (public.is_program_admin())
  WITH CHECK (public.is_program_admin());

-- STRICT ADMIN-ONLY RLS for draft plagiarism internal reviews (prevents leaking unpublished results)
ALTER TABLE public.plagiarism_internal_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "plag_internal_reviews_admin_only" ON public.plagiarism_internal_reviews;
CREATE POLICY "plag_internal_reviews_admin_only" ON public.plagiarism_internal_reviews FOR ALL
  USING (public.is_program_admin())
  WITH CHECK (public.is_program_admin());

-- Plagiarism Status Logs RLS (append-only via RPC; students only see own public entries)
ALTER TABLE public.plagiarism_status_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "plag_logs_select" ON public.plagiarism_status_logs;
CREATE POLICY "plag_logs_select" ON public.plagiarism_status_logs FOR SELECT USING (
  public.is_program_admin()
  OR (student_id = auth.uid() AND is_public = TRUE)
);

DROP POLICY IF EXISTS "plag_logs_insert_admin" ON public.plagiarism_status_logs;
CREATE POLICY "plag_logs_insert_admin" ON public.plagiarism_status_logs FOR INSERT WITH CHECK (
  public.is_program_admin()
);

-- Graduation / Yudisium RLS
DROP POLICY IF EXISTS "graduation_select" ON public.graduation_records;
CREATE POLICY "graduation_select" ON public.graduation_records FOR SELECT USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(thesis_id)
);

DROP POLICY IF EXISTS "graduation_insert_student" ON public.graduation_records;
CREATE POLICY "graduation_insert_student" ON public.graduation_records FOR INSERT WITH CHECK (
  student_id = auth.uid() OR public.is_program_admin()
);

DROP POLICY IF EXISTS "graduation_update" ON public.graduation_records;
CREATE POLICY "graduation_update" ON public.graduation_records FOR UPDATE USING (
  (student_id = auth.uid() AND status IN ('incomplete', 'revision_required'))
  OR public.is_program_admin()
);

-- Notifications RLS
DROP POLICY IF EXISTS "notifications_select_own" ON public.notifications;
CREATE POLICY "notifications_select_own" ON public.notifications FOR SELECT USING (user_id = auth.uid());

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own" ON public.notifications FOR UPDATE USING (user_id = auth.uid());

DROP POLICY IF EXISTS "notifications_delete_own" ON public.notifications;
CREATE POLICY "notifications_delete_own" ON public.notifications FOR DELETE USING (user_id = auth.uid());

DROP POLICY IF EXISTS "notifications_insert_auth" ON public.notifications;
CREATE POLICY "notifications_insert_auth" ON public.notifications FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- Activity Logs RLS (Immutable: read-only for admins & own logs, insert via RPC)
DROP POLICY IF EXISTS "activity_logs_select" ON public.activity_logs;
CREATE POLICY "activity_logs_select" ON public.activity_logs FOR SELECT USING (
  user_id = auth.uid() OR public.is_program_admin()
);

DROP POLICY IF EXISTS "activity_logs_insert" ON public.activity_logs;
CREATE POLICY "activity_logs_insert" ON public.activity_logs FOR INSERT WITH CHECK (
  auth.uid() IS NOT NULL
);

-- Official Decrees RLS (Student strictly reads/downloads own decrees; modifications & v2+ re-issuance strictly admin-only)
ALTER TABLE public.official_decrees ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "official_decrees_select" ON public.official_decrees;
CREATE POLICY "official_decrees_select" ON public.official_decrees FOR SELECT USING (
  student_id = auth.uid() OR public.is_program_admin()
);

DROP POLICY IF EXISTS "official_decrees_insert" ON public.official_decrees;
CREATE POLICY "official_decrees_insert" ON public.official_decrees FOR INSERT WITH CHECK (
  public.is_program_admin()
  OR (
    student_id = auth.uid()
    AND version_number = 1
    AND is_latest = TRUE
    AND NOT EXISTS (
      SELECT 1 FROM public.official_decrees od
      WHERE od.thesis_id = official_decrees.thesis_id
        AND od.decree_type = official_decrees.decree_type
    )
    AND public.can_student_bootstrap_decree(official_decrees.thesis_id, official_decrees.decree_type)
  )
);

DROP POLICY IF EXISTS "official_decrees_update_admin" ON public.official_decrees;
CREATE POLICY "official_decrees_update_admin" ON public.official_decrees FOR UPDATE USING (
  public.is_program_admin()
);

DROP POLICY IF EXISTS "official_decrees_delete_admin" ON public.official_decrees;
CREATE POLICY "official_decrees_delete_admin" ON public.official_decrees FOR DELETE USING (
  public.is_program_admin()
);

-- Decree Number Sequences RLS (Atomic numbering managed via SECURITY DEFINER RPCs; admins may read)
ALTER TABLE public.decree_number_sequences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "decree_number_sequences_select_admin" ON public.decree_number_sequences;
CREATE POLICY "decree_number_sequences_select_admin" ON public.decree_number_sequences FOR SELECT USING (
  public.is_program_admin()
);

-- Graduation Certificates RLS (Students strictly read own; ONLY Admin inserts, updates, revokes, or deletes)
ALTER TABLE public.graduation_certificates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "graduation_certificates_select" ON public.graduation_certificates;
CREATE POLICY "graduation_certificates_select" ON public.graduation_certificates FOR SELECT USING (
  student_id = auth.uid() OR public.is_program_admin()
);

DROP POLICY IF EXISTS "graduation_certificates_insert_admin" ON public.graduation_certificates;
CREATE POLICY "graduation_certificates_insert_admin" ON public.graduation_certificates FOR INSERT WITH CHECK (
  public.is_program_admin()
);

DROP POLICY IF EXISTS "graduation_certificates_update_admin" ON public.graduation_certificates;
CREATE POLICY "graduation_certificates_update_admin" ON public.graduation_certificates FOR UPDATE USING (
  public.is_program_admin()
) WITH CHECK (
  public.is_program_admin()
);

DROP POLICY IF EXISTS "graduation_certificates_delete_admin" ON public.graduation_certificates;
CREATE POLICY "graduation_certificates_delete_admin" ON public.graduation_certificates FOR DELETE USING (
  public.is_program_admin()
);

-- Internal Password Reset Security Tables (Strictly locked down; accessed only via SECURITY DEFINER RPCs)
ALTER TABLE public.password_reset_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "password_reset_challenges_deny_direct" ON public.password_reset_challenges;
CREATE POLICY "password_reset_challenges_deny_direct" ON public.password_reset_challenges FOR ALL USING (FALSE) WITH CHECK (FALSE);

DROP POLICY IF EXISTS "password_reset_attempts_deny_direct" ON public.password_reset_attempts;
CREATE POLICY "password_reset_attempts_deny_direct" ON public.password_reset_attempts FOR ALL USING (FALSE) WITH CHECK (FALSE);

DROP POLICY IF EXISTS "password_reset_tokens_deny_direct" ON public.password_reset_tokens;
CREATE POLICY "password_reset_tokens_deny_direct" ON public.password_reset_tokens FOR ALL USING (FALSE) WITH CHECK (FALSE);

-- Defense Checklist Status & Audit Log RLS (Verified statuses updated strictly via SECURITY DEFINER RPCs)
ALTER TABLE public.defense_requirement_statuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.defense_checklist_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "def_req_statuses_select" ON public.defense_requirement_statuses;
CREATE POLICY "def_req_statuses_select" ON public.defense_requirement_statuses FOR SELECT USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(thesis_id)
  OR public.is_assigned_examiner(thesis_id)
);

DROP POLICY IF EXISTS "def_req_statuses_write_admin" ON public.defense_requirement_statuses;
CREATE POLICY "def_req_statuses_write_admin" ON public.defense_requirement_statuses FOR ALL USING (
  public.is_program_admin()
);

DROP POLICY IF EXISTS "def_chk_logs_select" ON public.defense_checklist_logs;
CREATE POLICY "def_chk_logs_select" ON public.defense_checklist_logs FOR SELECT USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(thesis_id)
);

-- Document Verifications RLS (Admin inserts/reads/updates; public QR lookup goes strictly via verify_official_document RPC)
ALTER TABLE public.document_verifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "document_verifications_select_admin" ON public.document_verifications;
CREATE POLICY "document_verifications_select_admin" ON public.document_verifications FOR SELECT USING (
  public.is_program_admin()
);

DROP POLICY IF EXISTS "document_verifications_insert_admin" ON public.document_verifications;
CREATE POLICY "document_verifications_insert_admin" ON public.document_verifications FOR INSERT WITH CHECK (
  public.is_program_admin()
);

DROP POLICY IF EXISTS "document_verifications_update_admin" ON public.document_verifications;
CREATE POLICY "document_verifications_update_admin" ON public.document_verifications FOR UPDATE USING (
  public.is_program_admin()
) WITH CHECK (
  public.is_program_admin()
);

-- ============================================================================
-- SECTION 6B: POSTGRESQL TABLE, SCHEMA & SEQUENCE GRANTS (REQUIRED FOR SUPABASE)
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Publicly readable reference & configuration tables (RLS still enforced)
GRANT SELECT ON
  public.roles,
  public.departments,
  public.programs,
  public.academic_periods,
  public.submission_requirements,
  public.system_settings
TO anon, authenticated;

-- Authenticated read/write permissions (RLS enforces strict per-user & role access)
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.roles,
  public.departments,
  public.programs,
  public.academic_periods,
  public.submission_requirements,
  public.system_settings,
  public.profiles,
  public.thesis_submissions,
  public.thesis_supervisors,
  public.thesis_documents,
  public.document_reviews,
  public.thesis_progress,
  public.supervision_sessions,
  public.seminar_registrations,
  public.defense_registrations,
  public.exam_schedules,
  public.examiner_assignments,
  public.exam_scores,
  public.plagiarism_checks,
  public.graduation_records,
  public.notifications,
  public.official_decrees,
  public.graduation_certificates,
  public.thesis_revisions,
  public.defense_requirement_statuses,
  public.document_verifications
TO authenticated;

-- Activity logs, defense checklist logs & thesis revision logs remain immutable (append-only)
GRANT SELECT, INSERT ON public.activity_logs TO authenticated;
GRANT SELECT ON public.defense_checklist_logs TO authenticated;
GRANT SELECT ON public.thesis_revision_logs TO authenticated;
GRANT SELECT ON public.plagiarism_status_logs TO authenticated;
GRANT SELECT ON public.decree_number_sequences TO authenticated;

-- Intentionally DO NOT grant direct student access to plagiarism_submission_urls or plagiarism_internal_reviews
-- (Access goes exclusively through admin-guarded RLS & SECURITY DEFINER RPCs)
REVOKE ALL ON public.plagiarism_submission_urls FROM anon, PUBLIC;
REVOKE ALL ON public.plagiarism_internal_reviews FROM anon, PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.plagiarism_submission_urls TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.plagiarism_internal_reviews TO authenticated;

GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO service_role;

-- ============================================================================
-- SECTION 7: PRIVATE STORAGE BUCKETS & STORAGE RLS
-- ============================================================================

INSERT INTO storage.buckets (id, name, public)
VALUES
  ('avatars', 'avatars', FALSE),
  ('thesis-documents', 'thesis-documents', FALSE),
  ('thesis-proposals', 'thesis-proposals', FALSE),
  ('seminar-documents', 'seminar-documents', FALSE),
  ('defense-documents', 'defense-documents', FALSE),
  ('plagiarism-documents', 'plagiarism-documents', FALSE),
  ('graduation-documents', 'graduation-documents', FALSE),
  ('official-decrees', 'official-decrees', FALSE),
  ('graduation-certificates', 'graduation-certificates', FALSE)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "storage_authenticated_upload" ON storage.objects;
CREATE POLICY "storage_authenticated_upload"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  (
    bucket_id = 'graduation-certificates'
    AND public.is_program_admin()
  )
  OR (
    bucket_id IN (
      'avatars', 'thesis-documents', 'thesis-proposals',
      'seminar-documents', 'defense-documents', 'plagiarism-documents', 'graduation-documents',
      'official-decrees'
    )
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_program_admin()
    )
  )
);

DROP POLICY IF EXISTS "storage_authenticated_read" ON storage.objects;
CREATE POLICY "storage_authenticated_read"
ON storage.objects FOR SELECT
TO authenticated
USING (
  (
    bucket_id IN ('official-decrees', 'graduation-certificates')
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_program_admin()
    )
  )
  OR (
    bucket_id IN (
      'avatars', 'thesis-documents', 'thesis-proposals',
      'seminar-documents', 'defense-documents', 'plagiarism-documents', 'graduation-documents'
    )
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_program_admin()
      OR public.is_lecturer()
      OR bucket_id = 'avatars'
    )
  )
);

DROP POLICY IF EXISTS "storage_authenticated_update" ON storage.objects;
CREATE POLICY "storage_authenticated_update"
ON storage.objects FOR UPDATE
TO authenticated
USING (
  (
    bucket_id IN ('official-decrees', 'graduation-certificates')
    AND public.is_program_admin()
  )
  OR (
    bucket_id NOT IN ('official-decrees', 'graduation-certificates')
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_program_admin()
    )
  )
);

DROP POLICY IF EXISTS "storage_authenticated_delete" ON storage.objects;
CREATE POLICY "storage_authenticated_delete"
ON storage.objects FOR DELETE
TO authenticated
USING (
  (
    bucket_id IN ('official-decrees', 'graduation-certificates')
    AND public.is_program_admin()
  )
  OR (
    bucket_id NOT IN ('official-decrees', 'graduation-certificates')
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_program_admin()
    )
  )
);

-- ============================================================================
-- SECTION 8: SUPABASE REALTIME PUBLICATION
-- ============================================================================

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles',
    'academic_periods',
    'departments',
    'programs',
    'submission_requirements',
    'thesis_submissions',
    'thesis_supervisors',
    'thesis_progress',
    'supervision_sessions',
    'thesis_documents',
    'document_reviews',
    'seminar_registrations',
    'defense_registrations',
    'exam_schedules',
    'examiner_assignments',
    'exam_scores',
    'plagiarism_checks',
    'graduation_records',
    'notifications',
    'system_settings',
    'official_decrees',
    'graduation_certificates',
    'thesis_revisions',
    'thesis_revision_logs',
    'defense_requirement_statuses',
    'defense_checklist_logs',
    'document_verifications'
  ]
  LOOP
    BEGIN
      EXECUTE format('ALTER TABLE public.%I REPLICA IDENTITY FULL;', tbl);
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END LOOP;
END $$;

-- ============================================================================
-- SECTION 9: STRUCTURAL SEED DATA (ROLES, FACULTIES, PROGRAMS, PERIOD, SETTINGS)
-- ============================================================================

INSERT INTO public.roles (code, name, description, permissions) VALUES
  ('super_admin', 'Super Admin', 'Full institutional system administration across all faculties and programs.', '["*"]'::jsonb),
  ('program_admin', 'Admin Program Studi', 'Manages students, lecturers, submissions, scheduling, scoring, plagiarism, and yudisium for assigned program.', '["program.*"]'::jsonb),
  ('supervisor', 'Dosen Pembimbing', 'Supervises assigned students, conducts guidance sessions, and reviews/confirms sequential chapters 1-5.', '["supervision.*"]'::jsonb),
  ('examiner', 'Dosen Penguji', 'Evaluates final thesis examinations, submits rubric scores, and verifies post-exam thesis revisions.', '["examination.*"]'::jsonb),
  ('student', 'Mahasiswa', 'Submits thesis title, uploads sequential chapters, attends guidance, registers for final exam, revision, and yudisium.', '["thesis.*"]'::jsonb)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.departments (code, name, dean_name) VALUES
  ('FT', 'Fakultas Teknik', 'Prof. Dr. Ir. Hendra Kusuma, M.T.'),
  ('FEB', 'Fakultas Ekonomi dan Bisnis', 'Dr. Ratna Sari Dewi, M.Si.'),
  ('FISIP', 'Fakultas Ilmu Sosial dan Ilmu Politik', 'Dr. Ahmad Fauzi, M.Si.')
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.programs (department_id, code, name, degree_level, min_sks, min_gpa, max_plagiarism_pct, max_supervisors, min_guidance_sessions)
SELECT id, 'IF', 'Informatika', 'S1', 110, 2.75, 25.00, 2, 8 FROM public.departments WHERE code = 'FT'
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.programs (department_id, code, name, degree_level, min_sks, min_gpa, max_plagiarism_pct, max_supervisors, min_guidance_sessions)
SELECT id, 'SI', 'Sistem Informasi', 'S1', 110, 2.75, 25.00, 2, 8 FROM public.departments WHERE code = 'FT'
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.programs (department_id, code, name, degree_level, min_sks, min_gpa, max_plagiarism_pct, max_supervisors, min_guidance_sessions)
SELECT id, 'MJ', 'Manajemen', 'S1', 114, 2.75, 20.00, 2, 8 FROM public.departments WHERE code = 'FEB'
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.programs (department_id, code, name, degree_level, min_sks, min_gpa, max_plagiarism_pct, max_supervisors, min_guidance_sessions)
SELECT id, 'AK', 'Akuntansi', 'S1', 114, 2.80, 20.00, 2, 8 FROM public.departments WHERE code = 'FEB'
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.programs (department_id, code, name, degree_level, min_sks, min_gpa, max_plagiarism_pct, max_supervisors, min_guidance_sessions)
SELECT id, 'IK', 'Ilmu Komunikasi', 'S1', 110, 2.75, 25.00, 2, 8 FROM public.departments WHERE code = 'FISIP'
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.programs (department_id, code, name, degree_level, min_sks, min_gpa, max_plagiarism_pct, max_supervisors, min_guidance_sessions)
SELECT id, 'HI', 'Hubungan Internasional', 'S1', 110, 2.80, 25.00, 2, 8 FROM public.departments WHERE code = 'FISIP'
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.academic_periods (code, name, academic_year, semester, start_date, end_date, submission_open, submission_close, is_active)
VALUES
  ('2026-1', 'Semester Ganjil 2026/2027', '2026/2027', 'Ganjil', '2026-09-01', '2027-01-31', '2026-09-01', '2026-12-31', TRUE)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.system_settings (app_name, favicon_url, active_period_id, max_supervisors, max_examiners, default_min_sks, default_min_gpa, default_max_plagiarism_pct, max_upload_mb)
SELECT
  'TAFlow',
  'data:image/svg+xml;utf8,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2064%2064%22%20fill%3D%22none%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22bg1%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%2264%22%20y2%3D%2264%22%20gradientUnits%3D%22userSpaceOnUse%22%3E%3Cstop%20offset%3D%220%25%22%20stop-color%3D%22%230F172A%22%2F%3E%3Cstop%20offset%3D%22100%25%22%20stop-color%3D%22%231D4ED8%22%2F%3E%3C%2FlinearGradient%3E%3ClinearGradient%20id%3D%22cy1%22%20x1%3D%2216%22%20y1%3D%2216%22%20x2%3D%2250%22%20y2%3D%2250%22%20gradientUnits%3D%22userSpaceOnUse%22%3E%3Cstop%20offset%3D%220%25%22%20stop-color%3D%22%2338BDF8%22%2F%3E%3Cstop%20offset%3D%22100%25%22%20stop-color%3D%22%2306B6D4%22%2F%3E%3C%2FlinearGradient%3E%3C%2Fdefs%3E%3Crect%20width%3D%2264%22%20height%3D%2264%22%20rx%3D%2216%22%20fill%3D%22url(%23bg1)%22%2F%3E%3Cpath%20d%3D%22M32%2011L49%2018.5V31.5C49%2042.2%2041.7%2050.8%2032%2054C22.3%2050.8%2015%2042.2%2015%2031.5V18.5L32%2011Z%22%20stroke%3D%22url(%23cy1)%22%20stroke-width%3D%222.75%22%20fill%3D%22%230F172A%22%20fill-opacity%3D%220.45%22%2F%3E%3Cpath%20d%3D%22M23%2026H41M32%2026V42%22%20stroke%3D%22%23FFFFFF%22%20stroke-width%3D%223.2%22%20stroke-linecap%3D%22round%22%2F%3E%3Cpath%20d%3D%22M24%2038C28.5%2034.5%2035.5%2034.5%2040%2038%22%20stroke%3D%22%2322D3EE%22%20stroke-width%3D%222.6%22%20stroke-linecap%3D%22round%22%2F%3E%3C%2Fsvg%3E',
  id, 2, 3, 110, 2.75, 25.00, 25
FROM public.academic_periods WHERE code = '2026-1'
AND NOT EXISTS (SELECT 1 FROM public.system_settings);

-- Default configurable submission requirements
INSERT INTO public.submission_requirements (program_id, stage, title, description, requirement_type, rule_key, rule_value, is_required, sort_order)
SELECT NULL, 'title_submission', 'Status Mahasiswa Aktif', 'Mahasiswa terdaftar aktif pada semester berjalan.', 'academic', 'active_status', 'active', TRUE, 1
WHERE NOT EXISTS (SELECT 1 FROM public.submission_requirements WHERE stage = 'title_submission' AND rule_key = 'active_status');

INSERT INTO public.submission_requirements (program_id, stage, title, description, requirement_type, rule_key, rule_value, is_required, sort_order)
SELECT NULL, 'title_submission', 'Minimum SKS Lulus', 'Telah menempuh dan lulus minimal SKS sesuai ketentuan program studi.', 'academic', 'min_sks', '110', TRUE, 2
WHERE NOT EXISTS (SELECT 1 FROM public.submission_requirements WHERE stage = 'title_submission' AND rule_key = 'min_sks');

INSERT INTO public.submission_requirements (program_id, stage, title, description, requirement_type, rule_key, rule_value, is_required, sort_order)
SELECT NULL, 'title_submission', 'Minimum IPK', 'Memenuhi batas minimal Indeks Prestasi Kumulatif (IPK).', 'academic', 'min_gpa', '2.75', TRUE, 3
WHERE NOT EXISTS (SELECT 1 FROM public.submission_requirements WHERE stage = 'title_submission' AND rule_key = 'min_gpa');

-- Remove 'Lulus Mata Kuliah Metodologi Penelitian' requirement permanently
DELETE FROM public.submission_requirements
WHERE LOWER(TRIM(title)) = 'lulus mata kuliah metodologi penelitian'
   OR (stage = 'title_submission' AND rule_key = 'mandatory_course' AND LOWER(TRIM(COALESCE(rule_value, ''))) = 'metodologi penelitian');

-- Deactivate deprecated seminar_proposal requirements cleanly with explicit WHERE
UPDATE public.submission_requirements
SET is_active = FALSE
WHERE stage = 'seminar_proposal';

INSERT INTO public.submission_requirements (program_id, stage, title, description, requirement_type, rule_key, rule_value, is_required, sort_order)
SELECT NULL, 'defense_registration', 'Seluruh Bab 1 - 5 Dikonfirmasi', 'Seluruh bab tugas akhir (BAB I s/d BAB V) telah diperiksa dan dikonfirmasi oleh dosen pembimbing.', 'document', 'chapters_approved', '5', TRUE, 1
WHERE NOT EXISTS (SELECT 1 FROM public.submission_requirements WHERE stage = 'defense_registration' AND rule_key = 'chapters_approved');

INSERT INTO public.submission_requirements (program_id, stage, title, description, requirement_type, rule_key, rule_value, is_required, sort_order)
SELECT NULL, 'defense_registration', 'Kuota Bimbingan Terpenuhi', 'Minimal 8 sesi bimbingan berstatus selesai.', 'guidance', 'min_guidance', '8', TRUE, 2
WHERE NOT EXISTS (SELECT 1 FROM public.submission_requirements WHERE stage = 'defense_registration' AND rule_key = 'min_guidance');

INSERT INTO public.submission_requirements (program_id, stage, title, description, requirement_type, rule_key, rule_value, is_required, sort_order)
SELECT NULL, 'defense_registration', 'Persetujuan Pembimbing', 'Dosen Pembimbing 1 dan Pembimbing 2 telah memberikan persetujuan sidang.', 'academic', 'supervisor_approval', 'true', TRUE, 3
WHERE NOT EXISTS (SELECT 1 FROM public.submission_requirements WHERE stage = 'defense_registration' AND rule_key = 'supervisor_approval');

-- ============================================================================
-- SECTION 10: URL-ONLY PLAGIARISM VERIFICATION RPCs (STRICT ZERO-URL-LEAK)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.submit_plagiarism_url(
  p_thesis_id UUID,
  p_document_url TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_thesis public.thesis_submissions%ROWTYPE;
  v_student public.profiles%ROWTYPE;
  v_program public.programs%ROWTYPE;
  v_existing public.plagiarism_checks%ROWTYPE;
  v_clean_url TEXT := TRIM(COALESCE(p_document_url, ''));
  v_max_pct NUMERIC(5,2) := 25.00;
  v_next_ver INTEGER := 1;
  v_check_id UUID;
  v_prev_status TEXT := 'not_submitted';
  v_now TIMESTAMPTZ := NOW();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk mengirim URL dokumen.';
  END IF;

  IF v_clean_url = '' OR LENGTH(v_clean_url) > 2048 THEN
    RAISE EXCEPTION 'URL dokumen wajib diisi dan tidak boleh melebihi 2048 karakter.';
  END IF;

  IF v_clean_url !~* '^https?://[a-z0-9.-]+(:[0-9]+)?([/?#][^\s]*)?$' THEN
    RAISE EXCEPTION 'Format URL tidak valid. Gunakan URL lengkap yang diawali http:// atau https:// tanpa spasi.';
  END IF;

  IF v_clean_url ~* '^(javascript|data|file|vbscript|blob):' THEN
    RAISE EXCEPTION 'Skema URL tidak diizinkan demi keamanan.';
  END IF;

  IF v_clean_url ~* '^https?://[^/]*@' THEN
    RAISE EXCEPTION 'URL tidak boleh menyertakan kredensial login.';
  END IF;

  SELECT * INTO v_thesis
  FROM public.thesis_submissions ts
  WHERE ts.id = p_thesis_id
  LIMIT 1;

  IF v_thesis.id IS NULL THEN
    RAISE EXCEPTION 'Data tugas akhir tidak ditemukan.';
  END IF;

  IF v_thesis.student_id <> v_uid THEN
    RAISE EXCEPTION 'Anda tidak memiliki hak akses untuk mengirim URL pada tugas akhir ini.';
  END IF;

  SELECT * INTO v_student FROM public.profiles p WHERE p.id = v_uid LIMIT 1;
  IF v_thesis.program_id IS NOT NULL THEN
    SELECT * INTO v_program FROM public.programs pr WHERE pr.id = v_thesis.program_id LIMIT 1;
  END IF;

  v_max_pct := COALESCE(
    v_program.max_plagiarism_pct,
    (SELECT ss.default_max_plagiarism_pct FROM public.system_settings ss LIMIT 1),
    25.00
  );

  SELECT * INTO v_existing
  FROM public.plagiarism_checks pc
  WHERE pc.thesis_id = p_thesis_id
  ORDER BY pc.created_at DESC
  LIMIT 1;

  IF v_existing.id IS NOT NULL THEN
    IF v_existing.status IN ('pending_verification', 'under_verification', 'approved') THEN
      RAISE EXCEPTION 'Pengajuan URL sedang diproses atau sudah selesai diverifikasi. Tunggu hingga Admin meminta revisi URL jika perlu mengirim ulang.';
    END IF;

    v_check_id := v_existing.id;
    v_prev_status := v_existing.status;
    v_next_ver := COALESCE(v_existing.url_version, 0) + 1;

    -- Reset published snapshot cleanly when student submits a revised URL
    UPDATE public.plagiarism_checks
    SET
      submission_mode = 'url',
      has_submitted_url = TRUE,
      url_received_at = v_now,
      url_version = v_next_ver,
      max_allowed_percent = v_max_pct,
      tool_used = 'URL Verification (Admin Review)',
      status = 'pending_verification',
      similarity_percent = NULL,
      reviewer_notes = NULL,
      recommendation = NULL,
      checked_by_name = NULL,
      verified_by = NULL,
      verified_at = NULL,
      is_result_published = FALSE,
      published_at = NULL,
      published_by = NULL,
      submitted_at = v_now,
      updated_at = v_now
    WHERE id = v_check_id;
  ELSE
    INSERT INTO public.plagiarism_checks (
      thesis_id, student_id, max_allowed_percent, tool_used,
      submission_mode, has_submitted_url, url_received_at, url_version,
      status, submitted_at, is_result_published
    ) VALUES (
      p_thesis_id, v_uid, v_max_pct, 'URL Verification (Admin Review)',
      'url', TRUE, v_now, 1,
      'pending_verification', v_now, FALSE
    )
    RETURNING id INTO v_check_id;
    v_next_ver := 1;
  END IF;

  -- Mark previous URL versions as non-latest and save new URL into Admin-only table
  UPDATE public.plagiarism_submission_urls
  SET is_latest = FALSE
  WHERE plagiarism_check_id = v_check_id
    AND is_latest = TRUE;

  INSERT INTO public.plagiarism_submission_urls (
    plagiarism_check_id, thesis_id, student_id, document_url, version_number, is_latest, submitted_at
  ) VALUES (
    v_check_id, p_thesis_id, v_uid, v_clean_url, v_next_ver, TRUE, v_now
  );

  -- Audit log (NO raw URL)
  INSERT INTO public.plagiarism_status_logs (
    plagiarism_check_id, thesis_id, student_id, previous_status, new_status,
    actor_id, actor_name, actor_role, notes, is_public, created_at
  ) VALUES (
    v_check_id, p_thesis_id, v_uid, v_prev_status, 'pending_verification',
    v_uid, COALESCE(v_student.full_name, 'Mahasiswa'), 'student',
    CASE WHEN v_next_ver > 1 THEN format('Mahasiswa mengirim pembaruan URL dokumen (pengiriman #%s).', v_next_ver)
         ELSE 'URL dokumen telah diterima oleh sistem dan menunggu verifikasi Admin.' END,
    TRUE, v_now
  );

  -- Safe notification to student (NO raw URL)
  INSERT INTO public.notifications (
    user_id, title, message, category, entity_type, entity_id,
    actor_id, actor_name, actor_role, source_category, target_page
  ) VALUES (
    v_uid,
    'URL Verifikasi Plagiasi Diterima',
    'URL dokumen tugas akhir Anda telah berhasil diterima oleh Admin dan menunggu proses verifikasi. Demi keamanan, tautan asli disembunyikan dari tampilan mahasiswa.',
    'plagiarism', 'plagiarism_checks', v_check_id,
    v_uid, COALESCE(v_student.full_name, 'Mahasiswa'), 'student', 'sistem', 'plagiarism'
  );

  -- Safe notification to program admins (NO raw URL)
  INSERT INTO public.notifications (
    user_id, title, message, category, entity_type, entity_id,
    actor_id, actor_name, actor_role, source_category, target_page
  )
  SELECT
    p.id,
    'Pengajuan URL Verifikasi Plagiasi Baru',
    format('%s (%s) mengirim URL dokumen untuk verifikasi plagiasi. Silakan buka menu Verifikasi Plagiasi.',
      COALESCE(v_student.full_name, 'Mahasiswa'),
      COALESCE(v_student.nim_nip, '-')
    ),
    'plagiarism', 'plagiarism_checks', v_check_id,
    v_uid, COALESCE(v_student.full_name, 'Mahasiswa'), 'student', 'mahasiswa', 'admin-plagiarism'
  FROM public.profiles p
  WHERE p.role_code = 'program_admin'
    AND (v_thesis.program_id IS NULL OR p.program_id = v_thesis.program_id OR p.program_id IS NULL);

  -- Return ONLY safe confirmation metadata (NEVER echo document_url)
  RETURN jsonb_build_object(
    'id', v_check_id,
    'status', 'pending_verification',
    'has_submitted_url', TRUE,
    'url_received_at', v_now,
    'url_version', v_next_ver,
    'is_result_published', FALSE
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.submit_plagiarism_url(UUID, TEXT) TO authenticated;

-- Student-safe status & published result reader (ZERO URL leakage, ZERO unpublished drafts)
CREATE OR REPLACE FUNCTION public.get_my_plagiarism_status(p_thesis_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_thesis public.thesis_submissions%ROWTYPE;
  v_rec public.plagiarism_checks%ROWTYPE;
  v_logs JSONB := '[]'::jsonb;
  v_is_pub BOOLEAN := FALSE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.';
  END IF;

  SELECT * INTO v_thesis FROM public.thesis_submissions ts WHERE ts.id = p_thesis_id LIMIT 1;
  IF v_thesis.id IS NULL THEN
    RETURN NULL;
  END IF;

  IF v_thesis.student_id <> v_uid AND NOT public.is_program_admin() AND NOT public.is_assigned_supervisor(p_thesis_id) THEN
    RAISE EXCEPTION 'Akses ditolak.';
  END IF;

  SELECT * INTO v_rec
  FROM public.plagiarism_checks pc
  WHERE pc.thesis_id = p_thesis_id
  ORDER BY pc.created_at DESC
  LIMIT 1;

  IF v_rec.id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', l.id,
      'previous_status', l.previous_status,
      'new_status', l.new_status,
      'notes', l.notes,
      'actor_role', l.actor_role,
      'created_at', l.created_at
    ) ORDER BY l.created_at DESC
  ), '[]'::jsonb)
  INTO v_logs
  FROM public.plagiarism_status_logs l
  WHERE l.plagiarism_check_id = v_rec.id
    AND l.is_public = TRUE;

  v_is_pub := COALESCE(v_rec.is_result_published, FALSE);

  RETURN jsonb_build_object(
    'id', v_rec.id,
    'thesis_id', v_rec.thesis_id,
    'student_id', v_rec.student_id,
    'submission_mode', COALESCE(v_rec.submission_mode, 'url'),
    'has_submitted_url', COALESCE(v_rec.has_submitted_url, v_rec.status <> 'not_submitted'),
    'url_received_at', COALESCE(v_rec.url_received_at, v_rec.submitted_at),
    'url_version', COALESCE(v_rec.url_version, CASE WHEN v_rec.status <> 'not_submitted' THEN 1 ELSE 0 END),
    'max_allowed_percent', v_rec.max_allowed_percent,
    'status', v_rec.status,
    'is_result_published', v_is_pub,
    'published_at', CASE WHEN v_is_pub THEN v_rec.published_at ELSE NULL END,
    'similarity_percent', CASE WHEN v_is_pub THEN v_rec.similarity_percent ELSE NULL END,
    'reviewer_notes', CASE WHEN v_is_pub THEN v_rec.reviewer_notes ELSE NULL END,
    'recommendation', CASE WHEN v_is_pub THEN v_rec.recommendation ELSE NULL END,
    'checked_by_name', CASE WHEN v_is_pub THEN v_rec.checked_by_name ELSE NULL END,
    'verified_at', CASE WHEN v_is_pub THEN v_rec.verified_at ELSE NULL END,
    'submitted_at', v_rec.submitted_at,
    'created_at', v_rec.created_at,
    'updated_at', v_rec.updated_at,
    'history', v_logs
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_plagiarism_status(UUID) TO authenticated;

-- Admin-only listing with latest URL & draft review
CREATE OR REPLACE FUNCTION public.admin_list_plagiarism_submissions()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result JSONB := '[]'::jsonb;
BEGIN
  IF NOT public.is_program_admin() THEN
    RAISE EXCEPTION 'Akses khusus Administrator Program Studi / Super Admin.';
  END IF;

  SELECT COALESCE(jsonb_agg(row_json ORDER BY row_sort DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      COALESCE(pc.submitted_at, pc.created_at) AS row_sort,
      jsonb_build_object(
        'id', pc.id,
        'thesis_id', pc.thesis_id,
        'student_id', pc.student_id,
        'student_name', p.full_name,
        'student_nim', p.nim_nip,
        'program_name', pr.name,
        'thesis_title', ts.title,
        'submission_mode', COALESCE(pc.submission_mode, 'url'),
        'has_submitted_url', COALESCE(pc.has_submitted_url, u.id IS NOT NULL),
        'document_url', u.document_url,
        'url_version', COALESCE(pc.url_version, 0),
        'url_received_at', COALESCE(pc.url_received_at, u.submitted_at, pc.submitted_at),
        'url_history_count', (SELECT COUNT(*)::INTEGER FROM public.plagiarism_submission_urls hu WHERE hu.plagiarism_check_id = pc.id),
        'max_allowed_percent', pc.max_allowed_percent,
        'status', pc.status,
        'is_result_published', COALESCE(pc.is_result_published, FALSE),
        'published_at', pc.published_at,
        'similarity_percent', COALESCE(ir.draft_similarity_percent, pc.similarity_percent),
        'reviewer_notes', COALESCE(ir.draft_reviewer_notes, pc.reviewer_notes),
        'recommendation', COALESCE(ir.draft_recommendation, pc.recommendation),
        'checked_by_name', COALESCE(ir.checked_by_name, pc.checked_by_name),
        'verified_at', COALESCE(ir.checked_at, pc.verified_at),
        'submitted_at', pc.submitted_at,
        'created_at', pc.created_at
      ) AS row_json
    FROM public.plagiarism_checks pc
    LEFT JOIN public.profiles p ON p.id = pc.student_id
    LEFT JOIN public.thesis_submissions ts ON ts.id = pc.thesis_id
    LEFT JOIN public.programs pr ON pr.id = COALESCE(ts.program_id, p.program_id)
    LEFT JOIN LATERAL (
      SELECT su.id, su.document_url, su.submitted_at
      FROM public.plagiarism_submission_urls su
      WHERE su.plagiarism_check_id = pc.id
      ORDER BY su.is_latest DESC, su.version_number DESC
      LIMIT 1
    ) u ON TRUE
    LEFT JOIN public.plagiarism_internal_reviews ir ON ir.plagiarism_check_id = pc.id
  ) sub;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_list_plagiarism_submissions() TO authenticated;

-- Admin-only URL revision history
CREATE OR REPLACE FUNCTION public.admin_get_plagiarism_url_history(p_plagiarism_check_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_urls JSONB := '[]'::jsonb;
  v_logs JSONB := '[]'::jsonb;
BEGIN
  IF NOT public.is_program_admin() THEN
    RAISE EXCEPTION 'Akses khusus Administrator Program Studi / Super Admin.';
  END IF;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', su.id,
      'document_url', su.document_url,
      'version_number', su.version_number,
      'is_latest', su.is_latest,
      'submitted_at', su.submitted_at
    ) ORDER BY su.version_number DESC
  ), '[]'::jsonb)
  INTO v_urls
  FROM public.plagiarism_submission_urls su
  WHERE su.plagiarism_check_id = p_plagiarism_check_id;

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', l.id,
      'previous_status', l.previous_status,
      'new_status', l.new_status,
      'actor_name', l.actor_name,
      'actor_role', l.actor_role,
      'notes', l.notes,
      'is_public', l.is_public,
      'created_at', l.created_at
    ) ORDER BY l.created_at DESC
  ), '[]'::jsonb)
  INTO v_logs
  FROM public.plagiarism_status_logs l
  WHERE l.plagiarism_check_id = p_plagiarism_check_id;

  RETURN jsonb_build_object('urls', v_urls, 'logs', v_logs);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_get_plagiarism_url_history(UUID) TO authenticated;

-- Admin-only plagiarism verification update + optional publish to student
CREATE OR REPLACE FUNCTION public.admin_update_plagiarism_verification(
  p_plagiarism_check_id UUID,
  p_status TEXT,
  p_similarity_percent NUMERIC DEFAULT NULL,
  p_reviewer_notes TEXT DEFAULT NULL,
  p_recommendation TEXT DEFAULT NULL,
  p_publish BOOLEAN DEFAULT FALSE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_admin public.profiles%ROWTYPE;
  v_rec public.plagiarism_checks%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
  v_clean_notes TEXT := NULLIF(TRIM(COALESCE(p_reviewer_notes, '')), '');
  v_clean_reco TEXT := NULLIF(TRIM(COALESCE(p_recommendation, '')), '');
  v_status_label TEXT;
  v_should_publish BOOLEAN := COALESCE(p_publish, FALSE);
  v_log_notes TEXT;
BEGIN
  IF NOT public.is_program_admin() THEN
    RAISE EXCEPTION 'Akses khusus Administrator Program Studi / Super Admin.';
  END IF;

  IF p_status NOT IN ('pending_verification', 'under_verification', 'revision_required', 'rejected', 'approved') THEN
    RAISE EXCEPTION 'Status verifikasi plagiasi tidak valid.';
  END IF;

  IF p_similarity_percent IS NOT NULL AND (p_similarity_percent < 0 OR p_similarity_percent > 100) THEN
    RAISE EXCEPTION 'Persentase kemiripan harus berada di antara 0 dan 100.';
  END IF;

  SELECT * INTO v_admin FROM public.profiles p WHERE p.id = v_uid LIMIT 1;
  SELECT * INTO v_rec FROM public.plagiarism_checks pc WHERE pc.id = p_plagiarism_check_id LIMIT 1;

  IF v_rec.id IS NULL THEN
    RAISE EXCEPTION 'Data pengajuan verifikasi plagiasi tidak ditemukan.';
  END IF;

  IF p_status = 'approved' AND p_similarity_percent IS NOT NULL AND p_similarity_percent > v_rec.max_allowed_percent THEN
    RAISE EXCEPTION 'Persentase kemiripan (% persen) melebihi batas maksimal program studi (% persen).', p_similarity_percent, v_rec.max_allowed_percent;
  END IF;

  -- Save draft/working review inside Admin-only table so unpublished results never leak
  INSERT INTO public.plagiarism_internal_reviews (
    plagiarism_check_id, draft_similarity_percent, draft_reviewer_notes, draft_recommendation,
    checked_by, checked_by_name, checked_at, updated_at
  ) VALUES (
    v_rec.id, p_similarity_percent, v_clean_notes, v_clean_reco,
    v_uid, COALESCE(v_admin.full_name, 'Administrator'), v_now, v_now
  )
  ON CONFLICT (plagiarism_check_id) DO UPDATE SET
    draft_similarity_percent = EXCLUDED.draft_similarity_percent,
    draft_reviewer_notes = EXCLUDED.draft_reviewer_notes,
    draft_recommendation = EXCLUDED.draft_recommendation,
    checked_by = EXCLUDED.checked_by,
    checked_by_name = EXCLUDED.checked_by_name,
    checked_at = EXCLUDED.checked_at,
    updated_at = EXCLUDED.updated_at;

  -- Revision required & rejected notifications MUST communicate status/reason when published or directly actionable
  IF p_status IN ('revision_required', 'rejected') THEN
    v_should_publish := TRUE;
  END IF;

  IF v_should_publish THEN
    UPDATE public.plagiarism_checks
    SET
      status = p_status,
      similarity_percent = p_similarity_percent,
      reviewer_notes = v_clean_notes,
      recommendation = v_clean_reco,
      checked_by_name = COALESCE(v_admin.full_name, 'Administrator'),
      verified_by = v_uid,
      verified_at = v_now,
      is_result_published = TRUE,
      published_at = v_now,
      published_by = v_uid,
      updated_at = v_now
    WHERE id = v_rec.id;
  ELSE
    UPDATE public.plagiarism_checks
    SET
      status = p_status,
      verified_by = v_uid,
      is_result_published = FALSE,
      published_at = NULL,
      published_by = NULL,
      similarity_percent = NULL,
      reviewer_notes = NULL,
      recommendation = NULL,
      checked_by_name = NULL,
      verified_at = NULL,
      updated_at = v_now
    WHERE id = v_rec.id;
  END IF;

  v_status_label := CASE p_status
    WHEN 'under_verification' THEN 'Sedang Diverifikasi'
    WHEN 'revision_required' THEN 'Perlu Perbaikan URL'
    WHEN 'rejected' THEN 'Ditolak'
    WHEN 'approved' THEN 'Selesai Diverifikasi'
    ELSE 'Menunggu Verifikasi Admin'
  END;

  v_log_notes := CASE
    WHEN v_should_publish THEN COALESCE(v_clean_notes, format('Status diperbarui menjadi %s dan hasil dipublikasikan kepada mahasiswa.', v_status_label))
    ELSE format('Status diperbarui menjadi %s (hasil pemeriksaan belum dipublikasikan).', v_status_label)
  END;

  INSERT INTO public.plagiarism_status_logs (
    plagiarism_check_id, thesis_id, student_id, previous_status, new_status,
    actor_id, actor_name, actor_role, notes, is_public, created_at
  ) VALUES (
    v_rec.id, v_rec.thesis_id, v_rec.student_id, v_rec.status, p_status,
    v_uid, COALESCE(v_admin.full_name, 'Administrator'), COALESCE(v_admin.role_code, 'program_admin'),
    v_log_notes,
    TRUE,
    v_now
  );

  -- Send SAFE notification to student (ZERO raw URL, ZERO unpublished percentage)
  INSERT INTO public.notifications (
    user_id, title, message, category, entity_type, entity_id,
    actor_id, actor_name, actor_role, source_category, target_page
  ) VALUES (
    v_rec.student_id,
    format('Status Verifikasi Plagiasi: %s', v_status_label),
    CASE
      WHEN p_status = 'under_verification' THEN 'Pengajuan verifikasi plagiasi Anda saat ini sedang dalam proses pemeriksaan oleh Admin.'
      WHEN p_status = 'revision_required' THEN format('Admin meminta Anda memperbaiki dan mengirim ulang URL dokumen tugas akhir. %s', COALESCE('Catatan: ' || v_clean_notes, ''))
      WHEN p_status = 'rejected' THEN format('Pengajuan verifikasi plagiasi Anda ditolak. %s', COALESCE('Catatan: ' || v_clean_notes, 'Silakan periksa kembali kelengkapan dokumen Anda.'))
      WHEN p_status = 'approved' AND v_should_publish THEN format('Hasil verifikasi plagiasi Anda telah selesai dan dipublikasikan%s. Silakan buka menu Verifikasi Plagiasi untuk melihat rincian hasil.',
        CASE WHEN p_similarity_percent IS NOT NULL THEN format(' dengan kemiripan %s%%', p_similarity_percent) ELSE '' END)
      ELSE 'Status verifikasi plagiasi Anda telah diperbarui oleh Admin.'
    END,
    'plagiarism', 'plagiarism_checks', v_rec.id,
    v_uid, COALESCE(v_admin.full_name, 'Administrator'), COALESCE(v_admin.role_code, 'program_admin'), 'sistem', 'plagiarism'
  );

  RETURN jsonb_build_object(
    'id', v_rec.id,
    'status', p_status,
    'is_result_published', v_should_publish,
    'updated_at', v_now
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_plagiarism_verification(UUID, TEXT, NUMERIC, TEXT, TEXT, BOOLEAN) TO authenticated;

-- ============================================================================
-- SECTION 11: LECTURER SUPERVISOR & EXAMINER QUOTA DIRECTORY RPCs
-- ============================================================================

-- Separate, accurate quota directory for Dosen Pembimbing ('supervisor') and Dosen Penguji ('examiner').
-- Dual-role lecturers appear in BOTH lists with independently calculated active quotas.
-- Excludes graduated students, replaced/completed supervision rows, cancelled exam schedules,
-- and strictly excludes 'supervisor_1'/'supervisor_2' rows from examiner counts.
CREATE OR REPLACE FUNCTION public.get_lecturer_quotas_by_role(p_category TEXT)
RETURNS TABLE (
  id UUID,
  full_name TEXT,
  title_prefix TEXT,
  title_suffix TEXT,
  nim_nip TEXT,
  role_code TEXT,
  program_id UUID,
  program_name TEXT,
  "position" TEXT,
  research_field TEXT,
  consultation_schedule TEXT,
  max_quota INTEGER,
  active_count INTEGER,
  available_quota INTEGER,
  quota_status TEXT,
  history_count INTEGER,
  has_dual_role BOOLEAN,
  is_available BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cat TEXT := LOWER(TRIM(COALESCE(p_category, 'supervisor')));
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.';
  END IF;

  IF v_cat NOT IN ('supervisor', 'examiner') THEN
    RAISE EXCEPTION 'Kategori kuota tidak valid. Gunakan supervisor atau examiner.';
  END IF;

  IF v_cat = 'supervisor' THEN
    RETURN QUERY
    WITH graduated_theses AS (
      SELECT DISTINCT gr.thesis_id
      FROM public.graduation_records gr
      WHERE gr.status = 'graduated'
    ),
    sup_active AS (
      SELECT
        tsup.lecturer_id,
        COUNT(DISTINCT tsup.thesis_id)::INTEGER AS cnt
      FROM public.thesis_supervisors tsup
      LEFT JOIN public.profiles stu ON stu.id = tsup.student_id
      LEFT JOIN graduated_theses gt ON gt.thesis_id = tsup.thesis_id
      WHERE tsup.status = 'active'
        AND COALESCE(stu.academic_status, 'active') <> 'graduated'
        AND gt.thesis_id IS NULL
      GROUP BY tsup.lecturer_id
    ),
    sup_history AS (
      SELECT
        tsup.lecturer_id,
        COUNT(*)::INTEGER AS cnt
      FROM public.thesis_supervisors tsup
      LEFT JOIN public.profiles stu ON stu.id = tsup.student_id
      LEFT JOIN graduated_theses gt ON gt.thesis_id = tsup.thesis_id
      WHERE tsup.status <> 'active'
         OR COALESCE(stu.academic_status, 'active') = 'graduated'
         OR gt.thesis_id IS NOT NULL
      GROUP BY tsup.lecturer_id
    ),
    examiner_presence AS (
      SELECT DISTINCT ea.lecturer_id
      FROM public.examiner_assignments ea
      WHERE ea.examiner_role IN ('chair', 'examiner_1', 'examiner_2')
    ),
    supervisor_presence AS (
      SELECT DISTINCT tsup.lecturer_id
      FROM public.thesis_supervisors tsup
    )
    SELECT
      p.id,
      p.full_name,
      p.title_prefix,
      p.title_suffix,
      p.nim_nip,
      p.role_code,
      p.program_id,
      prog.name AS program_name,
      p."position",
      p.research_field,
      p.consultation_schedule,
      COALESCE(p.max_supervisee_quota, 10)::INTEGER AS max_quota,
      COALESCE(sa.cnt, 0)::INTEGER AS active_count,
      GREATEST(0, COALESCE(p.max_supervisee_quota, 10) - COALESCE(sa.cnt, 0))::INTEGER AS available_quota,
      CASE
        WHEN COALESCE(p.max_supervisee_quota, 10) <= 0
          OR COALESCE(sa.cnt, 0) >= COALESCE(p.max_supervisee_quota, 10) THEN 'full'
        WHEN COALESCE(sa.cnt, 0)::NUMERIC / GREATEST(COALESCE(p.max_supervisee_quota, 10), 1)::NUMERIC >= 0.75 THEN 'almost_full'
        ELSE 'available'
      END AS quota_status,
      COALESCE(sh.cnt, 0)::INTEGER AS history_count,
      (p.role_code = 'examiner' OR ep.lecturer_id IS NOT NULL) AS has_dual_role,
      (COALESCE(sa.cnt, 0) < COALESCE(p.max_supervisee_quota, 10)) AS is_available
    FROM public.profiles p
    LEFT JOIN public.programs prog ON prog.id = p.program_id
    LEFT JOIN sup_active sa ON sa.lecturer_id = p.id
    LEFT JOIN sup_history sh ON sh.lecturer_id = p.id
    LEFT JOIN examiner_presence ep ON ep.lecturer_id = p.id
    LEFT JOIN supervisor_presence sp ON sp.lecturer_id = p.id
    WHERE p.is_active = TRUE
      AND (
        p.role_code = 'supervisor'
        OR sp.lecturer_id IS NOT NULL
      )
    ORDER BY p.full_name ASC;
  ELSE
    RETURN QUERY
    WITH graduated_theses AS (
      SELECT DISTINCT gr.thesis_id
      FROM public.graduation_records gr
      WHERE gr.status = 'graduated'
    ),
    exam_active AS (
      SELECT
        ea.lecturer_id,
        COUNT(DISTINCT ea.thesis_id)::INTEGER AS cnt
      FROM public.examiner_assignments ea
      JOIN public.exam_schedules es ON es.id = ea.schedule_id
      LEFT JOIN public.profiles stu ON stu.id = es.student_id
      LEFT JOIN graduated_theses gt ON gt.thesis_id = ea.thesis_id
      WHERE ea.examiner_role IN ('chair', 'examiner_1', 'examiner_2')
        AND es.status <> 'cancelled'
        AND COALESCE(stu.academic_status, 'active') <> 'graduated'
        AND gt.thesis_id IS NULL
      GROUP BY ea.lecturer_id
    ),
    exam_history AS (
      SELECT
        ea.lecturer_id,
        COUNT(*)::INTEGER AS cnt
      FROM public.examiner_assignments ea
      JOIN public.exam_schedules es ON es.id = ea.schedule_id
      LEFT JOIN public.profiles stu ON stu.id = es.student_id
      LEFT JOIN graduated_theses gt ON gt.thesis_id = ea.thesis_id
      WHERE ea.examiner_role IN ('chair', 'examiner_1', 'examiner_2')
        AND (
          es.status = 'cancelled'
          OR COALESCE(stu.academic_status, 'active') = 'graduated'
          OR gt.thesis_id IS NOT NULL
        )
      GROUP BY ea.lecturer_id
    ),
    examiner_presence AS (
      SELECT DISTINCT ea.lecturer_id
      FROM public.examiner_assignments ea
      WHERE ea.examiner_role IN ('chair', 'examiner_1', 'examiner_2')
    ),
    supervisor_presence AS (
      SELECT DISTINCT tsup.lecturer_id
      FROM public.thesis_supervisors tsup
    )
    SELECT
      p.id,
      p.full_name,
      p.title_prefix,
      p.title_suffix,
      p.nim_nip,
      p.role_code,
      p.program_id,
      prog.name AS program_name,
      p."position",
      p.research_field,
      p.consultation_schedule,
      COALESCE(p.max_examiner_quota, 10)::INTEGER AS max_quota,
      COALESCE(ea.cnt, 0)::INTEGER AS active_count,
      GREATEST(0, COALESCE(p.max_examiner_quota, 10) - COALESCE(ea.cnt, 0))::INTEGER AS available_quota,
      CASE
        WHEN COALESCE(p.max_examiner_quota, 10) <= 0
          OR COALESCE(ea.cnt, 0) >= COALESCE(p.max_examiner_quota, 10) THEN 'full'
        WHEN COALESCE(ea.cnt, 0)::NUMERIC / GREATEST(COALESCE(p.max_examiner_quota, 10), 1)::NUMERIC >= 0.75 THEN 'almost_full'
        ELSE 'available'
      END AS quota_status,
      COALESCE(eh.cnt, 0)::INTEGER AS history_count,
      (p.role_code = 'supervisor' OR sp.lecturer_id IS NOT NULL) AS has_dual_role,
      (COALESCE(ea.cnt, 0) < COALESCE(p.max_examiner_quota, 10)) AS is_available
    FROM public.profiles p
    LEFT JOIN public.programs prog ON prog.id = p.program_id
    LEFT JOIN exam_active ea ON ea.lecturer_id = p.id
    LEFT JOIN exam_history eh ON eh.lecturer_id = p.id
    LEFT JOIN examiner_presence ep ON ep.lecturer_id = p.id
    LEFT JOIN supervisor_presence sp ON sp.lecturer_id = p.id
    WHERE p.is_active = TRUE
      AND (
        p.role_code = 'examiner'
        OR ep.lecturer_id IS NOT NULL
      )
    ORDER BY p.full_name ASC;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_lecturer_quotas_by_role(TEXT) TO authenticated;

-- Role-aware lecturer quota detail (respects student & cross-lecturer privacy)
CREATE OR REPLACE FUNCTION public.get_lecturer_quota_detail(
  p_lecturer_id UUID,
  p_category TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_caller_role TEXT := public.current_user_role();
  v_caller_prog UUID;
  v_lec public.profiles%ROWTYPE;
  v_prog_name TEXT;
  v_cat TEXT := LOWER(TRIM(COALESCE(p_category, 'supervisor')));
  v_can_view_full_students BOOLEAN := FALSE;
  v_active_items JSONB := '[]'::jsonb;
  v_history_items JSONB := '[]'::jsonb;
  v_active_count INTEGER := 0;
  v_max_quota INTEGER := 10;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.';
  END IF;

  IF v_cat NOT IN ('supervisor', 'examiner') THEN
    RAISE EXCEPTION 'Kategori kuota tidak valid.';
  END IF;

  SELECT * INTO v_lec FROM public.profiles p WHERE p.id = p_lecturer_id LIMIT 1;
  IF v_lec.id IS NULL THEN
    RAISE EXCEPTION 'Data dosen tidak ditemukan.';
  END IF;

  SELECT p.program_id INTO v_caller_prog FROM public.profiles p WHERE p.id = v_uid LIMIT 1;
  SELECT pr.name INTO v_prog_name FROM public.programs pr WHERE pr.id = v_lec.program_id LIMIT 1;

  v_can_view_full_students := (
    v_caller_role = 'super_admin'
    OR (v_caller_role = 'program_admin' AND (v_caller_prog IS NULL OR v_caller_prog = v_lec.program_id))
    OR v_uid = p_lecturer_id
  );

  IF v_cat = 'supervisor' THEN
    v_max_quota := COALESCE(v_lec.max_supervisee_quota, 10);

    SELECT
      COUNT(DISTINCT tsup.thesis_id)::INTEGER,
      COALESCE(jsonb_agg(
        jsonb_build_object(
          'id', tsup.id,
          'student_name', CASE
            WHEN v_can_view_full_students OR tsup.student_id = v_uid THEN COALESCE(stu.full_name, 'Mahasiswa')
            ELSE 'Mahasiswa Aktif (Privat)'
          END,
          'student_nim', CASE
            WHEN v_can_view_full_students OR tsup.student_id = v_uid THEN stu.nim_nip
            ELSE NULL
          END,
          'thesis_title', CASE
            WHEN v_can_view_full_students OR tsup.student_id = v_uid THEN ts.title
            ELSE COALESCE(ts.research_field, 'Tugas Akhir')
          END,
          'assignment_role', CASE WHEN tsup.supervisor_role = 'primary' THEN 'Pembimbing 1' ELSE 'Pembimbing 2' END,
          'status', tsup.status,
          'assignment_date', COALESCE(tsup.assigned_at, tsup.created_at),
          'is_own', (tsup.student_id = v_uid)
        ) ORDER BY tsup.assigned_at DESC
      ), '[]'::jsonb)
    INTO v_active_count, v_active_items
    FROM public.thesis_supervisors tsup
    LEFT JOIN public.profiles stu ON stu.id = tsup.student_id
    LEFT JOIN public.thesis_submissions ts ON ts.id = tsup.thesis_id
    LEFT JOIN public.graduation_records gr ON gr.thesis_id = tsup.thesis_id AND gr.status = 'graduated'
    WHERE tsup.lecturer_id = p_lecturer_id
      AND tsup.status = 'active'
      AND COALESCE(stu.academic_status, 'active') <> 'graduated'
      AND gr.id IS NULL;

    IF v_can_view_full_students THEN
      SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
          'id', tsup.id,
          'student_name', COALESCE(stu.full_name, 'Mahasiswa'),
          'student_nim', stu.nim_nip,
          'thesis_title', ts.title,
          'assignment_role', CASE WHEN tsup.supervisor_role = 'primary' THEN 'Pembimbing 1' ELSE 'Pembimbing 2' END,
          'status', CASE WHEN gr.id IS NOT NULL OR stu.academic_status = 'graduated' THEN 'graduated' ELSE tsup.status END,
          'assignment_date', COALESCE(tsup.assigned_at, tsup.created_at),
          'is_own', FALSE
        ) ORDER BY tsup.assigned_at DESC
      ), '[]'::jsonb)
      INTO v_history_items
      FROM public.thesis_supervisors tsup
      LEFT JOIN public.profiles stu ON stu.id = tsup.student_id
      LEFT JOIN public.thesis_submissions ts ON ts.id = tsup.thesis_id
      LEFT JOIN public.graduation_records gr ON gr.thesis_id = tsup.thesis_id AND gr.status = 'graduated'
      WHERE tsup.lecturer_id = p_lecturer_id
        AND (
          tsup.status <> 'active'
          OR COALESCE(stu.academic_status, 'active') = 'graduated'
          OR gr.id IS NOT NULL
        );
    END IF;
  ELSE
    v_max_quota := COALESCE(v_lec.max_examiner_quota, 10);

    SELECT
      COUNT(DISTINCT ea.thesis_id)::INTEGER,
      COALESCE(jsonb_agg(
        jsonb_build_object(
          'id', ea.id,
          'student_name', CASE
            WHEN v_can_view_full_students OR es.student_id = v_uid THEN COALESCE(stu.full_name, 'Mahasiswa')
            ELSE 'Mahasiswa Sidang (Privat)'
          END,
          'student_nim', CASE
            WHEN v_can_view_full_students OR es.student_id = v_uid THEN stu.nim_nip
            ELSE NULL
          END,
          'thesis_title', CASE
            WHEN v_can_view_full_students OR es.student_id = v_uid THEN ts.title
            ELSE COALESCE(ts.research_field, 'Sidang Tugas Akhir')
          END,
          'assignment_role', CASE ea.examiner_role
            WHEN 'chair' THEN 'Ketua Penguji'
            WHEN 'examiner_1' THEN 'Penguji 1'
            ELSE 'Penguji 2'
          END,
          'status', es.status,
          'assignment_date', es.exam_date::TEXT,
          'is_own', (es.student_id = v_uid)
        ) ORDER BY es.exam_date DESC
      ), '[]'::jsonb)
    INTO v_active_count, v_active_items
    FROM public.examiner_assignments ea
    JOIN public.exam_schedules es ON es.id = ea.schedule_id
    LEFT JOIN public.profiles stu ON stu.id = es.student_id
    LEFT JOIN public.thesis_submissions ts ON ts.id = ea.thesis_id
    LEFT JOIN public.graduation_records gr ON gr.thesis_id = ea.thesis_id AND gr.status = 'graduated'
    WHERE ea.lecturer_id = p_lecturer_id
      AND ea.examiner_role IN ('chair', 'examiner_1', 'examiner_2')
      AND es.status <> 'cancelled'
      AND COALESCE(stu.academic_status, 'active') <> 'graduated'
      AND gr.id IS NULL;

    IF v_can_view_full_students THEN
      SELECT COALESCE(jsonb_agg(
        jsonb_build_object(
          'id', ea.id,
          'student_name', COALESCE(stu.full_name, 'Mahasiswa'),
          'student_nim', stu.nim_nip,
          'thesis_title', ts.title,
          'assignment_role', CASE ea.examiner_role
            WHEN 'chair' THEN 'Ketua Penguji'
            WHEN 'examiner_1' THEN 'Penguji 1'
            ELSE 'Penguji 2'
          END,
          'status', CASE WHEN gr.id IS NOT NULL OR stu.academic_status = 'graduated' THEN 'graduated' ELSE es.status END,
          'assignment_date', es.exam_date::TEXT,
          'is_own', FALSE
        ) ORDER BY es.exam_date DESC
      ), '[]'::jsonb)
      INTO v_history_items
      FROM public.examiner_assignments ea
      JOIN public.exam_schedules es ON es.id = ea.schedule_id
      LEFT JOIN public.profiles stu ON stu.id = es.student_id
      LEFT JOIN public.thesis_submissions ts ON ts.id = ea.thesis_id
      LEFT JOIN public.graduation_records gr ON gr.thesis_id = ea.thesis_id AND gr.status = 'graduated'
      WHERE ea.lecturer_id = p_lecturer_id
        AND ea.examiner_role IN ('chair', 'examiner_1', 'examiner_2')
        AND (
          es.status = 'cancelled'
          OR COALESCE(stu.academic_status, 'active') = 'graduated'
          OR gr.id IS NOT NULL
        );
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'lecturer', jsonb_build_object(
      'id', v_lec.id,
      'full_name', v_lec.full_name,
      'title_prefix', v_lec.title_prefix,
      'title_suffix', v_lec.title_suffix,
      'nim_nip', v_lec.nim_nip,
      'program_id', v_lec.program_id,
      'program_name', v_prog_name,
      'position', v_lec."position",
      'research_field', v_lec.research_field,
      'consultation_schedule', v_lec.consultation_schedule,
      'max_supervisee_quota', COALESCE(v_lec.max_supervisee_quota, 10),
      'max_examiner_quota', COALESCE(v_lec.max_examiner_quota, 10)
    ),
    'category', v_cat,
    'max_quota', v_max_quota,
    'active_count', COALESCE(v_active_count, 0),
    'available_quota', GREATEST(0, v_max_quota - COALESCE(v_active_count, 0)),
    'can_view_full_students', v_can_view_full_students,
    'can_edit_quota', (
      v_caller_role = 'super_admin'
      OR (v_caller_role = 'program_admin' AND (v_caller_prog IS NULL OR v_caller_prog = v_lec.program_id))
    ),
    'active_items', v_active_items,
    'history_items', v_history_items
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_lecturer_quota_detail(UUID, TEXT) TO authenticated;

-- Admin-only RPC to update supervisor and/or examiner max quotas
CREATE OR REPLACE FUNCTION public.admin_update_lecturer_quotas(
  p_lecturer_id UUID,
  p_max_supervisee_quota INTEGER DEFAULT NULL,
  p_max_examiner_quota INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_role TEXT := public.current_user_role();
  v_caller_prog UUID;
  v_lec public.profiles%ROWTYPE;
BEGIN
  IF NOT public.is_program_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin atau Admin Program Studi yang dapat mengubah kuota dosen.';
  END IF;

  IF p_max_supervisee_quota IS NOT NULL AND (p_max_supervisee_quota < 0 OR p_max_supervisee_quota > 100) THEN
    RAISE EXCEPTION 'Kuota pembimbing harus berada di antara 0 hingga 100.';
  END IF;

  IF p_max_examiner_quota IS NOT NULL AND (p_max_examiner_quota < 0 OR p_max_examiner_quota > 100) THEN
    RAISE EXCEPTION 'Kuota penguji harus berada di antara 0 hingga 100.';
  END IF;

  SELECT * INTO v_lec FROM public.profiles p WHERE p.id = p_lecturer_id LIMIT 1;
  IF v_lec.id IS NULL THEN
    RAISE EXCEPTION 'Data dosen tidak ditemukan.';
  END IF;

  IF v_caller_role = 'program_admin' THEN
    SELECT p.program_id INTO v_caller_prog FROM public.profiles p WHERE p.id = auth.uid() LIMIT 1;
    IF v_caller_prog IS NOT NULL AND v_lec.program_id IS DISTINCT FROM v_caller_prog THEN
      RAISE EXCEPTION 'Admin Program Studi hanya dapat mengubah kuota dosen pada program studinya sendiri.';
    END IF;
  END IF;

  UPDATE public.profiles
  SET
    max_supervisee_quota = COALESCE(p_max_supervisee_quota, max_supervisee_quota),
    max_examiner_quota = COALESCE(p_max_examiner_quota, max_examiner_quota),
    updated_at = NOW()
  WHERE id = p_lecturer_id;

  RETURN jsonb_build_object(
    'id', p_lecturer_id,
    'max_supervisee_quota', COALESCE(p_max_supervisee_quota, v_lec.max_supervisee_quota),
    'max_examiner_quota', COALESCE(p_max_examiner_quota, v_lec.max_examiner_quota)
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_lecturer_quotas(UUID, INTEGER, INTEGER) TO authenticated;

-- ============================================================================
-- SECTION 12: OTOMATISASI SK KOP PROGRES BAB I–V & BIMBINGAN TA (IDEMPOTENT)
-- ============================================================================

-- 12.1 Extend official_decrees.decree_type CHECK to support sk_progres_bab & sk_bimbingan
DO $$
DECLARE
  v_conname TEXT;
BEGIN
  FOR v_conname IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'official_decrees'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%decree_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.official_decrees DROP CONSTRAINT IF EXISTS %I;', v_conname);
  END LOOP;

  ALTER TABLE public.official_decrees
    ADD CONSTRAINT official_decrees_decree_type_check
    CHECK (decree_type IN ('sk_pembimbing', 'sk_penguji', 'sk_progres_bab', 'sk_bimbingan'));
END $$;

-- 12.2 Extend supervision_sessions.status CHECK to support needs_revision (preserving existing statuses)
DO $$
DECLARE
  v_conname TEXT;
BEGIN
  FOR v_conname IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    JOIN pg_namespace n ON t.relnamespace = n.oid
    WHERE n.nspname = 'public'
      AND t.relname = 'supervision_sessions'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.supervision_sessions DROP CONSTRAINT IF EXISTS %I;', v_conname);
  END LOOP;

  ALTER TABLE public.supervision_sessions
    ADD CONSTRAINT supervision_sessions_status_check
    CHECK (status IN ('requested', 'scheduled', 'completed', 'rejected', 'rescheduled', 'needs_revision'));
END $$;

-- 12.3 Internal Database-Authoritative Eligibility Evaluator (for triggers & RPCs)
CREATE OR REPLACE FUNCTION public._eval_sk_kop_eligibility_internal(
  p_thesis_id UUID,
  p_decree_type TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_thesis public.thesis_submissions%ROWTYPE;
  v_student public.profiles%ROWTYPE;
  v_program public.programs%ROWTYPE;
  v_department public.departments%ROWTYPE;
  v_sup_count INTEGER := 0;
  v_sup_ids TEXT := '';
  v_has_student_identity BOOLEAN := FALSE;
  v_has_thesis_approved BOOLEAN := FALSE;
  v_has_supervisor BOOLEAN := FALSE;
  v_missing TEXT[] := ARRAY[]::TEXT[];
  v_checks JSONB := '[]'::JSONB;
  v_eligible BOOLEAN := FALSE;
  v_state TEXT := 'incomplete';
  v_data_hash TEXT := '';

  -- Chapter progress counters
  v_ch_total INTEGER := 0;
  v_ch_uploaded INTEGER := 0;
  v_ch_approved INTEGER := 0;
  v_ch_revision INTEGER := 0;
  v_ch_waiting INTEGER := 0;
  v_ch_hash_part TEXT := '';
  v_unapproved_list TEXT := '';

  -- Guidance counters & configured minimum
  v_min_guidance INTEGER := NULL;
  v_config_source TEXT := 'Belum Dikonfigurasi';
  v_req_val TEXT := NULL;
  v_sess_total INTEGER := 0;
  v_sess_approved INTEGER := 0;
  v_sess_waiting INTEGER := 0;
  v_sess_revision INTEGER := 0;
  v_sess_rejected INTEGER := 0;
  v_sess_hash_part TEXT := '';
BEGIN
  IF p_decree_type NOT IN ('sk_progres_bab', 'sk_bimbingan') THEN
    RAISE EXCEPTION 'Tipe SK KOP tidak didukung: %', p_decree_type;
  END IF;

  SELECT t.* INTO v_thesis
  FROM public.thesis_submissions t
  WHERE t.id = p_thesis_id
  LIMIT 1;

  IF v_thesis.id IS NULL THEN
    RETURN jsonb_build_object(
      'decree_type', p_decree_type,
      'eligible', FALSE,
      'state', 'incomplete',
      'missing_requirements', jsonb_build_array('Data tugas akhir belum ditemukan.'),
      'checks', '[]'::JSONB,
      'data_hash', '',
      'metrics', '{}'::JSONB
    );
  END IF;

  SELECT p.* INTO v_student
  FROM public.profiles p
  WHERE p.id = v_thesis.student_id
  LIMIT 1;

  SELECT pr.* INTO v_program
  FROM public.programs pr
  WHERE pr.id = COALESCE(v_thesis.program_id, v_student.program_id)
  LIMIT 1;

  IF v_program.id IS NOT NULL THEN
    SELECT d.* INTO v_department
    FROM public.departments d
    WHERE d.id = v_program.department_id
    LIMIT 1;
  END IF;

  SELECT
    COUNT(*)::INTEGER,
    COALESCE(STRING_AGG(ts.supervisor_role || ':' || ts.lecturer_id::TEXT, '|' ORDER BY ts.supervisor_role, ts.lecturer_id), '')
  INTO v_sup_count, v_sup_ids
  FROM public.thesis_supervisors ts
  WHERE ts.thesis_id = p_thesis_id
    AND ts.status = 'active';

  v_has_thesis_approved := (v_thesis.status = 'approved' AND NULLIF(TRIM(COALESCE(v_thesis.title, '')), '') IS NOT NULL);
  v_has_student_identity := (
    v_student.id IS NOT NULL
    AND NULLIF(TRIM(COALESCE(v_student.full_name, '')), '') IS NOT NULL
    AND NULLIF(TRIM(COALESCE(v_student.nim_nip, '')), '') IS NOT NULL
    AND v_program.id IS NOT NULL
  );
  v_has_supervisor := (v_sup_count > 0);

  IF NOT v_has_student_identity THEN
    v_missing := ARRAY_APPEND(v_missing, 'Identitas mahasiswa (Nama, NIM, dan Program Studi) belum lengkap.');
  END IF;
  IF NOT v_has_thesis_approved THEN
    v_missing := ARRAY_APPEND(v_missing, 'Judul Tugas Akhir belum berstatus disetujui.');
  END IF;
  IF NOT v_has_supervisor THEN
    v_missing := ARRAY_APPEND(v_missing, 'Dosen Pembimbing aktif belum ditetapkan.');
  END IF;

  IF p_decree_type = 'sk_progres_bab' THEN
    SELECT
      COUNT(*) FILTER (WHERE tp.chapter_number BETWEEN 1 AND 5)::INTEGER,
      COUNT(*) FILTER (WHERE tp.chapter_number BETWEEN 1 AND 5 AND tp.latest_document_id IS NOT NULL)::INTEGER,
      COUNT(*) FILTER (WHERE tp.chapter_number BETWEEN 1 AND 5 AND tp.status IN ('confirmed', 'approved'))::INTEGER,
      COUNT(*) FILTER (WHERE tp.chapter_number BETWEEN 1 AND 5 AND tp.status = 'needs_revision')::INTEGER,
      COUNT(*) FILTER (WHERE tp.chapter_number BETWEEN 1 AND 5 AND tp.status IN ('waiting_review', 'submitted', 'waiting_confirmation'))::INTEGER,
      COALESCE(
        STRING_AGG(
          tp.chapter_number::TEXT || ':' || tp.status || ':' || COALESCE(tp.latest_document_id::TEXT, '-') || ':' || COALESCE(TO_CHAR(tp.approved_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS'), '-'),
          '|' ORDER BY tp.chapter_number
        ),
        ''
      )
    INTO v_ch_total, v_ch_uploaded, v_ch_approved, v_ch_revision, v_ch_waiting, v_ch_hash_part
    FROM public.thesis_progress tp
    WHERE tp.thesis_id = p_thesis_id;

    SELECT STRING_AGG('BAB ' || num::TEXT, ', ' ORDER BY num)
    INTO v_unapproved_list
    FROM generate_series(1, 5) AS num
    WHERE NOT EXISTS (
      SELECT 1 FROM public.thesis_progress tp
      WHERE tp.thesis_id = p_thesis_id
        AND tp.chapter_number = num
        AND tp.status IN ('confirmed', 'approved')
    );

    IF v_ch_approved < 5 THEN
      v_missing := ARRAY_APPEND(
        v_missing,
        format('Seluruh BAB I–V belum disetujui (%s/5 disetujui%s).', v_ch_approved, CASE WHEN v_unapproved_list IS NOT NULL THEN '; belum selesai: ' || v_unapproved_list ELSE '' END)
      );
    END IF;
    IF v_ch_revision > 0 THEN
      v_missing := ARRAY_APPEND(v_missing, format('Terdapat %s bab yang masih memerlukan revisi dan belum diselesaikan.', v_ch_revision));
    END IF;
    IF v_ch_waiting > 0 THEN
      v_missing := ARRAY_APPEND(v_missing, format('Terdapat %s bab yang masih menunggu pemeriksaan/persetujuan dosen pembimbing.', v_ch_waiting));
    END IF;

    v_eligible := (
      v_has_student_identity
      AND v_has_thesis_approved
      AND v_has_supervisor
      AND v_ch_approved = 5
      AND v_ch_revision = 0
      AND v_ch_waiting = 0
    );

    IF v_eligible THEN
      v_state := 'eligible';
    ELSIF v_ch_revision > 0 OR v_thesis.status = 'rejected' THEN
      v_state := 'blocked_error';
    ELSIF v_ch_waiting > 0 THEN
      v_state := 'waiting_approval';
    ELSE
      v_state := 'incomplete';
    END IF;

    v_data_hash := MD5(COALESCE(v_thesis.title, '') || '::' || v_sup_ids || '::' || v_ch_hash_part);

    v_checks := jsonb_build_array(
      jsonb_build_object('key', 'identity', 'label', 'Identitas mahasiswa & program studi lengkap', 'met', v_has_student_identity),
      jsonb_build_object('key', 'thesis_approved', 'label', 'Judul Tugas Akhir telah disetujui', 'met', v_has_thesis_approved),
      jsonb_build_object('key', 'supervisor', 'label', 'Dosen pembimbing aktif telah ditetapkan', 'met', v_has_supervisor),
      jsonb_build_object('key', 'chapters_approved', 'label', format('Seluruh BAB I–V disetujui pembimbing (%s/5)', v_ch_approved), 'met', v_ch_approved = 5),
      jsonb_build_object('key', 'no_pending_revision', 'label', 'Tidak ada revisi bab yang tertunda', 'met', v_ch_revision = 0),
      jsonb_build_object('key', 'no_waiting_review', 'label', 'Tidak ada bab yang menunggu pemeriksaan', 'met', v_ch_waiting = 0)
    );

    RETURN jsonb_build_object(
      'decree_type', 'sk_progres_bab',
      'eligible', v_eligible,
      'state', v_state,
      'missing_requirements', TO_JSONB(v_missing),
      'checks', v_checks,
      'data_hash', v_data_hash,
      'metrics', jsonb_build_object(
        'total_chapters', 5,
        'recorded_chapters', v_ch_total,
        'uploaded_chapters', v_ch_uploaded,
        'approved_chapters', v_ch_approved,
        'revision_chapters', v_ch_revision,
        'waiting_chapters', v_ch_waiting,
        'has_supervisor', v_has_supervisor,
        'supervisor_count', v_sup_count,
        'faculty_name', v_department.name,
        'program_name', v_program.name,
        'dean_configured', (NULLIF(TRIM(COALESCE(v_department.dean_name, '')), '') IS NOT NULL OR v_sup_count > 0)
      )
    );
  ELSE
    -- sk_bimbingan: Resolve ACTUAL configured minimum guidance sessions from database
    SELECT NULLIF(TRIM(COALESCE(sr.rule_value, '')), '')
    INTO v_req_val
    FROM public.submission_requirements sr
    WHERE sr.is_active = TRUE
      AND sr.stage = 'defense_registration'
      AND sr.rule_key = 'min_guidance'
      AND (sr.program_id = v_program.id OR sr.program_id IS NULL)
    ORDER BY (sr.program_id IS NULL) ASC, sr.sort_order ASC
    LIMIT 1;

    IF v_req_val IS NOT NULL AND v_req_val ~ '^[0-9]+$' THEN
      v_min_guidance := GREATEST(1, v_req_val::INTEGER);
      v_config_source := 'Aturan Persyaratan TA (submission_requirements)';
    ELSIF v_program.min_guidance_sessions IS NOT NULL AND v_program.min_guidance_sessions >= 1 THEN
      v_min_guidance := v_program.min_guidance_sessions;
      v_config_source := 'Konfigurasi Program Studi (programs.min_guidance_sessions)';
    ELSE
      v_min_guidance := NULL;
      v_config_source := 'Belum dikonfigurasi oleh Administrator';
    END IF;

    SELECT
      COUNT(*)::INTEGER,
      COUNT(*) FILTER (WHERE ss.status = 'completed')::INTEGER,
      COUNT(*) FILTER (WHERE ss.status IN ('requested', 'scheduled', 'rescheduled'))::INTEGER,
      COUNT(*) FILTER (WHERE ss.status = 'needs_revision')::INTEGER,
      COUNT(*) FILTER (WHERE ss.status = 'rejected')::INTEGER,
      COALESCE(
        STRING_AGG(
          ss.id::TEXT || ':' || ss.status || ':' || COALESCE(ss.scheduled_date::TEXT, '-') || ':' || COALESCE(TO_CHAR(ss.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS'), '-'),
          '|' ORDER BY ss.scheduled_date ASC, ss.scheduled_time ASC, ss.created_at ASC
        ),
        ''
      )
    INTO v_sess_total, v_sess_approved, v_sess_waiting, v_sess_revision, v_sess_rejected, v_sess_hash_part
    FROM public.supervision_sessions ss
    WHERE ss.thesis_id = p_thesis_id;

    IF v_min_guidance IS NULL THEN
      v_missing := ARRAY_APPEND(v_missing, 'Ketentuan minimal jumlah bimbingan belum dikonfigurasi oleh administrator.');
    ELSIF v_sess_approved < v_min_guidance THEN
      v_missing := ARRAY_APPEND(v_missing, format('Jumlah bimbingan yang disetujui belum memenuhi batas minimal (%s/%s sesi).', v_sess_approved, v_min_guidance));
    END IF;
    IF v_sess_total = 0 THEN
      v_missing := ARRAY_APPEND(v_missing, 'Belum terdapat riwayat sesi bimbingan yang tercatat.');
    END IF;
    IF v_sess_waiting > 0 THEN
      v_missing := ARRAY_APPEND(v_missing, format('Terdapat %s sesi bimbingan yang masih menunggu persetujuan dosen pembimbing.', v_sess_waiting));
    END IF;
    IF v_sess_revision > 0 THEN
      v_missing := ARRAY_APPEND(v_missing, format('Terdapat %s sesi bimbingan berstatus Perlu Revisi yang belum diselesaikan.', v_sess_revision));
    END IF;

    v_eligible := (
      v_has_student_identity
      AND v_has_thesis_approved
      AND v_has_supervisor
      AND v_min_guidance IS NOT NULL
      AND v_sess_total > 0
      AND v_sess_approved >= v_min_guidance
      AND v_sess_waiting = 0
      AND v_sess_revision = 0
    );

    IF v_eligible THEN
      v_state := 'eligible';
    ELSIF v_sess_revision > 0 OR v_thesis.status = 'rejected' OR (v_sess_rejected > 0 AND v_sess_waiting = 0) THEN
      v_state := 'blocked_error';
    ELSIF v_sess_waiting > 0 THEN
      v_state := 'waiting_approval';
    ELSE
      v_state := 'incomplete';
    END IF;

    v_data_hash := MD5(
      COALESCE(v_thesis.title, '') || '::' ||
      v_sup_ids || '::' ||
      COALESCE(v_min_guidance::TEXT, 'null') || '::' ||
      v_sess_hash_part
    );

    v_checks := jsonb_build_array(
      jsonb_build_object('key', 'identity', 'label', 'Identitas mahasiswa & program studi lengkap', 'met', v_has_student_identity),
      jsonb_build_object('key', 'thesis_approved', 'label', 'Judul Tugas Akhir telah disetujui', 'met', v_has_thesis_approved),
      jsonb_build_object('key', 'supervisor', 'label', 'Dosen pembimbing aktif telah ditetapkan', 'met', v_has_supervisor),
      jsonb_build_object(
        'key', 'min_guidance',
        'label', CASE WHEN v_min_guidance IS NOT NULL THEN format('Minimal bimbingan disetujui terpenuhi (%s/%s sesi)', v_sess_approved, v_min_guidance) ELSE 'Konfigurasi minimal bimbingan tersedia' END,
        'met', (v_min_guidance IS NOT NULL AND v_sess_approved >= v_min_guidance)
      ),
      jsonb_build_object('key', 'no_waiting', 'label', 'Tidak ada bimbingan menunggu persetujuan', 'met', v_sess_waiting = 0),
      jsonb_build_object('key', 'no_revision', 'label', 'Tidak ada revisi bimbingan tertunda', 'met', v_sess_revision = 0)
    );

    RETURN jsonb_build_object(
      'decree_type', 'sk_bimbingan',
      'eligible', v_eligible,
      'state', v_state,
      'missing_requirements', TO_JSONB(v_missing),
      'checks', v_checks,
      'data_hash', v_data_hash,
      'metrics', jsonb_build_object(
        'total_sessions', v_sess_total,
        'approved_sessions', v_sess_approved,
        'waiting_sessions', v_sess_waiting,
        'revision_sessions', v_sess_revision,
        'rejected_sessions', v_sess_rejected,
        'min_guidance_sessions', v_min_guidance,
        'config_source', v_config_source,
        'has_supervisor', v_has_supervisor,
        'supervisor_count', v_sup_count,
        'faculty_name', v_department.name,
        'program_name', v_program.name,
        'dean_configured', (NULLIF(TRIM(COALESCE(v_department.dean_name, '')), '') IS NOT NULL OR v_sup_count > 0)
      )
    );
  END IF;
END;
$$;

-- 12.4 Authorized Public RPC for Student / Supervisor / Admin
CREATE OR REPLACE FUNCTION public.evaluate_sk_kop_eligibility(
  p_thesis_id UUID,
  p_decree_type TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_thesis public.thesis_submissions%ROWTYPE;
  v_caller UUID := auth.uid();
  v_allowed BOOLEAN := FALSE;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.';
  END IF;

  SELECT t.* INTO v_thesis
  FROM public.thesis_submissions t
  WHERE t.id = p_thesis_id
  LIMIT 1;

  IF v_thesis.id IS NULL THEN
    RAISE EXCEPTION 'Data tugas akhir tidak ditemukan.';
  END IF;

  v_allowed := (
    v_thesis.student_id = v_caller
    OR public.is_program_admin()
    OR public.is_assigned_supervisor(p_thesis_id)
  );

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'Unauthorized: Anda tidak memiliki akses ke status SK KOP mahasiswa ini.';
  END IF;

  IF p_decree_type IS NOT NULL AND TRIM(p_decree_type) <> '' THEN
    RETURN public._eval_sk_kop_eligibility_internal(p_thesis_id, TRIM(p_decree_type));
  END IF;

  RETURN jsonb_build_object(
    'sk_progres_bab', public._eval_sk_kop_eligibility_internal(p_thesis_id, 'sk_progres_bab'),
    'sk_bimbingan', public._eval_sk_kop_eligibility_internal(p_thesis_id, 'sk_bimbingan')
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.evaluate_sk_kop_eligibility(UUID, TEXT) TO authenticated;

-- 12.5 Update can_student_bootstrap_decree to include sk_progres_bab & sk_bimbingan strictly via DB evaluator
CREATE OR REPLACE FUNCTION public.can_student_bootstrap_decree(p_thesis_id UUID, p_decree_type TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_decree_type = 'sk_pembimbing' THEN (
      EXISTS (
        SELECT 1 FROM public.thesis_submissions t
        WHERE t.id = p_thesis_id
          AND t.student_id = auth.uid()
          AND t.status = 'approved'
      )
      AND EXISTS (
        SELECT 1 FROM public.thesis_supervisors ts
        WHERE ts.thesis_id = p_thesis_id
          AND ts.status = 'active'
      )
    )
    WHEN p_decree_type = 'sk_penguji' THEN (
      EXISTS (
        SELECT 1 FROM public.thesis_submissions t
        WHERE t.id = p_thesis_id
          AND t.student_id = auth.uid()
          AND t.status = 'approved'
      )
      AND EXISTS (
        SELECT 1
        FROM public.exam_schedules es
        JOIN public.examiner_assignments ea ON ea.schedule_id = es.id
        WHERE es.thesis_id = p_thesis_id
          AND es.exam_type = 'defense'
          AND es.status <> 'cancelled'
      )
      AND (
        NOT EXISTS (SELECT 1 FROM public.defense_registrations dr WHERE dr.thesis_id = p_thesis_id)
        OR EXISTS (
          SELECT 1 FROM public.defense_registrations dr
          WHERE dr.thesis_id = p_thesis_id
            AND dr.status IN ('approved', 'scheduled', 'completed')
        )
      )
    )
    WHEN p_decree_type IN ('sk_progres_bab', 'sk_bimbingan') THEN (
      EXISTS (
        SELECT 1 FROM public.thesis_submissions t
        WHERE t.id = p_thesis_id
          AND (
            t.student_id = auth.uid()
            OR public.is_assigned_supervisor(p_thesis_id)
          )
      )
      AND COALESCE((public._eval_sk_kop_eligibility_internal(p_thesis_id, p_decree_type)->>'eligible')::BOOLEAN, FALSE)
    )
    ELSE FALSE
  END;
$$;

-- 12.6 Update save_official_decree: supports all 4 decree types, idempotent auto-issue, audit log & deduplicated student notification
CREATE OR REPLACE FUNCTION public.save_official_decree(
  p_thesis_id UUID,
  p_student_id UUID,
  p_decree_type TEXT,
  p_letter_number TEXT,
  p_issued_date DATE,
  p_issued_by UUID,
  p_issuer_name TEXT,
  p_issuer_title TEXT,
  p_issuer_nip TEXT,
  p_institution_name TEXT,
  p_faculty_name TEXT,
  p_program_name TEXT,
  p_version_number INTEGER,
  p_assignment_hash TEXT,
  p_snapshot_data JSONB,
  p_bucket_name TEXT,
  p_file_path TEXT,
  p_file_name TEXT,
  p_file_size BIGINT,
  p_verification_code TEXT DEFAULT NULL
)
RETURNS public.official_decrees
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_is_admin BOOLEAN := public.is_program_admin();
  v_is_sup BOOLEAN := public.is_assigned_supervisor(p_thesis_id);
  v_existing public.official_decrees%ROWTYPE;
  v_inserted public.official_decrees%ROWTYPE;
  v_faculty_code TEXT;
  v_year TEXT;
  v_seq_key TEXT;
  v_parsed_seq INTEGER := 0;
  v_clean_letter TEXT := TRIM(COALESCE(p_letter_number, ''));
  v_clean_verif TEXT := UPPER(TRIM(COALESCE(p_verification_code, '')));
  v_type_prefix TEXT;
  v_elig JSONB;
  v_notif_title TEXT;
  v_notif_message TEXT;
  v_actor_name TEXT := 'Sistem Otomatis';
  v_actor_role TEXT := 'system';
BEGIN
  IF p_decree_type NOT IN ('sk_pembimbing', 'sk_penguji', 'sk_progres_bab', 'sk_bimbingan') THEN
    RAISE EXCEPTION 'Tipe Surat Keputusan tidak valid.';
  END IF;

  IF p_decree_type IN ('sk_progres_bab', 'sk_bimbingan') THEN
    -- Strict backend eligibility verification for ALL callers (including auto-bootstrap & supervisor approval)
    v_elig := public._eval_sk_kop_eligibility_internal(p_thesis_id, p_decree_type);
    IF NOT COALESCE((v_elig->>'eligible')::BOOLEAN, FALSE) THEN
      RAISE EXCEPTION 'PERSYARATAN_BELUM_TERPENUHI: SK KOP belum dapat diterbitkan karena masih terdapat persyaratan yang belum selesai.';
    END IF;
  END IF;

  IF NOT v_is_admin THEN
    IF NOT (
      (p_student_id = auth.uid() OR (p_decree_type IN ('sk_progres_bab', 'sk_bimbingan') AND v_is_sup))
      AND p_version_number = 1
      AND public.can_student_bootstrap_decree(p_thesis_id, p_decree_type)
    ) THEN
      IF NOT (
        p_decree_type IN ('sk_progres_bab', 'sk_bimbingan')
        AND (p_student_id = auth.uid() OR v_is_sup)
        AND EXISTS (
          SELECT 1 FROM public.official_decrees od
          WHERE od.thesis_id = p_thesis_id
            AND od.decree_type = p_decree_type
            AND od.is_latest = TRUE
            AND od.needs_reissue = TRUE
        )
      ) THEN
        RAISE EXCEPTION 'Unauthorized: hanya admin atau alur persetujuan resmi yang dapat menerbitkan Surat Keputusan.';
      END IF;
    END IF;
  END IF;

  v_faculty_code := COALESCE(NULLIF(UPPER(TRIM(p_snapshot_data->>'faculty_code')), ''), 'FT');
  v_year := TO_CHAR(COALESCE(p_issued_date, CURRENT_DATE), 'YYYY');
  v_seq_key := format('SK:%s:%s', v_faculty_code, v_year);

  -- Acquire transaction-scoped advisory locks for thesis+type and numbering sequence
  PERFORM pg_advisory_xact_lock(hashtext('official_decree_' || p_thesis_id::text || '_' || p_decree_type));
  PERFORM pg_advisory_xact_lock(hashtext('decree_seq_' || v_seq_key));

  -- Idempotency guard: if an active up-to-date decree already exists for this exact hash, return it without duplicate creation
  SELECT od.* INTO v_existing
  FROM public.official_decrees od
  WHERE od.thesis_id = p_thesis_id
    AND od.decree_type = p_decree_type
    AND od.is_latest = TRUE
  ORDER BY od.version_number DESC
  LIMIT 1;

  IF FOUND AND NOT v_is_admin THEN
    IF p_version_number = 1 OR (COALESCE(v_existing.needs_reissue, FALSE) = FALSE AND COALESCE(v_existing.assignment_hash, '') = COALESCE(p_assignment_hash, '')) THEN
      RETURN v_existing;
    END IF;
  END IF;

  -- Re-check unique letter_number
  IF v_clean_letter = '' OR EXISTS (SELECT 1 FROM public.official_decrees od WHERE od.letter_number = v_clean_letter) THEN
    RAISE EXCEPTION 'LETTER_NUMBER_CONFLICT: Nomor surat % sudah digunakan.', v_clean_letter;
  END IF;

  v_type_prefix := CASE p_decree_type
    WHEN 'sk_pembimbing' THEN 'PB'
    WHEN 'sk_penguji' THEN 'PG'
    WHEN 'sk_progres_bab' THEN 'BAB'
    WHEN 'sk_bimbingan' THEN 'BIM'
    ELSE 'SK'
  END;

  IF v_clean_verif = '' THEN
    v_clean_verif := UPPER(
      SUBSTRING(REPLACE(p_thesis_id::text, '-', ''), 1, 4) || '-' ||
      v_type_prefix || '-V' ||
      p_version_number::text || '-' ||
      UPPER(encode(gen_random_bytes(3), 'hex'))
    );
  END IF;

  WHILE EXISTS (SELECT 1 FROM public.official_decrees od WHERE od.verification_code = v_clean_verif) LOOP
    v_clean_verif := v_clean_verif || '-' || UPPER(encode(gen_random_bytes(2), 'hex'));
  END LOOP;

  -- Mark prior active decrees as inactive archive (with explicit WHERE clause)
  UPDATE public.official_decrees od
  SET is_latest = FALSE,
      needs_reissue = FALSE,
      updated_at = NOW()
  WHERE od.thesis_id = p_thesis_id
    AND od.decree_type = p_decree_type
    AND od.is_latest = TRUE;

  INSERT INTO public.official_decrees (
    thesis_id, student_id, decree_type, letter_number, issued_date, issued_by,
    issuer_name, issuer_title, issuer_nip, institution_name, faculty_name, program_name,
    version_number, is_latest, needs_reissue, assignment_hash, snapshot_data,
    bucket_name, file_path, file_name, file_size, verification_code
  ) VALUES (
    p_thesis_id, p_student_id, p_decree_type, v_clean_letter, COALESCE(p_issued_date, CURRENT_DATE), p_issued_by,
    p_issuer_name, p_issuer_title, p_issuer_nip, p_institution_name, p_faculty_name, p_program_name,
    p_version_number, TRUE, FALSE, p_assignment_hash, COALESCE(p_snapshot_data, '{}'::jsonb),
    COALESCE(NULLIF(p_bucket_name, ''), 'official-decrees'), p_file_path, p_file_name, COALESCE(p_file_size, 0),
    v_clean_verif
  )
  RETURNING * INTO v_inserted;

  -- Advance sequence counter ONLY after row is committed into official_decrees
  BEGIN
    v_parsed_seq := COALESCE(NULLIF(SPLIT_PART(v_clean_letter, '/', 4), '')::INTEGER, 0);
  EXCEPTION WHEN OTHERS THEN
    v_parsed_seq := 0;
  END;

  INSERT INTO public.decree_number_sequences (sequence_key, last_seq, updated_at)
  VALUES (v_seq_key, GREATEST(1, v_parsed_seq), NOW())
  ON CONFLICT (sequence_key) DO UPDATE
  SET last_seq = GREATEST(public.decree_number_sequences.last_seq + 1, EXCLUDED.last_seq),
      updated_at = NOW();

  -- Resolve actor metadata for audit trail
  IF auth.uid() IS NOT NULL THEN
    SELECT p.full_name, p.role_code INTO v_actor_name, v_actor_role
    FROM public.profiles p
    WHERE p.id = auth.uid()
    LIMIT 1;
  END IF;

  INSERT INTO public.activity_logs (user_id, actor_name, actor_role, action, entity, entity_id, metadata)
  VALUES (
    auth.uid(),
    COALESCE(v_actor_name, 'Sistem Otomatis'),
    COALESCE(v_actor_role, 'system'),
    CASE WHEN p_version_number > 1 THEN 'reissue_' || p_decree_type ELSE 'issue_' || p_decree_type END,
    'official_decrees',
    v_inserted.id,
    jsonb_build_object(
      'thesis_id', p_thesis_id,
      'student_id', p_student_id,
      'decree_type', p_decree_type,
      'letter_number', v_inserted.letter_number,
      'verification_code', v_inserted.verification_code,
      'version_number', v_inserted.version_number
    )
  );

  -- Deduplicated automatic notification for sk_progres_bab & sk_bimbingan
  IF p_decree_type IN ('sk_progres_bab', 'sk_bimbingan') THEN
    IF p_decree_type = 'sk_progres_bab' THEN
      v_notif_title := 'SK KOP Progres Tugas Akhir Per Bab Terbit';
      v_notif_message := 'Seluruh BAB I–V telah disetujui. SK KOP Progres Tugas Akhir Per Bab berhasil diterbitkan.';
    ELSE
      v_notif_title := 'SK KOP Bimbingan TA Terbit';
      v_notif_message := 'Persyaratan Bimbingan TA telah terpenuhi. SK KOP Bimbingan TA berhasil diterbitkan.';
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.notifications n
      WHERE n.user_id = p_student_id
        AND n.entity_type = 'official_decrees'
        AND n.entity_id = v_inserted.id
    ) THEN
      INSERT INTO public.notifications (user_id, title, message, category, entity_type, entity_id)
      VALUES (p_student_id, v_notif_title, v_notif_message, 'document', 'official_decrees', v_inserted.id);
    END IF;
  END IF;

  RETURN v_inserted;
END;
$$;

-- 12.7 Update verify_official_document to recognize sk_progres_bab & sk_bimbingan
CREATE OR REPLACE FUNCTION public.verify_official_document(p_code TEXT)
RETURNS TABLE (
  document_category TEXT,
  document_number TEXT,
  document_type TEXT,
  document_title TEXT,
  signer_name TEXT,
  signer_title TEXT,
  signer_nip TEXT,
  issued_date DATE,
  authenticity_status TEXT,
  status_detail TEXT,
  verification_code TEXT,
  version_number INTEGER,
  institution_name TEXT,
  faculty_name TEXT,
  program_name TEXT,
  subject_name TEXT,
  subject_nim TEXT,
  extra_info TEXT,
  revoked_at TIMESTAMPTZ,
  revocation_reason TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := UPPER(TRIM(COALESCE(p_code, '')));
BEGIN
  IF v_clean = '' THEN
    RETURN;
  END IF;

  -- 1. Check Graduation Certificates
  RETURN QUERY
  SELECT
    'certificate'::TEXT,
    gc.certificate_number,
    gc.certificate_type,
    ts.title,
    COALESCE(NULLIF(TRIM(gc.certificate_metadata->>'signatory_name'), ''), NULLIF(TRIM(dept.dean_name), ''), 'Pejabat Akademik Berwenang'),
    COALESCE(NULLIF(TRIM(gc.certificate_metadata->>'signatory_title'), ''), 'Dekan ' || COALESCE(dept.name, 'Fakultas Akademik')),
    NULLIF(TRIM(COALESCE(gc.certificate_metadata->>'signatory_nip', dept.dean_nip, '')), ''),
    gc.issue_date,
    gc.certificate_status::TEXT,
    CASE
      WHEN gc.certificate_status = 'valid' AND gc.is_latest THEN 'Valid — Sertifikat kelulusan resmi aktif dan terverifikasi'
      WHEN gc.certificate_status = 'valid' AND NOT gc.is_latest THEN 'Arsip resmi — telah digantikan oleh sertifikat versi terbaru'
      ELSE 'Tidak berlaku — Sertifikat telah dibatalkan oleh Administrator'
    END::TEXT,
    gc.verification_code,
    gc.version,
    COALESCE(NULLIF(TRIM(gc.certificate_metadata->>'university_name'), ''), 'TAFlow Academic'),
    COALESCE(NULLIF(TRIM(gc.certificate_metadata->>'faculty_name'), ''), dept.name, 'Fakultas Akademik'),
    COALESCE(NULLIF(TRIM(gc.certificate_metadata->>'program_name'), ''), prog.name, 'Program Studi'),
    COALESCE(NULLIF(TRIM(gc.certificate_metadata->>'student_name'), ''), p.full_name),
    COALESCE(NULLIF(TRIM(gc.certificate_metadata->>'student_nim'), ''), p.nim_nip, '-'),
    CASE WHEN gc.graduation_date IS NOT NULL THEN 'Tanggal Kelulusan: ' || TO_CHAR(gc.graduation_date, 'DD Mon YYYY') ELSE NULL END,
    gc.revoked_at,
    gc.revocation_reason
  FROM public.graduation_certificates gc
  JOIN public.profiles p ON p.id = gc.student_id
  JOIN public.thesis_submissions ts ON ts.id = gc.thesis_submission_id
  LEFT JOIN public.programs prog ON prog.id = COALESCE(ts.program_id, p.program_id)
  LEFT JOIN public.departments dept ON dept.id = COALESCE(prog.department_id, p.department_id)
  WHERE UPPER(TRIM(gc.verification_code)) = v_clean
     OR UPPER(TRIM(gc.certificate_number)) = v_clean
  ORDER BY gc.version DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN;
  END IF;

  -- 2. Check Official Decrees (SK Pembimbing, SK Penguji, SK KOP Progres Bab, SK KOP Bimbingan TA)
  RETURN QUERY
  SELECT
    od.decree_type::TEXT,
    od.letter_number,
    CASE od.decree_type
      WHEN 'sk_pembimbing' THEN 'SK Pembimbing Tugas Akhir'
      WHEN 'sk_penguji' THEN 'SK Penguji Sidang Tugas Akhir'
      WHEN 'sk_progres_bab' THEN 'SK KOP – Progres Tugas Akhir Per Bab'
      WHEN 'sk_bimbingan' THEN 'SK KOP – Bimbingan Tugas Akhir'
      ELSE 'Surat Keputusan Akademik'
    END::TEXT,
    COALESCE(NULLIF(od.snapshot_data->>'thesis_title', ''), 'Surat Keputusan Akademik'),
    od.issuer_name,
    od.issuer_title,
    NULLIF(TRIM(COALESCE(od.issuer_nip, '')), ''),
    od.issued_date,
    CASE WHEN od.is_latest THEN 'valid' ELSE 'superseded' END::TEXT,
    CASE
      WHEN od.is_latest AND NOT COALESCE(od.needs_reissue, FALSE) THEN 'Valid — Surat Keputusan resmi aktif dan terverifikasi'
      WHEN od.is_latest AND COALESCE(od.needs_reissue, FALSE) THEN 'Valid (Menunggu Pembaruan Data) — Terdapat pembaruan data akademik terbaru'
      ELSE 'Arsip resmi — telah digantikan oleh penerbitan ulang SK versi terbaru'
    END::TEXT,
    COALESCE(od.verification_code, od.letter_number),
    od.version_number,
    od.institution_name,
    od.faculty_name,
    od.program_name,
    COALESCE(NULLIF(od.snapshot_data->>'student_name', ''), st.full_name),
    COALESCE(NULLIF(od.snapshot_data->>'student_nim', ''), st.nim_nip, '-'),
    NULLIF(CONCAT_WS(' · ', NULLIF(od.snapshot_data->>'period_name', ''), NULLIF(od.snapshot_data->>'academic_year', '')), ''),
    NULL::TIMESTAMPTZ,
    NULL::TEXT
  FROM public.official_decrees od
  JOIN public.profiles st ON st.id = od.student_id
  WHERE UPPER(TRIM(COALESCE(od.verification_code, ''))) = v_clean
     OR UPPER(TRIM(od.letter_number)) = v_clean
  ORDER BY od.version_number DESC
  LIMIT 1;

  IF FOUND THEN
    RETURN;
  END IF;

  -- 3. Check Academic Reports & Registered Official Verifications
  RETURN QUERY
  SELECT
    dv.document_category,
    dv.document_number,
    dv.document_type,
    dv.document_title,
    dv.signer_name,
    dv.signer_title,
    NULLIF(TRIM(COALESCE(dv.signer_nip, '')), ''),
    dv.issued_date,
    dv.authenticity_status,
    CASE dv.authenticity_status
      WHEN 'valid' THEN 'Valid — Dokumen laporan akademik resmi terverifikasi'
      WHEN 'superseded' THEN 'Arsip resmi — telah digantikan oleh versi terbaru'
      ELSE 'Tidak berlaku — Dokumen telah dibatalkan oleh Administrator'
    END::TEXT,
    dv.verification_code,
    1,
    dv.institution_name,
    COALESCE(dv.faculty_name, 'Semua Fakultas'),
    COALESCE(dv.program_name, 'Semua Program Studi'),
    NULLIF(TRIM(COALESCE(dv.metadata->>'period_name', '')), ''),
    NULLIF(TRIM(COALESCE(dv.metadata->>'date_range', '')), ''),
    NULLIF(TRIM(COALESCE(dv.metadata->>'summary_note', '')), ''),
    dv.revoked_at,
    dv.revocation_reason
  FROM public.document_verifications dv
  WHERE UPPER(TRIM(dv.verification_code)) = v_clean
     OR UPPER(TRIM(dv.document_number)) = v_clean
  ORDER BY dv.created_at DESC
  LIMIT 1;
END;
$$;

GRANT EXECUTE ON FUNCTION public.verify_official_document(TEXT) TO anon, authenticated;

-- 12.8 Updated RLS for official_decrees & Storage Bucket official-decrees
DROP POLICY IF EXISTS "official_decrees_select" ON public.official_decrees;
CREATE POLICY "official_decrees_select" ON public.official_decrees FOR SELECT USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(official_decrees.thesis_id)
);

DROP POLICY IF EXISTS "official_decrees_insert" ON public.official_decrees;
CREATE POLICY "official_decrees_insert" ON public.official_decrees FOR INSERT WITH CHECK (
  public.is_program_admin()
  OR (
    (
      student_id = auth.uid()
      OR (
        decree_type IN ('sk_progres_bab', 'sk_bimbingan')
        AND public.is_assigned_supervisor(official_decrees.thesis_id)
      )
    )
    AND version_number = 1
    AND is_latest = TRUE
    AND NOT EXISTS (
      SELECT 1 FROM public.official_decrees od
      WHERE od.thesis_id = official_decrees.thesis_id
        AND od.decree_type = official_decrees.decree_type
    )
    AND public.can_student_bootstrap_decree(official_decrees.thesis_id, official_decrees.decree_type)
  )
);

DROP POLICY IF EXISTS "storage_authenticated_upload" ON storage.objects;
CREATE POLICY "storage_authenticated_upload"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  (
    bucket_id = 'graduation-certificates'
    AND public.is_program_admin()
  )
  OR (
    bucket_id = 'official-decrees'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_program_admin()
      OR (
        (storage.foldername(name))[2] IN ('sk_progres_bab', 'sk_bimbingan')
        AND EXISTS (
          SELECT 1 FROM public.thesis_supervisors ts
          WHERE ts.student_id::text = (storage.foldername(name))[1]
            AND ts.lecturer_id = auth.uid()
            AND ts.status = 'active'
        )
      )
    )
  )
  OR (
    bucket_id IN (
      'avatars', 'thesis-documents', 'thesis-proposals',
      'seminar-documents', 'defense-documents', 'plagiarism-documents', 'graduation-documents'
    )
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_program_admin()
    )
  )
);

DROP POLICY IF EXISTS "storage_authenticated_read" ON storage.objects;
CREATE POLICY "storage_authenticated_read"
ON storage.objects FOR SELECT
TO authenticated
USING (
  (
    bucket_id = 'official-decrees'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_program_admin()
      OR EXISTS (
        SELECT 1 FROM public.official_decrees od
        WHERE od.bucket_name = 'official-decrees'
          AND od.file_path = storage.objects.name
          AND public.is_assigned_supervisor(od.thesis_id)
      )
    )
  )
  OR (
    bucket_id = 'graduation-certificates'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_program_admin()
    )
  )
  OR (
    bucket_id IN (
      'avatars', 'thesis-documents', 'thesis-proposals',
      'seminar-documents', 'defense-documents', 'plagiarism-documents', 'graduation-documents'
    )
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.is_program_admin()
      OR public.is_lecturer()
      OR bucket_id = 'avatars'
    )
  )
);

-- 12.9 Automatic Re-evaluation Trigger Helper (marks drift/reissue & sends deduplicated pending alerts)
CREATE OR REPLACE FUNCTION public.handle_sk_kop_auto_check(
  p_thesis_id UUID,
  p_decree_type TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_thesis public.thesis_submissions%ROWTYPE;
  v_eval JSONB;
  v_eligible BOOLEAN;
  v_hash TEXT;
  v_latest public.official_decrees%ROWTYPE;
  v_pending_category TEXT;
  v_pending_title TEXT;
  v_pending_message TEXT;
BEGIN
  IF p_thesis_id IS NULL OR p_decree_type NOT IN ('sk_progres_bab', 'sk_bimbingan') THEN
    RETURN;
  END IF;

  SELECT t.* INTO v_thesis FROM public.thesis_submissions t WHERE t.id = p_thesis_id LIMIT 1;
  IF v_thesis.id IS NULL THEN
    RETURN;
  END IF;

  v_eval := public._eval_sk_kop_eligibility_internal(p_thesis_id, p_decree_type);
  v_eligible := COALESCE((v_eval->>'eligible')::BOOLEAN, FALSE);
  v_hash := COALESCE(v_eval->>'data_hash', '');

  SELECT od.* INTO v_latest
  FROM public.official_decrees od
  WHERE od.thesis_id = p_thesis_id
    AND od.decree_type = p_decree_type
    AND od.is_latest = TRUE
  ORDER BY od.version_number DESC
  LIMIT 1;

  IF v_latest.id IS NOT NULL THEN
    IF (NOT v_eligible) OR (COALESCE(v_latest.assignment_hash, '') <> v_hash) THEN
      IF NOT COALESCE(v_latest.needs_reissue, FALSE) THEN
        UPDATE public.official_decrees
        SET needs_reissue = TRUE, updated_at = NOW()
        WHERE id = v_latest.id;

        INSERT INTO public.activity_logs (user_id, actor_name, actor_role, action, entity, entity_id, metadata)
        VALUES (
          auth.uid(),
          'Sistem Otomatis',
          'system',
          'mark_reissue_' || p_decree_type,
          'official_decrees',
          v_latest.id,
          jsonb_build_object('thesis_id', p_thesis_id, 'eligible', v_eligible)
        );
      END IF;
    END IF;
  ELSIF NOT v_eligible AND v_thesis.status = 'approved' THEN
    -- Send deduplicated pending notification at most once while hash changes / unread
    v_pending_category := 'sk_kop_pending_' || p_decree_type;
    v_pending_title := CASE p_decree_type
      WHEN 'sk_progres_bab' THEN 'SK KOP Progres Bab Belum Dapat Diterbitkan'
      ELSE 'SK KOP Bimbingan TA Belum Dapat Diterbitkan'
    END;
    v_pending_message := 'SK KOP belum dapat diterbitkan. Masih terdapat persyaratan yang harus diselesaikan.';

    IF NOT EXISTS (
      SELECT 1 FROM public.notifications n
      WHERE n.user_id = v_thesis.student_id
        AND n.category = v_pending_category
        AND n.entity_type = 'thesis_submissions'
        AND n.entity_id = p_thesis_id
    ) THEN
      -- Only notify once the student has started uploading chapters or guidance sessions
      IF (p_decree_type = 'sk_progres_bab' AND EXISTS (SELECT 1 FROM public.thesis_progress tp WHERE tp.thesis_id = p_thesis_id AND tp.submitted_at IS NOT NULL))
         OR (p_decree_type = 'sk_bimbingan' AND EXISTS (SELECT 1 FROM public.supervision_sessions ss WHERE ss.thesis_id = p_thesis_id)) THEN
        INSERT INTO public.notifications (user_id, title, message, category, entity_type, entity_id)
        VALUES (v_thesis.student_id, v_pending_title, v_pending_message, v_pending_category, 'thesis_submissions', p_thesis_id);
      END IF;
    END IF;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.trg_fn_sk_kop_from_progress()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.handle_sk_kop_auto_check(COALESCE(NEW.thesis_id, OLD.thesis_id), 'sk_progres_bab');
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sk_kop_from_progress ON public.thesis_progress;
CREATE TRIGGER trg_sk_kop_from_progress
  AFTER INSERT OR UPDATE OF status, latest_document_id, approved_at, feedback OR DELETE ON public.thesis_progress
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_sk_kop_from_progress();

CREATE OR REPLACE FUNCTION public.trg_fn_sk_kop_from_guidance()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.handle_sk_kop_auto_check(COALESCE(NEW.thesis_id, OLD.thesis_id), 'sk_bimbingan');
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sk_kop_from_guidance ON public.supervision_sessions;
CREATE TRIGGER trg_sk_kop_from_guidance
  AFTER INSERT OR UPDATE OF status, scheduled_date, topic, lecturer_notes OR DELETE ON public.supervision_sessions
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_sk_kop_from_guidance();

CREATE OR REPLACE FUNCTION public.trg_fn_sk_kop_from_thesis()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.handle_sk_kop_auto_check(NEW.id, 'sk_progres_bab');
  PERFORM public.handle_sk_kop_auto_check(NEW.id, 'sk_bimbingan');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sk_kop_from_thesis ON public.thesis_submissions;
CREATE TRIGGER trg_sk_kop_from_thesis
  AFTER UPDATE OF status, title ON public.thesis_submissions
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_sk_kop_from_thesis();

CREATE OR REPLACE FUNCTION public.trg_fn_sk_kop_from_supervisors()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.handle_sk_kop_auto_check(COALESCE(NEW.thesis_id, OLD.thesis_id), 'sk_progres_bab');
  PERFORM public.handle_sk_kop_auto_check(COALESCE(NEW.thesis_id, OLD.thesis_id), 'sk_bimbingan');
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sk_kop_from_supervisors ON public.thesis_supervisors;
CREATE TRIGGER trg_sk_kop_from_supervisors
  AFTER INSERT OR UPDATE OF status, lecturer_id, supervisor_role OR DELETE ON public.thesis_supervisors
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_sk_kop_from_supervisors();

CREATE OR REPLACE FUNCTION public.trg_fn_sk_kop_from_program_cfg()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_tid UUID;
BEGIN
  IF NEW.min_guidance_sessions IS DISTINCT FROM OLD.min_guidance_sessions THEN
    FOR v_tid IN
      SELECT t.id FROM public.thesis_submissions t
      WHERE t.program_id = NEW.id AND t.status = 'approved'
    LOOP
      PERFORM public.handle_sk_kop_auto_check(v_tid, 'sk_bimbingan');
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sk_kop_from_program_cfg ON public.programs;
CREATE TRIGGER trg_sk_kop_from_program_cfg
  AFTER UPDATE OF min_guidance_sessions ON public.programs
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_sk_kop_from_program_cfg();

CREATE OR REPLACE FUNCTION public.trg_fn_sk_kop_from_requirements()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_rule_key TEXT := COALESCE(NEW.rule_key, OLD.rule_key);
  v_prog_id UUID := COALESCE(NEW.program_id, OLD.program_id);
  v_tid UUID;
BEGIN
  IF v_rule_key = 'min_guidance' THEN
    FOR v_tid IN
      SELECT t.id FROM public.thesis_submissions t
      WHERE t.status = 'approved'
        AND (v_prog_id IS NULL OR t.program_id = v_prog_id)
    LOOP
      PERFORM public.handle_sk_kop_auto_check(v_tid, 'sk_bimbingan');
    END LOOP;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_sk_kop_from_requirements ON public.submission_requirements;
CREATE TRIGGER trg_sk_kop_from_requirements
  AFTER INSERT OR UPDATE OR DELETE ON public.submission_requirements
  FOR EACH ROW EXECUTE FUNCTION public.trg_fn_sk_kop_from_requirements();

-- ============================================================================
-- SECTION 13: SK KOP ISSUANCE JOBS, RETRY TRACKING & STUCK-JOB RECOVERY
-- ============================================================================

-- 13.1 Persistent tracking table for 5-state SK KOP lifecycle
CREATE TABLE IF NOT EXISTS public.sk_kop_issuance_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thesis_id UUID NOT NULL REFERENCES public.thesis_submissions(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  decree_type TEXT NOT NULL CHECK (decree_type IN ('sk_progres_bab', 'sk_bimbingan')),
  period_key TEXT NOT NULL DEFAULT 'default',
  status TEXT NOT NULL DEFAULT 'not_eligible'
    CHECK (status IN ('not_eligible', 'eligible', 'processing', 'issued', 'failed')),
  data_hash TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  max_retries INTEGER NOT NULL DEFAULT 3 CHECK (max_retries >= 1),
  last_error TEXT,
  failed_at TIMESTAMPTZ,
  next_retry_at TIMESTAMPTZ,
  storage_path TEXT,
  decree_id UUID REFERENCES public.official_decrees(id) ON DELETE SET NULL,
  last_checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  issued_at TIMESTAMPTZ,
  admin_notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_sk_kop_issuance_job UNIQUE (thesis_id, decree_type, period_key)
);

CREATE INDEX IF NOT EXISTS idx_sk_kop_jobs_student ON public.sk_kop_issuance_jobs(student_id);
CREATE INDEX IF NOT EXISTS idx_sk_kop_jobs_status ON public.sk_kop_issuance_jobs(status);
CREATE INDEX IF NOT EXISTS idx_sk_kop_jobs_thesis_type ON public.sk_kop_issuance_jobs(thesis_id, decree_type);

ALTER TABLE public.sk_kop_issuance_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sk_kop_issuance_jobs_select" ON public.sk_kop_issuance_jobs;
CREATE POLICY "sk_kop_issuance_jobs_select"
ON public.sk_kop_issuance_jobs FOR SELECT
TO authenticated
USING (
  student_id = auth.uid()
  OR public.is_program_admin()
  OR public.is_assigned_supervisor(thesis_id)
);

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.sk_kop_issuance_jobs;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

-- 13.2 Helper RPC to flag missing Storage PDF for clean re-issuance (strictly authorized & eligible only)
CREATE OR REPLACE FUNCTION public.request_sk_kop_reissue(
  p_thesis_id UUID,
  p_decree_type TEXT,
  p_reason TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_thesis public.thesis_submissions%ROWTYPE;
  v_caller UUID := auth.uid();
  v_eval JSONB;
  v_updated INTEGER := 0;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.';
  END IF;

  IF p_decree_type NOT IN ('sk_progres_bab', 'sk_bimbingan') THEN
    RAISE EXCEPTION 'Tipe SK KOP tidak valid.';
  END IF;

  SELECT * INTO v_thesis FROM public.thesis_submissions WHERE id = p_thesis_id LIMIT 1;
  IF v_thesis.id IS NULL THEN
    RETURN FALSE;
  END IF;

  IF NOT (
    v_thesis.student_id = v_caller
    OR public.is_program_admin()
    OR public.is_assigned_supervisor(p_thesis_id)
  ) THEN
    RAISE EXCEPTION 'Unauthorized: Anda tidak memiliki akses untuk memulihkan dokumen SK KOP ini.';
  END IF;

  v_eval := public._eval_sk_kop_eligibility_internal(p_thesis_id, p_decree_type);
  IF NOT COALESCE((v_eval->>'eligible')::BOOLEAN, FALSE) THEN
    RETURN FALSE;
  END IF;

  UPDATE public.official_decrees
  SET needs_reissue = TRUE,
      updated_at = NOW()
  WHERE thesis_id = p_thesis_id
    AND decree_type = p_decree_type
    AND is_latest = TRUE
    AND COALESCE(needs_reissue, FALSE) = FALSE;

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  IF v_updated > 0 THEN
    INSERT INTO public.activity_logs (user_id, actor_name, actor_role, action, entity, entity_id, metadata)
    VALUES (
      v_caller,
      'Sistem Pemulihan SK KOP',
      COALESCE(public.current_user_role(), 'system'),
      'flag_reissue_' || p_decree_type,
      'official_decrees',
      p_thesis_id,
      jsonb_build_object('reason', COALESCE(NULLIF(TRIM(p_reason), ''), 'Pemulihan file PDF yang tidak ditemukan'))
    );
  END IF;

  RETURN (v_updated > 0);
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_sk_kop_reissue(UUID, TEXT, TEXT) TO authenticated;

-- 13.3 Upsert job status RPC with bounded retry counter & repeated-failure admin alerts
CREATE OR REPLACE FUNCTION public.upsert_sk_kop_job_status(
  p_thesis_id UUID,
  p_decree_type TEXT,
  p_status TEXT,
  p_data_hash TEXT DEFAULT NULL,
  p_last_error TEXT DEFAULT NULL,
  p_storage_path TEXT DEFAULT NULL,
  p_decree_id UUID DEFAULT NULL,
  p_reset_retry BOOLEAN DEFAULT FALSE
)
RETURNS public.sk_kop_issuance_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_thesis public.thesis_submissions%ROWTYPE;
  v_period_key TEXT;
  v_existing public.sk_kop_issuance_jobs%ROWTYPE;
  v_result public.sk_kop_issuance_jobs%ROWTYPE;
  v_next_retry_count INTEGER := 0;
  v_max_retries INTEGER := 3;
  v_next_retry_at TIMESTAMPTZ := NULL;
  v_failed_at TIMESTAMPTZ := NULL;
  v_issued_at TIMESTAMPTZ := NULL;
  v_admin_notified_at TIMESTAMPTZ := NULL;
  v_doc_label TEXT;
  v_student_name TEXT;
  v_admin_id UUID;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan.';
  END IF;

  IF p_decree_type NOT IN ('sk_progres_bab', 'sk_bimbingan') THEN
    RAISE EXCEPTION 'Tipe SK KOP tidak valid.';
  END IF;

  IF p_status NOT IN ('not_eligible', 'eligible', 'processing', 'issued', 'failed') THEN
    RAISE EXCEPTION 'Status job SK KOP tidak valid.';
  END IF;

  SELECT * INTO v_thesis FROM public.thesis_submissions WHERE id = p_thesis_id LIMIT 1;
  IF v_thesis.id IS NULL THEN
    RAISE EXCEPTION 'Data tugas akhir tidak ditemukan.';
  END IF;

  IF NOT (
    v_thesis.student_id = v_caller
    OR public.is_program_admin()
    OR public.is_assigned_supervisor(p_thesis_id)
  ) THEN
    RAISE EXCEPTION 'Unauthorized: Anda tidak memiliki akses ke job SK KOP mahasiswa ini.';
  END IF;

  v_period_key := COALESCE(v_thesis.period_id::TEXT, 'default');

  SELECT * INTO v_existing
  FROM public.sk_kop_issuance_jobs
  WHERE thesis_id = p_thesis_id
    AND decree_type = p_decree_type
    AND period_key = v_period_key
  FOR UPDATE;

  IF FOUND THEN
    v_max_retries := GREATEST(1, COALESCE(v_existing.max_retries, 3));
    v_admin_notified_at := v_existing.admin_notified_at;
    IF p_reset_retry OR (p_data_hash IS NOT NULL AND p_data_hash IS DISTINCT FROM v_existing.data_hash) THEN
      v_next_retry_count := 0;
      v_admin_notified_at := NULL;
    ELSE
      v_next_retry_count := COALESCE(v_existing.retry_count, 0);
    END IF;
  END IF;

  IF p_status = 'issued' THEN
    v_next_retry_count := 0;
    v_failed_at := NULL;
    v_next_retry_at := NULL;
    v_issued_at := NOW();
    v_admin_notified_at := NULL;
  ELSIF p_status = 'failed' THEN
    v_next_retry_count := v_next_retry_count + 1;
    v_failed_at := NOW();
    v_next_retry_at := NOW() + make_interval(mins => LEAST(60, 2 * v_next_retry_count));
    v_issued_at := COALESCE(v_existing.issued_at, NULL);
  ELSIF p_status = 'not_eligible' THEN
    v_next_retry_count := 0;
    v_failed_at := NULL;
    v_next_retry_at := NULL;
  END IF;

  INSERT INTO public.sk_kop_issuance_jobs (
    thesis_id, student_id, decree_type, period_key, status,
    data_hash, retry_count, max_retries, last_error, failed_at,
    next_retry_at, storage_path, decree_id, last_checked_at,
    issued_at, admin_notified_at, updated_at
  ) VALUES (
    p_thesis_id, v_thesis.student_id, p_decree_type, v_period_key, p_status,
    COALESCE(p_data_hash, v_existing.data_hash),
    v_next_retry_count,
    v_max_retries,
    CASE WHEN p_status = 'failed' THEN LEFT(COALESCE(NULLIF(TRIM(p_last_error), ''), 'Gagal menerbitkan PDF SK KOP.'), 1000) ELSE NULL END,
    v_failed_at,
    v_next_retry_at,
    COALESCE(NULLIF(TRIM(p_storage_path), ''), CASE WHEN p_status = 'issued' THEN v_existing.storage_path ELSE NULL END),
    COALESCE(p_decree_id, CASE WHEN p_status = 'issued' THEN v_existing.decree_id ELSE NULL END),
    NOW(),
    v_issued_at,
    v_admin_notified_at,
    NOW()
  )
  ON CONFLICT (thesis_id, decree_type, period_key) DO UPDATE SET
    status = EXCLUDED.status,
    data_hash = COALESCE(EXCLUDED.data_hash, public.sk_kop_issuance_jobs.data_hash),
    retry_count = EXCLUDED.retry_count,
    last_error = EXCLUDED.last_error,
    failed_at = EXCLUDED.failed_at,
    next_retry_at = EXCLUDED.next_retry_at,
    storage_path = COALESCE(EXCLUDED.storage_path, CASE WHEN EXCLUDED.status = 'issued' THEN public.sk_kop_issuance_jobs.storage_path ELSE NULL END),
    decree_id = COALESCE(EXCLUDED.decree_id, CASE WHEN EXCLUDED.status = 'issued' THEN public.sk_kop_issuance_jobs.decree_id ELSE NULL END),
    last_checked_at = NOW(),
    issued_at = COALESCE(EXCLUDED.issued_at, public.sk_kop_issuance_jobs.issued_at),
    admin_notified_at = EXCLUDED.admin_notified_at,
    updated_at = NOW()
  RETURNING * INTO v_result;

  -- Alert admins once when repeated automatic failures reach max_retries
  IF p_status = 'failed'
     AND v_result.retry_count >= v_result.max_retries
     AND v_result.admin_notified_at IS NULL
  THEN
    SELECT full_name INTO v_student_name FROM public.profiles WHERE id = v_thesis.student_id LIMIT 1;
    v_doc_label := CASE p_decree_type
      WHEN 'sk_progres_bab' THEN 'SK KOP Progres Bab'
      ELSE 'SK KOP Bimbingan TA'
    END;

    FOR v_admin_id IN
      SELECT p.id FROM public.profiles p
      WHERE p.is_active = TRUE
        AND (
          p.role_code = 'super_admin'
          OR (p.role_code = 'program_admin' AND (p.program_id IS NULL OR p.program_id = v_thesis.program_id))
        )
    LOOP
      INSERT INTO public.notifications (user_id, title, message, category, entity_type, entity_id)
      VALUES (
        v_admin_id,
        format('Gagal Berulang: %s', v_doc_label),
        format(
          '%s untuk %s gagal diterbitkan otomatis (%s/%s percobaan). Error: %s',
          v_doc_label,
          COALESCE(v_student_name, 'Mahasiswa'),
          v_result.retry_count,
          v_result.max_retries,
          LEFT(COALESCE(v_result.last_error, 'Kesalahan tidak diketahui'), 250)
        ),
        'sk_kop_failure_alert',
        'thesis_submissions',
        p_thesis_id
      );
    END LOOP;

    UPDATE public.sk_kop_issuance_jobs
    SET admin_notified_at = NOW(), updated_at = NOW()
    WHERE id = v_result.id
    RETURNING * INTO v_result;
  END IF;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.upsert_sk_kop_job_status(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, UUID, BOOLEAN) TO authenticated;

-- 13.4 Admin diagnostic RPC to inspect any stuck or failed SK KOP issuances
CREATE OR REPLACE FUNCTION public.get_sk_kop_stuck_jobs()
RETURNS TABLE (
  thesis_id UUID,
  student_id UUID,
  student_name TEXT,
  student_nim TEXT,
  decree_type TEXT,
  job_status TEXT,
  retry_count INTEGER,
  max_retries INTEGER,
  last_error TEXT,
  failed_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_program_admin() THEN
    RAISE EXCEPTION 'Unauthorized: hanya administrator yang dapat melihat daftar job SK KOP tertahan.';
  END IF;

  RETURN QUERY
  SELECT
    t.id,
    t.student_id,
    p.full_name,
    p.nim_nip,
    dt.decree_type,
    COALESCE(j.status, 'eligible')::TEXT,
    COALESCE(j.retry_count, 0),
    COALESCE(j.max_retries, 3),
    j.last_error,
    j.failed_at,
    COALESCE(j.updated_at, t.updated_at)
  FROM public.thesis_submissions t
  JOIN public.profiles p ON p.id = t.student_id
  CROSS JOIN (VALUES ('sk_progres_bab'::TEXT), ('sk_bimbingan'::TEXT)) AS dt(decree_type)
  LEFT JOIN public.sk_kop_issuance_jobs j
    ON j.thesis_id = t.id
   AND j.decree_type = dt.decree_type
   AND j.period_key = COALESCE(t.period_id::TEXT, 'default')
  LEFT JOIN public.official_decrees od
    ON od.thesis_id = t.id
   AND od.decree_type = dt.decree_type
   AND od.is_latest = TRUE
  WHERE t.status = 'approved'
    AND (
      j.status IN ('eligible', 'failed')
      OR (j.status = 'processing' AND j.updated_at < NOW() - INTERVAL '10 minutes')
      OR (
        COALESCE((public._eval_sk_kop_eligibility_internal(t.id, dt.decree_type)->>'eligible')::BOOLEAN, FALSE) = TRUE
        AND (
          od.id IS NULL
          OR COALESCE(od.needs_reissue, FALSE) = TRUE
          OR COALESCE(od.assignment_hash, '') <> COALESCE(public._eval_sk_kop_eligibility_internal(t.id, dt.decree_type)->>'data_hash', '')
        )
      )
    )
  ORDER BY COALESCE(j.failed_at, j.updated_at, t.updated_at) DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_sk_kop_stuck_jobs() TO authenticated;

-- 13.5 Upgrade handle_sk_kop_auto_check to keep sk_kop_issuance_jobs synchronized automatically
CREATE OR REPLACE FUNCTION public.handle_sk_kop_auto_check(
  p_thesis_id UUID,
  p_decree_type TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_thesis public.thesis_submissions%ROWTYPE;
  v_period_key TEXT;
  v_eval JSONB;
  v_eligible BOOLEAN;
  v_hash TEXT;
  v_latest public.official_decrees%ROWTYPE;
  v_pending_category TEXT;
  v_pending_title TEXT;
  v_pending_message TEXT;
  v_up_to_date BOOLEAN := FALSE;
BEGIN
  IF p_thesis_id IS NULL OR p_decree_type NOT IN ('sk_progres_bab', 'sk_bimbingan') THEN
    RETURN;
  END IF;

  SELECT t.* INTO v_thesis FROM public.thesis_submissions t WHERE t.id = p_thesis_id LIMIT 1;
  IF v_thesis.id IS NULL THEN
    RETURN;
  END IF;

  v_period_key := COALESCE(v_thesis.period_id::TEXT, 'default');
  v_eval := public._eval_sk_kop_eligibility_internal(p_thesis_id, p_decree_type);
  v_eligible := COALESCE((v_eval->>'eligible')::BOOLEAN, FALSE);
  v_hash := COALESCE(v_eval->>'data_hash', '');

  SELECT od.* INTO v_latest
  FROM public.official_decrees od
  WHERE od.thesis_id = p_thesis_id
    AND od.decree_type = p_decree_type
    AND od.is_latest = TRUE
  ORDER BY od.version_number DESC
  LIMIT 1;

  IF v_latest.id IS NOT NULL THEN
    IF (NOT v_eligible) OR (COALESCE(v_latest.assignment_hash, '') <> v_hash) THEN
      IF NOT COALESCE(v_latest.needs_reissue, FALSE) THEN
        UPDATE public.official_decrees
        SET needs_reissue = TRUE, updated_at = NOW()
        WHERE id = v_latest.id;

        INSERT INTO public.activity_logs (user_id, actor_name, actor_role, action, entity, entity_id, metadata)
        VALUES (
          auth.uid(),
          'Sistem Otomatis',
          'system',
          'mark_reissue_' || p_decree_type,
          'official_decrees',
          v_latest.id,
          jsonb_build_object('thesis_id', p_thesis_id, 'eligible', v_eligible)
        );
      END IF;
    ELSE
      v_up_to_date := (NOT COALESCE(v_latest.needs_reissue, FALSE));
    END IF;
  ELSIF NOT v_eligible AND v_thesis.status = 'approved' THEN
    v_pending_category := 'sk_kop_pending_' || p_decree_type;
    v_pending_title := CASE p_decree_type
      WHEN 'sk_progres_bab' THEN 'SK KOP Progres Bab Belum Dapat Diterbitkan'
      ELSE 'SK KOP Bimbingan TA Belum Dapat Diterbitkan'
    END;
    v_pending_message := 'SK KOP belum dapat diterbitkan. Masih terdapat persyaratan yang harus diselesaikan.';

    IF NOT EXISTS (
      SELECT 1 FROM public.notifications n
      WHERE n.user_id = v_thesis.student_id
        AND n.category = v_pending_category
        AND n.entity_type = 'thesis_submissions'
        AND n.entity_id = p_thesis_id
    ) THEN
      IF (p_decree_type = 'sk_progres_bab' AND EXISTS (SELECT 1 FROM public.thesis_progress tp WHERE tp.thesis_id = p_thesis_id AND tp.submitted_at IS NOT NULL))
         OR (p_decree_type = 'sk_bimbingan' AND EXISTS (SELECT 1 FROM public.supervision_sessions ss WHERE ss.thesis_id = p_thesis_id)) THEN
        INSERT INTO public.notifications (user_id, title, message, category, entity_type, entity_id)
        VALUES (v_thesis.student_id, v_pending_title, v_pending_message, v_pending_category, 'thesis_submissions', p_thesis_id);
      END IF;
    END IF;
  END IF;

  -- Keep persistent job status table in sync (never leaves eligible records invisible)
  IF v_up_to_date THEN
    INSERT INTO public.sk_kop_issuance_jobs (
      thesis_id, student_id, decree_type, period_key, status,
      data_hash, retry_count, last_error, failed_at, next_retry_at,
      storage_path, decree_id, last_checked_at, issued_at, updated_at
    ) VALUES (
      p_thesis_id, v_thesis.student_id, p_decree_type, v_period_key, 'issued',
      v_hash, 0, NULL, NULL, NULL,
      v_latest.file_path, v_latest.id, NOW(), v_latest.created_at, NOW()
    )
    ON CONFLICT (thesis_id, decree_type, period_key) DO UPDATE SET
      status = 'issued',
      data_hash = EXCLUDED.data_hash,
      retry_count = 0,
      last_error = NULL,
      failed_at = NULL,
      next_retry_at = NULL,
      storage_path = EXCLUDED.storage_path,
      decree_id = EXCLUDED.decree_id,
      last_checked_at = NOW(),
      updated_at = NOW();
  ELSIF v_eligible THEN
    INSERT INTO public.sk_kop_issuance_jobs (
      thesis_id, student_id, decree_type, period_key, status,
      data_hash, retry_count, last_error, last_checked_at, updated_at
    ) VALUES (
      p_thesis_id, v_thesis.student_id, p_decree_type, v_period_key, 'eligible',
      v_hash, 0, NULL, NOW(), NOW()
    )
    ON CONFLICT (thesis_id, decree_type, period_key) DO UPDATE SET
      status = CASE
        WHEN public.sk_kop_issuance_jobs.data_hash IS DISTINCT FROM EXCLUDED.data_hash THEN 'eligible'
        WHEN public.sk_kop_issuance_jobs.status IN ('not_eligible', 'issued') THEN 'eligible'
        ELSE public.sk_kop_issuance_jobs.status
      END,
      data_hash = EXCLUDED.data_hash,
      retry_count = CASE
        WHEN public.sk_kop_issuance_jobs.data_hash IS DISTINCT FROM EXCLUDED.data_hash THEN 0
        ELSE public.sk_kop_issuance_jobs.retry_count
      END,
      last_error = CASE
        WHEN public.sk_kop_issuance_jobs.data_hash IS DISTINCT FROM EXCLUDED.data_hash THEN NULL
        ELSE public.sk_kop_issuance_jobs.last_error
      END,
      admin_notified_at = CASE
        WHEN public.sk_kop_issuance_jobs.data_hash IS DISTINCT FROM EXCLUDED.data_hash THEN NULL
        ELSE public.sk_kop_issuance_jobs.admin_notified_at
      END,
      last_checked_at = NOW(),
      updated_at = NOW();
  ELSE
    INSERT INTO public.sk_kop_issuance_jobs (
      thesis_id, student_id, decree_type, period_key, status,
      data_hash, retry_count, last_error, failed_at, next_retry_at,
      last_checked_at, updated_at
    ) VALUES (
      p_thesis_id, v_thesis.student_id, p_decree_type, v_period_key, 'not_eligible',
      v_hash, 0, NULL, NULL, NULL, NOW(), NOW()
    )
    ON CONFLICT (thesis_id, decree_type, period_key) DO UPDATE SET
      status = 'not_eligible',
      data_hash = EXCLUDED.data_hash,
      retry_count = 0,
      last_error = NULL,
      failed_at = NULL,
      next_retry_at = NULL,
      last_checked_at = NOW(),
      updated_at = NOW();
  END IF;
END;
$$;

-- 13.6 Explicit execute grant on 20-argument save_official_decree
GRANT EXECUTE ON FUNCTION public.save_official_decree(
  UUID, UUID, TEXT, TEXT, DATE, UUID, TEXT, TEXT, TEXT, TEXT,
  TEXT, TEXT, INTEGER, TEXT, JSONB, TEXT, TEXT, TEXT, BIGINT, TEXT
) TO authenticated;


