import { useCallback, useEffect, useState } from 'react';
import { CalendarClock, ExternalLink, Users } from 'lucide-react';
import { EmptyState } from '../../../components/ui/EmptyState';
import { TableSkeleton } from '../../../components/ui/Skeleton';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useAuth } from '../../../contexts/AuthContext';
import { syncCompletedExamSchedules } from '../../../lib/decreeService';
import { supabase } from '../../../lib/supabase';
import { computeEffectiveExamStatus, formatDate } from '../../../lib/utils';
import type {
  ExamSchedule,
  ExaminerAssignment,
  ThesisSubmission,
} from '../../../types/database';

function getExaminerRoleLabel(role: string): string {
  switch (role) {
    case 'examiner_1':
      return 'Penguji 1';
    case 'examiner_2':
      return 'Penguji 2';
    case 'chair':
      return 'Penguji';
    default:
      return 'Penguji';
  }
}

export function ExamSchedulePage() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [thesis, setThesis] = useState<ThesisSubmission | null>(null);
  const [schedule, setSchedule] = useState<ExamSchedule | null>(null);
  const [examiners, setExaminers] = useState<ExaminerAssignment[]>([]);

  const loadData = useCallback(async (opts?: { silent?: boolean }) => {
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
      const { data: schedData } = await supabase
        .from('exam_schedules')
        .select('*')
        .eq('thesis_id', currentThesis.id)
        .eq('exam_type', 'defense')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const rawSched = (schedData as ExamSchedule) || null;
      const sched = rawSched
        ? { ...rawSched, status: computeEffectiveExamStatus(rawSched) }
        : null;
      setSchedule(sched);

      if (sched) {
        const { data: exData } = await supabase
          .from('examiner_assignments')
          .select('*, lecturer:profiles!examiner_assignments_lecturer_id_fkey(*)')
          .eq('schedule_id', sched.id)
          .in('examiner_role', ['examiner_1', 'examiner_2', 'chair']);
        const filtered = ((exData || []) as ExaminerAssignment[]).filter((ex) =>
          Boolean(ex.lecturer_id && ex.lecturer?.full_name)
        );
        setExaminers(filtered);
      } else {
        setExaminers([]);
      }
    }
    if (!opts?.silent) setLoading(false);
  }, [profile?.id]);

  useEffect(() => {
    loadData();
    if (!profile?.id) return;
    const channel = supabase
      .channel(`student_exam_schedule_${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_schedules', filter: `student_id=eq.${profile.id}` }, () => loadData({ silent: true }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'examiner_assignments' }, () => loadData({ silent: true }))
      .subscribe();

    const timer = window.setInterval(() => {
      loadData({ silent: true });
    }, 30000);
    const onFocus = () => loadData({ silent: true });
    window.addEventListener('focus', onFocus);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      supabase.removeChannel(channel);
    };
  }, [loadData, profile?.id]);

  if (loading) return <TableSkeleton rows={4} columns={3} />;

  if (!thesis || !schedule) {
    return (
      <EmptyState
        icon={CalendarClock}
        title="Jadwal Ujian TA Belum Tersedia"
        description="Jadwal pelaksanaan Ujian Tugas Akhir dan daftar dosen penguji akan tampil di sini setelah ditetapkan oleh Admin Program Studi."
      />
    );
  }

  const effectiveStatus = computeEffectiveExamStatus(schedule);

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Jadwal Ujian Tugas Akhir</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Informasi pelaksanaan ujian, lokasi atau tautan daring, serta dewan dosen penguji Anda.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={effectiveStatus} />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Judul Tugas Akhir</p>
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{thesis.title}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100 dark:border-slate-800 pt-4 text-xs">
          <div>
            <p className="text-slate-500 dark:text-slate-400">Tanggal Ujian</p>
            <p className="font-mono font-semibold text-sm mt-1">{formatDate(schedule.exam_date)}</p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Waktu Pelaksanaan</p>
            <p className="font-mono font-semibold text-sm mt-1 tabular-nums">
              {schedule.start_time.slice(0, 5)} – {schedule.end_time.slice(0, 5)} WIB
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Ruang / Lokasi</p>
            <p className="font-semibold text-sm mt-1">{schedule.room_name}</p>
          </div>
        </div>

        {schedule.meeting_link && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 flex items-center justify-between gap-3 text-xs">
            <div className="min-w-0">
              <p className="text-slate-500">Tautan Ujian Daring</p>
              <p className="font-mono truncate mt-0.5">{schedule.meeting_link}</p>
            </div>
            <a
              href={schedule.meeting_link}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-medium shrink-0"
            >
              <span>Buka Tautan</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        {schedule.notes && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs">
            <p className="font-medium text-slate-700 dark:text-slate-300">Catatan Jadwal:</p>
            <p className="text-slate-600 dark:text-slate-400 mt-0.5">{schedule.notes}</p>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-blue-700 dark:text-cyan-400" />
          <h2 className="text-sm font-semibold">Dewan Dosen Penguji</h2>
        </div>

        {examiners.length === 0 ? (
          <p className="text-xs text-slate-500">Dewan dosen penguji sedang dalam proses penetapan oleh admin.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {examiners.map((ex) => (
              <div
                key={ex.id}
                className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-1 text-xs"
              >
                <p className="font-mono text-[11px] text-blue-700 dark:text-cyan-400 font-semibold">
                  {getExaminerRoleLabel(ex.examiner_role)}
                </p>
                <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {ex.lecturer?.full_name || 'Dosen Penguji'}
                </p>
                {ex.lecturer?.nim_nip && (
                  <p className="text-[11px] font-mono text-slate-500">NIP: {ex.lecturer.nim_nip}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
