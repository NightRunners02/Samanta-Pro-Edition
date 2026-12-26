import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  GraduationCap,
  History,
  Link2,
  Loader2,
  PlayCircle,
  Save,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { GraduationCertificatesPanel } from '../../components/admin/GraduationCertificatesPanel';
import { ThesisRevisionStatusPanel } from '../../components/shared/ThesisRevisionStatusPanel';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { DocumentViewerModal } from '../../components/ui/DocumentViewerModal';
import { Modal } from '../../components/ui/Modal';
import { PLAGIARISM_STATUS_LABELS, StatusBadge } from '../../components/ui/StatusBadge';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  ensureInitialCertificateIfEligible,
  issueGraduationCertificate,
} from '../../lib/certificateService';
import { formatLecturerAcademicName } from '../../lib/decreeService';
import { resolveSafeEmbedPreview } from '../../lib/plagiarismUrl';
import { formatSupabaseError, logActivity, sendNotification, supabase } from '../../lib/supabase';
import {
  REVISION_STATUS_LABELS,
  cn,
  formatDate,
  formatDateTime,
  getLetterGrade,
  isRevisionConfirmedOrCompleted,
} from '../../lib/utils';
import type {
  ExamScore,
  GraduationCertificate,
  GraduationRecord,
  GraduationStatus,
  PlagiarismAdminRow,
  PlagiarismStatus,
  PlagiarismStatusLogItem,
  PlagiarismUrlHistoryItem,
  Profile,
  ScoringWeights,
  ThesisDocument,
  ThesisRevision,
  ThesisSubmission,
} from '../../types/database';

