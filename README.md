<div align="center">

<img src="./public/assets/logo-umm-red.png" alt="Logo Resmi Universitas Muhammadiyah Malang" width="120" />

# SAMANTA – TAFlow

### Sistem Informasi Pengelolaan Tugas Akhir Terintegrasi

**Platform manajemen tugas akhir berbasis web yang membantu mahasiswa, dosen pembimbing, dosen penguji, dan administrator mengelola seluruh perjalanan akademik secara terarah, transparan, dan terintegrasi.**

<br />

[![React](https://img.shields.io/badge/React-19.0.1-61DAFB?style=for-the-badge&logo=react&logoColor=0B1120)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8.3-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_&_Auth-3FCF8E?style=for-the-badge&logo=supabase&logoColor=0B1120)](https://supabase.com/)
[![Motion](https://img.shields.io/badge/Motion-12.23-FFF312?style=for-the-badge&logo=framer&logoColor=0B1120)](https://motion.dev/)
[![Vercel](https://img.shields.io/badge/Vercel-SPA_Ready-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://vercel.com/)

<br />

[![RBAC](https://img.shields.io/badge/RBAC-5_Peran_Akademik-B92329?style=flat-square)](#peran--hak-akses)
[![Database](https://img.shields.io/badge/PostgreSQL-36_Tabel_+_RLS-0F766E?style=flat-square)](#konfigurasi-database-supabase)
[![Functions](https://img.shields.io/badge/RPC_&_Triggers-72_Fungsi_SQL-0369A1?style=flat-square)](#konfigurasi-database-supabase)
[![Storage](https://img.shields.io/badge/Storage-9_Bucket_Privat-475569?style=flat-square)](#keamanan--privasi-data)
[![PDF & QR](https://img.shields.io/badge/Dokumen-jsPDF_+_QR_Verification-1E293B?style=flat-square)](#fitur-utama)
[![Recharts](https://img.shields.io/badge/Analytics-Recharts_3.11-22B5BF?style=flat-square)](https://recharts.org/)
[![UI Mode](https://img.shields.io/badge/Tema-Light_%26_Dark_Mode-334155?style=flat-square)](#tentang-aplikasi)

<br />

[Tentang Aplikasi](#tentang-aplikasi) · [Fitur Utama](#fitur-utama) · [Alur Tugas Akhir](#alur-sistem-tugas-akhir) · [Instalasi](#instalasi--menjalankan-secara-lokal) · [Database Supabase](#konfigurasi-database-supabase) · [Daftar Pustaka](#daftar-pustaka)

</div>

---

## Daftar Isi

1. [Tentang Aplikasi](#tentang-aplikasi)
2. [Fitur Utama](#fitur-utama)
3. [Peran & Hak Akses](#peran--hak-akses)
4. [Alur Sistem Tugas Akhir](#alur-sistem-tugas-akhir)
5. [Arsitektur & Teknologi](#arsitektur--teknologi)
6. [Struktur Direktori](#struktur-direktori)
7. [Instalasi & Menjalankan Secara Lokal](#instalasi--menjalankan-secara-lokal)
8. [Konfigurasi Database Supabase](#konfigurasi-database-supabase)
9. [Keamanan & Privasi Data](#keamanan--privasi-data)
10. [Deployment ke Vercel](#deployment-ke-vercel)
11. [Atribusi Aset Visual](#atribusi-aset-visual)
12. [Daftar Pustaka](#daftar-pustaka)

---

## Tentang Aplikasi

**SAMANTA – TAFlow** adalah aplikasi manajemen tugas akhir berbasis web yang mengadopsi identitas visual resmi **Universitas Muhammadiyah Malang (UMM)** dengan palet merah UMM (`#B92329`), putih bersih, dan aksen slate gelap.

Sistem ini menyatukan seluruh tahapan administrasi dan pembimbingan akademik dalam satu ruang kerja digital — mulai dari halaman informasi publik, autentikasi berbasis **NIM/NIP/NIDN/Email**, pengajuan judul, progres bimbingan BAB I–V, penjadwalan ujian anti-bentrok, penilaian penguji, verifikasi plagiasi berbasis URL yang terisolasi privat, penerbitan SK & sertifikat PDF bertanda tangan digital QR Code, hingga yudisium dan audit aktivitas.

---

## Fitur Utama

### 1. Halaman Publik & Identitas Akademik UMM
- **Landing Page Responsif**: Navigasi sticky (`Beranda`, `Tentang Sistem`, `Alur Tugas Akhir`, `Fitur`, `Informasi`, `FAQ`, dan tombol `Masuk`) dengan transisi scroll halus berbasis `motion`.
- **Galeri Fasilitas Informatika UMM**: Menampilkan enam bidang minat dan fasilitas laboratorium menggunakan aset foto resmi dari portal Laboratorium Informatika UMM (`i-lab.umm.ac.id`).
- **FAQ Interaktif**: Akordeon pertanyaan yang sering diajukan terkait pengajuan judul, pembimbingan, ujian, kuota dosen, serta verifikasi dokumen.
- **Mode Terang & Gelap**: Dukungan tema Light/Dark yang konsisten di seluruh dashboard, tabel, drawer, dan modal.

### 2. Autentikasi & Pemulihan Akun
- **Login Fleksibel**: Masuk menggunakan **NIM** (Mahasiswa), **NIP/NIDN** (Dosen & Admin), atau email akademik melalui lookup RPC yang aman.
- **Registrasi Mahasiswa Mandiri**: Validasi identitas akademik dengan pembuatan akun terkontrol via fungsi `register_student_account`.
- **Pemulihan Kata Sandi Bertahap**: Alur verifikasi akun, pembuatan *challenge*, validasi kebijakan kekuatan kata sandi, pembatasan percobaan gagal (*rate limiting* via `password_reset_attempts`), serta dukungan reset kata sandi oleh Administrator.

### 3. Manajemen Kuota Pembimbing & Penguji Terpadu
- **Satu Menu Terstruktur di Sidebar**: Seluruh peran melihat satu menu utama **`Kuota Pembimbing & Penguji`** dengan dua submenu terpisah:
  - **Dosen Pembimbing** — berdasarkan data mahasiswa bimbingan aktif (`max_supervisee_quota`).
  - **Dosen Penguji** — berdasarkan penugasan dosen penguji aktual (`max_examiner_quota`), terpisah penuh dari data pembimbing.
- **Statistik & Filter Real-Time**: Kartu KPI (total dosen, total kuota, kuota terpakai, sisa kuota), pencarian, filter status (`Tersedia`, `Hampir Penuh`, `Penuh`), pengurutan, paginasi, serta drawer detail sesuai batas privasi tiap peran.
- **Pembaruan Kuota oleh Admin**: Administrator dapat menyesuaikan kuota pembimbing maupun kuota penguji langsung dari halaman manajemen dosen atau panel detail.

### 4. Progres Bimbingan & Revisi BAB I–V
- **Urutan Bab Terkunci Otomatis**: Pembukaan bab berikutnya dikendalikan di sisi database melalui fungsi `enforce_chapter_sequence` dan `unlock_next_thesis_chapter`.
- **Sesi Bimbingan Real-Time**: Pengajuan jadwal, catatan revisi, riwayat kronologis, dan persetujuan (**ACC**) pembimbing tersinkronisasi secara langsung.
- **Revisi Pasca-Sidang**: Pencatatan status revisi beserta log perubahan (`thesis_revisions` dan `thesis_revision_logs`).

### 5. Penerbitan PDF Resmi, QR Code & Stempel Digital
- **Dokumen Resmi Terstandar**: Pembangkitan PDF sisi klien menggunakan `jsPDF` dan `jsPDF-AutoTable` untuk:
  - **SK Pembimbing** dan **SK Penguji** (`decreePdf.ts`)
  - **Sertifikat Kelulusan** (`certificatePdf.ts`)
  - **Seluruh Laporan Akademik** pada menu Konfigurasi & Laporan (`academicReportPdf.ts`)
- **Verifikasi Keaslian Berbasis QR Code**: Setiap dokumen memiliki kode QR unik (`qrcode`) yang mengarah ke halaman verifikasi (`CertificateVerificationPage.tsx`) untuk memeriksa nomor dokumen, jenis dokumen, penandatangan, jabatan, tanggal terbit, dan status keasliannya secara langsung dari database (`verify_official_document`, `verify_graduation_certificate`).
- **Stempel Digital & Penomoran Otomatis**: Mendukung penomoran surat berurutan melalui tabel `decree_number_sequences` dan pencatatan riwayat penerbitan di `document_verifications`.

### 6. Verifikasi Plagiasi Berbasis URL Terisolasi
- **Pengiriman Tautan Privat**: Mahasiswa mengirimkan tautan dokumen melalui RPC `submit_plagiarism_url` yang tersimpan pada tabel terpisah `plagiarism_submission_urls`.
- **Isolasi Akses Administrator**: Tautan asli dan riwayat perubahan URL hanya dapat dilihat oleh administrator melalui fungsi `admin_list_plagiarism_submissions` dan `admin_get_plagiarism_url_history`, sementara mahasiswa memantau status verifikasinya melalui `get_my_plagiarism_status`.

### 7. Penjadwalan Ujian, Penilaian & Audit Trail
- **Deteksi Bentrok Jadwal Otomatis**: Validasi konflik ruangan, mahasiswa, pembimbing, dan penguji melalui RPC `check_exam_schedule_conflicts`.
- **Rubrik Penilaian Aman**: Penyimpanan nilai ujian oleh dosen penguji/pembimbing yang berwenang melalui RPC `submit_exam_score`.
- **Analitik & Audit**: Visualisasi statistik akademik menggunakan **Recharts**, pusat notifikasi real-time, serta pencatatan permanen di `activity_logs`.

---

## Peran & Hak Akses

Sistem menerapkan **Role-Based Access Control (RBAC)** untuk lima peran akademik dengan batasan tegas antara peran pembimbing dan penguji:

| Modul / Kewenangan | Super Admin | Admin Prodi | Dosen Pembimbing | Dosen Penguji | Mahasiswa |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Konfigurasi Sistem & System Settings | ✅ | ❌ | ❌ | ❌ | ❌ |
| Admin & Role Access | ✅ | ❌ | ❌ | ❌ | ❌ |
| Periode Akademik, Fakultas, Prodi & Persyaratan | ✅ | ✅ *(Prodi)* | ❌ | ❌ | ❌ |
| Manajemen Mahasiswa & Dosen | ✅ | ✅ *(Prodi)* | ❌ | ❌ | ❌ |
| Operasional TA, Penetapan Pembimbing & Verifikasi Dokumen | ✅ | ✅ | ❌ | ❌ | ❌ |
| Penjadwalan Ujian & Penetapan Penguji | ✅ | ✅ | ❌ | ❌ | ❌ |
| Mahasiswa Bimbingan, Sesi Bimbingan & Pemeriksaan Bab | ✅ *(Monitor)* | ✅ *(Monitor)* | ✅ | ❌ | ❌ |
| Jadwal Ujian, Evaluasi & Penilaian Penguji | ✅ *(Monitor)* | ✅ | ❌ | ✅ | ❌ |
| Verifikasi Plagiasi (Akses URL Privat) | ✅ | ✅ | ❌ | ❌ | Status Saja |
| Yudisium, SK & Sertifikat Kelulusan | ✅ | ✅ | ❌ | ❌ | Unduh/Lihat |
| Kuota Pembimbing & Penguji | ✅ *(Ubah)* | ✅ *(Ubah)* | ✅ *(Lihat)* | ✅ *(Lihat)* | ✅ *(Lihat)* |
| Pengajuan Judul, Bimbingan, Bab I–V & Pendaftaran Ujian | ❌ | ❌ | ❌ | ❌ | ✅ |

---

## Alur Sistem Tugas Akhir

```mermaid
flowchart LR
    A[1. Pengajuan Judul] --> B[2. Persetujuan Judul]
    B --> C[3. Penetapan Pembimbing]
    C --> D[4. Proses Bimbingan<br/>& Progres Bab I–V]
    D --> E[5. Pengajuan<br/>Seminar / Sidang]
    E --> F[6. Penilaian<br/>& Pengujian]
    F --> G[7. Verifikasi Persyaratan<br/>& Plagiasi URL]
    G --> H[8. Penyelesaian<br/>& Kelulusan / Yudisium]
```

| No | Tahap | Deskripsi Ringkas |
| :-: | :--- | :--- |
| 1 | **Pengajuan Judul** | Mahasiswa mengajukan usulan judul, proposal awal, dan melengkapi persyaratan program studi. |
| 2 | **Persetujuan Judul** | Administrator meninjau dan menyetujui atau meminta perbaikan usulan judul mahasiswa. |
| 3 | **Penetapan Pembimbing** | Penunjukan dosen pembimbing sesuai ketersediaan kuota bimbingan aktif dan penerbitan SK Pembimbing. |
| 4 | **Proses Bimbingan** | Konsultasi terjadwal, unggah progres BAB I–V berurutan, catatan revisi, serta ACC bimbingan. |
| 5 | **Pengajuan Seminar / Sidang** | Validasi checklist persyaratan ujian, penjadwalan anti-bentrok, dan penerbitan SK Penguji. |
| 6 | **Penilaian & Pengujian** | Pelaksanaan ujian, pengisian nilai oleh tim penguji, dan penyelesaian catatan revisi. |
| 7 | **Verifikasi Persyaratan & Plagiasi** | Pengecekan berkas akhir dan verifikasi plagiasi berbasis URL secara privat oleh administrator. |
| 8 | **Penyelesaian & Kelulusan** | Penetapan status yudisium serta penerbitan Sertifikat Kelulusan digital ber-QR Code. |

---

## Arsitektur & Teknologi

| Lapisan | Teknologi | Versi (`package.json`) | Peran |
| :--- | :--- | :---: | :--- |
| **UI Library** | React & React DOM | `^19.0.1` | Antarmuka SPA berbasis komponen fungsional & hooks |
| **Bahasa** | TypeScript | `^7.0.2` | Pengecekan tipe statis (`tsc --noEmit`) |
| **Build Tool** | Vite & `@vitejs/plugin-react` | `^8.3.0` / `^6.1.1` | Bundling dan server pengembangan cepat |
| **Styling** | Tailwind CSS & `@tailwindcss/vite` | `^4.3.3` | Utility-first CSS & dukungan Light/Dark Mode |
| **Animasi** | Motion | `^12.23.24` | Transisi scroll dua arah, akordeon FAQ, dan efek UI |
| **Ikon** | Lucide React | `^0.546.0` | Ikon antarmuka konsisten |
| **Visualisasi Data** | Recharts | `^3.11.0` | Grafik dan statistik pada dashboard serta laporan |
| **Backend & DB** | Supabase (`@supabase/supabase-js`) | `^2.119.2` | PostgreSQL, Auth, Realtime, Storage, dan RLS |
| **PDF Engine** | jsPDF & jsPDF-AutoTable | `^4.2.1` / `^5.0.9` | Pembangkitan SK, sertifikat, dan laporan PDF |
| **QR Code** | `qrcode` | `^1.5.4` | QR Code verifikasi keaslian dokumen digital |
| **Tipografi** | Google Fonts | — | *Plus Jakarta Sans*, *DM Sans*, dan *JetBrains Mono* |

---

## Struktur Direktori

```text
├── .env.example
├── index.html
├── metadata.json
├── package.json
├── tsconfig.json
├── vercel.json
├── vite.config.ts
├── public/
│   └── assets/
│       ├── logo-umm-red.png                 # Logo resmi UMM (latar terang)
│       ├── logo-umm-white.png               # Logo resmi UMM (latar gelap)
│       └── umm/                             # Foto & visual resmi Laboratorium Informatika UMM
├── supabase/
│   └── migrations/
│       └── 0004_taflow_complete.sql         # Skema 36 tabel, 72 fungsi/trigger, RLS & 9 bucket
└── src/
    ├── App.tsx                              # Routing SPA, session guard & RBAC guard
    ├── main.tsx
    ├── index.css                            # Konfigurasi Tailwind CSS v4 & tema
    ├── config/
    │   └── navigation.ts                    # Definisi menu sidebar, RBAC & pemetaan URL rute SPA
    ├── contexts/
    │   ├── AuthContext.tsx                  # Autentikasi, profil, avatar signed URL & pengaturan
    │   ├── ThemeContext.tsx                 # Pengelola tema Light / Dark
    │   └── ToastContext.tsx                 # Notifikasi toast antarmuka
    ├── types/
    │   └── database.ts                      # Tipe TypeScript seluruh entitas & payload RPC
    ├── lib/
    │   ├── supabase.ts                      # Inisialisasi client Supabase & utilitas error
    │   ├── academicReportData.ts            # Agregasi data laporan akademik
    │   ├── academicReportPdf.ts             # Generator PDF laporan akademik ber-QR Code
    │   ├── decreePdf.ts                     # Generator PDF SK Pembimbing & SK Penguji
    │   ├── decreeService.ts                 # Layanan penerbitan & penomoran SK
    │   ├── certificatePdf.ts                # Generator PDF Sertifikat Kelulusan
    │   ├── certificateService.ts            # Layanan penerbitan & verifikasi sertifikat
    │   ├── pdfDigitalAuth.ts                # Pembangkit QR Code & stempel digital PDF
    │   ├── plagiarismUrl.ts                 # Validasi & sanitasi URL plagiasi
    │   ├── passwordPolicy.ts                # Aturan kekuatan kata sandi
    │   ├── appIcons.ts                      # Pemetaan ikon aplikasi
    │   └── utils.ts                         # Helper format tanggal, status & styling
    ├── components/
    │   ├── DatabaseSetupView.tsx
    │   ├── admin/                           # Modal penerbitan SK, sertifikat & reset password
    │   ├── landing/                         # Primitif animasi & grafis halaman publik
    │   ├── layout/AppShell.tsx              # Sidebar, header, notifikasi & dropdown kuota
    │   ├── shared/
    │   │   ├── LecturerQuotaView.tsx        # Komponen terpadu tabel/detail kuota dosen
    │   │   └── ThesisRevisionStatusPanel.tsx # Panel status revisi tugas akhir
    │   ├── student/                         # Panel progres bimbingan, SK & sertifikat mahasiswa
    │   └── ui/                              # DataTable, Modal, DocumentViewer, FileUpload, Avatar, dll.
    └── pages/
        ├── public/
        │   └── LandingPage.tsx              # Landing page publik, fasilitas lab & FAQ
        ├── auth/
        │   └── AuthPages.tsx                # Login, Registrasi & Pemulihan Kata Sandi
        ├── student/                         # Folder khusus tiap menu sidebar Mahasiswa
        │   ├── dashboard/                   # StudentDashboard.tsx
        │   ├── title-submission/            # TitleSubmissionPage.tsx
        │   ├── guidance/                    # ThesisGuidancePage.tsx
        │   ├── chapters/                    # ChapterProgressPage.tsx
        │   ├── documents/                   # DocumentCenterPage.tsx
        │   ├── defense/                     # DefenseRegistrationPage.tsx
        │   ├── exam-schedule/               # ExamSchedulePage.tsx
        │   ├── exam-scores/                 # ExamScoresPage.tsx
        │   ├── thesis-revisions/            # ThesisRevisionsPage.tsx
        │   ├── yudisium/                    # YudisiumPage.tsx & PlagiarismPage.tsx
        │   └── graduation-certificate/      # GraduationCertificatePage.tsx
        ├── lecturer/                        # Folder khusus tiap menu sidebar Dosen
        │   ├── dashboard/                   # LecturerDashboard.tsx
        │   ├── supervisees/                 # SuperviseesPage.tsx
        │   ├── guidance-management/         # GuidanceManagementPage.tsx
        │   ├── chapter-review/              # ChapterReviewPage.tsx
        │   └── examiner-schedule/           # ExaminerSchedulePage.tsx
        ├── admin/                           # Folder khusus tiap menu sidebar Administrator
        │   ├── dashboard/                   # AdminDashboard.tsx
        │   ├── students/                    # StudentManagementPage.tsx
        │   ├── lecturers/                   # LecturerManagementPage.tsx
        │   ├── admins/                      # AdminManagementPage.tsx
        │   ├── submissions/                 # AdminSubmissionsPage.tsx
        │   ├── supervisors/                 # SupervisorAssignmentPage.tsx
        │   ├── admin-guidance/              # AdminGuidancePage.tsx
        │   ├── document-verification/       # DocumentVerificationPage.tsx
        │   ├── admin-defense/               # AdminDefensePage.tsx
        │   ├── exam-scheduling/             # ExamSchedulingPage.tsx
        │   ├── examiners/                   # ExaminerManagementPage.tsx
        │   ├── scores/                      # ScoreManagementPage.tsx
        │   ├── admin-plagiarism/            # AdminPlagiarismPage.tsx
        │   ├── admin-yudisium/              # GraduationManagementPage.tsx
        │   ├── academic-periods/            # AcademicPeriodPage.tsx
        │   ├── programs/                    # ProgramManagementPage.tsx
        │   ├── requirements/                # RequirementsManagementPage.tsx
        │   ├── reports/                     # ReportsPage.tsx
        │   ├── activity-logs/               # ActivityLogsPage.tsx
        │   └── system-settings/             # SystemSettingsPage.tsx
        └── shared/                          # Folder khusus menu bersama & verifikasi publik
            ├── quota-supervisors/           # SupervisorQuotaPage.tsx
            ├── quota-examiners/             # ExaminerQuotaPage.tsx
            ├── notifications/               # NotificationsPage.tsx
            ├── profile/                     # ProfileSettingsPage.tsx
            └── verification/                # CertificateVerificationPage.tsx
```

---

## Instalasi & Menjalankan Secara Lokal

### Prasyarat
- **Node.js** versi LTS terbaru (disarankan v20+) beserta `npm` (atau `bun`)
- Proyek **Supabase** aktif

### 1. Kloning Repositori & Pasang Dependensi
```bash
git clone <url-repositori-anda>
cd <nama-folder-proyek>
npm install
```

### 2. Konfigurasi Variabel Lingkungan
Salin berkas `.env.example` menjadi `.env`, kemudian isi kredensial publik proyek Supabase Anda:

```env
VITE_SUPABASE_URL="https://your-project-ref.supabase.co"
VITE_SUPABASE_ANON_KEY="your-supabase-anon-key"
```

> **Peringatan Keamanan:** Hanya gunakan kunci publik `anon` pada variabel `VITE_*`. Jangan pernah menyertakan `SUPABASE_SERVICE_ROLE_KEY` atau kredensial rahasia di sisi klien.

### 3. Menjalankan Server Pengembangan
```bash
npm run dev
```
Aplikasi akan berjalan pada alamat `http://localhost:3000`.

### 4. Pemeriksaan Tipe & Build Produksi
```bash
npm run lint     # Menjalankan tsc --noEmit
npm run build    # Menghasilkan bundle produksi di folder dist/
npm run preview  # Pratinjau hasil build produksi secara lokal
```

---

## Konfigurasi Database Supabase

Seluruh struktur database bersifat **idempotent** dan tersedia di berkas:

```text
supabase/migrations/0004_taflow_complete.sql
```

### Langkah Penerapan
1. Buka **Supabase Dashboard → SQL Editor**.
2. Salin seluruh isi berkas `supabase/migrations/0004_taflow_complete.sql`.
3. Jalankan skrip hingga selesai.

### Ringkasan Objek Database
- **36 Tabel Relasional (`public`)**: Mencakup identitas & akademik (`roles`, `departments`, `programs`, `academic_periods`, `profiles`, `system_settings`), alur TA (`submission_requirements`, `thesis_submissions`, `thesis_supervisors`, `thesis_documents`, `document_reviews`, `thesis_progress`, `supervision_sessions`, `thesis_revisions`, `thesis_revision_logs`), ujian & penilaian (`seminar_registrations`, `defense_registrations`, `defense_requirement_statuses`, `defense_checklist_logs`, `exam_schedules`, `examiner_assignments`, `exam_scores`), plagiasi & kelulusan (`plagiarism_checks`, `plagiarism_submission_urls`, `plagiarism_internal_reviews`, `plagiarism_status_logs`, `graduation_records`, `graduation_certificates`), dokumen resmi (`official_decrees`, `decree_number_sequences`, `document_verifications`), keamanan kata sandi (`password_reset_attempts`, `password_reset_challenges`, `password_reset_tokens`), serta audit & komunikasi (`notifications`, `activity_logs`).
- **72 Fungsi & Trigger PostgreSQL**: Termasuk RPC `SECURITY DEFINER` untuk manajemen akun, pemisahan kuota pembimbing/penguji (`get_lecturer_quotas_by_role`, `get_lecturer_quota_detail`, `admin_update_lecturer_quotas`), checklist ujian bebas ambiguitas kolom (`get_student_defense_checklist`), penyimpanan nilai ujian (`submit_exam_score`), isolasi URL plagiasi (`submit_plagiarism_url`, `admin_list_plagiarism_submissions`, `get_my_plagiarism_status`), deteksi bentrok jadwal (`check_exam_schedule_conflicts`), dan verifikasi QR Code dokumen (`verify_official_document`, `verify_graduation_certificate`).
- **9 Bucket Storage Privat**: `avatars`, `thesis-documents`, `thesis-proposals`, `seminar-documents`, `defense-documents`, `plagiarism-documents`, `graduation-documents`, `official-decrees`, dan `graduation-certificates`.

> **Catatan Pembaruan Persyaratan TA:** Pada skrip `0004_taflow_complete.sql`, item persyaratan `Lulus Mata Kuliah Metodologi Penelitian` telah dihapus dari proses *seeding* dan diganti perintah `DELETE` terarah pada tabel `public.submission_requirements`. Untuk database Supabase yang sudah berjalan sebelumnya, jalankan ulang perintah `DELETE` tersebut melalui **Supabase SQL Editor** atau hapus langsung melalui menu **Requirements Management**.

---

## Keamanan & Privasi Data

- **Row Level Security (RLS)** aktif pada seluruh tabel inti sehingga setiap kueri dibatasi otomatis sesuai identitas dan peran pengguna yang sedang masuk.
- **Pemisahan Peran Ketat**: Kewenangan dosen pembimbing (`is_assigned_supervisor`) dipisahkan secara eksplisit dari dosen penguji (`is_assigned_examiner` / `is_strict_examiner`).
- **Isolasi URL Plagiasi**: Tautan eksternal pada verifikasi plagiasi disimpan terpisah pada tabel `plagiarism_submission_urls` dan hanya dapat diakses administrator.
- **Penyimpanan Berkas Privat**: Seluruh bucket dokumen di Supabase Storage disetel `public = false` dan diakses melalui *Signed URL*.
- **Pencegahan Eskalasi Hak Akses**: Trigger `prevent_self_role_escalation` mencegah pengguna mengubah perannya sendiri; perubahan role dan email hanya dapat dilakukan administrator melalui RPC resmi dengan pencatatan ke `activity_logs`.
- **Anti-Ambiguitas Kueri**: Fungsi dan RPC checklist/penilaian menggunakan alias tabel eksplisit untuk mencegah konflik referensi kolom seperti `status`.

---

## Deployment ke Vercel

1. Hubungkan repositori proyek ini ke **Vercel**.
2. Gunakan konfigurasi build berikut:
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Tambahkan *Environment Variables* di **Project Settings → Environment Variables**:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Berkas `vercel.json` sudah dikonfigurasi dengan `cleanUrls`, `trailingSlash: false`, *cache header* aset statis `/assets/*`, header keamanan standar, serta *rewrite* eksplisit seluruh rute sidebar (`/dashboard`, `/pengajuan-judul`, `/pembimbingan/*`, `/pengujian/*`, `/kuota/*`, `/admin/*`, `/notifikasi`, `/profil`) dan verifikasi QR (`/verify/:code`) menuju `/index.html` agar navigasi langsung maupun *refresh* halaman berjalan tanpa 404.

---

## Atribusi Aset Visual

- **Logo Resmi Universitas Muhammadiyah Malang** (`public/assets/logo-umm-red.png` dan `public/assets/logo-umm-white.png`) diperoleh dari portal resmi [SAMANTA UMM](https://samanta.umm.ac.id/) tanpa modifikasi bentuk, proporsi, maupun warna.
- **Foto & Visual Fasilitas Laboratorium Informatika UMM** (`public/assets/umm/*`) diperoleh dari portal resmi [Laboratorium Informatika UMM (i-Lab)](https://i-lab.umm.ac.id/) dengan rujukan deskripsi fasilitas bidang minat dari halaman [Fasilitas Laboratorium Informatika UMM](https://informatika.umm.ac.id/fasilitas-laboratorium/).
- Seluruh merek dagang, logo, dan dokumentasi institusional tetap menjadi hak milik Universitas Muhammadiyah Malang.

---

## Daftar Pustaka

Klik tautan judul atau URL pada daftar pustaka di bawah ini untuk membuka dokumentasi dan portal rujukan resmi:

1. **Universitas Muhammadiyah Malang.** [*Portal Resmi Universitas Muhammadiyah Malang*](https://umm.ac.id/). Diakses dari [https://umm.ac.id/](https://umm.ac.id/).
2. **SAMANTA – Universitas Muhammadiyah Malang.** [*Sistem Manajemen Tugas Akhir (SAMANTA UMM)*](https://samanta.umm.ac.id/). Diakses dari [https://samanta.umm.ac.id/](https://samanta.umm.ac.id/).
3. **Program Studi Informatika Universitas Muhammadiyah Malang.** [*Portal Resmi Program Studi Informatika UMM*](https://informatika.umm.ac.id/). Diakses dari [https://informatika.umm.ac.id/](https://informatika.umm.ac.id/).
4. **Program Studi Informatika Universitas Muhammadiyah Malang.** [*Fasilitas Laboratorium Informatika UMM*](https://informatika.umm.ac.id/fasilitas-laboratorium/). Diakses dari [https://informatika.umm.ac.id/fasilitas-laboratorium/](https://informatika.umm.ac.id/fasilitas-laboratorium/).
5. **Laboratorium Informatika Universitas Muhammadiyah Malang (i-Lab).** [*Portal Informasi dan Kegiatan Laboratorium Informatika UMM*](https://i-lab.umm.ac.id/). Diakses dari [https://i-lab.umm.ac.id/](https://i-lab.umm.ac.id/).
6. **Meta Platforms, Inc. & Kontributor React.** [*React Documentation (v19)*](https://react.dev/). Diakses dari [https://react.dev/](https://react.dev/).
7. **Microsoft Corporation.** [*TypeScript Documentation*](https://www.typescriptlang.org/docs/). Diakses dari [https://www.typescriptlang.org/docs/](https://www.typescriptlang.org/docs/).
8. **VoidZero Inc. & Kontributor Vite.** [*Vite – Deploying a Static Site*](https://vite.dev/guide/static-deploy.html). Diakses dari [https://vite.dev/guide/static-deploy.html](https://vite.dev/guide/static-deploy.html).
9. **Tailwind Labs.** [*Tailwind CSS v4 Documentation*](https://tailwindcss.com/docs). Diakses dari [https://tailwindcss.com/docs](https://tailwindcss.com/docs).
10. **Supabase, Inc.** [*Supabase Documentation: PostgreSQL, Auth, Realtime, Storage & Row Level Security*](https://supabase.com/docs). Diakses dari [https://supabase.com/docs](https://supabase.com/docs).
11. **PostgreSQL Global Development Group.** [*PostgreSQL Documentation: Row Security Policies*](https://www.postgresql.org/docs/current/ddl-rowsecurity.html). Diakses dari [https://www.postgresql.org/docs/current/ddl-rowsecurity.html](https://www.postgresql.org/docs/current/ddl-rowsecurity.html).
12. **Motion.** [*Motion for React Documentation*](https://motion.dev/). Diakses dari [https://motion.dev/](https://motion.dev/).
13. **Recharts Group.** [*Recharts: A Composable Charting Library Built on React Components*](https://recharts.org/). Diakses dari [https://recharts.org/](https://recharts.org/).
14. **Lucide Contributors.** [*Lucide Icons Documentation*](https://lucide.dev/). Diakses dari [https://lucide.dev/](https://lucide.dev/).
15. **Parallax.** [*jsPDF – Client-Side JavaScript PDF Generation*](https://github.com/parallax/jsPDF). Diakses dari [https://github.com/parallax/jsPDF](https://github.com/parallax/jsPDF).
16. **Bengtsson, S.** [*jsPDF-AutoTable – Table Plugin for jsPDF*](https://github.com/simonbengtsson/jsPDF-AutoTable). Diakses dari [https://github.com/simonbengtsson/jsPDF-AutoTable](https://github.com/simonbengtsson/jsPDF-AutoTable).
17. **Day, R. (soldair).** [*node-qrcode – QR Code / 2D Barcode Generator*](https://github.com/soldair/node-qrcode). Diakses dari [https://github.com/soldair/node-qrcode](https://github.com/soldair/node-qrcode).
18. **Vercel, Inc.** [*Configuring Projects with `vercel.json` (Rewrites, Headers & Clean URLs)*](https://vercel.com/docs/project-configuration). Diakses dari [https://vercel.com/docs/project-configuration](https://vercel.com/docs/project-configuration).
19. **MDN Web Docs (Mozilla).** [*History API (`pushState`, `replaceState`, and `popstate`)*](https://developer.mozilla.org/en-US/docs/Web/API/History_API). Diakses dari [https://developer.mozilla.org/en-US/docs/Web/API/History_API](https://developer.mozilla.org/en-US/docs/Web/API/History_API).

---

<div align="center">

<sub>© 2026 **SAMANTA – TAFlow** · Sistem Informasi Tugas Akhir · Universitas Muhammadiyah Malang</sub>

</div>
