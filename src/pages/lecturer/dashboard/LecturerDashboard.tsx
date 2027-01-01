import { useCallback, useEffect, useState } from 'react';
import {
  BookCheck,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  MessageSquareText,
  Users,
} from 'lucide-react';
import { CardGridSkeleton } from '../../../components/ui/Skeleton';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useAuth } from '../../../contexts/AuthContext';
import { syncCompletedExamSchedules } from '../../../lib/decreeService';
import { supabase } from '../../../lib/supabase';
import {
  CHAPTER_TITLES,
  REVISION_STATUS_LABELS,
  computeEffectiveExamStatus,
  formatDate,
  formatDateTime,
  isChapterConfirmed,
} from '../../../lib/utils';
import type {
  ExamScore,
  ExaminerAssignment,
  SupervisionSession,
  ThesisProgress,
  ThesisRevision,
  ThesisSupervisor,
} from '../../../types/database';

type AssignedExamItem = ExaminerAssignment & {
  schedule?: {
    exam_date: string;
    start_time: string;
    end_time?: string;
    room_name: string;
    exam_type: string;
    status: string;
  };
  thesis?: { id: string; title: string; student?: { full_name: string; nim_nip: string } };
};

export function LecturerDashboard({ onNavigate }: { onNavigate: (pageId: string) => void }) {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [supervisees, setSupervisees] = useState<ThesisSupervisor[]>([]);
  const [sessions, setSessions] = useState<SupervisionSession[]>([]);
  const [chapters, setChapters] = useState<ThesisProgress[]>([]);
  const [exams, setExams] = useState<AssignedExamItem[]>([]);
  const [myScores, setMyScores] = useState<ExamScore[]>([]);
  const [revisions, setRevisions] = useState<Array<ThesisRevision & { thesis?: { title: string; student?: { full_name: string; nim_nip: string } } }>>([]);

  const isExaminer = profile?.role_code === 'examiner';

  const loadData = useCallback(
    async (withLoader = true) => {
      if (!profile?.id) return;
      if (withLoader) setLoading(true);

      if (profile.role_code === 'examiner') {
        await syncCompletedExamSchedules();
        const [{ data: exData }, { data: scData }] = await Promise.all([
          supabase
            .from('examiner_assignments')
            .select(
              '*, schedule:exam_schedules(*), thesis:thesis_submissions(id, title, student:profiles!thesis_submissions_student_id_fkey(full_name, nim_nip))'
            )
            .eq('lecturer_id', profile.id)
            .in('examiner_role', ['examiner_1', 'examiner_2', 'chair']),
          supabase.from('exam_scores').select('*').eq('examiner_id', profile.id),
        ]);

        const examRows = ((exData || []) as AssignedExamItem[]).map((row) => ({
          ...row,
          schedule: row.schedule
            ? { ...row.schedule, status: computeEffectiveExamStatus(row.schedule) }
            : undefined,
        }));
        setExams(examRows);
        setMyScores((scData || []) as ExamScore[]);

        const thesisIds = Array.from(new Set(examRows.map((e) => e.thesis_id)));
        if (thesisIds.length > 0) {
          const { data: revData } = await supabase
            .from('thesis_revisions')
            .select('*, thesis:thesis_submissions(title, student:profiles!thesis_submissions_student_id_fkey(full_name, nim_nip))')
            .in('thesis_id', thesisIds);
          setRevisions((revData || []) as typeof revisions);
        } else {
          setRevisions([]);
        }
      } else {
        const [{ data: supData }, { data: sessData }] = await Promise.all([
          supabase
            .from('thesis_supervisors')
            .select('*, student:profiles!thesis_supervisors_student_id_fkey(*), thesis:thesis_submissions(*)')
            .eq('lecturer_id', profile.id)
            .eq('status', 'active'),
          supabase
            .from('supervision_sessions')
            .select('*, student:profiles!supervision_sessions_student_id_fkey(*)')
            .eq('lecturer_id', profile.id)
            .order('created_at', { ascending: false }),
        ]);

        const supList = (supData || []) as ThesisSupervisor[];
        setSupervisees(supList);
        setSessions((sessData || []) as SupervisionSession[]);

        const thesisIds = Array.from(new Set(supList.map((s) => s.thesis_id)));
        if (thesisIds.length > 0) {
          const { data: chapData } = await supabase
            .from('thesis_progress')
            .select('*, student:profiles!thesis_progress_student_id_fkey(*)')
            .in('thesis_id', thesisIds)
            .order('updated_at', { ascending: false });
          setChapters((chapData || []) as ThesisProgress[]);
        } else {
          setChapters([]);
        }
      }

      if (withLoader) setLoading(false);
    },
    [profile?.id, profile?.role_code]
  );

  useEffect(() => {
    loadData();
    if (!profile?.id) return;

    const channel = supabase
      .channel(`lecturer_dashboard_${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'supervision_sessions' }, () => loadData(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thesis_supervisors' }, () => loadData(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thesis_progress' }, () => loadData(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'examiner_assignments' }, () => loadData(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_scores' }, () => loadData(false))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thesis_revisions' }, () => loadData(false))
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData, profile?.id]);

  if (loading) return <CardGridSkeleton count={4} />;

  if (isExaminer) {
    const upcomingExams = exams.filter(
      (e) =>
        e.schedule &&
        ['scheduled', 'rescheduled', 'ongoing'].includes(computeEffectiveExamStatus(e.schedule))
    );
    const scoredScheduleIds = new Set(myScores.map((s) => s.schedule_id));
    const pendingScores = exams.filter((e) => !scoredScheduleIds.has(e.schedule_id));
    const pendingRevisions = revisions.filter((r) =>
      ['submitted', 'under_review'].includes(r.status)
    );

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Dashboard Dosen Penguji — {profile?.full_name}</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Pantau jadwal Ujian Tugas Akhir, input penilaian rubrik akademik, dan verifikasi revisi pasca-ujian.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('examiner-schedule')}
            className="text-left p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400 transition-colors space-y-1"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Mahasiswa Diuji</span>
              <Users className="w-4 h-4 text-blue-600" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums">{exams.length}</p>
            <p className="text-[11px] text-slate-500">Total penugasan penguji</p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('examiner-schedule')}
            className="text-left p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400 transition-colors space-y-1"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Jadwal Ujian Aktif</span>
              <CalendarClock className="w-4 h-4 text-cyan-600" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums">{upcomingExams.length}</p>
            <p className="text-[11px] text-slate-500">Ujian TA terjadwal</p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('examiner-schedule')}
            className="text-left p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400 transition-colors space-y-1"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Menunggu Penilaian</span>
              <ClipboardCheck className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums">{pendingScores.length}</p>
            <p className="text-[11px] text-slate-500">Belum diinput nilai</p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('examiner-schedule')}
            className="text-left p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400 transition-colors space-y-1"
          >
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Revisi Masuk</span>
              <FileCheck2 className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums">{pendingRevisions.length}</p>
            <p className="text-[11px] text-slate-500">Menunggu verifikasi penguji</p>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Jadwal Ujian Tugas Akhir</h2>
              <button
                type="button"
                onClick={() => onNavigate('examiner-schedule')}
                className="text-xs text-blue-700 dark:text-cyan-400 hover:underline"
              >
                Buka Ujian & Penilaian
              </button>
            </div>
            {upcomingExams.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">Belum ada jadwal ujian mendatang.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {upcomingExams.slice(0, 5).map((ex) => (
                  <div key={ex.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{ex.thesis?.student?.full_name}</p>
                      <p className="text-slate-500 truncate">{ex.thesis?.title}</p>
                      <p className="text-[11px] font-mono text-slate-400 flex items-center gap-1 mt-0.5">
                        <CalendarClock className="w-3 h-3" />
                        {formatDate(ex.schedule?.exam_date)} · {ex.schedule?.start_time.slice(0, 5)} · {ex.schedule?.room_name}
                      </p>
                    </div>
                    <span className="text-[11px] font-medium text-blue-700 dark:text-cyan-400 shrink-0">
                      {ex.examiner_role === 'examiner_1'
                        ? 'Penguji 1'
                        : ex.examiner_role === 'examiner_2'
                          ? 'Penguji 2'
                          : 'Penguji'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Dokumen Revisi Pasca-Ujian</h2>
              <button
                type="button"
                onClick={() => onNavigate('examiner-schedule')}
                className="text-xs text-blue-700 dark:text-cyan-400 hover:underline"
              >
                Verifikasi Revisi
              </button>
            </div>
            {revisions.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-500">Belum ada pengajuan revisi dari mahasiswa.</p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {revisions.slice(0, 5).map((rev) => (
                  <div key={rev.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium truncate">{rev.thesis?.student?.full_name}</p>
                      <p className="text-slate-500 truncate">{rev.thesis?.title}</p>
                      <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                        Dikirim {formatDateTime(rev.submitted_at)}
                      </p>
                    </div>
                    <StatusBadge
                      status={rev.status}
                      customLabel={REVISION_STATUS_LABELS[rev.status] || rev.status}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Supervisor Dashboard (strictly Pembimbingan, ZERO scoring widgets)
  const pendingSessions = sessions.filter((s) => s.status === 'requested');
  const waitingReviewChapters = chapters.filter((c) =>
    ['waiting_review', 'submitted', 'waiting_confirmation'].includes(c.status)
  );
  const confirmedChaptersCount = chapters.filter((c) => isChapterConfirmed(c.status)).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Dashboard Dosen Pembimbing — {profile?.full_name}</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Ringkasan mahasiswa bimbingan, permintaan konsultasi, pemeriksaan progres bab, dan konfirmasi bertahap BAB I–V.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('supervisees')}
          className="text-left p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400 transition-colors space-y-1"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Mahasiswa Bimbingan</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums">
            {supervisees.length} / {profile?.max_supervisee_quota || 10}
          </p>
          <p className="text-[11px] text-slate-500">Kuota bimbingan aktif</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('guidance-management')}
          className="text-left p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400 transition-colors space-y-1"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Permintaan Bimbingan</span>
            <MessageSquareText className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums">{pendingSessions.length}</p>
          <p className="text-[11px] text-slate-500">Menunggu persetujuan jadwal</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('chapter-review')}
          className="text-left p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400 transition-colors space-y-1"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Bab Perlu Pemeriksaan</span>
            <BookCheck className="w-4 h-4 text-cyan-600" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums">{waitingReviewChapters.length}</p>
          <p className="text-[11px] text-slate-500">Dokumen bab menunggu review</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('chapter-review')}
          className="text-left p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400 transition-colors space-y-1"
        >
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>Bab Dikonfirmasi</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums">{confirmedChaptersCount}</p>
          <p className="text-[11px] text-slate-500">Total bab telah disetujui</p>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Permintaan Bimbingan Terbaru</h2>
            <button
              type="button"
              onClick={() => onNavigate('guidance-management')}
              className="text-xs text-blue-700 dark:text-cyan-400 hover:underline"
            >
              Kelola Semua
            </button>
          </div>
          {sessions.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">Belum ada sesi bimbingan.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {sessions.slice(0, 5).map((s) => (
                <div key={s.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{s.student?.full_name} — Bab {s.chapter_number}</p>
                    <p className="text-slate-500 truncate">{s.topic}</p>
                    <p className="text-[11px] font-mono text-slate-400">
                      {formatDate(s.scheduled_date)} · {s.scheduled_time.slice(0, 5)}
                    </p>
                  </div>
                  <StatusBadge status={s.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Dokumen Bab Menunggu Pemeriksaan</h2>
            <button
              type="button"
              onClick={() => onNavigate('chapter-review')}
              className="text-xs text-blue-700 dark:text-cyan-400 hover:underline"
            >
              Buka Pemeriksaan Bab
            </button>
          </div>
          {waitingReviewChapters.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">Semua dokumen bab yang masuk telah diperiksa.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {waitingReviewChapters.slice(0, 5).map((ch) => (
                <div key={ch.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium truncate">
                      {(ch as ThesisProgress & { student?: { full_name?: string } }).student?.full_name || 'Mahasiswa'}
                    </p>
                    <p className="text-slate-500 truncate">
                      {CHAPTER_TITLES[ch.chapter_number] || ch.chapter_title}
                    </p>
                    <p className="text-[11px] font-mono text-slate-400 mt-0.5">
                      Diunggah {formatDateTime(ch.submitted_at)}
                    </p>
                  </div>
                  <StatusBadge status={ch.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
