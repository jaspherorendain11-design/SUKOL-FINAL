import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  toDMS, haversineDistance, buildMetesAndBounds, computeClosureError,
  formatQuadrantBearing, ordinalDay, formatPhilippineDate,
} from './philippineFormatters';
import { wgs84ToPrs92 } from './coordinateConversion';

export interface PhBoundary {
  id: string;
  name: string;
  coordinates: { lat: number; lng: number }[];
  area_sqm: number;
  area_ha: number;
  perimeter_m: number;
  is_main_boundary: boolean;
  land_classification: string | null;
  notes: string | null;
  surveyor_name: string | null;
  surveyed_at: string | null;
}

export interface PhFeaturePoint {
  id: string;
  name: string;
  description: string | null;
  feature_type: string;
  latitude: number;
  longitude: number;
  notes: string | null;
}

export interface PhGCP {
  point_id: string;
  easting: number | null;
  northing: number | null;
  elevation: number | null;
  latitude: number | null;
  longitude: number | null;
  accuracy_horizontal: number | null;
  accuracy_vertical: number | null;
  monument_type: string;
}

export interface PhCadastralData {
  lot_no?: string | null;
  block_no?: string | null;
  survey_no?: string | null;
  title_no?: string | null;
  registered_owner?: string | null;
  survey_authority?: string | null;
  adjoining_owners?: { line: string; name: string; description: string }[];
  barangay?: string | null;
  municipality?: string | null;
  province?: string | null;
  island?: string | null;
  land_classification?: string | null;
}

export interface PhReportOptions {
  projectName: string;
  projectLocation?: string;
  surveyDate?: string;
  barangay?: string | null;
  municipality?: string | null;
  province?: string | null;
  island?: string | null;
  surveyorName?: string | null;
  surveyorLicenseNo?: string | null;
  surveyorAddress?: string;
  surveyorPTRNo?: string;
  surveyorTIN?: string;
  lotNo?: string | null;
  blockNo?: string | null;
  surveyNo?: string | null;
  titleNo?: string | null;
  surveyAuthority?: string | null;
  gcpReference?: string;
  surveyMethod?: string;
  equipment?: string;
  boundaries: PhBoundary[];
  featurePoints?: PhFeaturePoint[];
  gcps?: PhGCP[];
  mapImageDataUrl?: string;
  tdMapImageDataUrl?: string;
  cadastral?: PhCadastralData;
  qualityTier?: string | null;
  accuracyEstimate?: number | null;
  imageCount?: number | null;
}

export type SurveyBoundaryForPdf = PhBoundary;
export type SurveyFeaturePointForPdf = PhFeaturePoint;
export type GCPForPdf = PhGCP;
export type CadastralForPdf = PhCadastralData;

export interface PhilippineSurveyReturnOptions {
  projectName: string;
  projectLocation?: string;
  surveyorName?: string;
  surveyorLicenseNo?: string;
  surveyDate?: string;
  boundaries: SurveyBoundaryForPdf[];
  featurePoints?: SurveyFeaturePointForPdf[];
  gcps?: GCPForPdf[];
  cadastral?: CadastralForPdf;
  cadastralRecords?: CadastralForPdf[];
  mapImageDataUrl?: string;
  orthophotoImageDataUrl?: string;
  imageCount?: number | null;
}

interface DocWithAutoTable extends jsPDF {
  lastAutoTable: { finalY: number };
}

const NAVY: [number, number, number] = [10, 30, 68];
const BLUE: [number, number, number] = [30, 58, 138];
const LIGHT_BLUE: [number, number, number] = [219, 234, 254];
const RED: [number, number, number] = [185, 28, 28];
const LIGHT_RED: [number, number, number] = [254, 242, 242];
const WHITE: [number, number, number] = [255, 255, 255];
const LIGHT_GRAY: [number, number, number] = [248, 250, 252];
const MID_GRAY: [number, number, number] = [226, 232, 240];
const DARK: [number, number, number] = [15, 23, 42];
const MUTED: [number, number, number] = [100, 116, 139];
const GREEN: [number, number, number] = [22, 101, 52];
const LIGHT_GREEN: [number, number, number] = [240, 253, 244];

function addHeader(doc: jsPDF, title: string, subtitle: string, y = 16) {
  const pw = doc.internal.pageSize.getWidth();
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pw, 28, 'F');
  doc.setFontSize(7);
  doc.setTextColor(...WHITE);
  doc.setFont('helvetica', 'normal');
  doc.text('SUKOL — Spatial UAV-based Kontrol for Observation and Land Measurement', 14, 9);
  doc.text('UAV Photogrammetric Survey System', 14, 14);
  doc.text('SUKOL WEB APPLICATION', 14, 19);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(title, pw - 14, 12, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(subtitle, pw - 14, 19, { align: 'right' });
  doc.setTextColor(...DARK);
  return 34;
}

function addSectionTitle(doc: jsPDF, text: string, y: number): number {
  const pw = doc.internal.pageSize.getWidth();
  doc.setFillColor(...BLUE);
  doc.rect(14, y, pw - 28, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...WHITE);
  doc.text(text.toUpperCase(), 16, y + 5);
  doc.setTextColor(...DARK);
  return y + 10;
}

function addKVRow(doc: jsPDF, label: string, value: string, x: number, y: number, w = 180): number {
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text(label + ':', x, y);
  doc.setTextColor(...DARK);
  doc.text(value || '—', x + 52, y);
  return y + 5.5;
}


