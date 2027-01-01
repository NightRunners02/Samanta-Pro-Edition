import { useCallback, useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import { DataTable, type ColumnDef } from '../../../components/ui/DataTable';
import { DocumentViewerModal } from '../../../components/ui/DocumentViewerModal';
import { Modal } from '../../../components/ui/Modal';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import { logActivity, sendNotification, supabase } from '../../../lib/supabase';
import { DOCUMENT_CATEGORY_LABELS } from '../../../lib/utils';
import type { DocumentStatus, ThesisDocument } from '../../../types/database';

export function DocumentVerificationPage() {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [docs, setDocs] = useState<ThesisDocument[]>([]);
  const [previewDoc, setPreviewDoc] = useState<ThesisDocument | null>(null);
  const [reviewDoc, setReviewDoc] = useState<ThesisDocument | null>(null);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase
      .from('thesis_documents')
      .select('*, student:profiles!thesis_documents_student_id_fkey(*)')
      .eq('is_latest', true)
      .order('created_at', { ascending: false });
    setDocs((data || []) as ThesisDocument[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleDecision = async (status: DocumentStatus) => {
    if (!profile || !reviewDoc) return;
    setSaving(true);
    const { error } = await supabase
      .from('thesis_documents')
      .update({ status, revision_notes: notes.trim() || null })
      .eq('id', reviewDoc.id);

    if (!error) {
      await supabase.from('document_reviews').insert({
        document_id: reviewDoc.id,
        reviewer_id: profile.id,
        decision: status === 'pending' || status === 'under_review' ? 'comment' : status,
        comments: notes.trim() || `Dokumen berstatus ${status}`,
      });
      await sendNotification({
        userId: reviewDoc.student_id,
        title: `Verifikasi Dokumen: ${reviewDoc.title}`,
        message: notes.trim() || `Dokumen Anda diperbarui menjadi ${status}.`,
        category: 'document',
        entityType: 'thesis_documents',
        entityId: reviewDoc.id,
      });
      await logActivity(`verify_document_${status}`, 'thesis_documents', reviewDoc.id, {});
    }

    setSaving(false);
    if (error) {
      showToast('Gagal memverifikasi dokumen', 'error', error.message);
      return;
    }
    setReviewDoc(null);
    setNotes('');
    showToast('Status verifikasi dokumen disimpan', 'success');
    loadData();
  };

  const columns: ColumnDef<ThesisDocument>[] = [
    {
      key: 'student',
      header: 'Mahasiswa',
      render: (r) => (
        <div>
          <p className="font-medium">{r.student?.full_name || '—'}</p>
          <p className="text-[11px] font-mono text-slate-500">{r.student?.nim_nip}</p>
        </div>
      ),
    },
    {
      key: 'title',
      header: 'Dokumen',
      render: (r) => (
        <div>
          <p className="font-medium">{r.title}</p>
          <p className="text-[11px] text-slate-500">
            {DOCUMENT_CATEGORY_LABELS[r.category] || r.category} · v{r.version_number}
          </p>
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
      render: (r) => (
        <div className="inline-flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPreviewDoc(r)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700"
          >
            <Eye className="w-3.5 h-3.5" />
            Lihat
          </button>
          <button
            type="button"
            onClick={() => {
              setReviewDoc(r);
              setNotes(r.revision_notes || '');
            }}
            className="px-3 py-1.5 text-xs font-medium rounded-md bg-blue-700 hover:bg-blue-800 text-white"
          >
            Verifikasi
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Document Verification</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Periksa keabsahan berkas persyaratan administrasi, proposal, dan dokumen akhir mahasiswa.
        </p>
      </div>

      <DataTable
        data={docs}
        columns={columns}
        keyField={(r) => r.id}
        loading={loading}
        searchPlaceholder="Cari dokumen atau nama mahasiswa..."
        searchFilter={(r, q) =>
          r.title.toLowerCase().includes(q) || (r.student?.full_name || '').toLowerCase().includes(q)
        }
      />

      <Modal
        open={Boolean(reviewDoc)}
        onClose={() => setReviewDoc(null)}
        title="Verifikasi Dokumen"
        subtitle={reviewDoc?.title}
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="block font-medium mb-1">Catatan Verifikasi / Revisi</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleDecision('rejected')}
              className="px-3 py-2 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50"
            >
              Tolak
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleDecision('revision_required')}
              className="px-3 py-2 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50"
            >
              Minta Revisi
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleDecision('approved')}
              className="px-4 py-2 font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              Setujui Dokumen
            </button>
          </div>
        </div>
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
