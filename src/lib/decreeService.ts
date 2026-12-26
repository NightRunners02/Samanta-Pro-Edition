import { generateOfficialDecreePdf } from './decreePdf';
import { buildDocumentVerificationUrl } from './pdfDigitalAuth';
import { logActivity, sendNotification, supabase } from './supabase';
import { CHAPTER_TITLES, sanitizeReadableFileName } from './utils';
import type {
  AcademicPeriod,
  DecreeChapterSnapshot,
  DecreeGuidanceSnapshot,
  DecreePersonSnapshot,
  DecreeType,
  DefenseRegistration,
  Department,
  ExamSchedule,
  ExaminerAssignment,
  OfficialDecree,
  OfficialDecreeSnapshot,
  Profile,
  Program,
  SkKopDocumentStatus,
  SkKopEligibilityResult,
  SkKopIssuanceJob,
  SkKopIssuanceState,
  SupervisionSession,
  SystemSettings,
  ThesisProgress,
  ThesisSubmission,
  ThesisSupervisor,
} from '../types/database';

export const SK_KOP_MAX_RETRIES = 3;
const inFlightSkKopMap = new Map<
  string,
  Promise<{
    data: OfficialDecree | null;
    eligibility: SkKopEligibilityResult | null;
    state: SkKopIssuanceState;
    error: string | null;
  }>
>();

export function mapJobToIssuanceState(job?: SkKopIssuanceJob | null): SkKopIssuanceState | null {
  if (!job) return null;
  return {
    status: job.status,
    error: job.last_error,
    failedAt: job.failed_at,
    retryCount: job.retry_count,
    maxRetries: job.max_retries || SK_KOP_MAX_RETRIES,
    nextRetryAt: job.next_retry_at,
    storagePath: job.storage_path,
  };
}

export async function loadSkKopIssuanceJobs(
  thesisId: string
): Promise<Partial<Record<'sk_progres_bab' | 'sk_bimbingan', SkKopIssuanceJob>>> {
  try {
    const { data, error } = await supabase
      .from('sk_kop_issuance_jobs')
      .select('*')
      .eq('thesis_id', thesisId);
    if (error || !data) return {};
    const out: Partial<Record<'sk_progres_bab' | 'sk_bimbingan', SkKopIssuanceJob>> = {};
    for (const row of data as SkKopIssuanceJob[]) {
      if (row.decree_type === 'sk_progres_bab' || row.decree_type === 'sk_bimbingan') {
        out[row.decree_type] = row;
      }
    }
    return out;
  } catch {
    return {};
  }
}

async function recordSkKopJobStatus(params: {
  thesisId: string;
  decreeType: 'sk_progres_bab' | 'sk_bimbingan';
  status: SkKopDocumentStatus;
  dataHash?: string | null;
  error?: string | null;
  storagePath?: string | null;
  decreeId?: string | null;
  resetRetry?: boolean;
}): Promise<SkKopIssuanceJob | null> {
  try {
    const { data, error } = await supabase.rpc('upsert_sk_kop_job_status', {
      p_thesis_id: params.thesisId,
      p_decree_type: params.decreeType,
      p_status: params.status,
      p_data_hash: params.dataHash || null,
      p_last_error: params.error || null,
      p_storage_path: params.storagePath || null,
      p_decree_id: params.decreeId || null,
      p_reset_retry: Boolean(params.resetRetry),
    });
    if (error || !data) return null;
    return data as SkKopIssuanceJob;
  } catch {
    return null;
  }
}

export async function validateDecreeFileExists(decree: OfficialDecree): Promise<boolean> {
  if (!decree.file_path) return false;
  try {
    const { data, error } = await supabase.storage
      .from(decree.bucket_name || 'official-decrees')
      .createSignedUrl(decree.file_path, 60);
    return !error && Boolean(data?.signedUrl);
  } catch {
    return false;
  }
}

export function getDecreeLabel(type: DecreeType): string {
  switch (type) {
    case 'sk_pembimbing':
      return 'SK Pembimbing';
    case 'sk_penguji':
      return 'SK Penguji';
    case 'sk_progres_bab':
      return 'SK KOP – Progres Tugas Akhir Per Bab';
    case 'sk_bimbingan':
      return 'SK KOP – Bimbingan TA';
  }
}

export function getDecreeCodePrefix(type: DecreeType): string {
  switch (type) {
    case 'sk_pembimbing':
      return 'PB';
    case 'sk_penguji':
      return 'PG';
    case 'sk_progres_bab':
      return 'BAB';
    case 'sk_bimbingan':
      return 'BIM';
  }
}

function getDecreeStorageSlug(type: DecreeType): string {
  switch (type) {
    case 'sk_pembimbing':
      return 'SK_Pembimbing';
    case 'sk_penguji':
      return 'SK_Penguji';
    case 'sk_progres_bab':
      return 'SK_KOP_Progres_Bab';
    case 'sk_bimbingan':
      return 'SK_KOP_Bimbingan_TA';
  }
}

export async function evaluateSkKopEligibility(
  thesisId: string,
  decreeType?: 'sk_progres_bab' | 'sk_bimbingan'
): Promise<{
  sk_progres_bab?: SkKopEligibilityResult;
  sk_bimbingan?: SkKopEligibilityResult;
  single?: SkKopEligibilityResult;
  error: string | null;
}> {
  const { data, error } = await supabase.rpc('evaluate_sk_kop_eligibility', {
    p_thesis_id: thesisId,
    p_decree_type: decreeType || null,
  });

  if (error) {
    return { error: error.message };
  }

  if (decreeType) {
    return {
      single: data as SkKopEligibilityResult,
      [decreeType]: data as SkKopEligibilityResult,
      error: null,
    };
  }

  const payload = (data || {}) as {
    sk_progres_bab?: SkKopEligibilityResult;
    sk_bimbingan?: SkKopEligibilityResult;
  };
  return {
    sk_progres_bab: payload.sk_progres_bab,
    sk_bimbingan: payload.sk_bimbingan,
    error: null,
  };
}

const ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

