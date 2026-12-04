import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Eye,
  FileText,
  History,
  Info,
  Loader2,
  Lock,
  Upload,
  UserCheck,
} from 'lucide-react';
import { DocumentViewerModal } from '../../components/ui/DocumentViewerModal';
import { EmptyState } from '../../components/ui/EmptyState';
import { FileUploadField } from '../../components/ui/FileUploadField';
import { Drawer, Modal } from '../../components/ui/Modal';
import { TableSkeleton } from '../../components/ui/Skeleton';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { logActivity, sendNotification, supabase, uploadPrivateDocument } from '../../lib/supabase';
import {
  CHAPTER_TITLES,
  cn,
  formatDateTime,
  formatFileSize,
  isChapterConfirmed,
} from '../../lib/utils';
import type {
  DocumentCategory,
  ThesisDocument,
  ThesisProgress,
  ThesisSubmission,
  ThesisSupervisor,
} from '../../types/database';

function normalizeChapterStatus(
  chapter: ThesisProgress,
  allChapters: ThesisProgress[]
): ThesisProgress['status'] {
  const num = chapter.chapter_number;
  if (num === 1) {
    if (chapter.status === 'not_started' || chapter.status === 'locked' || chapter.status === 'in_progress') {
      return 'active';
    }
    return chapter.status;
  }
  const prev = allChapters.find((c) => c.chapter_number === num - 1);
  if (!prev || !isChapterConfirmed(prev.status)) {
    return 'locked';
  }
  if (chapter.status === 'not_started' || chapter.status === 'locked' || chapter.status === 'in_progress') {
    return 'active';
  }
  return chapter.status;
}

