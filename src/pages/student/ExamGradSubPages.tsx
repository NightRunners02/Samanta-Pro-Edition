import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileCheck2,
  Loader2,
  Send,
  Users,
} from 'lucide-react';
import { ThesisRevisionStatusPanel } from '../../components/shared/ThesisRevisionStatusPanel';
import { GraduationCertificateSection } from '../../components/student/GraduationCertificateSection';
import { EmptyState } from '../../components/ui/EmptyState';
import { FileUploadField } from '../../components/ui/FileUploadField';
import {
  RealtimeDocumentPreviewPanel,
  SavedDocumentCard,
} from '../../components/ui/RealtimeDocumentPreviewPanel';
import { TableSkeleton } from '../../components/ui/Skeleton';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { syncCompletedExamSchedules } from '../../lib/decreeService';
import { logActivity, sendNotification, supabase, uploadPrivateDocument } from '../../lib/supabase';
import {
  REVISION_STATUS_LABELS,
  computeEffectiveExamStatus,
  formatDate,
  formatDateTime,
  getLetterGrade,
  isRevisionConfirmedOrCompleted,
} from '../../lib/utils';
import type {
  ExamSchedule,
  ExamScore,
  ExaminerAssignment,
  GraduationCertificate,
  GraduationRecord,
  ThesisDocument,
  ThesisRevision,
  ThesisSubmission,
  ThesisSupervisor,
} from '../../types/database';

function getExaminerRoleLabel(role: string): string {
  switch (role) {
    case 'examiner_1':
      return 'Penguji 1';
    case 'examiner_2':
      return 'Penguji 2';
    case 'chair':
      return 'Penguji';
    default:
      return 'Penguji';
  }
}

