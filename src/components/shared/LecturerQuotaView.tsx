import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Eye,
  History,
  Loader2,
  Lock,
  Save,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import { Drawer } from '../../components/ui/Modal';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { supabase } from '../../lib/supabase';
import { cn, formatDate } from '../../lib/utils';
import type {
  LecturerQuotaDetailPayload,
  LecturerQuotaDirectoryRow,
  Program,
  QuotaCategory,
  QuotaStatusCode,
} from '../../types/database';

interface LecturerQuotaViewProps {
  category: QuotaCategory;
}

type SortOption = 'name_asc' | 'name_desc' | 'avail_desc' | 'avail_asc';
type StatusFilter = 'all' | QuotaStatusCode;

const PAGE_SIZE = 10;

const STATUS_META: Record<
  QuotaStatusCode,
  { label: string; badgeClass: string; barClass: string }
> = {
  available: {
    label: 'Tersedia',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900',
    barClass: 'bg-emerald-600 dark:bg-emerald-500',
  },
  almost_full: {
    label: 'Hampir Penuh',
    badgeClass:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900',
    barClass: 'bg-amber-500 dark:bg-amber-400',
  },
  full: {
    label: 'Penuh',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900',
    barClass: 'bg-rose-600 dark:bg-rose-500',
  },
};

function formatLecturerName(row: {
  title_prefix: string | null;
  full_name: string;
  title_suffix: string | null;
}): string {
  return [row.title_prefix, row.full_name, row.title_suffix]
    .filter(Boolean)
    .join(' ')
    .trim();
}

function formatAssignmentStatusLabel(status: string): string {
  const map: Record<string, string> = {
    active: 'Aktif',
    replaced: 'Diganti',
    completed: 'Selesai',
    graduated: 'Lulus',
    scheduled: 'Terjadwal',
    ongoing: 'Berlangsung',
    cancelled: 'Dibatalkan',
    rescheduled: 'Dijadwalkan Ulang',
  };
  return map[status] || status;
}

