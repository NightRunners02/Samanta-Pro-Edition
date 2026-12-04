import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Eye, FileCheck2, Loader2, Lock } from 'lucide-react';
import { DataTable, type ColumnDef } from '../../components/ui/DataTable';
import { DocumentViewerModal } from '../../components/ui/DocumentViewerModal';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { logActivity, logExaminerDocumentView, sendNotification, supabase } from '../../lib/supabase';
import { calculateWeightedScore, formatDate, formatDateTime, getLetterGrade } from '../../lib/utils';
import type {
  ExamSchedule,
  ExamScore,
  ExaminerAssignment,
  ThesisDocument,
  ThesisRevision,
  ThesisSubmission,
} from '../../types/database';

interface AssignedExamRow extends ExaminerAssignment {
  schedule?: ExamSchedule;
  thesis?: ThesisSubmission & { student?: { id: string; full_name: string; nim_nip: string } };
}

export function ExaminerSchedulePage() {
  const { profile, systemSettings } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<AssignedExamRow[]>([]);
  const [scoresBySchedule, setScoresBySchedule] = useState<Record<string, ExamScore>>({});
  const [revisionsByThesis, setRevisionsByThesis] = useState<Record<string, ThesisRevision>>({});
  const [previewDoc, setPreviewDoc] = useState<ThesisDocument | null>(null);

  // Scoring Modal
  const [scoringRow, setScoringRow] = useState<AssignedExamRow | null>(null);
  const [presentation, setPresentation] = useState(80);
  const [substance, setSubstance] = useState(80);
  const [methodology, setMethodology] = useState(80);
  const [results, setResults] = useState(80);
  const [mastery, setMastery] = useState(80);
  const [revision, setRevision] = useState(80);
  const [evalNotes, setEvalNotes] = useState('');
  const [revNotes, setRevNotes] = useState('');
  const [approvalStatus, setApprovalStatus] = useState<'approved' | 'revision_required'>('approved');
  const [saving, setSaving] = useState(false);

  // Revision Verification Modal
  const [revModalRow, setRevModalRow] = useState<AssignedExamRow | null>(null);
  const [revDecisionNotes, setRevDecisionNotes] = useState('');
  const [savingRevision, setSavingRevision] = useState(false);

  const weights = systemSettings?.scoring_weights || {
    presentation: 15,
    substance: 25,
    methodology: 20,
    results: 20,
    mastery: 15,
    revision: 5,
  };

  const loadData = useCallback(async () => {
    if (!profile?.id) return;
    setLoading(true);

    const [{ data: exData }, { data: scData }] = await Promise.all([
      supabase
        .from('examiner_assignments')
        .select(
          '*, schedule:exam_schedules(*), thesis:thesis_submissions(*, student:profiles!thesis_submissions_student_id_fkey(id, full_name, nim_nip))'
        )
        .eq('lecturer_id', profile.id)
        .in('examiner_role', ['chair', 'examiner_1', 'examiner_2'])
        .order('created_at', { ascending: false }),
      supabase.from('exam_scores').select('*').eq('examiner_id', profile.id),
    ]);

    const assignedRows = (exData || []) as AssignedExamRow[];
    setRows(assignedRows);

    const scMap: Record<string, ExamScore> = {};
    for (const sc of (scData || []) as ExamScore[]) {
      scMap[sc.schedule_id] = sc;
    }
    setScoresBySchedule(scMap);

    const thesisIds = Array.from(new Set(assignedRows.map((r) => r.thesis_id)));
    if (thesisIds.length > 0) {
      const { data: revData } = await supabase
        .from('thesis_revisions')
        .select('*, document:thesis_documents(*)')
        .in('thesis_id', thesisIds);
      const revMap: Record<string, ThesisRevision> = {};
      for (const rv of (revData || []) as ThesisRevision[]) {
        revMap[rv.thesis_id] = rv;
      }
      setRevisionsByThesis(revMap);
    } else {
      setRevisionsByThesis({});
    }

    setLoading(false);
  }, [profile?.id]);

  useEffect(() => {
    loadData();
    if (!profile?.id) return;
    const channel = supabase
      .channel(`examiner_schedule_${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'examiner_assignments' }, loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_schedules' }, loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_scores' }, loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thesis_revisions' }, loadData)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData, profile?.id]);

  if (profile?.role_code === 'supervisor') {
    return (
      <EmptyState
        icon={Lock}
        title="Akses Khusus Dosen Penguji"
        description="Sesuai aturan akademik TAFlow, Dosen Pembimbing tidak diperkenankan menginput atau mengubah nilai ujian akademik."
      />
    );
  }

  const openThesisDocument = async (thesisId: string) => {
    const { data } = await supabase
      .from('thesis_documents')
      .select('*')
      .eq('thesis_id', thesisId)
      .eq('is_latest', true)
      .in('category', ['thesis_revision', 'full_thesis', 'defense_document'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!data) {
      showToast('Naskah ujian tugas akhir belum tersedia', 'info');
      return;
    }
    const doc = data as ThesisDocument;
    setPreviewDoc(doc);
    logExaminerDocumentView(thesisId, doc.id, doc.title);
  };

  const openScoringModal = (row: AssignedExamRow) => {
    setScoringRow(row);
    const existing = scoresBySchedule[row.schedule_id];
    if (existing) {
      setPresentation(Number(existing.presentation_score));
      setSubstance(Number(existing.substance_score));
      setMethodology(Number(existing.methodology_score));
      setResults(Number(existing.results_score));
      setMastery(Number(existing.mastery_score));
      setRevision(Number(existing.revision_score));
      setEvalNotes(existing.evaluation_notes || '');
      setRevNotes(existing.revision_notes || '');
    } else {
      setPresentation(80);
      setSubstance(80);
      setMethodology(80);
      setResults(80);
      setMastery(80);
      setRevision(80);
      setEvalNotes('');
      setRevNotes('');
    }
    setApprovalStatus(row.approval_status === 'revision_required' ? 'revision_required' : 'approved');
  };

  const computedTotal = calculateWeightedScore(
    {
      presentation_score: presentation,
      substance_score: substance,
      methodology_score: methodology,
      results_score: results,
      mastery_score: mastery,
      revision_score: revision,
    },
    weights
  );

  const handleSaveScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !scoringRow) return;
    setSaving(true);

    const { error: scoreErr } = await supabase.from('exam_scores').upsert(
      {
        schedule_id: scoringRow.schedule_id,
        thesis_id: scoringRow.thesis_id,
        examiner_id: profile.id,
        presentation_score: presentation,
        substance_score: substance,
        methodology_score: methodology,
        results_score: results,
        mastery_score: mastery,
        revision_score: revision,
        weighted_total: computedTotal,
        evaluation_notes: evalNotes.trim() || null,
        revision_notes: revNotes.trim() || null,
        is_finalized: true,
      },
      { onConflict: 'schedule_id,examiner_id' }
    );

    if (scoreErr) {
      setSaving(false);
      showToast('Gagal menyimpan nilai ujian', 'error', scoreErr.message);
      return;
    }

    await supabase
      .from('examiner_assignments')
      .update({
        approval_status: approvalStatus,
        revision_notes: revNotes.trim() || null,
      })
      .eq('id', scoringRow.id);

    if (approvalStatus === 'revision_required' && scoringRow.thesis?.student_id) {
      await supabase.from('thesis_revisions').upsert(
        {
          thesis_id: scoringRow.thesis_id,
          student_id: scoringRow.thesis.student_id,
          schedule_id: scoringRow.schedule_id,
          status: 'needs_revision',
          examiner_notes: revNotes.trim() || 'Silakan unggah dokumen revisi sesuai catatan penguji.',
          reviewed_by: profile.id,
          reviewed_at: new Date().toISOString(),
        },
        { onConflict: 'thesis_id' }
      );
    }

    if (scoringRow.thesis?.student_id) {
      await sendNotification({
        userId: scoringRow.thesis.student_id,
        title: 'Nilai & Evaluasi Ujian TA Tersedia',
        message: `${profile.full_name} telah menginput penilaian Ujian Tugas Akhir (Skor: ${computedTotal} / ${getLetterGrade(computedTotal)}).`,
        category: 'score',
        entityType: 'exam_scores',
        entityId: scoringRow.schedule_id,
      });
    }

    await logActivity('submit_exam_score', 'exam_scores', scoringRow.schedule_id, {
      weighted_total: computedTotal,
    });

    setSaving(false);
    setScoringRow(null);
    showToast('Nilai & evaluasi Ujian TA tersimpan', 'success');
    loadData();
  };

  const handleRevisionDecision = async (status: 'approved' | 'needs_revision') => {
    if (!profile || !revModalRow) return;
    const rev = revisionsByThesis[revModalRow.thesis_id];
    if (!rev) return;

    if (status === 'needs_revision' && !revDecisionNotes.trim()) {
      showToast('Catatan perbaikan wajib diisi', 'warning');
      return;
    }

    setSavingRevision(true);
    const { error } = await supabase
      .from('thesis_revisions')
      .update({
        status,
        examiner_notes: revDecisionNotes.trim() || 'Revisi tugas akhir disetujui.',
        reviewed_by: profile.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', rev.id);

    if (error) {
      setSavingRevision(false);
      showToast('Gagal memperbarui status revisi', 'error', error.message);
      return;
    }

    if (status === 'approved') {
      await supabase
        .from('examiner_assignments')
        .update({ approval_status: 'approved' })
        .eq('id', revModalRow.id);

      if (rev.document_id) {
        await supabase
          .from('thesis_documents')
          .update({ status: 'approved' })
          .eq('id', rev.document_id);
      }
    }

    if (revModalRow.thesis?.student_id) {
      await sendNotification({
        userId: revModalRow.thesis.student_id,
        title:
          status === 'approved'
            ? 'Revisi Tugas Akhir Disetujui Penguji'
            : 'Perbaikan Tambahan Revisi Tugas Akhir',
        message:
          revDecisionNotes.trim() ||
          `${profile.full_name} telah memverifikasi dokumen revisi tugas akhir Anda.`,
        category: 'thesis_revision',
        entityType: 'thesis_revisions',
        entityId: rev.id,
      });
    }

    await logActivity(`thesis_revision_${status}`, 'thesis_revisions', rev.id, {});

    setSavingRevision(false);
    setRevModalRow(null);
    setRevDecisionNotes('');
    showToast(
      status === 'approved' ? 'Revisi tugas akhir disetujui' : 'Permintaan perbaikan dikirim ke mahasiswa',
      'success'
    );
    loadData();
  };

  const columns: ColumnDef<AssignedExamRow>[] = [
    {
      key: 'student',
      header: 'Mahasiswa & Judul TA',
      render: (r) => (
        <div>
          <p className="font-medium">{r.thesis?.student?.full_name || '—'}</p>
          <p className="text-[11px] font-mono text-slate-500">{r.thesis?.student?.nim_nip}</p>
          <p className="text-[11px] text-slate-500 line-clamp-1 max-w-[260px] mt-0.5">
            {r.thesis?.title}
          </p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Peran Penguji',
      render: (r) => (
        <span className="text-xs font-medium capitalize">{r.examiner_role.replace(/_/g, ' ')}</span>
      ),
    },
    {
      key: 'schedule',
      header: 'Jadwal & Ruang',
      render: (r) => (
        <div className="font-mono text-xs">
          <p>{formatDate(r.schedule?.exam_date)}</p>
          <p className="text-[11px] text-slate-500">
            {r.schedule?.start_time.slice(0, 5)} · {r.schedule?.room_name}
          </p>
        </div>
      ),
    },
    {
      key: 'score',
      header: 'Nilai Saya',
      render: (r) => {
        const sc = scoresBySchedule[r.schedule_id];
        return sc ? (
          <span className="font-mono font-semibold tabular-nums text-blue-700 dark:text-cyan-400">
            {sc.weighted_total} ({getLetterGrade(Number(sc.weighted_total))})
          </span>
        ) : (
          <span className="text-xs text-slate-400">Belum dinilai</span>
        );
      },
    },
    {
      key: 'revision',
      header: 'Revisi Pasca-Ujian',
      render: (r) => {
        const rev = revisionsByThesis[r.thesis_id];
        return rev ? <StatusBadge status={rev.status} /> : <StatusBadge status="none" />;
      },
    },
    {
      key: 'actions',
      header: 'Aksi',
      align: 'right',
      render: (r) => {
        const rev = revisionsByThesis[r.thesis_id];
        return (
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => openThesisDocument(r.thesis_id)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Eye className="w-3.5 h-3.5" />
              Naskah
            </button>
            <button
              type="button"
              onClick={() => openScoringModal(r)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-blue-700 hover:bg-blue-800 text-white"
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              Nilai
            </button>
            {rev && rev.document && (
              <button
                type="button"
                onClick={() => {
                  setRevModalRow(r);
                  setRevDecisionNotes(rev.examiner_notes || '');
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                Revisi
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const scoredHistory = rows.filter((r) => Boolean(scoresBySchedule[r.schedule_id]));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Ujian Tugas Akhir, Penilaian & Verifikasi Revisi</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Periksa jadwal mahasiswa yang diuji, buka naskah ujian, input nilai rubrik akademik, serta verifikasi dokumen revisi pasca-ujian.
        </p>
      </div>

      <DataTable
        data={rows}
        columns={columns}
        keyField={(r) => r.id}
        loading={loading}
        searchPlaceholder="Cari nama atau NIM mahasiswa..."
        searchFilter={(r, q) =>
          (r.thesis?.student?.full_name || '').toLowerCase().includes(q) ||
          (r.thesis?.student?.nim_nip || '').toLowerCase().includes(q)
        }
        emptyTitle="Belum ada jadwal Ujian TA"
        emptyDescription="Jadwal Ujian Tugas Akhir yang menugaskan Anda sebagai Dewan Penguji akan tampil di sini."
      />

      {scoredHistory.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-sm font-semibold">Riwayat Penilaian Ujian Saya</h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {scoredHistory.map((item) => {
              const sc = scoresBySchedule[item.schedule_id];
              return (
                <div key={item.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold">{item.thesis?.student?.full_name}</p>
                    <p className="text-slate-500">{item.thesis?.title}</p>
                  </div>
                  <div className="text-right font-mono">
                    <span className="font-bold text-blue-700 dark:text-cyan-400">
                      {sc.weighted_total} ({getLetterGrade(Number(sc.weighted_total))})
                    </span>
                    <p className="text-[11px] text-slate-400">{formatDateTime(sc.created_at)}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Scoring Modal */}
      <Modal
        open={Boolean(scoringRow)}
        onClose={() => !saving && setScoringRow(null)}
        title="Lembar Penilaian & Evaluasi Ujian TA"
        subtitle={scoringRow ? `${scoringRow.thesis?.student?.full_name} — ${scoringRow.thesis?.title}` : ''}
        maxWidth="lg"
      >
        <form onSubmit={handleSaveScore} className="space-y-4 text-xs">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {[
              { label: `Presentasi (${weights.presentation}%)`, val: presentation, set: setPresentation },
              { label: `Substansi (${weights.substance}%)`, val: substance, set: setSubstance },
              { label: `Metodologi (${weights.methodology}%)`, val: methodology, set: setMethodology },
              { label: `Hasil Penelitian (${weights.results}%)`, val: results, set: setResults },
              { label: `Penguasaan Materi (${weights.mastery}%)`, val: mastery, set: setMastery },
              { label: `Kualitas Revisi (${weights.revision}%)`, val: revision, set: setRevision },
            ].map((item) => (
              <div key={item.label}>
                <label className="block font-medium mb-1">{item.label}</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  required
                  value={item.val}
                  onChange={(e) => item.set(Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            ))}
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="font-medium">Total Nilai Terbobot</span>
            <span className="text-base font-bold font-mono tabular-nums text-blue-700 dark:text-cyan-400">
              {computedTotal} ({getLetterGrade(computedTotal)})
            </span>
          </div>

          <div>
            <label className="block font-medium mb-1">Catatan Evaluasi</label>
            <textarea
              rows={2}
              value={evalNotes}
              onChange={(e) => setEvalNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block font-medium mb-1">Catatan Revisi Pasca-Ujian</label>
            <textarea
              rows={2}
              value={revNotes}
              onChange={(e) => setRevNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block font-medium mb-1">Keputusan Hasil Ujian</label>
            <select
              value={approvalStatus}
              onChange={(e) => setApprovalStatus(e.target.value as 'approved' | 'revision_required')}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="approved">Lulus / Setujui Hasil Ujian</option>
              <option value="revision_required">Wajib Unggah Revisi Pasca-Ujian</option>
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setScoringRow(null)}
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
              Simpan Nilai & Evaluasi
            </button>
          </div>
        </form>
      </Modal>

      {/* Post-Exam Revision Verification Modal */}
      <Modal
        open={Boolean(revModalRow)}
        onClose={() => !savingRevision && setRevModalRow(null)}
        title="Verifikasi Revisi Tugas Akhir"
        subtitle={revModalRow ? `${revModalRow.thesis?.student?.full_name} — ${revModalRow.thesis?.title}` : ''}
      >
        {revModalRow && revisionsByThesis[revModalRow.thesis_id] && (
          <div className="space-y-4 text-xs">
            {(() => {
              const rev = revisionsByThesis[revModalRow.thesis_id];
              return (
                <>
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">{rev.document?.file_name || 'Dokumen Revisi'}</p>
                      <p className="text-[11px] font-mono text-slate-400">
                        Dikirim: {formatDateTime(rev.submitted_at)}
                      </p>
                    </div>
                    {rev.document && (
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewDoc(rev.document || null);
                          if (rev.document) {
                            logExaminerDocumentView(rev.thesis_id, rev.document.id, rev.document.title);
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Buka Revisi
                      </button>
                    )}
                  </div>

                  {rev.student_notes && (
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3">
                      <p className="font-semibold">Ringkasan Perbaikan Mahasiswa:</p>
                      <p className="mt-0.5 text-slate-600 dark:text-slate-300">{rev.student_notes}</p>
                    </div>
                  )}

                  <div>
                    <label className="block font-medium mb-1">Catatan Verifikasi Penguji</label>
                    <textarea
                      rows={3}
                      value={revDecisionNotes}
                      onChange={(e) => setRevDecisionNotes(e.target.value)}
                      placeholder="Berikan catatan verifikasi atau poin perbaikan tambahan..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      disabled={savingRevision}
                      onClick={() => handleRevisionDecision('needs_revision')}
                      className="px-3.5 py-2 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50 disabled:opacity-50"
                    >
                      Minta Perbaikan Lagi
                    </button>
                    <button
                      type="button"
                      disabled={savingRevision}
                      onClick={() => handleRevisionDecision('approved')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                    >
                      {savingRevision ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                      Setujui Revisi
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </Modal>

      {previewDoc && (
        <DocumentViewerModal
          open={Boolean(previewDoc)}
          onClose={() => setPreviewDoc(null)}
          title={previewDoc.title}
          bucketName={previewDoc.bucket_name}
          filePath={previewDoc.file_path}
          mimeType={previewDoc.mime_type}
        />
      )}
    </div>
  );
}
