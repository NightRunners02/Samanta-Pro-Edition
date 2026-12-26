import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookCheck,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  Loader2,
  MessageSquareText,
  Printer,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import { downloadDecreePdf, printDecreePdf } from '../../lib/decreeService';
import { getSignedDocumentUrl, supabase } from '../../lib/supabase';
import { cn, formatDate, formatDateTime } from '../../lib/utils';
import type {
  DecreeType,
  OfficialDecree,
  Profile,
  SkKopEligibilityResult,
  SkKopIssuanceState,
  ThesisSubmission,
} from '../../types/database';
import { Modal } from '../ui/Modal';

export type SkKopAutoType = 'sk_progres_bab' | 'sk_bimbingan';

interface SkKopProgressGuidanceSectionProps {
  thesis: ThesisSubmission | null;
  studentProfile?: Profile | null;
  decrees: OfficialDecree[];
  eligibility: Partial<Record<SkKopAutoType, SkKopEligibilityResult | null>>;
  issuanceStates?: Partial<Record<SkKopAutoType, SkKopIssuanceState | null>>;
  generatingType: DecreeType | null;
  visibleTypes?: SkKopAutoType[];
  eligibilityError?: string | null;
  onRetry?: (type: SkKopAutoType) => void;
}

type CardColorTone = 'green' | 'yellow' | 'red' | 'gray';

const CARD_SPECS: Record<
  SkKopAutoType,
  {
    title: string;
    subtitle: string;
    shortLabel: string;
  }
> = {
  sk_progres_bab: {
    title: 'SK KOP – Progres Tugas Akhir Per Bab',
    subtitle:
      'Diterbitkan otomatis setelah seluruh BAB I sampai BAB V disetujui dosen pembimbing tanpa revisi tertunda.',
    shortLabel: 'Progres Bab',
  },
  sk_bimbingan: {
    title: 'SK KOP – Bimbingan TA',
    subtitle:
      'Diterbitkan otomatis setelah jumlah sesi bimbingan yang disetujui memenuhi batas minimal program studi.',
    shortLabel: 'Bimbingan TA',
  },
};

function resolveCardVisualState(params: {
  latest: OfficialDecree | null;
  elig: SkKopEligibilityResult | null | undefined;
  issuanceState: SkKopIssuanceState | null | undefined;
  isGenerating: boolean;
  eligibilityError?: string | null;
}): {
  tone: CardColorTone;
  badgeLabel: string;
  wrapperClass: string;
  badgeClass: string;
  iconBoxClass: string;
  isProcessing: boolean;
  isFailed: boolean;
} {
  const { latest, elig, issuanceState, isGenerating, eligibilityError } = params;

  const isProcessing = isGenerating || issuanceState?.status === 'processing';
  if (isProcessing) {
    return {
      tone: 'yellow',
      badgeLabel: 'Sedang Diproses',
      wrapperClass:
        'border-amber-200 dark:border-amber-900/70 bg-amber-50/40 dark:bg-amber-950/20',
      badgeClass:
        'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300',
      iconBoxClass:
        'border-amber-200 dark:border-amber-800 bg-amber-100/80 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300',
      isProcessing: true,
      isFailed: false,
    };
  }

  if (latest && !latest.needs_reissue && (elig ? elig.eligible : true)) {
    return {
      tone: 'green',
      badgeLabel: 'Berhasil Diterbitkan',
      wrapperClass:
        'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/35 dark:bg-emerald-950/15',
      badgeClass:
        'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300',
      iconBoxClass:
        'border-emerald-200 dark:border-emerald-800 bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
      isProcessing: false,
      isFailed: false,
    };
  }

  if (issuanceState?.status === 'failed' || Boolean(eligibilityError)) {
    return {
      tone: 'red',
      badgeLabel: 'Gagal Diterbitkan',
      wrapperClass:
        'border-rose-200 dark:border-rose-900/70 bg-rose-50/35 dark:bg-rose-950/15',
      badgeClass:
        'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300',
      iconBoxClass:
        'border-rose-200 dark:border-rose-800 bg-rose-100/80 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300',
      isProcessing: false,
      isFailed: true,
    };
  }

  if (elig?.eligible || latest?.needs_reissue) {
    return {
      tone: 'yellow',
      badgeLabel: 'Memenuhi Syarat',
      wrapperClass:
        'border-amber-200 dark:border-amber-900/70 bg-amber-50/35 dark:bg-amber-950/15',
      badgeClass:
        'border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300',
      iconBoxClass:
        'border-amber-200 dark:border-amber-800 bg-amber-100/80 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300',
      isProcessing: false,
      isFailed: false,
    };
  }

  if (elig?.state === 'blocked_error') {
    return {
      tone: 'red',
      badgeLabel: 'Belum Memenuhi Syarat',
      wrapperClass:
        'border-rose-200 dark:border-rose-900/70 bg-rose-50/30 dark:bg-rose-950/15',
      badgeClass:
        'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-300',
      iconBoxClass:
        'border-rose-200 dark:border-rose-800 bg-rose-100/80 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300',
      isProcessing: false,
      isFailed: false,
    };
  }

  return {
    tone: 'gray',
    badgeLabel: 'Belum Memenuhi Syarat',
    wrapperClass:
      'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/30',
    badgeClass:
      'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
    iconBoxClass:
      'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400',
    isProcessing: false,
    isFailed: false,
  };
}

