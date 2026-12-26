import { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import {
  ArrowRight,
  BookOpenCheck,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  ExternalLink,
  FileText,
  FolderArchive,
  GraduationCap,
  Layers,
  Link2,
  Menu,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  CustomCursor,
  MagneticButton,
  TiltCard,
} from '../../components/landing/MotionPrimitives';

interface LandingPageProps {
  onOpenAuth: (mode?: 'login' | 'register') => void;
}

const UMM_LOGO_RED = '/assets/logo-umm-red.png';
const UMM_LOGO_WHITE = '/assets/logo-umm-white.png';

const NAV_LINKS = [
  { href: '#beranda', label: 'Beranda' },
  { href: '#tentang', label: 'Tentang Sistem' },
  { href: '#alur', label: 'Alur Tugas Akhir' },
  { href: '#fitur', label: 'Fitur' },
  { href: '#informasi', label: 'Informasi' },
  { href: '#faq', label: 'FAQ' },
];

const WORKFLOW_STEPS = [
  {
    num: '01',
    title: 'Pengajuan Judul',
    desc: 'Mahasiswa mengajukan usulan judul, ringkasan, dan bidang kajian sesuai program studi.',
    icon: FileText,
    stage: 'Awal',
  },
  {
    num: '02',
    title: 'Persetujuan Judul',
    desc: 'Pengelola program studi meninjau kelayakan topik dan menetapkan keputusan persetujuan.',
    icon: ClipboardCheck,
    stage: 'Verifikasi',
  },
  {
    num: '03',
    title: 'Penetapan Pembimbing',
    desc: 'Dosen pembimbing utama dan pendamping ditetapkan sesuai kuota aktif serta SK Pembimbing.',
    icon: UserCheck,
    stage: 'Penugasan',
  },
  {
    num: '04',
    title: 'Proses Bimbingan',
    desc: 'Pelaksanaan sesi bimbingan terjadwal dan unggah naskah bertahap BAB I–V dengan catatan revisi.',
    icon: BookOpenCheck,
    stage: 'Pendampingan',
  },
  {
    num: '05',
    title: 'Pengajuan Seminar / Sidang',
    desc: 'Pendaftaran seminar atau sidang dibuka setelah checklist persyaratan terpenuhi dan terverifikasi.',
    icon: Layers,
    stage: 'Persiapan Ujian',
  },
  {
    num: '06',
    title: 'Penilaian & Pengujian',
    desc: 'Penjadwalan ujian anti-bentrok, penerbitan SK Penguji, dan pengisian nilai rubrik digital.',
    icon: CalendarClock,
    stage: 'Evaluasi',
  },
  {
    num: '07',
    title: 'Verifikasi Persyaratan',
    desc: 'Pemeriksaan revisi pasca-sidang, verifikasi plagiasi berbasis URL, dan validasi berkas akhir.',
    icon: ShieldCheck,
    stage: 'Validasi',
  },
  {
    num: '08',
    title: 'Penyelesaian & Kelulusan',
    desc: 'Penetapan status kelulusan/yudisium beserta arsip dokumen resmi yang dapat diverifikasi.',
    icon: GraduationCap,
    stage: 'Selesai',
  },
];

const CORE_FEATURES = [
  {
    title: 'Pengajuan Judul Tugas Akhir',
    desc: 'Pengusulan judul, ringkasan, dan bidang kajian secara digital dengan pemantauan status peninjauan dari pengelola program studi.',
    icon: FileText,
  },
  {
    title: 'Penetapan Dosen Pembimbing',
    desc: 'Pengelolaan penugasan pembimbing utama dan pendamping berdasarkan data dosen aktif serta penerbitan SK Pembimbing digital.',
    icon: UserCheck,
  },
  {
    title: 'Progress Bimbingan',
    desc: 'Pemantauan perkembangan naskah bertahap BAB I–V lengkap dengan riwayat sesi bimbingan, catatan dosen, dan persetujuan berurutan.',
    icon: BookOpenCheck,
  },
  {
    title: 'Pengelolaan Dokumen Tugas Akhir',
    desc: 'Penyimpanan terstruktur untuk berkas tugas akhir, persyaratan seminar atau sidang, dan riwayat versi dokumen dalam satu tempat.',
    icon: FolderArchive,
  },
  {
    title: 'Seminar dan Sidang',
    desc: 'Pengajuan pendaftaran berbasis checklist persyaratan otomatis, penjadwalan anti-bentrok, dan pembaruan status ujian sesuai waktu aktual.',
    icon: CalendarClock,
  },
  {
    title: 'Penilaian Dosen Penguji',
    desc: 'Input penilaian sidang sesuai komponen rubrik digital oleh dosen penguji serta pencatatan dan konfirmasi revisi pasca-sidang.',
    icon: ClipboardCheck,
  },
  {
    title: 'Verifikasi Plagiasi',
    desc: 'Mahasiswa mengirimkan tautan dokumen secara privat untuk ditinjau administrator sebelum status dan hasil verifikasi dipublikasikan.',
    icon: Link2,
  },
  {
    title: 'Informasi Kelulusan',
    desc: 'Pemantauan akhir persyaratan yudisium, penetapan status kelulusan mahasiswa, dan akses sertifikat kelulusan resmi.',
    icon: GraduationCap,
  },
  {
    title: 'Kuota Pembimbing & Penguji',
    desc: 'Pemantauan kapasitas aktif dosen pembimbing dan dosen penguji secara terpisah untuk seluruh peran dengan privasi berbasis hak akses.',
    icon: Users,
  },
];

const LAB_FACILITIES = [
  {
    name: 'Software Engineering Laboratory',
    subtitle: 'Bidang Minat Rekayasa Perangkat Lunak',
    desc: 'Menunjang analisis kebutuhan, perancangan, implementasi, pengujian kualitas, hingga pemeliharaan perangkat lunak.',
    image: '/assets/umm/lab-software-engineering.png',
    alt: 'Visual bidang minat Software Engineering dari website resmi Laboratorium Informatika UMM',
  },
  {
    name: 'System and Network Security Laboratory',
    subtitle: 'Bidang Minat Sistem & Keamanan Jaringan',
    desc: 'Digunakan untuk praktikum perangkat jaringan, konfigurasi router/switch, pengelolaan server, dan evaluasi keamanan sistem.',
    image: '/assets/umm/lab-network-rack-umm.jpg',
    alt: 'Mahasiswa Informatika UMM melakukan konfigurasi perangkat jaringan MikroTik di laboratorium',
  },
  {
    name: 'Smart Game Laboratory',
    subtitle: 'Bidang Minat Game Cerdas',
    desc: 'Mendukung pengembangan aplikasi interaktif dan permainan digital mulai dari perancangan mekanika hingga implementasi kode.',
    image: '/assets/umm/lab-smart-game.png',
    alt: 'Visual bidang minat Smart Game dari website resmi Laboratorium Informatika UMM',
  },
  {
    name: 'Data Science Laboratory',
    subtitle: 'Bidang Minat Sains Data',
    desc: 'Memfasilitasi pengolahan data, analitik, pemodelan, dan visualisasi informasi untuk riset terapan mahasiswa dan dosen.',
    image: '/assets/umm/lab-data-science.png',
    alt: 'Visual bidang minat Data Science dari website resmi Laboratorium Informatika UMM',
  },
  {
    name: 'Research Laboratory',
    subtitle: 'Kegiatan Riset & Kolaborasi Akademik',
    desc: 'Ruang kerja dan kolaborasi mahasiswa serta dosen dalam penyelesaian proyek penelitian dan tugas akhir di bidang informatika.',
    image: '/assets/umm/lab-ruang-riset-kegiatan.jpg',
    alt: 'Suasana kegiatan mahasiswa di ruang laboratorium Informatika UMM',
  },
  {
    name: 'Training & Certification Laboratory',
    subtitle: 'Pelatihan, Workshop & Sertifikasi',
    desc: 'Mendukung pelaksanaan pelatihan teknis, workshop, peningkatan kompetensi mahasiswa, dan kegiatan sertifikasi terkait.',
    image: '/assets/umm/lab-pelatihan-workshop.jpg',
    alt: 'Pelaksanaan sesi workshop dan presentasi di Laboratorium Informatika UMM',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Apa itu Samanta – TAFlow?',
    a: 'Samanta – TAFlow merupakan sistem informasi untuk membantu pengelolaan dan pemantauan proses tugas akhir mahasiswa secara digital.',
  },
  {
    q: 'Siapa saja yang dapat menggunakan sistem ini?',
    a: 'Sistem memiliki peran Super Admin, Admin Prodi, Dosen Pembimbing, Dosen Penguji, dan Mahasiswa dengan hak akses masing-masing.',
  },
  {
    q: 'Bagaimana cara mahasiswa masuk ke sistem?',
    a: 'Mahasiswa menggunakan akun yang telah terdaftar dan mengikuti mekanisme autentikasi yang tersedia.',
  },
  {
    q: 'Bagaimana cara memantau progres tugas akhir?',
    a: 'Mahasiswa dapat melihat perkembangan tahapan tugas akhir melalui dashboard dan fitur Progress Bimbingan sesuai data yang tercatat di sistem.',
  },
  {
    q: 'Apakah mahasiswa dapat melihat informasi dosen pembimbing dan penguji?',
    a: 'Informasi dapat dilihat melalui fitur yang disediakan sesuai hak akses masing-masing pengguna.',
  },
  {
    q: 'Bagaimana proses verifikasi plagiasi dilakukan?',
    a: 'Mahasiswa mengirimkan tautan dokumen melalui fitur Verifikasi Plagiasi. Admin melakukan pemeriksaan dan memperbarui status sesuai hasil verifikasi.',
  },
  {
    q: 'Apakah mahasiswa dapat mengunggah dokumen tugas akhir?',
    a: 'Pengunggahan dokumen dilakukan melalui tahapan dan ketentuan yang berlaku di dalam sistem.',
  },
  {
    q: 'Bagaimana mahasiswa mengetahui hasil penilaian sidang?',
    a: 'Hasil penilaian dapat dipantau melalui fitur yang tersedia setelah dosen penguji melakukan pengisian dan proses terkait selesai.',
  },
  {
    q: 'Bagaimana cara memperoleh SK Pembimbing atau SK Penguji?',
    a: 'Dokumen dapat diakses sesuai status proses, ketentuan penerbitan, dan hak akses pengguna.',
  },
  {
    q: 'Siapa yang dapat dihubungi jika mengalami kendala?',
    a: 'Pengguna dapat menghubungi administrator atau pengelola program studi melalui kanal resmi yang ditetapkan.',
  },
];

const SYSTEM_ROLES = [
  {
    title: 'Mahasiswa',
    desc: 'Mengajukan judul, mengunggah bab bertahap, memantau progres bimbingan, serta mengikuti proses sidang dan kelulusan.',
  },
  {
    title: 'Dosen Pembimbing',
    desc: 'Mengelola sesi bimbingan, memeriksa BAB I–V, memberikan catatan revisi, dan memvalidasi kesiapan mahasiswa.',
  },
  {
    title: 'Dosen Penguji',
    desc: 'Menerima jadwal pengujian, menginput nilai sesuai rubrik digital, dan memverifikasi perbaikan pasca-sidang.',
  },
  {
    title: 'Admin Prodi & Super Admin',
    desc: 'Menetapkan pembimbing/penguji, mengelola kuota, menerbitkan SK digital ber-QR, dan memeriksa verifikasi plagiasi.',
  },
];

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia(query);
    setMatches(mql.matches);
    const onChange = (e: MediaQueryListEvent) => setMatches(e.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

function SafeUmmImage({
  src,
  alt,
  className = '',
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-2 bg-slate-100 text-slate-500 p-6 text-center ${className}`}
      >
        <Building2 className="w-7 h-7 text-slate-400" />
        <span className="text-xs font-medium text-slate-600">{fallbackTitle}</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function LandingPage({ onOpenAuth }: LandingPageProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [openFaqIndices, setOpenFaqIndices] = useState<number[]>([0]);
  const isLgUp = useMediaQuery('(min-width: 1024px)');

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 16);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const toggleFaq = (idx: number) => {
    setOpenFaqIndices((prev) =>
      prev.includes(idx) ? prev.filter((item) => item !== idx) : [...prev, idx]
    );
  };

  // Real-time scroll progress bar
  const { scrollYProgress: pageProgress } = useScroll();
  const smoothProgress = useSpring(pageProgress, {
    stiffness: 190,
    damping: 30,
    restDelta: 0.001,
  });

  // Hero bidirectional parallax
  const heroRef = useRef<HTMLElement>(null);
  const { scrollYProgress: heroScroll } = useScroll({
    target: heroRef,
    offset: ['start start', 'end start'],
  });
  const heroCopyY = useTransform(heroScroll, [0, 1], [0, -34]);
  const heroMediaY = useTransform(heroScroll, [0, 1], [0, isLgUp ? 42 : 20]);
  const heroMediaScale = useTransform(heroScroll, [0, 0.75, 1], [1, 0.97, 0.94]);
  const heroBadgeY = useTransform(heroScroll, [0, 1], [0, -40]);

  // Tentang section opposing parallax
  const aboutRef = useRef<HTMLElement>(null);
  const { scrollYProgress: aboutScroll } = useScroll({
    target: aboutRef,
    offset: ['start end', 'end start'],
  });
  const aboutImgX = useTransform(aboutScroll, [0, 0.5, 1], isLgUp ? [-32, 0, 18] : [0, 0, 0]);
  const aboutImgY = useTransform(aboutScroll, [0, 0.5, 1], isLgUp ? [0, 0, 0] : [20, 0, -14]);
  const aboutTextX = useTransform(aboutScroll, [0, 0.5, 1], isLgUp ? [32, 0, -16] : [0, 0, 0]);
  const aboutTextY = useTransform(aboutScroll, [0, 0.5, 1], isLgUp ? [0, 0, 0] : [22, 0, -14]);

  // Timeline progress rail & bidirectional drift
  const workflowRef = useRef<HTMLElement>(null);
  const { scrollYProgress: workflowScroll } = useScroll({
    target: workflowRef,
    offset: ['start 82%', 'end 45%'],
  });
  const timelineScale = useSpring(workflowScroll, { stiffness: 130, damping: 24 });
  const workflowDriftA = useTransform(workflowScroll, [0, 1], [18, -14]);
  const workflowDriftB = useTransform(workflowScroll, [0, 1], [-12, 16]);

  // Features grid subtle staggered vertical drift (bidirectional)
  const featuresRef = useRef<HTMLElement>(null);
  const { scrollYProgress: featuresScroll } = useScroll({
    target: featuresRef,
    offset: ['start end', 'end start'],
  });
  const featDriftA = useTransform(featuresScroll, [0, 1], [22, -20]);
  const featDriftB = useTransform(featuresScroll, [0, 1], [-14, 18]);

  // Facilities gallery subtle scale & lift
  const facilitiesRef = useRef<HTMLElement>(null);
  const { scrollYProgress: facilitiesScroll } = useScroll({
    target: facilitiesRef,
    offset: ['start end', 'end start'],
  });
  const facY = useTransform(facilitiesScroll, [0, 1], [24, -18]);

  // CTA scale lift
  const ctaRef = useRef<HTMLElement>(null);
  const { scrollYProgress: ctaScroll } = useScroll({
    target: ctaRef,
    offset: ['start 95%', 'center center'],
  });
  const ctaScale = useTransform(ctaScroll, [0, 1], [0.95, 1]);
  const ctaY = useTransform(ctaScroll, [0, 1], [28, 0]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen w-full bg-white text-slate-900 overflow-x-clip selection:bg-[#B92329]/15 selection:text-[#B92329]">
        <CustomCursor />

        {/* Sticky Navbar */}
        <header
          className={`sticky top-0 z-40 w-full transition-all duration-200 ${
            scrolled
              ? 'bg-white/98 backdrop-blur-md border-b border-slate-200 shadow-[0_8px_28px_-20px_rgba(15,23,42,0.22)]'
              : 'bg-white border-b border-slate-200/75'
          }`}
        >
          <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 h-[68px] flex items-center justify-between gap-4">
            {/* Brand Zone */}
            <a
              href="#beranda"
              className="flex items-center gap-3 min-w-0 shrink-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B92329]/40 rounded-lg"
            >
              <img
                src={UMM_LOGO_RED}
                alt="Logo Resmi Universitas Muhammadiyah Malang"
                className="h-9 sm:h-10 w-auto object-contain shrink-0"
              />
              <span className="h-7 w-px bg-slate-200 shrink-0 hidden sm:block" aria-hidden="true" />
              <div className="min-w-0 leading-tight">
                <p className="font-display text-sm sm:text-[15px] font-bold tracking-tight text-slate-950 whitespace-nowrap group-hover:text-[#B92329] transition-colors">
                  SAMANTA – TAFlow
                </p>
                <p className="text-[11px] text-slate-500 whitespace-nowrap truncate">
                  Sistem Informasi Tugas Akhir
                </p>
              </div>
            </a>

            {/* Desktop Nav */}
            <nav aria-label="Navigasi utama" className="hidden lg:flex items-center gap-6">
              {NAV_LINKS.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="relative text-xs font-medium text-slate-600 hover:text-[#B92329] transition-colors whitespace-nowrap shrink-0 py-1 after:absolute after:left-0 after:right-0 after:bottom-0 after:h-[1.5px] after:bg-[#B92329] after:scale-x-0 hover:after:scale-x-100 after:origin-left after:transition-transform after:duration-200"
                >
                  {item.label}
                </a>
              ))}
            </nav>

            {/* Primary CTA + Mobile Trigger */}
            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden sm:block">
                <MagneticButton
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#B92329] hover:bg-[#981B20] text-white transition-colors whitespace-nowrap shrink-0 shadow-xs"
                >
                  <span>Masuk</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </MagneticButton>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                aria-label={mobileMenuOpen ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
                aria-expanded={mobileMenuOpen}
                className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors min-w-[40px] min-h-[40px] flex items-center justify-center"
              >
                {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Real-time Scroll Progress Bar */}
          <motion.div
            style={{ scaleX: smoothProgress }}
            className="h-[2.5px] w-full bg-[#B92329] origin-left"
          />

          {/* Mobile Drawer */}
          <AnimatePresence>
            {mobileMenuOpen && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.18 }}
                className="lg:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-1 shadow-lg"
              >
                {NAV_LINKS.map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className="block px-3 py-2.5 rounded-lg text-sm font-medium text-slate-700 hover:bg-slate-50 hover:text-[#B92329] transition-colors"
                  >
                    {item.label}
                  </a>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAuth('login');
                  }}
                  className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold rounded-lg bg-[#B92329] hover:bg-[#981B20] text-white transition-colors"
                >
                  <span>Masuk ke Sistem</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </header>

        {/* 1. HERO SECTION */}
        <section
          id="beranda"
          ref={heroRef}
          className="w-full py-12 sm:py-16 lg:py-24 bg-gradient-to-b from-slate-50 via-white to-white border-b border-slate-200/80"
        >
          <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              {/* Left Copy */}
              <motion.div style={{ y: heroCopyY }} className="lg:col-span-6 space-y-6 min-w-0">
                <div className="inline-flex items-center gap-3.5 pb-4 border-b border-slate-200">
                  <img
                    src={UMM_LOGO_RED}
                    alt="Universitas Muhammadiyah Malang"
                    className="h-12 sm:h-14 w-auto object-contain shrink-0"
                  />
                  <div className="leading-snug">
                    <p className="text-xs font-semibold text-slate-900">
                      Universitas Muhammadiyah Malang
                    </p>
                    <p className="text-[11px] text-slate-500">
                      SAMANTA – TAFlow · Sistem Informasi Tugas Akhir
                    </p>
                  </div>
                </div>

                <h1 className="font-display text-3xl sm:text-4xl lg:text-[44px] font-bold tracking-tight leading-[1.12] text-slate-950 text-balance">
                  Perjalanan Tugas Akhir Lebih Terarah Bersama Samanta.
                </h1>

                <p className="text-sm sm:text-[15px] lg:text-base leading-relaxed text-slate-600 max-w-xl">
                  Platform digital untuk membantu mahasiswa dan pengelola program studi dalam
                  memantau, mengelola, dan menyelesaikan proses tugas akhir secara lebih
                  terstruktur, transparan, dan terintegrasi.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <MagneticButton
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#B92329] hover:bg-[#981B20] text-white text-sm font-semibold transition-colors shadow-sm"
                  >
                    <span>Masuk ke Sistem</span>
                    <ArrowRight className="w-4 h-4" />
                  </MagneticButton>
                  <a
                    href="#fitur"
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-slate-300 bg-white hover:border-slate-400 hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors"
                  >
                    <span>Pelajari Fitur</span>
                  </a>
                </div>

                <div className="grid grid-cols-3 gap-4 pt-5 border-t border-slate-200 max-w-lg text-xs">
                  <div>
                    <p className="font-semibold text-slate-950">8 Tahapan</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">Judul hingga kelulusan</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-950">5 Peran</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">Akses terpisah &amp; aman</p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-950">SK Digital QR</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">Verifikasi dokumen</p>
                  </div>
                </div>
              </motion.div>

              {/* Right Authentic UMM Informatics Lab Photo */}
              <div className="lg:col-span-6 w-full min-w-0">
                <motion.div
                  style={{ y: heroMediaY, scale: heroMediaScale }}
                  className="space-y-3"
                >
                  <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 shadow-[0_24px_60px_-28px_rgba(15,23,42,0.28)] aspect-[16/10] w-full">
                    <SafeUmmImage
                      src="/assets/umm/lab-praktikum-mahasiswa.jpg"
                      alt="Kegiatan praktikum dan workshop mahasiswa di Laboratorium Informatika Universitas Muhammadiyah Malang"
                      fallbackTitle="Laboratorium Informatika UMM"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
                    <span>Dokumentasi Laboratorium Informatika UMM</span>
                    <a
                      href="https://i-lab.umm.ac.id/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-mono text-[11px] text-[#B92329] hover:underline inline-flex items-center gap-1"
                    >
                      <span>i-lab.umm.ac.id</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </motion.div>

                {/* Non-overlapping subtle highlight card below photo on scroll */}
                <motion.div
                  style={{ y: heroBadgeY }}
                  className="mt-4 hidden sm:flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[#B92329]/10 text-[#B92329] flex items-center justify-center shrink-0">
                      <CheckCircle2 className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 truncate">
                        Monitoring Tugas Akhir Terintegrasi
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        Pengajuan judul, bimbingan BAB I–V, sidang, plagiasi, dan yudisium
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 shrink-0 hidden md:inline">
                    UMM
                  </span>
                </motion.div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. TENTANG SISTEM */}
        <section id="tentang" ref={aboutRef} className="w-full py-20 sm:py-24 bg-white">
          <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              <motion.div
                style={{ x: aboutImgX, y: aboutImgY }}
                className="lg:col-span-6 w-full min-w-0 space-y-3"
              >
                <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 shadow-sm aspect-[16/10] w-full">
                  <SafeUmmImage
                    src="/assets/umm/lab-kolaborasi-mahasiswa.jpg"
                    alt="Kolaborasi mahasiswa Informatika UMM mengenakan jaket dan lanyard resmi UMM di laboratorium"
                    fallbackTitle="Aktivitas Akademik Informatika UMM"
                    className="w-full h-full object-cover"
                  />
                </div>
                <p className="text-xs text-slate-500 px-1">
                  Kolaborasi mahasiswa dalam kegiatan akademik · Sumber: Laboratorium Informatika UMM
                </p>
              </motion.div>

              <motion.div
                style={{ x: aboutTextX, y: aboutTextY }}
                className="lg:col-span-6 w-full min-w-0 space-y-5"
              >
                <p className="text-xs font-mono font-semibold text-[#B92329] tracking-wide">
                  Tentang Sistem
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 text-balance">
                  Satu Platform Digital untuk Seluruh Proses Tugas Akhir
                </h2>
                <p className="text-sm sm:text-[15px] leading-relaxed text-slate-600">
                  Samanta – TAFlow dirancang untuk membantu mahasiswa, dosen, dan pengelola program
                  studi mengatasi administrasi tugas akhir yang sebelumnya tersebar. Setiap tahapan,
                  revisi, jadwal ujian, dokumen SK, dan status kelulusan dicatat dalam satu sistem
                  terpadu yang mudah dipantau.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-200">
                  {SYSTEM_ROLES.map((role) => (
                    <div key={role.title} className="space-y-1 pt-2">
                      <h3 className="text-sm font-semibold text-slate-950">{role.title}</h3>
                      <p className="text-xs leading-relaxed text-slate-600">{role.desc}</p>
                    </div>
                  ))}
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* 3. ALUR TUGAS AKHIR (Horizontal on Desktop, Vertical on Mobile) */}
        <section
          id="alur"
          ref={workflowRef}
          className="w-full py-20 sm:py-24 bg-slate-50 border-y border-slate-200/80"
        >
          <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="max-w-2xl space-y-2.5">
              <p className="text-xs font-mono font-semibold text-[#B92329] tracking-wide">
                Alur Tugas Akhir
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 text-balance">
                Delapan Tahapan Terstruktur Sesuai Alur Sistem
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Menampilkan alur yang benar-benar diterapkan di dalam Samanta – TAFlow dari
                pengajuan judul hingga penetapan kelulusan.
              </p>
            </div>

            {/* Desktop Horizontal Scroll Progress Bar */}
            <div className="hidden lg:block w-full h-1 rounded-full bg-slate-200 overflow-hidden">
              <motion.div
                style={{ scaleX: timelineScale }}
                className="h-full w-full bg-[#B92329] origin-left"
              />
            </div>

            {/* Timeline Grid: Vertical single-column with left rail on mobile, Horizontal 4-col rows on desktop */}
            <div className="relative">
              {/* Mobile Vertical Rail */}
              <div
                aria-hidden="true"
                className="md:hidden absolute left-[17px] top-4 bottom-4 w-0.5 bg-slate-200"
              />
              <motion.div
                aria-hidden="true"
                style={{ scaleY: timelineScale }}
                className="md:hidden absolute left-[17px] top-4 bottom-4 w-0.5 bg-[#B92329] origin-top"
              />

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 lg:gap-6 w-full">
                {WORKFLOW_STEPS.map((step, idx) => {
                  const Icon = step.icon;
                  return (
                    <motion.div
                      key={step.num}
                      initial={false}
                      style={{
                        y: idx % 2 === 0 ? workflowDriftA : workflowDriftB,
                      }}
                      className="w-full min-w-0 relative pl-12 md:pl-0"
                    >
                      {/* Mobile Node */}
                      <div className="md:hidden absolute left-0 top-5 w-9 h-9 rounded-lg border border-slate-200 bg-white text-[#B92329] font-mono text-xs font-bold flex items-center justify-center z-10 shadow-xs">
                        {step.num}
                      </div>

                      <div className="w-full h-full rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4 hover:border-[#B92329]/40 hover:shadow-[0_12px_28px_-18px_rgba(15,23,42,0.18)] transition-all">
                        <div className="space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="w-9 h-9 rounded-lg bg-[#B92329]/8 border border-[#B92329]/15 text-[#B92329] flex items-center justify-center shrink-0">
                              <Icon className="w-4 h-4" />
                            </div>
                            <span className="font-mono text-xs font-bold text-slate-400 tabular-nums">
                              Tahap {step.num}
                            </span>
                          </div>
                          <h3 className="text-sm sm:text-[15px] font-semibold text-slate-950 leading-snug">
                            {step.title}
                          </h3>
                          <p className="text-xs leading-relaxed text-slate-600">{step.desc}</p>
                        </div>

                        <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-[11px]">
                          <span className="text-slate-500">{step.stage}</span>
                          <span className="font-mono text-[#B92329] font-medium">
                            {idx < 7 ? '→' : '✓'}
                          </span>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* 4. FITUR UTAMA (Fixed 3-col Desktop / 2-col Tablet / 1-col Mobile CSS Grid) */}
        <section id="fitur" ref={featuresRef} className="w-full py-20 sm:py-24 bg-white">
          <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="max-w-xl space-y-2.5">
                <p className="text-xs font-mono font-semibold text-[#B92329] tracking-wide">
                  Fitur Utama
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 text-balance">
                  Modul Lengkap Sesuai Kebutuhan Tugas Akhir
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 max-w-md leading-relaxed">
                Seluruh fitur terhubung langsung dengan basis data aplikasi sehingga data bimbingan,
                jadwal sidang, nilai, dan kuota dosen selalu mutakhir.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 w-full items-stretch">
              {CORE_FEATURES.map((feat, idx) => {
                const Icon = feat.icon;
                return (
                  <motion.div
                    key={feat.title}
                    style={{
                      y: idx % 2 === 0 ? featDriftA : featDriftB,
                    }}
                    className="w-full h-full min-w-0"
                  >
                    <TiltCard
                      maxDeg={2.4}
                      className="rounded-2xl border border-slate-200 bg-white p-6 flex flex-col gap-4 hover:border-[#B92329]/40 hover:shadow-[0_14px_34px_-20px_rgba(15,23,42,0.2)] transition-all"
                    >
                      <div className="w-10 h-10 rounded-xl bg-[#B92329]/8 border border-[#B92329]/15 text-[#B92329] flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="space-y-2 min-w-0">
                        <h3 className="text-base font-semibold text-slate-950 leading-snug">
                          {feat.title}
                        </h3>
                        <p className="text-xs sm:text-[13px] leading-relaxed text-slate-600">
                          {feat.desc}
                        </p>
                      </div>
                    </TiltCard>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 5. FASILITAS & LABORATORIUM INFORMATIKA UMM */}
        <section
          id="informasi"
          ref={facilitiesRef}
          className="w-full py-20 sm:py-24 bg-slate-50 border-y border-slate-200/80"
        >
          <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 space-y-12">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div className="max-w-2xl space-y-2.5">
                <p className="text-xs font-mono font-semibold text-[#B92329] tracking-wide">
                  Informasi &amp; Fasilitas Informatika UMM
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 text-balance">
                  Enam Laboratorium Penunjang Akademik dan Riset
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Mendukung kegiatan praktikum, penelitian, pengembangan proyek, dan penyelesaian
                  tugas akhir mahasiswa Program Studi Informatika Universitas Muhammadiyah Malang.
                </p>
              </div>
              <a
                href="https://informatika.umm.ac.id/fasilitas-laboratorium/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B92329] hover:underline whitespace-nowrap shrink-0"
              >
                <span>Lihat Halaman Resmi Fasilitas</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <motion.div
              style={{ y: facY }}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 w-full items-stretch"
            >
              {LAB_FACILITIES.map((lab) => (
                <article
                  key={lab.name}
                  className="w-full h-full min-w-0 rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col group hover:border-[#B92329]/35 hover:shadow-[0_16px_36px_-22px_rgba(15,23,42,0.22)] transition-all"
                >
                  <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100 shrink-0">
                    <SafeUmmImage
                      src={lab.image}
                      alt={lab.alt}
                      fallbackTitle={lab.name}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  </div>
                  <div className="p-5 sm:p-6 flex-1 flex flex-col gap-2">
                    <p className="text-[11px] font-medium text-[#B92329]">{lab.subtitle}</p>
                    <h3 className="text-base font-semibold text-slate-950 leading-snug">
                      {lab.name}
                    </h3>
                    <p className="text-xs sm:text-[13px] leading-relaxed text-slate-600">
                      {lab.desc}
                    </p>
                  </div>
                </article>
              ))}
            </motion.div>

            {/* Transparent source note for campus buildings & library */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-600">
              <div className="space-y-1 max-w-2xl">
                <p className="font-semibold text-slate-900">
                  Sumber Aset &amp; Dokumentasi Fasilitas
                </p>
                <p className="leading-relaxed">
                  Seluruh foto kegiatan dan visual bidang minat diambil langsung dari portal resmi
                  Laboratorium Informatika UMM (
                  <a
                    href="https://i-lab.umm.ac.id/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#B92329] hover:underline font-medium"
                  >
                    i-lab.umm.ac.id
                  </a>
                  ). Informasi fasilitas gedung perkuliahan (GKB) dan perpustakaan pusat UMM dapat
                  diakses langsung pada website resmi UMM.
                </p>
              </div>
              <a
                href="https://umm.ac.id/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-800 font-medium whitespace-nowrap shrink-0"
              >
                <span>Kunjungi umm.ac.id</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </section>

        {/* 6. FAQ ACCORDION */}
        <section id="faq" className="w-full py-20 sm:py-24 bg-white">
          <div className="max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="text-center space-y-2.5 max-w-2xl mx-auto">
              <p className="text-xs font-mono font-semibold text-[#B92329] tracking-wide">
                Frequently Asked Questions
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 text-balance">
                Pertanyaan yang Sering Diajukan
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Ringkasan informasi penggunaan Samanta – TAFlow bagi mahasiswa, dosen, dan pengelola
                program studi.
              </p>
            </div>

            <div className="border-y border-slate-200 divide-y divide-slate-200">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaqIndices.includes(idx);
                const panelId = `faq-panel-${idx}`;
                const btnId = `faq-btn-${idx}`;
                return (
                  <div key={item.q} className="w-full">
                    <button
                      id={btnId}
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => toggleFaq(idx)}
                      className="w-full py-4 sm:py-5 flex items-center justify-between gap-4 text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B92329]/30 rounded-md"
                    >
                      <span className="flex items-start gap-3 min-w-0">
                        <span className="font-mono text-xs font-semibold text-[#B92329] tabular-nums pt-0.5 shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="text-sm sm:text-[15px] font-semibold text-slate-950 group-hover:text-[#B92329] transition-colors">
                          {item.q}
                        </span>
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-500 shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-[#B92329]' : ''
                        }`}
                      />
                    </button>

                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          id={panelId}
                          role="region"
                          aria-labelledby={btnId}
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: 'auto', opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                          className="overflow-hidden"
                        >
                          <p className="pb-5 pl-7 pr-4 text-xs sm:text-sm leading-relaxed text-slate-600">
                            {item.a}
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 7. CTA SECTION */}
        <section ref={ctaRef} className="w-full pb-20 pt-4 bg-white">
          <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8">
            <motion.div
              style={{ scale: ctaScale, y: ctaY }}
              className="rounded-2xl bg-slate-950 text-white px-6 py-12 sm:px-12 sm:py-16 text-center space-y-6 border border-slate-800 shadow-[0_24px_60px_-24px_rgba(15,23,42,0.45)]"
            >
              <img
                src={UMM_LOGO_WHITE}
                alt="Logo Resmi Universitas Muhammadiyah Malang"
                className="h-14 sm:h-16 w-auto object-contain mx-auto"
              />
              <div className="space-y-3 max-w-2xl mx-auto">
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-balance">
                  Kelola Proses Tugas Akhir dengan Lebih Terarah.
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  Mulai gunakan Samanta–TAFlow untuk memantau dan mengelola tahapan tugas akhir
                  melalui satu sistem terintegrasi.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <MagneticButton
                  type="button"
                  onClick={() => onOpenAuth('login')}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#B92329] hover:bg-[#981B20] text-white text-sm font-semibold transition-colors"
                >
                  <span>Masuk ke Sistem</span>
                  <ArrowRight className="w-4 h-4" />
                </MagneticButton>
              </div>
            </motion.div>
          </div>
        </section>

        {/* 8. FOOTER */}
        <footer className="w-full bg-slate-950 text-slate-300 border-t border-slate-800">
          <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-12">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
              {/* Brand */}
              <div className="md:col-span-5 flex items-start gap-4">
                <img
                  src={UMM_LOGO_WHITE}
                  alt="Logo Resmi Universitas Muhammadiyah Malang"
                  className="h-12 sm:h-14 w-auto object-contain shrink-0"
                />
                <div className="space-y-1.5">
                  <p className="font-display text-base font-bold text-white">SAMANTA – TAFlow</p>
                  <p className="text-xs leading-relaxed text-slate-400">
                    Sistem Informasi Tugas Akhir untuk membantu pengelolaan dan pemantauan seluruh
                    tahapan tugas akhir secara digital dan terintegrasi.
                  </p>
                </div>
              </div>

              {/* Page Nav */}
              <div className="md:col-span-4 space-y-3">
                <p className="text-xs font-semibold text-white">Navigasi Halaman</p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {NAV_LINKS.map((item) => (
                    <a
                      key={item.href}
                      href={item.href}
                      className="text-slate-400 hover:text-white transition-colors"
                    >
                      {item.label}
                    </a>
                  ))}
                </div>
              </div>

              {/* Official External Links */}
              <div className="md:col-span-3 space-y-3">
                <p className="text-xs font-semibold text-white">Website Resmi</p>
                <div className="flex flex-col gap-2 text-xs">
                  <a
                    href="https://umm.ac.id/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white transition-colors"
                  >
                    <span>Universitas Muhammadiyah Malang</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                  <a
                    href="https://informatika.umm.ac.id/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-slate-400 hover:text-white transition-colors"
                  >
                    <span>Informatika UMM</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                </div>
              </div>
            </div>

            <div className="mt-10 pt-6 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>
                © {new Date().getFullYear()} SAMANTA – TAFlow · Universitas Muhammadiyah Malang.
                Hak cipta dilindungi.
              </span>
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="font-semibold text-[#f87171] hover:text-white transition-colors"
              >
                Masuk ke Sistem
              </button>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
