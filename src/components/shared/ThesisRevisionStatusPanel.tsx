import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck2,
  History,
  Loader2,
  MessageSquareText,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { formatLecturerAcademicName } from '../../lib/decreeService';
import { logActivity, sendNotification, supabase } from '../../lib/supabase';
import {
  REVISION_STATUS_LABELS,
  cn,
  formatDateTime,
  formatRoleLabel,
  isRevisionConfirmedOrCompleted,
} from '../../lib/utils';
import type {
  ThesisDocument,
  ThesisRevision,
  ThesisRevisionLog,
  ThesisRevisionStatus,
} from '../../types/database';
import { DocumentViewerModal } from '../ui/DocumentViewerModal';
import { StatusBadge } from '../ui/StatusBadge';

export interface ThesisRevisionStatusPanelProps {
  thesisId: string;
  studentId: string;
  studentName?: string;
  scheduleId?: string | null;
  mode: 'student' | 'supervisor' | 'examiner' | 'admin';
  revision?: ThesisRevision | null;
  onUpdated?: () => void;
  className?: string;
}

export function ThesisRevisionStatusPanel({
  thesisId,
  studentId,
  studentName,
  scheduleId = null,
  mode,
  revision: externalRevision,
  onUpdated,
  className,
}: ThesisRevisionStatusPanelProps) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState<ThesisRevision | null>(externalRevision ?? null);
  const [logs, setLogs] = useState<ThesisRevisionLog[]>([]);
  const [reviewerNotes, setReviewerNotes] = useState('');
  const [submittingStatus, setSubmittingStatus] = useState<ThesisRevisionStatus | null>(null);
  const [previewDoc, setPreviewDoc] = useState<ThesisDocument | null>(null);

  const loadPanelData = useCallback(
    async (silent = false) => {
      if (!thesisId) return;
      if (!silent) setLoading(true);

      const [{ data: revData }, { data: logData }] = await Promise.all([
        supabase
          .from('thesis_revisions')
          .select(
            '*, document:thesis_documents(*), reviewer:profiles!thesis_revisions_reviewed_by_fkey(*), confirmer:profiles!thesis_revisions_confirmed_by_fkey(*)'
          )
          .eq('thesis_id', thesisId)
          .maybeSingle(),
        supabase
          .from('thesis_revision_logs')
          .select('*')
          .eq('thesis_id', thesisId)
          .order('created_at', { ascending: false }),
      ]);

      const fetchedRev = (revData as ThesisRevision | null) || null;
      setRevision(fetchedRev);
      setLogs((logData || []) as ThesisRevisionLog[]);

      if (fetchedRev && !reviewerNotes) {
        if (mode === 'supervisor') {
          setReviewerNotes(fetchedRev.supervisor_notes || '');
        } else if (mode === 'examiner') {
          setReviewerNotes(fetchedRev.examiner_notes || '');
        }
      }

      if (!silent) setLoading(false);
    },
    [thesisId, mode]
  );

  useEffect(() => {
    if (externalRevision !== undefined) {
      setRevision(externalRevision);
    }
  }, [externalRevision]);

  useEffect(() => {
    loadPanelData();
    if (!thesisId) return;

    const channel = supabase
      .channel(`thesis_revision_panel_${thesisId}_${mode}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'thesis_revisions', filter: `thesis_id=eq.${thesisId}` },
        () => loadPanelData(true)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'thesis_revision_logs', filter: `thesis_id=eq.${thesisId}` },
        () => loadPanelData(true)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [thesisId, mode, loadPanelData]);

  const effectiveStatus: ThesisRevisionStatus = revision?.status || 'none';
  const effectiveLabel = REVISION_STATUS_LABELS[effectiveStatus] || 'Belum Ada Revisi';
  const isConfirmed = isRevisionConfirmedOrCompleted(effectiveStatus);

  const examinerPerson = revision?.confirmer || revision?.reviewer || null;
  const confirmationDate =
    revision?.confirmed_at || (isConfirmed ? revision?.reviewed_at || null : null);

  const canReview = mode === 'supervisor' || mode === 'examiner';

  const handleStatusChange = async (nextStatus: ThesisRevisionStatus) => {
    if (!profile?.id || !canReview) return;

    const trimmedNotes = reviewerNotes.trim();
    if (nextStatus === 'needs_revision' && !trimmedNotes) {
      showToast(
        'Catatan revisi wajib diisi',
        'warning',
        'Tuliskan poin revisi yang perlu diperbaiki oleh mahasiswa.'
      );
      return;
    }

    setSubmittingStatus(nextStatus);
    const nowIso = new Date().toISOString();

    const defaultNote =
      nextStatus === 'confirmed'
        ? 'Revisi tugas akhir telah diperiksa dan dikonfirmasi sesuai.'
        : nextStatus === 'completed'
          ? 'Seluruh revisi tugas akhir dinyatakan selesai.'
          : nextStatus === 'under_review'
            ? 'Dokumen revisi sedang dalam proses pemeriksaan dosen.'
            : 'Revisi tugas akhir perlu diperbaiki kembali.';

    const finalNote = trimmedNotes || defaultNote;

    const payload: Record<string, unknown> = {
      thesis_id: thesisId,
      student_id: studentId,
      schedule_id: revision?.schedule_id || scheduleId || null,
      document_id: revision?.document_id || null,
      status: nextStatus,
      reviewed_by: profile.id,
      reviewed_at: nowIso,
    };

    if (mode === 'supervisor') {
      payload.supervisor_notes = finalNote;
    } else {
      payload.examiner_notes = finalNote;
    }

    if (nextStatus === 'confirmed' || nextStatus === 'completed' || nextStatus === 'approved') {
      payload.confirmed_by = profile.id;
      payload.confirmed_at = nowIso;
    }

    const { data: savedRev, error } = await supabase
      .from('thesis_revisions')
      .upsert(payload, { onConflict: 'thesis_id' })
      .select(
        '*, document:thesis_documents(*), reviewer:profiles!thesis_revisions_reviewed_by_fkey(*), confirmer:profiles!thesis_revisions_confirmed_by_fkey(*)'
      )
      .single();

    if (error) {
      setSubmittingStatus(null);
      showToast('Gagal memperbarui status revisi', 'error', error.message);
      return;
    }

    if ((nextStatus === 'confirmed' || nextStatus === 'completed') && savedRev?.document_id) {
      await supabase
        .from('thesis_documents')
        .update({ status: 'approved' })
        .eq('id', savedRev.document_id);
    }

    const roleCaption = mode === 'supervisor' ? 'Dosen Pembimbing' : 'Dosen Penguji';
    await Promise.all([
      sendNotification({
        userId: studentId,
        title: `Status Revisi TA: ${REVISION_STATUS_LABELS[nextStatus] || nextStatus}`,
        message: `${formatLecturerAcademicName(profile)} (${roleCaption}): ${finalNote}`,
        category: 'thesis_revision',
        entityType: 'thesis_revisions',
        entityId: savedRev.id,
      }),
      logActivity(`thesis_revision_${nextStatus}`, 'thesis_revisions', savedRev.id, {
        actor_role: mode,
        notes: finalNote,
      }),
    ]);

    setSubmittingStatus(null);
    setRevision(savedRev as ThesisRevision);
    showToast(
      `Status revisi diperbarui menjadi ${REVISION_STATUS_LABELS[nextStatus] || nextStatus}`,
      'success'
    );
    await loadPanelData(true);
    onUpdated?.();
  };

  if (loading && !revision) {
    return (
      <div
        className={cn(
          'rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center gap-2 text-xs text-slate-500',
          className
        )}
      >
        <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
        <span>Memuat Status Revisi Tugas Akhir...</span>
      </div>
    );
  }

  return (
    <section
      aria-label="Status Revisi Tugas Akhir"
      className={cn(
        'rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs',
        className
      )}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg border border-blue-200 dark:border-blue-900/60 bg-blue-50 dark:bg-blue-950/30 flex items-center justify-center shrink-0">
            <FileCheck2 className="w-4 h-4 text-blue-700 dark:text-cyan-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Status Revisi Tugas Akhir
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {mode === 'supervisor'
                ? `Pemeriksaan dan konfirmasi penyelesaian revisi${studentName ? ` · ${studentName}` : ''} (Penilaian ujian tetap menjadi kewenangan Dosen Penguji).`
                : mode === 'examiner'
                  ? `Pemantauan dan verifikasi revisi pasca-ujian${studentName ? ` · ${studentName}` : ''}.`
                  : 'Pemantauan status pengiriman, pemeriksaan dosen, catatan perbaikan, serta konfirmasi akhir revisi.'}
            </p>
          </div>
        </div>

        <StatusBadge status={effectiveStatus} customLabel={effectiveLabel} />
      </div>

      {/* Summary Metadata Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Status Revisi Saat Ini</p>
          <div className="mt-1">
            <StatusBadge status={effectiveStatus} customLabel={effectiveLabel} />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Pengiriman Revisi Terakhir</p>
          <p className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 mt-1">
            {revision?.submitted_at ? formatDateTime(revision.submitted_at) : 'Belum dikirim'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Dosen Pemeriksa</p>
          <p className="font-medium text-slate-900 dark:text-slate-100 mt-1 truncate">
            {examinerPerson ? formatLecturerAcademicName(examinerPerson) : 'Belum diperiksa'}
          </p>
        </div>

        <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-3">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Tanggal Konfirmasi</p>
          <p className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 mt-1">
            {confirmationDate ? formatDateTime(confirmationDate) : 'Belum dikonfirmasi'}
          </p>
        </div>
      </div>

      {/* Uploaded Document Preview Bar */}
      {revision?.document && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
              {revision.document.file_name}
            </p>
            <p className="text-[11px] font-mono text-slate-500 mt-0.5">
              Diunggah {formatDateTime(revision.submitted_at || revision.document.created_at)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setPreviewDoc(revision.document || null)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium"
          >
            <Eye className="w-3.5 h-3.5 text-blue-600" />
            Lihat Dokumen Revisi
          </button>
        </div>
      )}

      {/* Notes Section */}
      {(revision?.student_notes || revision?.supervisor_notes || revision?.examiner_notes) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {revision.supervisor_notes && (
            <div
              className={cn(
                'rounded-lg border p-3 space-y-1',
                isConfirmed
                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20'
                  : 'border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20'
              )}
            >
              <p className="font-semibold flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
                <MessageSquareText className="w-3.5 h-3.5 text-blue-600" />
                Catatan Dosen Pembimbing
              </p>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                {revision.supervisor_notes}
              </p>
            </div>
          )}

          {revision.examiner_notes && (
            <div
              className={cn(
                'rounded-lg border p-3 space-y-1',
                effectiveStatus === 'needs_revision'
                  ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40'
              )}
            >
              <p className="font-semibold flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
                <MessageSquareText className="w-3.5 h-3.5 text-amber-600" />
                Catatan Dosen Penguji
              </p>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                {revision.examiner_notes}
              </p>
            </div>
          )}

          {revision.student_notes && (
            <div className="md:col-span-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3 space-y-1">
              <p className="font-semibold text-slate-700 dark:text-slate-300">
                Ringkasan Perbaikan Mahasiswa
              </p>
              <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                {revision.student_notes}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Supervisor / Examiner Review Controls */}
      {canReview && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-4 space-y-3">
          <div>
            <label className="block font-semibold text-slate-800 dark:text-slate-200 mb-1">
              {mode === 'supervisor'
                ? 'Catatan Pemeriksaan & Konfirmasi Pembimbing'
                : 'Catatan Pemeriksaan Dosen Penguji'}
            </label>
            <textarea
              rows={2}
              value={reviewerNotes}
              onChange={(e) => setReviewerNotes(e.target.value)}
              placeholder="Tuliskan hasil pemeriksaan revisi, arahan perbaikan lanjutan, atau konfirmasi kesesuaian..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={Boolean(submittingStatus)}
              onClick={() => handleStatusChange('under_review')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 disabled:opacity-50"
            >
              {submittingStatus === 'under_review' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Clock className="w-3.5 h-3.5 text-cyan-600" />
              )}
              Menunggu Pemeriksaan
            </button>

            <button
              type="button"
              disabled={Boolean(submittingStatus)}
              onClick={() => handleStatusChange('needs_revision')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100 disabled:opacity-50"
            >
              {submittingStatus === 'needs_revision' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5" />
              )}
              Perlu Revisi Kembali
            </button>

            <button
              type="button"
              disabled={Boolean(submittingStatus)}
              onClick={() => handleStatusChange('confirmed')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-medium rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-50"
            >
              {submittingStatus === 'confirmed' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              Konfirmasi Revisi
            </button>

            <button
              type="button"
              disabled={Boolean(submittingStatus)}
              onClick={() => handleStatusChange('completed')}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
            >
              {submittingStatus === 'completed' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              Tandai Selesai
            </button>
          </div>
        </div>
      )}

      {/* Status Transition History */}
      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
        <p className="font-semibold flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
          <History className="w-3.5 h-3.5 text-blue-600" />
          Riwayat Perubahan Status Revisi ({logs.length})
        </p>

        {logs.length === 0 ? (
          <p className="text-[11px] text-slate-400">
            Belum ada riwayat perubahan status revisi yang tercatat.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-52 overflow-y-auto pr-1">
            {logs.map((item) => (
              <div
                key={item.id}
                className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[11px]"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-slate-700 dark:text-slate-200">
                    <span className="font-semibold">{item.actor_name || 'Sistem'}</span>{' '}
                    <span className="text-slate-400">({formatRoleLabel(item.actor_role)})</span>
                    {' · '}
                    {item.previous_status
                      ? `${REVISION_STATUS_LABELS[item.previous_status] || item.previous_status} → `
                      : ''}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {REVISION_STATUS_LABELS[item.new_status] || item.new_status}
                    </strong>
                  </p>
                  {item.notes && (
                    <p className="text-slate-500 dark:text-slate-400 line-clamp-2">{item.notes}</p>
                  )}
                </div>
                <span className="font-mono tabular-nums text-slate-400 shrink-0">
                  {formatDateTime(item.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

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
    </section>
  );
}
