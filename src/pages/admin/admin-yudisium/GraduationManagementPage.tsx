import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Award, GraduationCap, Loader2 } from 'lucide-react';
import { GraduationCertificatesPanel } from '../../../components/admin/GraduationCertificatesPanel';
import { DataTable, type ColumnDef } from '../../../components/ui/DataTable';
import { Modal } from '../../../components/ui/Modal';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import {
  ensureInitialCertificateIfEligible,
  issueGraduationCertificate,
} from '../../../lib/certificateService';
import { logActivity, sendNotification, supabase } from '../../../lib/supabase';
import { cn, formatDate } from '../../../lib/utils';
import type {
  GraduationCertificate,
  GraduationRecord,
  GraduationStatus,
} from '../../../types/database';

export function GraduationManagementPage() {
  const { profile, activePeriod } = useAuth();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<'yudisium' | 'certificates'>('yudisium');
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<GraduationRecord[]>([]);
  const [certificates, setCertificates] = useState<GraduationCertificate[]>([]);
  const [active, setActive] = useState<GraduationRecord | null>(null);
  const [yudisiumPeriod, setYudisiumPeriod] = useState('');
  const [gradDate, setGradDate] = useState('');
  const [certNo, setCertNo] = useState('');
  const [notes, setNotes] = useState('');
  const [savingDecision, setSavingDecision] = useState(false);
  const autoEnsuredRef = useRef<Record<string, boolean>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    const [{ data: gradData }, { data: certData }] = await Promise.all([
      supabase
        .from('graduation_records')
        .select(
          '*, student:profiles!graduation_records_student_id_fkey(*, program:programs(*, department:departments(*)), department:departments(*)), thesis:thesis_submissions(*)'
        )
        .order('created_at', { ascending: false }),
      supabase
        .from('graduation_certificates')
        .select('*, issuer:profiles!graduation_certificates_issued_by_fkey(*)')
        .order('version', { ascending: false }),
    ]);
    setRows((gradData || []) as GraduationRecord[]);
    setCertificates((certData || []) as GraduationCertificate[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();

    const channel = supabase
      .channel('admin_graduation_certificates_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'graduation_records' }, loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'graduation_certificates' }, loadData)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData]);

  const graduatedRows = useMemo(
    () => rows.filter((r) => r.status === 'graduated'),
    [rows]
  );

  useEffect(() => {
    if (loading || !profile?.id || graduatedRows.length === 0) return;

    const missing = graduatedRows.filter(
      (r) =>
        !certificates.some((c) => c.graduation_record_id === r.id) &&
        !autoEnsuredRef.current[r.id]
    );
    if (missing.length === 0) return;

    const syncMissing = async () => {
      let issuedAny = false;
      for (const rec of missing) {
        autoEnsuredRef.current[rec.id] = true;
        const created = await ensureInitialCertificateIfEligible({
          graduationRecordId: rec.id,
          actorProfileId: profile.id,
        });
        if (created) issuedAny = true;
      }
      if (issuedAny) {
        loadData();
      }
    };

    syncMissing();
  }, [loading, graduatedRows, certificates, profile?.id, loadData]);

  const handleDecision = async (status: GraduationStatus) => {
    if (!profile || !active || savingDecision) return;
    setSavingDecision(true);

    const effectiveGradDate =
      status === 'graduated'
        ? gradDate || active.graduation_date || new Date().toISOString().slice(0, 10)
        : gradDate || null;

    const { error } = await supabase
      .from('graduation_records')
      .update({
        status,
        yudisium_period: yudisiumPeriod.trim() || active.yudisium_period,
        graduation_date: effectiveGradDate,
        certificate_number: certNo.trim() || null,
        admin_notes: notes.trim() || null,
        validated_by: profile.id,
        validated_at: new Date().toISOString(),
      })
      .eq('id', active.id);

    if (error) {
      setSavingDecision(false);
      showToast('Gagal memperbarui yudisium', 'error', error.message);
      return;
    }

    if (status === 'graduated') {
      await supabase
        .from('thesis_submissions')
        .update({ current_stage: 'completed' })
        .eq('id', active.thesis_id);
      await supabase
        .from('profiles')
        .update({ academic_status: 'graduated' })
        .eq('id', active.student_id);
    }

    await sendNotification({
      userId: active.student_id,
      title: status === 'graduated' ? 'Kelulusan Yudisium Divalidasi' : `Status Yudisium: ${status.toUpperCase()}`,
      message: notes.trim() || `Status pengajuan yudisium Anda diperbarui menjadi ${status}.`,
      category: 'graduation',
    });
    await logActivity(`yudisium_${status}`, 'graduation_records', active.id, { certNo });

    if (status === 'graduated') {
      const hasExistingCert = certificates.some((c) => c.graduation_record_id === active.id);
      if (!hasExistingCert) {
        const certRes = await issueGraduationCertificate({
          graduationRecordId: active.id,
          actorProfileId: profile.id,
          isReissue: false,
          customCertificateNumber: certNo.trim() || undefined,
          customIssueDate: effectiveGradDate || undefined,
          notifyStudent: true,
        });
        if (certRes.error) {
          showToast(
            'Yudisium divalidasi, namun pembuatan sertifikat otomatis terkendala',
            'warning',
            certRes.error
          );
        } else if (certRes.data) {
          showToast(
            'Mahasiswa dinyatakan lulus & Sertifikat PDF diterbitkan otomatis',
            'success',
            `Nomor Sertifikat: ${certRes.data.certificate_number}`
          );
        }
      } else {
        showToast('Status yudisium diperbarui menjadi Graduated', 'success');
      }
    } else {
      showToast('Status yudisium diperbarui', 'success');
    }

    setSavingDecision(false);
    setActive(null);
    loadData();
  };

  const columns: ColumnDef<GraduationRecord>[] = [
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
      key: 'score',
      header: 'Nilai Akhir',
      align: 'right',
      render: (r) => (
        <span className="font-mono tabular-nums">
          {r.final_score ?? '—'} ({r.final_grade || '—'})
        </span>
      ),
    },
    {
      key: 'period',
      header: 'Periode & Tgl Lulus',
      render: (r) => (
        <div>
          <p>{r.yudisium_period || '—'}</p>
          <p className="text-[11px] font-mono text-slate-500">{formatDate(r.graduation_date)}</p>
        </div>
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
      render: (r) => {
        const hasCert = certificates.some((c) => c.graduation_record_id === r.id);
        return (
          <div className="inline-flex items-center gap-1.5">
            {r.status === 'graduated' && hasCert && (
              <button
                type="button"
                onClick={() => setActiveTab('certificates')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-emerald-200 dark:border-emerald-900/60 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
              >
                <Award className="w-3.5 h-3.5" />
                <span>Sertifikat</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setActive(r);
                setYudisiumPeriod(r.yudisium_period || activePeriod?.name || 'Yudisium Periode Berjalan');
                setGradDate(r.graduation_date || new Date().toISOString().slice(0, 10));
                setCertNo(r.certificate_number || '');
                setNotes(r.admin_notes || '');
              }}
              className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 hover:bg-blue-800 text-white"
            >
              Validasi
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
          <h1 className="text-xl font-bold tracking-tight">Graduation & Yudisium Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Periksa persyaratan yudisium, validasi kelulusan resmi, serta kelola sertifikat kelulusan Tugas Akhir.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 self-start">
          <button
            type="button"
            onClick={() => setActiveTab('yudisium')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap',
              activeTab === 'yudisium'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            )}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            <span>Validasi Yudisium ({rows.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('certificates')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap',
              activeTab === 'certificates'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            )}
          >
            <Award className="w-3.5 h-3.5" />
            <span>Sertifikat Kelulusan ({graduatedRows.length})</span>
          </button>
        </div>
      </div>

      {activeTab === 'yudisium' ? (
        <DataTable data={rows} columns={columns} keyField={(r) => r.id} loading={loading} />
      ) : (
        <GraduationCertificatesPanel
          graduatedRecords={graduatedRows}
          certificates={certificates}
          loading={loading}
          onRefresh={loadData}
        />
      )}

      <Modal open={Boolean(active)} onClose={() => !savingDecision && setActive(null)} title="Validasi Yudisium Mahasiswa">
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Periode Yudisium</label>
              <input
                type="text"
                value={yudisiumPeriod}
                onChange={(e) => setYudisiumPeriod(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Tanggal Kelulusan</label>
              <input
                type="date"
                value={gradDate}
                onChange={(e) => setGradDate(e.target.value)}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium mb-1">Nomor Sertifikat / SK Yudisium (Opsional, otomatis mengikuti format jika kosong)</label>
              <input
                type="text"
                value={certNo}
                onChange={(e) => setCertNo(e.target.value)}
                placeholder="Kosongkan untuk penomoran otomatis"
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Catatan</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={savingDecision}
              onClick={() => handleDecision('revision_required')}
              className="px-3 py-2 rounded-lg border border-amber-200 text-amber-700 disabled:opacity-50"
            >
              Revisi
            </button>
            <button
              type="button"
              disabled={savingDecision}
              onClick={() => handleDecision('approved')}
              className="px-3 py-2 rounded-lg border border-blue-200 text-blue-700 disabled:opacity-50"
            >
              Approve Yudisium
            </button>
            <button
              type="button"
              disabled={savingDecision}
              onClick={() => handleDecision('graduated')}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
            >
              {savingDecision && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Validasi Lulus (Graduated)</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
