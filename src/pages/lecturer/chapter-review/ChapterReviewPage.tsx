import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookCheck,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  History,
  Loader2,
  Lock,
  MessageSquareText,
} from 'lucide-react';
import { DataTable, type ColumnDef } from '../../../components/ui/DataTable';
import { DocumentViewerModal } from '../../../components/ui/DocumentViewerModal';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Modal } from '../../../components/ui/Modal';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import { ensureSkKopDecreeIfEligible } from '../../../lib/decreeService';
import { logActivity, sendNotification, supabase } from '../../../lib/supabase';
import {
  CHAPTER_TITLES,
  formatDate,
  formatDateTime,
  formatFileSize,
  isChapterConfirmed,
} from '../../../lib/utils';
import type {
  ChapterStatus,
  Profile,
  SupervisionSession,
  ThesisDocument,
  ThesisProgress,
  ThesisSubmission,
} from '../../../types/database';

type ProgressWithStudent = ThesisProgress & {
  student?: Profile;
  thesis?: ThesisSubmission;
};

type SupervisorReviewDecision =
  | 'waiting_review'
  | 'needs_revision'
  | 'waiting_confirmation'
  | 'confirmed';

export function ChapterReviewPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [chapters, setChapters] = useState<ProgressWithStudent[]>([]);
  const [docsByThesisChapter, setDocsByThesisChapter] = useState<Record<string, ThesisDocument[]>>({});
  const [sessionsByThesis, setSessionsByThesis] = useState<Record<string, SupervisionSession[]>>({});
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [previewDoc, setPreviewDoc] = useState<ThesisDocument | null>(null);
  const [reviewItem, setReviewItem] = useState<ProgressWithStudent | null>(null);
  const [reviewTab, setReviewTab] = useState<'review' | 'versions' | 'guidance'>('review');
  const [selectedDecision, setSelectedDecision] = useState<SupervisorReviewDecision>('confirmed');
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!profile?.id) return;
      if (!opts?.silent) setLoading(true);

      const { data: supData } = await supabase
        .from('thesis_supervisors')
        .select('thesis_id')
        .eq('lecturer_id', profile.id)
        .eq('status', 'active');

      const thesisIds = Array.from(new Set((supData || []).map((s) => s.thesis_id)));
      if (thesisIds.length > 0) {
        const [{ data: chData }, { data: docData }, { data: sessData }] = await Promise.all([
          supabase
            .from('thesis_progress')
            .select(
              '*, student:profiles!thesis_progress_student_id_fkey(*), thesis:thesis_submissions(*), latest_document:thesis_documents(*)'
            )
            .in('thesis_id', thesisIds)
            .order('chapter_number'),
          supabase
            .from('thesis_documents')
            .select('*')
            .in('thesis_id', thesisIds)
            .in('category', ['chapter_1', 'chapter_2', 'chapter_3', 'chapter_4', 'chapter_5'])
            .order('version_number', { ascending: false }),
          supabase
            .from('supervision_sessions')
            .select('*')
            .in('thesis_id', thesisIds)
            .order('scheduled_date', { ascending: false }),
        ]);

        setChapters((chData || []) as ProgressWithStudent[]);

        const docMap: Record<string, ThesisDocument[]> = {};
        for (const doc of (docData || []) as ThesisDocument[]) {
          const chNum = doc.category.replace('chapter_', '');
          const key = `${doc.thesis_id}:${chNum}`;
          if (!docMap[key]) docMap[key] = [];
          docMap[key].push(doc);
        }
        setDocsByThesisChapter(docMap);

        const sessMap: Record<string, SupervisionSession[]> = {};
        for (const s of (sessData || []) as SupervisionSession[]) {
          if (!sessMap[s.thesis_id]) sessMap[s.thesis_id] = [];
          sessMap[s.thesis_id].push(s);
        }
        setSessionsByThesis(sessMap);
      } else {
        setChapters([]);
        setDocsByThesisChapter({});
        setSessionsByThesis({});
      }

      if (!opts?.silent) setLoading(false);
    },
    [profile?.id]
  );

  useEffect(() => {
    loadData();
    if (!profile?.id) return;
    const channel = supabase
      .channel(`supervisor_chapter_review_${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thesis_progress' }, () => loadData({ silent: true }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thesis_documents' }, () => loadData({ silent: true }))
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData, profile?.id]);

  if (profile?.role_code === 'examiner') {
    return (
      <EmptyState
        icon={Lock}
        title="Akses Khusus Dosen Pembimbing"
        description="Pemeriksaan dan konfirmasi bab mahasiswa hanya dilakukan oleh Dosen Pembimbing."
      />
    );
  }

  const isChapterLockedRow = (row: ProgressWithStudent) => {
    if (row.chapter_number === 1) return false;
    const prev = chapters.find(
      (c) => c.thesis_id === row.thesis_id && c.chapter_number === row.chapter_number - 1
    );
    return !prev || !isChapterConfirmed(prev.status);
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !reviewItem) return;

    if (selectedDecision === 'needs_revision' && !feedback.trim()) {
      showToast('Catatan revisi wajib diisi', 'warning', 'Tuliskan arahan perbaikan untuk mahasiswa sebelum meminta revisi.');
      return;
    }

    setSaving(true);
    const nowIso = new Date().toISOString();
    const isConfirmedDecision = selectedDecision === 'confirmed';

    const { error } = await supabase
      .from('thesis_progress')
      .update({
        status: selectedDecision as ChapterStatus,
        progress_percent: isConfirmedDecision ? 100 : 0,
        feedback: feedback.trim() || null,
        reviewer_id: profile.id,
        reviewed_at: nowIso,
        approved_by: isConfirmedDecision ? profile.id : null,
        approved_at: isConfirmedDecision ? nowIso : null,
      })
      .eq('id', reviewItem.id);

    if (error) {
      setSaving(false);
      showToast('Gagal menyimpan pemeriksaan bab', 'error', error.message);
      return;
    }

    if (reviewItem.latest_document_id) {
      const docStatus =
        selectedDecision === 'confirmed'
          ? 'approved'
          : selectedDecision === 'needs_revision'
            ? 'revision_required'
            : 'under_review';
      await supabase
        .from('thesis_documents')
        .update({ status: docStatus, revision_notes: feedback.trim() || null })
        .eq('id', reviewItem.latest_document_id);

      await supabase.from('document_reviews').insert({
        document_id: reviewItem.latest_document_id,
        reviewer_id: profile.id,
        decision: selectedDecision,
        comments:
          feedback.trim() ||
          (isConfirmedDecision
            ? 'Bab dikonfirmasi dan disetujui oleh dosen pembimbing.'
            : `Status diperbarui menjadi ${selectedDecision}`),
      });
    }

    const chapterTitle = CHAPTER_TITLES[reviewItem.chapter_number] || reviewItem.chapter_title;
    const nextChapterTitle =
      reviewItem.chapter_number < 5 ? CHAPTER_TITLES[reviewItem.chapter_number + 1] : null;

    const notifTitle = isConfirmedDecision
      ? `${chapterTitle} Dikonfirmasi`
      : selectedDecision === 'needs_revision'
        ? `Revisi Diperlukan: ${chapterTitle}`
        : selectedDecision === 'waiting_confirmation'
          ? `${chapterTitle} Menunggu Konfirmasi`
          : `${chapterTitle} Sedang Diperiksa`;

    const notifMessage = isConfirmedDecision
      ? nextChapterTitle
        ? `${profile.full_name} telah mengonfirmasi ${chapterTitle}. Akses ${nextChapterTitle} kini terbuka.`
        : `${profile.full_name} telah mengonfirmasi ${chapterTitle}. Seluruh bab tugas akhir telah disetujui.`
      : feedback.trim() || `${profile.full_name} memperbarui status pemeriksaan ${chapterTitle}.`;

    await Promise.all([
      sendNotification({
        userId: reviewItem.student_id,
        title: notifTitle,
        message: notifMessage,
        category: 'chapter_review',
        entityType: 'thesis_progress',
        entityId: reviewItem.id,
      }),
      logActivity(`chapter_${selectedDecision}`, 'thesis_progress', reviewItem.id, {
        chapter: reviewItem.chapter_number,
      }),
    ]);

    let skIssuedMsg = '';
    let skErrorMsg: string | null = null;
    if (isConfirmedDecision) {
      const autoSk = await ensureSkKopDecreeIfEligible({
        thesisId: reviewItem.thesis_id,
        decreeType: 'sk_progres_bab',
        actorProfileId: profile.id,
        isAdminAction: false,
      });
      if (autoSk.data) {
        skIssuedMsg = ' — SK KOP Progres Tugas Akhir Per Bab otomatis diterbitkan!';
      } else if (autoSk.error && autoSk.eligibility?.eligible) {
        skErrorMsg = autoSk.error;
      }
    }

    setSaving(false);
    setReviewItem(null);
    setFeedback('');
    showToast(
      isConfirmedDecision
        ? nextChapterTitle
          ? `${chapterTitle} dikonfirmasi & ${nextChapterTitle} otomatis dibuka${skIssuedMsg}`
          : `${chapterTitle} berhasil dikonfirmasi${skIssuedMsg}`
        : 'Status pemeriksaan bab diperbarui',
      'success'
    );
    if (skErrorMsg) {
      showToast('Penerbitan otomatis SK KOP perlu dicoba ulang', 'warning', skErrorMsg);
    }
    loadData({ silent: true });
  };

  const filteredChapters = chapters.filter((row) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'waiting') {
      return ['waiting_review', 'submitted', 'waiting_confirmation'].includes(row.status);
    }
    if (statusFilter === 'confirmed') {
      return isChapterConfirmed(row.status);
    }
    if (statusFilter === 'locked') {
      return isChapterLockedRow(row);
    }
    return row.status === statusFilter;
  });

  const columns: ColumnDef<ProgressWithStudent>[] = [
    {
      key: 'student',
      header: 'Mahasiswa & Judul',
      sortValue: (r) => r.student?.full_name || '',
      render: (r) => (
        <div className="min-w-0">
          <p className="font-medium text-slate-900 dark:text-slate-100">{r.student?.full_name}</p>
          <p className="text-[11px] font-mono text-slate-500">{r.student?.nim_nip}</p>
          {r.thesis?.title && (
            <p className="text-[11px] text-slate-500 truncate max-w-[260px] mt-0.5">{r.thesis.title}</p>
          )}
        </div>
      ),
    },
    {
      key: 'chapter',
      header: 'Bab Tugas Akhir',
      sortValue: (r) => r.chapter_number,
      render: (r) => (
        <div>
          <p className="font-medium">{CHAPTER_TITLES[r.chapter_number] || r.chapter_title}</p>
          <p className="text-[11px] font-mono text-slate-500">Revisi: {r.revision_count}x</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status Bab',
      render: (r) => {
        const locked = isChapterLockedRow(r);
        return <StatusBadge status={locked ? 'locked' : r.status} />;
      },
    },
    {
      key: 'submitted',
      header: 'Tanggal Unggah',
      render: (r) => (
        <span className="font-mono text-xs text-slate-500">{formatDateTime(r.submitted_at)}</span>
      ),
    },
    {
      key: 'actions',
      header: 'Pemeriksaan',
      align: 'right',
      render: (r) => {
        const locked = isChapterLockedRow(r);
        return (
          <div className="inline-flex items-center gap-1.5">
            {r.latest_document && (
              <button
                type="button"
                onClick={() => setPreviewDoc(r.latest_document || null)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Eye className="w-3.5 h-3.5" />
                Buka File
              </button>
            )}
            <button
              type="button"
              disabled={locked}
              onClick={() => {
                setReviewItem(r);
                setReviewTab('review');
                setFeedback(r.feedback || '');
                setSelectedDecision(
                  r.status === 'needs_revision'
                    ? 'needs_revision'
                    : r.status === 'waiting_confirmation'
                      ? 'waiting_confirmation'
                      : isChapterConfirmed(r.status)
                        ? 'confirmed'
                        : 'confirmed'
                );
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {locked ? <Lock className="w-3 h-3" /> : <BookCheck className="w-3.5 h-3.5" />}
              {locked ? 'Terkunci' : 'Periksa'}
            </button>
          </div>
        );
      },
    },
  ];

  const activeDocVersions = reviewItem
    ? docsByThesisChapter[`${reviewItem.thesis_id}:${reviewItem.chapter_number}`] || []
    : [];
  const activeGuidanceSessions = reviewItem ? sessionsByThesis[reviewItem.thesis_id] || [] : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Pemeriksaan Dokumen Bab (BAB I–V)</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Periksa dokumen bab mahasiswa bimbingan, berikan catatan revisi, atau konfirmasi bab untuk membuka akses bab berikutnya. (Dosen pembimbing tidak memberikan nilai akademik).
          </p>
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
        >
          <option value="all">Semua Status Bab</option>
          <option value="waiting">Menunggu Pemeriksaan / Konfirmasi</option>
          <option value="needs_revision">Perlu Revisi</option>
          <option value="confirmed">Dikonfirmasi</option>
          <option value="locked">Terkunci</option>
        </select>
      </div>

      <DataTable
        data={filteredChapters}
        columns={columns}
        keyField={(r) => r.id}
        loading={loading}
        searchPlaceholder="Cari mahasiswa, judul TA, atau bab..."
        searchFilter={(r, q) =>
          (r.student?.full_name || '').toLowerCase().includes(q) ||
          (r.thesis?.title || '').toLowerCase().includes(q) ||
          r.chapter_title.toLowerCase().includes(q)
        }
        emptyTitle="Belum ada bab untuk diperiksa"
        emptyDescription="Bab tugas akhir mahasiswa bimbingan Anda akan tampil di sini setelah judul disetujui."
      />

      <Modal
        open={Boolean(reviewItem)}
        onClose={() => !saving && setReviewItem(null)}
        title={
          reviewItem
            ? `Pemeriksaan ${CHAPTER_TITLES[reviewItem.chapter_number] || reviewItem.chapter_title}`
            : 'Pemeriksaan Bab'
        }
        subtitle={
          reviewItem ? `${reviewItem.student?.full_name} (${reviewItem.student?.nim_nip || '—'})` : ''
        }
        maxWidth="lg"
      >
        {reviewItem && (
          <div className="space-y-4 text-xs">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 p-1">
              <button
                type="button"
                onClick={() => setReviewTab('review')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium ${
                  reviewTab === 'review'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <BookCheck className="w-3.5 h-3.5" />
                Pemeriksaan & Konfirmasi
              </button>
              <button
                type="button"
                onClick={() => setReviewTab('versions')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium ${
                  reviewTab === 'versions'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                Versi Dokumen ({activeDocVersions.length})
              </button>
              <button
                type="button"
                onClick={() => setReviewTab('guidance')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-medium ${
                  reviewTab === 'guidance'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <MessageSquareText className="w-3.5 h-3.5" />
                Riwayat Bimbingan ({activeGuidanceSessions.length})
              </button>
            </div>

            {reviewTab === 'review' && (
              <form onSubmit={handleSaveReview} className="space-y-4">
                {reviewItem.latest_document ? (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-medium truncate">{reviewItem.latest_document.file_name}</p>
                        <p className="text-[11px] font-mono text-slate-400">
                          Versi {reviewItem.latest_document.version_number} ·{' '}
                          {formatFileSize(reviewItem.latest_document.file_size)} ·{' '}
                          {formatDateTime(reviewItem.submitted_at)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPreviewDoc(reviewItem.latest_document || null)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Buka Dokumen
                    </button>
                  </div>
                ) : (
                  <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-3 text-amber-800 dark:text-amber-300">
                    Mahasiswa belum mengunggah file untuk bab ini.
                  </div>
                )}

                <div>
                  <label className="block font-medium mb-1.5">Status Pemeriksaan Bab</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[
                      {
                        value: 'waiting_review' as const,
                        label: 'Menunggu Pemeriksaan',
                        desc: 'Dokumen antri untuk diperiksa',
                        icon: Clock,
                      },
                      {
                        value: 'needs_revision' as const,
                        label: 'Perlu Revisi',
                        desc: 'Kembalikan ke mahasiswa dengan catatan',
                        icon: AlertCircle,
                      },
                      {
                        value: 'waiting_confirmation' as const,
                        label: 'Menunggu Konfirmasi',
                        desc: 'Sedang ditinjau untuk persetujuan akhir',
                        icon: Clock,
                      },
                      {
                        value: 'confirmed' as const,
                        label: 'Dikonfirmasi / Disetujui',
                        desc: 'Otomatis membuka akses bab berikutnya',
                        icon: CheckCircle2,
                      },
                    ].map((opt) => {
                      const Icon = opt.icon;
                      const active = selectedDecision === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setSelectedDecision(opt.value)}
                          className={`text-left p-3 rounded-lg border transition-colors flex items-start gap-2.5 ${
                            active
                              ? 'border-blue-600 bg-blue-50/60 dark:bg-blue-950/30 dark:border-cyan-500'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <Icon className="w-4 h-4 mt-0.5 shrink-0 text-blue-700 dark:text-cyan-400" />
                          <div>
                            <p className="font-semibold">{opt.label}</p>
                            <p className="text-[11px] text-slate-500">{opt.desc}</p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block font-medium mb-1">
                    Catatan Evaluasi / Revisi {selectedDecision === 'needs_revision' && '*'}
                  </label>
                  <textarea
                    rows={4}
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    placeholder="Tuliskan catatan pemeriksaan atau poin revisi untuk mahasiswa..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setReviewItem(null)}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1.5 px-4 py-2 font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
                  >
                    {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Simpan Status Pemeriksaan
                  </button>
                </div>
              </form>
            )}

            {reviewTab === 'versions' && (
              <div className="space-y-2.5 max-h-80 overflow-y-auto">
                {activeDocVersions.length === 0 ? (
                  <p className="py-8 text-center text-slate-500">Belum ada dokumen bab yang diunggah.</p>
                ) : (
                  activeDocVersions.map((doc) => (
                    <div
                      key={doc.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-blue-700 dark:text-cyan-400">
                            Versi {doc.version_number}
                          </span>
                          <StatusBadge status={doc.status} />
                        </div>
                        <p className="font-medium truncate mt-0.5">{doc.file_name}</p>
                        <p className="text-[11px] font-mono text-slate-400">
                          {formatFileSize(doc.file_size)} · {formatDateTime(doc.created_at)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewDoc(doc)}
                        className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                      >
                        Buka File
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {reviewTab === 'guidance' && (
              <div className="space-y-2.5 max-h-80 overflow-y-auto">
                {activeGuidanceSessions.length === 0 ? (
                  <p className="py-8 text-center text-slate-500">Belum ada riwayat sesi bimbingan.</p>
                ) : (
                  activeGuidanceSessions.map((s) => (
                    <div
                      key={s.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <p className="font-semibold">
                          Bab {s.chapter_number || '—'} · {s.topic}
                        </p>
                        <StatusBadge status={s.status} />
                      </div>
                      <p className="text-[11px] font-mono text-slate-500">
                        {formatDate(s.scheduled_date)} · {s.scheduled_time.slice(0, 5)}
                      </p>
                      {s.lecturer_notes && (
                        <p className="text-slate-600 dark:text-slate-300">Arahan: {s.lecturer_notes}</p>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {previewDoc && (
        <DocumentViewerModal
          open={Boolean(previewDoc)}
          onClose={() => setPreviewDoc(null)}
          title={previewDoc.title}
          bucketName={previewDoc.bucket_name}
          filePath={previewDoc.file_path}
          mimeType={previewDoc.mime_type}
        />
      )}
    </div>
  );
}
