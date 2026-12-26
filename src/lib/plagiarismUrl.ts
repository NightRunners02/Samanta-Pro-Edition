export interface UrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  error?: string;
}

export interface SafeEmbedPreviewResult {
  supported: boolean;
  embedUrl: string | null;
  providerLabel: string;
  reason?: string;
}

const DISALLOWED_SCHEMES = ['javascript:', 'data:', 'file:', 'vbscript:', 'blob:', 'ftp:'];

/**
 * Validates a plagiarism submission document URL strictly on the client
 * before sending it to the backend SECURITY DEFINER RPC.
 */
export function validateSubmissionUrl(rawInput: string): UrlValidationResult {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'URL dokumen tugas akhir wajib diisi.' };
  }
  if (trimmed.length > 2048) {
    return { valid: false, error: 'URL terlalu panjang (maksimal 2048 karakter).' };
  }
  if (/\s/.test(trimmed)) {
    return { valid: false, error: 'URL tidak boleh mengandung spasi.' };
  }

  const lower = trimmed.toLowerCase();
  if (DISALLOWED_SCHEMES.some((scheme) => lower.startsWith(scheme))) {
    return { valid: false, error: 'Skema URL ini tidak diizinkan demi keamanan.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'Format URL tidak valid. Pastikan diawali dengan https:// atau http://.',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      valid: false,
      error: 'Gunakan URL lengkap yang diawali dengan https:// atau http://.',
    };
  }

  if (!parsed.hostname || !parsed.hostname.includes('.')) {
    return {
      valid: false,
      error: 'Domain URL tidak valid. Contoh: https://drive.google.com/...',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      error: 'URL tidak boleh menyertakan kredensial login (username/password).',
    };
  }

  return { valid: true, normalizedUrl: parsed.toString() };
}

/**
 * Resolves a safe, read-only iframe preview URL ONLY for known embeddable
 * document hosts (Google Drive/Docs/Sheets/Slides, Office Online / direct PDF).
 * Never throws; returns a graceful fallback reason when embedding is unsupported.
 */
export function resolveSafeEmbedPreview(rawUrl?: string | null): SafeEmbedPreviewResult {
  if (!rawUrl) {
    return {
      supported: false,
      embedUrl: null,
      providerLabel: 'Tidak ada URL',
      reason: 'Mahasiswa belum mengirimkan URL dokumen.',
    };
  }

  const check = validateSubmissionUrl(rawUrl);
  if (!check.valid || !check.normalizedUrl) {
    return {
      supported: false,
      embedUrl: null,
      providerLabel: 'URL Tidak Valid',
      reason: check.error || 'Format URL tidak dapat dipratinjau.',
    };
  }

  const parsed = new URL(check.normalizedUrl);
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname;

  // Google Drive file link: /file/d/{id}/... or ?id={id}
  if (host === 'drive.google.com') {
    const fileMatch = path.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    const idParam = parsed.searchParams.get('id');
    const fileId = fileMatch?.[1] || idParam;
    if (fileId) {
      return {
        supported: true,
        embedUrl: `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/preview`,
        providerLabel: 'Google Drive Preview',
      };
    }
    return {
      supported: false,
      embedUrl: null,
      providerLabel: 'Google Drive (Folder/Tautan Umum)',
      reason: 'Tautan Google Drive berupa folder atau format khusus sehingga tidak dapat disematkan langsung. Gunakan tombol Buka Dokumen.',
    };
  }

  // Google Docs / Sheets / Slides
  if (host === 'docs.google.com') {
    const docMatch = path.match(/\/(document|spreadsheets|presentation)\/d\/([a-zA-Z0-9_-]+)/);
    if (docMatch) {
      const [, docType, docId] = docMatch;
      return {
        supported: true,
        embedUrl: `https://docs.google.com/${docType}/d/${encodeURIComponent(docId)}/preview`,
        providerLabel: `Google ${docType === 'document' ? 'Docs' : docType === 'spreadsheets' ? 'Sheets' : 'Slides'} Preview`,
      };
    }
  }

  // Dropbox direct preview tweak
  if (host.endsWith('dropbox.com') && /\.(pdf|docx?|pptx?|xlsx?)($|\?)/i.test(path)) {
    const previewUrl = new URL(parsed.toString());
    previewUrl.searchParams.delete('dl');
    previewUrl.searchParams.set('raw', '1');
    if (path.toLowerCase().endsWith('.pdf')) {
      return {
        supported: true,
        embedUrl: previewUrl.toString(),
        providerLabel: 'Dropbox PDF Preview',
      };
    }
  }

  // Direct HTTPS PDF link
  if (parsed.protocol === 'https:' && /\.pdf$/i.test(path)) {
    return {
      supported: true,
      embedUrl: parsed.toString(),
      providerLabel: 'PDF Eksternal (HTTPS)',
    };
  }

  // OneDrive / SharePoint / other repositories typically block third-party iframes via X-Frame-Options
  if (host.includes('onedrive') || host.includes('1drv.ms') || host.includes('sharepoint.com')) {
    return {
      supported: false,
      embedUrl: null,
      providerLabel: 'OneDrive / SharePoint',
      reason: 'Penyedia penyimpanan membatasi sematan iframe lintas domain. Silakan gunakan tombol Buka Dokumen untuk memeriksa file asli di tab baru.',
    };
  }

  return {
    supported: false,
    embedUrl: null,
    providerLabel: host,
    reason: 'Penyedia URL ini mungkin membatasi pratinjau langsung di dalam halaman. Klik Buka Dokumen untuk membuka tautan asli dengan aman di tab baru.',
  };
}
