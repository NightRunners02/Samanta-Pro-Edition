import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Eye, EyeOff, KeyRound, Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { evaluatePasswordStrength, getPasswordValidationError } from '../../lib/passwordPolicy';
import { formatSupabaseError, supabase } from '../../lib/supabase';

interface AdminResetPasswordPanelProps {
  targetUserId: string;
  targetName: string;
  targetIdentifier?: string | null;
  roleLabel: 'Mahasiswa' | 'Dosen';
}

export function AdminResetPasswordPanel({
  targetUserId,
  targetName,
  targetIdentifier,
  roleLabel,
}: AdminResetPasswordPanelProps) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  useEffect(() => {
    setNewPassword('');
    setConfirmPassword('');
    setShowNew(false);
    setShowConfirm(false);
    setConfirming(false);
    setInlineError(null);
  }, [targetUserId]);

  if (profile?.role_code !== 'super_admin') {
    return null;
  }

  const strength = evaluatePasswordStrength(newPassword);
  const passwordsMatch = newPassword.length > 0 && newPassword === confirmPassword;

  const handleRequestConfirm = () => {
    const err = getPasswordValidationError(newPassword, confirmPassword);
    if (err) {
      setInlineError(err);
      return;
    }
    setInlineError(null);
    setConfirming(true);
  };

  const handleConfirmReset = async () => {
    const err = getPasswordValidationError(newPassword, confirmPassword);
    if (err) {
      setInlineError(err);
      setConfirming(false);
      return;
    }

    setSubmitting(true);
    setInlineError(null);

    const { data, error } = await supabase.rpc('admin_reset_user_password', {
      p_target_user_id: targetUserId,
      p_new_password: newPassword,
      p_confirm_password: confirmPassword,
    });

    setSubmitting(false);

    if (error) {
      const msg = formatSupabaseError(error, 'Gagal mereset password pengguna.');
      setInlineError(msg);
      showToast('Gagal mereset password', 'error', msg);
      return;
    }

    const result = data as { success?: boolean; message?: string } | null;
    if (result && result.success === false) {
      const msg = result.message || 'Gagal mereset password pengguna.';
      setInlineError(msg);
      showToast('Gagal mereset password', 'error', msg);
      return;
    }

    setNewPassword('');
    setConfirmPassword('');
    setShowNew(false);
    setShowConfirm(false);
    setConfirming(false);
    showToast(
      `Password ${roleLabel} diperbarui`,
      'success',
      `Password baru untuk ${targetName} langsung aktif tanpa mengubah data akademik.`
    );
  };

  return (
    <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 text-xs">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3.5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <KeyRound className="w-4 h-4 text-blue-700 dark:text-cyan-400 shrink-0 mt-0.5" />
            <div>
              <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                Reset Password {roleLabel}
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Khusus Superadmin · Memperbarui kata sandi akun tanpa mengubah {roleLabel === 'Mahasiswa' ? 'NIM, nama, atau data akademik' : 'NIDN/NIP, nama, atau data dosen'}.
              </p>
            </div>
          </div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
            Superadmin
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Password Baru
            </label>
            <div className="relative">
              <input
                type={showNew ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setConfirming(false);
                  if (inlineError) setInlineError(null);
                }}
                placeholder="Min. 8 karakter"
                className="w-full px-3 py-2 pr-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                aria-label={showNew ? 'Sembunyikan password baru' : 'Tampilkan password baru'}
              >
                {showNew ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Konfirmasi Password Baru
            </label>
            <div className="relative">
              <input
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setConfirming(false);
                  if (inlineError) setInlineError(null);
                }}
                placeholder="Ulangi password baru"
                className="w-full px-3 py-2 pr-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                aria-label={showConfirm ? 'Sembunyikan konfirmasi password' : 'Tampilkan konfirmasi password'}
              >
                {showConfirm ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>

        {(newPassword.length > 0 || confirmPassword.length > 0) && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px]">
            <span className={`inline-flex items-center gap-1 ${strength.minLength ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
              <Check className={`w-3 h-3 ${strength.minLength ? 'opacity-100' : 'opacity-30'}`} />
              Min. 8 karakter
            </span>
            <span className={`inline-flex items-center gap-1 ${strength.hasUpper ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
              <Check className={`w-3 h-3 ${strength.hasUpper ? 'opacity-100' : 'opacity-30'}`} />
              Huruf besar (A-Z)
            </span>
            <span className={`inline-flex items-center gap-1 ${strength.hasLower ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
              <Check className={`w-3 h-3 ${strength.hasLower ? 'opacity-100' : 'opacity-30'}`} />
              Huruf kecil (a-z)
            </span>
            <span className={`inline-flex items-center gap-1 ${strength.hasDigit ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
              <Check className={`w-3 h-3 ${strength.hasDigit ? 'opacity-100' : 'opacity-30'}`} />
              Angka (0-9)
            </span>
          </div>
        )}

        {confirmPassword.length > 0 && !passwordsMatch && (
          <p className="text-[11px] text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            Password Baru dan Konfirmasi Password Baru belum sama.
          </p>
        )}

        {inlineError && (
          <div className="rounded-md border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 px-2.5 py-2 text-[11px] text-red-700 dark:text-red-300 flex items-start gap-2">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{inlineError}</span>
          </div>
        )}

        {!confirming ? (
          <div className="flex items-center justify-end">
            <button
              type="button"
              disabled={submitting || !newPassword || !confirmPassword}
              onClick={handleRequestConfirm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950/70 font-medium transition-colors disabled:opacity-50"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Reset Password
            </button>
          </div>
        ) : (
          <div className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/40 p-3 space-y-2.5">
            <p className="text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
              Konfirmasi reset password untuk <span className="font-semibold">{targetName}</span>{' '}
              <span className="font-mono">({targetIdentifier || '—'})</span>? Password baru akan langsung berlaku untuk login akun ini.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirming(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmReset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white font-medium disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Ya, Reset Password
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
