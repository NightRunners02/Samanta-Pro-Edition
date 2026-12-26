import { useMemo } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  History,
  Lock,
  MessageSquareText,
  UserCheck,
} from 'lucide-react';
import {
  CHAPTER_TITLES,
  cn,
  formatDate,
  formatDateTime,
  isChapterConfirmed,
} from '../../lib/utils';
import { CHAPTER_PROGRESS_STATUS_LABELS } from '../ui/StatusBadge';
import type {
  DocumentReview,
  SupervisionSession,
  ThesisDocument,
  ThesisProgress,
  ThesisSubmission,
  ThesisSupervisor,
} from '../../types/database';

interface GuidanceProgressPanelProps {
  thesis: ThesisSubmission | null;
  supervisors: ThesisSupervisor[];
  chapters: ThesisProgress[];
  sessions: SupervisionSession[];
  chapterDocs: ThesisDocument[];
  docReviews: DocumentReview[];
  onNavigate: (pageId: string) => void;
}

type DisplayChapterStatus =
  | 'Belum Dimulai'
  | 'Sedang Dikerjakan'
  | 'Menunggu Review'
  | 'Perlu Revisi'
  | 'Disetujui';

function mapChapterDisplayStatus(status?: string | null): DisplayChapterStatus {
  const mapped = CHAPTER_PROGRESS_STATUS_LABELS[status || 'locked'];
  return (mapped as DisplayChapterStatus) || 'Belum Dimulai';
}

function getChapterStatusClasses(label: DisplayChapterStatus): string {
  switch (label) {
    case 'Disetujui':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'Perlu Revisi':
      return 'text-amber-700 dark:text-amber-400';
    case 'Menunggu Review':
      return 'text-blue-700 dark:text-cyan-400';
    case 'Sedang Dikerjakan':
      return 'text-slate-800 dark:text-slate-200';
    default:
      return 'text-slate-400 dark:text-slate-500';
  }
}

interface TimelineEntry {
  id: string;
  timestamp: string;
  kind: 'session' | 'review';
  chapterLabel: string;
  documentTitle: string | null;
  lecturerName: string;
  notes: string | null;
  statusLabel: string;
  statusTone: 'done' | 'warn' | 'error' | 'active';
  revisions: Array<{ note?: string; date?: string; author?: string }>;
}

