import React, { useEffect, useState } from 'react';
import { Download, Eye, FileBadge2, History, Loader2, RefreshCw } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  buildDefaultLetterNumber,
  downloadDecreePdf,
  formatLecturerAcademicName,
  issueOfficialDecree,
  peekNextDecreeLetterNumber,
  prepareOfficialDecreeDraft,
} from '../../lib/decreeService';
import { formatDate } from '../../lib/utils';
import type { DecreeType, OfficialDecree, ThesisSubmission } from '../../types/database';
import { DocumentViewerModal } from '../ui/DocumentViewerModal';
import { Modal } from '../ui/Modal';

interface DecreeIssuanceModalProps {
  open: boolean;
  onClose: () => void;
  thesis: ThesisSubmission | null;
  decreeType: DecreeType;
  existingDecrees: OfficialDecree[];
  onIssued: () => void;
}

export function DecreeIssuanceModal({
  open,
  onClose,
  thesis,
  decreeType,
  existingDecrees,
  onIssued,
}: DecreeIssuanceModalProps) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const sortedHistory = [...existingDecrees].sort((a, b) => b.version_number - a.version_number);
  const latest = sortedHistory.find((d) => d.is_latest) || sortedHistory[0] || null;

  const [letterNumber, setLetterNumber] = useState('');
  const [peekingNumber, setPeekingNumber] = useState(false);
  const [issuedDate, setIssuedDate] = useState(new Date().toISOString().slice(0, 10));
  const [issuerName, setIssuerName] = useState('');
  const [issuerTitle, setIssuerTitle] = useState('');
  const [issuerNip, setIssuerNip] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [previewDecree, setPreviewDecree] = useState<OfficialDecree | null>(null);
  const [draftPreviewUrl, setDraftPreviewUrl] = useState<string | null>(null);
  const [loadingDraftPreview, setLoadingDraftPreview] = useState(false);

  useEffect(() => {
    if (!open || !thesis) {
      setDraftPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }

    let cancelled = false;
    const today = new Date().toISOString().slice(0, 10);
    const prog = thesis.program || thesis.student?.program || null;
    const dept = prog?.department || thesis.student?.department || null;

    setIssuedDate(today);
    setLetterNumber(
      buildDefaultLetterNumber({
        decreeType,
        facultyCode: dept?.code,
        programCode: prog?.code,
        issuedDate: today,
      })
    );
    const defaultIssuerName =
      latest?.issuer_name ||
      dept?.dean_name ||
      (profile ? formatLecturerAcademicName(profile) : `Dekan ${dept?.name || 'Fakultas'}`);
    const defaultIssuerTitle =
      latest?.issuer_title ||
      (latest?.issuer_name || dept?.dean_name
        ? `Dekan ${dept?.name || 'Fakultas Akademik'}`
        : profile?.position || `Pejabat Akademik ${dept?.name || 'Fakultas'}`);
    const matchesLoggedInAdmin =
      profile &&
      (defaultIssuerName.trim() === formatLecturerAcademicName(profile) ||
        defaultIssuerName.trim() === profile.full_name.trim());
    const defaultIssuerNip =
      latest?.issuer_nip ??
      (dept?.dean_name && defaultIssuerName.trim() === dept.dean_name.trim()
        ? dept.dean_nip || (matchesLoggedInAdmin ? profile?.nim_nip : '') || ''
        : matchesLoggedInAdmin
          ? profile?.nim_nip || ''
          : '');

    setIssuerName(defaultIssuerName);
    setIssuerTitle(defaultIssuerTitle);
    setIssuerNip(defaultIssuerNip);

    setPeekingNumber(true);
    peekNextDecreeLetterNumber({
      decreeType,
      thesisId: thesis.id,
      issuedDate: today,
      facultyCode: dept?.code,
      programCode: prog?.code,
    }).then((nextNo) => {
      if (!cancelled) {
        setLetterNumber(nextNo);
        setPeekingNumber(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [open, thesis?.id, decreeType]);

  useEffect(() => {
    return () => {
      if (draftPreviewUrl) URL.revokeObjectURL(draftPreviewUrl);
    };
  }, [draftPreviewUrl]);

  const handlePreviewDraft = async () => {
    if (!thesis || !profile) return;
    setLoadingDraftPreview(true);
    const { draft, error } = await prepareOfficialDecreeDraft({
      thesisId: thesis.id,
      decreeType,
      actorProfileId: profile.id,
      isAdminAction: true,
      customLetterNumber: letterNumber,
      customIssuedDate: issuedDate,
      customIssuerName: issuerName,
      customIssuerTitle: issuerTitle,
      customIssuerNip: issuerNip.trim() || null,
    });
    setLoadingDraftPreview(false);

    if (error || !draft) {
      showToast('Gagal membuat pratinjau SK', 'error', error || 'Periksa kelengkapan data penugasan.');
      return;
    }

    const blobUrl = URL.createObjectURL(draft.pdfBlob);
    setDraftPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return blobUrl;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!thesis || !profile) return;
    setSubmitting(true);

    const { error } = await issueOfficialDecree({
      thesisId: thesis.id,
      decreeType,
      actorProfileId: profile.id,
      isAdminAction: true,
      customLetterNumber: letterNumber,
      customIssuedDate: issuedDate,
      customIssuerName: issuerName,
      customIssuerTitle: issuerTitle,
      customIssuerNip: issuerNip.trim() || null,
      notifyStudent: true,
    });

    setSubmitting(false);
    if (error) {
      showToast('Gagal menerbitkan Surat Keputusan', 'error', error);
      return;
    }

    const docLabel = decreeType === 'sk_pembimbing' ? 'SK Pembimbing' : 'SK Penguji';
    showToast(
      latest ? `${docLabel} berhasil diterbitkan ulang` : `${docLabel} berhasil diterbitkan`,
      'success'
    );
    onIssued();
    onClose();
  };

  const titleLabel =
    decreeType === 'sk_pembimbing'
      ? latest
        ? 'Terbitkan Ulang SK Pembimbing'
        : 'Terbitkan SK Pembimbing'
      : latest
        ? 'Terbitkan Ulang SK Penguji'
        : 'Terbitkan SK Penguji';

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={titleLabel}
        subtitle={
          thesis
            ? `${thesis.student?.full_name || ''} (${thesis.student?.nim_nip || '—'})`
            : undefined
        }
        maxWidth="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {latest?.needs_reissue && (
            <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <RefreshCw className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Perubahan Data Penugasan Terdeteksi</p>
                <p className="mt-0.5">
                  Data penugasan atau jadwal telah diperbarui setelah penerbitan SK sebelumnya. Terbitkan ulang SK dengan nomor surat baru agar dokumen resmi mahasiswa tersinkronisasi dan SK sebelumnya dinonaktifkan sebagai arsip.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block font-medium">Nomor Surat *</label>
                {peekingNumber && (
                  <span className="text-[10px] text-slate-400 font-mono">Menyiapkan nomor...</span>
                )}
              </div>
              <input
                type="text"
                required
                value={letterNumber}
                onChange={(e) => setLetterNumber(e.target.value)}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Tanggal Penerbitan *</label>
              <input
                type="date"
                required
                value={issuedDate}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  setIssuedDate(nextDate);
                  if (thesis && nextDate) {
                    const prog = thesis.program || thesis.student?.program || null;
                    const dept = prog?.department || thesis.student?.department || null;
                    peekNextDecreeLetterNumber({
                      decreeType,
                      thesisId: thesis.id,
                      issuedDate: nextDate,
                      facultyCode: dept?.code,
                      programCode: prog?.code,
                    }).then((nextNo) => setLetterNumber(nextNo));
                  }
                }}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Nama Pejabat Penerbit *</label>
              <input
                type="text"
                required
                value={issuerName}
                onChange={(e) => setIssuerName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Jabatan Pejabat *</label>
              <input
                type="text"
                required
                value={issuerTitle}
                onChange={(e) => setIssuerTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium mb-1">NIP / NIDN Pejabat (Opsional)</label>
              <input
                type="text"
                value={issuerNip}
                onChange={(e) => setIssuerNip(e.target.value)}
                placeholder="Kosongkan jika tidak dicantumkan"
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          {sortedHistory.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5 space-y-2 bg-slate-50/70 dark:bg-slate-950/40">
              <p className="font-semibold flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                <History className="w-3.5 h-3.5 text-blue-600" />
                Riwayat Penerbitan SK ({sortedHistory.length})
              </p>
              <div className="divide-y divide-slate-200/70 dark:divide-slate-800 max-h-44 overflow-y-auto">
                {sortedHistory.map((item) => (
                  <div key={item.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-mono font-medium">
                        {item.letter_number}{' '}
                        {item.is_latest ? (
                          <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400">
                            SK Aktif
                          </span>
                        ) : (
                          <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                            Arsip Sebelumnya
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Diterbitkan {formatDate(item.issued_date)} · {item.issuer_name}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewDecree(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100"
                      >
                        <Eye className="w-3 h-3" />
                        Lihat
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadDecreePdf(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100"
                      >
                        <Download className="w-3 h-3" />
                        PDF
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              disabled={loadingDraftPreview || submitting || peekingNumber}
              onClick={handlePreviewDraft}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              {loadingDraftPreview ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
              Pratinjau PDF
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting || peekingNumber}
                className="inline-flex items-center gap-1.5 px-4 py-2 font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileBadge2 className="w-3.5 h-3.5" />
                )}
                {latest ? 'Konfirmasi & Terbitkan Ulang SK' : 'Konfirmasi & Terbitkan SK'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {draftPreviewUrl && (
        <Modal
          open={Boolean(draftPreviewUrl)}
          onClose={() => {
            if (draftPreviewUrl) URL.revokeObjectURL(draftPreviewUrl);
            setDraftPreviewUrl(null);
          }}
          title={`Pratinjau Draf ${decreeType === 'sk_pembimbing' ? 'SK Pembimbing' : 'SK Penguji'} — ${letterNumber}`}
          subtitle="Pratinjau ini belum menerbitkan SK atau mengunci nomor surat secara permanen."
          maxWidth="xl"
        >
          <iframe
            src={draftPreviewUrl}
            title="Pratinjau Draf SK"
            className="w-full h-[68vh] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950"
          />
        </Modal>
      )}

      {previewDecree && (
        <DocumentViewerModal
          open={Boolean(previewDecree)}
          onClose={() => setPreviewDecree(null)}
          title={`${previewDecree.decree_type === 'sk_pembimbing' ? 'SK Pembimbing' : 'SK Penguji'} (${previewDecree.letter_number})`}
          bucketName={previewDecree.bucket_name}
          filePath={previewDecree.file_path}
          mimeType="application/pdf"
        />
      )}
    </>
  );
}