export function ChapterProgressPage() {
  const { profile, systemSettings } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [thesis, setThesis] = useState<ThesisSubmission | null>(null);
  const [supervisors, setSupervisors] = useState<ThesisSupervisor[]>([]);
  const [chapters, setChapters] = useState<ThesisProgress[]>([]);
  const [docsByChapter, setDocsByChapter] = useState<Record<number, ThesisDocument[]>>({});

  const [uploadTarget, setUploadTarget] = useState<ThesisProgress | null>(null);
  const [detailChapter, setDetailChapter] = useState<ThesisProgress | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const [historyChapter, setHistoryChapter] = useState<number | null>(null);
  const [previewDoc, setPreviewDoc] = useState<ThesisDocument | null>(null);

  const loadData = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!profile?.id) return;
      if (!opts?.silent) setLoading(true);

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
        const [{ data: supData }, { data: chapInit }, { data: allDocs }] = await Promise.all([
          supabase
            .from('thesis_supervisors')
            .select('*, lecturer:profiles!thesis_supervisors_lecturer_id_fkey(*)')
            .eq('thesis_id', currentThesis.id)
            .eq('status', 'active'),
          supabase
            .from('thesis_progress')
            .select(
              '*, latest_document:thesis_documents(*), reviewer:profiles!thesis_progress_reviewer_id_fkey(*), approver:profiles!thesis_progress_approved_by_fkey(*)'
            )
            .eq('thesis_id', currentThesis.id)
            .order('chapter_number'),
          supabase
            .from('thesis_documents')
            .select('*')
            .eq('thesis_id', currentThesis.id)
            .in('category', ['chapter_1', 'chapter_2', 'chapter_3', 'chapter_4', 'chapter_5'])
            .order('version_number', { ascending: false }),
        ]);

        let chapData = chapInit;
        if ((!chapData || chapData.length === 0) && currentThesis.status === 'approved') {
          const rows = [1, 2, 3, 4, 5].map((num) => ({
            thesis_id: currentThesis.id,
            student_id: profile.id,
            chapter_number: num,
            chapter_title: CHAPTER_TITLES[num],
            status: num === 1 ? 'active' : 'locked',
            progress_percent: 0,
          }));
          await supabase.from('thesis_progress').upsert(rows, { onConflict: 'thesis_id,chapter_number' });
          const { data: refetched } = await supabase
            .from('thesis_progress')
            .select(
              '*, latest_document:thesis_documents(*), reviewer:profiles!thesis_progress_reviewer_id_fkey(*), approver:profiles!thesis_progress_approved_by_fkey(*)'
            )
            .eq('thesis_id', currentThesis.id)
            .order('chapter_number');
          chapData = refetched;
        }

        setSupervisors((supData || []) as ThesisSupervisor[]);
        setChapters((chapData || []) as ThesisProgress[]);

        const grouped: Record<number, ThesisDocument[]> = {};
        for (const doc of (allDocs || []) as ThesisDocument[]) {
          const chNum = Number(doc.category.replace('chapter_', ''));
          if (!grouped[chNum]) grouped[chNum] = [];
          grouped[chNum].push(doc);
        }
        setDocsByChapter(grouped);
      } else {
        setSupervisors([]);
        setChapters([]);
        setDocsByChapter({});
      }

      if (!opts?.silent) setLoading(false);
    },
    [profile?.id]
  );

  useEffect(() => {
    loadData();
    if (!profile?.id) return;
    const channel = supabase
      .channel(`student_chapters_${profile.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'thesis_progress', filter: `student_id=eq.${profile.id}` },
        () => loadData({ silent: true })
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'thesis_documents', filter: `student_id=eq.${profile.id}` },
        () => loadData({ silent: true })
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData, profile?.id]);

  const handleUploadChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !thesis || !uploadTarget || !selectedFile) return;

    const effectiveStatus = normalizeChapterStatus(uploadTarget, chapters);
    if (effectiveStatus === 'locked' || isChapterConfirmed(effectiveStatus)) {
      showToast('Bab belum dapat diunggah', 'warning', 'Pastikan bab sebelumnya telah dikonfirmasi oleh dosen pembimbing.');
      return;
    }

    setUploading(true);
    const cat = `chapter_${uploadTarget.chapter_number}` as DocumentCategory;
    const existingVersions = docsByChapter[uploadTarget.chapter_number] || [];
    const nextVersion = existingVersions.length > 0 ? existingVersions[0].version_number + 1 : 1;
    const prevLatest = existingVersions[0]?.id || null;
    const chapterLabel = CHAPTER_TITLES[uploadTarget.chapter_number] || uploadTarget.chapter_title;

    const up = await uploadPrivateDocument({
      file: selectedFile,
      userId: profile.id,
      studentId: profile.id,
      category: cat,
      title: `${chapterLabel} (v${nextVersion})`,
      thesisId: thesis.id,
      parentDocumentId: prevLatest,
      versionNumber: nextVersion,
      maxUploadMb: systemSettings?.max_upload_mb || 25,
      allowedFormats: ['pdf', 'docx'],
    });

    if (up.error || !up.data) {
      setUploading(false);
      showToast('Gagal mengunggah dokumen bab', 'error', up.error || 'Terjadi kesalahan');
      return;
    }

    const { error: progErr } = await supabase
      .from('thesis_progress')
      .update({
        latest_document_id: up.data.id,
        progress_percent: 0,
        status: 'waiting_review',
        submitted_at: new Date().toISOString(),
        revision_count: nextVersion > 1 ? Math.max(uploadTarget.revision_count, nextVersion - 1) : uploadTarget.revision_count,
      })
      .eq('id', uploadTarget.id);

    if (progErr) {
      setUploading(false);
      showToast('Gagal memperbarui status bab', 'error', progErr.message);
      return;
    }

    await Promise.all([
      logActivity('upload_chapter', 'thesis_progress', uploadTarget.id, {
        chapter: uploadTarget.chapter_number,
        version: nextVersion,
      }),
      ...supervisors.map((sup) =>
        sendNotification({
          userId: sup.lecturer_id,
          title: nextVersion > 1 ? `Revisi ${chapterLabel} Diunggah` : `${chapterLabel} Menunggu Pemeriksaan`,
          message: `${profile.full_name} mengunggah ${chapterLabel} (v${nextVersion}). Silakan periksa pada menu Pemeriksaan Bab.`,
          category: 'chapter_submission',
          entityType: 'thesis_progress',
          entityId: uploadTarget.id,
        })
      ),
    ]);

    setUploading(false);
    setUploadTarget(null);
    setSelectedFile(null);
    showToast(`${chapterLabel} (v${nextVersion}) berhasil dikirim ke dosen pembimbing`, 'success');
    loadData({ silent: true });
  };

  if (loading) return <TableSkeleton rows={5} columns={4} />;

  if (!thesis || thesis.status !== 'approved') {
    return (
      <EmptyState
        icon={BookOpen}
        title="Progres Tugas Akhir Per Bab Belum Aktif"
        description="Pengerjaan bertahap BAB I sampai BAB V akan terbuka otomatis setelah judul tugas akhir Anda disetujui."
      />
    );
  }

  const confirmedCount = chapters.filter((c) => isChapterConfirmed(c.status)).length;
  const overallConfirmedPct = Math.round((confirmedCount / 5) * 100);
  const supervisorNames =
    supervisors.map((s) => s.lecturer?.full_name).filter(Boolean).join(', ') || 'Belum ditetapkan';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Progres Tugas Akhir Per Bab</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Pengerjaan dilakukan secara bertahap dari BAB I hingga BAB V. Bab berikutnya otomatis terbuka setelah bab aktif dikonfirmasi oleh dosen pembimbing.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex items-center gap-4 shrink-0">
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">Capaian Bab Dikonfirmasi</p>
            <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {confirmedCount} dari 5 bab dikonfirmasi
            </p>
          </div>
          <span className="text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-cyan-400">
            {overallConfirmedPct}%
          </span>
        </div>
      </div>

      {/* Overall Confirmed Progress Bar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            Progres Keseluruhan Bab (hanya bertambah setelah dikonfirmasi pembimbing)
          </span>
          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Pembimbing: {supervisorNames}
          </span>
        </div>
        <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
            style={{ width: `${overallConfirmedPct}%` }}
          />
        </div>
      </div>

      {/* Sequential Chapters */}
      <div className="space-y-3">
        {[1, 2, 3, 4, 5].map((num) => {
          const ch = chapters.find((item) => item.chapter_number === num);
          if (!ch) return null;

          const effectiveStatus = normalizeChapterStatus(ch, chapters);
          const isLocked = effectiveStatus === 'locked';
          const isConfirmed = isChapterConfirmed(effectiveStatus);
          const isNeedsRevision = effectiveStatus === 'needs_revision';
          const versions = docsByChapter[ch.chapter_number] || [];
          const displayTitle = CHAPTER_TITLES[ch.chapter_number] || ch.chapter_title;
          const prevTitle = num > 1 ? CHAPTER_TITLES[num - 1] : null;
          const reviewerName =
            ch.approver?.full_name || ch.reviewer?.full_name || supervisorNames;

          return (
            <div
              key={ch.id}
              className={cn(
                'rounded-xl border p-5 space-y-4 transition-colors',
                isLocked
                  ? 'border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 opacity-85'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
              )}
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-mono font-semibold text-slate-500 dark:text-slate-400">
                      0{ch.chapter_number}
                    </span>
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {displayTitle}
                    </h2>
                    <StatusBadge
                      status={
                        effectiveStatus === 'active'
                          ? 'in_progress'
                          : effectiveStatus
                      }
                    />
                  </div>

                  {isLocked ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Terkunci — Selesaikan dan dapatkan konfirmasi {prevTitle} terlebih dahulu.
                      </span>
                    </p>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums">
                        Status Kontribusi: {isConfirmed ? '100% (Dikonfirmasi)' : '0% (Belum Dikonfirmasi)'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Revisi: {ch.revision_count}x</span>
                      {ch.submitted_at && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">Dikirim {formatDateTime(ch.submitted_at)}</span>
                        </>
                      )}
                      {ch.reviewed_at && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">Diperiksa {formatDateTime(ch.reviewed_at)}</span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDetailChapter(ch)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Info className="w-3.5 h-3.5" />
                    Detail Bab
                  </button>
                  {ch.latest_document && (
                    <button
                      type="button"
                      onClick={() => setPreviewDoc(ch.latest_document || null)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Lihat Dokumen
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setHistoryChapter(ch.chapter_number)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <History className="w-3.5 h-3.5" />
                    Riwayat ({versions.length})
                  </button>
                  {!isLocked && !isConfirmed && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFile(null);
                        setUploadTarget(ch);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      {isNeedsRevision
                        ? 'Unggah Ulang Revisi'
                        : ch.latest_document
                          ? 'Unggah Versi Baru'
                          : 'Unggah Dokumen'}
                    </button>
                  )}
                </div>
              </div>

              {ch.feedback && (
                <div
                  className={cn(
                    'p-3 rounded-lg border text-xs flex items-start gap-2.5',
                    isNeedsRevision
                      ? 'bg-amber-50/70 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/60'
                      : 'bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-800'
                  )}
                >
                  {isNeedsRevision ? (
                    <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  ) : (
                    <UserCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      Catatan Pembimbing ({reviewerName}):
                    </p>
                    <p className="text-slate-600 dark:text-slate-300">{ch.feedback}</p>
                  </div>
                </div>
              )}

              {isConfirmed && (
                <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Dikonfirmasi oleh {reviewerName}
                    {ch.approved_at ? ` pada ${formatDateTime(ch.approved_at)}` : ''}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Upload Modal */}
      <Modal
        open={Boolean(uploadTarget)}
        onClose={() => setUploadTarget(null)}
        title={`Unggah ${uploadTarget ? CHAPTER_TITLES[uploadTarget.chapter_number] || uploadTarget.chapter_title : ''}`}
        subtitle="Format yang diterima: PDF atau DOCX. File versi lama tetap tersimpan di riwayat."
      >
        <form onSubmit={handleUploadChapter} className="space-y-4">
          {uploadTarget?.feedback && (
            <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 text-xs">
              <p className="font-semibold text-amber-900 dark:text-amber-200 mb-0.5">
                Catatan Revisi Sebelumnya:
              </p>
              <p className="text-amber-800 dark:text-amber-300">{uploadTarget.feedback}</p>
            </div>
          )}

          <FileUploadField
            label="Pilih Berkas Bab (PDF / DOCX) *"
            accept=".pdf,.docx"
            maxMb={systemSettings?.max_upload_mb || 25}
            uploading={uploading}
            selectedFile={selectedFile}
            onSelectFile={setSelectedFile}
            helperText="Setelah diunggah, status bab berubah menjadi Menunggu Pemeriksaan oleh dosen pembimbing."
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setUploadTarget(null)}
              className="px-4 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={uploading || !selectedFile}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
            >
              {uploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Unggah & Kirim Pemeriksaan
            </button>
          </div>
        </form>
      </Modal>

      {/* Chapter Detail Modal */}
      <Modal
        open={Boolean(detailChapter)}
        onClose={() => setDetailChapter(null)}
        title={
          detailChapter
            ? CHAPTER_TITLES[detailChapter.chapter_number] || detailChapter.chapter_title
            : 'Detail Bab'
        }
        subtitle="Informasi status, pemeriksaan dosen pembimbing, dan riwayat revisi"
      >
        {detailChapter && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-4">
              <div>
                <p className="text-slate-500">Status Bab</p>
                <div className="mt-1">
                  <StatusBadge
                    status={
                      normalizeChapterStatus(detailChapter, chapters) === 'active'
                        ? 'in_progress'
                        : normalizeChapterStatus(detailChapter, chapters)
                    }
                  />
                </div>
              </div>
              <div>
                <p className="text-slate-500">Dosen Pembimbing</p>
                <p className="font-medium mt-1">
                  {detailChapter.approver?.full_name || detailChapter.reviewer?.full_name || supervisorNames}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Tanggal Pengumpulan Terakhir</p>
                <p className="font-mono mt-1">{formatDateTime(detailChapter.submitted_at)}</p>
              </div>
              <div>
                <p className="text-slate-500">Tanggal Pemeriksaan</p>
                <p className="font-mono mt-1">{formatDateTime(detailChapter.reviewed_at)}</p>
              </div>
              <div>
                <p className="text-slate-500">Jumlah Revisi</p>
                <p className="font-mono font-semibold mt-1">{detailChapter.revision_count} kali</p>
              </div>
              <div>
                <p className="text-slate-500">Tanggal Dikonfirmasi</p>
                <p className="font-mono mt-1">{formatDateTime(detailChapter.approved_at)}</p>
              </div>
            </div>

            {detailChapter.latest_document && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-medium truncate">{detailChapter.latest_document.file_name}</p>
                    <p className="text-[11px] font-mono text-slate-400">
                      Versi {detailChapter.latest_document.version_number} ·{' '}
                      {formatFileSize(detailChapter.latest_document.file_size)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(detailChapter.latest_document || null)}
                  className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
                >
                  Pratinjau
                </button>
              </div>
            )}

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-1">
              <p className="font-semibold text-slate-700 dark:text-slate-200">Catatan Dosen Pembimbing</p>
              <p className="text-slate-600 dark:text-slate-400">
                {detailChapter.feedback || 'Belum ada catatan pemeriksaan untuk bab ini.'}
              </p>
            </div>
          </div>
        )}
      </Modal>

      {/* Version History Drawer */}
      <Drawer
        open={historyChapter !== null}
        onClose={() => setHistoryChapter(null)}
        title={historyChapter ? `${CHAPTER_TITLES[historyChapter]} — Riwayat Versi` : 'Riwayat Versi'}
      >
        {historyChapter !== null && (
          <div className="space-y-3">
            {(docsByChapter[historyChapter] || []).length === 0 ? (
              <EmptyState
                title="Belum ada berkas"
                description="Belum ada dokumen yang diunggah untuk bab ini."
              />
            ) : (
              (docsByChapter[historyChapter] || []).map((d) => (
                <div
                  key={d.id}
                  className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-blue-700 dark:text-cyan-400">
                      Versi {d.version_number} {d.is_latest ? '(Terbaru)' : ''}
                    </span>
                    <StatusBadge status={d.status} />
                  </div>
                  <p className="font-medium truncate">{d.file_name}</p>
                  <p className="text-[11px] font-mono text-slate-400">
                    {formatFileSize(d.file_size)} · {formatDateTime(d.created_at)}
                  </p>
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(d)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Buka / Unduh
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </Drawer>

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