// ==========================================
// 1. Score Management & Rubric Weights
// ==========================================
export function ScoreManagementPage() {
  const { systemSettings, refreshSettings } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [scores, setScores] = useState<Array<ExamScore & { thesis?: ThesisSubmission & { student?: Profile } }>>([]);
  const [revisions, setRevisions] = useState<
    Array<ThesisRevision & { thesis?: ThesisSubmission; student?: Profile }>
  >([]);
  const [selectedRevision, setSelectedRevision] = useState<
    (ThesisRevision & { thesis?: ThesisSubmission; student?: Profile }) | null
  >(null);
  const [weights, setWeights] = useState<ScoringWeights>({
    presentation: 15,
    substance: 25,
    methodology: 20,
    results: 20,
    mastery: 15,
    revision: 5,
  });
  const [savingWeights, setSavingWeights] = useState(false);

  useEffect(() => {
    if (systemSettings?.scoring_weights) {
      setWeights(systemSettings.scoring_weights);
    }
  }, [systemSettings]);

  const loadData = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    const [{ data: scoreData }, { data: revData }] = await Promise.all([
      supabase
        .from('exam_scores')
        .select('*, examiner:profiles!exam_scores_examiner_id_fkey(*), thesis:thesis_submissions(*, student:profiles!thesis_submissions_student_id_fkey(*))')
        .order('created_at', { ascending: false }),
      supabase
        .from('thesis_revisions')
        .select(
          '*, student:profiles!thesis_revisions_student_id_fkey(*), thesis:thesis_submissions(*), document:thesis_documents(*), reviewer:profiles!thesis_revisions_reviewed_by_fkey(*), confirmer:profiles!thesis_revisions_confirmed_by_fkey(*)'
        )
        .order('updated_at', { ascending: false }),
    ]);
    setScores((scoreData || []) as typeof scores);
    setRevisions((revData || []) as typeof revisions);
    if (!opts?.silent) setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
    const channel = supabase
      .channel('admin_scores_revisions_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_scores' }, () => loadData({ silent: true }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thesis_revisions' }, () => loadData({ silent: true }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thesis_revision_logs' }, () => loadData({ silent: true }))
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  const totalWeight =
    weights.presentation +
    weights.substance +
    weights.methodology +
    weights.results +
    weights.mastery +
    weights.revision;

  const handleSaveWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!systemSettings?.id) return;
    if (totalWeight !== 100) {
      showToast('Total bobot harus 100%', 'warning', `Saat ini total bobot adalah ${totalWeight}%.`);
      return;
    }
    setSavingWeights(true);
    const { error } = await supabase
      .from('system_settings')
      .update({ scoring_weights: weights })
      .eq('id', systemSettings.id);
    setSavingWeights(false);
    if (error) {
      showToast('Gagal menyimpan bobot nilai', 'error', error.message);
      return;
    }
    await refreshSettings();
    await logActivity('update_scoring_weights', 'system_settings', systemSettings.id, weights as unknown as Record<string, unknown>);
    showToast('Rubrik & bobot penilaian disimpan', 'success');
  };

  const columns: ColumnDef<(typeof scores)[number]>[] = [
    {
      key: 'student',
      header: 'Mahasiswa',
      render: (r) => (
        <div>
          <p className="font-medium">{r.thesis?.student?.full_name || '—'}</p>
          <p className="text-[11px] font-mono text-slate-500">{r.thesis?.student?.nim_nip}</p>
        </div>
      ),
    },
    {
      key: 'examiner',
      header: 'Dosen Penilai',
      render: (r) => <span>{r.examiner?.full_name || '—'}</span>,
    },
    {
      key: 'total',
      header: 'Nilai Akhir',
      align: 'right',
      render: (r) => (
        <span className="font-mono font-semibold tabular-nums">
          {r.weighted_total} ({getLetterGrade(Number(r.weighted_total))})
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Kelulusan',
      render: (r) => (
        <span className={Number(r.weighted_total) >= 60 ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-rose-700 font-medium'}>
          {Number(r.weighted_total) >= 60 ? 'Lulus' : 'Tidak Lulus'}
        </span>
      ),
    },
  ];

  const revisionColumns: ColumnDef<(typeof revisions)[number]>[] = [
    {
      key: 'student',
      header: 'Mahasiswa',
      sortValue: (r) => r.student?.full_name || '',
      render: (r) => (
        <div>
          <p className="font-medium">{r.student?.full_name || '—'}</p>
          <p className="text-[11px] font-mono text-slate-500">{r.student?.nim_nip || '—'}</p>
        </div>
      ),
    },
    {
      key: 'thesis',
      header: 'Judul Tugas Akhir',
      render: (r) => <p className="max-w-xs line-clamp-2 text-xs">{r.thesis?.title || '—'}</p>,
    },
    {
      key: 'status',
      header: 'Status Revisi',
      render: (r) => (
        <StatusBadge
          status={r.status}
          customLabel={REVISION_STATUS_LABELS[r.status] || r.status}
        />
      ),
    },
    {
      key: 'submitted_at',
      header: 'Pengiriman Terakhir',
      render: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {r.submitted_at ? formatDateTime(r.submitted_at) : 'Belum dikirim'}
        </span>
      ),
    },
    {
      key: 'reviewer',
      header: 'Dosen Pemeriksa',
      render: (r) => {
        const person = r.confirmer || r.reviewer;
        return (
          <span className="text-xs">
            {person ? formatLecturerAcademicName(person) : 'Belum diperiksa'}
          </span>
        );
      },
    },
    {
      key: 'confirmed_at',
      header: 'Tgl Konfirmasi',
      render: (r) => {
        const confAt = r.confirmed_at || (isRevisionConfirmedOrCompleted(r.status) ? r.reviewed_at : null);
        return (
          <span className="font-mono text-xs tabular-nums">
            {confAt ? formatDateTime(confAt) : '—'}
          </span>
        );
      },
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={() => setSelectedRevision(r)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <Eye className="w-3.5 h-3.5" />
          Detail
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Score Management & Rubrik Penilaian</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Konfigurasi bobot rubrik penilaian sidang, rekap nilai dari dosen penguji, serta pemantauan status revisi tugas akhir mahasiswa.
        </p>
      </div>

      <form
        onSubmit={handleSaveWeights}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Konfigurasi Bobot Rubrik Penilaian</h2>
          <span className={`font-mono font-semibold ${totalWeight === 100 ? 'text-emerald-600' : 'text-rose-600'}`}>
            Total: {totalWeight}%
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { key: 'presentation', label: 'Presentasi (%)' },
            { key: 'substance', label: 'Substansi (%)' },
            { key: 'methodology', label: 'Metodologi (%)' },
            { key: 'results', label: 'Hasil (%)' },
            { key: 'mastery', label: 'Penguasaan (%)' },
            { key: 'revision', label: 'Revisi (%)' },
          ].map((item) => (
            <div key={item.key}>
              <label className="block font-medium mb-1">{item.label}</label>
              <input
                type="number"
                min={0}
                max={100}
                value={weights[item.key as keyof ScoringWeights]}
                onChange={(e) =>
                  setWeights({ ...weights, [item.key]: Number(e.target.value) })
                }
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          ))}
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingWeights}
            className="inline-flex items-center gap-1.5 px-4 py-2 font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
          >
            <Save className="w-3.5 h-3.5" />
            Simpan Bobot Rubrik
          </button>
        </div>
      </form>

      <DataTable
        data={scores}
        columns={columns}
        keyField={(r) => r.id}
        loading={loading}
        emptyTitle="Belum ada nilai sidang masuk"
        emptyDescription="Nilai dari dosen penguji akan terakumulasi di sini."
      />

      <div className="space-y-3 pt-2">
        <div>
          <h2 className="text-sm font-semibold">Monitoring Status Revisi Tugas Akhir (Seluruh Mahasiswa)</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Pantau pengiriman revisi, catatan dosen pembimbing/penguji, dan konfirmasi penyelesaian revisi mahasiswa.
          </p>
        </div>
        <DataTable
          data={revisions}
          columns={revisionColumns}
          keyField={(r) => r.id}
          loading={loading}
          searchPlaceholder="Cari nama atau NIM mahasiswa..."
          searchFilter={(r, q) =>
            (r.student?.full_name || '').toLowerCase().includes(q) ||
            (r.student?.nim_nip || '').toLowerCase().includes(q) ||
            (r.thesis?.title || '').toLowerCase().includes(q)
          }
          emptyTitle="Belum ada data revisi tugas akhir"
          emptyDescription="Data revisi pasca-ujian mahasiswa akan tampil otomatis di sini."
        />
      </div>

      <Modal
        open={Boolean(selectedRevision)}
        onClose={() => setSelectedRevision(null)}
        title="Detail Status Revisi Tugas Akhir"
        subtitle={
          selectedRevision
            ? `${selectedRevision.student?.full_name || ''} — ${selectedRevision.thesis?.title || ''}`
            : ''
        }
        maxWidth="xl"
      >
        {selectedRevision && (
          <ThesisRevisionStatusPanel
            thesisId={selectedRevision.thesis_id}
            studentId={selectedRevision.student_id}
            studentName={selectedRevision.student?.full_name}
            scheduleId={selectedRevision.schedule_id}
            mode="admin"
            revision={selectedRevision}
            onUpdated={() => loadData({ silent: true })}
          />
        )}
      </Modal>
    </div>
  );
}

