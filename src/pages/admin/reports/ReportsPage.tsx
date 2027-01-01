import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileDown,
  Loader2,
  Printer,
  Search,
} from 'lucide-react';
import { DataTable, type ColumnDef } from '../../../components/ui/DataTable';
import { Modal } from '../../../components/ui/Modal';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import {
  fetchAcademicReportData,
  type AcademicReportDataset,
} from '../../../lib/academicReportData';
import {
  generateAcademicReportPdf,
  REPORT_TYPES,
  type ReportType,
} from '../../../lib/academicReportPdf';
import { formatLecturerAcademicName } from '../../../lib/decreeService';
import { buildDocumentVerificationUrl, resolveStampLabelSet } from '../../../lib/pdfDigitalAuth';
import { logActivity, supabase } from '../../../lib/supabase';
import { exportToCsv, formatDate, formatDateTime, formatRoleLabel } from '../../../lib/utils';
import type {
  AcademicPeriod,
  DocumentVerificationRecord,
  Program,
} from '../../../types/database';

function stripInternalFields(rows: Array<Record<string, string | number>>) {
  return rows.map((row) => {
    const clean: Record<string, string | number> = {};
    for (const [key, val] of Object.entries(row)) {
      if (key === 'id' || key.startsWith('_')) continue;
      clean[key] = val;
    }
    return clean;
  });
}

