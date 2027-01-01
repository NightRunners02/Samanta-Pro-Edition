import { useCallback, useEffect, useState } from 'react';
import { FileBadge2, RefreshCw, UserCog } from 'lucide-react';
import { DecreeIssuanceModal } from '../../../components/admin/DecreeIssuanceModal';
import { DataTable, type ColumnDef } from '../../../components/ui/DataTable';
import { Modal } from '../../../components/ui/Modal';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import { issueOfficialDecree } from '../../../lib/decreeService';
import { logActivity, sendNotification, supabase } from '../../../lib/supabase';
import type {
  OfficialDecree,
  Profile,
  ThesisSubmission,
  ThesisSupervisor,
} from '../../../types/database';

export function SupervisorAssignmentPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [theses, setTheses] = useState<ThesisSubmission[]>([]);
  const [lecturers, setLecturers] = useState<Profile[]>([]);
  const [assignments, setAssignments] = useState<ThesisSupervisor[]>([]);
  const [decrees, setDecrees] = useState<OfficialDecree[]>([]);
  const [loads, setLoads] = useState<Record<string, number>>({});

  const [targetThesis, setTargetThesis] = useState<ThesisSubmission | null>(null);
  const [sup1, setSup1] = useState('');
  const [sup2, setSup2] = useState('');
  const [saving, setSaving] = useState(false);
  const [decreeModalThesis, setDecreeModalThesis] = useState<ThesisSubmission | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [{ data: tData }, { data: lData }, { data: aData }, { data: dData }] = await Promise.all([
      supabase
        .from('thesis_submissions')
        .select('*, student:profiles!thesis_submissions_student_id_fkey(*, program:programs(*, department:departments(*)), department:departments(*)), program:programs(*, department:departments(*))')
        .eq('status', 'approved')
        .order('created_at', { ascending: false }),
      supabase
        .from('profiles')
        .select('*')
        .eq('role_code', 'supervisor')
        .eq('is_active', true)
        .order('full_name'),
      supabase
        .from('thesis_supervisors')
        .select('*, lecturer:profiles!thesis_supervisors_lecturer_id_fkey(*)')
        .eq('status', 'active'),
      supabase
        .from('official_decrees')
        .select('*')
        .eq('decree_type', 'sk_pembimbing')
        .order('version_number', { ascending: false }),
    ]);

    const loadMap: Record<string, number> = {};
    for (const a of (aData || []) as ThesisSupervisor[]) {
      loadMap[a.lecturer_id] = (loadMap[a.lecturer_id] || 0) + 1;
    }

    setTheses((tData || []) as ThesisSubmission[]);
    setLecturers((lData || []) as Profile[]);
    setAssignments((aData || []) as ThesisSupervisor[]);
    setDecrees((dData || []) as OfficialDecree[]);
    setLoads(loadMap);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openAssign = (t: ThesisSubmission) => {
    setTargetThesis(t);
    const existing = assignments.filter((a) => a.thesis_id === t.id);
    const p1 = existing.find((e) => e.supervisor_role === 'primary');
    const p2 = existing.find((e) => e.supervisor_role === 'secondary');
    const validSupervisorIds = new Set(lecturers.map((l) => l.id));
    const proposed1 = t.proposed_supervisor_1 && validSupervisorIds.has(t.proposed_supervisor_1) ? t.proposed_supervisor_1 : '';
    const proposed2 = t.proposed_supervisor_2 && validSupervisorIds.has(t.proposed_supervisor_2) ? t.proposed_supervisor_2 : '';
    setSup1(p1?.lecturer_id || proposed1);
    setSup2(p2?.lecturer_id || proposed2);
  };

  const handleSave = async () => {
    if (!profile || !targetThesis || !sup1) {
      showToast('Pembimbing 1 wajib dipilih', 'warning');
      return;
    }
    if (sup1 === sup2) {
      showToast('Pembimbing 1 dan Pembimbing 2 harus berbeda', 'warning');
      return;
    }

    const l1 = lecturers.find((l) => l.id === sup1);
    if (l1 && (loads[sup1] || 0) >= l1.max_supervisee_quota) {
      const alreadyAssigned = assignments.some((a) => a.thesis_id === targetThesis.id && a.lecturer_id === sup1);
      if (!alreadyAssigned) {
        showToast('Kuota pembimbing penuh', 'error', `${l1.full_name} sudah mencapai batas ${l1.max_supervisee_quota} mahasiswa.`);
        return;
      }
    }

    const existingDecreeList = decrees.filter((d) => d.thesis_id === targetThesis.id);
    const hadPreviousDecree = existingDecreeList.length > 0;

    setSaving(true);
    await supabase.from('thesis_supervisors').delete().eq('thesis_id', targetThesis.id);

    const inserts = [
      {
        thesis_id: targetThesis.id,
        student_id: targetThesis.student_id,
        lecturer_id: sup1,
        supervisor_role: 'primary',
        assigned_by: profile.id,
      },
    ];
    if (sup2) {
      inserts.push({
        thesis_id: targetThesis.id,
        student_id: targetThesis.student_id,
        lecturer_id: sup2,
        supervisor_role: 'secondary',
        assigned_by: profile.id,
      });
    }

    const { error } = await supabase.from('thesis_supervisors').insert(inserts);
    if (error) {
      setSaving(false);
      showToast('Gagal menetapkan pembimbing', 'error', error.message);
      return;
    }

    await sendNotification({
      userId: targetThesis.student_id,
      title: 'Dosen Pembimbing Ditetapkan',
      message: `Pembimbing tugas akhir "${targetThesis.title}" telah ditetapkan oleh Program Studi.`,
      category: 'supervisor',
      entityType: 'thesis_submissions',
      entityId: targetThesis.id,
    });
    await sendNotification({
      userId: sup1,
      title: 'Penugasan Pembimbing 1',
      message: `Anda ditetapkan sebagai Pembimbing 1 untuk ${targetThesis.student?.full_name}.`,
      category: 'supervisor',
    });
    if (sup2) {
      await sendNotification({
        userId: sup2,
        title: 'Penugasan Pembimbing 2',
        message: `Anda ditetapkan sebagai Pembimbing 2 untuk ${targetThesis.student?.full_name}.`,
        category: 'supervisor',
      });
    }
    await logActivity('assign_supervisors', 'thesis_supervisors', targetThesis.id, { sup1, sup2 });

    const savedThesis = targetThesis;
    setTargetThesis(null);

    if (!hadPreviousDecree) {
      const { error: decreeErr } = await issueOfficialDecree({
        thesisId: savedThesis.id,
        decreeType: 'sk_pembimbing',
        actorProfileId: profile.id,
        isAdminAction: true,
        notifyStudent: true,
      });
      setSaving(false);
      if (decreeErr) {
        showToast('Pembimbing disimpan, namun penerbitan SK gagal', 'warning', decreeErr);
      } else {
        showToast('Dosen pembimbing ditetapkan & SK Pembimbing otomatis diterbitkan', 'success');
      }
      await loadData();
    } else {
      setSaving(false);
      showToast(
        'Dosen pembimbing diperbarui',
        'info',
        'Silakan terbitkan ulang SK Pembimbing agar dokumen resmi terbaru tersimpan.'
      );
      await loadData();
      setDecreeModalThesis(savedThesis);
    }
  };

  const columns: ColumnDef<ThesisSubmission>[] = [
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
      key: 'title',
      header: 'Judul Tugas Akhir',
      render: (r) => <p className="max-w-md line-clamp-2">{r.title}</p>,
    },
    {
      key: 'supervisors',
      header: 'Pembimbing Ditetapkan',
      render: (r) => {
        const list = assignments.filter((a) => a.thesis_id === r.id);
        if (list.length === 0) return <span className="text-amber-700 dark:text-amber-400">Belum Ditetapkan</span>;
        return (
          <div className="space-y-0.5">
            {list.map((a) => (
              <p key={a.id}>
                <span className="text-slate-400">{a.supervisor_role === 'primary' ? 'P1:' : 'P2:'}</span>{' '}
                {a.lecturer?.full_name}
              </p>
            ))}
          </div>
        );
      },
    },
    {
      key: 'decree',
      header: 'SK Pembimbing',
      render: (r) => {
        const list = decrees.filter((d) => d.thesis_id === r.id);
        const latest = list.find((d) => d.is_latest) || list[0];
        if (!latest) {
          return <span className="text-[11px] text-slate-400">Belum Diterbitkan</span>;
        }
        return (
          <div className="space-y-0.5">
            <p className="font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
              {latest.letter_number}
            </p>
            {latest.needs_reissue && (
              <p className="text-[10px] font-medium text-amber-700 dark:text-amber-400 flex items-center gap-1">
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
        const hasSups = assignments.some((a) => a.thesis_id === r.id);
        const latest = decrees.find((d) => d.thesis_id === r.id && d.is_latest);
        return (
          <div className="inline-flex items-center gap-1.5">
            {hasSups && (
              <button
                type="button"
                onClick={() => setDecreeModalThesis(r)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <FileBadge2 className="w-3.5 h-3.5 text-blue-600" />
                {latest?.needs_reissue ? 'Terbitkan Ulang SK' : latest ? 'Kelola SK' : 'Terbitkan SK'}
              </button>
            )}
            <button
              type="button"
              onClick={() => openAssign(r)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 hover:bg-blue-800 text-white"
            >
              <UserCog className="w-3.5 h-3.5" />
              Tetapkan
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Penetapan Dosen Pembimbing</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Tentukan Pembimbing 1 dan Pembimbing 2, pantau beban bimbingan, serta kelola penerbitan SK Pembimbing resmi.
        </p>
      </div>

      <DataTable
        data={theses}
        columns={columns}
        keyField={(r) => r.id}
        loading={loading}
        searchPlaceholder="Cari mahasiswa atau judul..."
        searchFilter={(r, q) =>
          r.title.toLowerCase().includes(q) || (r.student?.full_name || '').toLowerCase().includes(q)
        }
        emptyTitle="Belum ada judul yang disetujui"
        emptyDescription="Judul tugas akhir berstatus Approved akan tampil di sini untuk penetapan dosen pembimbing."
      />

      <Modal
        open={Boolean(targetThesis)}
        onClose={() => setTargetThesis(null)}
        title="Tetapkan Dosen Pembimbing"
        subtitle={targetThesis?.student?.full_name}
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Pembimbing 1 *</label>
            <select
              value={sup1}
              onChange={(e) => setSup1(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">-- Pilih Pembimbing 1 --</option>
              {lecturers.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.full_name} (Beban: {loads[l.id] || 0}/{l.max_supervisee_quota})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Pembimbing 2 (Opsional)</label>
            <select
              value={sup2}
              onChange={(e) => setSup2(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="">-- Tanpa Pembimbing 2 --</option>
              {lecturers
                .filter((l) => l.id !== sup1)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.full_name} (Beban: {loads[l.id] || 0}/{l.max_supervisee_quota})
                  </option>
                ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTargetThesis(null)}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-4 py-2 font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
            >
              {saving ? 'Menyimpan...' : 'Simpan Penetapan'}
            </button>
          </div>
        </div>
      </Modal>

      <DecreeIssuanceModal
        open={Boolean(decreeModalThesis)}
        onClose={() => setDecreeModalThesis(null)}
        thesis={decreeModalThesis}
        decreeType="sk_pembimbing"
        existingDecrees={decreeModalThesis ? decrees.filter((d) => d.thesis_id === decreeModalThesis.id) : []}
        onIssued={loadData}
      />
    </div>
  );
}
