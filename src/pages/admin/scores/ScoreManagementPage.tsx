import React, { useCallback, useEffect, useState } from 'react';
import { Eye, Save } from 'lucide-react';
import { ThesisRevisionStatusPanel } from '../../../components/shared/ThesisRevisionStatusPanel';
import { DataTable, type ColumnDef } from '../../../components/ui/DataTable';
import { Modal } from '../../../components/ui/Modal';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import { formatLecturerAcademicName } from '../../../lib/decreeService';
import { logActivity, supabase } from '../../../lib/supabase';
import {
  REVISION_STATUS_LABELS,
  formatDateTime,
  getLetterGrade,
  isRevisionConfirmedOrCompleted,
} from '../../../lib/utils';
import type {
  ExamScore,
  Profile,
  ScoringWeights,
  ThesisRevision,
  ThesisSubmission,
} from '../../../types/database';

export function ScoreManagementPage() {
  const { systemSettings, refreshSettings } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [scores, setScores] = useState<Array<ExamScore & { thesis?: ThesisSubmission & { student?: Profile } }>>([]);
  const [revisions, setRevisions] = useState<
    Array<ThesisRevision & { thesis?: ThesisSubmission; student?: Profile }>
  >([]);
  const [selectedRevision, setSelectedRevision] = useState<
    (ThesisRevision & { thesis?: ThesisSubmission; student?: Profile }) | null
  >(null);
  const [weights, setWeights] = useState<ScoringWeights>({
    presentation: 15,
    substance: 25,
    methodology: 20,
    results: 20,
    mastery: 15,
    revision: 5,
  });
  const [savingWeights, setSavingWeights] = useState(false);

  useEffect(() => {
    if (systemSettings?.scoring_weights) {
      setWeights(systemSettings.scoring_weights);
    }
  }, [systemSettings]);

  const loadData = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    const [{ data: scoreData }, { data: revData }] = await Promise.all([
      supabase
        .from('exam_scores')
        .select('*, examiner:profiles!exam_scores_examiner_id_fkey(*), thesis:thesis_submissions(*, student:profiles!thesis_submissions_student_id_fkey(*))')
        .order('created_at', { ascending: false }),
      supabase
        .from('thesis_revisions')
        .select(
          '*, student:profiles!thesis_revisions_student_id_fkey(*), thesis:thesis_submissions(*), document:thesis_documents(*), reviewer:profiles!thesis_revisions_reviewed_by_fkey(*), confirmer:profiles!thesis_revisions_confirmed_by_fkey(*)'
        )
        .order('updated_at', { ascending: false }),
    ]);
    setScores((scoreData || []) as typeof scores);
    setRevisions((revData || []) as typeof revisions);
    if (!opts?.silent) setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
    const channel = supabase
      .channel('admin_scores_revisions_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_scores' }, () => loadData({ silent: true }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thesis_revisions' }, () => loadData({ silent: true }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thesis_revision_logs' }, () => loadData({ silent: true }))
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  const totalWeight =
    weights.presentation +
    weights.substance +
    weights.methodology +
    weights.results +
    weights.mastery +
    weights.revision;

  const handleSaveWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!systemSettings?.id) return;
    if (totalWeight !== 100) {
      showToast('Total bobot harus 100%', 'warning', `Saat ini total bobot adalah ${totalWeight}%.`);
      return;
    }
    setSavingWeights(true);
    const { error } = await supabase
      .from('system_settings')
      .update({ scoring_weights: weights })
      .eq('id', systemSettings.id);
    setSavingWeights(false);
    if (error) {
      showToast('Gagal menyimpan bobot nilai', 'error', error.message);
      return;
    }
    await refreshSettings();
    await logActivity('update_scoring_weights', 'system_settings', systemSettings.id, weights as unknown as Record<string, unknown>);
    showToast('Rubrik & bobot penilaian disimpan', 'success');
  };

  const columns: ColumnDef<(typeof scores)[number]>[] = [
    {
      key: 'student',
      header: 'Mahasiswa',
      render: (r) => (
        <div>
          <p className="font-medium">{r.thesis?.student?.full_name || '—'}</p>
          <p className="text-[11px] font-mono text-slate-500">{r.thesis?.student?.nim_nip}</p>
        </div>
      ),
    },
    {
      key: 'examiner',
      header: 'Dosen Penilai',
      render: (r) => <span>{r.examiner?.full_name || '—'}</span>,
    },
    {
      key: 'total',
      header: 'Nilai Akhir',
      align: 'right',
      render: (r) => (
        <span className="font-mono font-semibold tabular-nums">
          {r.weighted_total} ({getLetterGrade(Number(r.weighted_total))})
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Kelulusan',
      render: (r) => (
        <span className={Number(r.weighted_total) >= 60 ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-rose-700 font-medium'}>
          {Number(r.weighted_total) >= 60 ? 'Lulus' : 'Tidak Lulus'}
        </span>
      ),
    },
  ];

  const revisionColumns: ColumnDef<(typeof revisions)[number]>[] = [
    {
      key: 'student',
      header: 'Mahasiswa',
      sortValue: (r) => r.student?.full_name || '',
      render: (r) => (
        <div>
          <p className="font-medium">{r.student?.full_name || '—'}</p>
          <p className="text-[11px] font-mono text-slate-500">{r.student?.nim_nip || '—'}</p>
        </div>
      ),
    },
    {
      key: 'thesis',
      header: 'Judul Tugas Akhir',
      render: (r) => <p className="max-w-xs line-clamp-2 text-xs">{r.thesis?.title || '—'}</p>,
    },
    {
      key: 'status',
      header: 'Status Revisi',
      render: (r) => (
        <StatusBadge
          status={r.status}
          customLabel={REVISION_STATUS_LABELS[r.status] || r.status}
        />
      ),
    },
    {
      key: 'submitted_at',
      header: 'Pengiriman Terakhir',
      render: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {r.submitted_at ? formatDateTime(r.submitted_at) : 'Belum dikirim'}
        </span>
      ),
    },
    {
      key: 'reviewer',
      header: 'Dosen Pemeriksa',
      render: (r) => {
        const person = r.confirmer || r.reviewer;
        return (
          <span className="text-xs">
            {person ? formatLecturerAcademicName(person) : 'Belum diperiksa'}
          </span>
        );
      },
    },
    {
      key: 'confirmed_at',
      header: 'Tgl Konfirmasi',
      render: (r) => {
        const confAt = r.confirmed_at || (isRevisionConfirmedOrCompleted(r.status) ? r.reviewed_at : null);
        return (
          <span className="font-mono text-xs tabular-nums">
            {confAt ? formatDateTime(confAt) : '—'}
          </span>
        );
      },
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={() => setSelectedRevision(r)}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <Eye className="w-3.5 h-3.5" />
          Detail
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Score Management & Rubrik Penilaian</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Konfigurasi bobot rubrik penilaian sidang, rekap nilai dari dosen penguji, serta pemantauan status revisi tugas akhir mahasiswa.
        </p>
      </div>

      <form
        onSubmit={handleSaveWeights}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Konfigurasi Bobot Rubrik Penilaian</h2>
          <span className={`font-mono font-semibold ${totalWeight === 100 ? 'text-emerald-600' : 'text-rose-600'}`}>
            Total: {totalWeight}%
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { key: 'presentation', label: 'Presentasi (%)' },
            { key: 'substance', label: 'Substansi (%)' },
            { key: 'methodology', label: 'Metodologi (%)' },
            { key: 'results', label: 'Hasil (%)' },
            { key: 'mastery', label: 'Penguasaan (%)' },
            { key: 'revision', label: 'Revisi (%)' },
          ].map((item) => (
            <div key={item.key}>
              <label className="block font-medium mb-1">{item.label}</label>
              <input
                type="number"
                min={0}
                max={100}
                value={weights[item.key as keyof ScoringWeights]}
                onChange={(e) =>
                  setWeights({ ...weights, [item.key]: Number(e.target.value) })
                }
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          ))}
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingWeights}
            className="inline-flex items-center gap-1.5 px-4 py-2 font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
          >
            <Save className="w-3.5 h-3.5" />
            Simpan Bobot Rubrik
          </button>
        </div>
      </form>

      <DataTable
        data={scores}
        columns={columns}
        keyField={(r) => r.id}
        loading={loading}
        emptyTitle="Belum ada nilai sidang masuk"
        emptyDescription="Nilai dari dosen penguji akan terakumulasi di sini."
      />

      <div className="space-y-3 pt-2">
        <div>
          <h2 className="text-sm font-semibold">Monitoring Status Revisi Tugas Akhir (Seluruh Mahasiswa)</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Pantau pengiriman revisi, catatan dosen pembimbing/penguji, dan konfirmasi penyelesaian revisi mahasiswa.
          </p>
        </div>
        <DataTable
          data={revisions}
          columns={revisionColumns}
          keyField={(r) => r.id}
          loading={loading}
          searchPlaceholder="Cari nama atau NIM mahasiswa..."
          searchFilter={(r, q) =>
            (r.student?.full_name || '').toLowerCase().includes(q) ||
            (r.student?.nim_nip || '').toLowerCase().includes(q) ||
            (r.thesis?.title || '').toLowerCase().includes(q)
          }
          emptyTitle="Belum ada data revisi tugas akhir"
          emptyDescription="Data revisi pasca-ujian mahasiswa akan tampil otomatis di sini."
        />
      </div>

      <Modal
        open={Boolean(selectedRevision)}
        onClose={() => setSelectedRevision(null)}
        title="Detail Status Revisi Tugas Akhir"
        subtitle={
          selectedRevision
            ? `${selectedRevision.student?.full_name || ''} — ${selectedRevision.thesis?.title || ''}`
            : ''
        }
        maxWidth="xl"
      >
        {selectedRevision && (
          <ThesisRevisionStatusPanel
            thesisId={selectedRevision.thesis_id}
            studentId={selectedRevision.student_id}
            studentName={selectedRevision.student?.full_name}
            scheduleId={selectedRevision.schedule_id}
            mode="admin"
            revision={selectedRevision}
            onUpdated={() => loadData({ silent: true })}
          />
        )}
      </Modal>
    </div>
  );
}
