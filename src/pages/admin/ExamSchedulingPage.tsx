import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ClipboardCheck,
  FileBadge2,
  History,
  Loader2,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { DecreeIssuanceModal } from '../../components/admin/DecreeIssuanceModal';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  ensureInitialDecreeIfEligible,
  formatLecturerAcademicName,
  issueOfficialDecree,
  syncCompletedExamSchedules,
} from '../../lib/decreeService';
import { logActivity, sendNotification, supabase } from '../../lib/supabase';
import { computeEffectiveExamStatus, formatDate, formatDateTime } from '../../lib/utils';
import type {
  DefenseChecklistItem,
  DefenseChecklistLog,
  DefenseChecklistStatus,
  DefenseRegistration,
  ExamRegistrationStatus,
  ExamSchedule,
  ExaminerAssignment,
  OfficialDecree,
  Profile,
  ThesisSubmission,
  ThesisSupervisor,
} from '../../types/database';

// ==========================================
// 1. Admin Ujian Tugas Akhir Registration Management
// ==========================================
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

// ==========================================
// 3. Exam Scheduling with Conflict Detection
// ==========================================
export function ExamSchedulingPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [schedules, setSchedules] = useState<ExamSchedule[]>([]);
  const [theses, setTheses] = useState<ThesisSubmission[]>([]);
  const [lecturers, setLecturers] = useState<Profile[]>([]);
  const [supervisorPairs, setSupervisorPairs] = useState<ThesisSupervisor[]>([]);
  const [defenseRegs, setDefenseRegs] = useState<DefenseRegistration[]>([]);
  const [decrees, setDecrees] = useState<OfficialDecree[]>([]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExamSchedule | null>(null);
  const [thesisId, setThesisId] = useState('');
  const [examDate, setExamDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('10:30');
  const [roomName, setRoomName] = useState('');
  const [examiner1Id, setExaminer1Id] = useState('');
  const [examiner2Id, setExaminer2Id] = useState('');
  const [conflicts, setConflicts] = useState<Array<{ conflict_type: string; conflict_detail: string }>>([]);
  const [saving, setSaving] = useState(false);
  const [decreeModalThesis, setDecreeModalThesis] = useState<ThesisSubmission | null>(null);
  const autoIssuedCompletedRef = useRef<Set<string>>(new Set());

  const loadData = useCallback(async (withLoader = true) => {
    if (withLoader) setLoading(true);
    await syncCompletedExamSchedules();

    const [{ data: schedData }, { data: thData }, { data: lecData }, { data: supData }, { data: defData }, { data: decData }] =
      await Promise.all([
        supabase
          .from('exam_schedules')
          .select(
            '*, student:profiles!exam_schedules_student_id_fkey(*), thesis:thesis_submissions(*), examiners:examiner_assignments(*, lecturer:profiles!examiner_assignments_lecturer_id_fkey(*))'
          )
          .eq('exam_type', 'defense')
          .order('exam_date', { ascending: true }),
        supabase
          .from('thesis_submissions')
          .select('*, student:profiles!thesis_submissions_student_id_fkey(*, program:programs(*, department:departments(*)), department:departments(*)), program:programs(*, department:departments(*))')
          .eq('status', 'approved'),
        supabase
          .from('profiles')
          .select('*')
          .eq('role_code', 'examiner')
          .eq('is_active', true)
          .order('full_name'),
        supabase
          .from('thesis_supervisors')
          .select('thesis_id, lecturer_id')
          .eq('status', 'active'),
        supabase
          .from('defense_registrations')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase
          .from('official_decrees')
          .select('*')
          .eq('decree_type', 'sk_penguji')
          .order('version_number', { ascending: false }),
      ]);

    const normalizedSchedules = ((schedData || []) as ExamSchedule[]).map((s) => ({
      ...s,
      status: computeEffectiveExamStatus(s),
    }));
    const currentDecrees = (decData || []) as OfficialDecree[];

    setSchedules(normalizedSchedules);
    setTheses((thData || []) as ThesisSubmission[]);
    setLecturers((lecData || []) as Profile[]);
    setSupervisorPairs((supData || []) as ThesisSupervisor[]);
    setDefenseRegs((defData || []) as DefenseRegistration[]);
    setDecrees(currentDecrees);
    if (withLoader) setLoading(false);

    // Auto-issue SK Penguji once when an exam schedule reaches Selesai (completed) and has no active SK yet
    const completedNeedingSk = normalizedSchedules.filter((s) => {
      const hasValidExaminer = (s.examiners || []).some((e) => Boolean(e.lecturer_id));
      const alreadyHasSk = currentDecrees.some((d) => d.thesis_id === s.thesis_id && d.is_latest);
      return (
        s.status === 'completed' &&
        hasValidExaminer &&
        !alreadyHasSk &&
        !autoIssuedCompletedRef.current.has(s.thesis_id)
      );
    });

    if (completedNeedingSk.length > 0) {
      let anyCreated = false;
      for (const sched of completedNeedingSk) {
        autoIssuedCompletedRef.current.add(sched.thesis_id);
        const created = await ensureInitialDecreeIfEligible({
          thesisId: sched.thesis_id,
          decreeType: 'sk_penguji',
          actorProfileId: profile?.id || null,
          isAdminAction: true,
        });
        if (created) anyCreated = true;
      }
      if (anyCreated) {
        const { data: refreshedDec } = await supabase
          .from('official_decrees')
          .select('*')
          .eq('decree_type', 'sk_penguji')
          .order('version_number', { ascending: false });
        if (refreshedDec) {
          setDecrees(refreshedDec as OfficialDecree[]);
        }
      }
    }
  }, [profile?.id]);

  useEffect(() => {
    loadData();
    const timer = window.setInterval(() => {
      loadData(false);
    }, 30000);
    const onFocus = () => loadData(false);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [loadData]);

  const supervisorIdsForThesis = new Set(
    supervisorPairs.filter((s) => s.thesis_id === thesisId).map((s) => s.lecturer_id)
  );
  const eligibleExaminers = lecturers.filter((l) => !supervisorIdsForThesis.has(l.id));
  const selectedExaminer1 = lecturers.find((l) => l.id === examiner1Id) || null;
  const selectedExaminer2 = lecturers.find((l) => l.id === examiner2Id) || null;

  const checkConflicts = useCallback(async () => {
    const selectedThesis = theses.find((t) => t.id === thesisId);
    if (!selectedThesis || !examDate || !startTime || !endTime || !roomName.trim()) {
      setConflicts([]);
      return;
    }
    const lecIds = [examiner1Id, examiner2Id].filter(Boolean);
    const { data } = await supabase.rpc('check_exam_schedule_conflicts', {
      p_exam_date: examDate,
      p_start_time: startTime,
      p_end_time: endTime,
      p_room_name: roomName.trim(),
      p_student_id: selectedThesis.student_id,
      p_lecturer_ids: lecIds,
      p_exclude_schedule_id: editing?.id || null,
    });
    setConflicts((data || []) as Array<{ conflict_type: string; conflict_detail: string }>);
  }, [theses, thesisId, examDate, startTime, endTime, roomName, examiner1Id, examiner2Id, editing]);

  useEffect(() => {
    if (modalOpen) checkConflicts();
  }, [modalOpen, checkConflicts]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedThesis = theses.find((t) => t.id === thesisId);
    if (!profile || !selectedThesis) return;

    if (!examiner1Id) {
      showToast('Penguji 1 wajib dipilih', 'warning', 'Tentukan minimal Dosen Penguji 1 sebelum menyimpan jadwal.');
      return;
    }

    if (examiner2Id && examiner2Id === examiner1Id) {
      showToast('Penguji 1 dan Penguji 2 tidak boleh sama', 'warning', 'Pilih dosen penguji yang berbeda atau kosongkan Penguji 2.');
      return;
    }

    if (conflicts.length > 0) {
      showToast('Terdeteksi bentrok jadwal', 'error', conflicts[0].conflict_detail);
      return;
    }

    setSaving(true);
    const nextComputedStatus = computeEffectiveExamStatus({
      status: editing ? 'rescheduled' : 'scheduled',
      exam_date: examDate,
      end_time: endTime,
    });

    const payload = {
      thesis_id: selectedThesis.id,
      student_id: selectedThesis.student_id,
      exam_type: 'defense' as const,
      exam_date: examDate,
      start_time: startTime,
      end_time: endTime,
      room_name: roomName.trim(),
      status: nextComputedStatus,
      created_by: profile.id,
    };

    const { data: saved, error } = editing
      ? await supabase.from('exam_schedules').update(payload).eq('id', editing.id).select('*').single()
      : await supabase.from('exam_schedules').insert(payload).select('*').single();

    if (error || !saved) {
      setSaving(false);
      showToast('Gagal menyimpan jadwal ujian', 'error', error?.message);
      return;
    }

    await supabase.from('examiner_assignments').delete().eq('schedule_id', saved.id);
    const examinerRows: Array<{
      schedule_id: string;
      thesis_id: string;
      lecturer_id: string;
      examiner_role: 'examiner_1' | 'examiner_2';
      assigned_by: string;
    }> = [
      {
        schedule_id: saved.id,
        thesis_id: selectedThesis.id,
        lecturer_id: examiner1Id,
        examiner_role: 'examiner_1',
        assigned_by: profile.id,
      },
    ];
    if (examiner2Id) {
      examinerRows.push({
        schedule_id: saved.id,
        thesis_id: selectedThesis.id,
        lecturer_id: examiner2Id,
        examiner_role: 'examiner_2',
        assigned_by: profile.id,
      });
    }

    if (examinerRows.length > 0) {
      await supabase.from('examiner_assignments').insert(examinerRows);
    }

    await sendNotification({
      userId: selectedThesis.student_id,
      title: editing ? 'Perubahan Jadwal Ujian TA' : 'Jadwal Ujian Tugas Akhir Ditetapkan',
      message: `${formatDate(examDate)} pukul ${startTime}–${endTime} WIB di ${roomName}.`,
      category: 'schedule',
      entityType: 'exam_schedules',
      entityId: saved.id,
    });
    for (const lid of [examiner1Id, examiner2Id].filter(Boolean)) {
      await sendNotification({
        userId: lid,
        title: 'Penugasan Penguji Ujian Tugas Akhir',
        message: `Mahasiswa: ${selectedThesis.student?.full_name} · ${formatDate(examDate)} (${startTime}–${endTime} WIB) di ${roomName}.`,
        category: 'schedule',
      });
    }
    await logActivity(editing ? 'update_exam_schedule' : 'create_exam_schedule', 'exam_schedules', saved.id, {
      room_name: roomName,
      exam_date: examDate,
    });

    const hadPreviousDefenseDecree = decrees.some((d) => d.thesis_id === selectedThesis.id);
    const defReg = defenseRegs.find((d) => d.thesis_id === selectedThesis.id) || null;
    const isDefApproved = !defReg || ['approved', 'scheduled', 'completed'].includes(defReg.status);

    setModalOpen(false);
    setEditing(null);

    if (examinerRows.length > 0 && isDefApproved) {
      if (!hadPreviousDefenseDecree) {
        const { error: decErr } = await issueOfficialDecree({
          thesisId: selectedThesis.id,
          decreeType: 'sk_penguji',
          actorProfileId: profile.id,
          isAdminAction: true,
          notifyStudent: true,
        });
        setSaving(false);
        if (decErr) {
          showToast('Jadwal disimpan, namun penerbitan SK Penguji gagal', 'warning', decErr);
        } else {
          showToast('Jadwal Ujian TA disimpan & SK Penguji otomatis diterbitkan', 'success');
        }
        await loadData();
        return;
      } else {
        await supabase
          .from('official_decrees')
          .update({ needs_reissue: true })
          .eq('thesis_id', selectedThesis.id)
          .eq('decree_type', 'sk_penguji')
          .eq('is_latest', true);
        setSaving(false);
        showToast(
          'Jadwal & penguji diperbarui',
          'info',
          'Silakan terbitkan ulang SK Penguji agar dokumen resmi terbaru tersimpan.'
        );
        await loadData();
        setDecreeModalThesis(selectedThesis);
        return;
      }
    }

    setSaving(false);
    showToast('Jadwal Ujian TA disimpan & notifikasi terkirim', 'success');
    loadData();
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from('exam_schedules').delete().eq('id', id);
    if (error) {
      showToast('Gagal menghapus jadwal', 'error', error.message);
      return;
    }
    await logActivity('delete_exam_schedule', 'exam_schedules', id, {});
    showToast('Jadwal ujian dihapus', 'success');
    loadData();
  };

  const columns: ColumnDef<ExamSchedule>[] = [
    {
      key: 'student',
      header: 'Mahasiswa & Jenis',
      render: (r) => (
        <div>
          <p className="font-medium">{r.student?.full_name}</p>
          <p className="text-[11px] text-slate-500">Ujian Tugas Akhir</p>
        </div>
      ),
    },
    {
      key: 'datetime',
      header: 'Tanggal & Waktu',
      render: (r) => (
        <span className="font-mono tabular-nums">
          {formatDate(r.exam_date)} · {r.start_time.slice(0, 5)}–{r.end_time.slice(0, 5)}
        </span>
      ),
    },
    {
      key: 'room',
      header: 'Ruangan',
      render: (r) => <span className="font-medium">{r.room_name}</span>,
    },
    {
      key: 'examiners',
      header: 'Penguji',
      render: (r) => {
        const validExaminers = (r.examiners || []).filter((ex) => Boolean(ex.lecturer_id && ex.lecturer?.full_name));
        if (validExaminers.length === 0) {
          return <span className="text-[11px] text-slate-400">Belum ditetapkan</span>;
        }
        return (
          <div className="text-[11px] space-y-0.5">
            {validExaminers.map((ex) => (
              <p key={ex.id}>
                <span className="text-slate-400">
                  {ex.examiner_role === 'examiner_1'
                    ? 'Penguji 1:'
                    : ex.examiner_role === 'examiner_2'
                      ? 'Penguji 2:'
                      : 'Penguji:'}
                </span>{' '}
                {formatLecturerAcademicName(ex.lecturer)}
              </p>
            ))}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={computeEffectiveExamStatus(r)} />,
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => {
        const th = theses.find((t) => t.id === r.thesis_id) || r.thesis || null;
        const latestSk = decrees.find((d) => d.thesis_id === r.thesis_id && d.is_latest);
        const canIssueSk = r.exam_type === 'defense' && (r.examiners?.length || 0) > 0 && Boolean(th);
        return (
          <div className="inline-flex items-center gap-1.5">
            {canIssueSk && th && (
              <button
                type="button"
                onClick={() => setDecreeModalThesis(th)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <FileBadge2 className="w-3.5 h-3.5 text-blue-600" />
                {latestSk?.needs_reissue ? 'Terbitkan Ulang SK' : latestSk ? 'Kelola SK' : 'Terbitkan SK'}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditing(r);
                setThesisId(r.thesis_id);
                setExamDate(r.exam_date);
                setStartTime(r.start_time.slice(0, 5));
                setEndTime(r.end_time.slice(0, 5));
                setRoomName(r.room_name);
                const e1 = r.examiners?.find((e) => e.examiner_role === 'examiner_1');
                const ch = r.examiners?.find((e) => e.examiner_role === 'chair');
                const e2 = r.examiners?.find((e) => e.examiner_role === 'examiner_2');
                setExaminer1Id(e1?.lecturer_id || ch?.lecturer_id || '');
                setExaminer2Id(e2?.lecturer_id || '');
                setModalOpen(true);
              }}
              className="px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700"
            >
              Ubah
            </button>
            <button
              type="button"
              onClick={() => handleDelete(r.id)}
              className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Penjadwalan Ujian Tugas Akhir</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Atur jadwal Ujian Tugas Akhir dan Dewan Penguji. Status otomatis berubah menjadi Selesai setelah waktu ujian berakhir (WIB) dan SK Penguji diterbitkan otomatis.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setThesisId(theses[0]?.id || '');
            setRoomName('Ruang Ujian TA 1');
            setExaminer1Id('');
            setExaminer2Id('');
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
        >
          <CalendarPlus className="w-3.5 h-3.5" />
          Buat Jadwal Ujian TA
        </button>
      </div>

      <DataTable
        data={schedules}
        columns={columns}
        keyField={(r) => r.id}
        loading={loading}
        searchPlaceholder="Cari mahasiswa atau ruangan..."
        searchFilter={(r, q) =>
          (r.student?.full_name || '').toLowerCase().includes(q) ||
          r.room_name.toLowerCase().includes(q)
        }
      />

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Ubah Jadwal Ujian TA' : 'Buat Jadwal Ujian Tugas Akhir'}
        maxWidth="lg"
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          {conflicts.length > 0 && (
            <div className="p-3.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200 space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                Bentrok Jadwal Terdeteksi
              </p>
              {conflicts.map((c, idx) => (
                <p key={idx}>• {c.conflict_detail}</p>
              ))}
            </div>
          )}

          {eligibleExaminers.length === 0 && (
            <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900/50 bg-amber-50 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300">
              Belum ada akun dosen aktif dengan peran <strong>Dosen Penguji</strong> untuk mahasiswa terpilih. Tetapkan peran penguji di menu Manajemen Dosen.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block font-medium mb-1">Mahasiswa / Judul Tugas Akhir *</label>
              <select
                required
                value={thesisId}
                onChange={(e) => setThesisId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">-- Pilih Mahasiswa --</option>
                {theses.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.student?.full_name} ({t.student?.nim_nip}) — {t.title.slice(0, 50)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium mb-1">Jenis Ujian</label>
              <div className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 font-medium text-slate-700 dark:text-slate-200">
                Ujian Tugas Akhir
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Ruangan / Lokasi *</label>
              <input
                type="text"
                required
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Tanggal *</label>
              <input
                type="date"
                required
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium mb-1">Mulai (WIB) *</label>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Selesai (WIB) *</label>
                <input
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium mb-1">Penguji 1 *</label>
              <select
                required
                value={examiner1Id}
                onChange={(e) => {
                  const val = e.target.value;
                  setExaminer1Id(val);
                  if (val && examiner2Id === val) {
                    setExaminer2Id('');
                  }
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">-- Pilih Penguji 1 --</option>
                {eligibleExaminers.map((l) => (
                  <option key={l.id} value={l.id}>
                    {formatLecturerAcademicName(l)} ({l.nim_nip || 'NIP -'})
                  </option>
                ))}
              </select>
              {selectedExaminer1 && (
                <div className="mt-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 px-2.5 py-1.5 text-[11px] space-y-0.5">
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    {formatLecturerAcademicName(selectedExaminer1)}
                  </p>
                  <p className="font-mono text-slate-500">
                    NIP/NIDN: {selectedExaminer1.nim_nip || '—'}
                    {selectedExaminer1.research_field ? ` · ${selectedExaminer1.research_field}` : ''}
                  </p>
                </div>
              )}
            </div>

            <div>
              <label className="block font-medium mb-1">Penguji 2 (Opsional)</label>
              <select
                value={examiner2Id}
                onChange={(e) => setExaminer2Id(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">-- Tidak Ada Penguji 2 --</option>
                {eligibleExaminers
                  .filter((l) => l.id !== examiner1Id)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {formatLecturerAcademicName(l)} ({l.nim_nip || 'NIP -'})
                    </option>
                  ))}
              </select>
              {selectedExaminer2 && (
                <div className="mt-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 px-2.5 py-1.5 text-[11px] space-y-0.5">
                  <p className="font-semibold text-slate-800 dark:text-slate-100">
                    {formatLecturerAcademicName(selectedExaminer2)}
                  </p>
                  <p className="font-mono text-slate-500">
                    NIP/NIDN: {selectedExaminer2.nim_nip || '—'}
                    {selectedExaminer2.research_field ? ` · ${selectedExaminer2.research_field}` : ''}
                  </p>
                </div>
              )}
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
              disabled={saving || conflicts.length > 0 || !examiner1Id}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Simpan Jadwal
            </button>
          </div>
        </form>
      </Modal>

      <DecreeIssuanceModal
        open={Boolean(decreeModalThesis)}
        onClose={() => setDecreeModalThesis(null)}
        thesis={decreeModalThesis}
        decreeType="sk_penguji"
        existingDecrees={decreeModalThesis ? decrees.filter((d) => d.thesis_id === decreeModalThesis.id) : []}
        onIssued={() => loadData(false)}
      />
    </div>
  );
}

// ==========================================
// 4. Examiner Management View
// ==========================================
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
