import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Edit3, Loader2, Plus, Trash2 } from 'lucide-react';
import { DataTable, type ColumnDef } from '../../../components/ui/DataTable';
import { Modal } from '../../../components/ui/Modal';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import { logActivity, supabase } from '../../../lib/supabase';
import { formatDate } from '../../../lib/utils';
import type { AcademicPeriod } from '../../../types/database';

export function AcademicPeriodPage() {
  const { systemSettings, refreshSettings } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [periods, setPeriods] = useState<AcademicPeriod[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPeriod, setEditingPeriod] = useState<AcademicPeriod | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AcademicPeriod | null>(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [academicYear, setAcademicYear] = useState('2026/2027');
  const [semester, setSemester] = useState<'Ganjil' | 'Genap' | 'Pendek'>('Ganjil');
  const [startDate, setStartDate] = useState('2026-09-01');
  const [endDate, setEndDate] = useState('2027-01-31');
  const [subOpen, setSubOpen] = useState('2026-09-01');
  const [subClose, setSubClose] = useState('2026-12-31');

  const loadData = useCallback(async (withLoader = true) => {
    if (withLoader) setLoading(true);
    const { data } = await supabase
      .from('academic_periods')
      .select('*')
      .order('start_date', { ascending: false });
    setPeriods((data || []) as AcademicPeriod[]);
    if (withLoader) setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
    const channel = supabase
      .channel('realtime-academic-periods')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'academic_periods' },
        () => {
          loadData(false);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  const openAddModal = () => {
    setEditingPeriod(null);
    setCode('');
    setName('');
    setAcademicYear('2026/2027');
    setSemester('Ganjil');
    setStartDate('2026-09-01');
    setEndDate('2027-01-31');
    setSubOpen('2026-09-01');
    setSubClose('2026-12-31');
    setModalOpen(true);
  };

  const openEditModal = (p: AcademicPeriod) => {
    setEditingPeriod(p);
    setCode(p.code);
    setName(p.name);
    setAcademicYear(p.academic_year);
    setSemester(p.semester);
    setStartDate(p.start_date);
    setEndDate(p.end_date);
    setSubOpen(p.submission_open || '');
    setSubClose(p.submission_close || '');
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);

    const payload = {
      code: code.trim(),
      name: name.trim(),
      academic_year: academicYear.trim(),
      semester,
      start_date: startDate,
      end_date: endDate,
      submission_open: subOpen || null,
      submission_close: subClose || null,
    };

    if (editingPeriod) {
      const { error } = await supabase
        .from('academic_periods')
        .update(payload)
        .eq('id', editingPeriod.id);

      setSaving(false);
      if (error) {
        showToast('Gagal memperbarui periode akademik', 'error', error.message);
        return;
      }
      await logActivity('update_academic_period', 'academic_periods', editingPeriod.id, {
        code: payload.code,
      });
      if (editingPeriod.is_active) {
        await refreshSettings();
      }
      setModalOpen(false);
      showToast('Periode akademik diperbarui', 'success');
      loadData(false);
    } else {
      const { data: inserted, error } = await supabase
        .from('academic_periods')
        .insert({ ...payload, is_active: false })
        .select('*')
        .single();

      setSaving(false);
      if (error) {
        showToast('Gagal menambah periode akademik', 'error', error.message);
        return;
      }
      await logActivity('create_academic_period', 'academic_periods', inserted.id, {
        code: payload.code,
      });
      setModalOpen(false);
      showToast('Periode akademik ditambahkan', 'success');
      loadData(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.is_active) {
      showToast(
        'Periode aktif tidak dapat dihapus',
        'warning',
        'Aktifkan periode lain terlebih dahulu sebelum menghapus periode ini.'
      );
      setDeleteTarget(null);
      return;
    }

    setDeleting(true);
    const { error } = await supabase
      .from('academic_periods')
      .delete()
      .eq('id', deleteTarget.id);
    setDeleting(false);

    if (error) {
      const isFk = error.code === '23503';
      showToast(
        'Gagal menghapus periode akademik',
        'error',
        isFk
          ? 'Periode ini masih digunakan oleh data pengajuan atau sidang tugas akhir.'
          : error.message
      );
      return;
    }

    await logActivity('delete_academic_period', 'academic_periods', deleteTarget.id, {
      code: deleteTarget.code,
    });
    setDeleteTarget(null);
    showToast('Periode akademik dihapus', 'success');
    loadData(false);
  };

  const activatePeriod = async (p: AcademicPeriod) => {
    await supabase.from('academic_periods').update({ is_active: false }).neq('id', p.id);
    await supabase.from('academic_periods').update({ is_active: true }).eq('id', p.id);
    if (systemSettings?.id) {
      await supabase.from('system_settings').update({ active_period_id: p.id }).eq('id', systemSettings.id);
      await refreshSettings();
    }
    showToast(`${p.name} diaktifkan`, 'success');
    loadData(false);
  };

  const columns: ColumnDef<AcademicPeriod>[] = [
    { key: 'code', header: 'Kode', render: (r) => <span className="font-mono font-medium">{r.code}</span> },
    { key: 'name', header: 'Nama Periode', render: (r) => <span className="font-medium">{r.name}</span> },
    { key: 'year', header: 'Tahun / Semester', render: (r) => <span>{r.academic_year} · {r.semester}</span> },
    {
      key: 'dates',
      header: 'Rentang Pendaftaran',
      render: (r) => (
        <span className="font-mono text-xs">
          {formatDate(r.submission_open)} – {formatDate(r.submission_close)}
        </span>
      ),
    },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.is_active ? 'active' : 'inactive'} /> },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center justify-end gap-1">
          {!r.is_active ? (
            <button
              type="button"
              onClick={() => activatePeriod(r)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 mr-1"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              Aktifkan
            </button>
          ) : (
            <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mr-1.5">
              Aktif
            </span>
          )}
          <button
            type="button"
            title="Edit Periode"
            onClick={() => openEditModal(r)}
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title={r.is_active ? 'Periode aktif tidak dapat dihapus' : 'Hapus Periode'}
            onClick={() => setDeleteTarget(r)}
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
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Academic Period Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Kelola tahun akademik, semester berjalan, dan jendela pendaftaran TA secara realtime.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
        >
          <Plus className="w-3.5 h-3.5" />
          Tambah Periode
        </button>
      </div>

      <DataTable data={periods} columns={columns} keyField={(r) => r.id} loading={loading} />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingPeriod ? 'Edit Periode Akademik' : 'Tambah Periode Akademik'}
      >
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Kode *</label>
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="2026-2"
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Tahun Akademik *</label>
              <input
                required
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="col-span-2">
              <label className="block font-medium mb-1">Nama Periode *</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Semester Genap 2026/2027"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Semester</label>
              <select
                value={semester}
                onChange={(e) => setSemester(e.target.value as 'Ganjil' | 'Genap' | 'Pendek')}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="Ganjil">Ganjil</option>
                <option value="Genap">Genap</option>
                <option value="Pendek">Pendek</option>
              </select>
            </div>
            <div />
            <div>
              <label className="block font-medium mb-1">Mulai Periode</label>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Akhir Periode</label>
              <input
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Buka Pendaftaran</label>
              <input
                type="date"
                value={subOpen}
                onChange={(e) => setSubOpen(e.target.value)}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Tutup Pendaftaran</label>
              <input
                type="date"
                value={subClose}
                onChange={(e) => setSubClose(e.target.value)}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {editingPeriod ? 'Simpan Perubahan' : 'Simpan'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Hapus Periode Akademik"
        maxWidth="sm"
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            Apakah Anda yakin ingin menghapus periode{' '}
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {deleteTarget?.name}
            </span>{' '}
            (<span className="font-mono">{deleteTarget?.code}</span>)? Tindakan ini tidak dapat dibatalkan.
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
