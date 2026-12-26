import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import {
  evaluatePasswordStrength,
  getOrCreateResetClientKey,
  getPasswordValidationError,
} from '../../lib/passwordPolicy';
import { formatSupabaseError, supabase } from '../../lib/supabase';
import type { Department, Program } from '../../types/database';
import campusArchitectureImg from '../../assets/images/taflow_campus_architecture_1795267592702.jpg';

type AuthView = 'login' | 'register' | 'forgot' | 'reset';
type RecoveryStage = 'identify' | 'new_password' | 'done';
type RecoveryAccountType = 'student' | 'lecturer';

interface AuthPagesProps {
  initialView?: 'login' | 'register';
  onBackToLanding?: () => void;
}

export function AuthPages({ initialView = 'login', onBackToLanding }: AuthPagesProps = {}) {
  const {
    signInWithIdentifier,
    signUpStudent,
    updatePassword,
    isPasswordRecovery,
    systemSettings,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();

  const [view, setView] = useState<AuthView>(isPasswordRecovery ? 'reset' : initialView);
  const [submitting, setSubmitting] = useState(false);
  const [showPass, setShowPass] = useState(false);

  // Login state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Register state
  const [fullName, setFullName] = useState('');
  const [nim, setNim] = useState('');
  const [email, setEmail] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [programId, setProgramId] = useState('');
  const [entryYear, setEntryYear] = useState(new Date().getFullYear());
  const [regPassword, setRegPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // 3-Stage Account Recovery state (NIM/NIDN/NIP + Nama Lengkap, tanpa email/OTP)
  const [recoveryStage, setRecoveryStage] = useState<RecoveryStage>('identify');
  const [recoveryAccountType, setRecoveryAccountType] = useState<RecoveryAccountType>('student');
  const [recoveryIdentifier, setRecoveryIdentifier] = useState('');
  const [recoveryFullName, setRecoveryFullName] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [challengeQuestion, setChallengeQuestion] = useState('');
  const [challengeAnswer, setChallengeAnswer] = useState('');
  const [loadingChallenge, setLoadingChallenge] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [recoveryToken, setRecoveryToken] = useState('');
  const [verifiedAccount, setVerifiedAccount] = useState<{
    fullName: string;
    identifier: string;
    accountType: RecoveryAccountType;
  } | null>(null);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmNewPass, setShowConfirmNewPass] = useState(false);

  // Reference options from DB
  const [departments, setDepartments] = useState<Department[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loadingRef, setLoadingRef] = useState(true);
  const [refError, setRefError] = useState<string | null>(null);

  useEffect(() => {
    if (isPasswordRecovery) setView('reset');
  }, [isPasswordRecovery]);

  const loadRef = useCallback(async () => {
    setLoadingRef(true);
    setRefError(null);
    const [
      { data: deptData, error: deptError },
      { data: progData, error: progError },
    ] = await Promise.all([
      supabase.from('departments').select('*').eq('is_active', true).order('name'),
      supabase.from('programs').select('*').eq('is_active', true).order('name'),
    ]);

    if (deptError || progError) {
      const msg = formatSupabaseError(
        deptError || progError,
        'Gagal memuat daftar fakultas & program studi.'
      );
      setRefError(msg);
      setLoadingRef(false);
      return;
    }

    const loadedDepts = (deptData || []) as Department[];
    const loadedProgs = (progData || []) as Program[];
    setDepartments(loadedDepts);
    setPrograms(loadedProgs);

    setDepartmentId((prevDept) => {
      const nextDept = loadedDepts.some((d) => d.id === prevDept)
        ? prevDept
        : loadedDepts[0]?.id || '';
      const matchingProgs = loadedProgs.filter((p) => p.department_id === nextDept);
      setProgramId((prevProg) =>
        matchingProgs.some((p) => p.id === prevProg) ? prevProg : matchingProgs[0]?.id || ''
      );
      return nextDept;
    });

    setLoadingRef(false);
  }, []);

  useEffect(() => {
    loadRef();
  }, [loadRef]);

  const filteredPrograms = useMemo(
    () => programs.filter((p) => !departmentId || p.department_id === departmentId),
    [programs, departmentId]
  );

  const handleFacultyChange = (nextDeptId: string) => {
    setDepartmentId(nextDeptId);
    const matching = programs.filter((p) => p.department_id === nextDeptId);
    setProgramId(matching[0]?.id || '');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const { error } = await signInWithIdentifier(identifier, password);
    setSubmitting(false);

    if (error) {
      showToast('Gagal masuk', 'error', error);
      return;
    }
    showToast('Berhasil masuk ke Samanta – TAFlow', 'success');
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !nim.trim() || !departmentId || !programId) {
      showToast('Data belum lengkap', 'warning', 'Mohon lengkapi nama, NIM, fakultas, dan program studi.');
      return;
    }
    if (regPassword.length < 8) {
      showToast('Kata sandi terlalu pendek', 'warning', 'Minimal 8 karakter.');
      return;
    }
    if (regPassword !== confirmPassword) {
      showToast('Konfirmasi kata sandi tidak cocok', 'error');
      return;
    }

    setSubmitting(true);
    const { error } = await signUpStudent({
      fullName,
      nim,
      email: email.trim() || undefined,
      departmentId,
      programId,
      entryYear,
      password: regPassword,
    });
    setSubmitting(false);

    if (error) {
      showToast('Pendaftaran gagal', 'error', error);
      return;
    }

    showToast('Pendaftaran berhasil', 'success', 'Selamat datang di Samanta – TAFlow.');
  };

  const loadChallenge = useCallback(async () => {
    setLoadingChallenge(true);
    setChallengeAnswer('');
    const { data, error } = await supabase.rpc('create_password_reset_challenge');
    setLoadingChallenge(false);
    if (error || !data) {
      setChallengeId('');
      setChallengeQuestion('');
      setRecoveryError(
        formatSupabaseError(error, 'Gagal memuat verifikasi keamanan. Pastikan migrasi database terbaru sudah dijalankan.')
      );
      return;
    }
    const payload = data as { challenge_id?: string; question?: string };
    setChallengeId(payload.challenge_id || '');
    setChallengeQuestion(payload.question || '');
  }, []);

  const openForgotFlow = () => {
    setRecoveryStage('identify');
    setRecoveryAccountType('student');
    setRecoveryIdentifier(identifier.trim());
    setRecoveryFullName('');
    setRecoveryToken('');
    setVerifiedAccount(null);
    setNewPassword('');
    setConfirmNewPassword('');
    setShowNewPass(false);
    setShowConfirmNewPass(false);
    setHoneypot('');
    setRecoveryError(null);
    setView('forgot');
    void loadChallenge();
  };

  const handleIdentifyAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError(null);

    if (honeypot.trim() !== '') {
      setRecoveryError('Permintaan tidak dapat diproses oleh sistem.');
      return;
    }

    if (!recoveryIdentifier.trim() || !recoveryFullName.trim()) {
      const msg =
        recoveryAccountType === 'student'
          ? 'NIM dan Nama Lengkap wajib diisi.'
          : 'NIDN/NIP dan Nama Lengkap wajib diisi.';
      setRecoveryError(msg);
      showToast('Data belum lengkap', 'warning', msg);
      return;
    }

    const parsedAnswer = Number(challengeAnswer.trim());
    if (!challengeId || challengeAnswer.trim() === '' || Number.isNaN(parsedAnswer)) {
      const msg = 'Mohon isi jawaban verifikasi keamanan (CAPTCHA) dengan angka yang benar.';
      setRecoveryError(msg);
      showToast('Verifikasi diperlukan', 'warning', msg);
      return;
    }

    setSubmitting(true);
    const { data, error } = await supabase.rpc('verify_account_for_password_reset', {
      p_account_type: recoveryAccountType,
      p_identifier: recoveryIdentifier.trim(),
      p_full_name: recoveryFullName.trim(),
      p_challenge_id: challengeId,
      p_challenge_answer: Math.trunc(parsedAnswer),
      p_client_key: getOrCreateResetClientKey(),
    });
    setSubmitting(false);

    if (error) {
      const msg = formatSupabaseError(error, 'Gagal memverifikasi data akun.');
      setRecoveryError(msg);
      showToast('Verifikasi gagal', 'error', msg);
      void loadChallenge();
      return;
    }

    const result = data as {
      success?: boolean;
      error?: string;
      reset_token?: string;
      identifier?: string;
      full_name?: string;
      account_type?: RecoveryAccountType;
    } | null;

    if (!result?.success || !result.reset_token) {
      const msg = result?.error || 'Data akun tidak cocok dengan catatan di database.';
      setRecoveryError(msg);
      showToast('Identifikasi akun gagal', 'error', msg);
      void loadChallenge();
      return;
    }

    setRecoveryToken(result.reset_token);
    setVerifiedAccount({
      fullName: result.full_name || recoveryFullName.trim(),
      identifier: result.identifier || recoveryIdentifier.trim(),
      accountType: result.account_type || recoveryAccountType,
    });
    setNewPassword('');
    setConfirmNewPassword('');
    setShowNewPass(false);
    setShowConfirmNewPass(false);
    setRecoveryError(null);
    setRecoveryStage('new_password');
  };

  const handleCompleteRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError(null);

    const validationError = getPasswordValidationError(newPassword, confirmNewPassword);
    if (validationError) {
      setRecoveryError(validationError);
      showToast('Password tidak valid', 'warning', validationError);
      return;
    }

    setSubmitting(true);
    const { data, error } = await supabase.rpc('complete_self_password_reset', {
      p_reset_token: recoveryToken,
      p_new_password: newPassword,
      p_confirm_password: confirmNewPassword,
      p_client_key: getOrCreateResetClientKey(),
    });
    setSubmitting(false);

    if (error) {
      const msg = formatSupabaseError(error, 'Gagal memperbarui password.');
      setRecoveryError(msg);
      showToast('Gagal memperbarui password', 'error', msg);
      return;
    }

    const result = data as {
      success?: boolean;
      error?: string;
      message?: string;
      identifier?: string;
    } | null;

    if (!result?.success) {
      const msg = result?.error || 'Sesi pemulihan tidak valid atau telah berakhir.';
      setRecoveryError(msg);
      showToast('Reset password gagal', 'error', msg);
      return;
    }

    const successMsg =
      result.message || 'Password berhasil diperbarui. Silakan masuk menggunakan password baru.';
    if (result.identifier) {
      setIdentifier(result.identifier);
    }
    setPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setRecoveryToken('');
    setRecoveryStage('done');
    showToast('Password berhasil diperbarui', 'success', successMsg);
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = getPasswordValidationError(newPassword, confirmNewPassword);
    if (validationError) {
      showToast('Kata sandi tidak valid', 'warning', validationError);
      return;
    }
    setSubmitting(true);
    const { error } = await updatePassword(newPassword);
    setSubmitting(false);
    if (error) {
      showToast('Gagal memperbarui kata sandi', 'error', error);
      return;
    }
    showToast('Password berhasil diperbarui', 'success', 'Silakan masuk menggunakan password baru.');
    setView('login');
  };

  const recoveryStrength = useMemo(() => evaluatePasswordStrength(newPassword), [newPassword]);
  const recoveryMatch = newPassword.length > 0 && newPassword === confirmNewPassword;

  const appName = systemSettings?.app_name && systemSettings.app_name !== 'TAFlow'
    ? systemSettings.app_name
    : 'Samanta – TAFlow';

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Left Institutional Showcase Panel */}
      <div className="hidden lg:flex lg:col-span-6 relative overflow-hidden bg-slate-900 flex-col justify-between p-10 text-white">
        <img
          src={campusArchitectureImg}
          alt="Perpustakaan riset akademik modern"
          className="absolute inset-0 w-full h-full object-cover opacity-40"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-900/75 to-slate-950/60" />

        <div className="relative z-10 flex items-center gap-3.5">
          <img
            src="/assets/logo-umm-white.png"
            alt="Logo Resmi Universitas Muhammadiyah Malang"
            className="h-12 w-auto object-contain shrink-0"
          />
          <span className="h-8 w-px bg-white/25 shrink-0" aria-hidden="true" />
          <div className="leading-tight">
            <span className="text-lg font-bold tracking-tight font-display block">{appName}</span>
            <span className="text-[11px] text-slate-300 block">Sistem Informasi Tugas Akhir</span>
          </div>
        </div>

        <div className="relative z-10 max-w-lg space-y-5">
          <h1 className="text-3xl font-bold tracking-tight leading-tight text-balance">
            Platform Terpadu Manajemen Tugas Akhir Akademik
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Mengelola seluruh siklus tugas akhir secara transparan dan terstruktur — mulai dari pengajuan judul, penetapan dosen pembimbing, bimbingan digital, sidang akhir, penilaian rubrik, verifikasi plagiasi berbasis URL, hingga yudisium.
          </p>
          <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/15 text-xs">
            <div>
              <p className="font-semibold text-white">8 Fase Terpantau</p>
              <p className="text-slate-400 mt-0.5">Alur progres otomatis</p>
            </div>
            <div>
              <p className="font-semibold text-white">SK Digital QR</p>
              <p className="text-slate-400 mt-0.5">Verifikasi keaslian resmi</p>
            </div>
            <div>
              <p className="font-semibold text-white">Deteksi Bentrok</p>
              <p className="text-slate-400 mt-0.5">Validasi jadwal ujian</p>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          {appName} Academic Information System
        </p>
      </div>

      {/* Right Authentication Form Panel */}
      <div className="lg:col-span-6 flex flex-col justify-between p-6 sm:p-10 lg:p-14 bg-white dark:bg-slate-950">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {onBackToLanding && (
              <button
                type="button"
                onClick={onBackToLanding}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-cyan-400 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Beranda</span>
              </button>
            )}
            <div className="flex items-center gap-2.5 lg:hidden">
              <img
                src="/assets/logo-umm-red.png"
                alt="Logo Resmi Universitas Muhammadiyah Malang"
                className="h-8 w-auto object-contain shrink-0 dark:hidden"
              />
              <img
                src="/assets/logo-umm-white.png"
                alt="Logo Resmi Universitas Muhammadiyah Malang"
                className="h-8 w-auto object-contain shrink-0 hidden dark:block"
              />
              <span className="text-sm font-bold tracking-tight font-display">{appName}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Ubah tema"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="w-full max-w-md mx-auto my-auto py-8">
          {view === 'login' && (
            <form onSubmit={handleLogin} className="space-y-5">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Masuk ke {appName}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Mahasiswa masuk dengan NIM, sedangkan Dosen &amp; Admin menggunakan NIP atau NIDN.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    NIM / NIP / NIDN
                  </label>
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Mahasiswa: NIM · Dosen/Admin: NIP atau NIDN"
                    className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Kata Sandi
                    </label>
                    <button
                      type="button"
                      onClick={openForgotFlow}
                      className="text-xs font-semibold text-blue-700 dark:text-cyan-400 hover:underline"
                    >
                      Lupa Kata Sandi?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className="w-full px-3.5 py-2.5 pr-10 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                      aria-label="Tampilkan kata sandi"
                    >
                      {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Masuk
              </button>

              <p className="text-xs text-center text-slate-500 dark:text-slate-400">
                Mahasiswa belum memiliki akun?{' '}
                <button
                  type="button"
                  onClick={() => setView('register')}
                  className="font-semibold text-blue-700 dark:text-cyan-400 hover:underline"
                >
                  Daftar Akun Mahasiswa
                </button>
              </p>
            </form>
          )}

          {view === 'register' && (
            <form onSubmit={handleRegister} className="space-y-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Registrasi Mahasiswa</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Akun baru otomatis terdaftar dengan hak akses Mahasiswa. Perubahan role hanya dapat dilakukan oleh Administrator.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nama lengkap sesuai KTM"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    NIM
                  </label>
                  <input
                    type="text"
                    required
                    value={nim}
                    onChange={(e) => setNim(e.target.value)}
                    placeholder="202310370311001"
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tahun Masuk
                  </label>
                  <input
                    type="number"
                    required
                    min={2015}
                    max={2035}
                    value={entryYear}
                    onChange={(e) => setEntryYear(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Email <span className="font-normal text-slate-400">(Opsional)</span>
                  </label>
                  <input
                    type="text"
                    inputMode="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Opsional — boleh dikosongkan atau isi email dummy"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                  />
                </div>

                {refError && (
                  <div className="sm:col-span-2 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 flex items-start justify-between gap-3 text-xs text-red-700 dark:text-red-300">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">Gagal memuat Fakultas &amp; Program Studi</p>
                        <p className="text-[11px] opacity-90 mt-0.5">{refError}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={loadRef}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 text-[11px] font-medium hover:bg-red-50 shrink-0"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Muat Ulang
                    </button>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Fakultas
                  </label>
                  <select
                    required
                    disabled={loadingRef || departments.length === 0}
                    value={departmentId}
                    onChange={(e) => handleFacultyChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30 disabled:opacity-60"
                  >
                    {loadingRef ? (
                      <option value="">Memuat fakultas...</option>
                    ) : departments.length === 0 ? (
                      <option value="">Belum ada fakultas aktif</option>
                    ) : (
                      <>
                        <option value="" disabled>
                          -- Pilih Fakultas --
                        </option>
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Program Studi
                  </label>
                  <select
                    required
                    disabled={loadingRef || filteredPrograms.length === 0}
                    value={programId}
                    onChange={(e) => setProgramId(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30 disabled:opacity-60"
                  >
                    {loadingRef ? (
                      <option value="">Memuat program studi...</option>
                    ) : filteredPrograms.length === 0 ? (
                      <option value="">Belum ada prodi pada fakultas ini</option>
                    ) : (
                      <>
                        <option value="" disabled>
                          -- Pilih Program Studi --
                        </option>
                        {filteredPrograms.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.degree_level} {p.name}
                          </option>
                        ))}
                      </>
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kata Sandi
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Konfirmasi Kata Sandi
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ulangi kata sandi"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Buat Akun Mahasiswa
              </button>

              <p className="text-xs text-center text-slate-500 dark:text-slate-400">
                Sudah memiliki akun?{' '}
                <button
                  type="button"
                  onClick={() => setView('login')}
                  className="font-semibold text-blue-700 dark:text-cyan-400 hover:underline"
                >
                  Kembali ke halaman Masuk
                </button>
              </p>
            </form>
          )}

          {view === 'forgot' && (
            <div className="space-y-5">
              {recoveryStage !== 'done' && (
                <button
                  type="button"
                  onClick={() => {
                    if (recoveryStage === 'new_password') {
                      setRecoveryStage('identify');
                      setRecoveryToken('');
                      setRecoveryError(null);
                      void loadChallenge();
                    } else {
                      setView('login');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {recoveryStage === 'new_password' ? 'Kembali ke Identifikasi Akun' : 'Kembali ke Halaman Masuk'}
                </button>
              )}

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-blue-700 dark:text-cyan-400">
                    Pemulihan Akun ·{' '}
                    {recoveryStage === 'identify'
                      ? 'Tahap 1 / 3'
                      : recoveryStage === 'new_password'
                        ? 'Tahap 2 / 3'
                        : 'Tahap 3 / 3'}
                  </span>
                </div>
                <h2 className="text-2xl font-bold tracking-tight">
                  {recoveryStage === 'identify'
                    ? 'Lupa Kata Sandi?'
                    : recoveryStage === 'new_password'
                      ? 'Buat Password Baru'
                      : 'Reset Password Berhasil'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {recoveryStage === 'identify'
                    ? 'Verifikasi identitas menggunakan NIM atau NIDN/NIP beserta Nama Lengkap yang terdaftar di database TAFlow.'
                    : recoveryStage === 'new_password'
                      ? 'Identitas akun terverifikasi. Silakan tetapkan password baru untuk akun Anda.'
                      : 'Kata sandi akun Anda telah diperbarui dan siap digunakan.'}
                </p>
              </div>

              {recoveryError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{recoveryError}</span>
                </div>
              )}

              {recoveryStage === 'identify' && (
                <form onSubmit={handleIdentifyAccount} className="space-y-4">
                  {/* Honeypot field invisible to human users */}
                  <input
                    type="text"
                    name="website_url"
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    value={honeypot}
                    onChange={(e) => setHoneypot(e.target.value)}
                    className="hidden"
                  />

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Jenis Akun
                    </label>
                    <div className="grid grid-cols-2 gap-2 p-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900">
                      <button
                        type="button"
                        onClick={() => {
                          setRecoveryAccountType('student');
                          setRecoveryError(null);
                        }}
                        className={`py-2 px-3 rounded-md text-xs font-medium transition-colors ${
                          recoveryAccountType === 'student'
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        Mahasiswa
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRecoveryAccountType('lecturer');
                          setRecoveryError(null);
                        }}
                        className={`py-2 px-3 rounded-md text-xs font-medium transition-colors ${
                          recoveryAccountType === 'lecturer'
                            ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        Dosen / Tendik
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      {recoveryAccountType === 'student' ? 'NIM' : 'NIDN atau NIP'}
                    </label>
                    <input
                      type="text"
                      required
                      value={recoveryIdentifier}
                      onChange={(e) => {
                        setRecoveryIdentifier(e.target.value);
                        if (recoveryError) setRecoveryError(null);
                      }}
                      placeholder={
                        recoveryAccountType === 'student'
                          ? 'Masukkan NIM terdaftar (contoh: 202310370311001)'
                          : 'Masukkan NIDN atau NIP terdaftar'
                      }
                      className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Nama Lengkap
                    </label>
                    <input
                      type="text"
                      required
                      value={recoveryFullName}
                      onChange={(e) => {
                        setRecoveryFullName(e.target.value);
                        if (recoveryError) setRecoveryError(null);
                      }}
                      placeholder="Masukkan nama lengkap sesuai data terdaftar"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
                    />
                  </div>

                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                        <ShieldCheck className="w-3.5 h-3.5 text-blue-700 dark:text-cyan-400" />
                        Verifikasi Keamanan (Anti-Bot)
                      </span>
                      <button
                        type="button"
                        disabled={loadingChallenge}
                        onClick={() => void loadChallenge()}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-cyan-400 hover:underline disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${loadingChallenge ? 'animate-spin' : ''}`} />
                        Ganti Soal
                      </button>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <div className="px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 select-none shrink-0 min-w-[112px] text-center">
                        {loadingChallenge ? 'Memuat...' : challengeQuestion || '—'}
                      </div>
                      <input
                        type="number"
                        inputMode="numeric"
                        required
                        disabled={!challengeId || loadingChallenge}
                        value={challengeAnswer}
                        onChange={(e) => {
                          setChallengeAnswer(e.target.value);
                          if (recoveryError) setRecoveryError(null);
                        }}
                        placeholder="Hasil hitung"
                        className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || loadingChallenge || !challengeId}
                    className="w-full py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    Verifikasi Identitas Akun
                  </button>
                </form>
              )}

              {recoveryStage === 'new_password' && (
                <form onSubmit={handleCompleteRecovery} className="space-y-4">
                  {verifiedAccount && (
                    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 p-3 flex items-start gap-2.5">
                      <KeyRound className="w-4 h-4 text-blue-700 dark:text-cyan-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 text-xs">
                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {verifiedAccount.fullName}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {verifiedAccount.accountType === 'student' ? 'NIM' : 'NIDN/NIP'}: {verifiedAccount.identifier}
                        </p>
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Password Baru
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPass ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => {
                          setNewPassword(e.target.value);
                          if (recoveryError) setRecoveryError(null);
                        }}
                        placeholder="Minimal 8 karakter (huruf besar, kecil, angka)"
                        className="w-full px-3.5 py-2.5 pr-10 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPass((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                        aria-label={showNewPass ? 'Sembunyikan password baru' : 'Tampilkan password baru'}
                      >
                        {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Konfirmasi Password Baru
                    </label>
                    <div className="relative">
                      <input
                        type={showConfirmNewPass ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={confirmNewPassword}
                        onChange={(e) => {
                          setConfirmNewPassword(e.target.value);
                          if (recoveryError) setRecoveryError(null);
                        }}
                        placeholder="Ulangi password baru"
                        className="w-full px-3.5 py-2.5 pr-10 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmNewPass((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                        aria-label={showConfirmNewPass ? 'Sembunyikan konfirmasi password' : 'Tampilkan konfirmasi password'}
                      >
                        {showConfirmNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3 space-y-1.5 text-[11px]">
                    <p className="font-medium text-slate-700 dark:text-slate-300">
                      Persyaratan Kekuatan Password:
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <span className={`inline-flex items-center gap-1 ${recoveryStrength.minLength ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                        <Check className={`w-3.5 h-3.5 ${recoveryStrength.minLength ? 'opacity-100' : 'opacity-30'}`} />
                        Minimal 8 karakter
                      </span>
                      <span className={`inline-flex items-center gap-1 ${recoveryStrength.hasUpper ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                        <Check className={`w-3.5 h-3.5 ${recoveryStrength.hasUpper ? 'opacity-100' : 'opacity-30'}`} />
                        Huruf besar (A-Z)
                      </span>
                      <span className={`inline-flex items-center gap-1 ${recoveryStrength.hasLower ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                        <Check className={`w-3.5 h-3.5 ${recoveryStrength.hasLower ? 'opacity-100' : 'opacity-30'}`} />
                        Huruf kecil (a-z)
                      </span>
                      <span className={`inline-flex items-center gap-1 ${recoveryStrength.hasDigit ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}>
                        <Check className={`w-3.5 h-3.5 ${recoveryStrength.hasDigit ? 'opacity-100' : 'opacity-30'}`} />
                        Angka (0-9)
                      </span>
                    </div>
                    {confirmNewPassword.length > 0 && (
                      <p className={`pt-1 font-medium ${recoveryMatch ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                        {recoveryMatch
                          ? 'Konfirmasi password cocok.'
                          : 'Password Baru dan Konfirmasi Password Baru tidak sama.'}
                      </p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    Simpan Password Baru
                  </button>
                </form>
              )}

              {recoveryStage === 'done' && (
                <div className="space-y-4">
                  <div className="rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 p-4 flex items-start gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div className="text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                      <p className="font-semibold text-sm">
                        Password berhasil diperbarui. Silakan masuk menggunakan password baru.
                      </p>
                      {verifiedAccount && (
                        <p className="font-mono text-[11px] opacity-90">
                          Akun: {verifiedAccount.fullName} ({verifiedAccount.identifier})
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRecoveryStage('identify');
                      setView('login');
                    }}
                    className="w-full py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors"
                  >
                    Masuk ke {appName}
                  </button>
                </div>
              )}
            </div>
          )}

          {view === 'reset' && (
            <form onSubmit={handleReset} className="space-y-5">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">Atur Ulang Kata Sandi</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Masukkan kata sandi baru untuk akun {appName} Anda.
                </p>
              </div>
              <div className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kata Sandi Baru
                  </label>
                  <div className="relative">
                    <input
                      type={showNewPass ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 pr-10 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                      aria-label={showNewPass ? 'Sembunyikan kata sandi baru' : 'Tampilkan kata sandi baru'}
                    >
                      {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Konfirmasi Kata Sandi Baru
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirmNewPass ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 pr-10 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmNewPass((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                      aria-label={showConfirmNewPass ? 'Sembunyikan konfirmasi kata sandi' : 'Tampilkan konfirmasi kata sandi'}
                    >
                      {showConfirmNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Simpan Kata Sandi Baru
              </button>
            </form>
          )}
        </div>

        <p className="text-[11px] text-slate-400 dark:text-slate-500 text-center lg:text-left">
          Dilindungi dengan Supabase Row Level Security &amp; Enkripsi Dokumen Akademik.
        </p>
      </div>
    </div>
  );
}
