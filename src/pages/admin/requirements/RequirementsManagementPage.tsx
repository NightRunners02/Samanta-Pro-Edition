import React, { useCallback, useEffect, useState } from 'react';
import { Edit3, Loader2, Plus, Trash2 } from 'lucide-react';
import { DataTable, type ColumnDef } from '../../../components/ui/DataTable';
import { Modal } from '../../../components/ui/Modal';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useToast } from '../../../contexts/ToastContext';
import { logActivity, supabase } from '../../../lib/supabase';
import type { Program, SubmissionRequirement } from '../../../types/database';

export function RequirementsManagementPage() {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [reqs, setReqs] = useState<SubmissionRequirement[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingReq, setEditingReq] = useState<SubmissionRequirement | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SubmissionRequirement | null>(null);

  const [programId, setProgramId] = useState('');
  const [stage, setStage] = useState<SubmissionRequirement['stage']>('title_submission');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [reqType, setReqType] = useState<SubmissionRequirement['requirement_type']>('academic');
  const [ruleKey, setRuleKey] = useState('min_sks');
  const [ruleValue, setRuleValue] = useState('110');
  const [sortOrder, setSortOrder] = useState(1);
  const [isRequired, setIsRequired] = useState(true);
  const [isActive, setIsActive] = useState(true);

  const loadData = useCallback(async (withLoader = true) => {
    if (withLoader) setLoading(true);
    const [{ data: rData }, { data: pData }] = await Promise.all([
      supabase.from('submission_requirements').select('*').order('stage').order('sort_order'),
      supabase.from('programs').select('*').order('name'),
    ]);
    setReqs((rData || []) as SubmissionRequirement[]);
    setPrograms((pData || []) as Program[]);
    if (withLoader) setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
    const channel = supabase
      .channel('realtime-submission-requirements')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'submission_requirements' },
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
    setEditingReq(null);
    setProgramId('');
    setStage('title_submission');
    setTitle('');
    setDescription('');
    setReqType('academic');
    setRuleKey('min_sks');
    setRuleValue('110');
    setSortOrder(reqs.length + 1);
    setIsRequired(true);
    setIsActive(true);
    setModalOpen(true);
  };

  const openEditModal = (r: SubmissionRequirement) => {
    setEditingReq(r);
    setProgramId(r.program_id || '');
    setStage(r.stage);
    setTitle(r.title);
    setDescription(r.description || '');
    setReqType(r.requirement_type);
    setRuleKey(r.rule_key || '');
    setRuleValue(r.rule_value || '');
    setSortOrder(r.sort_order ?? 1);
    setIsRequired(r.is_required);
    setIsActive(r.is_active);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);

    const payload = {
      program_id: programId || null,
      stage,
      title: title.trim(),
      description: description.trim() || null,
      requirement_type: reqType,
      rule_key: ruleKey.trim() || null,
      rule_value: ruleValue.trim() || null,
      sort_order: sortOrder,
      is_required: isRequired,
      is_active: isActive,
    };

    if (editingReq) {
      const { error } = await supabase
        .from('submission_requirements')
        .update(payload)
        .eq('id', editingReq.id);
      setSaving(false);
      if (error) {
        showToast('Gagal memperbarui persyaratan', 'error', error.message);
        return;
      }
      await logActivity('update_requirement', 'submission_requirements', editingReq.id, {
        title: payload.title,
      });
      setModalOpen(false);
      showToast('Persyaratan diperbarui', 'success');
      loadData(false);
    } else {
      const { data: inserted, error } = await supabase
        .from('submission_requirements')
        .insert(payload)
        .select('*')
        .single();
      setSaving(false);
      if (error) {
        showToast('Gagal menambah persyaratan', 'error', error.message);
        return;
      }
      if (inserted?.id) {
        await logActivity('create_requirement', 'submission_requirements', inserted.id, {
          title: payload.title,
        });
      }
      setModalOpen(false);
      showToast('Persyaratan dinamis ditambahkan', 'success');
      loadData(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const { error } = await supabase
      .from('submission_requirements')
      .delete()
      .eq('id', deleteTarget.id);
    setDeleting(false);

    if (error) {
      showToast('Gagal menghapus persyaratan', 'error', error.message);
      return;
    }

    await logActivity('delete_requirement', 'submission_requirements', deleteTarget.id, {
      title: deleteTarget.title,
    });
    setDeleteTarget(null);
    showToast('Persyaratan dihapus', 'success');
    loadData(false);
  };

  const columns: ColumnDef<SubmissionRequirement>[] = [
    { key: 'stage', header: 'Tahap', render: (r) => <span className="capitalize font-medium">{r.stage.replace(/_/g, ' ')}</span> },
    {
      key: 'title',
      header: 'Persyaratan',
      render: (r) => (
        <div>
          <p className="font-medium">{r.title}</p>
          {r.description && <p className="text-[11px] text-slate-500">{r.description}</p>}
        </div>
      ),
    },
    {
      key: 'program',
      header: 'Program Studi',
      render: (r) => {
        const prog = programs.find((p) => p.id === r.program_id);
        return <span className="text-xs text-slate-600 dark:text-slate-300">{prog ? prog.name : 'Semua Prodi'}</span>;
      },
    },
    { key: 'rule', header: 'Aturan Sistem', render: (r) => <span className="font-mono text-xs">{r.rule_key ? `${r.rule_key} = ${r.rule_value}` : 'Manual Checklist'}</span> },
    { key: 'status', header: 'Status', render: (r) => <StatusBadge status={r.is_active ? 'active' : 'inactive'} /> },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            title="Edit Persyaratan"
            onClick={() => openEditModal(r)}
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Hapus Persyaratan"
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
          <h1 className="text-xl font-bold tracking-tight">Requirements Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Konfigurasi persyaratan akademik & administrasi secara dinamis dan realtime untuk setiap tahapan tugas akhir.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
        >
          <Plus className="w-3.5 h-3.5" />
          Tambah Persyaratan
        </button>
      </div>

      <DataTable data={reqs} columns={columns} keyField={(r) => r.id} loading={loading} />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingReq ? 'Edit Aturan Persyaratan TA' : 'Tambah Aturan Persyaratan TA'}
      >
        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Tahapan *</label>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as SubmissionRequirement['stage'])}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="title_submission">Pengajuan Judul</option>
                <option value="defense_registration">Pendaftaran Ujian TA</option>
                <option value="yudisium">Yudisium</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Program Studi</label>
              <select
                value={programId}
                onChange={(e) => setProgramId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Semua Program Studi</option>
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="col-span-2">
              <label className="block font-medium mb-1">Judul Persyaratan *</label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Minimum IPK 3.00"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="col-span-2">
              <label className="block font-medium mb-1">Deskripsi</label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Tipe</label>
              <select
                value={reqType}
                onChange={(e) => setReqType(e.target.value as SubmissionRequirement['requirement_type'])}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="academic">Akademik</option>
                <option value="administrative">Administrasi</option>
                <option value="document">Dokumen</option>
                <option value="guidance">Bimbingan</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Rule Key (Opsional)</label>
              <select
                value={ruleKey}
                onChange={(e) => {
                  const val = e.target.value;
                  setRuleKey(val);
                  if (!val) setRuleValue('');
                }}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="min_sks">min_sks</option>
                <option value="min_gpa">min_gpa</option>
                <option value="active_status">active_status</option>
                <option value="chapters_approved">chapters_approved</option>
                <option value="min_guidance">min_guidance</option>
                <option value="supervisor_approval">supervisor_approval</option>
                <option value="plagiarism_approved">plagiarism_approved</option>
                <option value="">Manual (Verifikasi Admin / Pembimbing)</option>
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Nilai Ambang (Rule Value)</label>
              <input
                value={ruleValue}
                onChange={(e) => setRuleValue(e.target.value)}
                disabled={!ruleKey}
                placeholder={!ruleKey ? 'Diverifikasi manual' : 'Contoh: 110 / 2.75 / 8'}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Urutan Tampil</label>
              <input
                type="number"
                min={1}
                value={sortOrder}
                onChange={(e) => setSortOrder(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="col-span-2 flex items-center gap-6 pt-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isRequired}
                  onChange={(e) => setIsRequired(e.target.checked)}
                />
                <span>Wajib Dipenuhi</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                />
                <span>Aturan Aktif</span>
              </label>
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
              {editingReq ? 'Simpan Perubahan' : 'Simpan'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Hapus Persyaratan"
        maxWidth="sm"
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            Apakah Anda yakin ingin menghapus persyaratan{' '}
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {deleteTarget?.title}
            </span>
            ?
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
