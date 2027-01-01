import { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { EmptyState } from '../../../components/ui/EmptyState';
import { TableSkeleton } from '../../../components/ui/Skeleton';
import { useAuth } from '../../../contexts/AuthContext';
import { supabase } from '../../../lib/supabase';
import { getLetterGrade } from '../../../lib/utils';
import type {
  ExamScore,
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

export function ExamScoresPage() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [thesis, setThesis] = useState<ThesisSubmission | null>(null);
  const [scores, setScores] = useState<ExamScore[]>([]);
  const [examiners, setExaminers] = useState<ExaminerAssignment[]>([]);

  const loadData = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);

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
      const [{ data: scoreData }, { data: exData }] = await Promise.all([
        supabase
          .from('exam_scores')
          .select('*, examiner:profiles!exam_scores_examiner_id_fkey(*)')
          .eq('thesis_id', currentThesis.id),
        supabase
          .from('examiner_assignments')
          .select('*, lecturer:profiles!examiner_assignments_lecturer_id_fkey(*)')
          .eq('thesis_id', currentThesis.id)
          .in('examiner_role', ['chair', 'examiner_1', 'examiner_2']),
      ]);
      setScores((scoreData || []) as ExamScore[]);
      setExaminers((exData || []) as ExaminerAssignment[]);
    }
    setLoading(false);
  }, [profile?.id]);

  useEffect(() => {
    loadData();
    if (!profile?.id) return;
    const channel = supabase
      .channel(`student_exam_scores_${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_scores' }, loadData)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData, profile?.id]);

  if (loading) return <TableSkeleton rows={5} columns={4} />;

  if (!thesis || scores.length === 0) {
    return (
      <EmptyState
        icon={ClipboardCheck}
        title="Penilaian Ujian Belum Tersedia"
        description="Nilai evaluasi dari dewan dosen penguji akan ditampilkan di sini setelah Ujian Tugas Akhir selesai dinilai."
      />
    );
  }

  const finalAverage =
    Math.round((scores.reduce((acc, s) => acc + Number(s.weighted_total), 0) / scores.length) * 100) / 100;
  const passed = finalAverage >= 60;

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Penilaian Ujian Tugas Akhir</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Penilaian akademik resmi diberikan oleh Dewan Dosen Penguji berdasarkan rubrik penilaian program studi.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 flex items-center gap-4">
          <div>
            <p className="text-[11px] text-slate-500">Nilai Akhir Rata-Rata</p>
            <p className="text-xl font-bold font-mono tabular-nums text-blue-700 dark:text-cyan-400">
              {finalAverage} ({getLetterGrade(finalAverage)})
            </p>
          </div>
          <span
            className={`text-xs font-semibold ${
              passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {passed ? 'Lulus Ujian' : 'Perlu Mengulang / Revisi'}
          </span>
        </div>
      </div>

      <div className="space-y-4">
        {scores.map((sc) => {
          const assignment = examiners.find((ex) => ex.lecturer_id === sc.examiner_id);
          return (
            <div
              key={sc.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-mono text-blue-700 dark:text-cyan-400 font-semibold">
                    {assignment ? getExaminerRoleLabel(assignment.examiner_role) : 'Dosen Penguji'}
                  </p>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {sc.examiner?.full_name || 'Dosen Penguji'}
                  </h2>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Skor Terbobot</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {sc.weighted_total} ({getLetterGrade(Number(sc.weighted_total))})
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                {[
                  { label: 'Presentasi', val: sc.presentation_score },
                  { label: 'Substansi', val: sc.substance_score },
                  { label: 'Metodologi', val: sc.methodology_score },
                  { label: 'Hasil', val: sc.results_score },
                  { label: 'Penguasaan', val: sc.mastery_score },
                  { label: 'Revisi', val: sc.revision_score },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3"
                  >
                    <p className="text-[11px] text-slate-500">{item.label}</p>
                    <p className="font-mono font-semibold text-sm tabular-nums mt-0.5">{item.val}</p>
                  </div>
                ))}
              </div>

              {(sc.evaluation_notes || sc.revision_notes) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
                  {sc.evaluation_notes && (
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3">
                      <p className="font-semibold text-slate-700 dark:text-slate-300">Catatan Evaluasi:</p>
                      <p className="text-slate-600 dark:text-slate-400 mt-0.5">{sc.evaluation_notes}</p>
                    </div>
                  )}
                  {sc.revision_notes && (
                    <div className="rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/60 p-3">
                      <p className="font-semibold text-amber-900 dark:text-amber-200">Catatan Revisi Penguji:</p>
                      <p className="text-amber-800 dark:text-amber-300 mt-0.5">{sc.revision_notes}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
