export interface PasswordStrengthReport {
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasDigit: boolean;
  score: number;
  isValid: boolean;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthReport {
  const minLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /[0-9]/.test(password);
  const score = [minLength, hasUpper, hasLower, hasDigit].filter(Boolean).length;

  return {
    minLength,
    hasUpper,
    hasLower,
    hasDigit,
    score,
    isValid: score === 4,
  };
}

export function getPasswordValidationError(
  password: string,
  confirmPassword?: string
): string | null {
  if (!password) {
    return 'Password baru wajib diisi.';
  }
  const report = evaluatePasswordStrength(password);
  if (!report.minLength) {
    return 'Password minimal 8 karakter.';
  }
  if (!report.hasUpper) {
    return 'Password harus mengandung minimal 1 huruf besar (A-Z).';
  }
  if (!report.hasLower) {
    return 'Password harus mengandung minimal 1 huruf kecil (a-z).';
  }
  if (!report.hasDigit) {
    return 'Password harus mengandung minimal 1 angka (0-9).';
  }
  if (confirmPassword !== undefined && password !== confirmPassword) {
    return 'Password Baru dan Konfirmasi Password Baru tidak sama.';
  }
  return null;
}

const CLIENT_KEY_STORAGE = 'taflow_pwd_reset_client_key';

export function getOrCreateResetClientKey(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    const existing = window.localStorage.getItem(CLIENT_KEY_STORAGE);
    if (existing && existing.length >= 12) return existing;
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    const next = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    window.localStorage.setItem(CLIENT_KEY_STORAGE, next);
    return next;
  } catch {
    return 'browser-session';
  }
}
