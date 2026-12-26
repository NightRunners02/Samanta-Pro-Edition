import { jsPDF } from 'jspdf';
import type {
  DecreeType,
  OfficialDecreeSnapshot,
} from '../types/database';
import {
  buildDocumentVerificationUrl,
  drawQrDigitalSignatureAuth,
  generateQrDataUrl,
} from './pdfDigitalAuth';

export interface DecreePdfInput {
  decreeType: DecreeType;
  letterNumber: string;
  issuedDate: string;
  issuerName: string;
  issuerTitle: string;
  issuerNip?: string | null;
  institutionName: string;
  facultyName: string;
  facultyCode?: string | null;
  programName: string;
  programCode?: string | null;
  contactEmail?: string | null;
  versionNumber: number;
  snapshot: OfficialDecreeSnapshot;
  verificationCode: string;
  verificationUrl?: string;
}

const INDONESIAN_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatIndonesianLongDate(dateStr?: string | null): string {
  if (!dateStr) return '-';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  const day = parsed.getDate();
  const month = INDONESIAN_MONTHS[parsed.getMonth()] || '';
  const year = parsed.getFullYear();
  return `${day} ${month} ${year}`;
}

function drawAcademicEmblem(doc: jsPDF, cx: number, cy: number, code: string) {
  // Outer deep navy double crest ring
  doc.setDrawColor(15, 23, 42);
  doc.setFillColor(248, 250, 252);
  doc.setLineWidth(0.75);
  doc.circle(cx, cy, 10.5, 'FD');

  doc.setDrawColor(29, 78, 216);
  doc.setLineWidth(0.35);
  doc.circle(cx, cy, 8.8, 'S');

  // Inner shield silhouette
  doc.setFillColor(15, 23, 42);
  doc.setDrawColor(180, 83, 9);
  doc.setLineWidth(0.4);
  doc.roundedRect(cx - 4.4, cy - 5.2, 8.8, 7.6, 1.4, 1.4, 'FD');

  // Open book motif inside shield
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.45);
  doc.line(cx, cy - 3.6, cx, cy + 0.6);
  doc.line(cx - 3.0, cy - 3.2, cx, cy - 2.4);
  doc.line(cx + 3.0, cy - 3.2, cx, cy - 2.4);
  doc.line(cx - 3.0, cy - 0.1, cx, cy + 0.6);
  doc.line(cx + 3.0, cy - 0.1, cx, cy + 0.6);

  // Faculty code banner below shield
  doc.setFont('times', 'bold');
  doc.setFontSize(5.5);
  doc.setTextColor(15, 23, 42);
  doc.text((code || 'AKAD').slice(0, 8).toUpperCase(), cx, cy + 5.7, { align: 'center' });
}

let cachedUmmLogo: { dataUrl: string; width: number; height: number } | null = null;

async function loadOfficialUmmLogo(): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (cachedUmmLogo) return cachedUmmLogo;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return null;
  }
  try {
    const res = await fetch('/assets/logo-umm-red.png');
    if (!res.ok) {
      return null;
    }
    const blob = await res.blob();
    const rawDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Gagal membaca logo UMM'));
      reader.readAsDataURL(blob);
    });

    // The source asset is 7016x5513px (38.7 MP). Embedding it raw into jsPDF
    // inflates a 1-page PDF to ~77 MB and exceeds Supabase Storage upload limits.
    // Downscale to max 480px (still >500 DPI at 22mm width on A4) with alpha intact.
    const optimized = await new Promise<{ dataUrl: string; width: number; height: number }>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const natW = img.naturalWidth || 7016;
        const natH = img.naturalHeight || 5513;
        const maxDim = 480;
        const scale = Math.min(1, maxDim / Math.max(natW, natH));
        const targetW = Math.max(1, Math.round(natW * scale));
        const targetH = Math.max(1, Math.round(natH * scale));
        try {
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({ dataUrl: rawDataUrl, width: natW, height: natH });
            return;
          }
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const resizedUrl = canvas.toDataURL('image/png');
          resolve({ dataUrl: resizedUrl || rawDataUrl, width: targetW, height: targetH });
        } catch {
          resolve({ dataUrl: rawDataUrl, width: natW, height: natH });
        }
      };
      img.onerror = () => resolve({ dataUrl: rawDataUrl, width: 7016, height: 5513 });
      img.src = rawDataUrl;
    });

    cachedUmmLogo = optimized;
    return cachedUmmLogo;
  } catch {
    return null;
  }
}