// ==========================================
// 2. Plagiarism Verification (Admin — URL Only)
// ==========================================
export function AdminPlagiarismPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rows, setRows] = useState<PlagiarismAdminRow[]>([]);
  const [active, setActive] = useState<PlagiarismAdminRow | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PlagiarismAdminRow | null>(null);
  const [showRawUrlInModal, setShowRawUrlInModal] = useState(false);
  const [similarityInput, setSimilarityInput] = useState<string>('');
  const [notes, setNotes] = useState('');
  const [recommendation, setRecommendation] = useState('');
  const [publishResult, setPublishResult] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [urlHistory, setUrlHistory] = useState<PlagiarismUrlHistoryItem[]>([]);
  const [statusLogs, setStatusLogs] = useState<PlagiarismStatusLogItem[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase.rpc('admin_list_plagiarism_submissions');
    if (error) {
      showToast('Gagal memuat daftar verifikasi plagiasi', 'error', formatSupabaseError(error));
      setRows([]);
    } else {
      setRows((Array.isArray(data) ? data : []) as PlagiarismAdminRow[]);
    }
    setLoading(false);
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openHistoryAndReview = async (row: PlagiarismAdminRow) => {
    setActive(row);
    setShowRawUrlInModal(false);
    setSimilarityInput(
      row.similarity_percent !== null && row.similarity_percent !== undefined
        ? String(row.similarity_percent)
        : ''
    );
    setNotes(row.reviewer_notes || '');
    setRecommendation(row.recommendation || '');
    setPublishResult(Boolean(row.is_result_published));
    setHistoryLoading(true);

    const { data } = await supabase.rpc('admin_get_plagiarism_url_history', {
      p_plagiarism_check_id: row.id,
    });
    const parsed = (data || {}) as {
      urls?: PlagiarismUrlHistoryItem[];
      logs?: PlagiarismStatusLogItem[];
    };
    setUrlHistory(parsed.urls || []);
    setStatusLogs(parsed.logs || []);
    setHistoryLoading(false);
  };

  const handleCopyUrl = async (url?: string | null) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      showToast('URL disalin ke clipboard', 'success');
    } catch {
      showToast('Gagal menyalin URL', 'warning');
    }
  };

  const handleDecision = async (nextStatus: PlagiarismStatus, forcePublish?: boolean) => {
    if (!profile || !active) return;

    const trimmedSim = similarityInput.trim();
    let parsedSim: number | null = null;
    if (trimmedSim !== '') {
      const n = Number(trimmedSim);
      if (Number.isNaN(n) || n < 0 || n > 100) {
        showToast('Persentase kemiripan tidak valid', 'warning', 'Masukkan angka antara 0 dan 100.');
        return;
      }
      parsedSim = n;
    }

    if (nextStatus === 'approved' && parsedSim !== null && parsedSim > active.max_allowed_percent) {
      showToast(
        'Melebihi batas plagiasi prodi',
        'warning',
        `Persentase ${parsedSim}% melebihi batas maksimal ${active.max_allowed_percent}%.`
      );
      return;
    }

    const shouldPublish = forcePublish !== undefined ? forcePublish : publishResult;
    setSaving(true);
    const { error } = await supabase.rpc('admin_update_plagiarism_verification', {
      p_plagiarism_check_id: active.id,
      p_status: nextStatus,
      p_similarity_percent: parsedSim,
      p_reviewer_notes: notes.trim() || null,
      p_recommendation: recommendation.trim() || null,
      p_publish: shouldPublish,
    });
    setSaving(false);

    if (error) {
      showToast('Gagal menyimpan verifikasi plagiasi', 'error', formatSupabaseError(error));
      return;
    }

    await logActivity(`plagiarism_${nextStatus}`, 'plagiarism_checks', active.id, {
      published: shouldPublish,
      similarityPct: parsedSim,
    });

    setActive(null);
    showToast('Status verifikasi plagiasi tersimpan', 'success');
    loadData();
  };

  const handleQuickStartVerification = async (row: PlagiarismAdminRow) => {
    setSaving(true);
    const { error } = await supabase.rpc('admin_update_plagiarism_verification', {
      p_plagiarism_check_id: row.id,
      p_status: 'under_verification',
      p_similarity_percent: row.similarity_percent,
      p_reviewer_notes: row.reviewer_notes || null,
      p_recommendation: row.recommendation || null,
      p_publish: false,
    });
    setSaving(false);
    if (error) {
      showToast('Gagal memulai verifikasi', 'error', formatSupabaseError(error));
      return;
    }
    showToast('Status diubah ke Sedang Diverifikasi', 'success');
    loadData();
  };

  const embedPreview = resolveSafeEmbedPreview(previewTarget?.document_url);

  const columns: ColumnDef<PlagiarismAdminRow>[] = [
    {
      key: 'student_name',
      header: 'Nama Mahasiswa',
      render: (r) => <p className="font-medium text-slate-900 dark:text-slate-100">{r.student_name || '—'}</p>,
    },
    {
      key: 'student_nim',
      header: 'NIM',
      render: (r) => <span className="font-mono text-xs text-slate-600 dark:text-slate-300">{r.student_nim || '—'}</span>,
    },
    {
      key: 'program_name',
      header: 'Program Studi',
      render: (r) => <span className="text-xs text-slate-600 dark:text-slate-300">{r.program_name || '—'}</span>,
    },
    {
      key: 'thesis_title',
      header: 'Judul TA',
      render: (r) => (
        <p className="text-xs text-slate-700 dark:text-slate-200 max-w-[230px] line-clamp-2" title={r.thesis_title || ''}>
          {r.thesis_title || '—'}
        </p>
      ),
    },
    {
      key: 'document_url',
      header: 'URL Dokumen',
      render: (r) =>
        r.document_url ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPreviewTarget(r)}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Eye className="w-3 h-3" />
              Preview URL
            </button>
            <a
              href={r.document_url}
              target="_blank"
              rel="noopener noreferrer"
              title="Buka URL asli di tab baru"
              className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-blue-700 dark:text-cyan-400 hover:bg-blue-50 dark:hover:bg-slate-800"
            >
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        ) : (
          <span className="text-[11px] text-slate-400">Belum ada URL</span>
        ),
    },
    {
      key: 'submitted_at',
      header: 'Tanggal Pengiriman',
      render: (r) => (
        <span className="font-mono text-[11px] tabular-nums text-slate-500">
          {formatDateTime(r.url_received_at || r.submitted_at)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status Verifikasi',
      render: (r) => (
        <div className="space-y-0.5">
          <StatusBadge status={r.status} customLabel={PLAGIARISM_STATUS_LABELS[r.status] || r.status} />
          {r.similarity_percent !== null && (
            <p className="text-[10px] font-mono text-slate-500">
              {r.similarity_percent}% {r.is_result_published ? '· Terbit' : '· Draf'}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          {r.status === 'pending_verification' && (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleQuickStartVerification(r)}
              title="Ubah status menjadi Sedang Diverifikasi"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-cyan-400 hover:bg-blue-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <PlayCircle className="w-3.5 h-3.5" />
              Proses
            </button>
          )}
          <button
            type="button"
            onClick={() => openHistoryAndReview(r)}
            className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 hover:bg-blue-800 text-white whitespace-nowrap"
          >
            Verifikasi
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Verifikasi Plagiasi (URL Dokumen)</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Tautan dokumen tugas akhir bersifat rahasia dan hanya dapat diakses oleh Administrator. Nilai kemiripan diisi manual setelah pemeriksaan eksternal.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-800 dark:text-cyan-300">
          <ShieldCheck className="w-4 h-4" />
          Akses URL Terisolasi Admin
        </span>
      </div>

      <DataTable data={rows} columns={columns} keyField={(r) => r.id} loading={loading} />

      {/* Admin Verification & URL Inspection Modal */}
      <Modal
        open={Boolean(active)}
        onClose={() => setActive(null)}
        title="Pemeriksaan & Verifikasi Plagiasi"
        subtitle={
          active ? `${active.student_name || 'Mahasiswa'} (${active.student_nim || '—'})` : undefined
        }
        maxWidth="lg"
      >
        {active && (
          <div className="space-y-5 text-xs">
            {/* Student & Thesis Context */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {active.thesis_title || 'Judul TA'}
                </p>
                <StatusBadge
                  status={active.status}
                  customLabel={PLAGIARISM_STATUS_LABELS[active.status] || active.status}
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {active.program_name || 'Program Studi'} · Batas maksimal kemiripan:{' '}
                <span className="font-mono font-semibold">{active.max_allowed_percent}%</span> ·
                Versi URL #{active.url_version || 1}
              </p>
            </div>

            {/* Admin-Only Raw URL Control */}
            <div className="rounded-lg border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-blue-900 dark:text-cyan-300">
                  <Link2 className="w-3.5 h-3.5" />
                  URL Dokumen (Khusus Administrator)
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowRawUrlInModal((v) => !v)}
                    className="px-2.5 py-1 rounded border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900 font-medium text-blue-800 dark:text-cyan-300"
                  >
                    {showRawUrlInModal ? 'Sembunyikan URL' : 'Lihat URL'}
                  </button>
                  {active.document_url && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleCopyUrl(active.document_url)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        <Copy className="w-3 h-3" />
                        Salin
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewTarget(active)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        <Eye className="w-3 h-3" />
                        Preview
                      </button>
                      <a
                        href={active.document_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-700 text-white hover:bg-blue-800"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Buka Dokumen
                      </a>
                    </>
                  )}
                </div>
              </div>
              {showRawUrlInModal && (
                <p className="font-mono text-[11px] break-all rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-2.5 py-2 text-slate-700 dark:text-slate-200">
                  {active.document_url || 'Belum ada URL yang dikirimkan.'}
                </p>
              )}
            </div>

            {/* Result Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium mb-1">
                  Persentase Kemiripan Manual (%) <span className="text-slate-400 font-normal">(opsional)</span>
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.1}
                  placeholder="Contoh: 18.5"
                  value={similarityInput}
                  onChange={(e) => setSimilarityInput(e.target.value)}
                  className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="flex flex-col justify-end">
                <label className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={publishResult}
                    onChange={(e) => setPublishResult(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                  />
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    Publikasikan hasil ke mahasiswa
                  </span>
                </label>
              </div>
            </div>

            <div>
              <label className="block font-medium mb-1">Catatan Verifikasi</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Tuliskan hasil pemeriksaan atau alasan permintaan perbaikan URL..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block font-medium mb-1">Rekomendasi Tindak Lanjut</label>
              <textarea
                rows={2}
                value={recommendation}
                onChange={(e) => setRecommendation(e.target.value)}
                placeholder="Contoh: Lanjutkan ke tahap pengajuan yudisium, atau parafrase bagian Bab II..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleDecision('under_verification', false)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-200 text-blue-700 dark:text-cyan-400 hover:bg-blue-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <PlayCircle className="w-3.5 h-3.5" />
                Sedang Diverifikasi
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleDecision('revision_required', true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <AlertCircle className="w-3.5 h-3.5" />
                Minta Revisi URL
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleDecision('rejected', true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <XCircle className="w-3.5 h-3.5" />
                Tolak Pengajuan
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleDecision('approved', publishResult)}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                Simpan Hasil Verifikasi
              </button>
            </div>

            {/* Admin URL History & Status Audit */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                <History className="w-3.5 h-3.5" />
                <span>Riwayat URL &amp; Log Status</span>
              </div>
              {historyLoading ? (
                <div className="flex items-center gap-2 text-slate-500 py-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Memuat riwayat...
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold text-slate-500">Riwayat Versi URL</p>
                    {urlHistory.length === 0 ? (
                      <p className="text-[11px] text-slate-400">Belum ada riwayat URL.</p>
                    ) : (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {urlHistory.map((item) => (
                          <div key={item.id} className="p-2 rounded border border-slate-200 dark:border-slate-800 space-y-0.5">
                            <div className="flex items-center justify-between text-[10px] text-slate-500">
                              <span className="font-mono font-semibold">
                                Versi #{item.version_number} {item.is_latest ? '(Terbaru)' : ''}
                              </span>
                              <span className="font-mono">{formatDateTime(item.submitted_at)}</span>
                            </div>
                            <a
                              href={item.document_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] font-mono text-blue-700 dark:text-cyan-400 break-all hover:underline"
                            >
                              {item.document_url}
                            </a>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold text-slate-500">Log Perubahan Status</p>
                    {statusLogs.length === 0 ? (
                      <p className="text-[11px] text-slate-400">Belum ada log perubahan.</p>
                    ) : (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto">
                        {statusLogs.map((log) => (
                          <div key={log.id} className="p-2 rounded border border-slate-200 dark:border-slate-800 space-y-0.5">
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="font-semibold text-slate-700 dark:text-slate-200">
                                {PLAGIARISM_STATUS_LABELS[log.new_status] || log.new_status}
                              </span>
                              <span className="font-mono text-slate-400">{formatDateTime(log.created_at)}</span>
                            </div>
                            {log.notes && (
                              <p className="text-[11px] text-slate-600 dark:text-slate-300">{log.notes}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Safe Sandboxed URL Preview Modal (Admin Only) */}
      <Modal
        open={Boolean(previewTarget)}
        onClose={() => setPreviewTarget(null)}
        title={`Pratinjau Dokumen URL — ${previewTarget?.student_name || ''}`}
        subtitle={`Sumber: ${embedPreview.providerLabel}`}
        maxWidth="xl"
        footer={
          previewTarget?.document_url ? (
            <div className="w-full flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => handleCopyUrl(previewTarget.document_url)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                <Copy className="w-3.5 h-3.5" />
                Salin URL
              </button>
              <a
                href={previewTarget.document_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Buka Dokumen di Tab Baru
              </a>
            </div>
          ) : undefined
        }
      >
        {previewTarget && (
          <div className="space-y-3">
            {embedPreview.supported && embedPreview.embedUrl ? (
              <iframe
                src={embedPreview.embedUrl}
                title={`Preview ${previewTarget.student_name || 'Dokumen'}`}
                referrerPolicy="no-referrer"
                sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
                className="w-full h-[68vh] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950"
              />
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/40 px-6 py-14 text-center space-y-3">
                <Link2 className="w-8 h-8 text-slate-400 mx-auto" />
                <div className="space-y-1 max-w-md mx-auto">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Pratinjau Sematan Tidak Didukung
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {embedPreview.reason ||
                      'Penyedia tautan ini tidak mengizinkan pratinjau langsung di dalam iframe. Gunakan tombol Buka Dokumen di Tab Baru untuk memeriksa dokumen secara langsung.'}
                  </p>
                </div>
                {previewTarget.document_url && (
                  <a
                    href={previewTarget.document_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Buka Dokumen Asli
                  </a>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

// ==========================================
// 3. Graduation / Yudisium Management (Admin)
// ==========================================
export function GraduationManagementPage() {
  const { profile, activePeriod } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<'yudisium' | 'certificates'>('yudisium');
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<GraduationRecord[]>([]);
  const [certificates, setCertificates] = useState<GraduationCertificate[]>([]);
  const [active, setActive] = useState<GraduationRecord | null>(null);
  const [yudisiumPeriod, setYudisiumPeriod] = useState('');
  const [gradDate, setGradDate] = useState('');
  const [certNo, setCertNo] = useState('');
  const [notes, setNotes] = useState('');
  const [savingDecision, setSavingDecision] = useState(false);
  const autoEnsuredRef = useRef<Record<string, boolean>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    const [{ data: gradData }, { data: certData }] = await Promise.all([
      supabase
        .from('graduation_records')
        .select(
          '*, student:profiles!graduation_records_student_id_fkey(*, program:programs(*, department:departments(*)), department:departments(*)), thesis:thesis_submissions(*)'
        )
        .order('created_at', { ascending: false }),
      supabase
        .from('graduation_certificates')
        .select('*, issuer:profiles!graduation_certificates_issued_by_fkey(*)')
        .order('version', { ascending: false }),
    ]);
    setRows((gradData || []) as GraduationRecord[]);
    setCertificates((certData || []) as GraduationCertificate[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();

    const channel = supabase
      .channel('admin_graduation_certificates_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'graduation_records' }, loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'graduation_certificates' }, loadData)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  // Idempotently ensure any previously graduated record has an issued v1 PDF certificate
  const graduatedRows = useMemo(
    () => rows.filter((r) => r.status === 'graduated'),
    [rows]
  );

  useEffect(() => {
    if (loading || !profile?.id || graduatedRows.length === 0) return;

    const missing = graduatedRows.filter(
      (r) =>
        !certificates.some((c) => c.graduation_record_id === r.id) &&
        !autoEnsuredRef.current[r.id]
    );
    if (missing.length === 0) return;

    const syncMissing = async () => {
      let issuedAny = false;
      for (const rec of missing) {
        autoEnsuredRef.current[rec.id] = true;
        const created = await ensureInitialCertificateIfEligible({
          graduationRecordId: rec.id,
          actorProfileId: profile.id,
        });
        if (created) issuedAny = true;
      }
      if (issuedAny) {
        loadData();
      }
    };

    syncMissing();
  }, [loading, graduatedRows, certificates, profile?.id, loadData]);

  const handleDecision = async (status: GraduationStatus) => {
    if (!profile || !active || savingDecision) return;
    setSavingDecision(true);

    const effectiveGradDate =
      status === 'graduated'
        ? gradDate || active.graduation_date || new Date().toISOString().slice(0, 10)
        : gradDate || null;

    const { error } = await supabase
      .from('graduation_records')
      .update({
        status,
        yudisium_period: yudisiumPeriod.trim() || active.yudisium_period,
        graduation_date: effectiveGradDate,
        certificate_number: certNo.trim() || null,
        admin_notes: notes.trim() || null,
        validated_by: profile.id,
        validated_at: new Date().toISOString(),
      })
      .eq('id', active.id);

    if (error) {
      setSavingDecision(false);
      showToast('Gagal memperbarui yudisium', 'error', error.message);
      return;
    }

    if (status === 'graduated') {
      await supabase
        .from('thesis_submissions')
        .update({ current_stage: 'completed' })
        .eq('id', active.thesis_id);
      await supabase
        .from('profiles')
        .update({ academic_status: 'graduated' })
        .eq('id', active.student_id);
    }

    await sendNotification({
      userId: active.student_id,
      title: status === 'graduated' ? 'Kelulusan Yudisium Divalidasi' : `Status Yudisium: ${status.toUpperCase()}`,
      message: notes.trim() || `Status pengajuan yudisium Anda diperbarui menjadi ${status}.`,
      category: 'graduation',
    });
    await logActivity(`yudisium_${status}`, 'graduation_records', active.id, { certNo });

    if (status === 'graduated') {
      const hasExistingCert = certificates.some((c) => c.graduation_record_id === active.id);
      if (!hasExistingCert) {
        const certRes = await issueGraduationCertificate({
          graduationRecordId: active.id,
          actorProfileId: profile.id,
          isReissue: false,
          customCertificateNumber: certNo.trim() || undefined,
          customIssueDate: effectiveGradDate || undefined,
          notifyStudent: true,
        });
        if (certRes.error) {
          showToast(
            'Yudisium divalidasi, namun pembuatan sertifikat otomatis terkendala',
            'warning',
            certRes.error
          );
        } else if (certRes.data) {
          showToast(
            'Mahasiswa dinyatakan lulus & Sertifikat PDF diterbitkan otomatis',
            'success',
            `Nomor Sertifikat: ${certRes.data.certificate_number}`
          );
        }
      } else {
        showToast('Status yudisium diperbarui menjadi Graduated', 'success');
      }
    } else {
      showToast('Status yudisium diperbarui', 'success');
    }

    setSavingDecision(false);
    setActive(null);
    loadData();
  };

  const columns: ColumnDef<GraduationRecord>[] = [
    {
      key: 'student',
      header: 'Mahasiswa',
      render: (r) => (
        <div>
          <p className="font-medium">{r.student?.full_name}</p>
          <p className="text-[11px] font-mono text-slate-500">{r.student?.nim_nip}</p>
        </div>
      ),
    },
    {
      key: 'score',
      header: 'Nilai Akhir',
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums">
          {r.final_score ?? '—'} ({r.final_grade || '—'})
        </span>
      ),
    },
    {
      key: 'period',
      header: 'Periode & Tgl Lulus',
      render: (r) => (
        <div>
          <p>{r.yudisium_period || '—'}</p>
          <p className="text-[11px] font-mono text-slate-500">{formatDate(r.graduation_date)}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => {
        const hasCert = certificates.some((c) => c.graduation_record_id === r.id);
        return (
          <div className="inline-flex items-center gap-1.5">
            {r.status === 'graduated' && hasCert && (
              <button
                type="button"
                onClick={() => setActiveTab('certificates')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
              >
                <Award className="w-3.5 h-3.5" />
                <span>Sertifikat</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setActive(r);
                setYudisiumPeriod(r.yudisium_period || activePeriod?.name || 'Yudisium Periode Berjalan');
                setGradDate(r.graduation_date || new Date().toISOString().slice(0, 10));
                setCertNo(r.certificate_number || '');
                setNotes(r.admin_notes || '');
              }}
              className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 hover:bg-blue-800 text-white"
            >
              Validasi
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Graduation & Yudisium Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Periksa persyaratan yudisium, validasi kelulusan resmi, serta kelola sertifikat kelulusan Tugas Akhir.
          </p>
        </div>

        {/* Clean Segmented Workspace Switcher */}
        <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 self-start">
          <button
            type="button"
            onClick={() => setActiveTab('yudisium')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap',
              activeTab === 'yudisium'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            )}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Validasi Yudisium ({rows.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('certificates')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap',
              activeTab === 'certificates'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            )}
          >
            <Award className="w-3.5 h-3.5" />
            <span>Sertifikat Kelulusan ({graduatedRows.length})</span>
          </button>
        </div>
      </div>

      {activeTab === 'yudisium' ? (
        <DataTable data={rows} columns={columns} keyField={(r) => r.id} loading={loading} />
      ) : (
        <GraduationCertificatesPanel
          graduatedRecords={graduatedRows}
          certificates={certificates}
          loading={loading}
          onRefresh={loadData}
        />
      )}

      <Modal open={Boolean(active)} onClose={() => !savingDecision && setActive(null)} title="Validasi Yudisium Mahasiswa">
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Periode Yudisium</label>
              <input
                type="text"
                value={yudisiumPeriod}
                onChange={(e) => setYudisiumPeriod(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Tanggal Kelulusan</label>
              <input
                type="date"
                value={gradDate}
                onChange={(e) => setGradDate(e.target.value)}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium mb-1">Nomor Sertifikat / SK Yudisium (Opsional, otomatis mengikuti format jika kosong)</label>
              <input
                type="text"
                value={certNo}
                onChange={(e) => setCertNo(e.target.value)}
                placeholder="Kosongkan untuk penomoran otomatis"
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Catatan</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={savingDecision}
              onClick={() => handleDecision('revision_required')}
              className="px-3 py-2 rounded-lg border border-amber-200 text-amber-700 disabled:opacity-50"
            >
              Revisi
            </button>
            <button
              type="button"
              disabled={savingDecision}
              onClick={() => handleDecision('approved')}
              className="px-3 py-2 rounded-lg border border-blue-200 text-blue-700 disabled:opacity-50"
            >
              Approve Yudisium
            </button>
            <button
              type="button"
              disabled={savingDecision}
              onClick={() => handleDecision('graduated')}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
            >
              {savingDecision && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Validasi Lulus (Graduated)</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
