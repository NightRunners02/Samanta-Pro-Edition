import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileEdit,
  Loader2,
  Lock,
  XCircle,
  CalendarClock,
} from 'lucide-react';
import { cn } from '../../lib/utils';

const STATUS_CONFIG: Record<
  string,
  { label: string; colorClass: string; icon: 'check' | 'clock' | 'alert' | 'x' | 'edit' | 'calendar' | 'spin' | 'lock' }
> = {
  locked: { label: 'Terkunci', colorClass: 'text-slate-500 dark:text-slate-400', icon: 'lock' },
  not_started: { label: 'Terkunci', colorClass: 'text-slate-500 dark:text-slate-400', icon: 'lock' },
  none: { label: 'Belum Ada', colorClass: 'text-slate-500 dark:text-slate-400', icon: 'clock' },
  draft: { label: 'Draft', colorClass: 'text-slate-500 dark:text-slate-400', icon: 'edit' },
  incomplete: { label: 'Belum Lengkap', colorClass: 'text-slate-500 dark:text-slate-400', icon: 'clock' },
  not_submitted: { label: 'Belum Diunggah', colorClass: 'text-slate-500 dark:text-slate-400', icon: 'clock' },
  pending: { label: 'Menunggu', colorClass: 'text-amber-700 dark:text-amber-400', icon: 'clock' },
  pending_verification: { label: 'Menunggu Verifikasi', colorClass: 'text-amber-700 dark:text-amber-400', icon: 'clock' },
  requested: { label: 'Diajukan', colorClass: 'text-amber-700 dark:text-amber-400', icon: 'clock' },
  waiting_review: { label: 'Menunggu Pemeriksaan', colorClass: 'text-blue-700 dark:text-blue-400', icon: 'clock' },
  submitted: { label: 'Menunggu Pemeriksaan', colorClass: 'text-blue-700 dark:text-blue-400', icon: 'clock' },
  under_review: { label: 'Menunggu Pemeriksaan', colorClass: 'text-cyan-700 dark:text-cyan-400', icon: 'spin' },
  under_verification: { label: 'Sedang Diverifikasi', colorClass: 'text-cyan-700 dark:text-cyan-400', icon: 'spin' },
  verification: { label: 'Verifikasi Admin', colorClass: 'text-cyan-700 dark:text-cyan-400', icon: 'spin' },
  waiting_confirmation: { label: 'Menunggu Konfirmasi', colorClass: 'text-cyan-700 dark:text-cyan-400', icon: 'spin' },
  in_progress: { label: 'Aktif – Menunggu Pengumpulan', colorClass: 'text-blue-700 dark:text-blue-400', icon: 'edit' },
  scheduled: { label: 'Terjadwal', colorClass: 'text-blue-700 dark:text-blue-400', icon: 'calendar' },
  rescheduled: { label: 'Dijadwal Ulang', colorClass: 'text-amber-700 dark:text-amber-400', icon: 'calendar' },
  ongoing: { label: 'Berlangsung', colorClass: 'text-cyan-700 dark:text-cyan-400', icon: 'spin' },
  needs_revision: { label: 'Perlu Revisi', colorClass: 'text-amber-700 dark:text-amber-400', icon: 'alert' },
  revision_required: { label: 'Perlu Revisi', colorClass: 'text-amber-700 dark:text-amber-400', icon: 'alert' },
  confirmed: { label: 'Revisi Dikonfirmasi', colorClass: 'text-emerald-700 dark:text-emerald-400', icon: 'check' },
  approved: { label: 'Disetujui', colorClass: 'text-emerald-700 dark:text-emerald-400', icon: 'check' },
  completed: { label: 'Selesai', colorClass: 'text-emerald-700 dark:text-emerald-400', icon: 'check' },
  graduated: { label: 'Lulus / Selesai', colorClass: 'text-emerald-700 dark:text-emerald-400', icon: 'check' },
  active: { label: 'Aktif', colorClass: 'text-blue-700 dark:text-blue-400', icon: 'edit' },
  rejected: { label: 'Ditolak', colorClass: 'text-rose-700 dark:text-rose-400', icon: 'x' },
  cancelled: { label: 'Dibatalkan', colorClass: 'text-rose-700 dark:text-rose-400', icon: 'x' },
  inactive: { label: 'Nonaktif', colorClass: 'text-slate-500 dark:text-slate-400', icon: 'x' },
  belum_terpenuhi: { label: 'Belum Terpenuhi', colorClass: 'text-rose-700 dark:text-rose-400', icon: 'x' },
  menunggu_verifikasi: { label: 'Menunggu Verifikasi', colorClass: 'text-amber-700 dark:text-amber-400', icon: 'clock' },
  perlu_revisi: { label: 'Perlu Revisi', colorClass: 'text-amber-700 dark:text-amber-400', icon: 'alert' },
  terpenuhi: { label: 'Terpenuhi', colorClass: 'text-emerald-700 dark:text-emerald-400', icon: 'check' },
  upload_terkunci: { label: 'Upload Terkunci', colorClass: 'text-rose-700 dark:text-rose-400', icon: 'lock' },
  upload_terbuka: { label: 'Upload Terbuka', colorClass: 'text-emerald-700 dark:text-emerald-400', icon: 'check' },
};