export function ExamSchedulePage() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [thesis, setThesis] = useState<ThesisSubmission | null>(null);
  const [schedule, setSchedule] = useState<ExamSchedule | null>(null);
  const [examiners, setExaminers] = useState<ExaminerAssignment[]>([]);

  const loadData = useCallback(async (opts?: { silent?: boolean }) => {
    if (!profile?.id) return;
    if (!opts?.silent) setLoading(true);

    await syncCompletedExamSchedules();

    const { data: tData } = await supabase
      .from('thesis_submissions')
      .select('*')
      .eq('student_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const currentThesis = (tData as ThesisSubmission) || null;
    setThesis(currentThesis);

    if (currentThesis) {
      const { data: schedData } = await supabase
        .from('exam_schedules')
        .select('*')
        .eq('thesis_id', currentThesis.id)
        .eq('exam_type', 'defense')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const rawSched = (schedData as ExamSchedule) || null;
      const sched = rawSched
        ? { ...rawSched, status: computeEffectiveExamStatus(rawSched) }
        : null;
      setSchedule(sched);

      if (sched) {
        const { data: exData } = await supabase
          .from('examiner_assignments')
          .select('*, lecturer:profiles!examiner_assignments_lecturer_id_fkey(*)')
          .eq('schedule_id', sched.id)
          .in('examiner_role', ['examiner_1', 'examiner_2', 'chair']);
        const filtered = ((exData || []) as ExaminerAssignment[]).filter((ex) =>
          Boolean(ex.lecturer_id && ex.lecturer?.full_name)
        );
        setExaminers(filtered);
      } else {
        setExaminers([]);
      }
    }
    if (!opts?.silent) setLoading(false);
  }, [profile?.id]);

  useEffect(() => {
    loadData();
    if (!profile?.id) return;
    const channel = supabase
      .channel(`student_exam_schedule_${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_schedules', filter: `student_id=eq.${profile.id}` }, () => loadData({ silent: true }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'examiner_assignments' }, () => loadData({ silent: true }))
      .subscribe();

    const timer = window.setInterval(() => {
      loadData({ silent: true });
    }, 30000);
    const onFocus = () => loadData({ silent: true });
    window.addEventListener('focus', onFocus);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      supabase.removeChannel(channel);
    };
  }, [loadData, profile?.id]);

  if (loading) return <TableSkeleton rows={4} columns={3} />;

  if (!thesis || !schedule) {
    return (
      <EmptyState
        icon={CalendarClock}
        title="Jadwal Ujian TA Belum Tersedia"
        description="Jadwal pelaksanaan Ujian Tugas Akhir dan daftar dosen penguji akan tampil di sini setelah ditetapkan oleh Admin Program Studi."
      />
    );
  }

  const effectiveStatus = computeEffectiveExamStatus(schedule);

  return (
    <div className="space-y-6 max-w-5xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Jadwal Ujian Tugas Akhir</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Informasi pelaksanaan ujian, lokasi atau tautan daring, serta dewan dosen penguji Anda.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={effectiveStatus} />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">Judul Tugas Akhir</p>
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{thesis.title}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-slate-100 dark:border-slate-800 pt-4 text-xs">
          <div>
            <p className="text-slate-500 dark:text-slate-400">Tanggal Ujian</p>
            <p className="font-mono font-semibold text-sm mt-1">{formatDate(schedule.exam_date)}</p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Waktu Pelaksanaan</p>
            <p className="font-mono font-semibold text-sm mt-1 tabular-nums">
              {schedule.start_time.slice(0, 5)} – {schedule.end_time.slice(0, 5)} WIB
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Ruang / Lokasi</p>
            <p className="font-semibold text-sm mt-1">{schedule.room_name}</p>
          </div>
        </div>

        {schedule.meeting_link && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 flex items-center justify-between gap-3 text-xs">
            <div className="min-w-0">
              <p className="text-slate-500">Tautan Ujian Daring</p>
              <p className="font-mono truncate mt-0.5">{schedule.meeting_link}</p>
            </div>
            <a
              href={schedule.meeting_link}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-medium shrink-0"
            >
              <span>Buka Tautan</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        {schedule.notes && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs">
            <p className="font-medium text-slate-700 dark:text-slate-300">Catatan Jadwal:</p>
            <p className="text-slate-600 dark:text-slate-400 mt-0.5">{schedule.notes}</p>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-blue-700 dark:text-cyan-400" />
          <h2 className="text-sm font-semibold">Dewan Dosen Penguji</h2>
        </div>

        {examiners.length === 0 ? (
          <p className="text-xs text-slate-500">Dewan dosen penguji sedang dalam proses penetapan oleh admin.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {examiners.map((ex) => (
              <div
                key={ex.id}
                className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 space-y-1 text-xs"
              >
                <p className="font-mono text-[11px] text-blue-700 dark:text-cyan-400 font-semibold">
                  {getExaminerRoleLabel(ex.examiner_role)}
                </p>
                <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {ex.lecturer?.full_name || 'Dosen Penguji'}
                </p>
                {ex.lecturer?.nim_nip && (
                  <p className="text-[11px] font-mono text-slate-500">NIP: {ex.lecturer.nim_nip}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function ExamScoresPage() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [thesis, setThesis] = useState<ThesisSubmission | null>(null);
  const [scores, setScores] = useState<ExamScore[]>([]);
  const [examiners, setExaminers] = useState<ExaminerAssignment[]>([]);

  const loadData = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);

    const { data: tData } = await supabase
      .from('thesis_submissions')
      .select('*')
      .eq('student_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const currentThesis = (tData as ThesisSubmission) || null;
    setThesis(currentThesis);

    if (currentThesis) {
      const [{ data: scoreData }, { data: exData }] = await Promise.all([
        supabase
          .from('exam_scores')
          .select('*, examiner:profiles!exam_scores_examiner_id_fkey(*)')
          .eq('thesis_id', currentThesis.id),
        supabase
          .from('examiner_assignments')
          .select('*, lecturer:profiles!examiner_assignments_lecturer_id_fkey(*)')
          .eq('thesis_id', currentThesis.id)
          .in('examiner_role', ['chair', 'examiner_1', 'examiner_2']),
      ]);
      setScores((scoreData || []) as ExamScore[]);
      setExaminers((exData || []) as ExaminerAssignment[]);
    }
    setLoading(false);
  }, [profile?.id]);

  useEffect(() => {
    loadData();
    if (!profile?.id) return;
    const channel = supabase
      .channel(`student_exam_scores_${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_scores' }, loadData)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData, profile?.id]);

  if (loading) return <TableSkeleton rows={5} columns={4} />;

  if (!thesis || scores.length === 0) {
    return (
      <EmptyState
        icon={ClipboardCheck}
        title="Penilaian Ujian Belum Tersedia"
        description="Nilai evaluasi dari dewan dosen penguji akan ditampilkan di sini setelah Ujian Tugas Akhir selesai dinilai."
      />
    );
  }

  const finalAverage =
    Math.round((scores.reduce((acc, s) => acc + Number(s.weighted_total), 0) / scores.length) * 100) / 100;
  const passed = finalAverage >= 60;

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Penilaian Ujian Tugas Akhir</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Penilaian akademik resmi diberikan oleh Dewan Dosen Penguji berdasarkan rubrik penilaian program studi.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 flex items-center gap-4">
          <div>
            <p className="text-[11px] text-slate-500">Nilai Akhir Rata-Rata</p>
            <p className="text-xl font-bold font-mono tabular-nums text-blue-700 dark:text-cyan-400">
              {finalAverage} ({getLetterGrade(finalAverage)})
            </p>
          </div>
          <span
            className={`text-xs font-semibold ${
              passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {passed ? 'Lulus Ujian' : 'Perlu Mengulang / Revisi'}
          </span>
        </div>
      </div>

      <div className="space-y-4">
        {scores.map((sc) => {
          const assignment = examiners.find((ex) => ex.lecturer_id === sc.examiner_id);
          return (
            <div
              key={sc.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-mono text-blue-700 dark:text-cyan-400 font-semibold">
                    {assignment ? getExaminerRoleLabel(assignment.examiner_role) : 'Dosen Penguji'}
                  </p>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {sc.examiner?.full_name || 'Dosen Penguji'}
                  </h2>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Skor Terbobot</p>
                  <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {sc.weighted_total} ({getLetterGrade(Number(sc.weighted_total))})
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                {[
                  { label: 'Presentasi', val: sc.presentation_score },
                  { label: 'Substansi', val: sc.substance_score },
                  { label: 'Metodologi', val: sc.methodology_score },
                  { label: 'Hasil', val: sc.results_score },
                  { label: 'Penguasaan', val: sc.mastery_score },
                  { label: 'Revisi', val: sc.revision_score },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3"
                  >
                    <p className="text-[11px] text-slate-500">{item.label}</p>
                    <p className="font-mono font-semibold text-sm tabular-nums mt-0.5">{item.val}</p>
                  </div>
                ))}
              </div>

              {(sc.evaluation_notes || sc.revision_notes) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
                  {sc.evaluation_notes && (
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3">
                      <p className="font-semibold text-slate-700 dark:text-slate-300">Catatan Evaluasi:</p>
                      <p className="text-slate-600 dark:text-slate-400 mt-0.5">{sc.evaluation_notes}</p>
                    </div>
                  )}
                  {sc.revision_notes && (
                    <div className="rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/60 p-3">
                      <p className="font-semibold text-amber-900 dark:text-amber-200">Catatan Revisi Penguji:</p>
                      <p className="text-amber-800 dark:text-amber-300 mt-0.5">{sc.revision_notes}</p>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ThesisRevisionsPage() {
  const { profile, systemSettings } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [thesis, setThesis] = useState<ThesisSubmission | null>(null);
  const [schedule, setSchedule] = useState<ExamSchedule | null>(null);
  const [scores, setScores] = useState<ExamScore[]>([]);
  const [examiners, setExaminers] = useState<ExaminerAssignment[]>([]);
  const [supervisors, setSupervisors] = useState<ThesisSupervisor[]>([]);
  const [revision, setRevision] = useState<ThesisRevision | null>(null);
  const [savedDoc, setSavedDoc] = useState<ThesisDocument | null>(null);

  const [revisionFile, setRevisionFile] = useState<File | null>(null);
  const [studentNotes, setStudentNotes] = useState('');

  const loadData = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!profile?.id) return;
      if (!opts?.silent) setLoading(true);

      await syncCompletedExamSchedules();

      const { data: tData } = await supabase
        .from('thesis_submissions')
        .select('*')
        .eq('student_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const currentThesis = (tData as ThesisSubmission) || null;
      setThesis(currentThesis);

      if (currentThesis) {
        const [
          { data: schedData },
          { data: scoreData },
          { data: exData },
          { data: supData },
          { data: revData },
        ] = await Promise.all([
          supabase
            .from('exam_schedules')
            .select('*')
            .eq('thesis_id', currentThesis.id)
            .eq('exam_type', 'defense')
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle(),
          supabase
            .from('exam_scores')
            .select('*, examiner:profiles!exam_scores_examiner_id_fkey(*)')
            .eq('thesis_id', currentThesis.id),
          supabase
            .from('examiner_assignments')
            .select('*, lecturer:profiles!examiner_assignments_lecturer_id_fkey(*)')
            .eq('thesis_id', currentThesis.id)
            .in('examiner_role', ['examiner_1', 'examiner_2', 'chair']),
          supabase
            .from('thesis_supervisors')
            .select('*, lecturer:profiles!thesis_supervisors_lecturer_id_fkey(*)')
            .eq('thesis_id', currentThesis.id)
            .eq('status', 'active'),
          supabase
            .from('thesis_revisions')
            .select(
              '*, document:thesis_documents(*), reviewer:profiles!thesis_revisions_reviewed_by_fkey(*), confirmer:profiles!thesis_revisions_confirmed_by_fkey(*)'
            )
            .eq('thesis_id', currentThesis.id)
            .maybeSingle(),
        ]);

        const rawSched = (schedData as ExamSchedule) || null;
        setSchedule(
          rawSched ? { ...rawSched, status: computeEffectiveExamStatus(rawSched) } : null
        );
        setScores((scoreData || []) as ExamScore[]);
        setExaminers((exData || []) as ExaminerAssignment[]);
        setSupervisors((supData || []) as ThesisSupervisor[]);
        const rev = (revData as ThesisRevision) || null;
        setRevision(rev);
        setSavedDoc(rev?.document || null);
        if (rev?.student_notes && !studentNotes) {
          setStudentNotes(rev.student_notes);
        }
      }

      if (!opts?.silent) setLoading(false);
    },
    [profile?.id, studentNotes]
  );

  useEffect(() => {
    loadData();
    if (!profile?.id) return;
    const channel = supabase
      .channel(`student_thesis_revisions_${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thesis_revisions', filter: `student_id=eq.${profile.id}` }, () => loadData({ silent: true }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thesis_revision_logs' }, () => loadData({ silent: true }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_scores' }, () => loadData({ silent: true }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thesis_documents', filter: `student_id=eq.${profile.id}` }, () => loadData({ silent: true }))
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData, profile?.id]);

  const handleSubmitRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !thesis) return;
    if (!revisionFile && !savedDoc) {
      showToast('Pilih dokumen revisi tugas akhir terlebih dahulu', 'warning');
      return;
    }

    setSubmitting(true);
    let docId = savedDoc?.id || null;

    if (revisionFile) {
      const up = await uploadPrivateDocument({
        file: revisionFile,
        userId: profile.id,
        studentId: profile.id,
        category: 'thesis_revision',
        title: `Revisi Tugas Akhir — ${thesis.title}`,
        thesisId: thesis.id,
        parentDocumentId: docId,
        versionNumber: savedDoc ? savedDoc.version_number + 1 : 1,
        maxUploadMb: systemSettings?.max_upload_mb || 25,
        allowedFormats: ['pdf', 'docx'],
      });

      if (up.error || !up.data) {
        setSubmitting(false);
        showToast('Gagal mengunggah dokumen revisi', 'error', up.error || 'Terjadi kesalahan');
        return;
      }
      docId = up.data.id;
    }

    const { data: savedRev, error } = await supabase
      .from('thesis_revisions')
      .upsert(
        {
          thesis_id: thesis.id,
          student_id: profile.id,
          schedule_id: schedule?.id || null,
          document_id: docId,
          student_notes: studentNotes.trim() || null,
          status: 'submitted',
          submitted_at: new Date().toISOString(),
        },
        { onConflict: 'thesis_id' }
      )
      .select('*')
      .single();

    if (error) {
      setSubmitting(false);
      showToast('Gagal mengirim revisi tugas akhir', 'error', error.message);
      return;
    }

    const recipientIds = Array.from(
      new Set([
        ...examiners.map((ex) => ex.lecturer_id),
        ...supervisors.map((sup) => sup.lecturer_id),
      ].filter(Boolean))
    );

    await Promise.all([
      logActivity('submit_thesis_revision', 'thesis_revisions', savedRev.id, {}),
      ...recipientIds.map((lecturerId) =>
        sendNotification({
          userId: lecturerId,
          title: 'Dokumen Revisi Tugas Akhir Dikirim',
          message: `${profile.full_name} telah mengunggah dokumen revisi tugas akhir. Silakan periksa pada Status Revisi Tugas Akhir.`,
          category: 'thesis_revision',
          entityType: 'thesis_revisions',
          entityId: savedRev.id,
        })
      ),
    ]);

    setSubmitting(false);
    setRevisionFile(null);
    showToast('Dokumen revisi berhasil dikirim ke dosen pembimbing & penguji', 'success');
    loadData({ silent: true });
  };

  if (loading) return <TableSkeleton rows={5} columns={3} />;

  if (!thesis || (!schedule && scores.length === 0)) {
    return (
      <EmptyState
        icon={FileCheck2}
        title="Revisi Tugas Akhir Belum Tersedia"
        description="Menu Revisi Tugas Akhir terbuka setelah pelaksanaan Ujian Tugas Akhir atau penerbitan catatan revisi."
      />
    );
  }

  const examinerNotesList = scores.filter((s) => s.revision_notes);
  const currentRevStatus = revision?.status || 'none';
  const currentRevLabel = REVISION_STATUS_LABELS[currentRevStatus] || 'Belum Ada Revisi';
  const canUpload = !isRevisionConfirmedOrCompleted(revision?.status);

  return (
    <div className="space-y-6 max-w-7xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Revisi Tugas Akhir</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Unggah dokumen revisi pasca-ujian dan pantau status pemeriksaan hingga dikonfirmasi selesai.
          </p>
        </div>
        <StatusBadge status={currentRevStatus} customLabel={currentRevLabel} />
      </div>

      <ThesisRevisionStatusPanel
        thesisId={thesis.id}
        studentId={profile?.id || ''}
        studentName={profile?.full_name}
        scheduleId={schedule?.id || null}
        mode="student"
        revision={revision}
        onUpdated={() => loadData({ silent: true })}
      />

      {examinerNotesList.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-sm font-semibold">Catatan Revisi dari Dewan Penguji</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {examinerNotesList.map((sc) => (
              <div
                key={sc.id}
                className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 p-3 space-y-1"
              >
                <p className="font-semibold text-amber-900 dark:text-amber-200">
                  {sc.examiner?.full_name || 'Dosen Penguji'}
                </p>
                <p className="text-amber-800 dark:text-amber-300">{sc.revision_notes}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {(revision?.examiner_notes || revision?.supervisor_notes) && (
        <div
          className={`rounded-xl border p-4 flex items-start gap-3 text-xs ${
            isRevisionConfirmedOrCompleted(revision?.status)
              ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20'
              : 'border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20'
          }`}
        >
          {isRevisionConfirmedOrCompleted(revision?.status) ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            {revision?.supervisor_notes && (
              <p>
                <span className="font-semibold">Catatan Pembimbing: </span>
                {revision.supervisor_notes}
              </p>
            )}
            {revision?.examiner_notes && (
              <p>
                <span className="font-semibold">
                  Catatan Penguji ({revision.reviewer?.full_name || 'Dosen Penguji'}):{' '}
                </span>
                {revision.examiner_notes}
              </p>
            )}
            {revision?.reviewed_at && (
              <p className="text-[11px] font-mono opacity-75">
                Diperiksa: {formatDateTime(revision.reviewed_at)}
              </p>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmitRevision}
          className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Unggah Dokumen Revisi</h2>
            <StatusBadge status={currentRevStatus} customLabel={currentRevLabel} />
          </div>

          {savedDoc && (
            <SavedDocumentCard
              label="Dokumen Revisi Tersimpan"
              doc={savedDoc}
              isActivePreview={!revisionFile}
              replacedByLocalFile={revisionFile}
              onPreview={() => {}}
            />
          )}

          {canUpload && (
            <>
              <FileUploadField
                label={savedDoc ? 'Unggah Berkas Revisi Baru (PDF/DOCX)' : 'Dokumen Revisi Tugas Akhir (PDF/DOCX) *'}
                accept=".pdf,.docx"
                maxMb={systemSettings?.max_upload_mb || 25}
                selectedFile={revisionFile}
                onSelectFile={setRevisionFile}
                helperText="Unggahan terbaru menggantikan dokumen aktif untuk diperiksa dosen."
              />

              <div>
                <label className="block text-xs font-medium mb-1">Ringkasan Perbaikan</label>
                <textarea
                  rows={3}
                  value={studentNotes}
                  onChange={(e) => setStudentNotes(e.target.value)}
                  placeholder="Jelaskan poin-poin revisi yang telah diperbaiki sesuai masukan dosen..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
                >
                  {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  Kirim Revisi Tugas Akhir
                </button>
              </div>
            </>
          )}

          {!canUpload && (
            <p className="text-[11px] text-emerald-700 dark:text-emerald-300 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 px-3 py-2">
              Revisi tugas akhir Anda telah dikonfirmasi selesai. Silakan lanjutkan ke tahap Verifikasi Plagiasi dan Yudisium.
            </p>
          )}
        </form>

        <div className="lg:col-span-7">
          <RealtimeDocumentPreviewPanel
            title="Realtime Preview Dokumen Revisi"
            activeSlotId="revision"
            onSelectSlot={() => {}}
            slots={[
              {
                id: 'revision',
                label: 'Dokumen Revisi TA',
                localFile: revisionFile,
                savedDoc,
              },
            ]}
          />
        </div>
      </div>
    </div>
  );
}

export function GraduationCertificatePage() {
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [thesis, setThesis] = useState<ThesisSubmission | null>(null);
  const [graduation, setGraduation] = useState<GraduationRecord | null>(null);
  const [certificates, setCertificates] = useState<GraduationCertificate[]>([]);

  const loadData = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);

    const [{ data: tData }, { data: certData }] = await Promise.all([
      supabase
        .from('thesis_submissions')
        .select('*')
        .eq('student_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from('graduation_certificates')
        .select('*')
        .eq('student_id', profile.id)
        .order('version', { ascending: false }),
    ]);

    const currentThesis = (tData as ThesisSubmission) || null;
    setThesis(currentThesis);
    setCertificates((certData || []) as GraduationCertificate[]);

    if (currentThesis) {
      const { data: gradData } = await supabase
        .from('graduation_records')
        .select('*')
        .eq('thesis_id', currentThesis.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      setGraduation((gradData as GraduationRecord) || null);
    } else {
      setGraduation(null);
    }
    setLoading(false);
  }, [profile?.id]);

  useEffect(() => {
    loadData();
    if (!profile?.id) return;
    const channel = supabase
      .channel(`student_grad_cert_${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'graduation_certificates', filter: `student_id=eq.${profile.id}` }, loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'graduation_records', filter: `student_id=eq.${profile.id}` }, loadData)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData, profile?.id]);

  if (loading) return <TableSkeleton rows={4} columns={2} />;

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Sertifikat Kelulusan Tugas Akhir</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Sertifikat kelulusan resmi diterbitkan otomatis setelah yudisium selesai dan status kelulusan ditetapkan oleh admin.
        </p>
      </div>

      <GraduationCertificateSection
        profile={profile}
        thesis={thesis}
        graduation={graduation}
        certificates={certificates}
      />
    </div>
  );
}
