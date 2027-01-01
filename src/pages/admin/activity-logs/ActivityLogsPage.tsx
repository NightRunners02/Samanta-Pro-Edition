import { useEffect, useState } from 'react';
import { DataTable, type ColumnDef } from '../../../components/ui/DataTable';
import { supabase } from '../../../lib/supabase';
import { formatDateTime } from '../../../lib/utils';
import type { ActivityLog } from '../../../types/database';

export function ActivityLogsPage() {
  const [loading, setLoading] = useState(true);
  const [logs, setLogs] = useState<ActivityLog[]>([]);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const { data } = await supabase
        .from('activity_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      setLogs((data || []) as ActivityLog[]);
      setLoading(false);
    };
    load();
  }, []);

  const columns: ColumnDef<ActivityLog>[] = [
    {
      key: 'time',
      header: 'Timestamp',
      sortValue: (r) => r.created_at,
      render: (r) => <span className="font-mono text-xs tabular-nums">{formatDateTime(r.created_at)}</span>,
    },
    {
      key: 'actor',
      header: 'Aktor',
      render: (r) => (
        <div>
          <p className="font-medium">{r.actor_name}</p>
          <p className="text-[11px] text-slate-500">{r.actor_role}</p>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Aksi',
      render: (r) => <span className="font-mono text-xs font-medium">{r.action}</span>,
    },
    {
      key: 'entity',
      header: 'Entitas',
      render: (r) => <span className="font-mono text-xs text-slate-500">{r.entity}</span>,
    },
    {
      key: 'meta',
      header: 'Metadata',
      render: (r) => (
        <span className="font-mono text-[11px] text-slate-500 max-w-xs block truncate">
          {JSON.stringify(r.metadata)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Activity Logs</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Jejak audit permanen seluruh aktivitas pengguna (tidak dapat diubah oleh pengguna biasa).
        </p>
      </div>
      <DataTable
        data={logs}
        columns={columns}
        keyField={(r) => r.id}
        loading={loading}
        searchPlaceholder="Cari aktor, aksi, atau entitas..."
        searchFilter={(r, q) =>
          r.actor_name.toLowerCase().includes(q) ||
          r.action.toLowerCase().includes(q) ||
          r.entity.toLowerCase().includes(q)
        }
      />
    </div>
  );
}