export function formatLecturerAcademicName(lecturer?: Partial<Profile> | null): string {
  if (!lecturer?.full_name) return 'Dosen Terdaftar';
  return [lecturer.title_prefix, lecturer.full_name, lecturer.title_suffix]
    .filter((v) => Boolean(v && v.trim()))
    .join(' ');
}

export function isSupervisorDecreeEligible(
  thesis: ThesisSubmission | null,
  supervisors: ThesisSupervisor[]
): boolean {
  return Boolean(
    thesis &&
      thesis.status === 'approved' &&
      supervisors.some((s) => s.thesis_id === thesis.id && s.status === 'active')
  );
}

export function isExaminerDecreeEligible(
  thesis: ThesisSubmission | null,
  defenseReg: DefenseRegistration | null,
  defenseSchedule: ExamSchedule | null,
  examiners: ExaminerAssignment[]
): boolean {
  if (!thesis || thesis.status !== 'approved') return false;
  if (!defenseSchedule || defenseSchedule.exam_type !== 'defense' || defenseSchedule.status === 'cancelled') {
    return false;
  }
  const hasExaminers = examiners.some(
    (e) => e.schedule_id === defenseSchedule.id && Boolean(e.lecturer_id)
  );
  if (!hasExaminers) return false;
  if (!defenseReg) return true;
  return ['approved', 'scheduled', 'completed'].includes(defenseReg.status);
}

export function buildSupervisorAssignmentHash(
  thesis: ThesisSubmission,
  supervisors: ThesisSupervisor[]
): string {
  const activeSorted = supervisors
    .filter((s) => s.thesis_id === thesis.id && s.status === 'active')
    .sort((a, b) => a.supervisor_role.localeCompare(b.supervisor_role) || a.lecturer_id.localeCompare(b.lecturer_id))
    .map((s) => `${s.supervisor_role}:${s.lecturer_id}`)
    .join('|');
  return `${thesis.title.trim()}::${activeSorted}`;
}

export function buildExaminerAssignmentHash(
  thesis: ThesisSubmission,
  schedule: ExamSchedule,
  examiners: ExaminerAssignment[]
): string {
  const sortedEx = examiners
    .filter((e) => e.schedule_id === schedule.id && Boolean(e.lecturer_id))
    .sort((a, b) => a.examiner_role.localeCompare(b.examiner_role) || a.lecturer_id.localeCompare(b.lecturer_id))
    .map((e) => `${e.examiner_role}:${e.lecturer_id}`)
    .join('|');
  return `${thesis.title.trim()}::${schedule.exam_date}::${schedule.start_time}::${schedule.end_time}::${schedule.room_name}::${sortedEx}`;
}

export function buildDefaultLetterNumber(params: {
  decreeType?: DecreeType;
  programCode?: string | null;
  facultyCode?: string | null;
  institutionCode?: string | null;
  issuedDate?: string;
  sequenceNumber?: number;
  thesisId?: string;
  versionNumber?: number;
}): string {
  const dateStr = params.issuedDate || new Date().toISOString().slice(0, 10);
  const parsed = new Date(dateStr);
  const year = !Number.isNaN(parsed.getTime()) ? String(parsed.getFullYear()) : dateStr.slice(0, 4);
  const monthRoman = !Number.isNaN(parsed.getTime())
    ? ROMAN_MONTHS[parsed.getMonth()] || 'I'
    : 'I';
  const faculty = (params.facultyCode || params.programCode || 'FT').replace(/[^a-zA-Z0-9]/g, '').toUpperCase() || 'FT';
  const inst = (params.institutionCode || 'TAFLOW').replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8) || 'TAFLOW';
  const seq = String(Math.max(1, params.sequenceNumber || 1)).padStart(3, '0');
  return `SK/${faculty}/${inst}/${seq}/${monthRoman}/${year}`;
}

export async function peekNextDecreeLetterNumber(params: {
  decreeType: DecreeType;
  thesisId: string;
  issuedDate?: string;
  facultyCode?: string | null;
  programCode?: string | null;
}): Promise<string> {
  const issuedDate = params.issuedDate || new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase.rpc('peek_next_decree_letter_number', {
    p_decree_type: params.decreeType,
    p_thesis_id: params.thesisId,
    p_issued_date: issuedDate,
  });

  if (!error && typeof data === 'string' && data.trim()) {
    return data.trim();
  }

  // Fallback read-only query (never burns a sequence number)
  const year = issuedDate.slice(0, 4);
  const [{ count }, { data: existingRows }, { data: settingsRaw }] = await Promise.all([
    supabase
      .from('official_decrees')
      .select('id', { count: 'exact', head: true })
      .gte('issued_date', `${year}-01-01`)
      .lte('issued_date', `${year}-12-31`),
    supabase.from('official_decrees').select('letter_number'),
    supabase.from('system_settings').select('app_name').limit(1).maybeSingle(),
  ]);

  const usedSet = new Set(
    ((existingRows || []) as Array<{ letter_number: string }>).map((r) => r.letter_number)
  );
  const instCode = ((settingsRaw as { app_name?: string } | null)?.app_name || 'TAFLOW')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 8);

  let seq = (count || 0) + 1;
  let candidate = buildDefaultLetterNumber({
    decreeType: params.decreeType,
    facultyCode: params.facultyCode,
    programCode: params.programCode,
    institutionCode: instCode,
    issuedDate,
    sequenceNumber: seq,
  });
  while (usedSet.has(candidate)) {
    seq += 1;
    candidate = buildDefaultLetterNumber({
      decreeType: params.decreeType,
      facultyCode: params.facultyCode,
      programCode: params.programCode,
      institutionCode: instCode,
      issuedDate,
      sequenceNumber: seq,
    });
  }
  return candidate;
}

export async function syncCompletedExamSchedules(): Promise<number> {
  const { data, error } = await supabase.rpc('sync_completed_exam_schedules');
  if (error) return 0;
  return typeof data === 'number' ? data : 0;
}

