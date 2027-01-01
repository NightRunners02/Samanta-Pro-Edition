import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  Check,
  CheckCheck,
  Eye,
  Search,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { EmptyState } from '../../../components/ui/EmptyState';
import { Modal } from '../../../components/ui/Modal';
import { TableSkeleton } from '../../../components/ui/Skeleton';
import { useAuth } from '../../../contexts/AuthContext';
import { useToast } from '../../../contexts/ToastContext';
import { supabase } from '../../../lib/supabase';
import { cn, formatDateTime, formatRoleLabel } from '../../../lib/utils';
import type { AppNotification, NotificationSourceCategory } from '../../../types/database';

interface NotificationsPageProps {
  onNavigate?: (pageId: string) => void;
}

type SourceFilter = 'all' | NotificationSourceCategory;
type ReadStatusFilter = 'all' | 'unread' | 'read';

const SOURCE_CATEGORY_LABELS: Record<NotificationSourceCategory, string> = {
  mahasiswa: 'Mahasiswa',
  dosen_pembimbing: 'Dosen Pembimbing',
  dosen_penguji: 'Dosen Penguji',
  sistem: 'Sistem',
};

const SOURCE_CATEGORY_TONE: Record<NotificationSourceCategory, string> = {
  mahasiswa: 'text-blue-700 dark:text-cyan-400',
  dosen_pembimbing: 'text-emerald-700 dark:text-emerald-400',
  dosen_penguji: 'text-amber-700 dark:text-amber-400',
  sistem: 'text-slate-600 dark:text-slate-400',
};

function inferSourceCategory(n: AppNotification): NotificationSourceCategory {
  if (
    n.source_category === 'mahasiswa' ||
    n.source_category === 'dosen_pembimbing' ||
    n.source_category === 'dosen_penguji' ||
    n.source_category === 'sistem'
  ) {
    return n.source_category;
  }
  if (n.actor_role === 'student') return 'mahasiswa';
  if (n.actor_role === 'supervisor') return 'dosen_pembimbing';
  if (n.actor_role === 'examiner') return 'dosen_penguji';
  return 'sistem';
}

