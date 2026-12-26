export type RoleCode = 'super_admin' | 'program_admin' | 'supervisor' | 'examiner' | 'student';

export type AcademicStatus = 'active' | 'leave' | 'graduated' | 'inactive';

export type ThesisStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'revision_required';

export type ThesisStage =
  | 'title_submission'
  | 'supervisor_assignment'
  | 'consultation'
  | 'defense_registration'
  | 'final_defense'
  | 'final_assessment'
  | 'plagiarism_verification'
  | 'yudisium'
  | 'completed';

export type DocumentCategory =
  | 'proposal'
  | 'chapter_1'
  | 'chapter_2'
  | 'chapter_3'
  | 'chapter_4'
  | 'chapter_5'
  | 'full_thesis'
  | 'research_letter'
  | 'payment_receipt'
  | 'seminar_document'
  | 'defense_document'
  | 'thesis_revision'
  | 'plagiarism_report'
  | 'graduation_document'
  | 'supporting_document';

export type DocumentStatus =
  | 'pending'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'revision_required';

export type GuidanceStatus =
  | 'requested'
  | 'scheduled'
  | 'completed'
  | 'rejected'
  | 'rescheduled'
  | 'needs_revision';

export type ChapterStatus =
  | 'locked'
  | 'active'
  | 'waiting_review'
  | 'needs_revision'
  | 'waiting_confirmation'
  | 'confirmed'
  | 'not_started'
  | 'in_progress'
  | 'submitted'
  | 'approved';

export type ExamRegistrationStatus =
  | 'draft'
  | 'submitted'
  | 'verification'
  | 'approved'
  | 'scheduled'
  | 'completed'
  | 'rejected'
  | 'revision_required';

export type PlagiarismStatus =
  | 'not_submitted'
  | 'pending_verification'
  | 'under_verification'
  | 'approved'
  | 'rejected'
  | 'revision_required';

export type GraduationStatus =
  | 'incomplete'
  | 'submitted'
  | 'under_verification'
  | 'revision_required'
  | 'approved'
  | 'graduated';