export function ReportsPage() {
  const { profile, systemSettings, activePeriod } = useAuth();
  const { showToast } = useToast();

  const [reportType, setReportType] = useState<ReportType>('submissions');
  const [programs, setPrograms] = useState<Program[]>([]);
  const [periods, setPeriods] = useState<AcademicPeriod[]>([]);
  const [programFilter, setProgramFilter] = useState('all');
  const [periodFilter, setPeriodFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [loading, setLoading] = useState(true);
  const [dataset, setDataset] = useState<AcademicReportDataset>({
    rows: [],
    stats: [],
    title: 'Laporan Pengajuan Judul Tugas Akhir',
    subtitle: '',
    availableStatuses: [],
  });

  const [pdfBusy, setPdfBusy] = useState<'preview' | 'download' | 'print' | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewFilename, setPreviewFilename] = useState('taflow_laporan.pdf');
  const printIframeRef = useRef<HTMLIFrameElement | null>(null);
  const [printBlobUrl, setPrintBlobUrl] = useState<string | null>(null);
  const issuedReportCacheRef = useRef<{
    fingerprint: string;
    documentNumber: string;
    verificationCode: string;
    issuedDate: string;
  } | null>(null);

  useEffect(() => {
    Promise.all([
      supabase.from('programs').select('*, department:departments(*)').order('name'),
      supabase.from('academic_periods').select('*').order('start_date', { ascending: false }),
    ]).then(([{ data: pData }, { data: perData }]) => {
      setPrograms((pData || []) as Program[]);
      setPeriods((perData || []) as AcademicPeriod[]);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      if (printBlobUrl) URL.revokeObjectURL(printBlobUrl);
    };
  }, [printBlobUrl]);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    const result = await fetchAcademicReportData({
      reportType,
      programFilter,
      periodFilter,
      statusFilter,
      dateFrom,
      dateTo,
    });
    setDataset(result);
    setLoading(false);
  }, [reportType, programFilter, periodFilter, statusFilter, dateFrom, dateTo]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const displayedRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return dataset.rows;
    return dataset.rows.filter((row) =>
      Object.entries(row).some(([k, v]) => {
        if (k === 'id' || k.startsWith('_')) return false;
        return String(v ?? '').toLowerCase().includes(q);
      })
    );
  }, [dataset.rows, searchQuery]);

  const buildPdfBlob = useCallback(async (): Promise<{
    blob: Blob;
    filename: string;
    documentNumber: string;
    verificationCode: string;
  }> => {
    const selectedProgram = programs.find((p) => p.id === programFilter) || null;
    const selectedPeriod = periods.find((p) => p.id === periodFilter) || null;
    const institutionName = systemSettings?.app_name?.trim() || 'TAFlow';

    const scopedDepartment =
      selectedProgram?.department ||
      (profile?.role_code === 'program_admin' ? profile?.department : null) ||
      null;

    const facultyName = scopedDepartment?.name || 'Semua Fakultas Akademik';
    const facultyCode = scopedDepartment?.code || null;
    const programName = selectedProgram
      ? `${selectedProgram.degree_level} ${selectedProgram.name}`
      : 'Semua Program Studi';
    const programCode = selectedProgram?.code || null;

    const periodLabel = selectedPeriod
      ? `${selectedPeriod.name} (${selectedPeriod.academic_year})`
      : activePeriod
        ? `Semua Periode (Aktif: ${activePeriod.name})`
        : 'Semua Periode';
    const dateRangeLabel =
      dateFrom || dateTo
        ? `${dateFrom ? formatDate(dateFrom) : 'Awal'} s/d ${dateTo ? formatDate(dateTo) : 'Sekarang'}`
        : 'Semua Tanggal';

    const profileAcademicName = profile ? formatLecturerAcademicName(profile) : null;
    const certSigName = systemSettings?.certificate_config?.signatory_name?.trim() || null;
    const certSigNip = systemSettings?.certificate_config?.signatory_nip?.trim() || null;

    let signerName = profileAcademicName || 'Administrator Akademik';
    let signerTitle =
      profile?.position?.trim() ||
      (profile?.role_code === 'super_admin'
        ? 'Super Admin Akademik TA FLOW'
        : 'Administrator Akademik TA FLOW');
    let signerNip: string | null = profile?.nim_nip || null;

    if (scopedDepartment?.dean_name?.trim()) {
      const deanName = scopedDepartment.dean_name.trim();
      signerName = deanName;
      signerTitle = `Dekan ${scopedDepartment.name}`;
      const isProfileDean =
        profile &&
        (profile.full_name.trim() === deanName || profileAcademicName === deanName);
      signerNip =
        scopedDepartment.dean_nip?.trim() ||
        (certSigName === deanName ? certSigNip : null) ||
        (isProfileDean ? profile?.nim_nip || null : null);
    } else if (selectedProgram) {
      signerTitle = profile?.position?.trim() || `Ketua Program Studi ${selectedProgram.name}`;
    }

    const issuedDate = new Date().toISOString().slice(0, 10);
    const fingerprint = JSON.stringify({
      reportType,
      programFilter,
      periodFilter,
      statusFilter,
      dateFrom,
      dateTo,
      searchQuery: searchQuery.trim(),
      rowCount: displayedRows.length,
      firstId: displayedRows[0]?.id ?? null,
      lastId: displayedRows[displayedRows.length - 1]?.id ?? null,
      signerName,
      signerTitle,
      signerNip,
    });

    const stampInfo = resolveStampLabelSet({
      institutionName,
      facultyName,
      facultyCode,
      programName,
      programCode,
    });

    let docNumber = '';
    let verificationCode = '';
    let effectiveIssuedDate = issuedDate;

    if (issuedReportCacheRef.current?.fingerprint === fingerprint) {
      docNumber = issuedReportCacheRef.current.documentNumber;
      verificationCode = issuedReportCacheRef.current.verificationCode;
      effectiveIssuedDate = issuedReportCacheRef.current.issuedDate;
    } else {
      const reportTypeLabel =
        REPORT_TYPES.find((r) => r.id === reportType)?.label.replace(/^\d+\.\s*/, '') ||
        dataset.title;

      const { data: registered, error: regError } = await supabase.rpc(
        'register_academic_report_verification',
        {
          p_report_type: reportType,
          p_document_type: reportTypeLabel,
          p_document_title: dataset.title,
          p_institution_name: institutionName,
          p_faculty_name: facultyName,
          p_faculty_code: facultyCode,
          p_program_name: programName,
          p_program_code: programCode,
          p_stamp_unit: stampInfo.stampUnitLabel,
          p_signer_name: signerName,
          p_signer_title: signerTitle,
          p_signer_nip: signerNip,
          p_issued_date: issuedDate,
          p_metadata: {
            period_label: periodLabel,
            date_range_label: dateRangeLabel,
            row_count: displayedRows.length,
            status_filter: statusFilter,
          },
        }
      );

      if (!regError && registered) {
        const rec = registered as DocumentVerificationRecord;
        docNumber = rec.document_number;
        verificationCode = rec.verification_code;
        effectiveIssuedDate = rec.issued_date || issuedDate;
      } else {
        const unitSlug = (programCode || facultyCode || 'AKAD')
          .replace(/[^a-zA-Z0-9]/g, '')
          .toUpperCase();
        const instSlug = institutionName.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 8) || 'TAFLOW';
        const stampHash = Math.random().toString(36).slice(2, 6).toUpperCase();
        docNumber = `LAP/${unitSlug}/${instSlug}/${stampHash}/${issuedDate.slice(0, 4)}`;
        verificationCode = `TFR-${reportType.slice(0, 4).toUpperCase()}-${stampHash}${issuedDate.slice(5, 7)}`;
      }

      issuedReportCacheRef.current = {
        fingerprint,
        documentNumber: docNumber,
        verificationCode,
        issuedDate: effectiveIssuedDate,
      };
    }

    const verificationUrl = buildDocumentVerificationUrl(verificationCode);
    const blob = await generateAcademicReportPdf({
      reportType,
      reportTitle: dataset.title,
      reportSubtitle: dataset.subtitle,
      institutionName,
      facultyName,
      facultyCode,
      programName,
      programCode,
      periodLabel,
      dateRangeLabel,
      generatedBy: profile?.full_name || 'Administrator',
      generatedByRole: formatRoleLabel(profile?.role_code),
      generatedAt: formatDateTime(new Date().toISOString()),
      signerName,
      signerTitle,
      signerNip,
      contactEmail: systemSettings?.email_config?.sender_email || null,
      documentNumber: docNumber,
      verificationCode,
      verificationUrl,
      issuedDate: effectiveIssuedDate,
      rows: displayedRows,
      stats: dataset.stats,
    });

    const filename = `taflow_laporan_${reportType}_${effectiveIssuedDate}.pdf`;
    return { blob, filename, documentNumber: docNumber, verificationCode };
  }, [
    programs,
    programFilter,
    periods,
    periodFilter,
    statusFilter,
    systemSettings,
    profile,
    activePeriod,
    dateFrom,
    dateTo,
    searchQuery,
    reportType,
    dataset.title,
    dataset.subtitle,
    dataset.stats,
    displayedRows,
  ]);

  const handlePreviewPdf = async () => {
    setPdfBusy('preview');
    try {
      const { blob, filename } = await buildPdfBlob();
      const nextUrl = URL.createObjectURL(blob);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setPreviewFilename(filename);
      setPreviewOpen(true);
    } catch (err) {
      showToast(
        'Gagal membuat pratinjau PDF',
        'error',
        err instanceof Error ? err.message : 'Terjadi kesalahan saat menyusun PDF.'
      );
    } finally {
      setPdfBusy(null);
    }
  };

  const handleDownloadPdf = async (existingUrl?: string, existingName?: string) => {
    setPdfBusy('download');
    try {
      let urlToDownload = existingUrl;
      let fileToSave = existingName;
      let tempCreated = false;
      let docMeta: { documentNumber?: string; verificationCode?: string } = {};

      if (!urlToDownload || !fileToSave) {
        const res = await buildPdfBlob();
        urlToDownload = URL.createObjectURL(res.blob);
        fileToSave = res.filename;
        docMeta = {
          documentNumber: res.documentNumber,
          verificationCode: res.verificationCode,
        };
        tempCreated = true;
      }

      const anchor = document.createElement('a');
      anchor.href = urlToDownload;
      anchor.download = fileToSave;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);

      if (tempCreated) {
        setTimeout(() => URL.revokeObjectURL(urlToDownload!), 1500);
      }

      await logActivity('export_academic_report_pdf', 'reports', null, {
        report_type: reportType,
        row_count: displayedRows.length,
        ...docMeta,
      });
      showToast('PDF laporan berhasil diunduh', 'success');
    } catch (err) {
      showToast(
        'Gagal mengunduh PDF',
        'error',
        err instanceof Error ? err.message : 'Terjadi kesalahan saat mengunduh PDF.'
      );
    } finally {
      setPdfBusy(null);
    }
  };

  const handlePrintPdf = async (existingUrl?: string) => {
    setPdfBusy('print');
    try {
      let urlToPrint = existingUrl;
      if (!urlToPrint) {
        const { blob } = await buildPdfBlob();
        urlToPrint = URL.createObjectURL(blob);
        setPrintBlobUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return urlToPrint!;
        });
      }

      const frame = printIframeRef.current;
      if (frame) {
        frame.src = urlToPrint;
        frame.onload = () => {
          try {
            frame.contentWindow?.focus();
            frame.contentWindow?.print();
          } catch {
            window.print();
          }
        };
      } else {
        window.print();
      }
    } catch {
      window.print();
    } finally {
      setPdfBusy(null);
    }
  };

  const keys =
    displayedRows.length > 0
      ? Object.keys(displayedRows[0]).filter((k) => k !== 'id' && !k.startsWith('_'))
      : ['Info'];

  const columns: ColumnDef<Record<string, string | number>>[] = keys.map((k) => ({
    key: k,
    header: k.replace(/_/g, ' '),
    sortValue: (r) => r[k] ?? '',
    render: (r) => (
      <span className="max-w-xs block truncate" title={String(r[k] ?? '—')}>
        {String(r[k] ?? '—')}
      </span>
    ),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 no-print">
        <div>
          <h1 className="text-xl font-bold tracking-tight">Laporan Akademik</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Ekspor CSV, pratinjau langsung, cetak, atau unduh PDF resmi untuk seluruh 10 kategori laporan tugas akhir.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportToCsv(`taflow_report_${reportType}.csv`, stripInternalFields(displayedRows))
            }
            disabled={displayedRows.length === 0 || loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={handlePreviewPdf}
            disabled={loading || pdfBusy !== null}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
          >
            {pdfBusy === 'preview' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Eye className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
            )}
            Preview PDF
          </button>
          <button
            type="button"
            onClick={() => handlePrintPdf()}
            disabled={loading || pdfBusy !== null}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
          >
            {pdfBusy === 'print' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Printer className="w-3.5 h-3.5" />
            )}
            Cetak PDF
          </button>
          <button
            type="button"
            onClick={() => handleDownloadPdf()}
            disabled={loading || pdfBusy !== null}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50 transition-colors"
          >
            {pdfBusy === 'download' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            Download PDF
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3 text-xs no-print">
        <div className="lg:col-span-2">
          <label className="block font-medium mb-1">Jenis Laporan</label>
          <select
            value={reportType}
            onChange={(e) => {
              setReportType(e.target.value as ReportType);
              setStatusFilter('all');
            }}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            {REPORT_TYPES.map((rt) => (
              <option key={rt.id} value={rt.id}>
                {rt.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-medium mb-1">Program Studi</label>
          <select
            value={programFilter}
            onChange={(e) => setProgramFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">Semua Prodi</option>
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-medium mb-1">Periode / Semester</label>
          <select
            value={periodFilter}
            onChange={(e) => setPeriodFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">Semua Periode</option>
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-medium mb-1">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="all">Semua Status</option>
            {dataset.availableStatuses.map((st) => (
              <option key={st} value={st}>
                {st.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block font-medium mb-1">Dari Tanggal</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full px-3 py-2 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>
        <div>
          <label className="block font-medium mb-1">Sampai Tanggal</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full px-3 py-2 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>
      </div>

      {/* Live Summary Strip matching PDF Stats */}
      {!loading && dataset.stats.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 no-print">
          {dataset.stats.map((st, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
            >
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {st.label}
              </p>
              <p className="text-xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-slate-100">
                {st.value}
              </p>
              {st.hint && (
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">{st.hint}</p>
              )}
            </div>
          ))}
        </div>
      )}

      <DataTable
        data={displayedRows}
        columns={columns}
        keyField={(r) => String(r.id)}
        loading={loading}
        emptyTitle="Tidak ada data laporan"
        emptyDescription="Sesuaikan filter tanggal, program studi, status, atau periode akademik."
        toolbarExtra={
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari NIM, nama, judul, atau status..."
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600"
            />
          </div>
        }
      />

      {/* Hidden iframe for direct PDF printing without window.open */}
      <iframe
        ref={printIframeRef}
        title="Print Report PDF Frame"
        className="hidden"
        aria-hidden="true"
      />

      {/* Real PDF Preview Modal */}
      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={`Preview PDF — ${dataset.title}`}
        subtitle={`Dokumen A4 aktual sesuai filter (${displayedRows.length} baris data)`}
        maxWidth="2xl"
        footer={
          previewUrl ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handlePrintPdf(previewUrl)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak PDF</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadPdf(previewUrl, previewFilename)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white transition-colors"
              >
                <FileDown className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </button>
            </div>
          ) : null
        }
      >
        {previewUrl && (
          <iframe
            src={previewUrl}
            title={dataset.title}
            className="w-full h-[72vh] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950"
          />
        )}
      </Modal>
    </div>
  );
}
