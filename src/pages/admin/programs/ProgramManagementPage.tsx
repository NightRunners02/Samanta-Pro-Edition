import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, Loader2, Plus, Trash2 } from 'lucide-react';
import { DataTable, type ColumnDef } from '../../../components/ui/DataTable';
import { Modal } from '../../../components/ui/Modal';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useToast } from '../../../contexts/ToastContext';
import { logActivity, supabase } from '../../../lib/supabase';
import type { Department, Program } from '../../../types/database';

export function ProgramManagementPage() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [savingDept, setSavingDept] = useState(false);
  const [savingProg, setSavingProg] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [departments, setDepartments] = useState<Department[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);

  // Faculty modal state
  const [deptOpen, setDeptOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [deptCode, setDeptCode] = useState('');
  const [deptName, setDeptName] = useState('');
  const [deptDean, setDeptDean] = useState('');
  const [deptDeanNip, setDeptDeanNip] = useState('');
  const [deptActive, setDeptActive] = useState(true);

  // Program modal state
  const [progOpen, setProgOpen] = useState(false);
  const [editingProg, setEditingProg] = useState<Program | null>(null);
  const [progDeptId, setProgDeptId] = useState('');
  const [progCode, setProgCode] = useState('');
  const [progName, setProgName] = useState('');
  const [degreeLevel, setDegreeLevel] = useState('S1');
  const [minSks, setMinSks] = useState(110);
  const [minGpa, setMinGpa] = useState(2.75);
  const [maxPlag, setMaxPlag] = useState(25);
  const [maxSup, setMaxSup] = useState(2);
  const [minGuidance, setMinGuidance] = useState(8);
  const [allowProposedSup, setAllowProposedSup] = useState(true);
  const [progActive, setProgActive] = useState(true);

  // Delete confirmation target
  const [deleteTarget, setDeleteTarget] = useState<
    | { type: 'department'; item: Department }
    | { type: 'program'; item: Program }
    | null
  >(null);

  const loadData = useCallback(async (withLoader = true) => {
    if (withLoader) setLoading(true);
    const [{ data: dData }, { data: pData }] = await Promise.all([
      supabase.from('departments').select('*').order('name'),
      supabase.from('programs').select('*, department:departments(*)').order('name'),
    ]);
    setDepartments((dData || []) as Department[]);
    setPrograms((pData || []) as Program[]);
    if (dData && dData.length > 0 && !progDeptId) {
      setProgDeptId(dData[0].id);
    }
    if (withLoader) setLoading(false);
  }, [progDeptId]);

  useEffect(() => {
    loadData();
    const channel = supabase
      .channel('realtime-programs-departments')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'departments' },
        () => {
          loadData(false);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'programs' },
        () => {
          loadData(false);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  const openAddDept = () => {
    setEditingDept(null);
    setDeptCode('');
    setDeptName('');
    setDeptDean('');
    setDeptDeanNip('');
    setDeptActive(true);
    setDeptOpen(true);
  };

  const openEditDept = (d: Department) => {
    setEditingDept(d);
    setDeptCode(d.code);
    setDeptName(d.name);
    setDeptDean(d.dean_name || '');
    setDeptDeanNip(d.dean_nip || '');
    setDeptActive(d.is_active);
    setDeptOpen(true);
  };

  const handleSaveDept = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDept(true);
    const payload = {
      code: deptCode.trim(),
      name: deptName.trim(),
      dean_name: deptDean.trim() || null,
      dean_nip: deptDeanNip.trim() || null,
      is_active: deptActive,
    };

    if (editingDept) {
      const { error } = await supabase
        .from('departments')
        .update(payload)
        .eq('id', editingDept.id);
      setSavingDept(false);
      if (error) {
        showToast('Gagal memperbarui fakultas', 'error', error.message);
        return;
      }
      await logActivity('update_department', 'departments', editingDept.id, { code: payload.code });
      setDeptOpen(false);
      showToast('Data fakultas diperbarui', 'success');
      loadData(false);
    } else {
      const { data: inserted, error } = await supabase
        .from('departments')
        .insert(payload)
        .select('*')
        .single();
      setSavingDept(false);
      if (error) {
        showToast('Gagal menambah fakultas', 'error', error.message);
        return;
      }
      if (inserted?.id) {
        await logActivity('create_department', 'departments', inserted.id, { code: payload.code });
      }
      setDeptOpen(false);
      showToast('Fakultas ditambahkan', 'success');
      loadData(false);
    }
  };

  const openAddProg = () => {
    setEditingProg(null);
    setProgDeptId(departments[0]?.id || '');
    setProgCode('');
    setProgName('');
    setDegreeLevel('S1');
    setMinSks(110);
    setMinGpa(2.75);
    setMaxPlag(25);
    setMaxSup(2);
    setMinGuidance(8);
    setAllowProposedSup(true);
    setProgActive(true);
    setProgOpen(true);
  };

  const openEditProg = (p: Program) => {
    setEditingProg(p);
    setProgDeptId(p.department_id);
    setProgCode(p.code);
    setProgName(p.name);
    setDegreeLevel(p.degree_level || 'S1');
    setMinSks(p.min_sks);
    setMinGpa(Number(p.min_gpa));
    setMaxPlag(p.max_plagiarism_pct);
    setMaxSup(p.max_supervisors);
    setMinGuidance(p.min_guidance_sessions);
    setAllowProposedSup(p.allow_proposed_supervisor);
    setProgActive(p.is_active);
    setProgOpen(true);
  };

  const handleSaveProg = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProg(true);

    const payload = {
      department_id: progDeptId,
      code: progCode.trim(),
      name: progName.trim(),
      degree_level: degreeLevel.trim() || 'S1',
      min_sks: minSks,
      min_gpa: minGpa,
      max_plagiarism_pct: maxPlag,
      max_supervisors: maxSup,
      min_guidance_sessions: minGuidance,
      allow_proposed_supervisor: allowProposedSup,
      is_active: progActive,
    };

    if (editingProg) {
      const { error } = await supabase
        .from('programs')
        .update(payload)
        .eq('id', editingProg.id);
      setSavingProg(false);
      if (error) {
        showToast('Gagal memperbarui program studi', 'error', error.message);
        return;
      }
      await logActivity('update_program', 'programs', editingProg.id, { code: payload.code });
      setProgOpen(false);
      showToast('Program studi diperbarui', 'success');
      loadData(false);
    } else {
      const { data: inserted, error } = await supabase
        .from('programs')
        .insert(payload)
        .select('*')
        .single();
      setSavingProg(false);
      if (error) {
        showToast('Gagal menambah program studi', 'error', error.message);
        return;
      }
      if (inserted?.id) {
        await logActivity('create_program', 'programs', inserted.id, { code: payload.code });
      }
      setProgOpen(false);
      showToast('Program studi ditambahkan', 'success');
      loadData(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);

    if (deleteTarget.type === 'department') {
      const { error } = await supabase
        .from('departments')
        .delete()
        .eq('id', deleteTarget.item.id);
      setDeleting(false);

      if (error) {
        const isFk = error.code === '23503';
        showToast(
          'Gagal menghapus fakultas',
          'error',
          isFk
            ? 'Fakultas ini masih memiliki Program Studi atau akun pengguna terkait.'
            : error.message
        );
        return;
      }
      await logActivity('delete_department', 'departments', deleteTarget.item.id, {
        code: deleteTarget.item.code,
      });
      showToast('Fakultas dihapus', 'success');
    } else {
      const { error } = await supabase
        .from('programs')
        .delete()
        .eq('id', deleteTarget.item.id);
      setDeleting(false);

      if (error) {
        const isFk = error.code === '23503';
        showToast(
          'Gagal menghapus program studi',
          'error',
          isFk
            ? 'Program studi ini masih memiliki data mahasiswa, dosen, atau tugas akhir terkait.'
            : error.message
        );
        return;
      }
      await logActivity('delete_program', 'programs', deleteTarget.item.id, {
        code: deleteTarget.item.code,
      });
      showToast('Program studi dihapus', 'success');
    }

    setDeleteTarget(null);
    loadData(false);
  };

  const deptColumns: ColumnDef<Department>[] = [
    { key: 'code', header: 'Kode', render: (r) => <span className="font-mono font-medium">{r.code}</span> },
    { key: 'name', header: 'Nama Fakultas', render: (r) => <span className="font-medium">{r.name}</span> },
    {
      key: 'dean',
      header: 'Dekan',
      render: (r) => (
        <div>
          <p className="text-slate-700 dark:text-slate-200">{r.dean_name || '—'}</p>
          {r.dean_nip && <p className="text-[11px] font-mono text-slate-400">NIP. {r.dean_nip}</p>}
        </div>
      ),
    },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.is_active ? 'active' : 'inactive'} /> },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            title="Edit Fakultas"
            onClick={() => openEditDept(r)}
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Hapus Fakultas"
            onClick={() => setDeleteTarget({ type: 'department', item: r })}
            className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  const progColumns: ColumnDef<Program>[] = [
    { key: 'code', header: 'Kode', render: (r) => <span className="font-mono font-medium">{r.code}</span> },
    {
      key: 'name',
      header: 'Program Studi',
      render: (r) => (
        <div>
          <p className="font-medium">{r.degree_level} {r.name}</p>
          <p className="text-[11px] text-slate-500">{r.department?.name || '—'}</p>
        </div>
      ),
    },
    {
      key: 'sks',
      header: 'Min SKS / IPK',
      align: 'right',
      render: (r) => <span className="font-mono tabular-nums">{r.min_sks} SKS · {Number(r.min_gpa).toFixed(2)}</span>,
    },
    {
      key: 'plag',
      header: 'Batas Plagiasi',
      align: 'right',
      render: (r) => <span className="font-mono tabular-nums">{r.max_plagiarism_pct}%</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.is_active ? 'active' : 'inactive'} />,
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            title="Edit Program Studi"
            onClick={() => openEditProg(r)}
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Hapus Program Studi"
            onClick={() => setDeleteTarget({ type: 'program', item: r })}
            className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Fakultas & Program Studi</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Kelola struktur fakultas, program studi, serta ambang batas SKS, IPK, dan plagiasi per prodi secara realtime.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openAddDept}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Fakultas
          </button>
          <button
            type="button"
            onClick={openAddProg}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Prodi
          </button>
        </div>
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Daftar Fakultas</h2>
        <DataTable data={departments} columns={deptColumns} keyField={(r) => r.id} loading={loading} />
      </div>

      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Daftar Program Studi</h2>
        <DataTable data={programs} columns={progColumns} keyField={(r) => r.id} loading={loading} />
      </div>

      <Modal
        open={deptOpen}
        onClose={() => setDeptOpen(false)}
        title={editingDept ? 'Edit Fakultas' : 'Tambah Fakultas'}
        maxWidth="sm"
      >
        <form onSubmit={handleSaveDept} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium mb-1">Kode Fakultas *</label>
            <input
              required
              placeholder="mis. FT / FIKOM"
              value={deptCode}
              onChange={(e) => setDeptCode(e.target.value)}
              className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Nama Fakultas *</label>
            <input
              required
              placeholder="Nama Fakultas"
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Nama Dekan (Opsional)</label>
            <input
              placeholder="Contoh: Prof. Dr. Ir. ..."
              value={deptDean}
              onChange={(e) => setDeptDean(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">NIP / NIDN Dekan (Opsional)</label>
            <input
              placeholder="Contoh: 197501012000031001"
              value={deptDeanNip}
              onChange={(e) => setDeptDeanNip(e.target.value)}
              className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <label className="flex items-center gap-2 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={deptActive}
              onChange={(e) => setDeptActive(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Fakultas Aktif</span>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDeptOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingDept}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
            >
              {savingDept && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {editingDept ? 'Simpan Perubahan' : 'Simpan'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={progOpen}
        onClose={() => setProgOpen(false)}
        title={editingProg ? 'Edit Program Studi' : 'Tambah Program Studi'}
      >
        <form onSubmit={handleSaveProg} className="space-y-3 text-xs">
          <div>
            <label className="block font-medium mb-1">Fakultas *</label>
            <select
              required
              value={progDeptId}
              onChange={(e) => setProgDeptId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Kode Prodi *</label>
              <input
                required
                placeholder="mis. TI"
                value={progCode}
                onChange={(e) => setProgCode(e.target.value)}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Jenjang</label>
              <select
                value={degreeLevel}
                onChange={(e) => setDegreeLevel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="D3">D3</option>
                <option value="D4">D4</option>
                <option value="S1">S1</option>
                <option value="S2">S2</option>
                <option value="S3">S3</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block font-medium mb-1">Nama Program Studi *</label>
              <input
                required
                placeholder="Teknik Informatika"
                value={progName}
                onChange={(e) => setProgName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Min SKS</label>
              <input
                type="number"
                value={minSks}
                onChange={(e) => setMinSks(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Min IPK</label>
              <input
                type="number"
                step="0.01"
                value={minGpa}
                onChange={(e) => setMinGpa(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Batas Plagiasi (%)</label>
              <input
                type="number"
                value={maxPlag}
                onChange={(e) => setMaxPlag(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Min Sesi Bimbingan</label>
              <input
                type="number"
                value={minGuidance}
                onChange={(e) => setMinGuidance(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Maks Pembimbing</label>
              <input
                type="number"
                min={1}
                max={3}
                value={maxSup}
                onChange={(e) => setMaxSup(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="flex flex-col justify-end gap-1.5 pb-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowProposedSup}
                  onChange={(e) => setAllowProposedSup(e.target.checked)}
                />
                <span>Izinkan Usulan Pembimbing</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={progActive}
                  onChange={(e) => setProgActive(e.target.checked)}
                />
                <span>Program Studi Aktif</span>
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setProgOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingProg}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
            >
              {savingProg && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {editingProg ? 'Simpan Perubahan' : 'Simpan'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={deleteTarget?.type === 'department' ? 'Hapus Fakultas' : 'Hapus Program Studi'}
        maxWidth="sm"
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            Apakah Anda yakin ingin menghapus{' '}
            {deleteTarget?.type === 'department' ? 'fakultas' : 'program studi'}{' '}
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {deleteTarget?.item.name}
            </span>{' '}
            (<span className="font-mono">{deleteTarget?.item.code}</span>)?
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-medium rounded-lg bg-rose-600 hover:bg-rose-700 text-white"
            >
              {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Hapus
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