export function LecturerQuotaView({ category }: LecturerQuotaViewProps) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const isSupervisorView = category === 'supervisor';
  const roleCode = profile?.role_code || 'student';
  const isAdmin = roleCode === 'super_admin' || roleCode === 'program_admin';

  const [rows, setRows] = useState<LecturerQuotaDirectoryRow[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters & controls
  const [search, setSearch] = useState('');
  const [programFilter, setProgramFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('name_asc');
  const [page, setPage] = useState(1);

  // Detail Drawer state
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<LecturerQuotaDetailPayload | null>(null);
  const [detailTab, setDetailTab] = useState<'active' | 'history'>('active');

  // Admin inline quota editor state inside drawer
  const [editSupQuota, setEditSupQuota] = useState<number>(10);
  const [editExaQuota, setEditExaQuota] = useState<number>(10);
  const [savingQuota, setSavingQuota] = useState(false);

  const reloadTimerRef = useRef<number | null>(null);

  const loadDirectory = useCallback(
    async (withLoader = true) => {
      if (withLoader) setLoading(true);
      setErrorMsg(null);

      const [{ data, error }, { data: progData }] = await Promise.all([
        supabase.rpc('get_lecturer_quotas_by_role', { p_category: category }),
        supabase.from('programs').select('*').order('name'),
      ]);

      if (error) {
        setErrorMsg(error.message || 'Gagal memuat data kuota dosen dari basis data.');
        setRows([]);
      } else {
        setRows((Array.isArray(data) ? data : []) as LecturerQuotaDirectoryRow[]);
      }

      if (Array.isArray(progData)) {
        setPrograms(progData as Program[]);
      }

      if (withLoader) setLoading(false);
    },
    [category]
  );

  const loadDetail = useCallback(
    async (lecturerId: string, withLoader = true) => {
      if (withLoader) setDetailLoading(true);
      const { data, error } = await supabase.rpc('get_lecturer_quota_detail', {
        p_lecturer_id: lecturerId,
        p_category: category,
      });

      if (error) {
        showToast('Gagal memuat detail dosen', 'error', error.message);
        setDetail(null);
      } else if (data) {
        const parsed = data as LecturerQuotaDetailPayload;
        setDetail(parsed);
        setEditSupQuota(parsed.lecturer.max_supervisee_quota ?? 10);
        setEditExaQuota(parsed.lecturer.max_examiner_quota ?? 10);
      }
      if (withLoader) setDetailLoading(false);
    },
    [category, showToast]
  );

  // Reset pagination & drawer when switching between Dosen Pembimbing / Dosen Penguji
  useEffect(() => {
    setPage(1);
    setSelectedId(null);
    setDetail(null);
    setDetailTab('active');
    setSearch('');
    setProgramFilter('all');
    setStatusFilter('all');
    loadDirectory(true);
  }, [category, loadDirectory]);

  // Realtime updates across relevant tables
  useEffect(() => {
    if (!profile?.id) return;

    const scheduleSilentReload = () => {
      if (reloadTimerRef.current) window.clearTimeout(reloadTimerRef.current);
      reloadTimerRef.current = window.setTimeout(() => {
        loadDirectory(false);
        if (selectedId) {
          loadDetail(selectedId, false);
        }
      }, 250);
    };

    const channel = supabase
      .channel(`lecturer_quota_page_${category}_${profile.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'thesis_supervisors' }, scheduleSilentReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'examiner_assignments' }, scheduleSilentReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'exam_schedules' }, scheduleSilentReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'graduation_records' }, scheduleSilentReload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, scheduleSilentReload)
      .subscribe();

    return () => {
      if (reloadTimerRef.current) window.clearTimeout(reloadTimerRef.current);
      supabase.removeChannel(channel);
    };
  }, [category, profile?.id, selectedId, loadDirectory, loadDetail]);

  const openDetail = (row: LecturerQuotaDirectoryRow) => {
    setSelectedId(row.id);
    setDetailTab('active');
    loadDetail(row.id, true);
  };

  const handleSaveQuota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !detail.can_edit_quota) return;

    const nextSup = Math.max(0, Math.min(100, Number(editSupQuota) || 0));
    const nextExa = Math.max(0, Math.min(100, Number(editExaQuota) || 0));

    setSavingQuota(true);
    const { error } = await supabase.rpc('admin_update_lecturer_quotas', {
      p_lecturer_id: detail.lecturer.id,
      p_max_supervisee_quota: nextSup,
      p_max_examiner_quota: nextExa,
    });
    setSavingQuota(false);

    if (error) {
      showToast('Gagal menyimpan kuota', 'error', error.message);
      return;
    }

    showToast('Kuota dosen berhasil diperbarui', 'success');
    await Promise.all([loadDirectory(false), loadDetail(detail.lecturer.id, false)]);
  };

  // KPI calculations strictly from live DB rows
  const kpi = useMemo(() => {
    const totalLecturers = rows.length;
    const totalMax = rows.reduce((sum, r) => sum + (r.max_quota || 0), 0);
    const totalUsed = rows.reduce((sum, r) => sum + (r.active_count || 0), 0);
    const totalAvailable = rows.reduce((sum, r) => sum + (r.available_quota || 0), 0);
    return { totalLecturers, totalMax, totalUsed, totalAvailable };
  }, [rows]);

  // Distinct programs present in current rows for fallback if programs table has extras
  const availableProgramOptions = useMemo(() => {
    if (programs.length > 0) return programs;
    const map = new Map<string, string>();
    for (const r of rows) {
      if (r.program_id && r.program_name) map.set(r.program_id, r.program_name);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [programs, rows]);

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (programFilter !== 'all' && r.program_id !== programFilter) return false;
      if (statusFilter !== 'all' && r.quota_status !== statusFilter) return false;
      if (q) {
        const displayName = formatLecturerName(r).toLowerCase();
        const nip = (r.nim_nip || '').toLowerCase();
        const prog = (r.program_name || '').toLowerCase();
        if (!displayName.includes(q) && !nip.includes(q) && !prog.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'name_asc') return formatLecturerName(a).localeCompare(formatLecturerName(b), 'id');
      if (sortBy === 'name_desc') return formatLecturerName(b).localeCompare(formatLecturerName(a), 'id');
      if (sortBy === 'avail_desc') {
        return b.available_quota - a.available_quota || formatLecturerName(a).localeCompare(formatLecturerName(b), 'id');
      }
      return a.available_quota - b.available_quota || formatLecturerName(a).localeCompare(formatLecturerName(b), 'id');
    });

    return list;
  }, [rows, search, programFilter, statusFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(
    () => filteredAndSorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filteredAndSorted, safePage]
  );

  // Clamp page whenever filters narrow down results
  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [page, totalPages]);

  const activeLabel = isSupervisorView ? 'Mahasiswa Dibimbing' : 'Mahasiswa Diuji';
  const pageTitle = isSupervisorView ? 'Kuota Dosen Pembimbing' : 'Kuota Dosen Penguji';
  const pageSubtitle = isSupervisorView
    ? 'Pemantauan kapasitas dan beban bimbingan aktif setiap dosen pembimbing secara real-time (tidak termasuk mahasiswa yang telah lulus atau penugasan diganti).'
    : 'Pemantauan kapasitas dan beban pengujian aktif setiap dosen penguji secara real-time (khusus peran Ketua/Penguji 1/Penguji 2; tidak termasuk jadwal dibatalkan atau mahasiswa lulus).';
  const HeaderIcon = isSupervisorView ? UserCheck : ClipboardCheck;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-900 flex items-center justify-center text-blue-700 dark:text-cyan-400 shrink-0">
            <HeaderIcon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {pageTitle}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
              {pageSubtitle}
            </p>
          </div>
        </div>
      </div>

      {/* KPI Summary Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isSupervisorView ? 'Total Dosen Pembimbing' : 'Total Dosen Penguji'}
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {loading ? '—' : kpi.totalLecturers}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">Dosen aktif terdaftar</p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Kuota Maksimal</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
            {loading ? '—' : kpi.totalMax}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">Akumulasi kapasitas</p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Kuota Terpakai</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-blue-700 dark:text-cyan-400 mt-1">
            {loading ? '—' : kpi.totalUsed}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
            {isSupervisorView ? 'Bimbingan aktif berjalan' : 'Pengujian aktif berjalan'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Kuota Tersedia</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
            {loading ? '—' : kpi.totalAvailable}
          </p>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">Sisa slot siap dialokasikan</p>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Cari nama dosen atau NIDN / NIP..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 shrink-0">
            <select
              aria-label="Filter Program Studi"
              value={programFilter}
              onChange={(e) => {
                setProgramFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            >
              <option value="all">Semua Program Studi</option>
              {availableProgramOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Status Kuota"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as StatusFilter);
                setPage(1);
              }}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            >
              <option value="all">Semua Status Kuota</option>
              <option value="available">Tersedia</option>
              <option value="almost_full">Hampir Penuh</option>
              <option value="full">Penuh</option>
            </select>

            <select
              aria-label="Urutkan Daftar Dosen"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as SortOption);
                setPage(1);
              }}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
            >
              <option value="name_asc">Urutkan: Nama A–Z</option>
              <option value="name_desc">Urutkan: Nama Z–A</option>
              <option value="avail_desc">Sisa Kuota Terbanyak</option>
              <option value="avail_asc">Sisa Kuota Terkecil</option>
            </select>
          </div>
        </div>

        {/* Content Body */}
        {errorMsg ? (
          <div className="p-8 text-center space-y-2">
            <AlertCircle className="w-6 h-6 text-rose-500 mx-auto" />
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Gagal Memuat Data Kuota
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {errorMsg}
            </p>
            <button
              type="button"
              onClick={() => loadDirectory(true)}
              className="mt-2 px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Coba Lagi
            </button>
          </div>
        ) : loading ? (
          <div className="p-12 flex items-center justify-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
            Memuat data kuota dosen...
          </div>
        ) : paginatedRows.length === 0 ? (
          <div className="p-12 text-center space-y-1.5">
            <Users className="w-7 h-7 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Tidak ada data dosen ditemukan
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Coba ubah kata kunci pencarian atau reset filter yang aktif.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 font-medium">
                  <th className="py-3 px-4 whitespace-nowrap">Nama Dosen</th>
                  <th className="py-3 px-4 whitespace-nowrap">NIDN / NIP</th>
                  <th className="py-3 px-4 whitespace-nowrap">Program Studi</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Kuota Maks</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">{activeLabel}</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Sisa Kuota</th>
                  <th className="py-3 px-4 whitespace-nowrap min-w-[140px]">Utilisasi</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {paginatedRows.map((row) => {
                  const displayName = formatLecturerName(row);
                  const meta = STATUS_META[row.quota_status] || STATUS_META.available;
                  const pct =
                    row.max_quota > 0
                      ? Math.min(100, Math.round((row.active_count / row.max_quota) * 100))
                      : 100;

                  return (
                    <tr
                      key={row.id}
                      onClick={() => openDetail(row)}
                      className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-4">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {displayName}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {row.position && <span>{row.position}</span>}
                          {row.has_dual_role && (
                            <span className="text-blue-700 dark:text-cyan-400">
                              {isSupervisorView ? '· Juga Dosen Penguji' : '· Juga Dosen Pembimbing'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {row.nim_nip || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {row.program_name || 'Lintas Program Studi'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
                        {row.max_quota}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {row.active_count}
                      </td>
                      <td
                        className={cn(
                          'py-3.5 px-4 text-right font-mono tabular-nums font-bold',
                          row.quota_status === 'full'
                            ? 'text-rose-600 dark:text-rose-400'
                            : row.quota_status === 'almost_full'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        )}
                      >
                        {row.available_quota}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={cn('h-full rounded-full transition-all duration-300', meta.barClass)}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono tabular-nums text-[11px] text-slate-500 w-9 text-right">
                            {pct}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={cn(
                            'inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium',
                            meta.badgeClass
                          )}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDetail(row);
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Detail
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Footer */}
        {!loading && !errorMsg && filteredAndSorted.length > 0 && (
          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Menampilkan{' '}
              <span className="font-mono font-medium text-slate-700 dark:text-slate-200">
                {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredAndSorted.length)}
              </span>{' '}
              dari{' '}
              <span className="font-mono font-medium text-slate-700 dark:text-slate-200">
                {filteredAndSorted.length}
              </span>{' '}
              dosen
            </span>

            {totalPages > 1 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Sebelumnya
                </button>
                <span className="px-2 font-mono tabular-nums">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Berikutnya
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Detail Drawer */}
      <Drawer
        open={Boolean(selectedId)}
        onClose={() => {
          setSelectedId(null);
          setDetail(null);
        }}
        title={detail ? formatLecturerName(detail.lecturer) : 'Detail Kuota Dosen'}
        subtitle={
          detail
            ? `${detail.lecturer.nim_nip || 'Tanpa NIDN/NIP'} · ${detail.lecturer.program_name || 'Lintas Program Studi'}`
            : isSupervisorView
              ? 'Memuat rincian kuota dosen pembimbing...'
              : 'Memuat rincian kuota dosen penguji...'
        }
        footer={
          <button
            type="button"
            onClick={() => {
              setSelectedId(null);
              setDetail(null);
            }}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Tutup
          </button>
        }
      >
        {detailLoading || !detail ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
            Memuat rincian penugasan...
          </div>
        ) : (
          <div className="space-y-5 text-xs">
            {/* Capacity Summary */}
            <div className="grid grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Aktif</p>
                <p className="text-xl font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {detail.active_count}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Kuota Maks</p>
                <p className="text-xl font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {detail.max_quota}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Sisa Kuota</p>
                <p
                  className={cn(
                    'text-xl font-mono font-bold tabular-nums mt-0.5',
                    detail.available_quota === 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  )}
                >
                  {detail.available_quota}
                </p>
              </div>
            </div>

            {/* Academic Metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Bidang Penelitian</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                  {detail.lecturer.research_field || 'Belum dicantumkan'}
                </p>
              </div>
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Jadwal Konsultasi</p>
                <p className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                  {detail.lecturer.consultation_schedule || 'Sesuai perjanjian'}
                </p>
              </div>
            </div>

            {/* Admin-only Quota Edit Form */}
            {isAdmin && detail.can_edit_quota && (
              <form
                onSubmit={handleSaveQuota}
                className="p-4 rounded-xl border border-blue-200/80 dark:border-blue-900/80 bg-blue-50/40 dark:bg-blue-950/20 space-y-3"
              >
                <div>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    Atur Kapasitas Kuota (Admin)
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Kuota Pembimbing dan Kuota Penguji dihitung dan disimpan secara terpisah.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Maks. Pembimbing
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={editSupQuota}
                      onChange={(e) => setEditSupQuota(Number(e.target.value))}
                      className="w-full px-3 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Maks. Penguji
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={editExaQuota}
                      onChange={(e) => setEditExaQuota(Number(e.target.value))}
                      className="w-full px-3 py-1.5 font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingQuota}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-60"
                  >
                    {savingQuota ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    Simpan Kuota
                  </button>
                </div>
              </form>
            )}

            {/* Privacy note for non-admin / non-owner */}
            {!detail.can_view_full_students && (
              <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-400" />
                <span>
                  Untuk menjaga privasi akademik, identitas lengkap mahasiswa lain disembunyikan. Hanya jumlah beban aktif dan penugasan milik Anda sendiri yang ditampilkan.
                </span>
              </div>
            )}

            {/* Tabs: Mahasiswa Aktif / Riwayat Penugasan */}
            <div className="space-y-3">
              <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDetailTab('active')}
                  className={cn(
                    'px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors',
                    detailTab === 'active'
                      ? 'border-blue-700 text-blue-700 dark:border-cyan-400 dark:text-cyan-400'
                      : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                  )}
                >
                  {isSupervisorView ? 'Bimbingan Aktif' : 'Pengujian Aktif'} ({detail.active_items.length})
                </button>
                {detail.can_view_full_students && (
                  <button
                    type="button"
                    onClick={() => setDetailTab('history')}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors',
                      detailTab === 'history'
                        ? 'border-blue-700 text-blue-700 dark:border-cyan-400 dark:text-cyan-400'
                        : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    )}
                  >
                    <History className="w-3.5 h-3.5" />
                    Riwayat ({detail.history_items.length})
                  </button>
                )}
              </div>

              {detailTab === 'active' ? (
                detail.active_items.length === 0 ? (
                  <p className="py-8 text-center text-slate-500 dark:text-slate-400">
                    {isSupervisorView
                      ? 'Belum ada mahasiswa bimbingan aktif.'
                      : 'Belum ada penugasan penguji aktif.'}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {detail.active_items.map((item) => (
                      <div
                        key={item.id}
                        className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 space-y-1"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {item.student_name}
                              {item.is_own && (
                                <span className="ml-1.5 text-[11px] font-normal text-blue-700 dark:text-cyan-400">
                                  (Anda)
                                </span>
                              )}
                            </p>
                            {item.student_nim && (
                              <p className="font-mono text-[11px] text-slate-500">{item.student_nim}</p>
                            )}
                          </div>
                          <span className="text-[11px] font-medium text-blue-700 dark:text-cyan-400 shrink-0">
                            {item.assignment_role}
                          </span>
                        </div>
                        {item.thesis_title && (
                          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                            {item.thesis_title}
                          </p>
                        )}
                        <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
                          <span>Status: {formatAssignmentStatusLabel(item.status)}</span>
                          {item.assignment_date && (
                            <span className="font-mono">{formatDate(item.assignment_date)}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : detail.history_items.length === 0 ? (
                <p className="py-8 text-center text-slate-500 dark:text-slate-400">
                  Belum ada riwayat penugasan selesai, diganti, atau dibatalkan.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {detail.history_items.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 space-y-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                            {item.student_name}
                          </p>
                          {item.student_nim && (
                            <p className="font-mono text-[11px] text-slate-500">{item.student_nim}</p>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-500 shrink-0">
                          {item.assignment_role}
                        </span>
                      </div>
                      {item.thesis_title && (
                        <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                          {item.thesis_title}
                        </p>
                      )}
                      <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
                        <span>Status: {formatAssignmentStatusLabel(item.status)}</span>
                        {item.assignment_date && (
                          <span className="font-mono">{formatDate(item.assignment_date)}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
