import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface SurveyBoundaryForPdf {
  id: string;
  name: string;
  coordinates: { lat: number; lng: number }[];
  area_sqm: number;
  area_ha: number;
  perimeter_m: number;
  is_main_boundary: boolean;
  boundary_type: string;
  land_classification: string | null;
  notes: string | null;
  surveyor_name: string | null;
  surveyed_at: string | null;
  created_at: string;
}

export interface SurveyFeaturePointForPdf {
  id: string;
  name: string;
  description: string | null;
  feature_type: string;
  latitude: number;
  longitude: number;
  notes: string | null;
}

export interface SurveyPdfOptions {
  projectName: string;
  surveyorName: string;
  date: string;
  boundaries: SurveyBoundaryForPdf[];
  featurePoints: SurveyFeaturePointForPdf[];
  mapElementId: string;
  mapImageDataUrl?: string;
}

const DARK_BLUE: [number, number, number] = [10, 36, 99];
const ACCENT_BLUE: [number, number, number] = [37, 99, 235];
const LIGHT_BLUE: [number, number, number] = [239, 246, 255];
const RED: [number, number, number] = [185, 28, 28];
const LIGHT_RED: [number, number, number] = [254, 242, 242];
const DARK_TEXT: [number, number, number] = [15, 23, 42];
const MUTED: [number, number, number] = [100, 116, 139];
const WHITE: [number, number, number] = [255, 255, 255];
const LIGHT_GRAY: [number, number, number] = [248, 250, 252];
const BORDER: [number, number, number] = [226, 232, 240];

function haversineDistance(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const dLat = lat2 - lat1;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function bearingDeg(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function formatBearing(deg: number): string {
  const ns = deg <= 90 || deg >= 270 ? 'N' : 'S';
  const ew = deg <= 180 ? 'E' : 'W';
  let angle = deg;
  if (ns === 'N' && ew === 'E') angle = deg;
  else if (ns === 'S' && ew === 'E') angle = 180 - deg;
  else if (ns === 'S' && ew === 'W') angle = deg - 180;
  else angle = 360 - deg;
  angle = Math.abs(angle);
  const d = Math.floor(angle);
  const mFull = (angle - d) * 60;
  const m = Math.floor(mFull);
  const s = Math.round((mFull - m) * 60);
  return `${ns}${d}°${m.toString().padStart(2, '0')}'${s.toString().padStart(2, '0')}"${ew}`;
}

function toDMS(val: number, isLat: boolean): string {
  const dir = isLat ? (val >= 0 ? 'N' : 'S') : (val >= 0 ? 'E' : 'W');
  const abs = Math.abs(val);
  const d = Math.floor(abs);
  const mFull = (abs - d) * 60;
  const m = Math.floor(mFull);
  const s = ((mFull - m) * 60).toFixed(2);
  return `${d}°${m.toString().padStart(2, '0')}'${s.padStart(5, '0')}"${dir}`;
}

type DocWithAutoTable = jsPDF & { lastAutoTable: { finalY: number }; internal: { getCurrentPageInfo: () => { pageNumber: number } } };

function pageHeader(doc: jsPDF, title: string, projectName: string, pageW: number) {
  doc.setFillColor(...DARK_BLUE);
  doc.rect(0, 0, pageW, 22, 'F');
  doc.setFontSize(9);
  doc.setTextColor(...WHITE);
  doc.setFont('helvetica', 'bold');
  doc.text('SUKOL — PRELIMINARY SURVEY RETURN', 14, 8);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`Project: ${projectName}`, 14, 14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(title, pageW / 2, 14, { align: 'center' });
  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'normal');
  doc.text(`Page ${(doc as DocWithAutoTable).internal.getCurrentPageInfo().pageNumber}`, pageW - 14, 14, { align: 'right' });
}

function sectionTitle(doc: jsPDF, text: string, y: number, pageW: number): number {
  doc.setFillColor(...ACCENT_BLUE);
  doc.rect(14, y, pageW - 28, 7, 'F');
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...WHITE);
  doc.text(text, 17, y + 5);
  return y + 10;
}