export interface Department {
  id: string;
  code: string;
  name: string;
  dean_name: string | null;
  dean_nip?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface Program {
  id: string;
  department_id: string;
  code: string;
  name: string;
  degree_level: string;
  min_sks: number;
  min_gpa: number;
  max_plagiarism_pct: number;
  max_supervisors: number;
  min_guidance_sessions: number;
  allow_proposed_supervisor: boolean;
  is_active: boolean;
  created_at: string;
  department?: Department;
}

export interface AcademicPeriod {
  id: string;
  code: string;
  name: string;
  academic_year: string;
  semester: 'Ganjil' | 'Genap' | 'Pendek';
  start_date: string;
  end_date: string;
  submission_open: string | null;
  submission_close: string | null;
  is_active: boolean;
  created_at: string;
}

export interface Profile {
  id: string;
  role_id: string | null;
  role_code: RoleCode;
  full_name: string;
  nim_nip: string | null;
  email: string;
  phone: string | null;
  department_id: string | null;
  program_id: string | null;
  entry_year: number | null;
  semester: number | null;
  gpa: number | null;
  completed_sks: number | null;
  academic_status: AcademicStatus;
  title_prefix: string | null;
  title_suffix: string | null;
  position: string | null;
  research_field: string | null;
  consultation_schedule: string | null;
  max_supervisee_quota: number;
  max_examiner_quota?: number;
  avatar_url: string | null;
  is_active: boolean;
  notification_prefs: {
    email: boolean;
    realtime: boolean;
    schedule_alerts: boolean;
    review_alerts: boolean;
  };
  privacy_prefs: {
    show_email: boolean;
    show_phone: boolean;
  };
  created_at: string;
  updated_at: string;
  department?: Department | null;
  program?: Program | null;
}

export interface SubmissionRequirement {
  id: string;
  program_id: string | null;
  stage: 'title_submission' | 'seminar_proposal' | 'defense_registration' | 'yudisium';
  title: string;
  description: string | null;
  requirement_type: 'academic' | 'administrative' | 'document' | 'guidance';
  rule_key: string | null;
  rule_value: string | null;
  is_required: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface ThesisSubmission {
  id: string;
  student_id: string;
  program_id: string | null;
  period_id: string | null;
  title: string;
  abstract: string | null;
  background: string;
  problem_statement: string;
  research_objectives: string;
  research_methodology: string;
  research_field: string;
  proposed_supervisor_1: string | null;
  proposed_supervisor_2: string | null;
  proposal_document_id: string | null;
  status: ThesisStatus;
  current_stage: ThesisStage;
  reviewer_notes: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  submitted_at: string | null;
  approved_at: string | null;
  created_at: string;
  updated_at: string;
  student?: Profile;
  program?: Program;
  period?: AcademicPeriod;
}

export interface ThesisSupervisor {
  id: string;
  thesis_id: string;
  student_id: string;
  lecturer_id: string;
  supervisor_role: 'primary' | 'secondary';
  assigned_by: string | null;
  status: 'active' | 'replaced' | 'completed';
  notes: string | null;
  assigned_at: string;
  lecturer?: Profile;
  student?: Profile;
  thesis?: ThesisSubmission;
}

export interface ThesisDocument {
  id: string;
  thesis_id: string | null;
  student_id: string;
  category: DocumentCategory;
  title: string;
  file_name: string;
  file_path: string;
  bucket_name: string;
  mime_type: string | null;
  file_size: number;
  version_number: number;
  parent_document_id: string | null;
  is_latest: boolean;
  status: DocumentStatus;
  revision_notes: string | null;
  uploaded_by: string;
  created_at: string;
  updated_at: string;
  student?: Profile;
}

export interface DocumentReview {
  id: string;
  document_id: string;
  reviewer_id: string;
  decision:
    | 'waiting_review'
    | 'waiting_confirmation'
    | 'confirmed'
    | 'approved'
    | 'rejected'
    | 'revision_required'
    | 'comment';
  comments: string;
  created_at: string;
  reviewer?: Profile;
}

export interface ThesisProgress {
  id: string;
  thesis_id: string;
  student_id: string;
  chapter_number: number;
  chapter_title: string;
  progress_percent: number;
  status: ChapterStatus;
  latest_document_id: string | null;
  reviewer_id?: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  approved_by: string | null;
  approved_at: string | null;
  revision_count: number;
  feedback: string | null;
  updated_at: string;
  latest_document?: ThesisDocument | null;
  reviewer?: Profile | null;
  approver?: Profile | null;
}

export type ThesisRevisionStatus =
  | 'none'
  | 'pending'
  | 'submitted'
  | 'under_review'
  | 'needs_revision'
  | 'confirmed'
  | 'approved'
  | 'completed';

export interface ThesisRevision {
  id: string;
  thesis_id: string;
  student_id: string;
  schedule_id: string | null;
  document_id: string | null;
  student_notes: string | null;
  examiner_notes: string | null;
  supervisor_notes?: string | null;
  reviewed_by: string | null;
  confirmed_by?: string | null;
  status: ThesisRevisionStatus;
  submitted_at: string | null;
  reviewed_at: string | null;
  confirmed_at?: string | null;
  created_at: string;
  updated_at: string;
  document?: ThesisDocument | null;
  reviewer?: Profile | null;
  confirmer?: Profile | null;
}

export interface ThesisRevisionLog {
  id: string;
  revision_id: string;
  thesis_id: string;
  student_id: string;
  previous_status: string | null;
  new_status: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: string | null;
  notes: string | null;
  created_at: string;
}

export interface SupervisionSession {
  id: string;
  thesis_id: string;
  student_id: string;
  lecturer_id: string;
  chapter_number: number | null;
  topic: string;
  scheduled_date: string;
  scheduled_time: string;
  alternative_date: string | null;
  alternative_time: string | null;
  student_notes: string | null;
  lecturer_notes: string | null;
  attachment_document_id: string | null;
  status: GuidanceStatus;
  revision_history: Array<{
    timestamp: string;
    actor: string;
    note: string;
    status: string;
  }>;
  created_at: string;
  updated_at: string;
  student?: Profile;
  lecturer?: Profile;
  thesis?: ThesisSubmission;
  attachment?: ThesisDocument | null;
}

export interface SeminarRegistration {
  id: string;
  thesis_id: string;
  student_id: string;
  period_id: string | null;
  proposal_document_id: string | null;
  supporting_document_id: string | null;
  requirements_checklist: Array<{ id: string; title: string; met: boolean }>;
  supervisor_approved: boolean;
  status: ExamRegistrationStatus;
  admin_notes: string | null;
  verified_by: string | null;
  verified_at: string | null;
  submitted_at: string | null;
  created_at: string;
  student?: Profile;
  thesis?: ThesisSubmission;
  proposal_document?: ThesisDocument | null;
  supporting_document?: ThesisDocument | null;
}

export interface DefenseRegistration {
  id: string;
  thesis_id: string;
  student_id: string;
  period_id: string | null;
  full_thesis_document_id: string | null;
  supporting_document_id: string | null;
  requirements_checklist: Array<{ id: string; title: string; met: boolean }>;
  supervisor_1_approved: boolean;
  supervisor_2_approved: boolean;
  status: ExamRegistrationStatus;
  admin_notes: string | null;
  verified_by: string | null;
  verified_at: string | null;
  submitted_at: string | null;
  created_at: string;
  student?: Profile;
  thesis?: ThesisSubmission;
  full_thesis_document?: ThesisDocument | null;
  supporting_document?: ThesisDocument | null;
}

export interface ExamSchedule {
  id: string;
  thesis_id: string;
  student_id: string;
  exam_type: 'seminar' | 'defense';
  seminar_registration_id: string | null;
  defense_registration_id: string | null;
  exam_date: string;
  start_time: string;
  end_time: string;
  room_name: string;
  meeting_link: string | null;
  status: 'scheduled' | 'ongoing' | 'completed' | 'cancelled' | 'rescheduled';
  notes: string | null;
  created_at: string;
  student?: Profile;
  thesis?: ThesisSubmission;
  examiners?: ExaminerAssignment[];
}

export interface ExaminerAssignment {
  id: string;
  schedule_id: string;
  thesis_id: string;
  lecturer_id: string;
  examiner_role: 'chair' | 'examiner_1' | 'examiner_2' | 'supervisor_1' | 'supervisor_2';
  approval_status: 'pending' | 'approved' | 'revision_required';
  revision_notes: string | null;
  lecturer?: Profile;
}

export interface ExamScore {
  id: string;
  schedule_id: string;
  thesis_id: string;
  examiner_id: string;
  presentation_score: number;
  substance_score: number;
  methodology_score: number;
  results_score: number;
  mastery_score: number;
  revision_score: number;
  weighted_total: number;
  evaluation_notes: string | null;
  revision_notes: string | null;
  is_finalized: boolean;
  created_at: string;
  examiner?: Profile;
}

export interface PlagiarismCheck {
  id: string;
  thesis_id: string;
  student_id: string;
  document_id?: string | null;
  supporting_document_id?: string | null;
  submission_mode?: string | null;
  has_submitted_url?: boolean;
  url_received_at?: string | null;
  url_version?: number;
  similarity_percent: number | null;
  max_allowed_percent: number;
  tool_used: string | null;
  status: PlagiarismStatus;
  reviewer_notes: string | null;
  recommendation?: string | null;
  checked_by_name?: string | null;
  is_result_published?: boolean;
  published_at?: string | null;
  verified_by: string | null;
  verified_at: string | null;
  submitted_at: string | null;
  created_at: string;
  student?: Profile;
  thesis?: ThesisSubmission;
  document?: ThesisDocument | null;
  supporting_document?: ThesisDocument | null;
}

export interface PlagiarismStatusLogItem {
  id: string;
  previous_status: string | null;
  new_status: string;
  notes: string | null;
  actor_name?: string | null;
  actor_role?: string | null;
  is_public?: boolean;
  created_at: string;
}

export interface PlagiarismStudentStatus {
  id: string;
  thesis_id: string;
  student_id: string;
  submission_mode: string;
  has_submitted_url: boolean;
  url_received_at: string | null;
  url_version: number;
  max_allowed_percent: number;
  status: PlagiarismStatus;
  is_result_published: boolean;
  published_at: string | null;
  similarity_percent: number | null;
  reviewer_notes: string | null;
  recommendation: string | null;
  checked_by_name: string | null;
  verified_at: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at?: string;
  history: PlagiarismStatusLogItem[];
}

export interface PlagiarismAdminRow {
  id: string;
  thesis_id: string;
  student_id: string;
  student_name: string | null;
  student_nim: string | null;
  program_name: string | null;
  thesis_title: string | null;
  submission_mode: string;
  has_submitted_url: boolean;
  document_url: string | null;
  url_version: number;
  url_received_at: string | null;
  url_history_count: number;
  max_allowed_percent: number;
  status: PlagiarismStatus;
  is_result_published: boolean;
  published_at: string | null;
  similarity_percent: number | null;
  reviewer_notes: string | null;
  recommendation: string | null;
  checked_by_name: string | null;
  verified_at: string | null;
  submitted_at: string | null;
  created_at: string;
}

export interface PlagiarismUrlHistoryItem {
  id: string;
  document_url: string;
  version_number: number;
  is_latest: boolean;
  submitted_at: string;
}

export interface GraduationRecord {
  id: string;
  thesis_id: string;
  student_id: string;
  period_id: string | null;
  yudisium_period: string | null;
  checklist: Record<string, boolean>;
  final_score: number | null;
  final_grade: string | null;
  status: GraduationStatus;
  graduation_date: string | null;
  certificate_number: string | null;
  admin_notes: string | null;
  validated_at: string | null;
  submitted_at: string | null;
  created_at: string;
  student?: Profile;
  thesis?: ThesisSubmission;
}

export type NotificationSourceCategory =
  | 'mahasiswa'
  | 'dosen_pembimbing'
  | 'dosen_penguji'
  | 'sistem';

export interface AppNotification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  category: string;
  entity_type: string | null;
  entity_id: string | null;
  actor_id?: string | null;
  actor_name?: string | null;
  actor_role?: string | null;
  source_category?: NotificationSourceCategory;
  target_page?: string | null;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export type DefenseChecklistStatus =
  | 'belum_terpenuhi'
  | 'menunggu_verifikasi'
  | 'perlu_revisi'
  | 'terpenuhi';

export interface DefenseChecklistItem {
  requirement_id: string;
  title: string;
  description: string | null;
  requirement_type: 'academic' | 'administrative' | 'document' | 'guidance';
  rule_key: string | null;
  rule_value: string | null;
  is_required: boolean;
  sort_order: number;
  evaluation_mode: 'system' | 'verification';
  status: DefenseChecklistStatus;
  detail_text: string | null;
  student_note: string | null;
  verifier_notes: string | null;
  verifier_role: string | null;
  verified_at: string | null;
  requested_at: string | null;
}

export interface DefenseChecklistLog {
  id: string;
  checklist_id: string | null;
  thesis_id: string;
  student_id: string;
  requirement_id: string;
  previous_status: string | null;
  new_status: string;
  changed_by: string | null;
  changed_by_name: string | null;
  changed_by_role: string | null;
  notes: string | null;
  created_at: string;
}

export interface ActivityLog {
  id: string;
  user_id: string | null;
  actor_name: string;
  actor_role: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface ScoringWeights {
  presentation: number;
  substance: number;
  methodology: number;
  results: number;
  mastery: number;
  revision: number;
}

export interface SystemSettings {
  id: string;
  app_name: string;
  logo_url: string | null;
  favicon_url: string | null;
  active_period_id: string | null;
  max_supervisors: number;
  max_examiners: number;
  default_min_sks: number;
  default_min_gpa: number;
  default_max_plagiarism_pct: number;
  max_upload_mb: number;
  allowed_file_formats: string[];
  scoring_weights: ScoringWeights;
  email_config: {
    sender_name: string;
    sender_email: string;
    smtp_enabled: boolean;
  };
  notification_settings: {
    notify_on_submission: boolean;
    notify_on_schedule: boolean;
    notify_on_grade: boolean;
  };
  certificate_config?: CertificateConfig | null;
  maintenance_mode: boolean;
  updated_at: string;
}

export interface LecturerQuotaSummary {
  id: string;
  full_name: string;
  title_prefix: string | null;
  title_suffix: string | null;
  role_code: RoleCode;
  program_name: string | null;
  research_field: string | null;
  consultation_schedule: string | null;
  max_quota: number;
  active_count: number;
  available_quota: number;
  is_available: boolean;
}

export type DecreeType = 'sk_pembimbing' | 'sk_penguji' | 'sk_progres_bab' | 'sk_bimbingan';

export interface DecreePersonSnapshot {
  lecturer_id: string;
  full_name: string;
  nim_nip: string | null;
  role_label: string;
  position: string | null;
  research_field: string | null;
}

export interface DecreeChapterSnapshot {
  chapter_number: number;
  chapter_title: string;
  status: string;
  status_label: string;
  submitted_at: string | null;
  reviewed_at: string | null;
  approved_at: string | null;
  revision_count: number;
  reviewer_name: string | null;
  feedback: string | null;
}

export interface DecreeGuidanceSnapshot {
  scheduled_date: string;
  scheduled_time: string;
  chapter_number: number | null;
  topic: string;
  lecturer_name: string;
  lecturer_notes: string | null;
  status: string;
  status_label: string;
}

export interface OfficialDecreeSnapshot {
  student_name: string;
  student_nim: string;
  thesis_title: string;
  period_name: string;
  academic_year: string;
  faculty_code?: string;
  program_code?: string;
  program_degree?: string;
  supervisors?: DecreePersonSnapshot[];
  examiners?: DecreePersonSnapshot[];
  chapters?: DecreeChapterSnapshot[];
  guidance_sessions?: DecreeGuidanceSnapshot[];
  min_guidance_sessions?: number | null;
  guidance_config_source?: string | null;
  approved_guidance_count?: number;
  total_guidance_count?: number;
  exam_date?: string | null;
  exam_time?: string | null;
  room_name?: string | null;
}

export type SkKopEligibilityState =
  | 'incomplete'
  | 'waiting_approval'
  | 'eligible'
  | 'blocked_error';

export interface SkKopEligibilityCheck {
  key: string;
  label: string;
  met: boolean;
}

export interface SkKopEligibilityResult {
  decree_type: 'sk_progres_bab' | 'sk_bimbingan';
  eligible: boolean;
  state: SkKopEligibilityState;
  missing_requirements: string[];
  checks: SkKopEligibilityCheck[];
  data_hash: string;
  metrics: {
    total_chapters?: number;
    recorded_chapters?: number;
    uploaded_chapters?: number;
    approved_chapters?: number;
    revision_chapters?: number;
    waiting_chapters?: number;
    total_sessions?: number;
    approved_sessions?: number;
    waiting_sessions?: number;
    revision_sessions?: number;
    rejected_sessions?: number;
    min_guidance_sessions?: number | null;
    config_source?: string | null;
    has_supervisor?: boolean;
    supervisor_count?: number;
    faculty_name?: string | null;
    program_name?: string | null;
    dean_configured?: boolean;
  };
}

export type SkKopDocumentStatus =
  | 'not_eligible'
  | 'eligible'
  | 'processing'
  | 'issued'
  | 'failed';

export interface SkKopIssuanceState {
  status: SkKopDocumentStatus;
  error: string | null;
  failedAt: string | null;
  retryCount: number;
  maxRetries: number;
  nextRetryAt: string | null;
  storagePath: string | null;
}

export interface SkKopIssuanceJob {
  id: string;
  thesis_id: string;
  student_id: string;
  decree_type: 'sk_progres_bab' | 'sk_bimbingan';
  period_key: string;
  status: SkKopDocumentStatus;
  data_hash: string | null;
  retry_count: number;
  max_retries: number;
  last_error: string | null;
  failed_at: string | null;
  next_retry_at: string | null;
  storage_path: string | null;
  decree_id: string | null;
  last_checked_at: string;
  issued_at: string | null;
  admin_notified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OfficialDecree {
  id: string;
  thesis_id: string;
  student_id: string;
  decree_type: DecreeType;
  letter_number: string;
  issued_date: string;
  issued_by: string | null;
  issuer_name: string;
  issuer_title: string;
  issuer_nip: string | null;
  institution_name: string;
  faculty_name: string;
  program_name: string;
  version_number: number;
  is_latest: boolean;
  needs_reissue: boolean;
  assignment_hash: string | null;
  snapshot_data: OfficialDecreeSnapshot;
  bucket_name: string;
  file_path: string;
  file_name: string;
  file_size: number;
  verification_code?: string | null;
  created_at: string;
  updated_at: string;
}

export type CertificateTemplateStyle = 'academic_navy' | 'classic_gold' | 'modern_minimal';

export type CertificateStatus = 'valid' | 'revoked';

export interface CertificateConfig {
  template_style: CertificateTemplateStyle;
  university_name: string;
  university_subtitle: string;
  city: string;
  certificate_title: string;
  number_format: string;
  signatory_name: string;
  signatory_title: string;
  signatory_nip: string;
  logo_url: string | null;
  signature_image_url: string | null;
  stamp_image_url: string | null;
  show_official_stamp: boolean;
  default_issue_mode: 'graduation_date' | 'today';
}

export interface GraduationCertificateMetadata {
  template_style: CertificateTemplateStyle;
  university_name: string;
  university_subtitle: string;
  city: string;
  faculty_name: string;
  faculty_code?: string;
  program_name: string;
  program_code?: string;
  student_name: string;
  student_nim: string;
  thesis_title: string;
  yudisium_period?: string | null;
  final_score?: number | null;
  final_grade?: string | null;
  signatory_name: string;
  signatory_title: string;
  signatory_nip?: string | null;
  show_official_stamp: boolean;
  reissue_reason?: string | null;
}

export interface GraduationCertificate {
  id: string;
  student_id: string;
  thesis_submission_id: string;
  graduation_record_id: string;
  certificate_number: string;
  certificate_type: string;
  issue_date: string;
  graduation_date: string;
  certificate_status: CertificateStatus;
  pdf_storage_path: string;
  verification_code: string;
  version: number;
  is_latest: boolean;
  issued_by: string | null;
  revoked_at: string | null;
  revocation_reason: string | null;
  certificate_metadata: GraduationCertificateMetadata;
  created_at: string;
  updated_at: string;
  student?: Profile;
  thesis_submission?: ThesisSubmission;
  graduation_record?: GraduationRecord;
  issuer?: Profile | null;
}

export interface CertificateVerificationResult {
  certificate_number: string;
  certificate_type: string;
  student_name: string;
  student_nim: string;
  program_name: string;
  thesis_title: string;
  graduation_date: string;
  issue_date: string;
  certificate_status: CertificateStatus;
  verification_code: string;
  version: number;
  revoked_at: string | null;
  revocation_reason: string | null;
  university_name: string;
  faculty_name: string;
}

export interface DocumentVerificationRecord {
  id: string;
  document_category: 'academic_report' | 'sk_pembimbing' | 'sk_penguji' | 'certificate' | string;
  document_number: string;
  verification_code: string;
  document_type: string;
  report_type: string | null;
  document_title: string;
  institution_name: string;
  faculty_name: string | null;
  faculty_code: string | null;
  program_name: string | null;
  program_code: string | null;
  stamp_unit: string | null;
  signer_id: string | null;
  signer_name: string;
  signer_title: string;
  signer_nip: string | null;
  issued_date: string;
  issued_by: string | null;
  authenticity_status: 'valid' | 'superseded' | 'revoked';
  revoked_at: string | null;
  revocation_reason: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface OfficialDocumentVerificationResult {
  document_category: string;
  document_number: string;
  document_type: string;
  document_title: string;
  signer_name: string;
  signer_title: string;
  signer_nip: string | null;
  issued_date: string;
  authenticity_status: 'valid' | 'superseded' | 'revoked';
  status_detail: string;
  verification_code: string;
  version_number: number;
  institution_name: string;
  faculty_name: string;
  program_name: string;
  subject_name: string | null;
  subject_nim: string | null;
  extra_info: string | null;
  revoked_at: string | null;
  revocation_reason: string | null;
}

export type QuotaCategory = 'supervisor' | 'examiner';
export type QuotaStatusCode = 'available' | 'almost_full' | 'full';

export interface LecturerQuotaDirectoryRow {
  id: string;
  full_name: string;
  title_prefix: string | null;
  title_suffix: string | null;
  nim_nip: string | null;
  role_code: RoleCode;
  program_id: string | null;
  program_name: string | null;
  position: string | null;
  research_field: string | null;
  consultation_schedule: string | null;
  max_quota: number;
  active_count: number;
  available_quota: number;
  quota_status: QuotaStatusCode;
  history_count: number;
  has_dual_role: boolean;
  is_available: boolean;
}

export interface LecturerQuotaAssignmentItem {
  id: string;
  student_name: string;
  student_nim: string | null;
  thesis_title: string | null;
  assignment_role: string;
  status: string;
  assignment_date: string | null;
  is_own: boolean;
}

export interface LecturerQuotaDetailPayload {
  lecturer: {
    id: string;
    full_name: string;
    title_prefix: string | null;
    title_suffix: string | null;
    nim_nip: string | null;
    program_id: string | null;
    program_name: string | null;
    position: string | null;
    research_field: string | null;
    consultation_schedule: string | null;
    max_supervisee_quota: number;
    max_examiner_quota: number;
  };
  category: QuotaCategory;
  max_quota: number;
  active_count: number;
  available_quota: number;
  can_view_full_students: boolean;
  can_edit_quota: boolean;
  active_items: LecturerQuotaAssignmentItem[];
  history_items: LecturerQuotaAssignmentItem[];
}

