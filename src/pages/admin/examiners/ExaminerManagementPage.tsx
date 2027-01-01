import { useCallback, useEffect, useState } from 'react';
import { FileBadge2, RefreshCw } from 'lucide-react';
import { DecreeIssuanceModal } from '../../../components/admin/DecreeIssuanceModal';
import { DataTable, type ColumnDef } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { supabase } from '../../../lib/supabase';
import { formatDate } from '../../../lib/utils';
import type {
  ExamSchedule,
  ExaminerAssignment,
  OfficialDecree,
  Profile,
  ThesisSubmission,
} from '../../../types/database';

export function ExaminerManagementPage() {
  const [loading, setLoading] = useState(true);
  const [assignments, setAssignments] = useState<Array<ExaminerAssignment & { schedule?: ExamSchedule; thesis?: ThesisSubmission & { student?: Profile } }>>([]);
  const [decrees, setDecrees] = useState<OfficialDecree[]>([]);
  const [decreeModalThesis, setDecreeModalThesis] = useState<ThesisSubmission | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [{ data }, { data: decData }] = await Promise.all([
      supabase
        .from('examiner_assignments')
        .select('*, lecturer:profiles!examiner_assignments_lecturer_id_fkey(*), schedule:exam_schedules(*), thesis:thesis_submissions(*, student:profiles!thesis_submissions_student_id_fkey(*, program:programs(*, department:departments(*)), department:departments(*)), program:programs(*, department:departments(*)))')
        .order('created_at', { ascending: false }),
      supabase
        .from('official_decrees')
        .select('*')
        .eq('decree_type', 'sk_penguji')
        .order('version_number', { ascending: false }),
    ]);
    setAssignments((data || []) as typeof assignments);
    setDecrees((decData || []) as OfficialDecree[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const columns: ColumnDef<(typeof assignments)[number]>[] = [
    {
      key: 'lecturer',
      header: 'Dosen Penguji',
      render: (r) => <span className="font-medium">{r.lecturer?.full_name}</span>,
    },
    {
      key: 'role',
      header: 'Peran',
      render: (r) => (
        <span>
          {r.examiner_role === 'examiner_1'
            ? 'Penguji 1'
            : r.examiner_role === 'examiner_2'
              ? 'Penguji 2'
              : 'Penguji'}
        </span>
      ),
    },
    {
      key: 'student',
      header: 'Mahasiswa Diuji',
      render: (r) => <span>{r.thesis?.student?.full_name}</span>,
    },
    {
      key: 'date',
      header: 'Jadwal',
      render: (r) => (
        <span className="font-mono">
          {formatDate(r.schedule?.exam_date)} (Ujian TA)
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status Persetujuan',
      render: (r) => <StatusBadge status={r.approval_status} />,
    },
    {
      key: 'decree',
      header: 'SK Penguji',
      render: (r) => {
        if (r.schedule?.exam_type !== 'defense') {
          return <span className="text-[11px] text-slate-400">Non-Ujian TA</span>;
        }
        const latest = decrees.find((d) => d.thesis_id === r.thesis_id && d.is_latest);
        if (!latest) {
          return <span className="text-[11px] text-slate-400">Belum Diterbitkan</span>;
        }
        return (
          <div className="space-y-0.5">
            <span className="font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              {latest.letter_number}
            </span>
            {latest.needs_reissue && (
              <p className="text-[10px] text-amber-700 dark:text-amber-400 flex items-center gap-1">
                <RefreshCw className="w-3 h-3" />
                Perlu Terbit Ulang
              </p>
            )}
          </div>
        );
      },
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => {
        if (r.schedule?.exam_type !== 'defense' || !r.thesis) return null;
        const latest = decrees.find((d) => d.thesis_id === r.thesis_id && d.is_latest);
        return (
          <button
            type="button"
            onClick={() => setDecreeModalThesis(r.thesis || null)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <FileBadge2 className="w-3.5 h-3.5 text-blue-600" />
            {latest?.needs_reissue ? 'Terbitkan Ulang SK' : latest ? 'Kelola SK' : 'Terbitkan SK'}
          </button>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Examiner Management</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Rekap penugasan dewan penguji serta penerbitan SK Penguji Ujian Tugas Akhir.
        </p>
      </div>
      <DataTable data={assignments} columns={columns} keyField={(r) => r.id} loading={loading} />
      <DecreeIssuanceModal
        open={Boolean(decreeModalThesis)}
        onClose={() => setDecreeModalThesis(null)}
        thesis={decreeModalThesis}
        decreeType="sk_penguji"
        existingDecrees={decreeModalThesis ? decrees.filter((d) => d.thesis_id === decreeModalThesis.id) : []}
        onIssued={load}
      />
    </div>
  );
}