export const PLAGIARISM_STATUS_LABELS: Record<string, string> = {
  not_submitted: 'Belum Mengirim URL',
  pending_verification: 'Menunggu Verifikasi Admin',
  under_verification: 'Sedang Diverifikasi',
  revision_required: 'Perlu Perbaikan URL',
  rejected: 'Ditolak',
  approved: 'Selesai Diverifikasi',
};

export const CHAPTER_PROGRESS_STATUS_LABELS: Record<string, string> = {
  locked: 'Belum Dikerjakan',
  not_started: 'Belum Dikerjakan',
  active: 'Sedang Direvisi',
  in_progress: 'Sedang Direvisi',
  waiting_review: 'Menunggu Pemeriksaan',
  waiting_confirmation: 'Menunggu Pemeriksaan',
  submitted: 'Menunggu Pemeriksaan',
  needs_revision: 'Perlu Revisi',
  confirmed: 'Disetujui',
  approved: 'Disetujui',
};

export const GUIDANCE_STATUS_LABELS: Record<string, string> = {
  requested: 'Menunggu Persetujuan',
  scheduled: 'Menunggu Persetujuan',
  rescheduled: 'Dijadwal Ulang',
  needs_revision: 'Perlu Revisi',
  completed: 'Disetujui',
  rejected: 'Ditolak',
};

export function StatusBadge({
  status,
  customLabel,
  className,
}: {
  status?: string | null;
  customLabel?: string;
  className?: string;
}) {
  const key = (status || 'pending').toLowerCase();
  const cfg = STATUS_CONFIG[key] || {
    label: key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    colorClass: 'text-slate-700 dark:text-slate-300',
    icon: 'clock' as const,
  };

  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap', cfg.colorClass, className)}>
      {cfg.icon === 'check' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
      {cfg.icon === 'clock' && <Clock className="w-3.5 h-3.5 shrink-0" />}
      {cfg.icon === 'alert' && <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
      {cfg.icon === 'x' && <XCircle className="w-3.5 h-3.5 shrink-0" />}
      {cfg.icon === 'edit' && <FileEdit className="w-3.5 h-3.5 shrink-0" />}
      {cfg.icon === 'calendar' && <CalendarClock className="w-3.5 h-3.5 shrink-0" />}
      {cfg.icon === 'spin' && <Loader2 className="w-3.5 h-3.5 shrink-0" />}
      {cfg.icon === 'lock' && <Lock className="w-3.5 h-3.5 shrink-0" />}
      <span>{customLabel || cfg.label}</span>
    </span>
  );
}