export function NotificationsPage({ onNavigate }: NotificationsPageProps) {
  const { profile } = useAuth();
  const { showToast } = useToast();

  const [items, setItems] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<ReadStatusFilter>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selected, setSelected] = useState<AppNotification | null>(null);

  const isSuperAdmin = profile?.role_code === 'super_admin';

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!profile?.id) return;
      if (!opts?.silent) setLoading(true);
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(300);
      if (error) {
        showToast('Gagal memuat notifikasi', 'error', error.message);
      } else {
        setItems((data || []) as AppNotification[]);
      }
      if (!opts?.silent) setLoading(false);
    },
    [profile?.id, showToast]
  );

  useEffect(() => {
    load();
    if (!profile?.id) return;
    const channel = supabase
      .channel(`notif_page_${profile.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${profile.id}` },
        () => load({ silent: true })
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load, profile?.id]);

  const markRead = async (item: AppNotification) => {
    if (item.is_read) return;
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true, read_at: nowIso })
      .eq('id', item.id);
    if (error) {
      showToast('Gagal memperbarui status', 'error', error.message);
      return;
    }
    setItems((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, is_read: true, read_at: nowIso } : n))
    );
  };

  const markAllRead = async () => {
    if (!profile?.id) return;
    const nowIso = new Date().toISOString();
    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true, read_at: nowIso })
      .eq('user_id', profile.id)
      .eq('is_read', false);
    if (error) {
      showToast('Gagal menandai semua terbaca', 'error', error.message);
      return;
    }
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true, read_at: nowIso })));
    showToast('Semua notifikasi ditandai sudah dibaca', 'success');
  };

  const deleteOne = async (id: string) => {
    const { error } = await supabase.from('notifications').delete().eq('id', id);
    if (error) {
      showToast('Gagal menghapus notifikasi', 'error', error.message);
      return;
    }
    setItems((prev) => prev.filter((n) => n.id !== id));
    if (selected?.id === id) setSelected(null);
    showToast('Notifikasi dihapus', 'success');
  };

  const clearAll = async () => {
    if (!profile?.id) return;
    const { error } = await supabase.from('notifications').delete().eq('user_id', profile.id);
    if (error) {
      showToast('Gagal membersihkan notifikasi', 'error', error.message);
      return;
    }
    setItems([]);
    showToast('Seluruh notifikasi dibersihkan', 'success');
  };

  const counts = useMemo(() => {
    const map = {
      all: items.length,
      unread: 0,
      read: 0,
      mahasiswa: 0,
      dosen_pembimbing: 0,
      dosen_penguji: 0,
      sistem: 0,
    };
    for (const n of items) {
      if (n.is_read) map.read += 1;
      else map.unread += 1;
      const cat = inferSourceCategory(n);
      map[cat] += 1;
    }
    return map;
  }, [items]);

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((n) => {
      if (statusFilter === 'unread' && n.is_read) return false;
      if (statusFilter === 'read' && !n.is_read) return false;
      const srcCat = inferSourceCategory(n);
      if (isSuperAdmin && sourceFilter !== 'all' && srcCat !== sourceFilter) return false;
      if (q) {
        const hay = `${n.title} ${n.message} ${n.actor_name || ''} ${n.actor_role || ''} ${SOURCE_CATEGORY_LABELS[srcCat]}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, statusFilter, sourceFilter, searchQuery, isSuperAdmin]);

  const handleOpenRelatedPage = async (n: AppNotification) => {
    if (!n.is_read) {
      await markRead(n);
    }
    if (n.target_page && onNavigate) {
      setSelected(null);
      onNavigate(n.target_page);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">
            {isSuperAdmin ? 'Pusat Notifikasi Aktivitas Superadmin' : 'Pusat Notifikasi'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isSuperAdmin
              ? 'Pemantauan real-time seluruh aktivitas penting Mahasiswa, Dosen Pembimbing, dan Dosen Penguji di TAFlow.'
              : 'Pembaruan real-time pengajuan judul, bimbingan, jadwal ujian, nilai, dan yudisium.'}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={markAllRead}
            disabled={counts.unread === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            Tandai Semua Sudah Dibaca ({counts.unread})
          </button>
          <button
            type="button"
            onClick={clearAll}
            disabled={items.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Hapus Semua
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Category Filter (Superadmin) */}
          {isSuperAdmin ? (
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'all', label: `Semua (${counts.all})` },
                  { id: 'mahasiswa', label: `Mahasiswa (${counts.mahasiswa})` },
                  { id: 'dosen_pembimbing', label: `Dosen Pembimbing (${counts.dosen_pembimbing})` },
                  { id: 'dosen_penguji', label: `Dosen Penguji (${counts.dosen_penguji})` },
                  ...(counts.sistem > 0 ? [{ id: 'sistem', label: `Sistem (${counts.sistem})` }] : []),
                ] as Array<{ id: SourceFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSourceFilter(tab.id)}
                  className={cn(
                    'px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap',
                    sourceFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              Total {counts.all} notifikasi · <span className="text-blue-700 dark:text-cyan-400">{counts.unread} belum dibaca</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {/* Read Status Filter */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              {(
                [
                  { id: 'all', label: `Semua (${counts.all})` },
                  { id: 'unread', label: `Belum Dibaca (${counts.unread})` },
                  { id: 'read', label: `Sudah Dibaca (${counts.read})` },
                ] as Array<{ id: ReadStatusFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={cn(
                    'px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap',
                    statusFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Search */}
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari pengguna atau aktivitas..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-600/30"
              />
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={5} columns={3} />
      ) : visibleItems.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="Tidak ada notifikasi"
          description={
            searchQuery || statusFilter !== 'all' || sourceFilter !== 'all'
              ? 'Tidak ada notifikasi yang sesuai dengan filter yang dipilih.'
              : 'Semua pembaruan aktivitas dan status tugas akhir akan muncul secara real-time di sini.'
          }
        />
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {visibleItems.map((n) => {
            const srcCat = inferSourceCategory(n);
            const actorLabel = n.actor_name || 'Sistem TAFlow';
            const roleLabel = n.actor_role
              ? formatRoleLabel(n.actor_role)
              : SOURCE_CATEGORY_LABELS[srcCat];

            return (
              <div
                key={n.id}
                className={cn(
                  'p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors',
                  !n.is_read && 'bg-blue-50/45 dark:bg-blue-950/20'
                )}
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <span className={cn('font-semibold', SOURCE_CATEGORY_TONE[srcCat])}>
                      {SOURCE_CATEGORY_LABELS[srcCat]}
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {n.title}
                    </span>
                    {!n.is_read && (
                      <>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="font-semibold text-blue-700 dark:text-cyan-400">
                          Belum Dibaca
                        </span>
                      </>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {n.message}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <UserCheck className="w-3 h-3 text-slate-400" />
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {actorLabel}
                      </span>
                      <span>({roleLabel})</span>
                    </span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {formatDateTime(n.created_at)}
                    </span>
                    {n.read_at && (
                      <>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-[10px] text-slate-400">
                          Dibaca {formatDateTime(n.read_at)}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {n.target_page && onNavigate && (
                    <button
                      type="button"
                      onClick={() => handleOpenRelatedPage(n)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md bg-blue-700 hover:bg-blue-800 text-white transition-colors"
                    >
                      <span>Buka Data</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(n);
                      if (!n.is_read) markRead(n);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Detail
                  </button>
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => markRead(n)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Tandai Sudah Dibaca
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteOne(n.id)}
                    className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                    aria-label="Hapus notifikasi"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.title || 'Detail Notifikasi'}
        subtitle={selected ? formatDateTime(selected.created_at) : undefined}
        maxWidth="md"
        footer={
          selected?.target_page && onNavigate ? (
            <button
              type="button"
              onClick={() => handleOpenRelatedPage(selected)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
            >
              <span>Buka Halaman Terkait</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          ) : null
        }
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
              <div>
                <p className="text-slate-500">Pengguna</p>
                <p className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {selected.actor_name || 'Sistem TAFlow'}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Peran / Kategori</p>
                <p className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {selected.actor_role
                    ? formatRoleLabel(selected.actor_role)
                    : SOURCE_CATEGORY_LABELS[inferSourceCategory(selected)]}
                  {' · '}
                  {SOURCE_CATEGORY_LABELS[inferSourceCategory(selected)]}
                </p>
              </div>
            </div>
            <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
              {selected.message}
            </p>
            {selected.entity_type && (
              <p className="text-[11px] font-mono text-slate-400">
                Referensi: {selected.entity_type}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
