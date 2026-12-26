import type { jsPDF } from 'jspdf';
import QRCode from 'qrcode';

export interface OfficialStampOptions {
  cx: number;
  cy: number;
  institutionName: string;
  facultyName?: string | null;
  facultyCode?: string | null;
  programName?: string | null;
  programCode?: string | null;
  radius?: number;
}

export interface DigitalAuthBlockOptions {
  x: number;
  y: number;
  qrDataUrl: string;
  verificationCode: string;
  documentNumber?: string;
  signerName: string;
  signerTitle: string;
  signerNip?: string | null;
  fallbackNipLabel?: string;
  institutionName: string;
  facultyName?: string | null;
  facultyCode?: string | null;
  programName?: string | null;
  programCode?: string | null;
  maxTextWidth?: number;
}

export function buildDocumentVerificationUrl(verificationCode: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://taflow.ac.id';
  return `${origin}/?verify_doc=${encodeURIComponent(verificationCode.trim())}`;
}

export async function generateQrDataUrl(verificationUrl: string): Promise<string> {
  return QRCode.toDataURL(verificationUrl, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 240,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

function cleanAcronym(text?: string | null, fallback = ''): string {
  if (!text) return fallback;
  const words = text
    .replace(/^(fakultas|program studi|prodi|jurusan)\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return fallback;
  if (words.length === 1) return words[0].slice(0, 8).toUpperCase();
  return words
    .map((w) => w[0])
    .join('')
    .slice(0, 6)
    .toUpperCase();
}

export function resolveStampLabelSet(params: {
  institutionName: string;
  facultyName?: string | null;
  facultyCode?: string | null;
  programName?: string | null;
  programCode?: string | null;
}): {
  topBanner: string;
  centerCode: string;
  centerSub: string;
  bottomBanner: string;
  stampUnitLabel: string;
} {
  const instShort =
    (params.institutionName || 'TAFLOW')
      .replace(/\s+academic$/i, '')
      .trim()
      .slice(0, 18)
      .toUpperCase() || 'TAFLOW';

  const hasSpecificProgram = Boolean(
    params.programName &&
      !/^semua\s+program\s+studi$/i.test(params.programName.trim()) &&
      !/^program\s+studi$/i.test(params.programName.trim())
  );
  const hasSpecificFaculty = Boolean(
    params.facultyName &&
      !/^semua\s+fakultas/i.test(params.facultyName.trim()) &&
      !/^fakultas\s+akademik$/i.test(params.facultyName.trim())
  );

  const facCode =
    params.facultyCode?.trim().toUpperCase() ||
    (hasSpecificFaculty ? cleanAcronym(params.facultyName, 'FAK') : '');
  const progCode =
    params.programCode?.trim().toUpperCase() ||
    (hasSpecificProgram ? cleanAcronym(params.programName, 'PRODI') : '');

  if (hasSpecificProgram && progCode) {
    const cleanProdiTitle = (params.programName || '')
      .replace(/^(S1|S2|S3|D3|D4)\s+/i, '')
      .trim()
      .toUpperCase();
    return {
      topBanner: facCode ? `${facCode} · ${instShort}`.slice(0, 22) : instShort,
      centerCode: facCode ? `${facCode} · ${progCode}`.slice(0, 11) : progCode.slice(0, 11),
      centerSub: `PRODI ${cleanProdiTitle}`.slice(0, 16),
      bottomBanner: 'TERVERIFIKASI DIGITAL',
      stampUnitLabel: facCode
        ? `${params.facultyName || facCode} / ${params.programName}`
        : params.programName || progCode,
    };
  }

  if (hasSpecificFaculty && (facCode || params.facultyName)) {
    const cleanFacTitle = (params.facultyName || '')
      .replace(/^fakultas\s+/i, '')
      .trim()
      .toUpperCase();
    return {
      topBanner: instShort,
      centerCode: (facCode || cleanAcronym(params.facultyName, 'FAK')).slice(0, 11),
      centerSub: `FAK. ${cleanFacTitle}`.slice(0, 16),
      bottomBanner: 'TERVERIFIKASI DIGITAL',
      stampUnitLabel: params.facultyName || facCode,
    };
  }

  return {
    topBanner: instShort,
    centerCode: 'TA FLOW',
    centerSub: 'AKADEMIK RESMI',
    bottomBanner: 'TERVERIFIKASI DIGITAL',
    stampUnitLabel: `${params.institutionName || 'TAFlow'} Akademik`,
  };
}

/**
 * Draws an official circular digital stamp adapted to the Faculty or Program Studi.
 * Never obscures QR modules; intended to sit cleanly beside the QR signature block.
 */
export function drawOfficialDigitalStamp(doc: jsPDF, opts: OfficialStampOptions): void {
  const r = opts.radius ?? 11.5;
  const labels = resolveStampLabelSet(opts);

  doc.saveGraphicsState();
  // Deep official academic indigo ink
  doc.setDrawColor(30, 58, 138);
  doc.setTextColor(30, 58, 138);

  doc.setLineWidth(0.55);
  doc.circle(opts.cx, opts.cy, r, 'S');

  doc.setLineWidth(0.24);
  doc.circle(opts.cx, opts.cy, r - 1.1, 'S');
  doc.circle(opts.cx, opts.cy, r * 0.61, 'S');

  doc.setFont('times', 'bold');
  doc.setFontSize(4.0);
  doc.text(labels.topBanner.slice(0, 18), opts.cx, opts.cy - r * 0.68, {
    align: 'center',
    maxWidth: r * 1.48,
  });
  doc.text('TERVERIFIKASI QR', opts.cx, opts.cy + r * 0.75, {
    align: 'center',
    maxWidth: r * 1.48,
  });

  doc.setFontSize(5.8);
  doc.text(labels.centerCode, opts.cx, opts.cy - 0.5, {
    align: 'center',
    maxWidth: r * 1.15,
  });

  doc.setFont('times', 'normal');
  doc.setFontSize(3.8);
  doc.text(labels.centerSub, opts.cx, opts.cy + 2.6, {
    align: 'center',
    maxWidth: r * 1.15,
  });

  doc.restoreGraphicsState();
}

/**
 * Renders the authentic QR digital signature + Faculty/Prodi stamp authentication block.
 * Maintains a clean quiet zone around the QR code for guaranteed scanner reliability.
 */
export function drawQrDigitalSignatureAuth(
  doc: jsPDF,
  opts: DigitalAuthBlockOptions
): number {
  const qrSize = 18.5;
  const stampR = 10.6;
  const stampCx = opts.x + stampR;
  const stampCy = opts.y + qrSize / 2;
  const qrX = opts.x + stampR * 2 + 2.6;
  const qrY = opts.y;
  const metaX = qrX + qrSize + 2.6;
  const textMaxW = opts.maxTextWidth ?? 74;

  drawOfficialDigitalStamp(doc, {
    cx: stampCx,
    cy: stampCy,
    institutionName: opts.institutionName,
    facultyName: opts.facultyName,
    facultyCode: opts.facultyCode,
    programName: opts.programName,
    programCode: opts.programCode,
    radius: stampR,
  });

  // Crisp QR frame with pure white quiet zone
  doc.saveGraphicsState();
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.28);
  doc.roundedRect(qrX - 0.8, qrY - 0.8, qrSize + 1.6, qrSize + 1.6, 1.0, 1.0, 'FD');
  doc.addImage(opts.qrDataUrl, 'PNG', qrX, qrY, qrSize, qrSize, 'qr-verify-code', 'FAST');

  const badgeMaxW = Math.max(24, opts.x + textMaxW - metaX);
  doc.setFont('times', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(30, 58, 138);
  doc.text('Ditandatangani', metaX, qrY + 4.2, { maxWidth: badgeMaxW });
  doc.text('Secara Elektronik', metaX, qrY + 7.4, { maxWidth: badgeMaxW });

  doc.setFont('times', 'normal');
  doc.setFontSize(6.0);
  doc.setTextColor(71, 85, 105);
  doc.text('Pindai QR untuk', metaX, qrY + 11.4, { maxWidth: badgeMaxW });
  doc.text('verifikasi keaslian', metaX, qrY + 14.2, { maxWidth: badgeMaxW });

  doc.setFont('courier', 'bold');
  doc.setFontSize(5.8);
  doc.setTextColor(15, 23, 42);
  doc.text(opts.verificationCode, metaX, qrY + 18.0, { maxWidth: badgeMaxW });
  doc.restoreGraphicsState();

  const nameY = opts.y + qrSize + 5.2;
  doc.setFont('times', 'bold');
  doc.setFontSize(9.6);
  doc.setTextColor(15, 23, 42);
  doc.text(opts.signerName, opts.x, nameY, { maxWidth: textMaxW });

  const nameW = Math.min(textMaxW - 2, doc.getTextWidth(opts.signerName));
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.32);
  doc.line(opts.x, nameY + 1.0, opts.x + nameW, nameY + 1.0);

  doc.setFont('times', 'normal');
  doc.setFontSize(8.4);
  doc.setTextColor(71, 85, 105);
  doc.text(
    opts.signerNip
      ? `NIP/NIDN. ${opts.signerNip}`
      : opts.fallbackNipLabel || 'Pejabat Akademik Berwenang',
    opts.x,
    nameY + 5.1,
    { maxWidth: textMaxW }
  );

  return nameY + 7.5;
}