function mapExaminerRoleLabel(role: ExaminerAssignment['examiner_role']): string {
  switch (role) {
    case 'examiner_1':
      return 'Penguji 1';
    case 'examiner_2':
      return 'Penguji 2';
    case 'chair':
      return 'Penguji';
    case 'supervisor_1':
      return 'Pembimbing I';
    case 'supervisor_2':
      return 'Pembimbing II';
    default:
      return 'Penguji';
  }
}

export interface IssueDecreeOptions {
  thesisId: string;
  decreeType: DecreeType;
  actorProfileId?: string | null;
  isAdminAction?: boolean;
  customLetterNumber?: string;
  customIssuedDate?: string;
  customIssuerName?: string;
  customIssuerTitle?: string;
  customIssuerNip?: string | null;
  notifyStudent?: boolean;
  allowMissingFileRecovery?: boolean;
}

export interface DecreeDraftResult {
  pdfBlob: Blob;
  letterNumber: string;
  issuedDate: string;
  issuerName: string;
  issuerTitle: string;
  issuerNip: string | null;
  institutionName: string;
  facultyName: string;
  programName: string;
  student: Profile;
  thesis: ThesisSubmission;
  nextVersion: number;
  assignmentHash: string;
  snapshot: OfficialDecreeSnapshot;
  fileName: string;
  verificationCode: string;
}

