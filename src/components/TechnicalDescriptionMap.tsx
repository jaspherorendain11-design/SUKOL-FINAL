import { useEffect, useRef, useState } from 'react';
import { Map as MapIcon, Download, Loader2, Printer, ZoomIn, ZoomOut } from 'lucide-react';
import {
  toDMS, haversineDistance, formatQuadrantBearing, bearingDeg,
  buildMetesAndBounds, computeClosureError, type MetesBoundsLine,
} from '../utils/philippineFormatters';
import { wgs84ToPrs92 } from '../utils/coordinateConversion';

export interface TDMapBoundary {
  id: string;
  name: string;
  coordinates: { lat: number; lng: number }[];
  area_sqm: number;
  area_ha: number;
  perimeter_m: number;
  is_main_boundary: boolean;
  land_classification: string | null;
  surveyor_name: string | null;
  surveyed_at: string | null;
}

interface Props {
  boundary: TDMapBoundary;
  projectName: string;
  barangay?: string;
  municipality?: string;
  province?: string;
  island?: string;
  surveyorName?: string;
  surveyorLicenseNo?: string;
  scaleText?: string;
  sheetNo?: string;
  totalSheets?: string;
  surveyDate?: string;
  onCapture?: (dataUrl: string) => void;
}

export default function TechnicalDescriptionMap({
  boundary,
  projectName,
  barangay = '',
  municipality = '',
  province = '',
  island = 'Luzon',
  surveyorName = '',
  surveyorLicenseNo = '',
  scaleText = '1:2000',
  sheetNo = '1',
  totalSheets = '1',
  surveyDate,
  onCapture,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rendering, setRendering] = useState(false);
  const [zoom, setZoom] = useState(1);

  const coords = boundary.coordinates;
  const lines = buildMetesAndBounds(coords);
  const closure = computeClosureError(coords);

  const dateStr = surveyDate
    ? new Date(surveyDate).toLocaleDateString('en-PH', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : new Date().toLocaleDateString('en-PH', { day: '2-digit', month: '2-digit', year: 'numeric' });

  useEffect(() => {
    renderMap();
  }, [boundary, zoom]);

  function computeMapExtent() {
    const lats = coords.map(c => c.lat);
    const lngs = coords.map(c => c.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);
    const padLat = (maxLat - minLat) * 0.18;
    const padLng = (maxLng - minLng) * 0.18;
    return {
      minLat: minLat - padLat,
      maxLat: maxLat + padLat,
      minLng: minLng - padLng,
      maxLng: maxLng + padLng,
    };
  }

  function latlngToCanvas(
    lat: number, lng: number,
    extent: ReturnType<typeof computeMapExtent>,
    mapX: number, mapY: number, mapW: number, mapH: number
  ): [number, number] {
    const x = mapX + ((lng - extent.minLng) / (extent.maxLng - extent.minLng)) * mapW;
    const y = mapY + mapH - ((lat - extent.minLat) / (extent.maxLat - extent.minLat)) * mapH;
    return [x, y];
  }

  async function renderMap() {
    const canvas = canvasRef.current;
    if (!canvas || coords.length < 3) return;
    setRendering(true);

    const W = Math.round(794 * zoom);
    const H = Math.round(1123 * zoom);
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    const sc = zoom;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);

    const OUTER = 20 * sc;
    const INNER = 8 * sc;
    const MAP_X = OUTER + INNER + 10 * sc;
    const MAP_W = W - MAP_X - (OUTER + INNER + 160 * sc);
    const MAP_Y = OUTER + INNER + 10 * sc;
    const MAP_H = H - MAP_Y - (OUTER + INNER + 280 * sc);

    // Outer border (thick)
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 3 * sc;
    ctx.strokeRect(OUTER, OUTER, W - 2 * OUTER, H - 2 * OUTER);
    // Inner border (thin)
    ctx.lineWidth = 1 * sc;
    ctx.strokeRect(OUTER + INNER, OUTER + INNER, W - 2 * (OUTER + INNER), H - 2 * (OUTER + INNER));

    const extent = computeMapExtent();

    // Map area background
    ctx.fillStyle = '#F0F4F8';
    ctx.fillRect(MAP_X, MAP_Y, MAP_W, MAP_H);
    ctx.strokeStyle = '#333333';
    ctx.lineWidth = 1 * sc;
    ctx.strokeRect(MAP_X, MAP_Y, MAP_W, MAP_H);

    // Grid lines
    const GRID_INTERVALS = 5;
    ctx.strokeStyle = 'rgba(100,130,180,0.35)';
    ctx.lineWidth = 0.5 * sc;
    ctx.setLineDash([3 * sc, 4 * sc]);
    for (let i = 1; i < GRID_INTERVALS; i++) {
      const gx = MAP_X + (i / GRID_INTERVALS) * MAP_W;
      ctx.beginPath(); ctx.moveTo(gx, MAP_Y); ctx.lineTo(gx, MAP_Y + MAP_H); ctx.stroke();
      const gy = MAP_Y + (i / GRID_INTERVALS) * MAP_H;
      ctx.beginPath(); ctx.moveTo(MAP_X, gy); ctx.lineTo(MAP_X + MAP_W, gy); ctx.stroke();
    }
    ctx.setLineDash([]);

    // Coordinate ticks on border
    ctx.fillStyle = '#333333';
    ctx.font = `${7 * sc}px "Courier New", monospace`;
    ctx.textAlign = 'center';
    for (let i = 0; i <= GRID_INTERVALS; i++) {
      const lat = extent.minLat + (i / GRID_INTERVALS) * (extent.maxLat - extent.minLat);
      const lng = extent.minLng + (i / GRID_INTERVALS) * (extent.maxLng - extent.minLng);
      const gx = MAP_X + (i / GRID_INTERVALS) * MAP_W;
      const gy = MAP_Y + MAP_H - (i / GRID_INTERVALS) * MAP_H;

      ctx.fillText(toDMS(lng, false).substring(0, 10), gx, MAP_Y - 5 * sc);
      ctx.textAlign = 'right';
      ctx.fillText(toDMS(lat, true).substring(0, 10), MAP_X - 4 * sc, gy + 3 * sc);
      ctx.textAlign = 'center';

      // tick marks
      ctx.strokeStyle = '#333';
      ctx.lineWidth = 1.5 * sc;
      ctx.beginPath(); ctx.moveTo(gx, MAP_Y); ctx.lineTo(gx, MAP_Y - 5 * sc); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(gx, MAP_Y + MAP_H); ctx.lineTo(gx, MAP_Y + MAP_H + 5 * sc); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(MAP_X, gy); ctx.lineTo(MAP_X - 5 * sc, gy); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(MAP_X + MAP_W, gy); ctx.lineTo(MAP_X + MAP_W + 5 * sc, gy); ctx.stroke();
    }

    // Polygon fill
    ctx.beginPath();
    coords.forEach((c, i) => {
      const [x, y] = latlngToCanvas(c.lat, c.lng, extent, MAP_X, MAP_Y, MAP_W, MAP_H);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(220, 38, 38, 0.10)';
    ctx.fill();

    // Main boundary line (red, thick)
    ctx.strokeStyle = '#DC2626';
    ctx.lineWidth = 2.5 * sc;
    ctx.setLineDash([]);
    ctx.beginPath();
    coords.forEach((c, i) => {
      const [x, y] = latlngToCanvas(c.lat, c.lng, extent, MAP_X, MAP_Y, MAP_W, MAP_H);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();

    // Corner points and labels
    ctx.font = `${9 * sc}px "Arial", sans-serif`;
    ctx.textAlign = 'center';
    coords.forEach((c, i) => {
      const [x, y] = latlngToCanvas(c.lat, c.lng, extent, MAP_X, MAP_Y, MAP_W, MAP_H);
      ctx.fillStyle = '#000000';
      ctx.beginPath();
      ctx.arc(x, y, 4 * sc, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(x, y, 2.5 * sc, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#000000';
      ctx.font = `bold ${9 * sc}px Arial`;
      ctx.fillText(String(i + 1), x, y - 7 * sc);
    });

    // Area label inside polygon
    const cx = coords.reduce((s, c) => s + c.lng, 0) / coords.length;
    const cy = coords.reduce((s, c) => s + c.lat, 0) / coords.length;
    const [labelX, labelY] = latlngToCanvas(cy, cx, extent, MAP_X, MAP_Y, MAP_W, MAP_H);
    ctx.fillStyle = 'rgba(220,38,38,0.75)';
    ctx.font = `bold ${10 * sc}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText(boundary.name.toUpperCase(), labelX, labelY - 6 * sc);
    ctx.font = `${9 * sc}px Arial`;
    ctx.fillText(`${boundary.area_ha.toFixed(4)} ha`, labelX, labelY + 8 * sc);
    ctx.fillStyle = '#DC2626';
    ctx.font = `${8 * sc}px Arial`;
    ctx.fillText(`(${boundary.area_sqm.toFixed(2)} sq.m.)`, labelX, labelY + 20 * sc);

    // North Arrow (top-right of map area)
    const NAX = MAP_X + MAP_W + 14 * sc;
    const NAY = MAP_Y + 30 * sc;
    ctx.fillStyle = '#1E3A5F';
    ctx.font = `bold ${10 * sc}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText('N', NAX, NAY - 22 * sc);
    ctx.strokeStyle = '#1E3A5F';
    ctx.lineWidth = 1.5 * sc;
    ctx.beginPath(); ctx.moveTo(NAX, NAY - 18 * sc); ctx.lineTo(NAX, NAY + 8 * sc); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(NAX, NAY - 18 * sc);
    ctx.lineTo(NAX - 5 * sc, NAY + 2 * sc);
    ctx.lineTo(NAX, NAY - 5 * sc);
    ctx.lineTo(NAX + 5 * sc, NAY + 2 * sc);
    ctx.closePath();
    ctx.fillStyle = '#1E3A5F';
    ctx.fill();
    ctx.strokeStyle = '#1E3A5F';
    ctx.stroke();

    // ─── TITLE BLOCK (lower right) ───────────────────────────────────
    const TB_X = MAP_X + MAP_W + 6 * sc;
    const TB_Y = MAP_Y + 80 * sc;
    const TB_W = 140 * sc;
    const TB_H = MAP_H - 80 * sc;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5 * sc;
    ctx.strokeRect(TB_X, TB_Y, TB_W, TB_H);

    const drawTitleRow = (y: number, label: string, value: string, labelH = 16, bold = false) => {
      ctx.fillStyle = '#E8EEF6';
      ctx.fillRect(TB_X + 1, y, TB_W - 2, labelH * sc);
      ctx.strokeStyle = '#AAAAAA';
      ctx.lineWidth = 0.5 * sc;
      ctx.strokeRect(TB_X + 1, y, TB_W - 2, labelH * sc);
      ctx.fillStyle = '#334155';
      ctx.font = `${7 * sc}px Arial`;
      ctx.textAlign = 'left';
      ctx.fillText(label.toUpperCase(), TB_X + 4 * sc, y + 7 * sc);
      ctx.fillStyle = '#0A1628';
      ctx.font = `${bold ? 'bold ' : ''}${8 * sc}px Arial`;
      ctx.fillText(value, TB_X + 4 * sc, y + 14 * sc);
    };

    // Title block header
    ctx.fillStyle = '#1E3A5F';
    ctx.fillRect(TB_X + 1, TB_Y + 1, TB_W - 2, 22 * sc);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `bold ${8 * sc}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText('TECHNICAL', TB_X + TB_W / 2, TB_Y + 9 * sc);
    ctx.fillText('DESCRIPTION', TB_X + TB_W / 2, TB_Y + 18 * sc);

    let rowY = TB_Y + 25 * sc;
    const rows: [string, string, boolean?][] = [
      ['Project', projectName.substring(0, 18), true],
      ['Location', `${barangay}${barangay ? ',' : ''} ${municipality}`.trim()],
      ['Province', province],
      ['Island', island],
      ['Scale', scaleText],
      ['Sheet No.', `${sheetNo} of ${totalSheets}`],
      ['Date Surveyed', dateStr],
      ['Area', `${boundary.area_ha.toFixed(4)} ha`],
      ['Perimeter', `${boundary.perimeter_m.toFixed(2)} m`],
      ['Surveyor', surveyorName.substring(0, 18)],
      ['License No.', surveyorLicenseNo || 'GE-_______'],
      ['Coord. System', 'PRS92/WGS84'],
    ];

    for (const [lbl, val, bold] of rows) {
      drawTitleRow(rowY, lbl, val, 16, bold);
      rowY += 16 * sc;
    }

    // Signature blocks at bottom of title block
    ctx.strokeStyle = '#AAAAAA';
    ctx.lineWidth = 0.5 * sc;
    const sigY = TB_Y + TB_H - 50 * sc;
    ctx.strokeRect(TB_X + 1, sigY, TB_W - 2, 50 * sc);
    ctx.fillStyle = '#334155';
    ctx.font = `${7 * sc}px Arial`;
    ctx.textAlign = 'center';
    ctx.fillText('VERIFIED BY:', TB_X + TB_W / 4, sigY + 8 * sc);
    ctx.fillText('APPROVED BY:', TB_X + (3 * TB_W) / 4, sigY + 8 * sc);
    // Signature lines
    ctx.strokeStyle = '#555555';
    ctx.lineWidth = 0.7 * sc;
    ctx.beginPath(); ctx.moveTo(TB_X + 4 * sc, sigY + 38 * sc); ctx.lineTo(TB_X + TB_W / 2 - 4 * sc, sigY + 38 * sc); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(TB_X + TB_W / 2 + 4 * sc, sigY + 38 * sc); ctx.lineTo(TB_X + TB_W - 4 * sc, sigY + 38 * sc); ctx.stroke();

    // ─── LEGEND BOX (lower left) ────────────────────────────────────
    const LG_X = MAP_X;
    const LG_Y = MAP_Y + MAP_H + 14 * sc;
    const LG_W = MAP_W * 0.45;
    const LG_H = 60 * sc;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1 * sc;
    ctx.strokeRect(LG_X, LG_Y, LG_W, LG_H);

    ctx.fillStyle = '#1E3A5F';
    ctx.fillRect(LG_X + 1, LG_Y + 1, LG_W - 2, 14 * sc);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `bold ${8 * sc}px Arial`;
    ctx.textAlign = 'left';
    ctx.fillText('LEGEND', LG_X + 4 * sc, LG_Y + 10 * sc);

    const legendItems = [
      { color: '#DC2626', dash: false, label: 'Main Boundary' },
      { color: '#000000', dash: true, label: 'Adjoining Parcels' },
      { color: '#2563EB', dash: true, dotted: true, label: 'Tie Line' },
    ];
    legendItems.forEach((item, i) => {
      const ly = LG_Y + 18 * sc + i * 13 * sc;
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 1.5 * sc;
      if (item.dash) ctx.setLineDash([4 * sc, 3 * sc]);
      else ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(LG_X + 5 * sc, ly); ctx.lineTo(LG_X + 22 * sc, ly); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#111111';
      ctx.font = `${8 * sc}px Arial`;
      ctx.fillText(item.label, LG_X + 25 * sc, ly + 3 * sc);
    });

    // Corner point legend
    const cpX = LG_X + LG_W / 2 + 5 * sc;
    const cpY = LG_Y + 22 * sc;
    ctx.fillStyle = '#000000';
    ctx.beginPath(); ctx.arc(cpX, cpY, 3.5 * sc, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath(); ctx.arc(cpX, cpY, 2 * sc, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#111111';
    ctx.font = `${8 * sc}px Arial`;
    ctx.fillText('Corner Point', cpX + 8 * sc, cpY + 3 * sc);

    // GCP legend
    const gcpX = cpX;
    const gcpY = cpY + 14 * sc;
    ctx.strokeStyle = '#2563EB';
    ctx.fillStyle = 'transparent';
    ctx.lineWidth = 1.5 * sc;
    ctx.beginPath();
    ctx.moveTo(gcpX, gcpY - 5 * sc);
    ctx.lineTo(gcpX - 5 * sc, gcpY + 4 * sc);
    ctx.lineTo(gcpX + 5 * sc, gcpY + 4 * sc);
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = '#2563EB';
    ctx.beginPath();
    ctx.moveTo(gcpX - 4 * sc, gcpY); ctx.lineTo(gcpX + 4 * sc, gcpY);
    ctx.moveTo(gcpX, gcpY - 4 * sc); ctx.lineTo(gcpX, gcpY + 4 * sc);
    ctx.stroke();
    ctx.fillStyle = '#111111';
    ctx.fillText('Control Point (GCP)', gcpX + 8 * sc, gcpY + 3 * sc);

    // ─── CLOSURE & AREA box (below legend) ───────────────────────────
    const CA_X = LG_X + LG_W + 10 * sc;
    const CA_Y = LG_Y;
    const CA_W = MAP_W * 0.50 - 10 * sc;
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1 * sc;
    ctx.strokeRect(CA_X, CA_Y, CA_W, LG_H);
    ctx.fillStyle = '#1E3A5F';
    ctx.fillRect(CA_X + 1, CA_Y + 1, CA_W - 2, 14 * sc);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `bold ${8 * sc}px Arial`;
    ctx.textAlign = 'left';
    ctx.fillText('SURVEY DATA', CA_X + 4 * sc, CA_Y + 10 * sc);
    ctx.fillStyle = '#111111';
    ctx.font = `${8 * sc}px Arial`;
    ctx.fillText(`AREA: ${boundary.area_sqm.toFixed(2)} sq.m. / ${boundary.area_ha.toFixed(4)} ha`, CA_X + 4 * sc, CA_Y + 24 * sc);
    ctx.fillText(`PERIMETER: ${boundary.perimeter_m.toFixed(3)} m`, CA_X + 4 * sc, CA_Y + 35 * sc);
    ctx.fillText(`LINEAR ERROR OF CLOSURE: ${closure.ratio}`, CA_X + 4 * sc, CA_Y + 46 * sc);
    ctx.fillText(`COORDINATE SYSTEM: PRS92 / WGS84`, CA_X + 4 * sc, CA_Y + 57 * sc);

    setRendering(false);

    if (onCapture) {
      onCapture(canvas.toDataURL('image/png', 1.0));
    }
  }

  async function downloadPNG() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png', 1.0);
    a.download = `TD_Map_${boundary.name.replace(/\s+/g, '_')}.png`;
    a.click();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Controls */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <MapIcon style={{ width: 15, height: 15, color: '#DC2626' }} />
          <h4 style={{ fontSize: 13, fontWeight: 700, color: '#F1F5F9', margin: 0 }}>Technical Description Map</h4>
          <span style={{ fontSize: 10, color: '#475569', background: 'rgba(255,255,255,0.05)', padding: '2px 8px', borderRadius: 4 }}>DENR Style</span>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button onClick={() => setZoom(z => Math.max(0.5, z - 0.25))} style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: '#94A3B8', cursor: 'pointer' }}>
            <ZoomOut style={{ width: 13, height: 13 }} />
          </button>
          <span style={{ fontSize: 11, color: '#475569', minWidth: 40, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
          <button onClick={() => setZoom(z => Math.min(2, z + 0.25))} style={{ padding: '5px 8px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.1)', background: 'transparent', color: '#94A3B8', cursor: 'pointer' }}>
            <ZoomIn style={{ width: 13, height: 13 }} />
          </button>
          {rendering && <Loader2 style={{ width: 14, height: 14, color: '#00D4FF' }} className="animate-spin" />}
          <button
            onClick={downloadPNG}
            style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '6px 14px', fontSize: 11, fontWeight: 700, borderRadius: 8, border: '1px solid rgba(220,38,38,0.4)', color: '#F87171', background: 'rgba(220,38,38,0.08)', cursor: 'pointer' }}
          >
            <Download style={{ width: 13, height: 13 }} /> Download PNG
          </button>
        </div>
      </div>

      {/* Canvas preview */}
      <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: 700, border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, background: '#1E293B' }}>
        <canvas
          ref={canvasRef}
          style={{ display: 'block', margin: '0 auto' }}
        />
      </div>

      {/* Technical Description Table */}
      <div style={{ border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12, overflow: 'hidden' }}>
        <div style={{ padding: '10px 16px', background: '#1E3A5F', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#FFFFFF', letterSpacing: '0.08em' }}>TECHNICAL DESCRIPTION TABLE — {boundary.name.toUpperCase()}</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11, fontFamily: '"Courier New", monospace' }}>
            <thead>
              <tr style={{ background: '#0F2744' }}>
                {['Station', 'Latitude (N)', 'Longitude (E)', 'Line', 'Distance (m)', 'Bearing'].map(h => (
                  <th key={h} style={{ padding: '8px 12px', textAlign: 'center', color: '#93C5FD', fontWeight: 700, fontSize: 10, letterSpacing: '0.07em', textTransform: 'uppercase', borderRight: '1px solid rgba(255,255,255,0.07)', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lines.map((line, i) => (
                <tr key={i} style={{ background: i % 2 === 0 ? 'rgba(15,39,68,0.5)' : 'transparent', borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                  <td style={{ padding: '7px 12px', textAlign: 'center', color: '#FCD34D', fontWeight: 700, borderRight: '1px solid rgba(255,255,255,0.06)' }}>{line.station}</td>
                  <td style={{ padding: '7px 12px', textAlign: 'center', color: '#94A3B8', borderRight: '1px solid rgba(255,255,255,0.06)' }}>{line.latDMS}</td>
                  <td style={{ padding: '7px 12px', textAlign: 'center', color: '#94A3B8', borderRight: '1px solid rgba(255,255,255,0.06)' }}>{line.lonDMS}</td>
                  <td style={{ padding: '7px 12px', textAlign: 'center', color: '#60A5FA', borderRight: '1px solid rgba(255,255,255,0.06)' }}>{line.fromPt}-{line.toPt}</td>
                  <td style={{ padding: '7px 12px', textAlign: 'right', color: '#34D399', borderRight: '1px solid rgba(255,255,255,0.06)' }}>{line.distance.toFixed(3)}</td>
                  <td style={{ padding: '7px 12px', textAlign: 'center', color: '#F1F5F9' }}>{line.bearing}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ background: '#0F2744', borderTop: '2px solid #1E3A5F' }}>
                <td colSpan={4} style={{ padding: '8px 12px', color: '#93C5FD', fontWeight: 700, fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                  TOTALS / CLOSURE
                </td>
                <td style={{ padding: '8px 12px', textAlign: 'right', color: '#34D399', fontWeight: 700 }}>
                  {boundary.perimeter_m.toFixed(3)} m
                </td>
                <td style={{ padding: '8px 12px', color: '#FCD34D', fontSize: 10 }}>
                  LEC: {closure.ratio}
                </td>
              </tr>
              <tr style={{ background: 'rgba(15,39,68,0.5)' }}>
                <td colSpan={6} style={{ padding: '8px 12px', color: '#94A3B8', fontSize: 10 }}>
                  AREA: <strong style={{ color: '#F1F5F9' }}>{boundary.area_sqm.toFixed(2)} SQUARE METERS</strong> or{' '}
                  <strong style={{ color: '#34D399' }}>{boundary.area_ha.toFixed(4)} HECTARES</strong>, more or less.{' '}
                  <span style={{ color: '#475569' }}>· Coordinate System: WGS84 / PRS92 · Datum: Philippine Reference System 1992</span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* PRS92 Coordinates Table */}
      <div style={{ border: '1px solid rgba(59,130,246,0.2)', borderRadius: 12, overflow: 'hidden' }}>
        <div style={{ padding: '10px 16px', background: 'rgba(15,39,68,0.8)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 11, fontWeight: 700, color: '#93C5FD', letterSpacing: '0.08em' }}>CORNER COORDINATES — PRS92 (PTM)</span>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
            <thead>
              <tr style={{ background: 'rgba(0,0,0,0.3)' }}>
                {['Corner', 'Lat (DD)', 'Lon (DD)', 'Lat (DMS)', 'Lon (DMS)', 'Easting (m)', 'Northing (m)', 'Zone'].map(h => (
                  <th key={h} style={{ padding: '7px 12px', textAlign: 'center', color: '#475569', fontWeight: 600, fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.07em', whiteSpace: 'nowrap' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {coords.map((c, i) => {
                let prs = null;
                try { prs = wgs84ToPrs92(c.lat, c.lng); } catch {}
                return (
                  <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', background: i % 2 === 0 ? 'rgba(255,255,255,0.01)' : 'transparent' }}>
                    <td style={{ padding: '6px 12px', textAlign: 'center', color: '#FCD34D', fontWeight: 700, fontFamily: 'monospace' }}>{i + 1}</td>
                    <td style={{ padding: '6px 12px', textAlign: 'right', color: '#94A3B8', fontFamily: 'monospace' }}>{c.lat.toFixed(8)}</td>
                    <td style={{ padding: '6px 12px', textAlign: 'right', color: '#94A3B8', fontFamily: 'monospace' }}>{c.lng.toFixed(8)}</td>
                    <td style={{ padding: '6px 12px', textAlign: 'center', color: '#60A5FA', fontFamily: 'monospace' }}>{toDMS(c.lat, true)}</td>
                    <td style={{ padding: '6px 12px', textAlign: 'center', color: '#60A5FA', fontFamily: 'monospace' }}>{toDMS(c.lng, false)}</td>
                    <td style={{ padding: '6px 12px', textAlign: 'right', color: '#34D399', fontFamily: 'monospace' }}>{prs ? prs.easting.toFixed(3) : '—'}</td>
                    <td style={{ padding: '6px 12px', textAlign: 'right', color: '#34D399', fontFamily: 'monospace' }}>{prs ? prs.northing.toFixed(3) : '—'}</td>
                    <td style={{ padding: '6px 12px', textAlign: 'center', color: '#475569', fontFamily: 'monospace' }}>{prs ? `Zone ${prs.zone}` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
