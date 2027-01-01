import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  History,
  Link2,
  Loader2,
  PlayCircle,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { DataTable, type ColumnDef } from '../../../components/ui/DataTable';
import { Modal } from '../../../components/ui/Modal';
import { PLAGIARISM_STATUS_LABELS, StatusBadge } from '../../../components/ui/StatusBadge';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import { resolveSafeEmbedPreview } from '../../../lib/plagiarismUrl';
import { formatSupabaseError, logActivity, supabase } from '../../../lib/supabase';
import { formatDateTime } from '../../../lib/utils';
import type {
  PlagiarismAdminRow,
  PlagiarismStatus,
  PlagiarismStatusLogItem,
  PlagiarismUrlHistoryItem,
} from '../../../types/database';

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
