import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileSearch,
  History,
  Link2,
  Loader2,
  Lock,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { EmptyState } from '../../../components/ui/EmptyState';
import {
  PostDefenseStepper,
  isDefenseCompleted,
} from '../../../components/ui/PostDefenseStepper';
import { TableSkeleton } from '../../../components/ui/Skeleton';
import { PLAGIARISM_STATUS_LABELS, StatusBadge } from '../../../components/ui/StatusBadge';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import { syncCompletedExamSchedules } from '../../../lib/decreeService';
import { validateSubmissionUrl } from '../../../lib/plagiarismUrl';
import { formatSupabaseError, logActivity, supabase } from '../../../lib/supabase';
import { cn, computeEffectiveExamStatus, formatDateTime } from '../../../lib/utils';
import type {
  DefenseRegistration,
  ExamSchedule,
  ExamScore,
  GraduationRecord,
  PlagiarismCheck,
  PlagiarismStudentStatus,
  Program,
  ThesisDocument,
  ThesisRevision,
  ThesisSubmission,
} from '../../../types/database';

interface PlagiarismPageProps {
  onNavigate?: (pageId: string) => void;
  embedded?: boolean;
}

export function PlagiarismPage({ onNavigate, embedded = false }: PlagiarismPageProps) {
  const { profile, systemSettings } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [thesis, setThesis] = useState<ThesisSubmission | null>(null);
  const [program, setProgram] = useState<Program | null>(null);
  const [defenseSchedule, setDefenseSchedule] = useState<ExamSchedule | null>(null);
  const [defenseRegistration, setDefenseRegistration] = useState<DefenseRegistration | null>(null);
  const [scores, setScores] = useState<ExamScore[]>([]);
  const [thesisRevision, setThesisRevision] = useState<ThesisRevision | null>(null);
  const [fullThesisDoc, setFullThesisDoc] = useState<ThesisDocument | null>(null);
  const [graduation, setGraduation] = useState<GraduationRecord | null>(null);
  const [record, setRecord] = useState<PlagiarismStudentStatus | null>(null);

  // Ephemeral input state — strictly cleared immediately after successful submit
  const [documentUrlInput, setDocumentUrlInput] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);

  const loadData = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!profile?.id) return;
      if (!opts?.silent) setLoading(true);
      await syncCompletedExamSchedules();

      const { data: tData } = await supabase
        .from('thesis_submissions')
        .select('*')
        .eq('student_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const currentThesis = (tData as ThesisSubmission) || null;
      setThesis(currentThesis);

      if (currentThesis) {
        const [
          { data: pData },
          { data: schedData },
          { data: defRegData },
          { data: scoreData },
          { data: revData },
          { data: docData },
          { data: gradData },
          { data: plagStatusData },
        ] = await Promise.all([
          currentThesis.program_id
            ? supabase.from('programs').select('*').eq('id', currentThesis.program_id).maybeSingle()
            : Promise.resolve({ data: null }),
          supabase
            .from('exam_schedules')
            .select('*')
            .eq('thesis_id', currentThesis.id)
            .eq('exam_type', 'defense')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
          supabase
            .from('defense_registrations')
            .select('*')
            .eq('thesis_id', currentThesis.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
          supabase.from('exam_scores').select('*').eq('thesis_id', currentThesis.id),
          supabase
            .from('thesis_revisions')
            .select('*')
            .eq('thesis_id', currentThesis.id)
            .maybeSingle(),
          supabase
            .from('thesis_documents')
            .select('*')
            .eq('thesis_id', currentThesis.id)
            .eq('category', 'full_thesis')
            .eq('is_latest', true)
            .limit(1)
            .maybeSingle(),
          supabase
            .from('graduation_records')
            .select('*')
            .eq('thesis_id', currentThesis.id)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
          supabase.rpc('get_my_plagiarism_status', { p_thesis_id: currentThesis.id }),
        ]);

        setProgram((pData as Program) || null);
        const rawSched = (schedData as ExamSchedule) || null;
        setDefenseSchedule(
          rawSched ? { ...rawSched, status: computeEffectiveExamStatus(rawSched) } : null
        );
        setDefenseRegistration((defRegData as DefenseRegistration) || null);
        setScores((scoreData || []) as ExamScore[]);
        setThesisRevision((revData as ThesisRevision) || null);
        setFullThesisDoc((docData as ThesisDocument) || null);
        setGraduation((gradData as GraduationRecord) || null);
        setRecord((plagStatusData as PlagiarismStudentStatus) || null);
      } else {
        setRecord(null);
      }

      if (!opts?.silent) setLoading(false);
    },
    [profile?.id]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Realtime sync on non-secret status table (raw URLs are NEVER in supabase_realtime)
  useEffect(() => {
    if (!profile?.id) return;
    const channel = supabase
      .channel(`student_plagiarism_status_${profile.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'plagiarism_checks', filter: `student_id=eq.${profile.id}` },
        () => loadData({ silent: true })
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'exam_schedules', filter: `student_id=eq.${profile.id}` },
        () => loadData({ silent: true })
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [profile?.id, loadData]);

  const maxAllowed =
    record?.max_allowed_percent ??
    program?.max_plagiarism_pct ??
    systemSettings?.default_max_plagiarism_pct ??
    25;

  const defenseDone = isDefenseCompleted(defenseSchedule, defenseRegistration, scores);
  const currentStatus = record?.status || 'not_submitted';
  const canSubmitUrl =
    defenseDone &&
    ['not_submitted', 'revision_required', 'rejected'].includes(currentStatus);

  const handleSubmitUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!thesis || !profile) return;

    setValidationError(null);
    const validation = validateSubmissionUrl(documentUrlInput);
    if (!validation.valid || !validation.normalizedUrl) {
      setValidationError(validation.error || 'URL dokumen tidak valid.');
      return;
    }

    setSubmitting(true);
    const { data, error } = await supabase.rpc('submit_plagiarism_url', {
      p_thesis_id: thesis.id,
      p_document_url: validation.normalizedUrl,
    });
    setSubmitting(false);

    if (error) {
      const msg = formatSupabaseError(error, 'Gagal mengirim URL untuk verifikasi.');
      setValidationError(msg);
      showToast('Pengiriman URL gagal', 'error', msg);
      return;
    }

    // Immediately purge URL from React state & log activity WITHOUT raw URL
    setDocumentUrlInput('');
    setValidationError(null);
    const returnedId = (data as { id?: string } | null)?.id || record?.id || thesis.id;
    await logActivity('submit_plagiarism_url', 'plagiarism_checks', returnedId, {
      mode: 'url',
    });

    showToast(
      'URL berhasil dikirim',
      'success',
      'Tautan dokumen telah diterima oleh Admin. Demi keamanan, URL disembunyikan dari tampilan mahasiswa.'
    );
    await loadData({ silent: true });
  };

  if (loading) {
    return <TableSkeleton rows={4} columns={3} />;
  }

  if (!thesis) {
    return (
      <EmptyState
        icon={FileSearch}
        title="Verifikasi Plagiasi Belum Tersedia"
        description="Tahap verifikasi plagiasi berbasis URL akan dibuka setelah sidang tugas akhir selesai dilaksanakan."
      />
    );
  }

  const stepperPlagiarism: PlagiarismCheck | null = record
    ? {
        id: record.id,
        thesis_id: record.thesis_id,
        student_id: record.student_id,
        similarity_percent: record.is_result_published ? record.similarity_percent : null,
        max_allowed_percent: record.max_allowed_percent,
        tool_used: 'URL Verification',
        status: record.status,
        reviewer_notes: record.is_result_published ? record.reviewer_notes : null,
        is_result_published: record.is_result_published,
        verified_by: null,
        verified_at: record.is_result_published ? record.verified_at : null,
        submitted_at: record.submitted_at,
        created_at: record.created_at,
      }
    : null;

  const statusBannerLabel = PLAGIARISM_STATUS_LABELS[currentStatus] || 'Belum Mengirim URL';

  return (
    <div className={cn('space-y-6', !embedded && 'max-w-6xl')}>
      {!embedded && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight">Verifikasi Plagiasi (Berbasis URL)</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Kirimkan tautan dokumen tugas akhir Anda untuk diperiksa oleh Administrator. Tidak perlu mengunggah file PDF.
            </p>
          </div>
          <StatusBadge status={currentStatus} customLabel={statusBannerLabel} />
        </div>
      )}

      {!embedded && (
        <PostDefenseStepper
          currentPage="plagiarism"
          defenseSchedule={defenseSchedule}
          defenseRegistration={defenseRegistration}
          scores={scores}
          fullThesisDoc={fullThesisDoc}
          thesisRevision={thesisRevision}
          plagiarism={stepperPlagiarism}
          graduation={graduation}
          onNavigate={onNavigate}
        />
      )}

      {/* Defense gate notice */}
      {!defenseDone && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-5 flex items-start gap-3 text-xs text-slate-600 dark:text-slate-300">
          <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Menunggu Pelaksanaan Ujian Tugas Akhir
            </p>
            <p>
              Formulir pengiriman URL verifikasi plagiasi akan aktif secara otomatis setelah ujian tugas akhir Anda selesai dilaksanakan.
            </p>
          </div>
        </div>
      )}

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: URL Submission & Security Notice */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pengiriman URL Dokumen Tugas Akhir
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Batas maksimal kemiripan program studi:{' '}
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                  {maxAllowed}%
                </span>
              </p>
            </div>
            <StatusBadge status={currentStatus} customLabel={statusBannerLabel} />
          </div>

          {/* Security assurance strip */}
          <div className="rounded-lg border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3.5 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200">
            <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-cyan-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5 leading-relaxed">
              <p className="font-semibold">Privasi URL Dilindungi</p>
              <p className="text-[11px] text-blue-800/90 dark:text-blue-200/80">
                Setelah dikirim, URL asli Anda hanya dapat dilihat dan diperiksa oleh Administrator. Sistem menyembunyikan tautan, pratinjau, dan detail internal dari tampilan mahasiswa.
              </p>
            </div>
          </div>

          {/* Confirmation card when URL already received */}
          {record?.has_submitted_url && currentStatus !== 'not_submitted' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-2.5 text-xs">
              <div className="flex items-center gap-2">
                {currentStatus === 'approved' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : currentStatus === 'rejected' ? (
                  <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                ) : currentStatus === 'revision_required' ? (
                  <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                ) : (
                  <Clock className="w-4 h-4 text-blue-700 dark:text-cyan-400 shrink-0" />
                )}
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {currentStatus === 'pending_verification'
                    ? 'URL telah diterima oleh Admin — menunggu pemeriksaan'
                    : currentStatus === 'under_verification'
                      ? 'URL sedang dalam proses verifikasi oleh Admin'
                      : currentStatus === 'revision_required'
                        ? 'Admin meminta perbaikan / pengiriman ulang URL dokumen'
                        : currentStatus === 'rejected'
                          ? 'Pengajuan verifikasi ditolak oleh Admin'
                          : 'Verifikasi plagiasi telah selesai'}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-200/70 dark:border-slate-800 text-[11px]">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Waktu Diterima</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {formatDateTime(record.url_received_at || record.submitted_at)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Tautan Dokumen</span>
                  <span className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-400">
                    <Lock className="w-3 h-3" />
                    Disembunyikan (Khusus Admin)
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* URL Form — only shown when submission or resubmission is allowed */}
          {canSubmitUrl && (
            <form onSubmit={handleSubmitUrl} className="space-y-4">
              <div>
                <label
                  htmlFor="plagiarism-document-url"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5"
                >
                  URL Dokumen Tugas Akhir
                </label>
                <div className="relative">
                  <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="plagiarism-document-url"
                    type="url"
                    required
                    autoComplete="off"
                    value={documentUrlInput}
                    onChange={(e) => {
                      setDocumentUrlInput(e.target.value);
                      if (validationError) setValidationError(null);
                    }}
                    placeholder="https://drive.google.com/..."
                    className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                  />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                  Pastikan tautan aktif dan dapat diakses oleh Administrator (contoh: Google Drive dengan izin lihat/baca). Jangan mengunggah file PDF pada halaman ini.
                </p>
                {validationError && (
                  <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400 mt-1.5 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{validationError}</span>
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting || !documentUrlInput.trim()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>
                  {currentStatus === 'revision_required' || currentStatus === 'rejected'
                    ? 'Kirim Ulang URL untuk Verifikasi'
                    : 'Kirim URL untuk Verifikasi'}
                </span>
              </button>
            </form>
          )}

          {currentStatus === 'approved' && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                Syarat verifikasi plagiasi telah terpenuhi.
              </p>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('yudisium')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-cyan-400 hover:underline shrink-0"
                >
                  <span>Lanjut Yudisium</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right: Published Verification Result & Status History */}
        <div className="lg:col-span-6 space-y-6">
          {/* Verification Result Card (ONLY shows details when Admin has published) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Hasil Verifikasi Plagiasi
            </h2>

            {!record || !record.is_result_published ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-4 py-8 text-center space-y-1.5">
                <Clock className="w-5 h-5 text-slate-400 mx-auto" />
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Hasil pemeriksaan belum dipublikasikan
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  Rincian persentase kemiripan, catatan pemeriksa, dan rekomendasi tindak lanjut akan ditampilkan di sini setelah Admin mempublikasikan hasil verifikasi.
                </p>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3.5">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Status Hasil</p>
                    <div className="mt-1">
                      <StatusBadge status={record.status} customLabel={statusBannerLabel} />
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3.5">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Persentase Kemiripan
                    </p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                      {record.similarity_percent !== null ? `${record.similarity_percent}%` : '—'}
                      <span className="text-[11px] font-normal text-slate-500 ml-1.5">
                        (Maks {record.max_allowed_percent}%)
                      </span>
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Tanggal Pemeriksaan</p>
                    <p className="font-mono text-slate-800 dark:text-slate-200 mt-0.5">
                      {formatDateTime(record.verified_at || record.published_at)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Pemeriksa</p>
                    <p className="font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                      {record.checked_by_name || 'Administrator Program Studi'}
                    </p>
                  </div>
                </div>

                {record.reviewer_notes && (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-1">
                    <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Catatan Verifikasi Admin
                    </p>
                    <p className="text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                      {record.reviewer_notes}
                    </p>
                  </div>
                )}

                {record.recommendation && (
                  <div className="rounded-lg border border-blue-100 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 p-3.5 space-y-1">
                    <p className="text-[11px] font-semibold text-blue-800 dark:text-cyan-300">
                      Rekomendasi Tindak Lanjut
                    </p>
                    <p className="text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
                      {record.recommendation}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Public Status History (NO raw URLs) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
            <div className="flex items-center gap-1.5">
              <History className="w-4 h-4 text-slate-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Riwayat Status Verifikasi
              </h2>
            </div>

            {!record?.history || record.history.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                Belum ada riwayat perubahan status verifikasi.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {record.history.map((log) => (
                  <div key={log.id} className="py-3 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge
                        status={log.new_status}
                        customLabel={PLAGIARISM_STATUS_LABELS[log.new_status] || log.new_status}
                      />
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {formatDateTime(log.created_at)}
                      </span>
                    </div>
                    {log.notes && (
                      <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                        {log.notes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
