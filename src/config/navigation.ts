import type { LucideIcon } from 'lucide-react';
import {
  Award,
  Bell,
  BookCheck,
  BookOpen,
  Building2,
  Calendar,
  CalendarClock,
  CheckSquare,
  ClipboardCheck,
  ClipboardList,
  FileCheck2,
  FileSearch,
  FileText,
  FolderArchive,
  GraduationCap,
  History,
  LayoutDashboard,
  MessageSquareText,
  PieChart,
  Settings,
  ShieldCheck,
  Sliders,
  UserCheck,
  UserCog,
  Users,
} from 'lucide-react';
import type { RoleCode } from '../types/database';

export interface NavItem {
  id: string;
  path: string;
  label: string;
  group: string;
  icon: LucideIcon;
  roles: RoleCode[];
  breadcrumb: string[];
}

export const NAV_ITEMS: NavItem[] = [
  // Overview
  {
    id: 'dashboard',
    path: '/dashboard',
    label: 'Dashboard',
    group: 'Ringkasan',
    icon: LayoutDashboard,
    roles: ['super_admin', 'program_admin', 'supervisor', 'examiner', 'student'],
    breadcrumb: ['TAFlow', 'Dashboard'],
  },

  // Student Workflow
  {
    id: 'title-submission',
    path: '/pengajuan-judul',
    label: 'Pengajuan Judul',
    group: 'Alur Tugas Akhir',
    icon: FileText,
    roles: ['student'],
    breadcrumb: ['Alur Tugas Akhir', 'Pengajuan Judul'],
  },
  {
    id: 'guidance',
    path: '/bimbingan-ta',
    label: 'Bimbingan TA',
    group: 'Alur Tugas Akhir',
    icon: MessageSquareText,
    roles: ['student'],
    breadcrumb: ['Alur Tugas Akhir', 'Bimbingan TA'],
  },
  {
    id: 'chapters',
    path: '/progres-bab',
    label: 'Progres Bab 1–5',
    group: 'Alur Tugas Akhir',
    icon: BookOpen,
    roles: ['student'],
    breadcrumb: ['Alur Tugas Akhir', 'Progres Bab'],
  },
  {
    id: 'documents',
    path: '/document-center',
    label: 'Document Center',
    group: 'Alur Tugas Akhir',
    icon: FolderArchive,
    roles: ['student'],
    breadcrumb: ['Alur Tugas Akhir', 'Document Center'],
  },
  {
    id: 'defense',
    path: '/pendaftaran-ujian-ta',
    label: 'Pendaftaran Ujian TA',
    group: 'Ujian & Kelulusan',
    icon: Award,
    roles: ['student'],
    breadcrumb: ['Ujian & Kelulusan', 'Pendaftaran Ujian TA'],
  },
  {
    id: 'exam-schedule',
    path: '/jadwal-ujian-ta',
    label: 'Jadwal Ujian TA',
    group: 'Ujian & Kelulusan',
    icon: CalendarClock,
    roles: ['student'],
    breadcrumb: ['Ujian & Kelulusan', 'Jadwal Ujian TA'],
  },
  {
    id: 'exam-scores',
    path: '/penilaian-ujian',
    label: 'Penilaian Ujian',
    group: 'Ujian & Kelulusan',
    icon: ClipboardCheck,
    roles: ['student'],
    breadcrumb: ['Ujian & Kelulusan', 'Penilaian Ujian'],
  },
  {
    id: 'thesis-revisions',
    path: '/revisi-ta',
    label: 'Revisi Tugas Akhir',
    group: 'Ujian & Kelulusan',
    icon: FileCheck2,
    roles: ['student'],
    breadcrumb: ['Ujian & Kelulusan', 'Revisi Tugas Akhir'],
  },
  {
    id: 'yudisium',
    path: '/kelulusan',
    label: 'Kelulusan',
    group: 'Ujian & Kelulusan',
    icon: GraduationCap,
    roles: ['student'],
    breadcrumb: ['Ujian & Kelulusan', 'Kelulusan'],
  },
  {
    id: 'graduation-certificate',
    path: '/sertifikat-kelulusan',
    label: 'Sertifikat Kelulusan',
    group: 'Ujian & Kelulusan',
    icon: ShieldCheck,
    roles: ['student'],
    breadcrumb: ['Ujian & Kelulusan', 'Sertifikat Kelulusan'],
  },

  // Lecturer Workflow (Strict Role Boundary: Pembimbing != Penguji)
  {
    id: 'supervisees',
    path: '/pembimbingan/mahasiswa',
    label: 'Mahasiswa Bimbingan',
    group: 'Pembimbingan',
    icon: Users,
    roles: ['supervisor'],
    breadcrumb: ['Pembimbingan', 'Mahasiswa Bimbingan'],
  },
  {
    id: 'guidance-management',
    path: '/pembimbingan/sesi',
    label: 'Sesi Bimbingan',
    group: 'Pembimbingan',
    icon: MessageSquareText,
    roles: ['supervisor'],
    breadcrumb: ['Pembimbingan', 'Sesi Bimbingan'],
  },
  {
    id: 'chapter-review',
    path: '/pembimbingan/pemeriksaan-bab',
    label: 'Pemeriksaan Bab',
    group: 'Pembimbingan',
    icon: BookCheck,
    roles: ['supervisor'],
    breadcrumb: ['Pembimbingan', 'Pemeriksaan Bab'],
  },
  {
    id: 'examiner-schedule',
    path: '/pengujian/jadwal-penilaian',
    label: 'Ujian & Penilaian',
    group: 'Pengujian',
    icon: ClipboardCheck,
    roles: ['examiner'],
    breadcrumb: ['Pengujian', 'Ujian, Penilaian & Revisi'],
  },

  // Admin: User Management
  {
    id: 'students',
    path: '/admin/mahasiswa',
    label: 'Student Management',
    group: 'Manajemen Pengguna',
    icon: Users,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Manajemen Pengguna', 'Mahasiswa'],
  },
  {
    id: 'lecturers',
    path: '/admin/dosen',
    label: 'Lecturer Management',
    group: 'Manajemen Pengguna',
    icon: UserCheck,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Manajemen Pengguna', 'Dosen'],
  },
  {
    id: 'admins',
    path: '/admin/role-access',
    label: 'Admin & Role Access',
    group: 'Manajemen Pengguna',
    icon: ShieldCheck,
    roles: ['super_admin'],
    breadcrumb: ['Manajemen Pengguna', 'Admin & Role'],
  },

  // Admin: Thesis & Supervision
  {
    id: 'submissions',
    path: '/admin/pengajuan-judul',
    label: 'Thesis Submission',
    group: 'Operasional TA',
    icon: FileText,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Operasional TA', 'Pengajuan Judul'],
  },
  {
    id: 'supervisors',
    path: '/admin/pembimbing',
    label: 'Supervisor Assignment',
    group: 'Operasional TA',
    icon: UserCog,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Operasional TA', 'Penetapan Pembimbing'],
  },
  {
    id: 'admin-guidance',
    path: '/admin/monitoring-bimbingan',
    label: 'Guidance Management',
    group: 'Operasional TA',
    icon: MessageSquareText,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Operasional TA', 'Monitoring Bimbingan'],
  },
  {
    id: 'document-verification',
    path: '/admin/verifikasi-dokumen',
    label: 'Document Verification',
    group: 'Operasional TA',
    icon: FileCheck2,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Operasional TA', 'Verifikasi Dokumen'],
  },

  // Admin: Exam & Graduation
  {
    id: 'admin-defense',
    path: '/admin/pendaftaran-ujian',
    label: 'Pendaftaran Ujian TA',
    group: 'Sidang & Yudisium',
    icon: Award,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Sidang & Yudisium', 'Pendaftaran Ujian TA'],
  },
  {
    id: 'exam-scheduling',
    path: '/admin/penjadwalan-ujian',
    label: 'Exam Scheduling',
    group: 'Sidang & Yudisium',
    icon: CalendarClock,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Sidang & Yudisium', 'Jadwal Ujian'],
  },
  {
    id: 'examiners',
    path: '/admin/penguji',
    label: 'Examiner Management',
    group: 'Sidang & Yudisium',
    icon: ClipboardList,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Sidang & Yudisium', 'Dosen Penguji'],
  },
  {
    id: 'scores',
    path: '/admin/penilaian',
    label: 'Score Management',
    group: 'Sidang & Yudisium',
    icon: ClipboardCheck,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Sidang & Yudisium', 'Manajemen Nilai'],
  },
  {
    id: 'admin-plagiarism',
    path: '/admin/plagiasi',
    label: 'Plagiarism Verification',
    group: 'Sidang & Yudisium',
    icon: FileSearch,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Sidang & Yudisium', 'Verifikasi Plagiasi'],
  },
  {
    id: 'admin-yudisium',
    path: '/admin/yudisium',
    label: 'Graduation Management',
    group: 'Sidang & Yudisium',
    icon: GraduationCap,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Sidang & Yudisium', 'Yudisium'],
  },

  // Admin: Configuration & Analytics
  {
    id: 'academic-periods',
    path: '/admin/periode-akademik',
    label: 'Academic Period',
    group: 'Konfigurasi & Laporan',
    icon: Calendar,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Konfigurasi', 'Periode Akademik'],
  },
  {
    id: 'programs',
    path: '/admin/program-studi',
    label: 'Program Management',
    group: 'Konfigurasi & Laporan',
    icon: Building2,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Konfigurasi', 'Fakultas & Prodi'],
  },
  {
    id: 'requirements',
    path: '/admin/persyaratan',
    label: 'Requirements Management',
    group: 'Konfigurasi & Laporan',
    icon: CheckSquare,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Konfigurasi', 'Persyaratan TA'],
  },
  {
    id: 'reports',
    path: '/admin/laporan',
    label: 'Reports',
    group: 'Konfigurasi & Laporan',
    icon: PieChart,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Laporan', 'Laporan Akademik'],
  },
  {
    id: 'activity-logs',
    path: '/admin/activity-logs',
    label: 'Activity Logs',
    group: 'Konfigurasi & Laporan',
    icon: History,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Audit', 'Activity Logs'],
  },
  {
    id: 'system-settings',
    path: '/admin/pengaturan-sistem',
    label: 'System Settings',
    group: 'Konfigurasi & Laporan',
    icon: Sliders,
    roles: ['super_admin'],
    breadcrumb: ['Konfigurasi', 'System Settings'],
  },

  // Shared Lecturer Quota Directory (single collapsible parent in sidebar for ALL roles)
  {
    id: 'quota-supervisors',
    path: '/kuota/dosen-pembimbing',
    label: 'Dosen Pembimbing',
    group: 'Kuota Pembimbing & Penguji',
    icon: UserCheck,
    roles: ['super_admin', 'program_admin', 'supervisor', 'examiner', 'student'],
    breadcrumb: ['Kuota Pembimbing & Penguji', 'Dosen Pembimbing'],
  },
  {
    id: 'quota-examiners',
    path: '/kuota/dosen-penguji',
    label: 'Dosen Penguji',
    group: 'Kuota Pembimbing & Penguji',
    icon: ClipboardCheck,
    roles: ['super_admin', 'program_admin', 'supervisor', 'examiner', 'student'],
    breadcrumb: ['Kuota Pembimbing & Penguji', 'Dosen Penguji'],
  },

  // Shared Account Pages
  {
    id: 'notifications',
    path: '/notifikasi',
    label: 'Notifications',
    group: 'Akun',
    icon: Bell,
    roles: ['super_admin', 'program_admin', 'supervisor', 'examiner', 'student'],
    breadcrumb: ['Akun', 'Notifikasi'],
  },
  {
    id: 'profile',
    path: '/profil',
    label: 'Profile Settings',
    group: 'Akun',
    icon: Settings,
    roles: ['super_admin', 'program_admin', 'supervisor', 'examiner', 'student'],
    breadcrumb: ['Akun', 'Pengaturan Profil'],
  },
];

export function getNavItemsForRole(role: RoleCode): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}

function normalizeRoutePath(pathname: string): string {
  const cleaned = pathname.trim().replace(/\/+$/, '');
  return cleaned || '/';
}

export function getPathForPageId(pageId: string): string {
  if (pageId === 'plagiarism') return '/kelulusan/plagiasi';
  const match = NAV_ITEMS.find((item) => item.id === pageId);
  return match?.path || '/dashboard';
}

export function getPageIdFromPath(pathname: string, role?: RoleCode): string | null {
  const normalized = normalizeRoutePath(pathname).toLowerCase();
  if (normalized === '/' || normalized === '/login' || normalized === '/register') {
    return null;
  }

  if (normalized === '/kelulusan/plagiasi' || normalized === '/plagiarism') {
    if (!role || role === 'student') return 'plagiarism';
    return null;
  }

  const matched = NAV_ITEMS.find(
    (item) => item.path.toLowerCase() === normalized || `/${item.id.toLowerCase()}` === normalized
  );
  if (!matched) return null;
  if (role && !matched.roles.includes(role)) return null;
  return matched.id;
}