export async function prepareOfficialDecreeDraft(
  options: IssueDecreeOptions
): Promise<{ draft: DecreeDraftResult | null; existingLatest: OfficialDecree | null; error: string | null }> {
  const {
    thesisId,
    decreeType,
    actorProfileId = null,
    isAdminAction = false,
    customLetterNumber,
    customIssuedDate,
    customIssuerName,
    customIssuerTitle,
    customIssuerNip,
  } = options;

  const [{ data: thesisRaw, error: thError }, { data: settingsRaw }, { data: existingVersions }] =
    await Promise.all([
      supabase
        .from('thesis_submissions')
        .select(
          '*, student:profiles!thesis_submissions_student_id_fkey(*, program:programs(*, department:departments(*)), department:departments(*)), program:programs(*, department:departments(*)), period:academic_periods(*)'
        )
        .eq('id', thesisId)
        .single(),
      supabase.from('system_settings').select('*').limit(1).maybeSingle(),
      supabase
        .from('official_decrees')
        .select('*')
        .eq('thesis_id', thesisId)
        .eq('decree_type', decreeType)
        .order('version_number', { ascending: false }),
    ]);

  if (thError || !thesisRaw) {
    return { draft: null, existingLatest: null, error: thError?.message || 'Data Tugas Akhir tidak ditemukan.' };
  }

  const thesis = thesisRaw as ThesisSubmission & {
    student?: Profile & { program?: Program & { department?: Department }; department?: Department };
    program?: Program & { department?: Department };
    period?: AcademicPeriod;
  };
  const student = thesis.student;
  if (!student) {
    return { draft: null, existingLatest: null, error: 'Profil mahasiswa tidak ditemukan.' };
  }

  const versions = (existingVersions || []) as OfficialDecree[];
  const existingLatest = versions.find((v) => v.is_latest) || versions[0] || null;
  const nextVersion = versions.length > 0 ? Math.max(...versions.map((v) => v.version_number)) + 1 : 1;

  if (!isAdminAction && versions.length > 0) {
    const canAutoReissue =
      (decreeType === 'sk_progres_bab' || decreeType === 'sk_bimbingan') &&
      (Boolean(existingLatest?.needs_reissue) || Boolean(options.allowMissingFileRecovery));
    if (!canAutoReissue) {
      return {
        draft: null,
        existingLatest,
        error: 'Perubahan data penugasan harus melalui proses penerbitan ulang oleh admin.',
      };
    }
  }

  const settings = (settingsRaw as SystemSettings | null) || null;
  const program = thesis.program || student.program || null;
  const department = program?.department || student.department || null;

  let period = thesis.period || null;
  if (!period) {
    const { data: activePer } = await supabase
      .from('academic_periods')
      .select('*')
      .eq('is_active', true)
      .limit(1)
      .maybeSingle();
    period = (activePer as AcademicPeriod | null) || null;
  }

  let assignmentHash = '';
  const snapshot: OfficialDecreeSnapshot = {
    student_name: student.full_name,
    student_nim: student.nim_nip || '-',
    thesis_title: thesis.title,
    period_name: period?.name || 'Periode Akademik Berjalan',
    academic_year: period?.academic_year || String(new Date().getFullYear()),
    faculty_code: department?.code || 'FT',
    program_code: program?.code || undefined,
    program_degree: program?.degree_level || 'S1',
  };

  if (decreeType === 'sk_pembimbing') {
    const { data: supData } = await supabase
      .from('thesis_supervisors')
      .select('*, lecturer:profiles!thesis_supervisors_lecturer_id_fkey(*)')
      .eq('thesis_id', thesisId)
      .eq('status', 'active')
      .order('supervisor_role');

    const supervisors = (supData || []) as ThesisSupervisor[];
    if (!isSupervisorDecreeEligible(thesis, supervisors)) {
      return {
        draft: null,
        existingLatest: null,
        error: 'SK Pembimbing belum memenuhi syarat (Judul harus Approved dan Dosen Pembimbing ditetapkan).',
      };
    }

    assignmentHash = buildSupervisorAssignmentHash(thesis, supervisors);
    snapshot.supervisors = supervisors.map(
      (s): DecreePersonSnapshot => ({
        lecturer_id: s.lecturer_id,
        full_name: formatLecturerAcademicName(s.lecturer),
        nim_nip: s.lecturer?.nim_nip || null,
        role_label: s.supervisor_role === 'primary' ? 'Pembimbing 1' : 'Pembimbing 2',
        position: s.lecturer?.position || null,
        research_field: s.lecturer?.research_field || null,
      })
    );
  } else if (decreeType === 'sk_penguji') {
    const [{ data: defRegRaw }, { data: defSchedRaw }] = await Promise.all([
      supabase
        .from('defense_registrations')
        .select('*')
        .eq('thesis_id', thesisId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('exam_schedules')
        .select('*, examiners:examiner_assignments(*, lecturer:profiles!examiner_assignments_lecturer_id_fkey(*))')
        .eq('thesis_id', thesisId)
        .eq('exam_type', 'defense')
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const defenseReg = (defRegRaw as DefenseRegistration | null) || null;
    const defenseSchedule = (defSchedRaw as (ExamSchedule & { examiners?: ExaminerAssignment[] }) | null) || null;
    const examiners = ((defenseSchedule?.examiners || []) as ExaminerAssignment[]).filter(
      (ex) => Boolean(ex.lecturer_id && ex.lecturer?.full_name)
    );

    if (!isExaminerDecreeEligible(thesis, defenseReg, defenseSchedule, examiners) || !defenseSchedule) {
      return {
        draft: null,
        existingLatest: null,
        error: 'SK Penguji belum memenuhi syarat (Dosen Penguji sidang harus ditetapkan dan disetujui admin).',
      };
    }

    const roleOrder: Record<ExaminerAssignment['examiner_role'], number> = {
      examiner_1: 1,
      examiner_2: 2,
      chair: 3,
      supervisor_1: 4,
      supervisor_2: 5,
    };

    const sortedExaminers = [...examiners].sort(
      (a, b) => (roleOrder[a.examiner_role] || 9) - (roleOrder[b.examiner_role] || 9)
    );

    assignmentHash = buildExaminerAssignmentHash(thesis, defenseSchedule, sortedExaminers);
    snapshot.exam_date = defenseSchedule.exam_date;
    snapshot.exam_time = `${defenseSchedule.start_time.slice(0, 5)} – ${defenseSchedule.end_time.slice(0, 5)}`;
    snapshot.room_name = defenseSchedule.room_name;
    snapshot.examiners = sortedExaminers.map(
      (ex): DecreePersonSnapshot => ({
        lecturer_id: ex.lecturer_id,
        full_name: formatLecturerAcademicName(ex.lecturer),
        nim_nip: ex.lecturer?.nim_nip || null,
        role_label: mapExaminerRoleLabel(ex.examiner_role),
        position: ex.lecturer?.position || null,
        research_field: ex.lecturer?.research_field || null,
      })
    );
  } else if (decreeType === 'sk_progres_bab') {
    const [eligRes, { data: supData }, { data: chapData }] = await Promise.all([
      evaluateSkKopEligibility(thesisId, 'sk_progres_bab'),
      supabase
        .from('thesis_supervisors')
        .select('*, lecturer:profiles!thesis_supervisors_lecturer_id_fkey(*)')
        .eq('thesis_id', thesisId)
        .eq('status', 'active')
        .order('supervisor_role'),
      supabase
        .from('thesis_progress')
        .select('*, reviewer:profiles!thesis_progress_reviewer_id_fkey(*), approver:profiles!thesis_progress_approved_by_fkey(*)')
        .eq('thesis_id', thesisId)
        .order('chapter_number'),
    ]);

    if (eligRes.error || !eligRes.single?.eligible) {
      return {
        draft: null,
        existingLatest: null,
        error:
          eligRes.single?.missing_requirements?.[0] ||
          eligRes.error ||
          'SK KOP Progres Tugas Akhir Per Bab belum memenuhi seluruh persyaratan.',
      };
    }

    const supervisors = (supData || []) as ThesisSupervisor[];
    const chapters = (chapData || []) as ThesisProgress[];
    assignmentHash = eligRes.single.data_hash;
    snapshot.supervisors = supervisors.map(
      (s): DecreePersonSnapshot => ({
        lecturer_id: s.lecturer_id,
        full_name: formatLecturerAcademicName(s.lecturer),
        nim_nip: s.lecturer?.nim_nip || null,
        role_label: s.supervisor_role === 'primary' ? 'Pembimbing 1' : 'Pembimbing 2',
        position: s.lecturer?.position || null,
        research_field: s.lecturer?.research_field || null,
      })
    );
    snapshot.chapters = [1, 2, 3, 4, 5].map((num): DecreeChapterSnapshot => {
      const ch = chapters.find((item) => item.chapter_number === num);
      return {
        chapter_number: num,
        chapter_title: CHAPTER_TITLES[num] || ch?.chapter_title || `BAB ${num}`,
        status: ch?.status || 'locked',
        status_label: 'Disetujui',
        submitted_at: ch?.submitted_at || null,
        reviewed_at: ch?.reviewed_at || null,
        approved_at: ch?.approved_at || null,
        revision_count: ch?.revision_count || 0,
        reviewer_name: ch?.approver
          ? formatLecturerAcademicName(ch.approver)
          : ch?.reviewer
            ? formatLecturerAcademicName(ch.reviewer)
            : supervisors[0]?.lecturer
              ? formatLecturerAcademicName(supervisors[0].lecturer)
              : null,
        feedback: ch?.feedback || null,
      };
    });
  } else {
    const [eligRes, { data: supData }, { data: sessData }] = await Promise.all([
      evaluateSkKopEligibility(thesisId, 'sk_bimbingan'),
      supabase
        .from('thesis_supervisors')
        .select('*, lecturer:profiles!thesis_supervisors_lecturer_id_fkey(*)')
        .eq('thesis_id', thesisId)
        .eq('status', 'active')
        .order('supervisor_role'),
      supabase
        .from('supervision_sessions')
        .select('*, lecturer:profiles!supervision_sessions_lecturer_id_fkey(*)')
        .eq('thesis_id', thesisId)
        .order('scheduled_date', { ascending: true })
        .order('scheduled_time', { ascending: true }),
    ]);

    if (eligRes.error || !eligRes.single?.eligible) {
      return {
        draft: null,
        existingLatest: null,
        error:
          eligRes.single?.missing_requirements?.[0] ||
          eligRes.error ||
          'SK KOP Bimbingan TA belum memenuhi seluruh persyaratan.',
      };
    }

    const supervisors = (supData || []) as ThesisSupervisor[];
    const sessions = (sessData || []) as SupervisionSession[];
    assignmentHash = eligRes.single.data_hash;
    snapshot.min_guidance_sessions = eligRes.single.metrics.min_guidance_sessions ?? null;
    snapshot.guidance_config_source = eligRes.single.metrics.config_source ?? null;
    snapshot.approved_guidance_count = eligRes.single.metrics.approved_sessions ?? 0;
    snapshot.total_guidance_count = eligRes.single.metrics.total_sessions ?? sessions.length;
    snapshot.supervisors = supervisors.map(
      (s): DecreePersonSnapshot => ({
        lecturer_id: s.lecturer_id,
        full_name: formatLecturerAcademicName(s.lecturer),
        nim_nip: s.lecturer?.nim_nip || null,
        role_label: s.supervisor_role === 'primary' ? 'Pembimbing 1' : 'Pembimbing 2',
        position: s.lecturer?.position || null,
        research_field: s.lecturer?.research_field || null,
      })
    );
    snapshot.guidance_sessions = sessions
      .filter((s) => s.status !== 'rejected')
      .map((s): DecreeGuidanceSnapshot => ({
        scheduled_date: s.scheduled_date,
        scheduled_time: s.scheduled_time,
        chapter_number: s.chapter_number,
        topic: s.topic,
        lecturer_name: s.lecturer ? formatLecturerAcademicName(s.lecturer) : 'Dosen Pembimbing',
        lecturer_notes: s.lecturer_notes || null,
        status: s.status,
        status_label: s.status === 'completed' ? 'Disetujui' : s.status,
      }));
  }

  const issuedDate = customIssuedDate || new Date().toISOString().slice(0, 10);
  const institutionName = settings?.app_name?.trim() || 'TAFlow Academic';
  const facultyName = department?.name || 'Fakultas Akademik';
  const programName = program?.name || 'Program Studi';

  const letterNumber =
    customLetterNumber?.trim() ||
    (await peekNextDecreeLetterNumber({
      decreeType,
      thesisId,
      issuedDate,
      facultyCode: department?.code,
      programCode: program?.code,
    }));

  let actorProfile: Profile | null = null;
  if (actorProfileId) {
    const { data: ap } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', actorProfileId)
      .maybeSingle();
    actorProfile = (ap as Profile | null) || null;
  }

  const deanName = department?.dean_name?.trim() || null;
  const deanNip = department?.dean_nip?.trim() || null;
  const actorAcademicName = actorProfile ? formatLecturerAcademicName(actorProfile) : null;
  const certSigName = settings?.certificate_config?.signatory_name?.trim() || null;
  const certSigNip = settings?.certificate_config?.signatory_nip?.trim() || null;

  const issuerName =
    customIssuerName?.trim() ||
    deanName ||
    actorAcademicName ||
    `Dekan ${facultyName}`;

  const issuerTitle =
    customIssuerTitle?.trim() ||
    (customIssuerName?.trim() || deanName
      ? `Dekan ${facultyName}`
      : actorProfile?.position?.trim() || `Pejabat Akademik ${facultyName}`);

  let resolvedIssuerNip: string | null = null;
  if (customIssuerNip !== undefined) {
    resolvedIssuerNip = customIssuerNip ? customIssuerNip.trim() : null;
  } else if (deanName && issuerName.trim() === deanName) {
    resolvedIssuerNip =
      deanNip ||
      (certSigName === deanName ? certSigNip : null) ||
      (actorProfile &&
      (actorProfile.full_name.trim() === deanName || actorAcademicName === deanName)
        ? actorProfile.nim_nip
        : null);
  } else if (
    actorProfile &&
    (issuerName.trim() === actorAcademicName || issuerName.trim() === actorProfile.full_name.trim())
  ) {
    resolvedIssuerNip = actorProfile.nim_nip || null;
  } else if (certSigName && issuerName.trim() === certSigName) {
    resolvedIssuerNip = certSigNip;
  }

  const seqSuffix = letterNumber.split('/')[3] || thesis.id.slice(0, 4).toUpperCase();
  const verificationCode = `${thesis.id.slice(0, 4)}-${getDecreeCodePrefix(decreeType)}-V${nextVersion}-${seqSuffix}`.toUpperCase();
  const verificationUrl = buildDocumentVerificationUrl(verificationCode);

  const pdfBlob = await generateOfficialDecreePdf({
    decreeType,
    letterNumber,
    issuedDate,
    issuerName,
    issuerTitle,
    issuerNip: resolvedIssuerNip,
    institutionName,
    facultyName,
    facultyCode: department?.code || null,
    programName,
    programCode: program?.code || null,
    contactEmail: settings?.email_config?.sender_email || null,
    versionNumber: nextVersion,
    snapshot,
    verificationCode,
    verificationUrl,
  });

  const labelPrefix = getDecreeLabel(decreeType).replace(/\s+–\s+/g, ' ');
  const cleanStudentName = sanitizeReadableFileName(student.full_name || 'Mahasiswa');
  const fileName = `${labelPrefix} - ${cleanStudentName}.pdf`;

  return {
    draft: {
      pdfBlob,
      letterNumber,
      issuedDate,
      issuerName,
      issuerTitle,
      issuerNip: resolvedIssuerNip,
      institutionName,
      facultyName,
      programName,
      student,
      thesis,
      nextVersion,
      assignmentHash,
      snapshot,
      fileName,
      verificationCode,
    },
    existingLatest,
    error: null,
  };
}

export async function issueOfficialDecree(
  options: IssueDecreeOptions
): Promise<{ data: OfficialDecree | null; error: string | null }> {
  const maxAttempts = options.customLetterNumber?.trim() ? 1 : 3;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const { draft, existingLatest, error: prepErr } = await prepareOfficialDecreeDraft(options);
    const allowAutoReissue =
      (options.decreeType === 'sk_progres_bab' || options.decreeType === 'sk_bimbingan') &&
      (Boolean(existingLatest?.needs_reissue) || Boolean(options.allowMissingFileRecovery));
    if (existingLatest && !options.isAdminAction && !allowAutoReissue) {
      return { data: existingLatest, error: null };
    }
    if (prepErr || !draft) {
      return { data: null, error: prepErr || 'Gagal menyiapkan dokumen SK.' };
    }

    if (draft.pdfBlob.size <= 0) {
      return { data: null, error: 'File PDF yang dihasilkan kosong (0 byte).' };
    }
    if (draft.pdfBlob.size > 10 * 1024 * 1024) {
      return {
        data: null,
        error: `Ukuran file PDF terlalu besar (${(draft.pdfBlob.size / (1024 * 1024)).toFixed(1)} MB). Maksimal 10 MB.`,
      };
    }

    const randHex = Math.random().toString(36).slice(2, 8);
    const storageSlug = getDecreeStorageSlug(options.decreeType);
    const filePath = `${draft.student.id}/${options.decreeType}/${Date.now()}_${randHex}_${storageSlug}.pdf`;
    const pdfFile = new File([draft.pdfBlob], draft.fileName, { type: 'application/pdf' });

    const { error: uploadError } = await supabase.storage
      .from('official-decrees')
      .upload(filePath, pdfFile, {
        cacheControl: '3600',
        upsert: false,
        contentType: 'application/pdf',
      });

    // If Storage upload fails, abort immediately — NO sequence number is burned!
    if (uploadError) {
      return { data: null, error: `Gagal mengunggah PDF ke Storage: ${uploadError.message}` };
    }

    const { data: rpcInserted, error: rpcErr } = await supabase.rpc('save_official_decree', {
      p_thesis_id: options.thesisId,
      p_student_id: draft.student.id,
      p_decree_type: options.decreeType,
      p_letter_number: draft.letterNumber,
      p_issued_date: draft.issuedDate,
      p_issued_by: options.actorProfileId || null,
      p_issuer_name: draft.issuerName,
      p_issuer_title: draft.issuerTitle,
      p_issuer_nip: draft.issuerNip,
      p_institution_name: draft.institutionName,
      p_faculty_name: draft.facultyName,
      p_program_name: draft.programName,
      p_version_number: draft.nextVersion,
      p_assignment_hash: draft.assignmentHash,
      p_snapshot_data: draft.snapshot,
      p_bucket_name: 'official-decrees',
      p_file_path: filePath,
      p_file_name: draft.fileName,
      p_file_size: pdfFile.size,
      p_verification_code: draft.verificationCode,
    });

    if (rpcErr) {
      // Idempotency recovery: check if another concurrent call already committed the exact same hash
      const { data: concurrentLatest } = await supabase
        .from('official_decrees')
        .select('*')
        .eq('thesis_id', options.thesisId)
        .eq('decree_type', options.decreeType)
        .eq('is_latest', true)
        .order('version_number', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (
        concurrentLatest &&
        !(concurrentLatest as OfficialDecree).needs_reissue &&
        (concurrentLatest as OfficialDecree).assignment_hash === draft.assignmentHash
      ) {
        await supabase.storage.from('official-decrees').remove([filePath]);
        return { data: concurrentLatest as OfficialDecree, error: null };
      }

      // Remove orphaned storage blob if DB commit rejected (e.g., concurrent conflict)
      await supabase.storage.from('official-decrees').remove([filePath]);

      if (rpcErr.message.includes('LETTER_NUMBER_CONFLICT') && attempt < maxAttempts - 1) {
        continue;
      }

      // Fallback if save_official_decree RPC has not been applied yet on DB
      if (rpcErr.message.includes('Could not find the function') || rpcErr.code === 'PGRST202') {
        const { error: reuploadErr } = await supabase.storage
          .from('official-decrees')
          .upload(filePath, pdfFile, { cacheControl: '3600', upsert: false, contentType: 'application/pdf' });
        if (reuploadErr) return { data: null, error: reuploadErr.message };

        if (draft.nextVersion > 1) {
          await supabase
            .from('official_decrees')
            .update({ is_latest: false, needs_reissue: false })
            .eq('thesis_id', options.thesisId)
            .eq('decree_type', options.decreeType)
            .eq('is_latest', true);
        }

        const { data: fallbackInserted, error: fallbackErr } = await supabase
          .from('official_decrees')
          .insert({
            thesis_id: options.thesisId,
            student_id: draft.student.id,
            decree_type: options.decreeType,
            letter_number: draft.letterNumber,
            issued_date: draft.issuedDate,
            issued_by: options.actorProfileId || null,
            issuer_name: draft.issuerName,
            issuer_title: draft.issuerTitle,
            issuer_nip: draft.issuerNip,
            institution_name: draft.institutionName,
            faculty_name: draft.facultyName,
            program_name: draft.programName,
            version_number: draft.nextVersion,
            is_latest: true,
            needs_reissue: false,
            assignment_hash: draft.assignmentHash,
            snapshot_data: draft.snapshot,
            bucket_name: 'official-decrees',
            file_path: filePath,
            file_name: draft.fileName,
            file_size: pdfFile.size,
            verification_code: draft.verificationCode,
          })
          .select('*')
          .single();

        if (fallbackErr || !fallbackInserted) {
          return { data: null, error: fallbackErr?.message || 'Gagal menyimpan data SK.' };
        }
        return await finalizeDecreeNotifications(
          fallbackInserted as OfficialDecree,
          draft,
          options
        );
      }

      return { data: null, error: rpcErr.message };
    }

    const inserted = rpcInserted as OfficialDecree;
    return await finalizeDecreeNotifications(inserted, draft, options);
  }

  return { data: null, error: 'Gagal mendapatkan nomor surat unik setelah beberapa percobaan.' };
}

async function finalizeDecreeNotifications(
  inserted: OfficialDecree,
  draft: DecreeDraftResult,
  options: IssueDecreeOptions
): Promise<{ data: OfficialDecree; error: null }> {
  // sk_progres_bab & sk_bimbingan already emit deduplicated notifications & audit logs inside save_official_decree RPC
  if (
    (options.notifyStudent ?? true) &&
    options.decreeType !== 'sk_progres_bab' &&
    options.decreeType !== 'sk_bimbingan'
  ) {
    const docLabel = getDecreeLabel(options.decreeType);
    await sendNotification({
      userId: draft.student.id,
      title: draft.nextVersion > 1 ? `${docLabel} Diperbarui` : `${docLabel} Tersedia`,
      message: `${docLabel} Nomor ${inserted.letter_number} telah diterbitkan dan tersedia di section Berkas Pendukung pada Dashboard Mahasiswa.`,
      category: 'document',
      entityType: 'official_decrees',
      entityId: inserted.id,
    });
  }

  if (options.isAdminAction) {
    await logActivity(
      draft.nextVersion > 1 ? `reissue_${options.decreeType}` : `issue_${options.decreeType}`,
      'official_decrees',
      inserted.id,
      {
        letter_number: inserted.letter_number,
        thesis_id: options.thesisId,
      }
    );
  }

  return { data: inserted, error: null };
}

export async function ensureInitialDecreeIfEligible(params: {
  thesisId: string;
  decreeType: DecreeType;
  actorProfileId?: string | null;
  isAdminAction?: boolean;
}): Promise<OfficialDecree | null> {
  const { data: existing } = await supabase
    .from('official_decrees')
    .select('*')
    .eq('thesis_id', params.thesisId)
    .eq('decree_type', params.decreeType)
    .eq('is_latest', true)
    .order('version_number', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing) {
    return existing as OfficialDecree;
  }

  const res = await issueOfficialDecree({
    thesisId: params.thesisId,
    decreeType: params.decreeType,
    actorProfileId: params.actorProfileId || null,
    isAdminAction: params.isAdminAction ?? false,
    notifyStudent: params.isAdminAction ?? false,
  });

  return res.data;
}

export async function ensureSkKopDecreeIfEligible(params: {
  thesisId: string;
  decreeType: 'sk_progres_bab' | 'sk_bimbingan';
  actorProfileId?: string | null;
  isAdminAction?: boolean;
  forceRetry?: boolean;
  onStatusChange?: (state: SkKopIssuanceState) => void;
}): Promise<{
  data: OfficialDecree | null;
  eligibility: SkKopEligibilityResult | null;
  state: SkKopIssuanceState;
  error: string | null;
}> {
  const lockKey = `${params.thesisId}:${params.decreeType}`;
  const existingFlight = inFlightSkKopMap.get(lockKey);
  if (existingFlight) {
    return existingFlight;
  }

  const run = async (): Promise<{
    data: OfficialDecree | null;
    eligibility: SkKopEligibilityResult | null;
    state: SkKopIssuanceState;
    error: string | null;
  }> => {
    const emit = (s: SkKopIssuanceState) => {
      params.onStatusChange?.(s);
    };

    try {
      const eligRes = await evaluateSkKopEligibility(params.thesisId, params.decreeType);
      if (eligRes.error || !eligRes.single) {
        const errMsg = eligRes.error || 'Gagal memeriksa persyaratan SK KOP dari database.';
        const failState: SkKopIssuanceState = {
          status: 'failed',
          error: errMsg,
          failedAt: new Date().toISOString(),
          retryCount: 1,
          maxRetries: SK_KOP_MAX_RETRIES,
          nextRetryAt: null,
          storagePath: null,
        };
        emit(failState);
        return { data: null, eligibility: null, state: failState, error: errMsg };
      }

      const eligibility = eligRes.single;
      if (!eligibility.eligible) {
        const notEligState: SkKopIssuanceState = {
          status: 'not_eligible',
          error: null,
          failedAt: null,
          retryCount: 0,
          maxRetries: SK_KOP_MAX_RETRIES,
          nextRetryAt: null,
          storagePath: null,
        };
        await recordSkKopJobStatus({
          thesisId: params.thesisId,
          decreeType: params.decreeType,
          status: 'not_eligible',
          dataHash: eligibility.data_hash,
        });
        emit(notEligState);
        return { data: null, eligibility, state: notEligState, error: null };
      }

      // Check existing latest decree + validate its PDF file actually exists in Storage
      const { data: existing } = await supabase
        .from('official_decrees')
        .select('*')
        .eq('thesis_id', params.thesisId)
        .eq('decree_type', params.decreeType)
        .eq('is_latest', true)
        .order('version_number', { ascending: false })
        .limit(1)
        .maybeSingle();

      const latest = (existing as OfficialDecree | null) || null;
      let missingFileRecovery = false;
      if (latest && !latest.needs_reissue && latest.assignment_hash === eligibility.data_hash) {
        const fileValid = await validateDecreeFileExists(latest);
        if (fileValid) {
          const issuedState: SkKopIssuanceState = {
            status: 'issued',
            error: null,
            failedAt: null,
            retryCount: 0,
            maxRetries: SK_KOP_MAX_RETRIES,
            nextRetryAt: null,
            storagePath: latest.file_path,
          };
          await recordSkKopJobStatus({
            thesisId: params.thesisId,
            decreeType: params.decreeType,
            status: 'issued',
            dataHash: eligibility.data_hash,
            storagePath: latest.file_path,
            decreeId: latest.id,
          });
          emit(issuedState);
          return { data: latest, eligibility, state: issuedState, error: null };
        }
        missingFileRecovery = true;
        try {
          await supabase.rpc('request_sk_kop_reissue', {
            p_thesis_id: params.thesisId,
            p_decree_type: params.decreeType,
            p_reason: 'File PDF tidak ditemukan di Supabase Storage',
          });
        } catch {
          // Non-fatal if Section 13 SQL has not been applied yet
        }
      }

      const jobs = await loadSkKopIssuanceJobs(params.thesisId);
      const currentJob = jobs[params.decreeType];
      const maxRetries = currentJob?.max_retries || SK_KOP_MAX_RETRIES;

      if (
        !params.forceRetry &&
        currentJob &&
        currentJob.status === 'failed' &&
        currentJob.data_hash === eligibility.data_hash &&
        currentJob.retry_count >= maxRetries
      ) {
        const cappedState: SkKopIssuanceState = {
          status: 'failed',
          error: currentJob.last_error || 'Batas percobaan otomatis tercapai. Silakan coba ulang secara manual.',
          failedAt: currentJob.failed_at,
          retryCount: currentJob.retry_count,
          maxRetries,
          nextRetryAt: currentJob.next_retry_at,
          storagePath: currentJob.storage_path,
        };
        emit(cappedState);
        return { data: missingFileRecovery ? null : latest, eligibility, state: cappedState, error: cappedState.error };
      }

      // Transition immediately to Sedang Diproses
      const processingState: SkKopIssuanceState = {
        status: 'processing',
        error: null,
        failedAt: null,
        retryCount: params.forceRetry ? 0 : currentJob?.retry_count || 0,
        maxRetries,
        nextRetryAt: null,
        storagePath: null,
      };
      emit(processingState);
      await recordSkKopJobStatus({
        thesisId: params.thesisId,
        decreeType: params.decreeType,
        status: 'processing',
        dataHash: eligibility.data_hash,
        resetRetry: Boolean(params.forceRetry),
      });

      // Bounded automatic retry loop (up to 2 immediate attempts with brief backoff)
      let lastError: string | null = null;
      let issued: OfficialDecree | null = null;
      const immediateTries = 2;

      for (let i = 0; i < immediateTries; i += 1) {
        try {
          const res = await issueOfficialDecree({
            thesisId: params.thesisId,
            decreeType: params.decreeType,
            actorProfileId: params.actorProfileId || null,
            isAdminAction: params.isAdminAction ?? false,
            notifyStudent: true,
            allowMissingFileRecovery: missingFileRecovery,
          });
          if (res.data) {
            issued = res.data;
            lastError = null;
            break;
          }
          lastError = res.error || 'Gagal menyimpan file PDF SK KOP.';
        } catch (err) {
          lastError = err instanceof Error ? err.message : 'Terjadi kesalahan saat membuat PDF SK KOP.';
        }

        if (i < immediateTries - 1) {
          await new Promise((r) => setTimeout(r, 800 * (i + 1)));
        }
      }

      if (issued) {
        const issuedState: SkKopIssuanceState = {
          status: 'issued',
          error: null,
          failedAt: null,
          retryCount: 0,
          maxRetries,
          nextRetryAt: null,
          storagePath: issued.file_path,
        };
        await recordSkKopJobStatus({
          thesisId: params.thesisId,
          decreeType: params.decreeType,
          status: 'issued',
          dataHash: eligibility.data_hash,
          storagePath: issued.file_path,
          decreeId: issued.id,
        });
        emit(issuedState);
        return { data: issued, eligibility, state: issuedState, error: null };
      }

      const failedAt = new Date().toISOString();
      const updatedJob = await recordSkKopJobStatus({
        thesisId: params.thesisId,
        decreeType: params.decreeType,
        status: 'failed',
        dataHash: eligibility.data_hash,
        error: lastError,
      });

      const nextRetryCount = updatedJob?.retry_count ?? (currentJob?.retry_count || 0) + 1;
      await logActivity(`failed_${params.decreeType}`, 'official_decrees', params.thesisId, {
        decree_type: params.decreeType,
        error: lastError,
        retry_count: nextRetryCount,
      });

      const failState: SkKopIssuanceState = {
        status: 'failed',
        error: lastError || 'Gagal menerbitkan PDF SK KOP secara otomatis.',
        failedAt: updatedJob?.failed_at || failedAt,
        retryCount: nextRetryCount,
        maxRetries,
        nextRetryAt: updatedJob?.next_retry_at || null,
        storagePath: null,
      };
      emit(failState);
      return { data: null, eligibility, state: failState, error: failState.error };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Kesalahan tidak terduga saat memproses SK KOP.';
      const failState: SkKopIssuanceState = {
        status: 'failed',
        error: msg,
        failedAt: new Date().toISOString(),
        retryCount: 1,
        maxRetries: SK_KOP_MAX_RETRIES,
        nextRetryAt: null,
        storagePath: null,
      };
      emit(failState);
      return { data: null, eligibility: null, state: failState, error: msg };
    } finally {
      inFlightSkKopMap.delete(lockKey);
    }
  };

  const promise = run();
  inFlightSkKopMap.set(lockKey, promise);
  return promise;
}

export async function downloadDecreePdf(decree: OfficialDecree): Promise<{ error: string | null }> {
  const { data: blob, error } = await supabase.storage
    .from(decree.bucket_name || 'official-decrees')
    .download(decree.file_path);

  if (error || !blob) {
    return { error: error?.message || 'Gagal mengunduh file PDF dari penyimpanan aman.' };
  }

  const pdfBlob = new Blob([blob], { type: 'application/pdf' });
  const objectUrl = URL.createObjectURL(pdfBlob);
  const anchor = document.createElement('a');
  const docPrefix = getDecreeLabel(decree.decree_type).replace(/\s+–\s+/g, ' ');
  const studentName = sanitizeReadableFileName(decree.snapshot_data?.student_name || '');
  const cleanDownloadName = studentName
    ? `${docPrefix} - ${studentName}.pdf`
    : decree.file_name?.endsWith('.pdf')
      ? decree.file_name
      : `${docPrefix}.pdf`;

  anchor.href = objectUrl;
  anchor.download = cleanDownloadName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  return { error: null };
}

export async function printDecreePdf(decree: OfficialDecree): Promise<{ error: string | null }> {
  const { data: blob, error } = await supabase.storage
    .from(decree.bucket_name || 'official-decrees')
    .download(decree.file_path);

  if (error || !blob) {
    return { error: error?.message || 'Gagal memuat file PDF untuk dicetak.' };
  }

  const pdfBlob = new Blob([blob], { type: 'application/pdf' });
  const objectUrl = URL.createObjectURL(pdfBlob);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.src = objectUrl;

  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch {
      // ignore sandbox print restrictions gracefully
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        URL.revokeObjectURL(objectUrl);
      }, 60000);
    }
  };

  document.body.appendChild(iframe);
  return { error: null };
}
