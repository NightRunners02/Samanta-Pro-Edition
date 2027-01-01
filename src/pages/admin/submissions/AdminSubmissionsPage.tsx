import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, XCircle } from 'lucide-react';
import { DataTable, type ColumnDef } from '../../../components/ui/DataTable';
import { Modal } from '../../../components/ui/Modal';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import { ensureInitialDecreeIfEligible } from '../../../lib/decreeService';
import { logActivity, sendNotification, supabase } from '../../../lib/supabase';
import { formatDateTime } from '../../../lib/utils';
import type { ThesisStatus, ThesisSubmission } from '../../../types/database';

export function AdminSubmissionsPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<ThesisSubmission[]>([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [active, setActive] = useState<ThesisSubmission | null>(null);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    let q = supabase
      .from('thesis_submissions')
      .select('*, student:profiles!thesis_submissions_student_id_fkey(*), program:programs(*)')
      .order('created_at', { ascending: false });

    if (profile?.role_code === 'program_admin' && profile.program_id) {
      q = q.eq('program_id', profile.program_id);
    }

    const { data } = await q;
    setRows((data || []) as ThesisSubmission[]);
    setLoading(false);
  }, [profile]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleDecision = async (status: ThesisStatus) => {
    if (!profile || !active) return;
    setSaving(true);
    const { error } = await supabase
      .from('thesis_submissions')
      .update({
        status,
        reviewer_notes: notes.trim() || null,
        reviewed_by: profile.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', active.id);

    setSaving(false);
    if (error) {
      showToast('Gagal menyimpan review judul', 'error', error.message);
      return;
    }

    await sendNotification({
      userId: active.student_id,
      title: `Pengajuan Judul: ${status.replace(/_/g, ' ').toUpperCase()}`,
      message: notes.trim() || `Pengajuan judul "${active.title}" telah ditinjau oleh Prodi.`,
      category: 'submission',
      entityType: 'thesis_submissions',
      entityId: active.id,
    });
    await logActivity(`admin_title_${status}`, 'thesis_submissions', active.id, { notes });

    if (status === 'approved') {
      await ensureInitialDecreeIfEligible({
        thesisId: active.id,
        decreeType: 'sk_pembimbing',
        actorProfileId: profile.id,
        isAdminAction: true,
      });
    }

    setActive(null);
    setNotes('');
    showToast('Status pengajuan judul diperbarui', 'success');
    loadData();
  };

  const filtered = statusFilter === 'all' ? rows : rows.filter((r) => r.status === statusFilter);

  const columns: ColumnDef<ThesisSubmission>[] = [
    {
      key: 'student',
      header: 'Mahasiswa',
      sortValue: (r) => r.student?.full_name || '',
      render: (r) => (
        <div>
          <p className="font-medium">{r.student?.full_name}</p>
          <p className="text-[11px] font-mono text-slate-500">{r.student?.nim_nip} · {r.program?.name}</p>
        </div>
      ),
    },
    {
      key: 'title',
      header: 'Judul & Bidang',
      render: (r) => (
        <div className="max-w-md">
          <p className="font-medium line-clamp-2">{r.title}</p>
          <p className="text-[11px] text-slate-500">{r.research_field}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'submitted',
      header: 'Tanggal',
      render: (r) => <span className="font-mono text-slate-500">{formatDateTime(r.submitted_at || r.created_at)}</span>,
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={() => {
            setActive(r);
            setNotes(r.reviewer_notes || '');
          }}
          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 hover:bg-blue-800 text-white"
        >
          <Eye className="w-3.5 h-3.5" />
          Review
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Pengajuan Judul Tugas Akhir</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Periksa kelayakan judul, latar belakang, metodologi, serta tentukan persetujuan atau revisi.
        </p>
      </div>

      <DataTable
        data={filtered}
        columns={columns}
        keyField={(r) => r.id}
        loading={loading}
        searchPlaceholder="Cari judul, nama, atau NIM..."
        searchFilter={(r, q) =>
          r.title.toLowerCase().includes(q) ||
          (r.student?.full_name || '').toLowerCase().includes(q) ||
          (r.student?.nim_nip || '').toLowerCase().includes(q)
        }
        toolbarExtra={
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900"
          >
            <option value="all">Semua Status</option>
            <option value="submitted">Submitted</option>
            <option value="under_review">Under Review</option>
            <option value="approved">Approved</option>
            <option value="revision_required">Revision Required</option>
            <option value="rejected">Rejected</option>
          </select>
        }
      />

      <Modal
        open={Boolean(active)}
        onClose={() => setActive(null)}
        title="Review Pengajuan Judul TA"
        subtitle={active ? `${active.student?.full_name} (${active.student?.nim_nip || '—'})` : ''}
        maxWidth="lg"
      >
        {active && (
          <div className="space-y-4 text-xs">
            <div>
              <p className="text-slate-500 font-medium">Judul Diajukan</p>
              <p className="text-sm font-semibold mt-0.5">{active.title}</p>
            </div>
            <div>
              <p className="text-slate-500 font-medium">Latar Belakang</p>
              <p className="mt-0.5 leading-relaxed">{active.background}</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <p className="text-slate-500 font-medium">Rumusan Masalah</p>
                <p className="mt-0.5">{active.problem_statement}</p>
              </div>
              <div>
                <p className="text-slate-500 font-medium">Metode Penelitian</p>
                <p className="mt-0.5">{active.research_methodology}</p>
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Catatan Verifikasi Prodi</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleDecision('rejected')}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50"
              >
                <XCircle className="w-3.5 h-3.5" />
                Tolak
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleDecision('revision_required')}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50"
              >
                <AlertCircle className="w-3.5 h-3.5" />
                Minta Revisi
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleDecision('under_review')}
                className="px-3 py-2 rounded-lg border border-blue-200 text-blue-700 hover:bg-blue-50"
              >
                Tandai Under Review
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleDecision('approved')}
                className="inline-flex items-center gap-1 px-4 py-2 font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Approve Judul
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
