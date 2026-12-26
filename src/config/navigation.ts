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
    label: 'Dashboard',
    group: 'Ringkasan',
    icon: LayoutDashboard,
    roles: ['super_admin', 'program_admin', 'supervisor', 'examiner', 'student'],
    breadcrumb: ['TAFlow', 'Dashboard'],
  },

  // Student Workflow
  {
    id: 'title-submission',
    label: 'Pengajuan Judul',
    group: 'Alur Tugas Akhir',
    icon: FileText,
    roles: ['student'],
    breadcrumb: ['Alur Tugas Akhir', 'Pengajuan Judul'],
  },
  {
    id: 'guidance',
    label: 'Bimbingan TA',
    group: 'Alur Tugas Akhir',
    icon: MessageSquareText,
    roles: ['student'],
    breadcrumb: ['Alur Tugas Akhir', 'Bimbingan TA'],
  },
  {
    id: 'chapters',
    label: 'Progres Bab 1–5',
    group: 'Alur Tugas Akhir',
    icon: BookOpen,
    roles: ['student'],
    breadcrumb: ['Alur Tugas Akhir', 'Progres Bab'],
  },
  {
    id: 'documents',
    label: 'Document Center',
    group: 'Alur Tugas Akhir',
    icon: FolderArchive,
    roles: ['student'],
    breadcrumb: ['Alur Tugas Akhir', 'Document Center'],
  },
  {
    id: 'defense',
    label: 'Pendaftaran Ujian TA',
    group: 'Ujian & Kelulusan',
    icon: Award,
    roles: ['student'],
    breadcrumb: ['Ujian & Kelulusan', 'Pendaftaran Ujian TA'],
  },
  {
    id: 'exam-schedule',
    label: 'Jadwal Ujian TA',
    group: 'Ujian & Kelulusan',
    icon: CalendarClock,
    roles: ['student'],
    breadcrumb: ['Ujian & Kelulusan', 'Jadwal Ujian TA'],
  },
  {
    id: 'exam-scores',
    label: 'Penilaian Ujian',
    group: 'Ujian & Kelulusan',
    icon: ClipboardCheck,
    roles: ['student'],
    breadcrumb: ['Ujian & Kelulusan', 'Penilaian Ujian'],
  },
  {
    id: 'thesis-revisions',
    label: 'Revisi Tugas Akhir',
    group: 'Ujian & Kelulusan',
    icon: FileCheck2,
    roles: ['student'],
    breadcrumb: ['Ujian & Kelulusan', 'Revisi Tugas Akhir'],
  },
  {
    id: 'yudisium',
    label: 'Kelulusan',
    group: 'Ujian & Kelulusan',
    icon: GraduationCap,
    roles: ['student'],
    breadcrumb: ['Ujian & Kelulusan', 'Kelulusan'],
  },
  {
    id: 'graduation-certificate',
    label: 'Sertifikat Kelulusan',
    group: 'Ujian & Kelulusan',
    icon: ShieldCheck,
    roles: ['student'],
    breadcrumb: ['Ujian & Kelulusan', 'Sertifikat Kelulusan'],
  },

  // Lecturer Workflow (Strict Role Boundary: Pembimbing != Penguji)
  {
    id: 'supervisees',
    label: 'Mahasiswa Bimbingan',
    group: 'Pembimbingan',
    icon: Users,
    roles: ['supervisor'],
    breadcrumb: ['Pembimbingan', 'Mahasiswa Bimbingan'],
  },
  {
    id: 'guidance-management',
    label: 'Sesi Bimbingan',
    group: 'Pembimbingan',
    icon: MessageSquareText,
    roles: ['supervisor'],
    breadcrumb: ['Pembimbingan', 'Sesi Bimbingan'],
  },
  {
    id: 'chapter-review',
    label: 'Pemeriksaan Bab',
    group: 'Pembimbingan',
    icon: BookCheck,
    roles: ['supervisor'],
    breadcrumb: ['Pembimbingan', 'Pemeriksaan Bab'],
  },
  {
    id: 'examiner-schedule',
    label: 'Ujian & Penilaian',
    group: 'Pengujian',
    icon: ClipboardCheck,
    roles: ['examiner'],
    breadcrumb: ['Pengujian', 'Ujian, Penilaian & Revisi'],
  },

  // Admin: User Management
  {
    id: 'students',
    label: 'Student Management',
    group: 'Manajemen Pengguna',
    icon: Users,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Manajemen Pengguna', 'Mahasiswa'],
  },
  {
    id: 'lecturers',
    label: 'Lecturer Management',
    group: 'Manajemen Pengguna',
    icon: UserCheck,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Manajemen Pengguna', 'Dosen'],
  },
  {
    id: 'admins',
    label: 'Admin & Role Access',
    group: 'Manajemen Pengguna',
    icon: ShieldCheck,
    roles: ['super_admin'],
    breadcrumb: ['Manajemen Pengguna', 'Admin & Role'],
  },

  // Admin: Thesis & Supervision
  {
    id: 'submissions',
    label: 'Thesis Submission',
    group: 'Operasional TA',
    icon: FileText,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Operasional TA', 'Pengajuan Judul'],
  },
  {
    id: 'supervisors',
    label: 'Supervisor Assignment',
    group: 'Operasional TA',
    icon: UserCog,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Operasional TA', 'Penetapan Pembimbing'],
  },
  {
    id: 'admin-guidance',
    label: 'Guidance Management',
    group: 'Operasional TA',
    icon: MessageSquareText,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Operasional TA', 'Monitoring Bimbingan'],
  },
  {
    id: 'document-verification',
    label: 'Document Verification',
    group: 'Operasional TA',
    icon: FileCheck2,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Operasional TA', 'Verifikasi Dokumen'],
  },

  // Admin: Exam & Graduation
  {
    id: 'admin-defense',
    label: 'Pendaftaran Ujian TA',
    group: 'Sidang & Yudisium',
    icon: Award,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Sidang & Yudisium', 'Pendaftaran Ujian TA'],
  },
  {
    id: 'exam-scheduling',
    label: 'Exam Scheduling',
    group: 'Sidang & Yudisium',
    icon: CalendarClock,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Sidang & Yudisium', 'Jadwal Ujian'],
  },
  {
    id: 'examiners',
    label: 'Examiner Management',
    group: 'Sidang & Yudisium',
    icon: ClipboardList,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Sidang & Yudisium', 'Dosen Penguji'],
  },
  {
    id: 'scores',
    label: 'Score Management',
    group: 'Sidang & Yudisium',
    icon: ClipboardCheck,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Sidang & Yudisium', 'Manajemen Nilai'],
  },
  {
    id: 'admin-plagiarism',
    label: 'Plagiarism Verification',
    group: 'Sidang & Yudisium',
    icon: FileSearch,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Sidang & Yudisium', 'Verifikasi Plagiasi'],
  },
  {
    id: 'admin-yudisium',
    label: 'Graduation Management',
    group: 'Sidang & Yudisium',
    icon: GraduationCap,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Sidang & Yudisium', 'Yudisium'],
  },

  // Admin: Configuration & Analytics
  {
    id: 'academic-periods',
    label: 'Academic Period',
    group: 'Konfigurasi & Laporan',
    icon: Calendar,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Konfigurasi', 'Periode Akademik'],
  },
  {
    id: 'programs',
    label: 'Program Management',
    group: 'Konfigurasi & Laporan',
    icon: Building2,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Konfigurasi', 'Fakultas & Prodi'],
  },
  {
    id: 'requirements',
    label: 'Requirements Management',
    group: 'Konfigurasi & Laporan',
    icon: CheckSquare,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Konfigurasi', 'Persyaratan TA'],
  },
  {
    id: 'reports',
    label: 'Reports',
    group: 'Konfigurasi & Laporan',
    icon: PieChart,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Laporan', 'Laporan Akademik'],
  },
  {
    id: 'activity-logs',
    label: 'Activity Logs',
    group: 'Konfigurasi & Laporan',
    icon: History,
    roles: ['super_admin', 'program_admin'],
    breadcrumb: ['Audit', 'Activity Logs'],
  },
  {
    id: 'system-settings',
    label: 'System Settings',
    group: 'Konfigurasi & Laporan',
    icon: Sliders,
    roles: ['super_admin'],
    breadcrumb: ['Konfigurasi', 'System Settings'],
  },

  // Shared Lecturer Quota Directory (single collapsible parent in sidebar for ALL roles)
  {
    id: 'quota-supervisors',
    label: 'Dosen Pembimbing',
    group: 'Kuota Pembimbing & Penguji',
    icon: UserCheck,
    roles: ['super_admin', 'program_admin', 'supervisor', 'examiner', 'student'],
    breadcrumb: ['Kuota Pembimbing & Penguji', 'Dosen Pembimbing'],
  },
  {
    id: 'quota-examiners',
    label: 'Dosen Penguji',
    group: 'Kuota Pembimbing & Penguji',
    icon: ClipboardCheck,
    roles: ['super_admin', 'program_admin', 'supervisor', 'examiner', 'student'],
    breadcrumb: ['Kuota Pembimbing & Penguji', 'Dosen Penguji'],
  },

  // Shared Account Pages
  {
    id: 'notifications',
    label: 'Notifications',
    group: 'Akun',
    icon: Bell,
    roles: ['super_admin', 'program_admin', 'supervisor', 'examiner', 'student'],
    breadcrumb: ['Akun', 'Notifikasi'],
  },
  {
    id: 'profile',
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