export async function generateOfficialDecreePdf(input: DecreePdfInput): Promise<Blob> {
  const verificationUrl =
    input.verificationUrl || buildDocumentVerificationUrl(input.verificationCode);
  const [qrDataUrl, ummLogo] = await Promise.all([
    generateQrDataUrl(verificationUrl),
    loadOfficialUmmLogo(),
  ]);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const marginLeft = 24;
  const marginRight = 22;
  const contentWidth = pageWidth - marginLeft - marginRight; // 164mm
  const centerX = marginLeft + contentWidth / 2;

  const ensureSpace = (currentY: number, neededHeight: number): number => {
    if (currentY + neededHeight > pageHeight - 24) {
      doc.addPage();
      return 22;
    }
    return currentY;
  };

  // ========================================================================
  // 1. KOP SURAT RESMI (UNIVERSITY & FACULTY LETTERHEAD)
  // ========================================================================
  const facultyCode = input.facultyCode || input.snapshot.faculty_code || 'FAK';
  const programCode = input.programCode || input.snapshot.program_code || null;

  if (ummLogo) {
    const maxW = 22;
    const maxH = 19;
    const ratio = ummLogo.width / Math.max(1, ummLogo.height);
    let drawW = maxW;
    let drawH = drawW / ratio;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = drawH * ratio;
    }
    try {
      doc.addImage(
        ummLogo.dataUrl,
        'PNG',
        marginLeft + (maxW - drawW) / 2,
        15 + (maxH - drawH) / 2,
        drawW,
        drawH,
        'umm-logo-official',
        'MEDIUM'
      );
    } catch {
      drawAcademicEmblem(doc, marginLeft + 11, 24.5, facultyCode);
    }
  } else {
    drawAcademicEmblem(doc, marginLeft + 11, 24.5, facultyCode);
  }

  const kopCenterX = marginLeft + 24 + (contentWidth - 24) / 2;
  doc.setTextColor(15, 23, 42);

  doc.setFont('times', 'bold');
  doc.setFontSize(10);
  doc.text(
    `UNIVERSITAS MUHAMMADIYAH MALANG · ${input.institutionName.toUpperCase()}`,
    kopCenterX,
    17.5,
    { align: 'center', maxWidth: contentWidth - 26 }
  );

  doc.setFontSize(12.5);
  doc.text(input.facultyName.toUpperCase(), kopCenterX, 23, {
    align: 'center',
    maxWidth: contentWidth - 26,
  });

  const degreeLabel = input.snapshot.program_degree ? `${input.snapshot.program_degree} ` : '';
  doc.setFontSize(10.5);
  doc.text(
    `PROGRAM STUDI ${degreeLabel}${input.programName.toUpperCase()}`,
    kopCenterX,
    28.2,
    { align: 'center', maxWidth: contentWidth - 26 }
  );

  doc.setFont('times', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Layanan Administrasi Tugas Akhir Terintegrasi${input.contactEmail ? ` · ${input.contactEmail}` : ''}`,
    kopCenterX,
    33.2,
    { align: 'center', maxWidth: contentWidth - 26 }
  );

  // Double horizontal dividing line
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.9);
  doc.line(marginLeft, 37.5, pageWidth - marginRight, 37.5);
  doc.setLineWidth(0.3);
  doc.line(marginLeft, 38.8, pageWidth - marginRight, 38.8);

  // ========================================================================
  // 2. JUDUL SURAT & NOMOR SURAT
  // ========================================================================
  let y = 47;
  doc.setTextColor(15, 23, 42);
  doc.setFont('times', 'bold');
  doc.setFontSize(11.5);
  doc.text(`SURAT KEPUTUSAN DEKAN ${input.facultyName.toUpperCase()}`, centerX, y, {
    align: 'center',
    maxWidth: contentWidth,
  });

  y += 5.2;
  doc.setFont('times', 'normal');
  doc.setFontSize(10.5);
  doc.text(`Nomor : ${input.letterNumber}`, centerX, y, { align: 'center' });

  y += 7;
  doc.setFont('times', 'bold');
  doc.setFontSize(10);
  doc.text('TENTANG', centerX, y, { align: 'center' });

  y += 5.2;
  doc.setFontSize(10.5);
  const decreeTitle =
    input.decreeType === 'sk_pembimbing'
      ? 'PENETAPAN DOSEN PEMBIMBING TUGAS AKHIR MAHASISWA'
      : input.decreeType === 'sk_penguji'
        ? 'PENETAPAN DEWAN PENGUJI SIDANG TUGAS AKHIR MAHASISWA'
        : input.decreeType === 'sk_progres_bab'
          ? 'PENGESAHAN PROGRES TUGAS AKHIR PER BAB (BAB I–V)'
          : 'PENGESAHAN PENYELESAIAN BIMBINGAN TUGAS AKHIR';
  doc.text(decreeTitle, centerX, y, { align: 'center', maxWidth: contentWidth });

  // ========================================================================
  // 3. KONSIDERANS (MENIMBANG, MENGINGAT, MEMPERHATIKAN)
  // ========================================================================
  y += 9;
  doc.setFont('times', 'bold');
  doc.setFontSize(10);
  doc.text(`Dekan ${input.facultyName},`, marginLeft, y);

  const labelWidth = 31;
  const colonX = marginLeft + labelWidth;
  const textX = colonX + 4;
  const textMaxW = contentWidth - labelWidth - 4;

  const renderClauseRow = (label: string, items: string[]) => {
    doc.setFont('times', 'normal');
    doc.setFontSize(9.8);
    let estimatedH = 0;
    const wrappedItems = items.map((item) => {
      const lines = doc.splitTextToSize(item, textMaxW);
      estimatedH += lines.length * 4.4 + 1.2;
      return lines;
    });

    y = ensureSpace(y, estimatedH + 4);
    doc.setFont('times', 'bold');
    doc.text(label, marginLeft, y);
    doc.text(':', colonX, y);

    doc.setFont('times', 'normal');
    for (const lines of wrappedItems) {
      doc.text(lines, textX, y, { lineHeightFactor: 1.28 });
      y += lines.length * 4.4 + 1.2;
    }
    y += 1.5;
  };

  y += 6;
  const menimbangItems =
    input.decreeType === 'sk_pembimbing'
      ? [
          'a. bahwa untuk kelancaran penyusunan dan pembimbingan Tugas Akhir mahasiswa, perlu ditetapkan Dosen Pembimbing yang memiliki kompetensi sesuai bidang kajian;',
          'b. bahwa dosen yang namanya tercantum dalam Surat Keputusan ini dipandang cakap dan memenuhi syarat akademik untuk melaksanakan tugas pembimbingan.',
        ]
      : input.decreeType === 'sk_penguji'
        ? [
            'a. bahwa dalam rangka pelaksanaan Ujian Sidang Tugas Akhir mahasiswa sebagai evaluasi akhir capaian akademik, perlu dibentuk Dewan Penguji yang objektif dan kompeten;',
            'b. bahwa dosen yang namanya tercantum dalam Surat Keputusan ini memenuhi kualifikasi untuk bertugas sebagai Dewan Penguji Tugas Akhir.',
          ]
        : input.decreeType === 'sk_progres_bab'
          ? [
              'a. bahwa mahasiswa yang namanya tercantum di bawah ini telah menyelesaikan penyusunan seluruh tahapan BAB I sampai dengan BAB V Tugas Akhir;',
              'b. bahwa seluruh dokumen bab telah diperiksa serta disetujui secara resmi oleh Dosen Pembimbing tanpa terdapat revisi yang tertunda.',
            ]
          : [
              'a. bahwa mahasiswa yang namanya tercantum di bawah ini telah melaksanakan rangkaian konsultasi dan bimbingan Tugas Akhir bersama Dosen Pembimbing yang ditetapkan;',
              'b. bahwa jumlah dan status bimbingan telah memenuhi ketentuan minimal program studi tanpa terdapat sesi yang menunggu persetujuan atau revisi tertunda.',
            ];
  renderClauseRow('Menimbang', menimbangItems);

  renderClauseRow('Mengingat', [
    `1. Pedoman Akademik Penyelenggaraan Tugas Akhir ${input.institutionName} dan ${input.facultyName};`,
    `2. Kalender Akademik ${input.snapshot.period_name} Tahun Akademik ${input.snapshot.academic_year}.`,
  ]);

  const memperhatikanItems =
    input.decreeType === 'sk_pembimbing'
      ? [
          `Hasil persetujuan usulan judul Tugas Akhir dan penetapan dosen pembimbing oleh Program Studi ${input.programName}.`,
        ]
      : input.decreeType === 'sk_penguji'
        ? [
            `Persetujuan kelayakan sidang akhir dan penetapan jadwal Dewan Penguji oleh Program Studi ${input.programName}.`,
          ]
        : input.decreeType === 'sk_progres_bab'
          ? [
              `Catatan pemeriksaan dan persetujuan aktual BAB I–V pada sistem ${input.institutionName} Program Studi ${input.programName}.`,
            ]
          : [
              `Riwayat bimbingan aktual dan batas minimal ${input.snapshot.min_guidance_sessions ?? '-'} sesi yang berlaku pada Program Studi ${input.programName}.`,
            ];
  renderClauseRow('Memperhatikan', memperhatikanItems);

  // ========================================================================
  // 4. DIKTUM KEPUTUSAN (MEMUTUSKAN / MENETAPKAN)
  // ========================================================================
  y = ensureSpace(y, 16);
  y += 2;
  doc.setFont('times', 'bold');
  doc.setFontSize(10.5);
  doc.text('MEMUTUSKAN', centerX, y, { align: 'center' });

  y += 6.5;
  doc.setFontSize(10);
  doc.text('Menetapkan', marginLeft, y);
  doc.text(':', colonX, y);

  y += 6;
  const renderDiktumIntro = (diktum: string, body: string) => {
    const lines = doc.splitTextToSize(body, textMaxW);
    y = ensureSpace(y, lines.length * 4.5 + 4);
    doc.setFont('times', 'bold');
    doc.setFontSize(9.8);
    doc.text(diktum, marginLeft, y);
    doc.text(':', colonX, y);
    doc.setFont('times', 'normal');
    doc.text(lines, textX, y, { lineHeightFactor: 1.28 });
    y += lines.length * 4.5 + 2.5;
  };

  renderDiktumIntro(
    'PERTAMA',
    input.decreeType === 'sk_pembimbing'
      ? 'Menetapkan Dosen Pembimbing Tugas Akhir bagi mahasiswa berikut untuk periode akademik berjalan:'
      : input.decreeType === 'sk_penguji'
        ? 'Menetapkan Susunan Dewan Penguji Sidang Tugas Akhir bagi mahasiswa berikut:'
        : input.decreeType === 'sk_progres_bab'
          ? 'Mengesahkan kelengkapan dan persetujuan Progres Tugas Akhir Per Bab (BAB I–V) bagi mahasiswa berikut:'
          : 'Mengesahkan penyelesaian persyaratan Bimbingan Tugas Akhir bagi mahasiswa berikut:'
  );

  // Formal Identity Box for Student + Thesis Title
  const supervisorLine = (input.snapshot.supervisors || [])
    .map((s) => `${s.full_name} (${s.role_label})`)
    .join('; ');
  const showSupInBox =
    (input.decreeType === 'sk_progres_bab' || input.decreeType === 'sk_bimbingan') && Boolean(supervisorLine);
  const supLines = showSupInBox ? doc.splitTextToSize(supervisorLine, contentWidth - 46) : [];
  const titleLines = doc.splitTextToSize(`"${input.snapshot.thesis_title}"`, contentWidth - 46);
  const infoBoxHeight = 25 + titleLines.length * 4.3 + (supLines.length > 0 ? supLines.length * 4.2 + 1.5 : 0);
  y = ensureSpace(y, infoBoxHeight + 6);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.35);
  doc.rect(marginLeft, y, contentWidth, infoBoxHeight, 'FD');

  let boxY = y + 5.5;
  const drawBoxField = (key: string, val: string, boldVal = false) => {
    doc.setFont('times', 'normal');
    doc.setFontSize(9.5);
    doc.text(key, marginLeft + 4, boxY);
    doc.text(':', marginLeft + 38, boxY);
    doc.setFont('times', boldVal ? 'bold' : 'normal');
    doc.text(val, marginLeft + 41, boxY);
    boxY += 5;
  };

  drawBoxField('Nama Mahasiswa', input.snapshot.student_name, true);
  drawBoxField('NIM', input.snapshot.student_nim);
  drawBoxField('Program Studi', `${degreeLabel}${input.programName} — ${input.snapshot.period_name}`);

  if (supLines.length > 0) {
    doc.setFont('times', 'normal');
    doc.text('Dosen Pembimbing', marginLeft + 4, boxY);
    doc.text(':', marginLeft + 38, boxY);
    doc.setFont('times', 'normal');
    doc.text(supLines, marginLeft + 41, boxY, { lineHeightFactor: 1.22 });
    boxY += supLines.length * 4.2 + 1.5;
  }

  doc.setFont('times', 'normal');
  doc.text('Judul Tugas Akhir', marginLeft + 4, boxY);
  doc.text(':', marginLeft + 38, boxY);
  doc.setFont('times', 'bold');
  doc.text(titleLines, marginLeft + 41, boxY, { lineHeightFactor: 1.25 });

  y += infoBoxHeight + 4.5;

  // Dynamic Table per Decree Type
  if (input.decreeType === 'sk_pembimbing' || input.decreeType === 'sk_penguji') {
    if (input.decreeType === 'sk_penguji' && input.snapshot.exam_date) {
      y = ensureSpace(y, 12);
      doc.setFont('times', 'normal');
      doc.setFontSize(9.5);
      const schedLine = `Pelaksanaan Sidang: ${formatIndonesianLongDate(input.snapshot.exam_date)}${
        input.snapshot.exam_time ? ` · Pukul ${input.snapshot.exam_time}` : ''
      }${input.snapshot.room_name ? ` · Ruang ${input.snapshot.room_name}` : ''}`;
      doc.text(schedLine, marginLeft, y);
      y += 5;
    }

    const personnel =
      input.decreeType === 'sk_pembimbing'
        ? input.snapshot.supervisors || []
        : input.snapshot.examiners || [];

    const colNoW = 10;
    const colRoleW = 40;
    const colNameW = 72;

    y = ensureSpace(y, 18 + personnel.length * 8);
    doc.setFillColor(226, 232, 240);
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.35);
    doc.rect(marginLeft, y, contentWidth, 7, 'FD');
    doc.setFont('times', 'bold');
    doc.setFontSize(9);
    doc.text('No', marginLeft + colNoW / 2, y + 4.7, { align: 'center' });
    doc.text('Kedudukan / Peran', marginLeft + colNoW + 2.5, y + 4.7);
    doc.text('Nama Dosen & Gelar', marginLeft + colNoW + colRoleW + 2.5, y + 4.7);
    doc.text('NIP / NIDN', marginLeft + colNoW + colRoleW + colNameW + 2.5, y + 4.7);

    doc.line(marginLeft + colNoW, y, marginLeft + colNoW, y + 7);
    doc.line(marginLeft + colNoW + colRoleW, y, marginLeft + colNoW + colRoleW, y + 7);
    doc.line(marginLeft + colNoW + colRoleW + colNameW, y, marginLeft + colNoW + colRoleW + colNameW, y + 7);
    y += 7;

    personnel.forEach((person, idx) => {
      const nameLines = doc.splitTextToSize(person.full_name, colNameW - 5);
      const rowH = Math.max(7.2, nameLines.length * 4.2 + 3);
      y = ensureSpace(y, rowH + 2);

      doc.setDrawColor(148, 163, 184);
      doc.rect(marginLeft, y, contentWidth, rowH, 'S');
      doc.line(marginLeft + colNoW, y, marginLeft + colNoW, y + rowH);
      doc.line(marginLeft + colNoW + colRoleW, y, marginLeft + colNoW + colRoleW, y + rowH);
      doc.line(marginLeft + colNoW + colRoleW + colNameW, y, marginLeft + colNoW + colRoleW + colNameW, y + rowH);

      doc.setFont('times', 'normal');
      doc.setFontSize(9.2);
      doc.text(String(idx + 1), marginLeft + colNoW / 2, y + 4.8, { align: 'center' });
      doc.setFont('times', 'bold');
      doc.text(person.role_label, marginLeft + colNoW + 2.5, y + 4.8);
      doc.text(nameLines, marginLeft + colNoW + colRoleW + 2.5, y + 4.8, { lineHeightFactor: 1.2 });
      doc.setFont('times', 'normal');
      doc.text(person.nim_nip || '-', marginLeft + colNoW + colRoleW + colNameW + 2.5, y + 4.8);
      y += rowH;
    });
  } else if (input.decreeType === 'sk_progres_bab') {
    const chapters = input.snapshot.chapters || [];
    const colNoW = 10;
    const colBabW = 54;
    const colDateW = 28;
    const colRevW = 14;
    const colStatusW = 24;
    // Remaining: 34mm for Pembimbing/Penyetuju

    y = ensureSpace(y, 18 + chapters.length * 9);
    doc.setFillColor(226, 232, 240);
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.35);
    doc.rect(marginLeft, y, contentWidth, 7.5, 'FD');
    doc.setFont('times', 'bold');
    doc.setFontSize(8.2);
    doc.text('No', marginLeft + colNoW / 2, y + 4.9, { align: 'center' });
    doc.text('Bab Tugas Akhir', marginLeft + colNoW + 2, y + 4.9);
    doc.text('Tgl Disetujui', marginLeft + colNoW + colBabW + 2, y + 4.9);
    doc.text('Rev.', marginLeft + colNoW + colBabW + colDateW + colRevW / 2, y + 4.9, { align: 'center' });
    doc.text('Status', marginLeft + colNoW + colBabW + colDateW + colRevW + 2, y + 4.9);
    doc.text('Dosen Penyetuju', marginLeft + colNoW + colBabW + colDateW + colRevW + colStatusW + 2, y + 4.9);

    let divX = marginLeft + colNoW;
    doc.line(divX, y, divX, y + 7.5); divX += colBabW;
    doc.line(divX, y, divX, y + 7.5); divX += colDateW;
    doc.line(divX, y, divX, y + 7.5); divX += colRevW;
    doc.line(divX, y, divX, y + 7.5); divX += colStatusW;
    doc.line(divX, y, divX, y + 7.5);
    y += 7.5;

    chapters.forEach((ch, idx) => {
      const babLines = doc.splitTextToSize(ch.chapter_title, colBabW - 4);
      const revLines = doc.splitTextToSize(ch.reviewer_name || '-', contentWidth - colNoW - colBabW - colDateW - colRevW - colStatusW - 4);
      const lineCount = Math.max(babLines.length, revLines.length, 1);
      const rowH = Math.max(7.6, lineCount * 3.9 + 3);
      y = ensureSpace(y, rowH + 2);

      doc.setDrawColor(148, 163, 184);
      doc.rect(marginLeft, y, contentWidth, rowH, 'S');
      let dx = marginLeft + colNoW;
      doc.line(dx, y, dx, y + rowH); dx += colBabW;
      doc.line(dx, y, dx, y + rowH); dx += colDateW;
      doc.line(dx, y, dx, y + rowH); dx += colRevW;
      doc.line(dx, y, dx, y + rowH); dx += colStatusW;
      doc.line(dx, y, dx, y + rowH);

      doc.setFont('times', 'normal');
      doc.setFontSize(8.2);
      doc.text(String(idx + 1), marginLeft + colNoW / 2, y + 4.8, { align: 'center' });
      doc.setFont('times', 'bold');
      doc.text(babLines, marginLeft + colNoW + 2, y + 4.6, { lineHeightFactor: 1.18 });
      doc.setFont('times', 'normal');
      doc.text(ch.approved_at ? formatIndonesianLongDate(ch.approved_at) : '-', marginLeft + colNoW + colBabW + 2, y + 4.8, { maxWidth: colDateW - 3 });
      doc.text(`${ch.revision_count}x`, marginLeft + colNoW + colBabW + colDateW + colRevW / 2, y + 4.8, { align: 'center' });
      doc.setFont('times', 'bold');
      doc.text(ch.status_label || 'Disetujui', marginLeft + colNoW + colBabW + colDateW + colRevW + 2, y + 4.8, { maxWidth: colStatusW - 3 });
      doc.setFont('times', 'normal');
      doc.text(revLines, marginLeft + colNoW + colBabW + colDateW + colRevW + colStatusW + 2, y + 4.6, { lineHeightFactor: 1.18 });
      y += rowH;
    });
  } else {
    // sk_bimbingan: Summary line + chronological guidance sessions table
    const gSessions = input.snapshot.guidance_sessions || [];
    y = ensureSpace(y, 10);
    doc.setFont('times', 'normal');
    doc.setFontSize(9.2);
    doc.text(
      `Rekap Bimbingan: ${input.snapshot.approved_guidance_count ?? gSessions.length} sesi disetujui dari total ${input.snapshot.total_guidance_count ?? gSessions.length} sesi tercatat (Minimal berlaku: ${input.snapshot.min_guidance_sessions ?? '-'} sesi).`,
      marginLeft,
      y,
      { maxWidth: contentWidth }
    );
    y += 5.5;

    const colNoW = 9;
    const colDateW = 24;
    const colBabW = 14;
    const colTopicW = 55;
    const colLecW = 38;
    // Remaining: 24mm for Status

    y = ensureSpace(y, 16);
    doc.setFillColor(226, 232, 240);
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.35);
    doc.rect(marginLeft, y, contentWidth, 7.2, 'FD');
    doc.setFont('times', 'bold');
    doc.setFontSize(8.0);
    doc.text('No', marginLeft + colNoW / 2, y + 4.8, { align: 'center' });
    doc.text('Tanggal', marginLeft + colNoW + 1.8, y + 4.8);
    doc.text('Bab', marginLeft + colNoW + colDateW + colBabW / 2, y + 4.8, { align: 'center' });
    doc.text('Materi / Topik Bimbingan', marginLeft + colNoW + colDateW + colBabW + 2, y + 4.8);
    doc.text('Dosen Pembimbing', marginLeft + colNoW + colDateW + colBabW + colTopicW + 2, y + 4.8);
    doc.text('Status', marginLeft + colNoW + colDateW + colBabW + colTopicW + colLecW + 2, y + 4.8);

    let divX = marginLeft + colNoW;
    doc.line(divX, y, divX, y + 7.2); divX += colDateW;
    doc.line(divX, y, divX, y + 7.2); divX += colBabW;
    doc.line(divX, y, divX, y + 7.2); divX += colTopicW;
    doc.line(divX, y, divX, y + 7.2); divX += colLecW;
    doc.line(divX, y, divX, y + 7.2);
    y += 7.2;

    gSessions.forEach((gs, idx) => {
      const topicText = gs.lecturer_notes ? `${gs.topic} — Catatan: ${gs.lecturer_notes}` : gs.topic;
      const topicLines = doc.splitTextToSize(topicText, colTopicW - 3.5);
      const lecLines = doc.splitTextToSize(gs.lecturer_name, colLecW - 3.5);
      const rowH = Math.max(7.0, Math.max(topicLines.length, lecLines.length) * 3.6 + 2.8);
      y = ensureSpace(y, rowH + 2);

      doc.setDrawColor(148, 163, 184);
      doc.rect(marginLeft, y, contentWidth, rowH, 'S');
      let dx = marginLeft + colNoW;
      doc.line(dx, y, dx, y + rowH); dx += colDateW;
      doc.line(dx, y, dx, y + rowH); dx += colBabW;
      doc.line(dx, y, dx, y + rowH); dx += colTopicW;
      doc.line(dx, y, dx, y + rowH); dx += colLecW;
      doc.line(dx, y, dx, y + rowH);

      doc.setFont('times', 'normal');
      doc.setFontSize(7.8);
      doc.text(String(idx + 1), marginLeft + colNoW / 2, y + 4.5, { align: 'center' });
      doc.text(formatIndonesianLongDate(gs.scheduled_date), marginLeft + colNoW + 1.5, y + 4.5, { maxWidth: colDateW - 2.5 });
      doc.text(gs.chapter_number ? `BAB ${gs.chapter_number}` : '-', marginLeft + colNoW + colDateW + colBabW / 2, y + 4.5, { align: 'center' });
      doc.text(topicLines, marginLeft + colNoW + colDateW + colBabW + 1.8, y + 4.2, { lineHeightFactor: 1.15 });
      doc.text(lecLines, marginLeft + colNoW + colDateW + colBabW + colTopicW + 1.8, y + 4.2, { lineHeightFactor: 1.15 });
      doc.setFont('times', 'bold');
      doc.text(gs.status_label || 'Disetujui', marginLeft + colNoW + colDateW + colBabW + colTopicW + colLecW + 1.8, y + 4.5, { maxWidth: 21 });
      y += rowH;
    });
  }

  y += 5.5;
  renderDiktumIntro(
    'KEDUA',
    input.decreeType === 'sk_pembimbing'
      ? 'Dosen Pembimbing bertugas memberikan arahan substansi, metodologi, serta melakukan verifikasi progres Bab 1 sampai Bab 5 hingga mahasiswa siap mengikuti Ujian Tugas Akhir.'
      : input.decreeType === 'sk_penguji'
        ? 'Dewan Penguji bertugas menyelenggarakan ujian sidang akhir, menguji penguasaan materi, memberikan catatan revisi akademik, serta menetapkan penilaian sesuai rubrik yang berlaku.'
        : input.decreeType === 'sk_progres_bab'
          ? 'Surat Keputusan ini merupakan bukti sah bahwa seluruh BAB I–V telah diperiksa dan disetujui oleh Dosen Pembimbing serta dapat digunakan sebagai kelengkapan administrasi Ujian Tugas Akhir.'
          : 'Surat Keputusan ini merupakan bukti sah bahwa seluruh persyaratan Bimbingan Tugas Akhir telah terpenuhi sesuai ketentuan program studi yang berlaku.'
  );

  renderDiktumIntro(
    'KETIGA',
    'Keputusan ini berlaku sejak tanggal ditetapkan dan apabila di kemudian hari terdapat perubahan data akademik atau kekeliruan, akan dilakukan perbaikan sebagaimana mestinya.'
  );

  // ========================================================================
  // 5. TANGGAL PENERBITAN, TANDA TANGAN QR DIGITAL & STEMPEL RESMI FAKULTAS
  // ========================================================================
  y = ensureSpace(y, 58);
  y += 4;

  const infoCardW = 74;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginLeft, y + 2, infoCardW, 38, 1.5, 1.5, 'FD');

  doc.setFont('times', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(30, 58, 138);
  doc.text('OTENTIKASI DOKUMEN DIGITAL', marginLeft + 3.5, y + 7.5);

  doc.setFont('times', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(51, 65, 85);
  doc.text(`No. Surat : ${input.letterNumber}`, marginLeft + 3.5, y + 13, { maxWidth: infoCardW - 7 });
  doc.text(`Kode QR  : ${input.verificationCode}`, marginLeft + 3.5, y + 18, { maxWidth: infoCardW - 7 });
  doc.text(`Versi SK  : v${input.versionNumber}`, marginLeft + 3.5, y + 22.8, { maxWidth: infoCardW - 7 });
  doc.setFont('times', 'italic');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Surat Keputusan ini ditandatangani secara elektronik dengan QR Code terverifikasi dan stempel resmi Fakultas.',
    marginLeft + 3.5,
    y + 28.5,
    { maxWidth: infoCardW - 7, lineHeightFactor: 1.25 }
  );

  const sigX = marginLeft + 84;
  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Ditetapkan di', sigX, y);
  doc.text(':', sigX + 23, y);
  doc.text(input.institutionName, sigX + 26, y, { maxWidth: 54 });

  y += 4.8;
  doc.text('Pada tanggal', sigX, y);
  doc.text(':', sigX + 23, y);
  doc.text(formatIndonesianLongDate(input.issuedDate), sigX + 26, y);

  y += 5.5;
  doc.setFont('times', 'bold');
  const issuerTitleLines = doc.splitTextToSize(input.issuerTitle, 80);
  doc.text(issuerTitleLines, sigX, y);
  y += issuerTitleLines.length * 4.4 + 2.2;

  drawQrDigitalSignatureAuth(doc, {
    x: sigX,
    y,
    qrDataUrl,
    verificationCode: input.verificationCode,
    documentNumber: input.letterNumber,
    signerName: input.issuerName,
    signerTitle: input.issuerTitle,
    signerNip: input.issuerNip,
    fallbackNipLabel: 'Pejabat Akademik Berwenang',
    institutionName: input.institutionName,
    facultyName: input.facultyName,
    facultyCode,
    programName: input.programName,
    programCode,
    maxTextWidth: 80,
  });

  // ========================================================================
  // 6. OFFICIAL DIGITAL FOOTER ON ALL PAGES
  // ========================================================================
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(marginLeft, pageHeight - 15, pageWidth - marginRight, pageHeight - 15);
    doc.setFont('times', 'italic');
    doc.setFontSize(7.8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Arsip Resmi ${input.institutionName} · No. ${input.letterNumber} · Kode Verifikasi: ${input.verificationCode}`,
      marginLeft,
      pageHeight - 11
    );
    doc.text(`Halaman ${p} dari ${totalPages}`, pageWidth - marginRight, pageHeight - 11, {
      align: 'right',
    });
  }

  return doc.output('blob');
}