export async function generateSurveyPdf(opts: SurveyPdfOptions): Promise<void> {
  const { projectName, surveyorName, date, boundaries, featurePoints, mapImageDataUrl } = opts;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' }) as DocWithAutoTable;
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginL = 14;
  const contentW = pageW - marginL * 2;

  const mainBoundary = boundaries.find(b => b.is_main_boundary);
  const subParcels = boundaries.filter(b => !b.is_main_boundary);
  const totalAreaSqm = boundaries.reduce((s, b) => s + b.area_sqm, 0);
  const totalAreaHa = totalAreaSqm / 10000;
  const totalPerimeter = mainBoundary?.perimeter_m || boundaries.reduce((s, b) => s + b.perimeter_m, 0);

  // ─── PAGE 1: COVER SHEET ─────────────────────────────────────────────────
  doc.setFillColor(...DARK_BLUE);
  doc.rect(0, 0, pageW, 50, 'F');
  doc.setFillColor(...ACCENT_BLUE);
  doc.rect(0, 48, pageW, 3, 'F');

  doc.setFontSize(7);
  doc.setTextColor(147, 197, 253);
  doc.setFont('helvetica', 'normal');
  doc.text('SPATIAL UAV-BASED KONTROL FOR OBSERVATION AND LAND MEASUREMENT', pageW / 2, 12, { align: 'center' });

  doc.setFontSize(20);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...WHITE);
  doc.text('PRELIMINARY SURVEY RETURN', pageW / 2, 26, { align: 'center' });

  doc.setFontSize(11);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(186, 230, 253);
  doc.text(projectName.toUpperCase(), pageW / 2, 36, { align: 'center' });

  doc.setFontSize(8);
  doc.setTextColor(147, 197, 253);
  doc.text(`Prepared: ${date}`, pageW / 2, 44, { align: 'center' });

  let y = 60;

  doc.setFillColor(...LIGHT_GRAY);
  doc.roundedRect(marginL, y, contentW, 40, 3, 3, 'F');
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginL, y, contentW, 40, 3, 3, 'S');

  const cols = 4;
  const colW = contentW / cols;
  const stats = [
    { label: 'Total Parcels', value: String(boundaries.length), sub: `${mainBoundary ? '1 main + ' : ''}${subParcels.length} sub` },
    { label: 'Total Area', value: `${totalAreaHa.toFixed(4)} ha`, sub: `${totalAreaSqm.toFixed(2)} m²` },
    { label: 'Main Perimeter', value: `${totalPerimeter.toFixed(1)} m`, sub: `${(totalPerimeter / 1000).toFixed(3)} km` },
    { label: 'Feature Points', value: String(featurePoints.length), sub: featurePoints.length > 0 ? `${[...new Set(featurePoints.map(f => f.feature_type))].length} type(s)` : 'None recorded' },
  ];

  stats.forEach((s, i) => {
    const cx = marginL + i * colW + colW / 2;
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...ACCENT_BLUE);
    doc.text(s.value, cx, y + 16, { align: 'center' });
    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...DARK_TEXT);
    doc.text(s.label.toUpperCase(), cx, y + 24, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...MUTED);
    doc.text(s.sub, cx, y + 30, { align: 'center' });
    if (i < cols - 1) {
      doc.setDrawColor(...BORDER);
      doc.line(marginL + (i + 1) * colW, y + 6, marginL + (i + 1) * colW, y + 34);
    }
  });

  y += 48;
  y = sectionTitle(doc as jsPDF, 'SURVEY METADATA', y, pageW);

  const metaRows: [string, string][] = [
    ['Project Name', projectName],
    ['Surveyor', surveyorName || 'Not specified'],
    ['Survey Date', date],
    ['Main Boundary', mainBoundary ? mainBoundary.name : 'Not defined'],
    ['Land Classification', mainBoundary?.land_classification || subParcels[0]?.land_classification || 'Not specified'],
    ['Coordinate System', 'WGS84 / Geographic (EPSG:4326)'],
  ];

  autoTable(doc, {
    startY: y,
    head: [],
    body: metaRows,
    theme: 'plain',
    styles: { fontSize: 8, cellPadding: 2.5 },
    columnStyles: {
      0: { fontStyle: 'bold', textColor: DARK_TEXT, cellWidth: 45, fillColor: LIGHT_GRAY },
      1: { textColor: DARK_TEXT, fillColor: WHITE },
    },
    margin: { left: marginL, right: marginL },
  });

  y = doc.lastAutoTable.finalY + 8;
  y = sectionTitle(doc as jsPDF, 'PARCEL INDEX', y, pageW);

  autoTable(doc, {
    startY: y,
    head: [['#', 'Parcel / Boundary Name', 'Type', 'Area (m²)', 'Area (ha)', 'Perimeter (m)', 'Vertices', 'Classification']],
    body: boundaries.map((b, i) => [
      String(i + 1),
      b.name,
      b.is_main_boundary ? 'MAIN' : 'Sub-Parcel',
      b.area_sqm.toFixed(2),
      b.area_ha.toFixed(4),
      b.perimeter_m.toFixed(2),
      String(b.coordinates.length),
      b.land_classification || '—',
    ]),
    theme: 'grid',
    headStyles: { fillColor: DARK_BLUE, textColor: WHITE, fontSize: 7, fontStyle: 'bold', halign: 'center' },
    bodyStyles: { fontSize: 7, textColor: DARK_TEXT },
    alternateRowStyles: { fillColor: LIGHT_GRAY },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      2: { halign: 'center', cellWidth: 18 },
      3: { halign: 'right', cellWidth: 22 },
      4: { halign: 'right', cellWidth: 20 },
      5: { halign: 'right', cellWidth: 22 },
      6: { halign: 'center', cellWidth: 14 },
    },
    margin: { left: marginL, right: marginL },
    didParseCell: (data) => {
      if (data.column.index === 2 && data.cell.raw === 'MAIN') {
        data.cell.styles.textColor = RED;
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  // ─── PAGE 2: MAP ─────────────────────────────────────────────────────────
  doc.addPage();
  pageHeader(doc as jsPDF, 'SURVEY MAP', projectName, pageW);

  y = 28;
  if (mapImageDataUrl) {
    const imgH = 145;
    doc.addImage(mapImageDataUrl, 'PNG', marginL, y, contentW, imgH);
    doc.setDrawColor(...BORDER);
    doc.setLineWidth(0.3);
    doc.rect(marginL, y, contentW, imgH, 'S');
    y += imgH + 5;
  } else {
    doc.setFillColor(...LIGHT_GRAY);
    doc.rect(marginL, y, contentW, 80, 'F');
    doc.setFontSize(9);
    doc.setTextColor(...MUTED);
    doc.text('Map image not available', pageW / 2, y + 42, { align: 'center' });
    y += 88;
  }

  y = sectionTitle(doc as jsPDF, 'MAP LEGEND', y, pageW);

  const legendColors: [number, number, number][] = [RED, ACCENT_BLUE, [5, 150, 105], [217, 119, 6], [8, 145, 178]];
  const legendItems = [
    { color: RED, label: 'Main Boundary', dashed: false },
    ...subParcels.map((b, i) => ({
      color: legendColors[(i + 1) % legendColors.length],
      label: b.name,
      dashed: true,
    })),
  ];

  legendItems.forEach((item, i) => {
    const lx = marginL + (i % 3) * (contentW / 3);
    const ly = y + Math.floor(i / 3) * 8;
    doc.setFillColor(...item.color);
    doc.rect(lx, ly + 1, 8, 4, 'F');
    doc.setFontSize(7.5);
    doc.setTextColor(...DARK_TEXT);
    doc.text(item.label, lx + 11, ly + 5);
  });

  y += Math.ceil(legendItems.length / 3) * 8 + 6;

  // ─── PAGES 3+: BOUNDARY TECHNICAL DESCRIPTIONS ───────────────────────────
  for (const boundary of boundaries) {
    doc.addPage();
    pageHeader(doc as jsPDF, boundary.is_main_boundary ? 'MAIN BOUNDARY — TECHNICAL DESCRIPTION' : 'SUB-PARCEL — TECHNICAL DESCRIPTION', projectName, pageW);

    y = 28;

    doc.setFillColor(...(boundary.is_main_boundary ? LIGHT_RED : LIGHT_BLUE));
    doc.roundedRect(marginL, y, contentW, 20, 2, 2, 'F');
    doc.setDrawColor(...(boundary.is_main_boundary ? RED : ACCENT_BLUE));
    doc.setLineWidth(0.4);
    doc.roundedRect(marginL, y, contentW, 20, 2, 2, 'S');

    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...(boundary.is_main_boundary ? RED : DARK_BLUE));
    doc.text(boundary.name, pageW / 2, y + 8, { align: 'center' });
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...MUTED);
    doc.text(
      `Area: ${boundary.area_sqm.toFixed(2)} m² (${boundary.area_ha.toFixed(4)} ha)  |  Perimeter: ${boundary.perimeter_m.toFixed(2)} m  |  Vertices: ${boundary.coordinates.length}`,
      pageW / 2, y + 15, { align: 'center' }
    );

    y += 26;

    const bMetaData: [string, string][] = [
      ['Parcel Name', boundary.name],
      ['Type', boundary.is_main_boundary ? 'Main Boundary' : 'Sub-Parcel'],
      ['Land Classification', boundary.land_classification || 'Not specified'],
      ['Surveyor', boundary.surveyor_name || surveyorName || 'Not specified'],
      ['Survey Date', boundary.surveyed_at ? new Date(boundary.surveyed_at).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' }) : date],
      ['Notes', boundary.notes || '—'],
    ];

    autoTable(doc, {
      startY: y,
      head: [],
      body: bMetaData,
      theme: 'plain',
      styles: { fontSize: 7.5, cellPadding: 2 },
      columnStyles: {
        0: { fontStyle: 'bold', textColor: DARK_TEXT, cellWidth: 40, fillColor: LIGHT_GRAY },
        1: { textColor: DARK_TEXT, fillColor: WHITE },
      },
      margin: { left: marginL, right: marginL },
    });

    y = doc.lastAutoTable.finalY + 8;
    y = sectionTitle(doc as jsPDF, 'METES & BOUNDS TECHNICAL DESCRIPTION', y, pageW);

    const coords = boundary.coordinates;
    const techRows = coords.map((c, i) => {
      const next = coords[(i + 1) % coords.length];
      const dist = haversineDistance(c, next);
      const bearing = bearingDeg(c, next);
      return [
        String(i + 1),
        `Pt.${i + 1}`,
        `Pt.${(i + 1) % coords.length + 1}`,
        formatBearing(bearing),
        dist.toFixed(3),
        c.lat.toFixed(6),
        c.lng.toFixed(6),
      ];
    });

    autoTable(doc, {
      startY: y,
      head: [['Line', 'From', 'To', 'Bearing', 'Distance (m)', 'Northing (Lat)', 'Easting (Lng)']],
      body: techRows,
      theme: 'striped',
      headStyles: { fillColor: DARK_BLUE, textColor: WHITE, fontSize: 7, fontStyle: 'bold', halign: 'center' },
      bodyStyles: { fontSize: 6.5, textColor: DARK_TEXT },
      alternateRowStyles: { fillColor: LIGHT_GRAY },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        1: { halign: 'center', cellWidth: 14 },
        2: { halign: 'center', cellWidth: 14 },
        3: { halign: 'center', cellWidth: 32 },
        4: { halign: 'right', cellWidth: 24 },
        5: { halign: 'right', cellWidth: 28 },
        6: { halign: 'right', cellWidth: 28 },
      },
      margin: { left: marginL, right: marginL },
    });

    y = doc.lastAutoTable.finalY + 8;

    if (y + 60 > pageH - 20) {
      doc.addPage();
      pageHeader(doc as jsPDF, 'VERTEX COORDINATES', projectName, pageW);
      y = 28;
    }

    y = sectionTitle(doc as jsPDF, 'VERTEX COORDINATES (WGS84)', y, pageW);

    autoTable(doc, {
      startY: y,
      head: [['Pt.', 'Latitude (DD)', 'Longitude (DD)', 'Latitude (DMS)', 'Longitude (DMS)']],
      body: coords.map((c, i) => [
        String(i + 1),
        c.lat.toFixed(8),
        c.lng.toFixed(8),
        toDMS(c.lat, true),
        toDMS(c.lng, false),
      ]),
      theme: 'striped',
      headStyles: { fillColor: DARK_BLUE, textColor: WHITE, fontSize: 7, fontStyle: 'bold', halign: 'center' },
      bodyStyles: { fontSize: 6.5, textColor: DARK_TEXT },
      alternateRowStyles: { fillColor: LIGHT_GRAY },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        1: { halign: 'right', cellWidth: 35 },
        2: { halign: 'right', cellWidth: 35 },
        3: { halign: 'center', cellWidth: 40 },
        4: { halign: 'center', cellWidth: 40 },
      },
      margin: { left: marginL, right: marginL },
    });

    y = doc.lastAutoTable.finalY + 8;

    const certY = Math.max(y, pageH - 55);
    doc.setFillColor(...LIGHT_GRAY);
    doc.rect(marginL, certY, contentW, 35, 'F');
    doc.setDrawColor(...BORDER);
    doc.rect(marginL, certY, contentW, 35, 'S');
    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...DARK_TEXT);
    doc.text('SURVEYOR\'S CERTIFICATION', pageW / 2, certY + 6, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...MUTED);
    doc.text(
      `I hereby certify that the above data was collected and computed from actual survey of the parcel described above.`,
      pageW / 2, certY + 12, { align: 'center' }
    );
    const sigW = (contentW - 40) / 3;
    [
      `Surveyor: ${boundary.surveyor_name || surveyorName || '________________________'}`,
      'Date: ________________________',
      'License No.: ________________',
    ].forEach((lbl, i) => {
      const sx = marginL + 10 + i * (sigW + 10);
      doc.setDrawColor(...MUTED);
      doc.line(sx, certY + 28, sx + sigW, certY + 28);
      doc.setFontSize(6);
      doc.setTextColor(...MUTED);
      doc.text(lbl, sx + sigW / 2, certY + 32, { align: 'center' });
    });
  }

  // ─── FEATURE POINTS PAGE ─────────────────────────────────────────────────
  if (featurePoints.length > 0) {
    doc.addPage();
    pageHeader(doc as jsPDF, 'FEATURE POINTS', projectName, pageW);

    y = 28;
    y = sectionTitle(doc as jsPDF, 'SURVEY FEATURE POINTS', y, pageW);

    autoTable(doc, {
      startY: y,
      head: [['#', 'Name', 'Type', 'Description', 'Latitude', 'Longitude', 'Notes']],
      body: featurePoints.map((fp, i) => [
        String(i + 1),
        fp.name,
        fp.feature_type.charAt(0).toUpperCase() + fp.feature_type.slice(1),
        fp.description || '—',
        fp.latitude.toFixed(8),
        fp.longitude.toFixed(8),
        fp.notes || '—',
      ]),
      theme: 'striped',
      headStyles: { fillColor: DARK_BLUE, textColor: WHITE, fontSize: 7, fontStyle: 'bold', halign: 'center' },
      bodyStyles: { fontSize: 7, textColor: DARK_TEXT },
      alternateRowStyles: { fillColor: LIGHT_GRAY },
      columnStyles: {
        0: { halign: 'center', cellWidth: 8 },
        1: { cellWidth: 30 },
        2: { halign: 'center', cellWidth: 22 },
        3: { cellWidth: 35 },
        4: { halign: 'right', cellWidth: 28 },
        5: { halign: 'right', cellWidth: 28 },
      },
      margin: { left: marginL, right: marginL },
    });

    y = doc.lastAutoTable.finalY + 8;
    y = sectionTitle(doc as jsPDF, 'FEATURE POINT COORDINATES (DMS)', y, pageW);

    autoTable(doc, {
      startY: y,
      head: [['#', 'Name', 'Latitude (DMS)', 'Longitude (DMS)']],
      body: featurePoints.map((fp, i) => [
        String(i + 1),
        fp.name,
        toDMS(fp.latitude, true),
        toDMS(fp.longitude, false),
      ]),
      theme: 'striped',
      headStyles: { fillColor: DARK_BLUE, textColor: WHITE, fontSize: 7.5, fontStyle: 'bold', halign: 'center' },
      bodyStyles: { fontSize: 7.5, textColor: DARK_TEXT },
      alternateRowStyles: { fillColor: LIGHT_GRAY },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        1: { cellWidth: 50 },
        2: { halign: 'center', cellWidth: 55 },
        3: { halign: 'center', cellWidth: 55 },
      },
      margin: { left: marginL, right: marginL },
    });
  }

  // ─── FINAL PAGE: SUMMARY & CERTIFICATION ────────────────────────────────
  doc.addPage();
  pageHeader(doc as jsPDF, 'SURVEY SUMMARY & CERTIFICATION', projectName, pageW);

  y = 28;
  y = sectionTitle(doc as jsPDF, 'SURVEY SUMMARY', y, pageW);

  const largestSub = subParcels.reduce<SurveyBoundaryForPdf | null>((a, b) => !a || b.area_sqm > a.area_sqm ? b : a, null);

  const summaryRows: [string, string][] = [
    ['Project Name', projectName],
    ['Total Parcels Surveyed', String(boundaries.length)],
    ['Main Boundary', mainBoundary ? `${mainBoundary.name} — ${mainBoundary.area_ha.toFixed(4)} ha` : 'Not defined'],
    ['Sub-Parcels', subParcels.length > 0 ? subParcels.map(b => b.name).join(', ') : 'None'],
    ['Combined Total Area', `${totalAreaSqm.toFixed(2)} m² / ${totalAreaHa.toFixed(4)} ha`],
    ['Main Boundary Perimeter', `${(mainBoundary?.perimeter_m || 0).toFixed(2)} m`],
    ['Total Feature Points', String(featurePoints.length)],
    ['Coordinate Reference System', 'WGS84 — EPSG:4326'],
    ['Survey Method', 'UAV Photogrammetry / Orthophoto Digitizing'],
    ['Date Prepared', date],
    ['Prepared by', surveyorName || 'Not specified'],
    ...(largestSub ? [['Largest Sub-Parcel', `${largestSub.name} — ${largestSub.area_ha.toFixed(4)} ha`] as [string, string]] : []),
  ];

  autoTable(doc, {
    startY: y,
    head: [],
    body: summaryRows,
    theme: 'plain',
    styles: { fontSize: 8, cellPadding: 3 },
    columnStyles: {
      0: { fontStyle: 'bold', textColor: DARK_TEXT, cellWidth: 60, fillColor: LIGHT_GRAY },
      1: { textColor: DARK_TEXT, fillColor: WHITE },
    },
    margin: { left: marginL, right: marginL },
  });

  y = doc.lastAutoTable.finalY + 12;
  y = sectionTitle(doc as jsPDF, 'OFFICIAL CERTIFICATION', y, pageW);

  doc.setFillColor(...LIGHT_GRAY);
  doc.roundedRect(marginL, y, contentW, 50, 3, 3, 'F');
  doc.setDrawColor(...BORDER);
  doc.roundedRect(marginL, y, contentW, 50, 3, 3, 'S');

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...DARK_TEXT);
  doc.text('CERTIFICATION', pageW / 2, y + 8, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  const certText = `I/We hereby certify that the foregoing survey data including the boundaries, areas, perimeters, and vertex coordinates contained in this Preliminary Survey Return were computed from data actually gathered in the field and that the same was prepared and performed in accordance with the rules and regulations of applicable surveying standards.`;
  const certLines = doc.splitTextToSize(certText, contentW - 20);
  doc.text(certLines, pageW / 2, y + 16, { align: 'center' });

  const sigY = y + 32;
  const sigBoxW = (contentW - 30) / 3;
  [
    { label: 'Prepared By', name: surveyorName },
    { label: 'Checked By', name: '' },
    { label: 'Approved By', name: '' },
  ].forEach((sig, i) => {
    const sx = marginL + 5 + i * (sigBoxW + 10);
    doc.setFillColor(...WHITE);
    doc.rect(sx, sigY, sigBoxW, 14, 'F');
    doc.setDrawColor(...BORDER);
    doc.rect(sx, sigY, sigBoxW, 14, 'S');
    doc.setFontSize(7);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...DARK_TEXT);
    doc.text(sig.label, sx + sigBoxW / 2, sigY + 6, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...MUTED);
    doc.text(sig.name || '________________________', sx + sigBoxW / 2, sigY + 11, { align: 'center' });
  });

  doc.setFontSize(6.5);
  doc.setTextColor(...MUTED);
  doc.setFont('helvetica', 'italic');
  doc.text(
    `Generated by SUKOL — Spatial UAV-based Kontrol for Observation and Land Measurement  |  ${date}`,
    pageW / 2, pageH - 8, { align: 'center' }
  );

  doc.save(`${projectName.replace(/\s+/g, '_')}_Survey_Return_${new Date().toISOString().split('T')[0]}.pdf`);
}
