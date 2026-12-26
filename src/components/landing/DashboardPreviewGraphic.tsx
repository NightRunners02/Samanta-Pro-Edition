import {
  BookOpenCheck,
  CheckCircle2,
  Clock,
  FileCheck2,
  FileText,
  Lock,
  MessageSquareText,
} from 'lucide-react';

/**
 * Ilustrasi antarmuka dashboard akademik yang sepenuhnya menggunakan data contoh anonim.
 * Tidak memuat data mahasiswa, dosen, atau dokumen asli.
 */
export function DashboardPreviewGraphic() {
  const sampleChapters = [
    { code: 'BAB I', title: 'Pendahuluan', status: 'Disetujui', done: true },
    { code: 'BAB II', title: 'Tinjauan Pustaka', status: 'Disetujui', done: true },
    { code: 'BAB III', title: 'Metodologi Penelitian', status: 'Dalam Tinjauan', active: true },
    { code: 'BAB IV', title: 'Hasil dan Pembahasan', status: 'Terkunci', locked: true },
    { code: 'BAB V', title: 'Kesimpulan dan Saran', status: 'Terkunci', locked: true },
  ];

  const sampleStages = [
    { label: 'Judul', done: true },
    { label: 'SK Pembimbing', done: true },
    { label: 'Bimbingan', active: true },
    { label: 'Sidang', pending: true },
    { label: 'Kelulusan', pending: true },
  ];

  const activityBars = [34, 52, 46, 70, 62, 86, 74];

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white shadow-[0_28px_70px_-28px_rgba(15,23,42,0.28)] overflow-hidden text-left">
      {/* Window Chrome */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/assets/logo-umm-red.png"
            alt="Logo UMM"
            className="h-5 w-auto object-contain shrink-0"
          />
          <span className="h-3.5 w-px bg-slate-300 shrink-0" aria-hidden="true" />
          <span className="text-[11px] font-mono text-slate-600 truncate">
            samanta-taflow / ringkasan-tugas-akhir
          </span>
        </div>
        <span className="text-[10px] font-medium text-slate-400 whitespace-nowrap shrink-0 ml-2">
          Ilustrasi Antarmuka
        </span>
      </div>

      {/* Main Dashboard Content */}
      <div className="p-5 sm:p-6 space-y-5 bg-white">
        {/* Approval Stage Timeline */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-slate-800">Tahapan Persetujuan Tugas Akhir</span>
            <span className="font-mono text-[#B92329] font-medium">Ilustrasi Alur</span>
          </div>
          <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
            {sampleStages.map((stage, idx) => (
              <div key={stage.label} className="space-y-1.5">
                <div
                  className={`h-1.5 rounded-full ${
                    stage.done
                      ? 'bg-[#B92329]'
                      : stage.active
                        ? 'bg-slate-900'
                        : 'bg-slate-200'
                  }`}
                />
                <p
                  className={`text-[10px] leading-tight truncate ${
                    stage.done || stage.active
                      ? 'font-semibold text-slate-800'
                      : 'text-slate-400'
                  }`}
                >
                  {idx + 1}. {stage.label}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Anonymized Thesis Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-4 border-y border-slate-100">
          <div className="space-y-1 min-w-0">
            <p className="text-[11px] font-mono text-slate-400">
              Mahasiswa Contoh · Program Studi Contoh
            </p>
            <p className="text-sm font-semibold text-slate-950 leading-snug">
              Perancangan Sistem Pengelolaan Tugas Akhir Terintegrasi Berbasis Web
            </p>
            <p className="text-[11px] text-slate-500">
              Pembimbing 1: Dosen Contoh · Pembimbing 2: Ko-Pembimbing Contoh
            </p>
          </div>
          <div className="shrink-0 text-left sm:text-right">
            <p className="text-[10px] text-slate-400 font-medium">Progres Bimbingan</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-[#B92329]">2 / 5 Bab</p>
          </div>
        </div>

        {/* Summary Metrics Row */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="truncate">Naskah Bab</span>
              <BookOpenCheck className="w-3.5 h-3.5 text-[#B92329] shrink-0" />
            </div>
            <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 mt-1">
              BAB I–III
            </p>
          </div>
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="truncate">Bimbingan</span>
              <MessageSquareText className="w-3.5 h-3.5 text-slate-700 shrink-0" />
            </div>
            <p className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 mt-1">
              Tercatat
            </p>
          </div>
          <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span className="truncate">Dokumen SK</span>
              <FileCheck2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            </div>
            <p className="text-xs sm:text-sm font-semibold text-emerald-700 mt-1.5">Terverifikasi</p>
          </div>
        </div>

        {/* Chapters List + Document Activity Visual */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
          <div className="sm:col-span-7 space-y-2">
            <p className="text-[11px] font-semibold text-slate-700">Status Dokumen Tugas Akhir</p>
            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200/80">
              {sampleChapters.map((ch) => (
                <div
                  key={ch.code}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {ch.done ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    ) : ch.active ? (
                      <Clock className="w-3.5 h-3.5 text-[#B92329] shrink-0" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-slate-300 shrink-0" />
                    )}
                    <span className="font-mono font-semibold text-slate-500 shrink-0">
                      {ch.code}
                    </span>
                    <span className="text-slate-700 truncate">{ch.title}</span>
                  </div>
                  <span
                    className={`font-medium shrink-0 ${
                      ch.done
                        ? 'text-emerald-700'
                        : ch.active
                          ? 'text-[#B92329]'
                          : 'text-slate-400'
                    }`}
                  >
                    {ch.status}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="sm:col-span-5 flex flex-col justify-between rounded-lg border border-slate-200/80 bg-slate-50/60 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-slate-700">Aktivitas Unggah</p>
              <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </div>
            <div className="flex items-end gap-1.5 h-24 pt-4">
              {activityBars.map((height, idx) => (
                <div key={idx} className="flex-1 flex flex-col items-center h-full justify-end">
                  <div
                    className={`w-full rounded-t-sm transition-colors ${
                      idx === activityBars.length - 2
                        ? 'bg-[#B92329]'
                        : idx >= activityBars.length - 4
                          ? 'bg-slate-700'
                          : 'bg-slate-300'
                    }`}
                    style={{ height: `${height}%` }}
                  />
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pt-2 border-t border-slate-200/70">
              <span>Tahap Awal</span>
              <span>Tahap Akhir</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