export async function generatePhilippineSurveyReturn(opts: PhilippineSurveyReturnOptions): Promise<void> {
  const {
    projectName, projectLocation, surveyorName, surveyorLicenseNo,
    surveyDate, boundaries, featurePoints = [], gcps = [], cadastral,
    mapImageDataUrl, orthophotoImageDataUrl,
  } = opts;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as DocWithAutoTable;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const mL = 15;
  const mR = 15;
  const cW = pageW - mL - mR;

  const mainBoundary = boundaries.find(b => b.is_main_boundary) || boundaries[0];
  const totalAreaSqm = boundaries.reduce((s, b) => s + b.area_sqm, 0);
  const totalAreaHa = totalAreaSqm / 10000;
  const coords = mainBoundary?.coordinates || [];

  const surveyDateObj = surveyDate
    ? new Date(surveyDate)
    : mainBoundary?.surveyed_at
    ? new Date(mainBoundary.surveyed_at)
    : new Date();

  const formattedDate = surveyDateObj.toLocaleDateString('en-PH', {
    year: 'numeric', month: 'long', day: 'numeric'
  });

  const dayOrdFn = (d: number) => {
    if (d >= 11 && d <= 13) return `${d}th`;
    const s = ['th','st','nd','rd'];
    const v = d % 100;
    return d + (s[(v-20)%10] || s[v] || s[0]);
  };

  const toDMSLocal = (val: number, isLat: boolean): string => {
    const dir = isLat ? (val >= 0 ? 'N' : 'S') : (val >= 0 ? 'E' : 'W');
    const abs = Math.abs(val);
    const d = Math.floor(abs);
    const mFull = (abs - d) * 60;
    const m = Math.floor(mFull);
    const sec = ((mFull - m) * 60).toFixed(2);
    return `${d}°${m.toString().padStart(2,'0')}'${sec.padStart(5,'0')}"${dir}`;
  };

  const haversineLocal = (a: {lat:number;lng:number}, b: {lat:number;lng:number}): number => {
    const R = 6371000;
    const lat1 = a.lat * Math.PI / 180;
    const lat2 = b.lat * Math.PI / 180;
    const dLat = lat2 - lat1;
    const dLng = (b.lng - a.lng) * Math.PI / 180;
    const h = Math.sin(dLat/2)**2 + Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLng/2)**2;
    return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1-h));
  };

  const getBearingLocal = (a: {lat:number;lng:number}, b: {lat:number;lng:number}): string => {
    const lat1 = a.lat * Math.PI / 180;
    const lat2 = b.lat * Math.PI / 180;
    const dLng = (b.lng - a.lng) * Math.PI / 180;
    const y2 = Math.sin(dLng) * Math.cos(lat2);
    const x2 = Math.cos(lat1)*Math.sin(lat2) - Math.sin(lat1)*Math.cos(lat2)*Math.cos(dLng);
    const deg = (Math.atan2(y2, x2) * 180 / Math.PI + 360) % 360;
    const ns = (deg <= 90 || deg >= 270) ? 'N' : 'S';
    const ew = deg <= 180 ? 'E' : 'W';
    let angle = deg;
    if (ns==='N'&&ew==='E') angle=deg;
    else if (ns==='S'&&ew==='E') angle=180-deg;
    else if (ns==='S'&&ew==='W') angle=deg-180;
    else angle=360-deg;
    angle = Math.abs(angle);
    const dd = Math.floor(angle);
    const mFull2 = (angle-dd)*60;
    const mm = Math.floor(mFull2);
    const ss = Math.round((mFull2-mm)*60);
    return `${ns}${dd}°${mm.toString().padStart(2,'0')}'${ss.toString().padStart(2,'0')}"${ew}`;
  };

  const WHITE_C: [number,number,number] = [255,255,255];
  const DARKBLUE_C: [number,number,number] = [30,58,95];
  const MIDBLUE_C: [number,number,number] = [37,99,235];
  const LIGHTBLUE_C: [number,number,number] = [239,246,255];
  const RED_C: [number,number,number] = [185,28,28];
  const LIGHTGRAY_C: [number,number,number] = [248,250,252];
  const BORDER_C: [number,number,number] = [203,213,225];
  const DARK_C: [number,number,number] = [15,23,42];
  const MUTED_C: [number,number,number] = [100,116,139];

  const drawPageHeader = (title: string, pNum: number) => {
    doc.setFillColor(...DARKBLUE_C);
    doc.rect(0, 0, pageW, 20, 'F');
    doc.setFillColor(...MIDBLUE_C);
    doc.rect(0, 18, pageW, 2, 'F');
    doc.setFontSize(7);
    doc.setTextColor(...WHITE_C);
    doc.setFont('helvetica', 'bold');
    doc.text('SUKOL — Spatial UAV-based Kontrol for Observation and Land Measurement', mL, 8);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.text(`SURVEY RETURNS — ${projectName.toUpperCase()}`, mL, 13);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text(title, pageW/2, 13, { align: 'center' });
    doc.setFontSize(7);
    doc.setFont('helvetica', 'normal');
    doc.text(`Page ${pNum}`, pageW - mR, 13, { align: 'right' });
  };

  const drawSectionTitle = (text: string, sy: number): number => {
    doc.setFillColor(...DARKBLUE_C);
    doc.rect(mL, sy, cW, 7, 'F');
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...WHITE_C);
    doc.text(text, mL + 3, sy + 5);
    return sy + 10;
  };

  let pageNum = 1;

  // ══════════════════════════════════════════════════════════════
  // PAGE 1 — COVER PAGE
  // ══════════════════════════════════════════════════════════════

  doc.setFillColor(...DARKBLUE_C);
  doc.rect(0, 0, pageW, 52, 'F');
  doc.setFillColor(...MIDBLUE_C);
  doc.rect(0, 50, pageW, 2, 'F');

  const logoCanvas = document.createElement('canvas');
  logoCanvas.width = 300;
  logoCanvas.height = 300;
  const lctx = logoCanvas.getContext('2d');
  if (lctx) {
    // Transparent background - no fill, no border

    // Draw MapPin using SVG path only
    const svgString = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 24 24" fill="none" stroke="#00D4FF" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>`;
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml' });
    const svgUrl = URL.createObjectURL(svgBlob);
    
    await new Promise<void>((resolve) => {
      const svgImg = new Image();
      svgImg.onload = () => {
        lctx.drawImage(svgImg, 0, 0, 300, 300);
        URL.revokeObjectURL(svgUrl);
        resolve();
      };
      svgImg.onerror = () => resolve();
      svgImg.src = svgUrl;
    });
  }

  const logoDataUrl = logoCanvas.toDataURL('image/png');
  doc.addImage(logoDataUrl, 'PNG', pageW/2 - 10, 8, 20, 20);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(147, 197, 253);
  doc.text('SUKOL WEB APPLICATION', pageW/2, 38, { align: 'center' });
  doc.text('Spatial UAV-based Kontrol for Observation and Land Measurement', pageW/2, 43, { align: 'center' });
  doc.text('UAV Photogrammetric Survey System', pageW/2, 48, { align: 'center' });

  let y = 62;

  doc.setFillColor(...LIGHTBLUE_C);
  doc.roundedRect(mL, y, cW, 28, 3, 3, 'F');
  doc.setDrawColor(...MIDBLUE_C);
  doc.setLineWidth(0.5);
  doc.roundedRect(mL, y, cW, 28, 3, 3, 'S');

  doc.setFontSize(18);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...DARKBLUE_C);
  doc.text('SURVEY RETURNS', pageW/2, y+12, { align: 'center' });

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...MIDBLUE_C);
  doc.text(projectName.toUpperCase(), pageW/2, y+20, { align: 'center' });

  doc.setFontSize(8);
  doc.setTextColor(...MUTED_C);
  doc.text(projectLocation || '', pageW/2, y+26, { align: 'center' });

  y += 36;

  // STEP 1 — Location info box
  doc.setFillColor(...LIGHTGRAY_C);
  doc.roundedRect(mL, y, cW, 12, 2, 2, 'F');
  doc.setDrawColor(...BORDER_C);
  doc.setLineWidth(0.3);
  doc.roundedRect(mL, y, cW, 12, 2, 2, 'S');
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...MUTED_C);
  const locationStr = [
    cadastral?.barangay,
    cadastral?.municipality,
    cadastral?.province,
    cadastral?.island || 'Visayas',
  ].filter(Boolean).join(', ') || projectLocation || '___________';
  doc.text('Survey Location:', mL + 4, y + 5);
  doc.setTextColor(...DARK_C);
  doc.setFont('helvetica', 'bold');
  doc.text(locationStr, mL + 4, y + 10);
  y += 16;

  // STEP 2 — Main statistics grid (4 columns)
  const mainStats = [
    { label: 'TOTAL PARCELS', value: String(boundaries.length) },
    { label: 'TOTAL AREA (sq.m.)', value: totalAreaSqm.toFixed(2) },
    { label: 'TOTAL AREA (ha)', value: totalAreaHa.toFixed(4) },
    { label: 'PERIMETER (m)', value: mainBoundary ? mainBoundary.perimeter_m.toFixed(2) : '—' },
  ];

  doc.setFillColor(...DARKBLUE_C);
  doc.roundedRect(mL, y, cW, 22, 2, 2, 'F');
  mainStats.forEach((s, i) => {
    const cx = mL + (i * cW / 4) + cW / 8;
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...WHITE_C);
    doc.text(s.value, cx, y + 11, { align: 'center' });
    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(147, 197, 253);
    doc.text(s.label, cx, y + 18, { align: 'center' });
    if (i < 3) {
      doc.setDrawColor(255, 255, 255);
      doc.setLineWidth(0.2);
      doc.line(mL + (i + 1) * cW / 4, y + 4, mL + (i + 1) * cW / 4, y + 18);
    }
  });
  y += 26;

  // STEP 3 — Survey details grid (2 columns × 3 rows)
  const surveyStats: [string, string][][] = [
    [
      ['Survey Date', formattedDate],
      ['Survey Method', 'UAV Photogrammetry'],
    ],
    [
      ['Processing Software', 'WebODM (OpenDroneMap)'],
      ['Coordinate System', 'WGS84 / PRS92'],
    ],
    [
      ['GCP Count', opts.gcps && opts.gcps.length > 0 ? `${opts.gcps.length} Ground Control Points` : 'No GCPs used'],
      ['Image Processing', opts.imageCount ? `${opts.imageCount} images processed` : 'UAV photogrammetric survey'],
    ],
  ];

  doc.setFillColor(...LIGHTGRAY_C);
  doc.roundedRect(mL, y, cW, surveyStats.length * 12 + 6, 2, 2, 'F');
  doc.setDrawColor(...BORDER_C);
  doc.setLineWidth(0.3);
  doc.roundedRect(mL, y, cW, surveyStats.length * 12 + 6, 2, 2, 'S');

  y += 4;
  const halfW2 = cW / 2;
  surveyStats.forEach((row) => {
    row.forEach((cell, ci) => {
      const cx2 = mL + ci * halfW2 + 3;
      doc.setFontSize(7);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...MUTED_C);
      doc.text(cell[0].toUpperCase(), cx2, y + 3.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...DARK_C);
      doc.text(cell[1], cx2, y + 8.5);
    });
    y += 12;
    doc.setDrawColor(...BORDER_C);
    doc.setLineWidth(0.2);
    doc.line(mL + 2, y, mL + cW - 2, y);
  });
  y += 8;

  // STEP 4 — All parcels quick overview table
  doc.setFillColor(...DARKBLUE_C);
  doc.roundedRect(mL, y, cW, 7, 1, 1, 'F');
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...WHITE_C);
  doc.text('PARCELS OVERVIEW', mL + 3, y + 5);
  y += 9;

  autoTable(doc as unknown as jsPDF, {
    startY: y,
    head: [['Lot No.', 'Registered Owner', 'Area (sq.m.)', 'Area (ha)', 'Perimeter (m)', 'Corners']],
    body: boundaries.map((b, i) => {
      const lotNo = b.name.replace(/lot\s*/i, '').trim();
      const bCad = opts.cadastralRecords?.find(c => c.lot_no === lotNo)
        || (i === 0 ? cadastral : null);
      return [
        `Lot ${lotNo}`,
        bCad?.registered_owner || '___________',
        b.area_sqm.toFixed(2),
        b.area_ha.toFixed(4),
        b.perimeter_m.toFixed(2),
        String(b.coordinates.length),
      ];
    }),
    foot: [[
      { content: 'TOTAL', colSpan: 2, styles: { fontStyle: 'bold', fillColor: DARKBLUE_C, textColor: WHITE_C, halign: 'right' } },
      { content: totalAreaSqm.toFixed(2), styles: { fontStyle: 'bold', fillColor: DARKBLUE_C, textColor: WHITE_C } },
      { content: totalAreaHa.toFixed(4), styles: { fontStyle: 'bold', fillColor: DARKBLUE_C, textColor: WHITE_C } },
      { content: '—', styles: { fontStyle: 'bold', fillColor: DARKBLUE_C, textColor: WHITE_C } },
      { content: '—', styles: { fontStyle: 'bold', fillColor: DARKBLUE_C, textColor: WHITE_C } },
    ]],
    showFoot: 'lastPage',
    theme: 'grid',
    headStyles: { fillColor: DARKBLUE_C, textColor: WHITE_C, fontSize: 7, fontStyle: 'bold', halign: 'center' },
    bodyStyles: { fontSize: 7.5, textColor: DARK_C },
    alternateRowStyles: { fillColor: LIGHTGRAY_C },
    columnStyles: {
      0: { halign: 'center', cellWidth: 18 },
      1: { cellWidth: 55 },
      2: { halign: 'right', cellWidth: 28 },
      3: { halign: 'right', cellWidth: 22 },
      4: { halign: 'right', cellWidth: 25 },
      5: { halign: 'center', cellWidth: 15 },
    },
    margin: { left: mL, right: mR },
  });

  y = doc.lastAutoTable.finalY + 8;

  doc.setFillColor(...LIGHTGRAY_C);
  doc.roundedRect(mL, y, cW, 34, 2, 2, 'F');
  doc.setDrawColor(...BORDER_C);
  doc.setLineWidth(0.3);
  doc.roundedRect(mL, y, cW, 34, 2, 2, 'S');

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...DARKBLUE_C);
  doc.text('PREPARED BY:', mL + 3, y + 7);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(...DARK_C);
  doc.text(surveyorName || '__________________________', mL + 3, y + 15);
  doc.setFontSize(8);
  doc.setTextColor(...MUTED_C);
  doc.text('Survey Researcher', mL + 3, y + 21);
  doc.text(`PRC License No. ${surveyorLicenseNo || 'GE-_______'}`, mL + 3, y + 27);
  doc.text(`Date: ${formattedDate}`, mL + 3, y + 32);

  doc.setDrawColor(...DARKBLUE_C);
  doc.setLineWidth(0.5);
  doc.roundedRect(pageW/2 + 10, y + 2, 75, 30, 2, 2, 'S');
  doc.setFontSize(7);
  doc.setTextColor(...MUTED_C);
  doc.text('VERIFIED / APPROVED BY:', pageW/2 + 14, y + 9);
  doc.line(pageW/2 + 14, y + 24, pageW - mR - 2, y + 24);
  doc.text('SUKOL — UAV Survey System', pageW/2 + 14, y + 29);

  doc.setFontSize(6.5);
  doc.setTextColor(...MUTED_C);
  doc.setFont('helvetica', 'italic');
  doc.text(
    `Generated by SUKOL — Spatial UAV-based Kontrol for Observation and Land Measurement | ${formattedDate}`,
    pageW/2, pageH - 8, { align: 'center' }
  );

  // ══════════════════════════════════════════════════════════════
  // PAGE 2 — ORTHOPHOTO MAP
  // ══════════════════════════════════════════════════════════════
  pageNum++;
  doc.addPage();
  drawPageHeader('ORTHOPHOTO MAP', pageNum);

  const imgY = 26;
  const imgH = 140;
  const imgW = cW;

  if (orthophotoImageDataUrl || mapImageDataUrl) {
    const imgData = orthophotoImageDataUrl || mapImageDataUrl!;
    const imgFormat = imgData.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
    doc.addImage(
      imgData,
      imgFormat,
      mL, imgY, imgW, imgH,
      undefined,
      'FAST'
    );
  } else {
    doc.setFillColor(30, 41, 59);
    doc.rect(mL, imgY, imgW, imgH, 'F');
    doc.setFontSize(10);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text('Map screenshot not available', pageW / 2, imgY + imgH / 2 - 4, { align: 'center' });
    doc.setFontSize(8);
    doc.text('Open Survey Editor to load the map before generating PDF', pageW / 2, imgY + imgH / 2 + 4, { align: 'center' });
  }

  // Border around image box
  doc.setDrawColor(...BORDER_C);
  doc.setLineWidth(0.3);
  doc.rect(mL, imgY, imgW, imgH, 'S');

  y = imgY + imgH + 6;

  y = drawSectionTitle('MAP INFORMATION & LEGEND', y);

  const mapInfoRows: [string, string][] = [
    ['Project Name', projectName],
    ['Location', projectLocation || `${cadastral?.barangay || ''}, ${cadastral?.municipality || ''}, ${cadastral?.province || ''}`],
    ['Coordinate Reference System', 'WGS84 — Geographic (EPSG:4326)'],
    ['Philippine Coordinate System', 'PRS92 — Philippine Transverse Mercator (PTM)'],
    ['Survey Method', 'UAV Photogrammetry / Orthophoto Digitizing'],
    ['Total Area', `${totalAreaSqm.toFixed(2)} sq.m. / ${totalAreaHa.toFixed(4)} ha`],
    ['Number of Parcels', String(boundaries.length)],
    ['Main Boundary Perimeter', mainBoundary ? `${mainBoundary.perimeter_m.toFixed(2)} m` : '—'],
  ];

  autoTable(doc as unknown as jsPDF, {
    startY: y,
    body: mapInfoRows,
    theme: 'plain',
    styles: { fontSize: 8, cellPadding: 2 },
    columnStyles: {
      0: { fontStyle: 'bold', textColor: DARK_C, cellWidth: 65, fillColor: LIGHTGRAY_C },
      1: { textColor: DARK_C },
    },
    margin: { left: mL, right: mR },
  });

  // ══════════════════════════════════════════════════════════════
  // PAGE 3 — TECHNICAL DESCRIPTION MAP
  // ══════════════════════════════════════════════════════════════
  pageNum++;
  doc.addPage('a3');
  const a3W = 297;
  const a3H = 420;
  const a3mL = 15;
  const a3mR = 15;
  const a3cW = a3W - a3mL - a3mR;

  // A3 Page Header
  doc.setFillColor(...DARKBLUE_C);
  doc.rect(0, 0, a3W, 20, 'F');
  doc.setFillColor(...MIDBLUE_C);
  doc.rect(0, 18, a3W, 2, 'F');
  doc.setFontSize(7);
  doc.setTextColor(...WHITE_C);
  doc.setFont('helvetica', 'bold');
  doc.text('SUKOL — Spatial UAV-based Kontrol for Observation and Land Measurement', a3mL, 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.text(`SURVEY RETURNS — ${projectName.toUpperCase()}`, a3mL, 13);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('TECHNICAL DESCRIPTION MAP', a3W/2, 13, { align: 'center' });
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.text(`Page ${pageNum}`, a3W - a3mR, 13, { align: 'right' });

  let y3 = 26;

  const sketchH = 260;
  const sketchW = a3cW;
  const sketchX = a3mL;
  const sketchY = y3;

  doc.setFillColor(255, 255, 255);
  doc.rect(sketchX, sketchY, sketchW, sketchH, 'F');
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(1.5);
  doc.rect(sketchX, sketchY, sketchW, sketchH, 'S');
  doc.setLineWidth(0.4);
  doc.rect(sketchX + 3, sketchY + 3, sketchW - 6, sketchH - 6, 'S');

  if (coords.length >= 3) {
      // Use ALL boundary coordinates for bounds
      const allBoundaryCoords = boundaries.flatMap(b => b.coordinates);
      const fallbackCoords = allBoundaryCoords.length > 0 ? allBoundaryCoords : coords;

      const lats = fallbackCoords.map(c => c.lat);
      const lngs = fallbackCoords.map(c => c.lng);
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);
      const minLng = Math.min(...lngs);
      const maxLng = Math.max(...lngs); 

      const latSpread = maxLat - minLat || 0.001;
      const lngSpread = maxLng - minLng || 0.001;

      // Add 15% padding around all boundaries
      const padL = latSpread * 0.25;
      const padG = lngSpread * 0.25;

      // Available drawing area inside the sketch box
      const drawX = sketchX + 25;
      const drawY = sketchY + 22;
      const drawW = sketchW - 50;
      const drawH = sketchH - 45;

      const toXY3 = (lat: number, lng: number): [number, number] => {
        const px = drawX + ((lng - (minLng - padG)) / ((maxLng + padG) - (minLng - padG))) * drawW;
        const py = drawY + drawH - ((lat - (minLat - padL)) / ((maxLat + padL) - (minLat - padL))) * drawH;
        return [px, py];
      };

      // ── DRAW ALL LINES FIRST (before any dots) ──────────────
      for (const boundary of boundaries) {
        if (boundary.coordinates.length < 3) continue;
        const bc = boundary.coordinates;
        doc.setDrawColor(0, 0, 0);
        doc.setLineWidth(boundary.is_main_boundary ? 0.7 : 0.5);
        for (let i = 0; i < bc.length; i++) {
          const [x1, y1] = toXY3(bc[i].lat, bc[i].lng);
          const [x2, y2] = toXY3(bc[(i + 1) % bc.length].lat, bc[(i + 1) % bc.length].lng);
          doc.line(x1, y1, x2, y2);
        }
      }

      // ── COLLECT UNIQUE CORNER POINTS ────────────────────────
      const mapCx = sketchX + sketchW / 2;
      const mapCy = sketchY + sketchH / 2;

      const uniquePoints = new Map<string, {
        x: number; y: number;
        labels: Array<{ num: number; boundaryIdx: number }>;
      }>();

      boundaries.forEach((boundary, bi) => {
        if (boundary.coordinates.length < 3) return;
        boundary.coordinates.forEach((c, i) => {
          const [px, py] = toXY3(c.lat, c.lng);
          const key = `${Math.round(px * 3)},${Math.round(py * 3)}`;
          if (!uniquePoints.has(key)) {
            uniquePoints.set(key, { x: px, y: py, labels: [] });
          }
          uniquePoints.get(key)!.labels.push({ num: i + 1, boundaryIdx: bi });
        });
      });

      // ── DRAW DOTS ON TOP OF LINES ────────────────────────────
      uniquePoints.forEach(({ x: px, y: py, labels }) => {
        // Draw solid black dot
        doc.setFillColor(0, 0, 0);
        doc.circle(px, py, 1.5, 'F');

        doc.setFontSize(7);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 0, 0);

        const seen = new Set<number>();
        const uniqueNums = labels.filter(l => {
          if (seen.has(l.num)) return false;
          seen.add(l.num);
          return true;
        });

        uniqueNums.forEach((l) => {
          const boundary = boundaries[l.boundaryIdx];
          if (!boundary) return;
          const bc = boundary.coordinates;
          const ptIdx = l.num - 1;

          // Get previous and next points for this corner
          const prev = bc[(ptIdx - 1 + bc.length) % bc.length];
          const curr = bc[ptIdx];
          const next = bc[(ptIdx + 1) % bc.length];

          // Compute average direction away from this corner
          const [cx, cy] = toXY3(curr.lat, curr.lng);
          const [prevX, prevY] = toXY3(prev.lat, prev.lng);
          const [nextX, nextY] = toXY3(next.lat, next.lng);

          // Vector from corner to midpoint of prev and next
          const midX = (prevX + nextX) / 2;
          const midY = (prevY + nextY) / 2;
          let dx = cx - midX;
          let dy = cy - midY;
          const len = Math.sqrt(dx * dx + dy * dy) || 1;
          dx = dx / len;
          dy = dy / len;

          // Place number 6mm away from dot in the outward direction
          const offset = 6;
          const tx = px + dx * offset;
          const ty = py + dy * offset;

          doc.text(String(l.num), tx, ty, { align: 'center' });
        });
      });

      // ── LOT LABELS IN CENTER OF EACH BOUNDARY ───────────────
      for (const boundary of boundaries) {
        if (boundary.coordinates.length < 3) continue;
        const bc = boundary.coordinates;
        const cLng = bc.reduce((s, c) => s + c.lng, 0) / bc.length;
        const cLat = bc.reduce((s, c) => s + c.lat, 0) / bc.length;
        const [blx, bly] = toXY3(cLat, cLng);

        // Smart cadastral matching:
        // 1. Match by lot_no contained in boundary name (most reliable)
        // 2. Match by index order as fallback
        // 3. Use main cadastral for main boundary
        const boundaryIdx = boundaries.indexOf(boundary);
        const cadastralList = opts.cadastralRecords || (cadastral ? [cadastral] : []);

        let matchedCadastral: CadastralForPdf | null = null;

        // Try name-based matching first
        if (cadastralList.length > 0) {
          matchedCadastral = cadastralList.find(c =>
            c.lot_no && boundary.name.toLowerCase().includes(c.lot_no.toLowerCase())
          ) || null;
        }

        // Fallback: index matching
        if (!matchedCadastral && cadastralList.length > boundaryIdx) {
          matchedCadastral = cadastralList[boundaryIdx];
        }

        // Final fallback: use main cadastral for main boundary
        if (!matchedCadastral && boundary.is_main_boundary) {
          matchedCadastral = cadastral || null;
        }

        const lotLabel = matchedCadastral?.lot_no
          ? `LOT ${matchedCadastral.lot_no}`
          : boundary.name.toUpperCase();

        doc.setFontSize(boundary.is_main_boundary ? 9 : 7.5);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 0, 0);
        doc.text(lotLabel, blx, bly - 2, { align: 'center' });

        const areaStr = `A = ${boundary.area_sqm.toFixed(2)} SQ. M.`;
        doc.setFontSize(7);
        doc.setFont('helvetica', 'normal');
        doc.text(areaStr, blx, bly + 5, { align: 'center' });

        if (matchedCadastral?.registered_owner) {
          doc.setFontSize(6.5);
          doc.text(matchedCadastral.registered_owner.toUpperCase(), blx, bly + 11, { align: 'center' });
        }
      }

    // ── STEP 5: Adjoining owners outside boundary ─────────────
    if (cadastral?.adjoining_owners && cadastral.adjoining_owners.length > 0) {
      const labeledAdjEdges = new Set<string>();
      cadastral.adjoining_owners.forEach((ao) => {
        const lineIdx = parseInt(ao.line.split('-')[0]) - 1;
        if (lineIdx >= 0 && lineIdx < coords.length) {
          const c1 = coords[lineIdx];
          const c2 = coords[(lineIdx + 1) % coords.length];
          const [ax1, ay1] = toXY3(c1.lat, c1.lng);
          const [ax2, ay2] = toXY3(c2.lat, c2.lng);
          const edgeKey2 = [`${Math.round(ax1)},${Math.round(ay1)}`, `${Math.round(ax2)},${Math.round(ay2)}`].sort().join('|');
          if (labeledAdjEdges.has(edgeKey2)) return;
          labeledAdjEdges.add(edgeKey2);

          const midLat = (c1.lat + c2.lat) / 2;
          const midLng = (c1.lng + c2.lng) / 2;
          const [amx, amy] = toXY3(midLat, midLng);
          const ddx = ax2 - ax1;
          const ddy = ay2 - ay1;
          const llen = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
          // Push outward from map center
          const outDir = amx < mapCx ? -1 : 1;
          const outDirY = amy < mapCy ? -1 : 1;
          const ox = (-ddy / llen) * 16 * outDir;
          const oy = (ddx / llen) * 16 * outDirY;

          doc.setFontSize(5.5);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(0, 0, 0);
          doc.text(ao.name, amx + ox, amy + oy - 2, { align: 'center' });
          if (ao.description) {
            doc.setFontSize(5);
            doc.text(ao.description, amx + ox, amy + oy + 2.5, { align: 'center' });
          }
        }
      });
    }

    // North arrow - top right
    const naX = sketchX + sketchW - 18;
    const naY = sketchY + 26;
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.8);
    doc.line(naX, naY + 10, naX, naY - 10);
    doc.setFillColor(0, 0, 0);
    doc.triangle(naX - 3, naY - 2, naX + 3, naY - 2, naX, naY - 11, 'F');
    doc.setFillColor(255, 255, 255);
    doc.triangle(naX - 3, naY + 2, naX + 3, naY + 2, naX, naY + 11, 'F');
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.4);
    doc.triangle(naX - 3, naY + 2, naX + 3, naY + 2, naX, naY + 11, 'S');
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text('N', naX, naY - 13, { align: 'center' });

    // Scale bar - bottom left
    const sbX = sketchX + 10;
    const sbY = sketchY + sketchH - 18;
    doc.setFontSize(6);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 0, 0);
    doc.text('SCALE 1:2000', sbX, sbY - 3);
    doc.setLineWidth(0.5);
    doc.setFillColor(0, 0, 0);
    doc.rect(sbX, sbY, 15, 3, 'F');
    doc.setFillColor(255, 255, 255);
    doc.rect(sbX + 15, sbY, 15, 3, 'F');
    doc.setDrawColor(0, 0, 0);
    doc.rect(sbX, sbY, 30, 3, 'S');
    doc.setFontSize(5);
    doc.text('0', sbX - 1, sbY + 7);
    doc.text('10', sbX + 12, sbY + 7);
    doc.text('20 m', sbX + 27, sbY + 7);

    // Bearings note - bottom right of sketch
    doc.setFontSize(6);
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(0, 0, 0);
    doc.text('BEARINGS: GRID', sketchX + sketchW - 8, sketchY + sketchH - 8, { align: 'right' });
    doc.text('CONTAINING AN AREA OF ' + totalAreaSqm.toFixed(2) + ' SQ.M.', sketchX + sketchW/2, sketchY + sketchH - 8, { align: 'center' });
  }

  y3 += sketchH + 4;

  // TITLE BLOCK - bottom section like real cadastral sketch map
  const tbY = y3;
  const tbH = 65;
  doc.setFillColor(255, 255, 255);
  doc.rect(a3mL, tbY, a3cW, tbH, 'F');
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.8);
  doc.rect(a3mL, tbY, a3cW, tbH, 'S');

  // Three column dividers
  const col1W = a3cW * 0.38;
  const col2W = a3cW * 0.30;
  const col3W = a3cW * 0.32;
  const div1X = a3mL + col1W;
  const div2X = div1X + col2W;

  doc.setLineWidth(0.4);
  doc.line(div1X, tbY, div1X, tbY + tbH);
  doc.line(div2X, tbY, div2X, tbY + tbH);

  // COLUMN 1 - Certification
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(0, 0, 0);
  doc.text('C E R T I F I C A T I O N', a3mL + col1W/2, tbY + 8, { align: 'center' });
  doc.setFont('times', 'italic');
  doc.setFontSize(7);
  const certTxt = `I hereby certify that the dimension and area of the subject is true and correct based on records. This is issued thru the request of the above-named claimant for reference purposes only.`;
  const certLns = doc.splitTextToSize(certTxt, col1W - 8);
  doc.text(certLns, a3mL + 4, tbY + 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text('Certified Correct:', a3mL + 4, tbY + 40);
  doc.setLineWidth(0.3);
  doc.line(a3mL + 4, tbY + 55, div1X - 4, tbY + 55);
  doc.setFontSize(6.5);
  doc.text(surveyorName || '____________________', a3mL + col1W/2, tbY + 59, { align: 'center' });
  doc.text(`PRC Lic. No. ${surveyorLicenseNo || 'GE-_______'}`, a3mL + col1W/2, tbY + 63, { align: 'center' });

  // COLUMN 2 - Location details
  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(0, 0, 0);
  doc.text('CONTAINING AN AREA OF', div1X + col2W/2, tbY + 8, { align: 'center' });
  doc.setFontSize(9);
  doc.text(`${totalAreaSqm.toFixed(2)} Sq.m.`, div1X + col2W/2, tbY + 15, { align: 'center' });
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  const locData2 = [
    ['ISLAND OF:', cadastral?.island || '___________'],
    ['PROVINCE OF:', cadastral?.province || '___________'],
    ['CITY/MUN. OF:', cadastral?.municipality || '___________'],
    ['BARANGAY OF:', cadastral?.barangay || '___________'],
  ];
  doc.text('SITUATED IN THE', div1X + col2W/2, tbY + 22, { align: 'center' });
  locData2.forEach((row, i) => {
    doc.setFont('helvetica', 'bold');
    doc.text(row[0], div1X + 4, tbY + 30 + i * 7);
    doc.setFont('helvetica', 'normal');
    doc.text(row[1].toUpperCase(), div1X + 30, tbY + 30 + i * 7);
  });
  doc.setFontSize(6);
  doc.setFont('helvetica', 'bold');
  doc.text(`BEARINGS: GRID`, div1X + 4, tbY + 58);
  doc.text(`SCALE: 1:2000`, div1X + 4, tbY + 63);

  // COLUMN 3 - Title (Lot number, owner, SUKOL branding)
  const col3X = div2X;
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(0, 0, 0);
  const lotTitleText = cadastral?.lot_no 
    ? `LOT ${cadastral.lot_no}` 
    : `LOT ___________`;
  doc.text(lotTitleText, col3X + col3W/2, tbY + 12, { align: 'center' });
  if (cadastral?.survey_no) {
    doc.setFontSize(7);
    doc.setFont('helvetica', 'normal');
    doc.text(cadastral.survey_no, col3X + col3W/2, tbY + 18, { align: 'center' });
  }
  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.text('OF', col3X + col3W/2, tbY + 20, { align: 'center' });
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  const ownerName = (cadastral?.registered_owner || '____________________').toUpperCase();
  doc.text(ownerName, col3X + col3W/2, tbY + 27, { align: 'center' });
  doc.setFontSize(6.5);
  doc.setFont('helvetica', 'normal');
  doc.text('AS PREPARED FOR', col3X + col3W/2, tbY + 35, { align: 'center' });
  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.text(projectName.toUpperCase(), col3X + col3W/2, tbY + 41, { align: 'center' });
  if (cadastral?.survey_no) {
    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'normal');
    doc.text(`Survey No.: ${cadastral.survey_no}`, col3X + col3W/2, tbY + 47, { align: 'center' });
  }

  // SUKOL branding - bottom right
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(0, 100, 180);
  doc.text('SUKOL', col3X + col3W - 4, tbY + tbH - 14, { align: 'right' });
  doc.setFontSize(7);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(100, 100, 100);
  doc.text('UAV Survey System', col3X + col3W - 4, tbY + tbH - 8, { align: 'right' });
  doc.text('Generated: ' + formattedDate, col3X + col3W - 4, tbY + tbH - 3, { align: 'right' });

  // Footer for A3 page
  doc.setFontSize(6);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(...MUTED_C);
  doc.text(
    `SUKOL Survey Returns — ${projectName} | Page ${pageNum} | Generated: ${formattedDate}`,
    a3W/2, a3H - 7, { align: 'center' }
  );
  doc.setDrawColor(...BORDER_C);
  doc.setLineWidth(0.2);
  doc.line(a3mL, a3H - 10, a3W - a3mR, a3H - 10);

  // ══════════════════════════════════════════════════════════════
  // PAGE 4 — SURVEY RETURNS / TECHNICAL DESCRIPTION
  // ══════════════════════════════════════════════════════════════
  pageNum++;
  doc.addPage('a4');
  drawPageHeader('SURVEY RETURNS — TECHNICAL DESCRIPTION', pageNum);

  y = 26;

  doc.setFillColor(240, 244, 248);
  doc.roundedRect(mL, y, cW, 22, 2, 2, 'F');
  doc.setDrawColor(...BORDER_C);
  doc.setLineWidth(0.3);
  doc.roundedRect(mL, y, cW, 22, 2, 2, 'S');
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...DARKBLUE_C);
  doc.text('SUKOL WEB APPLICATION', pageW/2, y+7, { align: 'center' });
  doc.setFontSize(8);
  doc.text('Spatial UAV-based Kontrol for Observation and Land Measurement', pageW/2, y+13, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED_C);
  doc.text('SURVEY RETURNS', pageW/2, y+19, { align: 'center' });

  y += 28;

  y = drawSectionTitle('SECTION 1 — PARCEL DATA SUMMARY', y);

  for (const boundary of boundaries) {
    const lotNo = boundary.name.replace(/lot\s*/i, '').trim();
    const bCad = opts.cadastralRecords?.find(c => c.lot_no === lotNo)
      || (boundaries.indexOf(boundary) === 0 ? cadastral : null);

    doc.setFillColor(...LIGHTBLUE_C);
    doc.roundedRect(mL, y, cW, 7, 1, 1, 'F');
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...DARKBLUE_C);
    doc.text(
      `${boundary.name.toUpperCase()}${bCad?.registered_owner ? '  —  ' + bCad.registered_owner.toUpperCase() : ''}`,
      mL + 3, y + 5
    );
    y += 9;

    autoTable(doc as unknown as jsPDF, {
      startY: y,
      body: [
        ['Lot No.', bCad?.lot_no || lotNo, 'Block No.', bCad?.block_no || '___________'],
        ['Survey No.', bCad?.survey_no || '___________', 'TCT/OCT No.', bCad?.title_no || '___________'],
        ['Survey Authority', bCad?.survey_authority || 'SUKOL', 'Land Classification', bCad?.land_classification || boundary.land_classification || '___________'],
        ['Barangay', bCad?.barangay || '___________', 'Municipality/City', bCad?.municipality || '___________'],
        ['Province', bCad?.province || '___________', 'Island', bCad?.island || 'Visayas'],
        ['Registered Owner', bCad?.registered_owner || '___________', 'Survey Date', formattedDate],
      ] as [string, string, string, string][],
      theme: 'plain',
      styles: { fontSize: 8, cellPadding: 2.5 },
      columnStyles: {
        0: { fontStyle: 'bold', textColor: DARK_C, cellWidth: 40, fillColor: LIGHTGRAY_C },
        1: { textColor: DARK_C, cellWidth: 55 },
        2: { fontStyle: 'bold', textColor: DARK_C, cellWidth: 40, fillColor: LIGHTGRAY_C },
        3: { textColor: DARK_C },
      },
      margin: { left: mL, right: mR },
    });

    y = doc.lastAutoTable.finalY + 8;

    if (
      boundaries.indexOf(boundary) < boundaries.length - 1 &&
      y > pageH - 60
    ) {
      pageNum++;
      doc.addPage('a4');
      drawPageHeader('PARCEL DATA SUMMARY (CONT.)', pageNum);
      y = 26;
    }
  }

  y += 2;
  y = drawSectionTitle('SECTION 2 — NARRATIVE TECHNICAL DESCRIPTION', y);

  for (const boundary of boundaries) {
    const bCoords = boundary.coordinates;
    if (bCoords.length < 3) continue;

    const lotNo = boundary.name.replace(/lot\s*/i, '').trim();
    const bCadastral = opts.cadastralRecords?.find(c => c.lot_no === lotNo)
      || (boundary === boundaries[0] ? cadastral : null);

    // Check space before starting this parcel block (sub-header + min narrative + area statement)
    if (pageH - y - 15 < 60) {
      pageNum++;
      doc.addPage('a4');
      drawPageHeader('NARRATIVE TECHNICAL DESCRIPTION (CONT.)', pageNum);
      y = 26;
    }

    // Parcel sub-header
    doc.setFillColor(...LIGHTBLUE_C);
    doc.roundedRect(mL, y, cW, 8, 1, 1, 'F');
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...DARKBLUE_C);
    doc.text(
      `${boundary.name.toUpperCase()}${bCadastral?.registered_owner ? ' — ' + bCadastral.registered_owner.toUpperCase() : ''}`,
      mL + 3, y + 5.5
    );
    y += 11;

    const loc = [
      bCadastral?.barangay || cadastral?.barangay,
      bCadastral?.municipality || cadastral?.municipality,
      bCadastral?.province || cadastral?.province,
    ].filter(Boolean).join(', ') || projectLocation || 'the Philippines';

    let narrativeText = `A parcel of land situated in ${loc}, Philippines, described as follows:\n\n`;
    narrativeText += `Beginning at point 1, a corner of this survey, `;
    narrativeText += `whose geographic coordinates are Lat. ${toDMSLocal(bCoords[0].lat, true)}, Long. ${toDMSLocal(bCoords[0].lng, false)};\n\n`;

    bCoords.forEach((c, i) => {
      const next = bCoords[(i + 1) % bCoords.length];
      const dist = haversineLocal(c, next);
      const bearing = getBearingLocal(c, next);
      const toNum = (i + 1) % bCoords.length + 1;
      narrativeText += `thence ${bearing}, ${dist.toFixed(2)} meters to point ${toNum === bCoords.length + 1 ? 1 : toNum}`;
      if (i < bCoords.length - 2) narrativeText += ';\n';
      else narrativeText += ';\n\nthence returning to the POINT OF BEGINNING.\n';
    });

    const bAreaSqm = boundary.area_sqm;
    const bAreaHa = bAreaSqm / 10000;
    narrativeText += `\nContaining an area of ${bAreaSqm.toFixed(2)} SQUARE METERS, more or less, `;
    narrativeText += `equivalent to ${bAreaHa.toFixed(4)} HECTARES, more or less.\n\n`;
    narrativeText += `All bearings are referred to the True Meridian. `;
    narrativeText += `Coordinate system used: Philippine Reference System 1992 (PRS92) / WGS84.`;

    const narrativeLines = doc.splitTextToSize(narrativeText, cW - 8);
    const narrativeH = narrativeLines.length * 4.5 + 12;
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(mL, y, cW, narrativeH, 2, 2, 'F');
    doc.setDrawColor(...BORDER_C);
    doc.setLineWidth(0.3);
    doc.roundedRect(mL, y, cW, narrativeH, 2, 2, 'S');
    doc.setFontSize(8.5);
    doc.setFont('times', 'normal');
    doc.setTextColor(...DARK_C);
    doc.text(narrativeLines, mL + 4, y + 7);
    y += narrativeH + 4;

    // Check space for area statement before drawing it
    if (y + 22 > pageH - 15) {
      pageNum++;
      doc.addPage('a4');
      drawPageHeader('NARRATIVE TECHNICAL DESCRIPTION (CONT.)', pageNum);
      y = 26;
    }

    // Per-parcel area statement
    doc.setFillColor(...DARKBLUE_C);
    doc.roundedRect(mL, y, cW, 14, 2, 2, 'F');
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...WHITE_C);
    doc.text(
      `${boundary.name.toUpperCase()}: ${bAreaSqm.toFixed(2)} SQUARE METERS (${bAreaHa.toFixed(4)} ha)`,
      pageW / 2, y + 6, { align: 'center' }
    );
    if (bCadastral?.registered_owner) {
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(147, 197, 253);
      doc.text(
        `Registered Owner: ${bCadastral.registered_owner}`,
        pageW / 2, y + 11, { align: 'center' }
      );
    }
    y += 18;
  }

  // Combined total area
  y += 4;
  doc.setFillColor(22, 101, 52);
  doc.roundedRect(mL, y, cW, 14, 2, 2, 'F');
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...WHITE_C);
  doc.text(
    `TOTAL AREA OF ALL PARCELS: ${totalAreaSqm.toFixed(2)} SQUARE METERS (${totalAreaHa.toFixed(4)} ha)`,
    pageW / 2, y + 9, { align: 'center' }
  );

  // ══════════════════════════════════════════════════════════════
  // PAGE PER BOUNDARY — METES & BOUNDS + CORNER COORDINATES
  // ══════════════════════════════════════════════════════════════
  for (const boundary of boundaries) {
    pageNum++;
    doc.addPage('a4');
    drawPageHeader(`METES & BOUNDS — ${boundary.name.toUpperCase()}`, pageNum);

    y = 26;

    const bCoords = boundary.coordinates;

    doc.setFillColor(...(boundary.is_main_boundary ? [254,242,242] as [number,number,number] : LIGHTBLUE_C));
    doc.roundedRect(mL, y, cW, 16, 2, 2, 'F');
    doc.setDrawColor(...(boundary.is_main_boundary ? RED_C : MIDBLUE_C));
    doc.setLineWidth(0.4);
    doc.roundedRect(mL, y, cW, 16, 2, 2, 'S');
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...(boundary.is_main_boundary ? RED_C : DARKBLUE_C));
    doc.text(boundary.name, pageW/2, y+7, { align: 'center' });
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...MUTED_C);
    doc.text(
      `Area: ${boundary.area_sqm.toFixed(2)} m² (${boundary.area_ha.toFixed(4)} ha) | Perimeter: ${boundary.perimeter_m.toFixed(2)} m | Corners: ${bCoords.length}`,
      pageW/2, y+13, { align: 'center' }
    );

    y += 22;

    y = drawSectionTitle('METES AND BOUNDS TABLE (NAMRIA FORMAT)', y);

    const mbRows = bCoords.map((c, i) => {
      const next = bCoords[(i+1) % bCoords.length];
      const dist = haversineLocal(c, next);
      const bearing = getBearingLocal(c, next);
      const toIdx = (i+1) % bCoords.length;
      return [
        `L${i+1}`,
        `Pt.${i+1}`,
        `Pt.${toIdx + 1}`,
        bearing,
        dist.toFixed(3),
        toDMSLocal(c.lat, true),
        toDMSLocal(c.lng, false),
        c.lat.toFixed(6),
        c.lng.toFixed(6),
      ];
    });

    autoTable(doc as unknown as jsPDF, {
      startY: y,
      head: [['Line', 'From', 'To', 'Bearing', 'Distance (m)', 'Lat (DMS)', 'Lon (DMS)', 'Lat (DD)', 'Lon (DD)']],
      body: mbRows,
      theme: 'grid',
      headStyles: { fillColor: DARKBLUE_C, textColor: WHITE_C, fontSize: 6.5, fontStyle: 'bold', halign: 'center' },
      bodyStyles: { fontSize: 6.5, textColor: DARK_C },
      alternateRowStyles: { fillColor: LIGHTGRAY_C },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        1: { halign: 'center', cellWidth: 12 },
        2: { halign: 'center', cellWidth: 12 },
        3: { halign: 'center', cellWidth: 30 },
        4: { halign: 'right', cellWidth: 22 },
        5: { halign: 'center', cellWidth: 28 },
        6: { halign: 'center', cellWidth: 28 },
        7: { halign: 'right', cellWidth: 20 },
        8: { halign: 'right', cellWidth: 20 },
      },
      margin: { left: mL, right: mR },
      foot: [[
        { content: 'TOTAL', colSpan: 4, styles: { fontStyle: 'bold', fillColor: DARKBLUE_C, textColor: WHITE_C, halign: 'right' } },
        { content: boundary.perimeter_m.toFixed(3), styles: { fontStyle: 'bold', fillColor: DARKBLUE_C, textColor: WHITE_C, halign: 'right' } },
        { content: `Area: ${boundary.area_sqm.toFixed(2)} sq.m. = ${boundary.area_ha.toFixed(4)} ha`, colSpan: 4, styles: { fontStyle: 'bold', fillColor: DARKBLUE_C, textColor: WHITE_C, halign: 'center' } },
      ]],
      showFoot: 'lastPage',
    });

    y = doc.lastAutoTable.finalY + 8;

    if (y + 80 > pageH - 15) {
      pageNum++;
      doc.addPage('a4');
      drawPageHeader(`CORNER COORDINATES — ${boundary.name.toUpperCase()}`, pageNum);
      y = 26;
    }

    y = drawSectionTitle('CORNER COORDINATES — WGS84 & PRS92', y);

    autoTable(doc as unknown as jsPDF, {
      startY: y,
      head: [['Pt.', 'Lat (DD)', 'Lon (DD)', 'Lat (DMS)', 'Lon (DMS)', 'Easting PRS92', 'Northing PRS92', 'Zone']],
      body: bCoords.map((c, i) => {
        let prsResult: { easting: number; northing: number; zone: number } | null = null;
        try {
          const aEll = 6378137.0;
          const f = 1/298.257223563;
          const b2 = aEll * (1-f);
          const e2 = 1 - (b2*b2)/(aEll*aEll);
          const k0 = 0.99995;
          const zone2 = c.lng < 118 ? 1 : c.lng < 120 ? 2 : c.lng < 122 ? 3 : c.lng < 124 ? 4 : 5;
          const lon0 = 117 + (zone2-1)*2;
          const latR = c.lat * Math.PI/180;
          const lonR = c.lng * Math.PI/180;
          const lon0r = lon0 * Math.PI/180;
          const N2 = aEll / Math.sqrt(1 - e2 * Math.sin(latR)**2);
          const T2 = Math.tan(latR)**2;
          const C2 = e2/(1-e2) * Math.cos(latR)**2;
          const A2 = Math.cos(latR) * (lonR - lon0r);
          const M2 = aEll*((1-e2/4-3*e2*e2/64)*latR - (3*e2/8+3*e2*e2/32)*Math.sin(2*latR) + (15*e2*e2/256)*Math.sin(4*latR));
          const easting2 = k0*N2*(A2+(1-T2+C2)*A2**3/6) + 500000;
          const northing2 = k0*(M2+N2*Math.tan(latR)*(A2**2/2+(5-T2+9*C2)*A2**4/24));
          prsResult = { easting: easting2, northing: northing2, zone: zone2 };
        } catch {}
        return [
          String(i+1),
          c.lat.toFixed(8),
          c.lng.toFixed(8),
          toDMSLocal(c.lat, true),
          toDMSLocal(c.lng, false),
          prsResult ? prsResult.easting.toFixed(3) : '—',
          prsResult ? prsResult.northing.toFixed(3) : '—',
          prsResult ? `Zone ${prsResult.zone}` : '—',
        ];
      }),
      theme: 'striped',
      headStyles: { fillColor: DARKBLUE_C, textColor: WHITE_C, fontSize: 6.5, fontStyle: 'bold', halign: 'center' },
      bodyStyles: { fontSize: 6.5, textColor: DARK_C },
      alternateRowStyles: { fillColor: LIGHTGRAY_C },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        1: { halign: 'right', cellWidth: 26 },
        2: { halign: 'right', cellWidth: 26 },
        3: { halign: 'center', cellWidth: 32 },
        4: { halign: 'center', cellWidth: 32 },
        5: { halign: 'right', cellWidth: 22 },
        6: { halign: 'right', cellWidth: 22 },
        7: { halign: 'center', cellWidth: 12 },
      },
      margin: { left: mL, right: mR },
    });

    y = doc.lastAutoTable.finalY + 8;

    const certY = Math.max(y, pageH - 52);
    doc.setFillColor(...LIGHTGRAY_C);
    doc.roundedRect(mL, certY, cW, 38, 2, 2, 'F');
    doc.setDrawColor(...BORDER_C);
    doc.setLineWidth(0.3);
    doc.roundedRect(mL, certY, cW, 38, 2, 2, 'S');
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...DARKBLUE_C);
    doc.text('GEODETIC ENGINEER\'S CERTIFICATION', pageW/2, certY+7, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...MUTED_C);
    const certText2 = `I hereby certify that the above data was collected and computed from actual survey of the parcel described above and that the same was prepared in accordance with the rules and regulations of applicable surveying standards and Republic Act 8560.`;
    const cl = doc.splitTextToSize(certText2, cW - 10);
    doc.text(cl, pageW/2, certY+13, { align: 'center' });

    const sigW2 = (cW - 20) / 3;
    [`Prepared by: ${boundary.surveyor_name || surveyorName || '_______________'}`, `PRC License No.: ${surveyorLicenseNo || 'GE-_______'}`, `Date: ${formattedDate}`].forEach((lbl, i) => {
      const sx = mL + 5 + i * (sigW2 + 5);
      doc.setDrawColor(...MUTED_C);
      doc.setLineWidth(0.5);
      doc.line(sx, certY+32, sx + sigW2, certY+32);
      doc.setFontSize(6);
      doc.setTextColor(...MUTED_C);
      doc.text(lbl, sx + sigW2/2, certY+36, { align: 'center' });
    });
  }

  // ══════════════════════════════════════════════════════════════
  // PAGE — ADJOINING OWNERS (if available)
  // ══════════════════════════════════════════════════════════════
  if (cadastral?.adjoining_owners && cadastral.adjoining_owners.length > 0) {
    pageNum++;
    doc.addPage('a4');
    drawPageHeader('ADJOINING OWNERS AND BOUNDARIES', pageNum);
    y = 26;
    y = drawSectionTitle('SECTION — ADJOINING OWNERS / BOUNDARIES', y);

    autoTable(doc as unknown as jsPDF, {
      startY: y,
      head: [['Line', 'Adjoining Owner / Entity', 'Description', 'Bearing', 'Distance (m)']],
      body: cadastral.adjoining_owners.map(ao => {
        const firstBCoords = boundaries[0]?.coordinates;
        const lineData = firstBCoords ? (() => {
          const c = firstBCoords;
          const idx = parseInt(ao.line.split('-')[0]) - 1;
          if (idx >= 0 && idx < c.length) {
            const next = c[(idx+1) % c.length];
            return { bearing: getBearingLocal(c[idx], next), dist: haversineLocal(c[idx], next).toFixed(3) };
          }
          return null;
        })() : null;
        return [ao.line, ao.name, ao.description, lineData?.bearing || '—', lineData?.dist || '—'];
      }),
      theme: 'grid',
      headStyles: { fillColor: DARKBLUE_C, textColor: WHITE_C, fontSize: 7.5, fontStyle: 'bold' },
      bodyStyles: { fontSize: 8, textColor: DARK_C },
      alternateRowStyles: { fillColor: LIGHTGRAY_C },
      columnStyles: {
        0: { halign: 'center', cellWidth: 20 },
        1: { cellWidth: 55 },
        2: { cellWidth: 55 },
        3: { halign: 'center', cellWidth: 28 },
        4: { halign: 'right', cellWidth: 22 },
      },
      margin: { left: mL, right: mR },
    });
  }

  // ══════════════════════════════════════════════════════════════
  // PAGE — GCP TABLE (if available)
  // ══════════════════════════════════════════════════════════════
  if (gcps && gcps.length > 0) {
    pageNum++;
    doc.addPage('a4');
    drawPageHeader('GROUND CONTROL POINTS', pageNum);
    y = 26;
    y = drawSectionTitle('GROUND CONTROL POINT (GCP) TABLE', y);

    autoTable(doc as unknown as jsPDF, {
      startY: y,
      head: [['Point ID', 'Monument', 'Latitude (DD)', 'Longitude (DD)', 'Lat (DMS)', 'Lon (DMS)', 'Easting (m)', 'Northing (m)', 'Elevation (m)', 'H.Acc (m)', 'V.Acc (m)']],
      body: gcps.map(g => [
        g.point_id,
        g.monument_type || 'PS',
        g.latitude?.toFixed(8) || '—',
        g.longitude?.toFixed(8) || '—',
        g.latitude ? toDMSLocal(g.latitude, true) : '—',
        g.longitude ? toDMSLocal(g.longitude, false) : '—',
        g.easting?.toFixed(3) || '—',
        g.northing?.toFixed(3) || '—',
        g.elevation?.toFixed(3) || '—',
        g.accuracy_horizontal?.toFixed(3) || '—',
        g.accuracy_vertical?.toFixed(3) || '—',
      ]),
      theme: 'grid',
      headStyles: { fillColor: DARKBLUE_C, textColor: WHITE_C, fontSize: 6, fontStyle: 'bold', halign: 'center' },
      bodyStyles: { fontSize: 6.5, textColor: DARK_C, halign: 'center' },
      alternateRowStyles: { fillColor: LIGHTGRAY_C },
      margin: { left: mL, right: mR },
    });
  }

  // ══════════════════════════════════════════════════════════════
  // PAGE — FEATURE POINTS (if available)
  // ══════════════════════════════════════════════════════════════
  if (featurePoints && featurePoints.length > 0) {
    pageNum++;
    doc.addPage('a4');
    drawPageHeader('FEATURE POINTS', pageNum);
    y = 26;
    y = drawSectionTitle('SURVEY FEATURE POINTS', y);

    autoTable(doc as unknown as jsPDF, {
      startY: y,
      head: [['#', 'Name', 'Type', 'Description', 'Latitude (DD)', 'Longitude (DD)', 'Lat (DMS)', 'Lon (DMS)', 'Notes']],
      body: featurePoints.map((fp, i) => [
        String(i+1),
        fp.name,
        fp.feature_type,
        fp.description || '—',
        fp.latitude.toFixed(8),
        fp.longitude.toFixed(8),
        toDMSLocal(fp.latitude, true),
        toDMSLocal(fp.longitude, false),
        fp.notes || '—',
      ]),
      theme: 'striped',
      headStyles: { fillColor: DARKBLUE_C, textColor: WHITE_C, fontSize: 6.5, fontStyle: 'bold', halign: 'center' },
      bodyStyles: { fontSize: 7, textColor: DARK_C },
      alternateRowStyles: { fillColor: LIGHTGRAY_C },
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        1: { cellWidth: 28 },
        2: { halign: 'center', cellWidth: 18 },
        3: { cellWidth: 28 },
        4: { halign: 'right', cellWidth: 22 },
        5: { halign: 'right', cellWidth: 22 },
        6: { halign: 'center', cellWidth: 26 },
        7: { halign: 'center', cellWidth: 26 },
      },
      margin: { left: mL, right: mR },
    });
  }

  // ══════════════════════════════════════════════════════════════
  // PAGE — SURVEY METHODOLOGY
  // ══════════════════════════════════════════════════════════════
  pageNum++;
  doc.addPage('a4');
  drawPageHeader('SURVEY METHODOLOGY', pageNum);
  y = 26;
  y = drawSectionTitle('SECTION — SURVEY METHODOLOGY AND SPECIFICATIONS', y);

  autoTable(doc as unknown as jsPDF, {
    startY: y,
    body: [
      ['Survey Method', 'UAV Photogrammetric Survey'],
      ['Equipment Used', 'UAV (Multi-rotor drone), GPS/GNSS Receiver'],
      ['Processing Software', 'WebODM (OpenDroneMap)'],
      ['Coordinate Reference System', 'WGS84 — Geographic (EPSG:4326)'],
      ['Philippine Coordinate System', 'PRS92 — Philippine Transverse Mercator (PTM)'],
      ['Datum', 'Philippine Reference System 1992 (PRS92)'],
      ['GCP Reference', gcps?.length ? `${gcps.length} Ground Control Points used` : 'Not specified'],
      ['Area Computation Method', 'Geodesic / Spherical Excess Formula'],
      ['Bearing Reference', 'True Meridian'],
      ['Survey Date', formattedDate],
      ['Number of Images Processed', 'UAV photogrammetric survey'],
      ['Orthophoto Resolution', 'As generated by WebODM processing'],
      ['Standards Applied', 'NAMRIA Geodetic Standards / PRS92 / WGS84 / RA 8560'],
    ] as [string,string][],
    theme: 'plain',
    styles: { fontSize: 8.5, cellPadding: 3 },
    columnStyles: {
      0: { fontStyle: 'bold', textColor: DARK_C, cellWidth: 70, fillColor: LIGHTGRAY_C },
      1: { textColor: DARK_C },
    },
    margin: { left: mL, right: mR },
  });

  y = doc.lastAutoTable.finalY + 12;
  y = drawSectionTitle('APPLICABLE LEGAL STANDARDS', y);

  const legalStds = [
    'Republic Act No. 8560 — Geodetic Engineering Act of the Philippines',
    'Presidential Decree No. 1529 — Property Registration Decree',
    'NAMRIA Technical Guidelines for Cadastral Surveys',
    'Philippine Reference System 1992 (PRS92) — Official Coordinate System',
    'WGS84 — World Geodetic System 1984 (EPSG:4326)',
    'UAV Photogrammetry Standards — SUKOL Survey System v1.0',
  ];

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...DARK_C);
  legalStds.forEach((text, i) => {
    doc.text(`${i+1}. ${text}`, mL + 3, y + i * 7);
  });

  // ══════════════════════════════════════════════════════════════
  // FINAL PAGE — OFFICIAL CERTIFICATION
  // ══════════════════════════════════════════════════════════════
  pageNum++;
  doc.addPage('a4');
  drawPageHeader('OFFICIAL CERTIFICATION', pageNum);

  y = 26;

  doc.setFillColor(...LIGHTGRAY_C);
  doc.roundedRect(mL, y, cW, 22, 2, 2, 'F');
  doc.setDrawColor(...BORDER_C);
  doc.setLineWidth(0.3);
  doc.roundedRect(mL, y, cW, 22, 2, 2, 'S');
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...DARKBLUE_C);
  doc.text('SUKOL WEB APPLICATION', pageW/2, y+7, { align: 'center' });
  doc.text('SUKOL — UAV Survey System', pageW/2, y+13, { align: 'center' });
  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...MUTED_C);
  doc.text('UAV Photogrammetric Survey System', pageW/2, y+19, { align: 'center' });

  y += 28;
  y = drawSectionTitle('CERTIFICATION', y);

  const certBoxX = mL + 10;
  const certBoxW = cW - 20;
  const certBoxY = y + 5;
  const textW = certBoxW - 24;

  const location = [cadastral?.barangay, cadastral?.municipality, cadastral?.province]
    .filter(Boolean).join(', ') || projectLocation || '___________';

  const para1 = `This is to certify that the survey data presented in this document was collected, processed, and prepared using the SUKOL UAV Survey System in accordance with applicable geospatial and engineering standards.`;
  const para2 = `The UAV photogrammetric survey was conducted over the subject property located in ${location}, Philippines. All boundary coordinates are referenced to the World Geodetic System 1984 (WGS84) and the Philippine Reference System 1992 (PRS92).`;
  const para3 = `Technical descriptions, bearings, distances, and area computations contained herein were derived from UAV imagery processed using WebODM (OpenDroneMap) and verified geospatial methods.`;
  const para4 = `IN WITNESS WHEREOF, I have hereunto set my hand this ${dayOrdFn(surveyDateObj.getDate())} day of ${surveyDateObj.toLocaleDateString('en-PH', { month: 'long' })}, ${surveyDateObj.getFullYear()}, at Philippines.`;

  const certParas = [para1, para2, para3, para4];

  // Pre-calculate total height needed
  doc.setFontSize(9.5);
  doc.setFont('times', 'normal');
  let totalH = 20;
  certParas.forEach(para => {
    const lines = doc.splitTextToSize('        ' + para, textW);
    totalH += lines.length * 4.8 + 5;
  });

  // Draw box at calculated height
  doc.setFillColor(252, 252, 252);
  doc.roundedRect(certBoxX, certBoxY, certBoxW, totalH, 3, 3, 'F');
  doc.setDrawColor(180, 180, 180);
  doc.setLineWidth(0.3);
  doc.roundedRect(certBoxX, certBoxY, certBoxW, totalH, 3, 3, 'S');

  // Title inside box
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...DARK_C);
  doc.text('CERTIFICATION', pageW / 2, certBoxY + 9, { align: 'center' });

  // Draw paragraphs with wrapped text
  const textX = certBoxX + 12;
  let textY = certBoxY + 16;
  doc.setFontSize(9.5);
  doc.setFont('times', 'normal');
  doc.setTextColor(...DARK_C);
  certParas.forEach(para => {
    const lines = doc.splitTextToSize('        ' + para, textW);
    doc.text(lines, textX, textY);
    textY += lines.length * 4.8 + 5;
  });

  y = certBoxY + totalH + 10;

  // SIGNATURE BOXES — full width, side by side
  const sigW = cW / 2 - 6;
  const sigH = 45;
  const sigLX = mL;
  const sigRX = mL + cW / 2 + 6;

  // LEFT BOX — Prepared By
  doc.setFillColor(...LIGHTGRAY_C);
  doc.roundedRect(sigLX, y, sigW, sigH, 2, 2, 'F');
  doc.setDrawColor(...BORDER_C);
  doc.setLineWidth(0.4);
  doc.roundedRect(sigLX, y, sigW, sigH, 2, 2, 'S');
  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...MUTED_C);
  doc.text('PREPARED BY:', sigLX + sigW / 2, y + 6, { align: 'center' });
  doc.setDrawColor(...MUTED_C);
  doc.setLineWidth(0.5);
  doc.line(sigLX + 5, y + 26, sigLX + sigW - 5, y + 26);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...DARK_C);
  doc.text(surveyorName || '________________________________', sigLX + sigW / 2, y + 31, { align: 'center' });
  doc.setFontSize(7);
  doc.setTextColor(...MUTED_C);
  doc.text('________________________________', sigLX + sigW / 2, y + 37, { align: 'center' });
  doc.text('________________________________', sigLX + sigW / 2, y + 43, { align: 'center' });

  // RIGHT BOX — Verified By
  doc.setFillColor(...LIGHTGRAY_C);
  doc.roundedRect(sigRX, y, sigW, sigH, 2, 2, 'F');
  doc.setDrawColor(...BORDER_C);
  doc.setLineWidth(0.4);
  doc.roundedRect(sigRX, y, sigW, sigH, 2, 2, 'S');
  doc.setFontSize(7);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...MUTED_C);
  doc.text('VERIFIED BY:', sigRX + sigW / 2, y + 6, { align: 'center' });
  doc.setDrawColor(...MUTED_C);
  doc.setLineWidth(0.5);
  doc.line(sigRX + 5, y + 26, sigRX + sigW - 5, y + 26);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...DARK_C);
  doc.text('________________________________', sigRX + sigW / 2, y + 31, { align: 'center' });
  doc.setFontSize(7);
  doc.setTextColor(...MUTED_C);
  doc.text('________________________________', sigRX + sigW / 2, y + 37, { align: 'center' });
  doc.text('________________________________', sigRX + sigW / 2, y + 43, { align: 'center' });

  doc.setFontSize(7);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...MUTED_C);
  doc.text(
    `Generated by SUKOL UAV Survey System | ${formattedDate}`,
    pageW/2, pageH - 18, { align: 'center' }
  );

  const totalPages = pageNum;
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(6);
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(...MUTED_C);
    doc.text(
      `SUKOL Survey Returns — ${projectName} | Page ${p} of ${totalPages} | Generated: ${formattedDate}`,
      pageW/2, pageH - 7, { align: 'center' }
    );
    doc.setDrawColor(...BORDER_C);
    doc.setLineWidth(0.2);
    doc.line(mL, pageH - 10, pageW - mR, pageH - 10);
  }

  doc.save(`${projectName.replace(/\s+/g,'_')}_PH_Survey_Returns_${new Date().toISOString().split('T')[0]}.pdf`);
}