export function GuidanceProgressPanel({
  thesis,
  supervisors,
  chapters,
  sessions,
  chapterDocs,
  docReviews,
  onNavigate,
}: GuidanceProgressPanelProps) {
  const supervisor1 = useMemo(
    () =>
      supervisors.find((s) => s.supervisor_role === 'primary') ||
      supervisors[0] ||
      null,
    [supervisors]
  );

  const supervisor2 = useMemo(
    () =>
      supervisors.find((s) => s.supervisor_role === 'secondary') ||
      (supervisors.length > 1 ? supervisors[1] : null),
    [supervisors]
  );

  const docById = useMemo(() => {
    const map = new Map<string, ThesisDocument>();
    chapterDocs.forEach((doc) => map.set(doc.id, doc));
    return map;
  }, [chapterDocs]);

  const chapterRows = useMemo(() => {
    return [1, 2, 3, 4, 5].map((num) => {
      const row = chapters.find((c) => c.chapter_number === num) || null;
      const defaultStatus = num === 1 && thesis ? 'active' : 'locked';
      const rawStatus = row?.status || defaultStatus;
      const label = mapChapterDisplayStatus(rawStatus);
      const attachedDoc = row?.latest_document_id ? docById.get(row.latest_document_id) || null : null;

      // Only confirmed/approved chapters count as completed (rejected/needs_revision never count)
      const isDone = isChapterConfirmed(rawStatus);
      const isInProgress =
        !isDone &&
        ['Sedang Dikerjakan', 'Menunggu Review', 'Perlu Revisi'].includes(label);

      return {
        num,
        title: row?.chapter_title || CHAPTER_TITLES[num],
        rawStatus,
        label,
        isDone,
        isInProgress,
        submittedAt: row?.submitted_at || null,
        approvedAt: row?.approved_at || null,
        updatedAt: row?.updated_at || null,
        revisionCount: row?.revision_count || 0,
        feedback: row?.feedback || null,
        attachedDoc,
      };
    });
  }, [chapters, thesis, docById]);

  const metrics = useMemo(() => {
    const totalStages = 5;
    const completedStages = chapterRows.filter((c) => c.isDone).length;
    const activeStages = chapterRows.filter((c) => c.isInProgress).length;
    const notStartedStages = Math.max(0, totalStages - completedStages - activeStages);
    const percent = Math.round((completedStages / totalStages) * 100);

    const candidateDates: number[] = [];
    chapters.forEach((c) => {
      [c.approved_at, c.reviewed_at, c.submitted_at, c.updated_at].forEach((d) => {
        if (d) {
          const ms = Date.parse(d);
          if (!Number.isNaN(ms)) candidateDates.push(ms);
        }
      });
    });
    sessions.forEach((s) => {
      [s.updated_at, s.created_at, s.scheduled_date].forEach((d) => {
        if (d) {
          const ms = Date.parse(d);
          if (!Number.isNaN(ms)) candidateDates.push(ms);
        }
      });
    });
    docReviews.forEach((r) => {
      const ms = Date.parse(r.created_at);
      if (!Number.isNaN(ms)) candidateDates.push(ms);
    });

    const latestMs = candidateDates.length > 0 ? Math.max(...candidateDates) : null;
    const lastActivity = latestMs ? new Date(latestMs).toISOString() : null;

    return {
      totalStages,
      completedStages,
      activeStages,
      notStartedStages,
      percent,
      lastActivity,
      completedSessions: sessions.filter((s) => s.status === 'completed').length,
    };
  }, [chapterRows, chapters, sessions, docReviews]);

  const timelineEntries = useMemo((): TimelineEntry[] => {
    const entries: TimelineEntry[] = [];

    sessions.forEach((s) => {
      const doc = s.attachment_document_id ? docById.get(s.attachment_document_id) || null : null;
      const lecturerName =
        s.lecturer?.full_name ||
        supervisors.find((sup) => sup.lecturer_id === s.lecturer_id)?.lecturer?.full_name ||
        'Dosen Pembimbing';

      const statusLabel =
        s.status === 'completed'
          ? 'Selesai'
          : s.status === 'scheduled'
            ? 'Terjadwal'
            : s.status === 'rescheduled'
              ? 'Dijadwal Ulang'
              : s.status === 'rejected'
                ? 'Ditolak'
                : 'Menunggu Konfirmasi';

      const statusTone: TimelineEntry['statusTone'] =
        s.status === 'completed'
          ? 'done'
          : s.status === 'rejected'
            ? 'error'
            : s.status === 'rescheduled'
              ? 'warn'
              : 'active';

      const rawRev = Array.isArray(s.revision_history) ? s.revision_history : [];
      const revisions = rawRev
        .map((item) => ({
          note: String(item.note || '').trim() || undefined,
          date: String(item.timestamp || '').trim() || undefined,
          author: String(item.actor || '').trim() || undefined,
        }))
        .filter((r) => Boolean(r.note));

      entries.push({
        id: `session-${s.id}`,
        timestamp: s.scheduled_date ? `${s.scheduled_date}T${s.scheduled_time || '09:00:00'}` : s.created_at,
        kind: 'session',
        chapterLabel: s.chapter_number ? `BAB ${s.chapter_number}` : 'Bimbingan Umum',
        documentTitle: doc?.title || doc?.file_name || null,
        lecturerName,
        notes: s.lecturer_notes || s.student_notes || s.topic || null,
        statusLabel,
        statusTone,
        revisions,
      });
    });

    docReviews.forEach((rev) => {
      const doc = docById.get(rev.document_id) || null;
      if (!doc || !doc.category.startsWith('chapter_')) return;
      const chapNum = Number(doc.category.replace('chapter_', '')) || null;
      const statusLabel =
        rev.decision === 'approved' || rev.decision === 'confirmed'
          ? 'Disetujui'
          : rev.decision === 'revision_required'
            ? 'Perlu Revisi'
            : rev.decision === 'rejected'
              ? 'Ditolak'
              : 'Menunggu Review';
      const statusTone: TimelineEntry['statusTone'] =
        rev.decision === 'approved' || rev.decision === 'confirmed'
          ? 'done'
          : rev.decision === 'revision_required'
            ? 'warn'
            : rev.decision === 'rejected'
              ? 'error'
              : 'active';

      entries.push({
        id: `review-${rev.id}`,
        timestamp: rev.created_at,
        kind: 'review',
        chapterLabel: chapNum ? `BAB ${chapNum}` : 'Dokumen Bab',
        documentTitle: doc.title || doc.file_name,
        lecturerName: rev.reviewer?.full_name || 'Dosen Pembimbing',
        notes: rev.comments || null,
        statusLabel,
        statusTone,
        revisions: [],
      });
    });

    return entries
      .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))
      .slice(0, 12);
  }, [sessions, docReviews, docById, supervisors]);

  if (!thesis) {
    return (
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Progress Bimbingan Tugas Akhir
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Progres bimbingan, persetujuan BAB I–V, dan riwayat catatan dosen akan tampil otomatis setelah judul TA diajukan.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('title-submission')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium shrink-0"
          >
            <span>Ajukan Judul TA</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="progress-bimbingan-heading"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6"
    >
      {/* A. Progress Bimbingan Summary */}
      <div className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-blue-700 dark:text-cyan-400 shrink-0" />
              <h2
                id="progress-bimbingan-heading"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Progress Bimbingan &amp; Persetujuan Bab
              </h2>
            </div>
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 max-w-3xl leading-snug">
              {thesis.title}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300 pt-0.5">
              <span className="inline-flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  Pembimbing 1:{' '}
                  <strong className="font-medium text-slate-900 dark:text-slate-100">
                    {supervisor1?.lecturer?.full_name || 'Belum ditetapkan'}
                  </strong>
                </span>
              </span>
              {supervisor2 && (
                <span>
                  Pembimbing 2:{' '}
                  <strong className="font-medium text-slate-900 dark:text-slate-100">
                    {supervisor2.lecturer?.full_name || '—'}
                  </strong>
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>
                  Aktivitas terakhir:{' '}
                  <span className="font-mono tabular-nums">
                    {metrics.lastActivity ? formatDateTime(metrics.lastActivity) : 'Belum ada aktivitas'}
                  </span>
                </span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Progres Bimbingan (BAB I–V)
              </p>
              <p className="text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-cyan-400">
                {metrics.percent}%
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('chapters')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
            >
              <span>Buka Progres Bab</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Auto Progress Bar */}
        <div className="space-y-2">
          <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-blue-700 dark:bg-cyan-500 transition-all duration-500"
              style={{ width: `${metrics.percent}%` }}
            />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 px-3.5 py-2.5">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Total Tahapan Bab</p>
              <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                {metrics.totalStages}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 px-3.5 py-2.5">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Disetujui / Selesai</p>
              <p className="text-base font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                {metrics.completedStages}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 px-3.5 py-2.5">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Sedang Berlangsung</p>
              <p className="text-base font-bold font-mono tabular-nums text-blue-700 dark:text-cyan-400 mt-0.5">
                {metrics.activeStages}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 px-3.5 py-2.5">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Belum Dimulai</p>
              <p className="text-base font-bold font-mono tabular-nums text-slate-600 dark:text-slate-300 mt-0.5">
                {metrics.notStartedStages}
              </p>
            </div>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Persentase progres hanya bertambah ketika dosen pembimbing menyetujui bab terkait. Dokumen yang ditolak atau berstatus perlu revisi tidak dihitung sebagai selesai.
          </p>
        </div>
      </div>

      {/* B. Progress Per Bab (BAB I–V) + C. Riwayat Bimbingan Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4 border-t border-slate-100 dark:border-slate-800">
        {/* B. Progress Per Bab */}
        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Status Per Bab (BAB I–V)
            </h3>
            <span className="text-[11px] font-mono tabular-nums text-slate-500">
              {metrics.completedStages}/5 Disetujui
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
            {chapterRows.map((ch) => (
              <div key={ch.num} className="p-3.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {ch.label === 'Disetujui' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : ch.label === 'Perlu Revisi' ? (
                      <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    ) : ch.label === 'Menunggu Review' ? (
                      <Clock className="w-4 h-4 text-blue-700 dark:text-cyan-400 shrink-0" />
                    ) : ch.label === 'Sedang Dikerjakan' ? (
                      <FileText className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {ch.title}
                    </span>
                  </div>
                  <span
                    className={cn(
                      'text-[11px] font-semibold whitespace-nowrap shrink-0',
                      getChapterStatusClasses(ch.label)
                    )}
                  >
                    {ch.label}
                  </span>
                </div>

                {(ch.attachedDoc || ch.submittedAt || ch.revisionCount > 0) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 pl-6 text-[11px] text-slate-500 dark:text-slate-400">
                    {ch.attachedDoc && (
                      <span className="truncate max-w-[200px]" title={ch.attachedDoc.file_name}>
                        Dok: {ch.attachedDoc.file_name}
                      </span>
                    )}
                    {ch.submittedAt && (
                      <span className="font-mono tabular-nums">
                        {formatDate(ch.approvedAt || ch.submittedAt)}
                      </span>
                    )}
                    {ch.revisionCount > 0 && (
                      <span className="font-mono tabular-nums">
                        Revisi: {ch.revisionCount}x
                      </span>
                    )}
                  </div>
                )}

                {ch.feedback && (
                  <p className="pl-6 text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                    Catatan dosen: {ch.feedback}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* C. Riwayat Bimbingan Timeline */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-slate-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Riwayat Bimbingan &amp; Review Terbaru
              </h3>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('guidance')}
              className="text-xs font-medium text-blue-700 dark:text-cyan-400 hover:underline"
            >
              Kelola Bimbingan ({metrics.completedSessions} Selesai)
            </button>
          </div>

          {timelineEntries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 px-4 py-10 text-center space-y-1">
              <MessageSquareText className="w-5 h-5 text-slate-400 mx-auto" />
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Belum ada riwayat bimbingan atau pemeriksaan bab
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Ajukan jadwal bimbingan atau unggah BAB I untuk memulai pencatatan riwayat.
              </p>
            </div>
          ) : (
            <ol className="relative space-y-3 pl-5 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200 dark:before:bg-slate-800">
              {timelineEntries.map((item) => (
                <li key={item.id} className="relative">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute -left-5 top-2.5 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-slate-900',
                      item.statusTone === 'done'
                        ? 'bg-emerald-600'
                        : item.statusTone === 'warn'
                          ? 'bg-amber-500'
                          : item.statusTone === 'error'
                            ? 'bg-rose-600'
                            : 'bg-blue-700 dark:bg-cyan-400'
                    )}
                  />
                  <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30 p-3.5 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {item.chapterLabel}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-slate-600 dark:text-slate-300 truncate">
                          {item.lecturerName}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {item.kind === 'session' ? 'Sesi Bimbingan' : 'Review Dokumen'}
                        </span>
                      </div>
                      <span
                        className={cn(
                          'text-[11px] font-semibold whitespace-nowrap shrink-0',
                          item.statusTone === 'done'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : item.statusTone === 'warn'
                              ? 'text-amber-700 dark:text-amber-400'
                              : item.statusTone === 'error'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-blue-700 dark:text-cyan-400'
                        )}
                      >
                        {item.statusLabel}
                      </span>
                    </div>

                    <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {formatDateTime(item.timestamp)}
                    </p>

                    {item.documentTitle && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">Dokumen: {item.documentTitle}</span>
                      </p>
                    )}

                    {item.notes && (
                      <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                        {item.notes}
                      </p>
                    )}

                    {item.revisions.length > 0 && (
                      <div className="pt-1.5 mt-1 border-t border-slate-200/70 dark:border-slate-800 space-y-1">
                        <p className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                          Riwayat Revisi ({item.revisions.length})
                        </p>
                        {item.revisions.slice(0, 3).map((rev, idx) => (
                          <p key={idx} className="text-[11px] text-slate-600 dark:text-slate-400">
                            {rev.date ? `${formatDate(rev.date)} — ` : ''}
                            {rev.note}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}
