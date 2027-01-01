import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, History, Loader2 } from 'lucide-react';
import { DataTable, type ColumnDef } from '../../../components/ui/DataTable';
import { Modal } from '../../../components/ui/Modal';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import { ensureInitialDecreeIfEligible } from '../../../lib/decreeService';
import { logActivity, sendNotification, supabase } from '../../../lib/supabase';
import { formatDateTime } from '../../../lib/utils';
import type {
  DefenseChecklistItem,
  DefenseChecklistLog,
  DefenseChecklistStatus,
  DefenseRegistration,
  ExamRegistrationStatus,
  ThesisSubmission,
} from '../../../types/database';

export function AdminDefensePage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'registrations' | 'checklists'>('registrations');
  const [rows, setRows] = useState<DefenseRegistration[]>([]);
  const [approvedTheses, setApprovedTheses] = useState<ThesisSubmission[]>([]);
  const [active, setActive] = useState<DefenseRegistration | null>(null);
  const [notes, setNotes] = useState('');

  // Checklist verification modal state
  const [checklistTarget, setChecklistTarget] = useState<{
    thesisId: string;
    studentId: string;
    studentName: string;
    studentNim: string;
    thesisTitle: string;
  } | null>(null);
  const [checklistItems, setChecklistItems] = useState<DefenseChecklistItem[]>([]);
  const [checklistLogs, setChecklistLogs] = useState<DefenseChecklistLog[]>([]);
  const [checklistLoading, setChecklistLoading] = useState(false);
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});
  const [verifyingKey, setVerifyingKey] = useState<string | null>(null);

  const loadData = useCallback(async (withLoader = true) => {
    if (withLoader) setLoading(true);
    const [{ data: regData }, { data: thesisData }] = await Promise.all([
      supabase
        .from('defense_registrations')
        .select('*, student:profiles!defense_registrations_student_id_fkey(*), thesis:thesis_submissions(*)')
        .order('created_at', { ascending: false }),
      supabase
        .from('thesis_submissions')
        .select('*, student:profiles!thesis_submissions_student_id_fkey(*), program:programs(*)')
        .eq('status', 'approved')
        .order('updated_at', { ascending: false }),
    ]);
    setRows((regData || []) as DefenseRegistration[]);
    setApprovedTheses((thesisData || []) as ThesisSubmission[]);
    if (withLoader) setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
    const channel = supabase
      .channel('admin_defense_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'defense_registrations' }, () =>
        loadData(false)
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'defense_requirement_statuses' }, () =>
        loadData(false)
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  const loadChecklistModal = useCallback(
    async (target: { thesisId: string; studentId: string }) => {
      setChecklistLoading(true);
      const [{ data: itemsData, error: rpcErr }, { data: logsData }] = await Promise.all([
        supabase.rpc('get_student_defense_checklist', {
          p_thesis_id: target.thesisId,
          p_student_id: target.studentId,
        }),
        supabase
          .from('defense_checklist_logs')
          .select('*')
          .eq('thesis_id', target.thesisId)
          .order('created_at', { ascending: false })
          .limit(20),
      ]);
      setChecklistLoading(false);
      if (rpcErr) {
        showToast('Gagal memuat checklist mahasiswa', 'error', rpcErr.message);
        return;
      }
      const items = (itemsData || []) as DefenseChecklistItem[];
      setChecklistItems(items);
      setChecklistLogs((logsData || []) as DefenseChecklistLog[]);
      const initialNotes: Record<string, string> = {};
      items.forEach((it) => {
        initialNotes[it.requirement_id] = it.verifier_notes || '';
      });
      setItemNotes(initialNotes);
    },
    [showToast]
  );

  const openChecklistModal = (target: {
    thesisId: string;
    studentId: string;
    studentName: string;
    studentNim: string;
    thesisTitle: string;
  }) => {
    setChecklistTarget(target);
    loadChecklistModal({ thesisId: target.thesisId, studentId: target.studentId });
  };

  const handleVerifyChecklistItem = async (
    item: DefenseChecklistItem,
    nextStatus: DefenseChecklistStatus
  ) => {
    if (!checklistTarget || verifyingKey) return;
    const note = (itemNotes[item.requirement_id] || '').trim();
    if (nextStatus === 'perlu_revisi' && !note) {
      showToast('Catatan perbaikan wajib diisi saat menandai Perlu Revisi', 'warning');
      return;
    }

    setVerifyingKey(`${item.requirement_id}:${nextStatus}`);
    const { error } = await supabase.rpc('verify_defense_requirement', {
      p_thesis_id: checklistTarget.thesisId,
      p_student_id: checklistTarget.studentId,
      p_requirement_id: item.requirement_id,
      p_status: nextStatus,
      p_notes: note || null,
    });
    setVerifyingKey(null);

    if (error) {
      showToast('Gagal memperbarui status checklist', 'error', error.message);
      return;
    }

    await logActivity(`verify_defense_checklist_${nextStatus}`, 'defense_requirement_statuses', checklistTarget.thesisId, {
      requirement_id: item.requirement_id,
      requirement_title: item.title,
      status: nextStatus,
    });
    showToast('Status persyaratan diperbarui', 'success');
    await loadChecklistModal({
      thesisId: checklistTarget.thesisId,
      studentId: checklistTarget.studentId,
    });
    loadData(false);
  };

  const handleDecision = async (status: ExamRegistrationStatus) => {
    if (!profile || !active) return;
    const { error } = await supabase
      .from('defense_registrations')
      .update({
        status,
        admin_notes: notes.trim() || null,
        verified_by: profile.id,
        verified_at: new Date().toISOString(),
      })
      .eq('id', active.id);
    if (error) {
      showToast('Gagal memperbarui pendaftaran ujian TA', 'error', error.message);
      return;
    }
    await sendNotification({
      userId: active.student_id,
      title: `Status Pendaftaran Ujian TA: ${status.toUpperCase()}`,
      message: notes.trim() || `Pendaftaran Ujian Tugas Akhir Anda berstatus ${status}.`,
      category: 'defense',
      targetPage: 'defense',
    });
    await logActivity(`defense_${status}`, 'defense_registrations', active.id, {});

    if (status === 'approved') {
      await ensureInitialDecreeIfEligible({
        thesisId: active.thesis_id,
        decreeType: 'sk_penguji',
        actorProfileId: profile.id,
        isAdminAction: true,
      });
    }

    setActive(null);
    setNotes('');
    showToast('Status pendaftaran ujian TA diperbarui', 'success');
    loadData(false);
  };

  const regByThesisId = new Map<string, DefenseRegistration>(
    rows.map((r) => [r.thesis_id, r])
  );

  const columns: ColumnDef<DefenseRegistration>[] = [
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
      key: 'thesis',
      header: 'Judul TA',
      render: (r) => <p className="max-w-md line-clamp-2">{r.thesis?.title}</p>,
    },
    {
      key: 'sup',
      header: 'ACC Pembimbing',
      render: (r) => (
        <span className="text-xs">
          P1: {r.supervisor_1_approved ? 'Ya' : 'Belum'} · P2: {r.supervisor_2_approved ? 'Ya' : 'Opsional'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              openChecklistModal({
                thesisId: r.thesis_id,
                studentId: r.student_id,
                studentName: r.student?.full_name || 'Mahasiswa',
                studentNim: r.student?.nim_nip || '—',
                thesisTitle: r.thesis?.title || '—',
              })
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-blue-600" />
            Checklist
          </button>
          <button
            type="button"
            onClick={() => {
              setActive(r);
              setNotes(r.admin_notes || '');
            }}
            className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 hover:bg-blue-800 text-white"
          >
            Verifikasi
          </button>
        </div>
      ),
    },
  ];

  const checklistTableColumns: ColumnDef<ThesisSubmission>[] = [
    {
      key: 'student',
      header: 'Mahasiswa',
      render: (t) => (
        <div>
          <p className="font-medium">{t.student?.full_name}</p>
          <p className="text-[11px] font-mono text-slate-500">{t.student?.nim_nip || '—'}</p>
        </div>
      ),
    },
    {
      key: 'thesis',
      header: 'Judul Tugas Akhir',
      render: (t) => <p className="max-w-md line-clamp-2">{t.title}</p>,
    },
    {
      key: 'reg_status',
      header: 'Status Pendaftaran',
      render: (t) => {
        const reg = regByThesisId.get(t.id);
        return reg ? (
          <StatusBadge status={reg.status} />
        ) : (
          <span className="text-[11px] text-slate-400">Belum Mengunggah Berkas</span>
        );
      },
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (t) => (
        <button
          type="button"
          onClick={() =>
            openChecklistModal({
              thesisId: t.id,
              studentId: t.student_id,
              studentName: t.student?.full_name || 'Mahasiswa',
              studentNim: t.student?.nim_nip || '—',
              thesisTitle: t.title,
            })
          }
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 hover:bg-blue-800 text-white"
        >
          <ClipboardCheck className="w-3.5 h-3.5" />
          Kelola Checklist
        </button>
      ),
    },
  ];

  const requiredModalItems = checklistItems.filter((i) => i.is_required);
  const isModalUploadEligible =
    checklistItems.length > 0 && requiredModalItems.every((i) => i.status === 'terpenuhi');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Manajemen Pendaftaran Ujian Tugas Akhir</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Verifikasi checklist persyaratan ujian mahasiswa (pembuka kunci unggah berkas otomatis) serta validasi pendaftaran sidang akhir.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('registrations')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
              activeTab === 'registrations'
                ? 'bg-blue-700 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            Pendaftaran Sidang ({rows.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('checklists')}
            className={`px-3 py-1.5 rounded-md font-medium transition-colors ${
              activeTab === 'checklists'
                ? 'bg-blue-700 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            Checklist Mahasiswa ({approvedTheses.length})
          </button>
        </div>
      </div>

      {activeTab === 'registrations' ? (
        <DataTable
          data={rows}
          columns={columns}
          keyField={(r) => r.id}
          loading={loading}
          searchPlaceholder="Cari nama atau NIM mahasiswa..."
          searchFilter={(r, q) =>
            (r.student?.full_name || '').toLowerCase().includes(q) ||
            (r.student?.nim_nip || '').toLowerCase().includes(q) ||
            (r.thesis?.title || '').toLowerCase().includes(q)
          }
        />
      ) : (
        <DataTable
          data={approvedTheses}
          columns={checklistTableColumns}
          keyField={(t) => t.id}
          loading={loading}
          searchPlaceholder="Cari mahasiswa dengan judul disetujui..."
          searchFilter={(t, q) =>
            (t.student?.full_name || '').toLowerCase().includes(q) ||
            (t.student?.nim_nip || '').toLowerCase().includes(q) ||
            t.title.toLowerCase().includes(q)
          }
        />
      )}

      {/* Checklist Verification Modal */}
      <Modal
        open={Boolean(checklistTarget)}
        onClose={() => setChecklistTarget(null)}
        title="Verifikasi Checklist Persyaratan Ujian TA"
        maxWidth="2xl"
      >
        {checklistTarget && (
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {checklistTarget.studentName}{' '}
                  <span className="font-mono text-slate-500 font-normal">({checklistTarget.studentNim})</span>
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{checklistTarget.thesisTitle}</p>
              </div>
              <div className="shrink-0">
                <StatusBadge status={isModalUploadEligible ? 'upload_terbuka' : 'upload_terkunci'} />
              </div>
            </div>

            {checklistLoading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                Memuat status checklist...
              </div>
            ) : checklistItems.length === 0 ? (
              <p className="text-slate-500 py-4 text-center">
                Belum ada item persyaratan tahap Pendaftaran Ujian TA yang aktif.
              </p>
            ) : (
              <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
                {checklistItems.map((item) => {
                  const busy = verifyingKey?.startsWith(`${item.requirement_id}:`);
                  return (
                    <div
                      key={item.requirement_id}
                      className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="font-semibold text-slate-900 dark:text-slate-100">{item.title}</p>
                            <span className="text-[10px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-slate-500">
                              {item.is_required ? 'Wajib' : 'Opsional'}
                            </span>
                            <span className="text-[10px] font-mono text-slate-400">
                              ({item.evaluation_mode === 'system' ? 'Otomatis' : 'Manual'})
                            </span>
                          </div>
                          {item.detail_text && (
                            <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                              {item.detail_text}
                            </p>
                          )}
                          {item.student_note && (
                            <p className="text-[11px] text-blue-700 dark:text-cyan-400 mt-1">
                              Catatan Mahasiswa: &ldquo;{item.student_note}&rdquo;
                            </p>
                          )}
                        </div>
                        <StatusBadge status={item.status} />
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                        <input
                          type="text"
                          value={itemNotes[item.requirement_id] || ''}
                          onChange={(e) =>
                            setItemNotes((prev) => ({
                              ...prev,
                              [item.requirement_id]: e.target.value,
                            }))
                          }
                          placeholder="Catatan verifikator (wajib diisi jika Perlu Revisi)..."
                          className="flex-1 px-2.5 py-1.5 text-[11px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={Boolean(busy)}
                            onClick={() => handleVerifyChecklistItem(item, 'terpenuhi')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                          >
                            {verifyingKey === `${item.requirement_id}:terpenuhi` ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3" />
                            )}
                            Terpenuhi
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(busy)}
                            onClick={() => handleVerifyChecklistItem(item, 'perlu_revisi')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 disabled:opacity-50"
                          >
                            Revisi
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(busy)}
                            onClick={() => handleVerifyChecklistItem(item, 'belum_terpenuhi')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                          >
                            Reset
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {checklistLogs.length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <p className="font-semibold flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                  <History className="w-3.5 h-3.5" />
                  Riwayat Perubahan Checklist Terbaru
                </p>
                <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                  {checklistLogs.map((log) => (
                    <div
                      key={log.id}
                      className="text-[11px] flex items-center justify-between gap-2 text-slate-500 dark:text-slate-400"
                    >
                      <span className="truncate">
                        {log.changed_by_name || 'Sistem'}: {log.previous_status || '—'} →{' '}
                        <strong className="text-slate-700 dark:text-slate-200">{log.new_status}</strong>
                        {log.notes ? ` (${log.notes})` : ''}
                      </span>
                      <span className="font-mono shrink-0">{formatDateTime(log.created_at)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Registration Decision Modal */}
      <Modal open={Boolean(active)} onClose={() => setActive(null)} title="Verifikasi Pendaftaran Ujian TA">
        <div className="space-y-4 text-xs">
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Catatan verifikasi..."
            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => handleDecision('rejected')} className="px-3 py-2 rounded-lg border border-rose-200 text-rose-700">Tolak</button>
            <button type="button" onClick={() => handleDecision('revision_required')} className="px-3 py-2 rounded-lg border border-amber-200 text-amber-700">Revisi</button>
            <button type="button" onClick={() => handleDecision('approved')} className="px-4 py-2 font-medium rounded-lg bg-emerald-600 text-white">Approve</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
