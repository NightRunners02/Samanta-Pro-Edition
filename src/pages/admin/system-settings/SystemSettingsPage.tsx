import React, { useEffect, useState } from 'react';
import { Image as ImageIcon, Loader2, RotateCcw, Save, Upload } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import {
  APP_ICON_PRESETS,
  DEFAULT_APP_ICON_URL,
  applyDocumentFavicon,
  processImageFileToIconDataUrl,
} from '../../../lib/appIcons';
import { logActivity, supabase } from '../../../lib/supabase';
import type { AcademicPeriod, SystemSettings } from '../../../types/database';

export function SystemSettingsPage() {
  const { profile, systemSettings, refreshSettings } = useAuth();
  const { showToast } = useToast();

  const [form, setForm] = useState<SystemSettings | null>(null);
  const [periods, setPeriods] = useState<AcademicPeriod[]>([]);
  const [formatsInput, setFormatsInput] = useState('pdf, docx, png, jpg');
  const [saving, setSaving] = useState(false);
  const [processingIcon, setProcessingIcon] = useState(false);
  const [iconPreviewError, setIconPreviewError] = useState(false);

  useEffect(() => {
    supabase.from('academic_periods').select('*').order('start_date', { ascending: false }).then(({ data }) => {
      setPeriods((data || []) as AcademicPeriod[]);
    });
  }, []);

  useEffect(() => {
    if (systemSettings) {
      setForm(systemSettings);
      setFormatsInput((systemSettings.allowed_file_formats || ['pdf', 'docx']).join(', '));
      setIconPreviewError(false);
    }
  }, [systemSettings]);

  const handleIconFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !form) return;

    const validMime = [
      'image/png',
      'image/jpeg',
      'image/webp',
      'image/svg+xml',
      'image/x-icon',
      'image/vnd.microsoft.icon',
    ].includes(file.type);
    const validExt = /\.(png|jpe?g|webp|svg|ico)$/i.test(file.name);

    if (!validMime && !validExt) {
      showToast('Format icon tidak didukung', 'warning', 'Pilih file PNG, JPG, WEBP, SVG, atau ICO dari perangkat Anda.');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      showToast('Ukuran file terlalu besar', 'warning', 'Maksimal ukuran file gambar adalah 5 MB.');
      return;
    }

    setProcessingIcon(true);
    try {
      const iconDataUrl = await processImageFileToIconDataUrl(file, 192);
      setIconPreviewError(false);
      setForm({ ...form, favicon_url: iconDataUrl });
      showToast('Icon berhasil dimuat', 'success', 'Klik "Simpan Konfigurasi Sistem" untuk menerapkan ke seluruh aplikasi.');
    } catch (err) {
      showToast(
        'Gagal memproses file icon',
        'error',
        err instanceof Error ? err.message : 'Pastikan file gambar valid.'
      );
    } finally {
      setProcessingIcon(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !profile) return;
    setSaving(true);

    const formats = formatsInput
      .split(',')
      .map((s) => s.trim().toLowerCase().replace(/^\./, ''))
      .filter(Boolean);

    const { error } = await supabase
      .from('system_settings')
      .update({
        app_name: form.app_name,
        logo_url: form.logo_url,
        favicon_url: form.favicon_url,
        active_period_id: form.active_period_id,
        max_supervisors: form.max_supervisors,
        max_examiners: form.max_examiners,
        default_min_sks: form.default_min_sks,
        default_min_gpa: form.default_min_gpa,
        default_max_plagiarism_pct: form.default_max_plagiarism_pct,
        max_upload_mb: form.max_upload_mb,
        allowed_file_formats: formats,
        email_config: form.email_config,
        notification_settings: form.notification_settings,
        maintenance_mode: form.maintenance_mode,
        updated_by: profile.id,
      })
      .eq('id', form.id);

    setSaving(false);
    if (error) {
      showToast('Gagal menyimpan pengaturan sistem', 'error', error.message);
      return;
    }

    applyDocumentFavicon(form.favicon_url);
    await refreshSettings();
    await logActivity('update_system_settings', 'system_settings', form.id, { app_name: form.app_name });
    showToast('System settings berhasil diterapkan', 'success');
  };

  if (!form) return null;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-xl font-bold tracking-tight">System Settings</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Konfigurasi identitas aplikasi, periode akademik aktif, ambang batas kelayakan TA, unggahan berkas, email, dan mode pemeliharaan.
        </p>
      </div>

      <form onSubmit={handleSave} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6 text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium mb-1">Application Name</label>
            <input type="text" required value={form.app_name} onChange={(e) => setForm({ ...form, app_name: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Periode Akademik Aktif</label>
            <select value={form.active_period_id || ''} onChange={(e) => setForm({ ...form, active_period_id: e.target.value || null })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950">
              <option value="">-- Pilih Periode --</option>
              {periods.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.academic_year})</option>)}
            </select>
          </div>
          <div>
            <label className="block font-medium mb-1">Logo URL (Opsional)</label>
            <input type="text" value={form.logo_url || ''} onChange={(e) => setForm({ ...form, logo_url: e.target.value || null })} placeholder="/src/assets/images/..." className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block font-medium mb-1.5">Icon / Favicon Aplikasi (Opsional)</label>
            <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-3">
              {/* Live Icon Preview + File/Media Picker */}
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
                  {!iconPreviewError ? (
                    <img
                      src={form.favicon_url || DEFAULT_APP_ICON_URL}
                      alt="Preview Icon Aplikasi"
                      referrerPolicy="no-referrer"
                      onError={() => setIconPreviewError(true)}
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <ImageIcon className="w-5 h-5 text-slate-400" />
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 max-w-full">
                    {!iconPreviewError ? (
                      <img
                        src={form.favicon_url || DEFAULT_APP_ICON_URL}
                        alt=""
                        className="w-3.5 h-3.5 rounded-xs object-contain shrink-0"
                      />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    )}
                    <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate">
                      {form.app_name || 'TAFlow'} — Tab Browser
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-medium cursor-pointer transition-colors">
                      {processingIcon ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Upload className="w-3 h-3" />
                      )}
                      <span>{processingIcon ? 'Memproses...' : 'Pilih File / Media'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon,.ico"
                        className="hidden"
                        onChange={handleIconFileSelect}
                        disabled={processingIcon}
                      />
                    </label>
                    {form.favicon_url && (
                      <button
                        type="button"
                        onClick={() => {
                          setIconPreviewError(false);
                          setForm({ ...form, favicon_url: null });
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Built-in Custom TAFlow Icons */}
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1.5">
                  Atau pilih icon bawaan TAFlow:
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {APP_ICON_PRESETS.map((preset) => {
                    const isSelected =
                      form.favicon_url === preset.dataUrl ||
                      (!form.favicon_url && preset.dataUrl === DEFAULT_APP_ICON_URL);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        title={preset.label}
                        onClick={() => {
                          setIconPreviewError(false);
                          setForm({ ...form, favicon_url: preset.dataUrl });
                        }}
                        className={`flex flex-col items-center gap-1 p-1.5 rounded-lg border transition-colors ${
                          isSelected
                            ? 'border-blue-600 bg-blue-50/80 dark:bg-blue-950/40 dark:border-cyan-400'
                            : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        <img
                          src={preset.dataUrl}
                          alt={preset.label}
                          className="w-7 h-7 rounded-md object-contain"
                        />
                        <span className="text-[10px] text-slate-600 dark:text-slate-300 truncate w-full text-center">
                          {preset.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Manual URL Input */}
              <div>
                <input
                  type="text"
                  value={form.favicon_url?.startsWith('data:') ? '' : form.favicon_url || ''}
                  onChange={(e) => {
                    setIconPreviewError(false);
                    setForm({ ...form, favicon_url: e.target.value || null });
                  }}
                  placeholder={
                    form.favicon_url?.startsWith('data:')
                      ? 'Icon lokal/preset aktif (tempel URL jika ingin mengganti)'
                      : 'Atau masukkan URL icon (https://...)'
                  }
                  className="w-full px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
                />
              </div>
            </div>
          </div>
          <div>
            <label className="block font-medium mb-1">Maksimal Pembimbing</label>
            <input type="number" min={1} max={3} value={form.max_supervisors} onChange={(e) => setForm({ ...form, max_supervisors: Number(e.target.value) })} className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Maksimal Penguji</label>
            <input type="number" min={1} max={5} value={form.max_examiners} onChange={(e) => setForm({ ...form, max_examiners: Number(e.target.value) })} className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Default Minimum SKS</label>
            <input type="number" value={form.default_min_sks} onChange={(e) => setForm({ ...form, default_min_sks: Number(e.target.value) })} className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Default Minimum IPK</label>
            <input type="number" step="0.01" value={form.default_min_gpa} onChange={(e) => setForm({ ...form, default_min_gpa: Number(e.target.value) })} className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Default Batas Plagiasi (%)</label>
            <input type="number" value={form.default_max_plagiarism_pct} onChange={(e) => setForm({ ...form, default_max_plagiarism_pct: Number(e.target.value) })} className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Batas Ukuran Upload (MB)</label>
            <input type="number" min={1} max={100} value={form.max_upload_mb} onChange={(e) => setForm({ ...form, max_upload_mb: Number(e.target.value) })} className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-medium mb-1">Format Berkas Diizinkan (pisahkan dengan koma)</label>
            <input type="text" value={formatsInput} onChange={(e) => setFormatsInput(e.target.value)} className="w-full px-3 py-2 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Email Pengirim Sistem</label>
            <input type="email" value={form.email_config?.sender_email || ''} onChange={(e) => setForm({ ...form, email_config: { ...form.email_config, sender_email: e.target.value } })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
          <div>
            <label className="block font-medium mb-1">Nama Pengirim Email</label>
            <input type="text" value={form.email_config?.sender_name || ''} onChange={(e) => setForm({ ...form, email_config: { ...form.email_config, sender_name: e.target.value } })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950" />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.notification_settings?.notify_on_schedule ?? true}
              onChange={(e) => setForm({ ...form, notification_settings: { ...form.notification_settings, notify_on_schedule: e.target.checked } })}
            />
            <span>Kirim notifikasi otomatis saat jadwal ujian tugas akhir dibuat atau diubah</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-amber-700 dark:text-amber-400 font-medium">
            <input
              type="checkbox"
              checked={form.maintenance_mode}
              onChange={(e) => setForm({ ...form, maintenance_mode: e.target.checked })}
            />
            <span>Aktifkan Maintenance Mode (menahan akses mahasiswa dan dosen sementara)</span>
          </label>
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 px-4 py-2 font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Simpan Konfigurasi Sistem
          </button>
        </div>
      </form>
    </div>
  );
}