function getLatestDecree(decrees: OfficialDecree[], type: SkKopAutoType): OfficialDecree | null {
  const matches = decrees
    .filter((d) => d.decree_type === type)
    .sort((a, b) => b.version_number - a.version_number);
  return matches.find((d) => d.is_latest) || matches[0] || null;
}

export function SkKopProgressGuidanceSection({
  thesis,
  studentProfile,
  decrees,
  eligibility,
  issuanceStates = {},
  generatingType,
  visibleTypes = ['sk_progres_bab', 'sk_bimbingan'],
  eligibilityError = null,
  onRetry,
}: SkKopProgressGuidanceSectionProps) {
  const { showToast } = useToast();
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [printingId, setPrintingId] = useState<string | null>(null);
  const [previewDecree, setPreviewDecree] = useState<OfficialDecree | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewSignedUrl, setPreviewSignedUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const loadPreviewBinary = async (target: OfficialDecree) => {
    setPreviewLoading(true);
    setPreviewError(null);

    const [{ data: blob, error: dlErr }, signed] = await Promise.all([
      supabase.storage.from(target.bucket_name || 'official-decrees').download(target.file_path),
      getSignedDocumentUrl(target.bucket_name || 'official-decrees', target.file_path, 3600),
    ]);

    setPreviewSignedUrl(signed);

    if (dlErr || !blob) {
      if (signed) {
        setPreviewBlobUrl(null);
      } else {
        setPreviewError(dlErr?.message || 'Gagal memuat file PDF resmi dari penyimpanan aman.');
      }
      setPreviewLoading(false);
      return;
    }

    const pdfBlob = new Blob([blob], { type: 'application/pdf' });
    const nextUrl = URL.createObjectURL(pdfBlob);
    setPreviewBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextUrl;
    });
    setPreviewLoading(false);
  };

  useEffect(() => {
    if (!previewDecree) {
      setPreviewBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setPreviewSignedUrl(null);
      setPreviewError(null);
      return;
    }
    loadPreviewBinary(previewDecree);
  }, [previewDecree?.id]);

  useEffect(() => {
    return () => {
      if (previewBlobUrl) {
        URL.revokeObjectURL(previewBlobUrl);
      }
    };
  }, [previewBlobUrl]);

  const handleDownload = async (decree: OfficialDecree) => {
    setDownloadingId(decree.id);
    const { error } = await downloadDecreePdf(decree);
    setDownloadingId(null);
    if (error) {
      showToast('Gagal mengunduh PDF', 'error', error);
      return;
    }
    const label = CARD_SPECS[decree.decree_type as SkKopAutoType]?.title || 'Dokumen SK KOP';
    showToast(`${label} berhasil diunduh`, 'success');
  };

  const handlePrint = async (decree: OfficialDecree) => {
    setPrintingId(decree.id);
    const { error } = await printDecreePdf(decree);
    setPrintingId(null);
    if (error) {
      showToast('Gagal mencetak PDF', 'error', error);
    }
  };

  const issuedCount = visibleTypes.filter((t) => Boolean(getLatestDecree(decrees, t))).length;
  const iframeSrc = previewBlobUrl || previewSignedUrl;

  return (
    <section
      aria-labelledby="sk-kop-auto-heading"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 id="sk-kop-auto-heading" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {visibleTypes.length === 1
              ? CARD_SPECS[visibleTypes[0]].title
              : 'Dokumen SK KOP Otomatis – Progres Bab & Bimbingan TA'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Penerbitan otomatis terverifikasi database dengan KOP resmi UMM, QR Code verifikasi keaslian, dan stempel digital fakultas/prodi.
          </p>
        </div>
        {visibleTypes.length > 1 && (
          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
            {issuedCount}/{visibleTypes.length} Dokumen Terbit
          </span>
        )}
      </div>

      <div
        className={cn(
          'grid grid-cols-1 gap-4',
          visibleTypes.length > 1 ? 'lg:grid-cols-2' : 'grid-cols-1'
        )}
      >
        {visibleTypes.map((type) => {
          const spec = CARD_SPECS[type];
          const latest = getLatestDecree(decrees, type);
          const elig = eligibility[type] || null;
          const issuanceState = issuanceStates[type] || null;
          const isGenerating = generatingType === type;
          const visual = resolveCardVisualState({
            latest,
            elig,
            issuanceState,
            isGenerating,
            eligibilityError,
          });
          const hasIssuedPdf = Boolean(latest);
          const metrics = elig?.metrics;

          const studentName = latest?.snapshot_data?.student_name || studentProfile?.full_name || '—';
          const studentNim = latest?.snapshot_data?.student_nim || studentProfile?.nim_nip || '—';
          const programName = latest?.program_name || studentProfile?.program?.name || '—';
          const thesisTitle = latest?.snapshot_data?.thesis_title || thesis?.title || 'Belum ada judul TA';

          const approvedBab = metrics?.approved_chapters ?? (latest?.snapshot_data?.chapters?.length || 0);
          const approvedSessions =
            metrics?.approved_sessions ?? latest?.snapshot_data?.approved_guidance_count ?? 0;
          const minGuidance =
            metrics?.min_guidance_sessions ?? latest?.snapshot_data?.min_guidance_sessions ?? null;
          const guidanceSource =
            metrics?.config_source ?? latest?.snapshot_data?.guidance_config_source ?? null;

          const missingList = elig?.missing_requirements || [];
          const Icon = type === 'sk_progres_bab' ? BookCheck : MessageSquareText;
          const failureMessage = issuanceState?.error || eligibilityError;

          return (
            <div
              key={type}
              className={cn(
                'rounded-xl border p-5 flex flex-col justify-between gap-4 transition-colors',
                visual.wrapperClass
              )}
            >
              <div className="space-y-4">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={cn(
                        'w-10 h-10 rounded-lg border flex items-center justify-center shrink-0',
                        visual.iconBoxClass
                      )}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span>Dokumen Resmi PDF · SK KOP</span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {spec.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                        {spec.subtitle}
                      </p>
                    </div>
                  </div>

                  {/* 5-State Status Badge */}
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium self-start shrink-0',
                      visual.badgeClass
                    )}
                  >
                    {visual.isProcessing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : visual.tone === 'green' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : visual.tone === 'red' ? (
                      <XCircle className="w-3.5 h-3.5 shrink-0" />
                    ) : visual.tone === 'yellow' ? (
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{visual.badgeLabel}</span>
                  </span>
                </div>

                {/* Progress / Requirement Metric Bar */}
                <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                  {type === 'sk_progres_bab' ? (
                    <>
                      <div className="space-y-0.5">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Capaian BAB I–V</p>
                        <p className="font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {approvedBab} / 5 Bab Disetujui
                        </p>
                      </div>
                      <div className="space-y-0.5 text-left sm:text-right">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Pemeriksaan Pembimbing</p>
                        <p className="font-medium text-slate-800 dark:text-slate-200">
                          {(metrics?.revision_chapters ?? 0) > 0
                            ? `${metrics?.revision_chapters} bab perlu revisi`
                            : (metrics?.waiting_chapters ?? 0) > 0
                              ? `${metrics?.waiting_chapters} bab menunggu pemeriksaan`
                              : approvedBab === 5
                                ? 'Seluruh bab disetujui'
                                : 'Menunggu penyelesaian bab'}
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="space-y-0.5">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Sesi Bimbingan Disetujui
                        </p>
                        <p className="font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {approvedSessions} / {minGuidance !== null ? minGuidance : 'Belum diatur'} sesi
                        </p>
                      </div>
                      <div className="space-y-0.5 text-left sm:text-right">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Sumber Ketentuan Minimal
                        </p>
                        <p className="font-medium text-slate-800 dark:text-slate-200">
                          {guidanceSource === 'submission_requirements' ||
                          guidanceSource?.includes('submission_requirements')
                            ? 'Persyaratan Program Studi'
                            : guidanceSource === 'programs.min_guidance_sessions' ||
                                guidanceSource?.includes('programs.min_guidance_sessions')
                              ? 'Pengaturan Kuota Program Studi'
                              : minGuidance !== null
                                ? 'Konfigurasi Database'
                                : 'Belum dikonfigurasi Admin'}
                        </p>
                      </div>
                    </>
                  )}
                </div>

                {/* Official Metadata Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 text-xs">
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Nomor Dokumen</p>
                    <p
                      className={cn(
                        'font-mono mt-0.5 truncate',
                        latest
                          ? 'font-semibold text-slate-900 dark:text-slate-100'
                          : 'text-slate-400 dark:text-slate-500'
                      )}
                      title={latest?.letter_number || 'Belum diterbitkan'}
                    >
                      {latest?.letter_number || 'Belum diterbitkan'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Tanggal Terbit</p>
                    <p
                      className={cn(
                        'font-mono tabular-nums mt-0.5',
                        latest
                          ? 'font-medium text-slate-900 dark:text-slate-100'
                          : 'text-slate-400 dark:text-slate-500'
                      )}
                    >
                      {latest ? formatDate(latest.issued_date) : 'Belum diterbitkan'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Nama &amp; NIM</p>
                    <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                      {studentName} <span className="font-mono text-slate-500">({studentNim})</span>
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Program Studi</p>
                    <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                      {programName}
                    </p>
                  </div>
                  <div className="sm:col-span-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Judul Tugas Akhir</p>
                    <p className="text-slate-800 dark:text-slate-200 mt-0.5 line-clamp-2 leading-relaxed">
                      {thesisTitle}
                    </p>
                  </div>
                </div>

                {/* Processing Notice */}
                {visual.isProcessing && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3 py-2.5 text-[11px] text-amber-800 dark:text-amber-300">
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 mt-0.5" />
                    <span>
                      Sistem sedang membuat file PDF SK KOP, menandatangani QR Code, dan menyimpannya ke Supabase Storage...
                    </span>
                  </div>
                )}

                {/* Reissue Warning */}
                {!visual.isProcessing && !visual.isFailed && latest?.needs_reissue && (
                  <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3 py-2.5 text-[11px] text-amber-800 dark:text-amber-300">
                    <RefreshCw className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      Terdapat pembaruan data {spec.shortLabel.toLowerCase()}. Sistem akan memperbarui dokumen SK KOP secara otomatis setelah seluruh persyaratan kembali terpenuhi.
                    </span>
                  </div>
                )}

                {/* Failure Error Panel + Retry */}
                {visual.isFailed && failureMessage && (
                  <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-3 text-[11px] text-rose-800 dark:text-rose-300 space-y-2">
                    <div className="space-y-0.5">
                      <p className="font-semibold">Penerbitan PDF otomatis mengalami kendala</p>
                      <p className="leading-relaxed break-words">{failureMessage}</p>
                      {(issuanceState?.failedAt || (issuanceState?.retryCount ?? 0) > 0) && (
                        <p className="text-[10px] font-mono opacity-80 pt-0.5">
                          {issuanceState?.failedAt ? `Waktu gagal: ${formatDateTime(issuanceState.failedAt)}` : ''}
                          {issuanceState?.failedAt && (issuanceState?.retryCount ?? 0) > 0 ? ' · ' : ''}
                          {(issuanceState?.retryCount ?? 0) > 0
                            ? `Percobaan: ${issuanceState?.retryCount}/${issuanceState?.maxRetries || 3}`
                            : ''}
                        </p>
                      )}
                    </div>
                    {onRetry && elig?.eligible && (
                      <button
                        type="button"
                        onClick={() => onRetry(type)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-md bg-rose-700 hover:bg-rose-800 text-white transition-colors"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Coba Terbitkan Ulang</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Manual trigger if eligible & not yet issued & not processing */}
                {!visual.isProcessing &&
                  !visual.isFailed &&
                  elig?.eligible &&
                  (!latest || latest.needs_reissue) &&
                  onRetry && (
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/20 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
                      <span>Seluruh persyaratan terpenuhi. Penerbitan otomatis siap diproses.</span>
                      <button
                        type="button"
                        onClick={() => onRetry(type)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-700 hover:bg-amber-800 text-white font-medium shrink-0"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Proses Sekarang</span>
                      </button>
                    </div>
                  )}

                {/* Missing requirements notice */}
                {!eligibilityError && !elig?.eligible && missingList.length > 0 && (
                  <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/70 px-3.5 py-2.5 text-[11px] space-y-1">
                    <p className="font-semibold text-slate-700 dark:text-slate-300">
                      Persyaratan yang masih harus diselesaikan:
                    </p>
                    <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-400">
                      {missingList.slice(0, 4).map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Action Buttons: Strictly disabled until real PDF is issued */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-800">
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                  {latest?.file_name || 'PDF belum diterbitkan'}
                </p>

                <div className="flex flex-wrap items-center gap-2 ml-auto">
                  <button
                    type="button"
                    disabled={!hasIssuedPdf || visual.isProcessing}
                    onClick={() => latest && setPreviewDecree(latest)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 disabled:pointer-events-none transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Lihat PDF</span>
                  </button>

                  <button
                    type="button"
                    disabled={!hasIssuedPdf || visual.isProcessing || printingId === latest?.id}
                    onClick={() => latest && handlePrint(latest)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-45 disabled:pointer-events-none transition-colors"
                  >
                    {printingId === latest?.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Printer className="w-3.5 h-3.5" />
                    )}
                    <span>Cetak PDF</span>
                  </button>

                  <button
                    type="button"
                    disabled={!hasIssuedPdf || visual.isProcessing || downloadingId === latest?.id}
                    onClick={() => latest && handleDownload(latest)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-45 disabled:pointer-events-none transition-colors"
                  >
                    {downloadingId === latest?.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>Download PDF</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Real PDF Preview Modal */}
      {previewDecree && (
        <Modal
          open={Boolean(previewDecree)}
          onClose={() => setPreviewDecree(null)}
          title={`${CARD_SPECS[previewDecree.decree_type as SkKopAutoType]?.title || 'Preview SK KOP'} — ${previewDecree.letter_number}`}
          subtitle={`Diterbitkan ${formatDate(previewDecree.issued_date)} · Penandatangan: ${previewDecree.issuer_name}`}
          maxWidth="xl"
          footer={
            <div className="w-full flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={printingId === previewDecree.id}
                onClick={() => handlePrint(previewDecree)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
              >
                {printingId === previewDecree.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Printer className="w-3.5 h-3.5" />
                )}
                <span>Cetak PDF</span>
              </button>
              <button
                type="button"
                disabled={downloadingId === previewDecree.id}
                onClick={() => handleDownload(previewDecree)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50 transition-colors"
              >
                {downloadingId === previewDecree.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>Download PDF</span>
              </button>
            </div>
          }
        >
          {previewLoading && (
            <div className="flex flex-col items-center justify-center py-20 text-slate-500 dark:text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin mb-2 text-blue-600" />
              <p className="text-xs">Memuat pratinjau PDF SK KOP resmi dari penyimpanan aman...</p>
            </div>
          )}

          {!previewLoading && previewError && (
            <div className="py-12 text-center text-xs text-rose-600 dark:text-rose-400">
              {previewError}
            </div>
          )}

          {!previewLoading && !previewError && iframeSrc && (
            <iframe
              src={iframeSrc}
              title={`Preview ${previewDecree.letter_number}`}
              className="w-full h-[68vh] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950"
            />
          )}
        </Modal>
      )}
    </section>
  );
}
