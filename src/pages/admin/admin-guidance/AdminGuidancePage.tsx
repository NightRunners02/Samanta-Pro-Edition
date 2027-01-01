import { useEffect, useState } from 'react';
import { DataTable, type ColumnDef } from '../../../components/ui/DataTable';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { supabase } from '../../../lib/supabase';
import { formatDate } from '../../../lib/utils';
import type { SupervisionSession } from '../../../types/database';

export function AdminGuidancePage() {
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState<SupervisionSession[]>([]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const { data } = await supabase
        .from('supervision_sessions')
        .select('*, student:profiles!supervision_sessions_student_id_fkey(*), lecturer:profiles!supervision_sessions_lecturer_id_fkey(*)')
        .order('scheduled_date', { ascending: false });
      setSessions((data || []) as SupervisionSession[]);
      setLoading(false);
    };
    load();
  }, []);

  const columns: ColumnDef<SupervisionSession>[] = [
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
      key: 'lecturer',
      header: 'Dosen Pembimbing',
      render: (r) => <span>{r.lecturer?.full_name}</span>,
    },
    {
      key: 'topic',
      header: 'Bab & Topik',
      render: (r) => <span>Bab {r.chapter_number || '—'} · {r.topic}</span>,
    },
    {
      key: 'date',
      header: 'Tanggal',
      render: (r) => <span className="font-mono tabular-nums">{formatDate(r.scheduled_date)}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Monitoring Bimbingan</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Rekap seluruh aktivitas sesi bimbingan tugas akhir mahasiswa dan dosen pembimbing.
        </p>
      </div>
      <DataTable
        data={sessions}
        columns={columns}
        keyField={(r) => r.id}
        loading={loading}
        searchPlaceholder="Cari mahasiswa, dosen, atau topik..."
        searchFilter={(r, q) =>
          (r.student?.full_name || '').toLowerCase().includes(q) ||
          (r.lecturer?.full_name || '').toLowerCase().includes(q) ||
          r.topic.toLowerCase().includes(q)
        }
      />
    </div>
  );
}
