import { useEffect, useRef, useState, useCallback, MutableRefObject } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet-draw/dist/leaflet.draw.css';
import 'leaflet-draw';
// @ts-expect-error - no types
import parseGeoraster from 'georaster';
// @ts-expect-error - no types
import GeoRasterLayer from 'georaster-layer-for-leaflet';
import { AlertCircle, Loader2 } from 'lucide-react';

export interface DrawnBoundary {
  coordinates: { lat: number; lng: number }[];
  area_sqm: number;
  area_ha: number;
  perimeter_m: number;
  leafletId: number;
}

export interface ExistingBoundary {
  id: string;
  name: string;
  coordinates: { lat: number; lng: number }[];
  area_sqm: number;
  area_ha: number;
  perimeter_m: number;
  is_main_boundary: boolean;
  boundary_type: string;
  color?: string;
}

export interface FeaturePoint {
  id: string;
  name: string;
  description: string | null;
  feature_type: string;
  latitude: number;
  longitude: number;
  notes: string | null;
}

export type MapTool = 'pan' | 'draw' | 'edit' | 'delete' | 'measure' | 'point';

interface SurveyMapProps {
  orthophotoUrl: string | null;
  projectLocation: { latitude: number; longitude: number } | null;
  existingBoundaries: ExistingBoundary[];
  featurePoints?: FeaturePoint[];
  drawingEnabled: boolean;
  activeTool?: MapTool;
  onToolChange?: (tool: MapTool) => void;
  onBoundaryDrawn: (boundary: DrawnBoundary) => void;
  onBoundaryEdited: (id: string, coordinates: { lat: number; lng: number }[], area_sqm: number, area_ha: number, perimeter_m: number) => void;
  onBoundaryDeleted: (id: string) => void;
  onBoundarySelected: (id: string | null) => void;
  onFeaturePointPlaced?: (lat: number, lng: number) => void;
  selectedBoundaryId: string | null;
  onResetView?: () => void;
  resetViewTrigger?: number;
  captureRef?: MutableRefObject<(() => Promise<string | null>) | null>;
}

type OrthoState = 'idle' | 'loading' | 'loaded' | 'error';

export function computeArea(latlngs: L.LatLng[]): number {
  if (latlngs.length < 3) return 0;
  const R = 6371000;
  let area = 0;
  const n = latlngs.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const xi = (latlngs[i].lng * Math.PI) / 180;
    const yi = (latlngs[i].lat * Math.PI) / 180;
    const xj = (latlngs[j].lng * Math.PI) / 180;
    const yj = (latlngs[j].lat * Math.PI) / 180;
    area += (xj - xi) * (2 + Math.sin(yi) + Math.sin(yj));
  }
  return Math.abs((area * R * R) / 2);
}

export function computePerimeter(latlngs: L.LatLng[]): number {
  if (latlngs.length < 2) return 0;
  const R = 6371000;
  let perimeter = 0;
  for (let i = 0; i < latlngs.length; i++) {
    const next = latlngs[(i + 1) % latlngs.length];
    const lat1 = (latlngs[i].lat * Math.PI) / 180;
    const lat2 = (next.lat * Math.PI) / 180;
    const dLat = lat2 - lat1;
    const dLng = ((next.lng - latlngs[i].lng) * Math.PI) / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
    perimeter += R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  return perimeter;
}

export function formatArea(sqm: number): string {
  if (sqm >= 10000) return `${(sqm / 10000).toFixed(4)} ha`;
  return `${sqm.toFixed(2)} m²`;
}

export function formatDistance(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(3)} km`;
  return `${m.toFixed(2)} m`;
}

function offsetPolyline(
  coords: { lat: number; lng: number }[],
  offsetMeters: number
): L.LatLng[] {
  return coords.map((coord, i) => {
    const prev = coords[(i - 1 + coords.length) % coords.length];
    const next = coords[(i + 1) % coords.length];

    const dlat = next.lat - prev.lat;
    const dlng = next.lng - prev.lng;
    const len = Math.sqrt(dlat * dlat + dlng * dlng) || 1;

    const nlat = -dlng / len;
    const nlng = dlat / len;

    const mPerDegLat = 111320;
    const mPerDegLng = 111320 * Math.cos(coord.lat * Math.PI / 180);

    return L.latLng(
      coord.lat + nlat * offsetMeters / mPerDegLat,
      coord.lng + nlng * offsetMeters / mPerDegLng
    );
  });
}

function createBoundaryTooltip(name: string, area_sqm: number, perimeter_m: number): string {
  return `<div style="font-family:Inter,sans-serif;min-width:160px;padding:2px">
    <div style="font-weight:700;font-size:12px;margin-bottom:6px;color:#1e293b;border-bottom:1px solid #e2e8f0;padding-bottom:4px">${name}</div>
    <div style="font-size:11px;color:#475569;margin-bottom:2px">Area: <b style="color:#1d4ed8">${formatArea(area_sqm)}</b></div>
    <div style="font-size:11px;color:#475569">Perimeter: <b style="color:#065f46">${formatDistance(perimeter_m)}</b></div>
  </div>`;
}

const MAIN_BOUNDARY_COLOR = '#dc2626';
const SUB_PARCEL_COLORS = [
  '#2563eb', '#059669', '#d97706', '#0891b2', '#db2777',
  '#65a30d', '#ea580c', '#4f46e5', '#0d9488', '#7c2d12',
];

export function getBoundaryColor(index: number, isMain = false): string {
  if (isMain) return MAIN_BOUNDARY_COLOR;
  return SUB_PARCEL_COLORS[index % SUB_PARCEL_COLORS.length];
}

const FEATURE_ICONS: Record<string, string> = {
  tree: '🌳',
  building: '🏠',
  road: '🛣️',
  marker: '📍',
  water: '💧',
  fence: '🚧',
  other: '📌',
};

function createFeatureIcon(type: string): L.DivIcon {
  const icon = FEATURE_ICONS[type] || FEATURE_ICONS.other;
  return L.divIcon({
    className: '',
    html: `<div style="font-size:18px;line-height:1;filter:drop-shadow(0 1px 3px rgba(0,0,0,0.5));cursor:pointer">${icon}</div>`,
    iconAnchor: [9, 18],
    iconSize: [20, 20],
  });
}

export default function SurveyMap({
  orthophotoUrl,
  projectLocation,
  existingBoundaries,
  featurePoints = [],
  drawingEnabled,
  activeTool = 'pan',
  onToolChange = () => {},
  onBoundaryDrawn,
  onBoundaryEdited,
  onBoundaryDeleted,
  onBoundarySelected,
  onFeaturePointPlaced = () => {},
  selectedBoundaryId,
  onResetView: _onResetView,
  resetViewTrigger = 0,
  captureRef,
}: SurveyMapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const georasterLayerRef = useRef<L.Layer | null>(null);
  const georasterBoundsRef = useRef<L.LatLngBounds | null>(null);
  const drawControlRef = useRef<L.Control.Draw | null>(null);
  const drawHandlerRef = useRef<{ disable: () => void } | null>(null);
  const customDrawLayerRef = useRef<L.FeatureGroup | null>(null);
  const customDrawPointsRef = useRef<L.LatLng[]>([]);
  const customDrawPolyRef = useRef<L.Polygon | null>(null);
  const customDrawPreviewRef = useRef<L.Polyline | null>(null);
  const customDrawMarkersRef = useRef<L.CircleMarker[]>([]);
  const editableBoundariesRef = useRef<L.FeatureGroup | null>(null);
  const existingLayersRef = useRef<Map<string, L.Polygon>>(new Map());
  const labelLayersRef = useRef<Map<string, L.Marker>>(new Map());
  const polygonBordersRef = useRef<L.LayerGroup | null>(null);
  const featureLayersRef = useRef<Map<string, L.Marker>>(new Map());
  const measureLayerRef = useRef<L.FeatureGroup | null>(null);
  const measurePointsRef = useRef<L.LatLng[]>([]);
  const measureTooltipRef = useRef<L.Marker | null>(null);
  const activeToolRef = useRef<MapTool>(activeTool);
  const prevToolRef = useRef<MapTool>(activeTool);
  const prevSelectedBoundaryRef = useRef<string | null>(selectedBoundaryId);
  const orthoLoadCancelRef = useRef<{ cancelled: boolean }>({ cancelled: false });

  const onBoundaryDrawnRef = useRef(onBoundaryDrawn);
  const onBoundaryEditedRef = useRef(onBoundaryEdited);
  const onBoundaryDeletedRef = useRef(onBoundaryDeleted);
  const onBoundarySelectedRef = useRef(onBoundarySelected);
  const onToolChangeRef = useRef(onToolChange);
  const onFeaturePointPlacedRef = useRef(onFeaturePointPlaced);

  useEffect(() => { onBoundaryDrawnRef.current = onBoundaryDrawn; }, [onBoundaryDrawn]);
  useEffect(() => { onBoundaryEditedRef.current = onBoundaryEdited; }, [onBoundaryEdited]);
  useEffect(() => { onBoundaryDeletedRef.current = onBoundaryDeleted; }, [onBoundaryDeleted]);
  useEffect(() => { onBoundarySelectedRef.current = onBoundarySelected; }, [onBoundarySelected]);
  useEffect(() => { onToolChangeRef.current = onToolChange; }, [onToolChange]);
  useEffect(() => { activeToolRef.current = activeTool; }, [activeTool]);
  useEffect(() => { onFeaturePointPlacedRef.current = onFeaturePointPlaced; }, [onFeaturePointPlaced]);

  const [orthoState, setOrthoState] = useState<OrthoState>('idle');
  const [orthoError, setOrthoError] = useState<string | null>(null);
  const [liveArea, setLiveArea] = useState<{ sqm: number; pts: number } | null>(null);
  const [measureDist, setMeasureDist] = useState<number | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  const defaultCenter: [number, number] = projectLocation
    ? [projectLocation.latitude, projectLocation.longitude]
    : [14.5995, 120.9842];

  const clearMeasure = useCallback((map: L.Map) => {
    const ml = measureLayerRef.current;
    if (ml) { ml.clearLayers(); }
    measurePointsRef.current = [];
    if (measureTooltipRef.current) {
      map.removeLayer(measureTooltipRef.current);
      measureTooltipRef.current = null;
    }
    setMeasureDist(null);
  }, []);

  const clearCustomDraw = useCallback((map: L.Map) => {
    const dl = customDrawLayerRef.current;
    if (dl) { dl.clearLayers(); }
    customDrawPointsRef.current = [];
    customDrawPolyRef.current = null;
    customDrawPreviewRef.current = null;
    customDrawMarkersRef.current = [];
    setIsDrawing(false);
    setLiveArea(null);
    map.getContainer().style.cursor = '';
  }, []);

  const stopCurrentDrawControl = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    if (drawHandlerRef.current) {
      try { drawHandlerRef.current.disable(); } catch (_) { /* ignore */ }
      drawHandlerRef.current = null;
    }
    if (drawControlRef.current) {
      try { map.removeControl(drawControlRef.current); } catch (_) { /* ignore */ }
      drawControlRef.current = null;
    }
    // Explicitly disable per-layer editing state so Leaflet-Draw vertex
    // handles don't linger as orphaned DOM elements after tool changes.
    const eg = editableBoundariesRef.current;
    if (eg) {
      eg.eachLayer((layer) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const editable = layer as any;
        if (editable.editing?._enabled) {
          try { editable.editing.disable(); } catch (_) { /* ignore */ }
        }
      });
    }
  }, []);

  const loadOrthophoto = useCallback(async (map: L.Map, url: string) => {
    if (!url || url === 'undefined' || url === 'null' || url.trim() === '') {
      setOrthoState('idle');
      return;
    }

    orthoLoadCancelRef.current.cancelled = true;
    const token = { cancelled: false };
    orthoLoadCancelRef.current = token;

    if (georasterLayerRef.current) {
      map.removeLayer(georasterLayerRef.current);
      georasterLayerRef.current = null;
    }
    setOrthoState('loading');
    setOrthoError(null);
    try {
      const res = await fetch(url);
      if (res.status === 404) {
        if (token.cancelled) return;
        setOrthoState('idle');
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
      const contentType = res.headers.get('content-type') ?? '';
      if (contentType.includes('text/html')) {
        throw new Error('Server returned HTML instead of image data. Check the orthophoto URL.');
      }
      const buf = await res.arrayBuffer();
      if (token.cancelled) return;
      const georaster = await parseGeoraster(buf);
      if (token.cancelled) return;
      const bandCount = georaster.numberOfRasters ?? 4;
      const nodataValue = georaster.noDataValue ?? null;

      const layer = new GeoRasterLayer({
        georaster,
        opacity: 0.9,
        resolution: 512,
        maxNativeZoom: 22,
        maxZoom: 22,
        pane: 'tilePane',
        zIndex: 10,
        pixelValuesToColorFn: (pixelValues: number[]) => {
          if (!pixelValues || pixelValues.length === 0) return 'rgba(0,0,0,0)';
          if (nodataValue !== null && pixelValues[0] === nodataValue) return 'rgba(0,0,0,0)';
          if (bandCount >= 4) {
            const [r, g, b, a] = pixelValues;
            if (a === 0 || a === null || a === undefined) return 'rgba(0,0,0,0)';
            const rr = Math.min(255, Math.max(0, Math.round(r)));
            const gg = Math.min(255, Math.max(0, Math.round(g)));
            const bb = Math.min(255, Math.max(0, Math.round(b)));
            return `rgba(${rr},${gg},${bb},${a / 255})`;
          }
          if (bandCount === 3) {
            const [r, g, b] = pixelValues;
            if (r === null || r === undefined) return 'rgba(0,0,0,0)';
            if (r === 0 && g === 0 && b === 0) return 'rgba(0,0,0,0)';
            return `rgba(${Math.min(255,Math.max(0,Math.round(r)))},${Math.min(255,Math.max(0,Math.round(g)))},${Math.min(255,Math.max(0,Math.round(b)))},1)`;
          }
          const v = pixelValues[0];
          if (v === null || v === undefined || v === nodataValue) return 'rgba(0,0,0,0)';
          const normalized = Math.min(255, Math.max(0, Math.round(v)));
          return `rgba(${normalized},${normalized},${normalized},1)`;
        },
      });
      georasterLayerRef.current = layer;
      layer.addTo(map);
      const bounds = (layer as L.Layer & { getBounds?: () => L.LatLngBounds }).getBounds?.();
      if (bounds?.isValid()) {
        georasterBoundsRef.current = bounds;
        map.fitBounds(bounds, { padding: [20, 20] });

        // Draw orthophoto boundary using actual georaster extent
        try {
          const g = georaster as {
            xmin: number; xmax: number;
            ymin: number; ymax: number;
          };

          const swLat = g.ymin;
          const swLng = g.xmin;
          const neLat = g.ymax;
          const neLng = g.xmax;

          if (swLat && swLng && neLat && neLng) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const outlineRect = (L as any).rectangle(
              [[swLat, swLng], [neLat, neLng]],
              {
                color: '#00D4FF',
                weight: 2,
                opacity: 0.9,
                fill: false,
                dashArray: '6 3',
                interactive: false,
              }
            );
            outlineRect.addTo(map);
            outlineRect.bindTooltip(
              '<div style="font-family:Inter,sans-serif;font-size:11px;color:#00D4FF;font-weight:600;padding:2px 4px">📷 Orthophoto boundary</div>',
              { sticky: true, opacity: 0.95 }
            );
          }
        } catch {
          // skip outline if fails
        }
      }
      setOrthoState('loaded');
    } catch (err) {
      if (token.cancelled) return;
      setOrthoError(err instanceof Error ? err.message : 'Failed to load orthophoto');
      setOrthoState('error');
    }
  }, []);

  const addLabelMarker = useCallback((map: L.Map, boundary: ExistingBoundary) => {
    const existing = labelLayersRef.current.get(boundary.id);
    if (existing) map.removeLayer(existing);

    const cLat = boundary.coordinates.reduce((s, c) => s + c.lat, 0) / boundary.coordinates.length;
    const cLng = boundary.coordinates.reduce((s, c) => s + c.lng, 0) / boundary.coordinates.length;

    const color = boundary.color || '#3b82f6';
    const labelHtml = `<div style="background:rgba(0,0,0,0.72);border:1.5px solid ${color};border-radius:4px;padding:3px 8px;font-family:sans-serif;font-size:10px;font-weight:700;color:#ffffff;white-space:nowrap;width:max-content;max-width:220px;text-align:center;line-height:1.4;pointer-events:none;text-shadow:0 1px 2px rgba(0,0,0,0.8);"><div style="font-size:10px;font-weight:700;">${boundary.name}</div><div style="font-size:9px;font-weight:400;opacity:0.85;">${boundary.area_sqm.toFixed(2)} m²</div></div>`;
    const labelIcon = L.divIcon({
      className: '',
      html: labelHtml,
      iconSize: undefined,
      iconAnchor: undefined,
    });
    const labelMarker = L.marker([cLat, cLng], { icon: labelIcon, interactive: false, zIndexOffset: 1000 });
    labelMarker.addTo(map);
    labelLayersRef.current.set(boundary.id, labelMarker);
    return labelMarker;
  }, []);

  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return;

    const map = L.map(mapRef.current, {
      center: defaultCenter,
      zoom: 15,
      zoomControl: false,
    });
    mapInstanceRef.current = map;

    if (captureRef) {
      captureRef.current = async (): Promise<string | null> => {
        const PARCEL_COLORS = [
          '#ef4444', '#3b82f6', '#22c55e', '#f59e0b',
          '#a855f7', '#ec4899', '#14b8a6', '#f97316',
        ];
        try {
          const mapInstance = mapInstanceRef.current;
          if (!mapInstance) return null;

          const container = mapInstance.getContainer();
          const containerRect = container.getBoundingClientRect();
          const W = Math.floor(containerRect.width);
          const H = Math.floor(containerRect.height);

          const outputCanvas = document.createElement('canvas');
          outputCanvas.width = W;
          outputCanvas.height = H;
          const ctx = outputCanvas.getContext('2d');
          if (!ctx) return null;

          // Dark background
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(0, 0, W, H);

          // LAYER 1: Draw non-tainted canvases only (orthophoto from Supabase).
          // External satellite tiles are cross-origin tainted and are skipped silently.
          const allCanvases = container.querySelectorAll<HTMLCanvasElement>('canvas');
          allCanvases.forEach(tc => {
            if (!tc.width || !tc.height) return;
            try {
              // Probe for taint — throws SecurityError if tainted
              tc.getContext('2d')?.getImageData(0, 0, 1, 1);

              // Walk up the DOM accumulating transform offsets
              let el: HTMLElement | null = tc;
              let totalX = 0;
              let totalY = 0;
              const visited = new Set<HTMLElement>();
              while (el && el !== container && !visited.has(el)) {
                visited.add(el);
                const style = window.getComputedStyle(el);
                const transform = style.transform;
                if (transform && transform !== 'none') {
                  try {
                    const matrix = new DOMMatrix(transform);
                    totalX += matrix.m41;
                    totalY += matrix.m42;
                  } catch { /* skip bad matrix */ }
                }
                el = el.parentElement;
              }
              ctx.drawImage(tc, totalX, totalY, tc.width, tc.height);
            } catch {
              // Tainted (cross-origin) canvas — skip silently
            }
          });

          // LAYER 2: Draw parcel boundaries directly on canvas using
          // lat/lng → pixel conversion from the current map bounds.
          const mapBounds = mapInstance.getBounds();
          const sw = mapBounds.getSouthWest();
          const ne = mapBounds.getNorthEast();

          const toPixel = (lat: number, lng: number): [number, number] => {
            const x = ((lng - sw.lng) / (ne.lng - sw.lng)) * W;
            const y = H - ((lat - sw.lat) / (ne.lat - sw.lat)) * H;
            return [x, y];
          };

          existingBoundaries.forEach((boundary, bi) => {
            if (boundary.coordinates.length < 3) return;
            const color = boundary.color || PARCEL_COLORS[bi % PARCEL_COLORS.length];
            const pts = boundary.coordinates.map(c => toPixel(c.lat, c.lng));

            // Filled polygon
            ctx.fillStyle = color + '33';
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
            ctx.closePath();
            ctx.fill();

            // Outline
            ctx.strokeStyle = color;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
            ctx.closePath();
            ctx.stroke();

            // Corner vertex dots with index numbers
            pts.forEach(([px, py], pi) => {
              ctx.fillStyle = color;
              ctx.beginPath();
              ctx.arc(px, py, 6, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = '#ffffff';
              ctx.font = 'bold 11px sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(String(pi + 1), px, py);
            });

            // Centroid label
            const cLat = boundary.coordinates.reduce((s, c) => s + c.lat, 0) / boundary.coordinates.length;
            const cLng = boundary.coordinates.reduce((s, c) => s + c.lng, 0) / boundary.coordinates.length;
            const [lx, ly] = toPixel(cLat, cLng);
            ctx.font = 'bold 14px sans-serif';
            const labelW = ctx.measureText(boundary.name).width + 20;
            ctx.fillStyle = 'rgba(0,0,0,0.75)';
            ctx.beginPath();
            ctx.roundRect(lx - labelW / 2, ly - 18, labelW, 36, 4);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(boundary.name, lx, ly - 5);
            ctx.font = '11px sans-serif';
            ctx.fillText(boundary.area_sqm.toFixed(2) + ' m²', lx, ly + 10);
          });

          // LAYER 3: Legend
          if (existingBoundaries.length > 0) {
            const legW = 190;
            const legH = existingBoundaries.length * 30 + 20;
            const legX = W - legW - 12;
            const legY = H - legH - 12;
            ctx.fillStyle = 'rgba(0,0,0,0.78)';
            ctx.beginPath();
            ctx.roundRect(legX, legY, legW, legH, 6);
            ctx.fill();
            existingBoundaries.forEach((b, bi) => {
              const color = b.color || PARCEL_COLORS[bi % PARCEL_COLORS.length];
              const ly2 = legY + 10 + bi * 30;
              ctx.fillStyle = color;
              ctx.fillRect(legX + 10, ly2 + 2, 20, 14);
              ctx.fillStyle = '#ffffff';
              ctx.font = 'bold 13px sans-serif';
              ctx.textAlign = 'left';
              ctx.textBaseline = 'top';
              ctx.fillText(b.name, legX + 36, ly2);
              ctx.font = '11px sans-serif';
              ctx.fillStyle = '#cccccc';
              ctx.fillText(b.area_sqm.toFixed(2) + ' m²', legX + 36, ly2 + 15);
            });
          }

          return outputCanvas.toDataURL('image/jpeg', 0.92);
        } catch (err) {
          console.error('[SUKOL] Capture error:', err);
          return null;
        }
      };
    }

    // Esri World Imagery — maxNativeZoom allows upscaling beyond native
    // resolution instead of showing "Map data not yet available"
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, GeoEye, Earthstar Geographics, CNES/Airbus DS, USDA, USGS, AeroGRID, IGN, and the GIS User Community',
      maxZoom: 22,
      maxNativeZoom: 19,
    }).addTo(map);

    // OSM labels overlay at very low opacity for street context
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      opacity: 0.10,
      maxZoom: 22,
      maxNativeZoom: 19,
    }).addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ position: 'bottomleft', metric: true, imperial: false }).addTo(map);

    const editableGroup = new L.FeatureGroup();
    editableGroup.addTo(map);
    editableBoundariesRef.current = editableGroup;

    const customDrawLayer = new L.FeatureGroup();
    customDrawLayer.addTo(map);
    customDrawLayerRef.current = customDrawLayer;

    const measureLayer = new L.FeatureGroup();
    measureLayer.addTo(map);
    measureLayerRef.current = measureLayer;

    map.on(L.Draw.Event.EDITED, (e: L.DrawEvents.Edited) => {
      e.layers.eachLayer(layer => {
        const poly = layer as L.Polygon & { _surveyBoundaryId?: string };
        if (!poly._surveyBoundaryId) return;
        const latlngs = poly.getLatLngs()[0] as L.LatLng[];
        const coords = latlngs.map(ll => ({ lat: ll.lat, lng: ll.lng }));
        const area_sqm = computeArea(latlngs);
        const perimeter_m = computePerimeter(latlngs);
        onBoundaryEditedRef.current(poly._surveyBoundaryId, coords, area_sqm, area_sqm / 10000, perimeter_m);
      });
    });

    map.on(L.Draw.Event.DELETED, (e: L.DrawEvents.Deleted) => {
      e.layers.eachLayer(layer => {
        const poly = layer as L.Polygon & { _surveyBoundaryId?: string };
        if (poly._surveyBoundaryId) {
          onBoundaryDeletedRef.current(poly._surveyBoundaryId);
          existingLayersRef.current.delete(poly._surveyBoundaryId);
          const label = labelLayersRef.current.get(poly._surveyBoundaryId);
          if (label) { map.removeLayer(label); labelLayersRef.current.delete(poly._surveyBoundaryId); }
        }
      });
    });

    return () => {
      if (captureRef) captureRef.current = null;
      orthoLoadCancelRef.current.cancelled = true;
      map.remove();
      mapInstanceRef.current = null;
      georasterLayerRef.current = null;
      georasterBoundsRef.current = null;
      drawControlRef.current = null;
      drawHandlerRef.current = null;
      customDrawLayerRef.current = null;
      customDrawPointsRef.current = [];
      editableBoundariesRef.current = null;
      measureLayerRef.current = null;
      existingLayersRef.current.clear();
      labelLayersRef.current.clear();
      if (polygonBordersRef.current) {
        polygonBordersRef.current.remove();
        polygonBordersRef.current = null;
      }
      featureLayersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    const isValidUrl = orthophotoUrl &&
      orthophotoUrl !== 'undefined' &&
      orthophotoUrl !== 'null' &&
      orthophotoUrl.trim() !== '' &&
      orthophotoUrl.startsWith('http');
    if (isValidUrl) {
      loadOrthophoto(map, orthophotoUrl!);
    } else {
      orthoLoadCancelRef.current.cancelled = true;
      if (georasterLayerRef.current) {
        map.removeLayer(georasterLayerRef.current);
        georasterLayerRef.current = null;
        georasterBoundsRef.current = null;
      }
      setOrthoState('idle');
      setOrthoError(null);
    }
  }, [orthophotoUrl, loadOrthophoto]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || resetViewTrigger === 0) return;
    if (georasterBoundsRef.current?.isValid()) {
      map.fitBounds(georasterBoundsRef.current, { padding: [20, 20] });
    } else if (projectLocation) {
      map.setView([projectLocation.latitude, projectLocation.longitude], 15);
    }
  }, [resetViewTrigger, projectLocation]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const editableGroup = editableBoundariesRef.current;
    if (!map || !editableGroup) return;

    existingLayersRef.current.forEach((layer) => {
      editableGroup.removeLayer(layer);
      map.removeLayer(layer);
    });
    existingLayersRef.current.clear();

    labelLayersRef.current.forEach(lbl => map.removeLayer(lbl));
    labelLayersRef.current.clear();

    if (polygonBordersRef.current) {
      polygonBordersRef.current.clearLayers();
      map.removeLayer(polygonBordersRef.current);
      polygonBordersRef.current = null;
    }

    const currentSelected = prevSelectedBoundaryRef.current;

    const bordersGroup = L.layerGroup();

    existingBoundaries.forEach((boundary, bi) => {
      const color = boundary.color || '#3b82f6';
      const isSelected = boundary.id === currentSelected;
      const latlngs = boundary.coordinates.map(c => L.latLng(c.lat, c.lng));
      const poly = L.polygon(latlngs, {
        color: 'transparent',
        stroke: false,
        fillColor: color,
        fillOpacity: isSelected ? 0.35 : 0.15,
        interactive: true,
      }) as L.Polygon & { _surveyBoundaryId?: string; _baseColor?: string };

      poly._surveyBoundaryId = boundary.id;
      poly._baseColor = color;
      poly.bindTooltip(
        createBoundaryTooltip(boundary.name, boundary.area_sqm, boundary.perimeter_m),
        { sticky: true, opacity: 1 }
      );
      poly.on('click', () => {
        onBoundarySelectedRef.current(boundary.id);
      });
      editableGroup.addLayer(poly);
      existingLayersRef.current.set(boundary.id, poly);
      addLabelMarker(map, boundary);

      // Alternate offset direction so adjacent parcels each show
      // their own color on a shared edge (one 1.5m left, next 1.5m right)
      const offsetM = bi % 2 === 0 ? -0.4 : 0.4;
      const offsetCoords = offsetPolyline(boundary.coordinates, offsetM);
      const borderLine = L.polyline(
        [...offsetCoords, offsetCoords[0]],
        {
          color,
          weight: 2,
          opacity: 1,
          fill: false,
          interactive: false,
          smoothFactor: 0,
        }
      );
      bordersGroup.addLayer(borderLine);
    });

    bordersGroup.addTo(map);
    polygonBordersRef.current = bordersGroup;
  }, [existingBoundaries, addLabelMarker]);

  useEffect(() => {
    prevSelectedBoundaryRef.current = selectedBoundaryId;
    if (!mapInstanceRef.current) return;

    existingLayersRef.current.forEach((layer, id) => {
      const poly = layer as L.Polygon & { _baseColor?: string };
      const baseColor = poly._baseColor || '#3b82f6';
      const isSelected = id === selectedBoundaryId;

      poly.setStyle({
        fillColor: baseColor,
        fillOpacity: isSelected ? 0.35 : 0.15,
      });
    });
  }, [selectedBoundaryId]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    featureLayersRef.current.forEach(m => map.removeLayer(m));
    featureLayersRef.current.clear();

    featurePoints.forEach(fp => {
      const marker = L.marker([fp.latitude, fp.longitude], {
        icon: createFeatureIcon(fp.feature_type),
      });
      const tooltipHtml = `<div style="font-family:Inter,sans-serif;min-width:130px">
        <div style="font-weight:700;font-size:11px;color:#1e293b;margin-bottom:3px">${fp.name}</div>
        ${fp.description ? `<div style="font-size:10px;color:#64748b">${fp.description}</div>` : ''}
        <div style="font-size:10px;color:#94a3b8;margin-top:2px">${fp.latitude.toFixed(6)}, ${fp.longitude.toFixed(6)}</div>
      </div>`;
      marker.bindTooltip(tooltipHtml, { sticky: true, opacity: 1 });
      marker.addTo(map);
      featureLayersRef.current.set(fp.id, marker);
    });
  }, [featurePoints]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const wasDrawing = prevToolRef.current === 'draw' && activeTool !== 'draw';
    prevToolRef.current = activeTool;
    stopCurrentDrawControl();
    clearMeasure(map);
    if (wasDrawing) clearCustomDraw(map);
    map.getContainer().style.cursor = '';

    if (!drawingEnabled) {
      map.dragging.enable();
      return;
    }

    const editableGroup = editableBoundariesRef.current;

    if (activeTool === 'pan') {
      map.dragging.enable();
    } else if (activeTool === 'draw') {
      map.dragging.disable();
      map.getContainer().style.cursor = 'crosshair';

      const dl = customDrawLayerRef.current;
      if (!dl) return;

      const finishDraw = () => {
        const pts = customDrawPointsRef.current;
        if (pts.length < 3) {
          clearCustomDraw(map);
          map.dragging.enable();
          onToolChangeRef.current('pan');
          return;
        }
        const poly = L.polygon(pts, { color: '#dc2626', fillColor: '#dc2626', fillOpacity: 0.18, weight: 2 });
        const area_sqm = computeArea(pts);
        const perimeter_m = computePerimeter(pts);
        onBoundaryDrawnRef.current({
          coordinates: pts.map(ll => ({ lat: ll.lat, lng: ll.lng })),
          area_sqm,
          area_ha: area_sqm / 10000,
          perimeter_m,
          leafletId: editableGroup ? editableGroup.getLayerId(poly) : 0,
        });
        clearCustomDraw(map);
        map.dragging.enable();
        onToolChangeRef.current('pan');
      };

      const onClick = (e: L.LeafletMouseEvent) => {
        if (activeToolRef.current !== 'draw') return;
        const pts = customDrawPointsRef.current;

        if (pts.length > 0) {
          const first = pts[0];
          const dist = map.latLngToContainerPoint(first).distanceTo(map.latLngToContainerPoint(e.latlng));
          if (dist < 12 && pts.length >= 3) {
            finishDraw();
            return;
          }
        }

        pts.push(e.latlng);
        setIsDrawing(true);

        const dot = L.circleMarker(e.latlng, {
          radius: pts.length === 1 ? 6 : 4,
          color: pts.length === 1 ? '#16a34a' : '#dc2626',
          fillColor: pts.length === 1 ? '#16a34a' : '#dc2626',
          fillOpacity: 1,
          weight: 2,
        });
        dl.addLayer(dot);
        customDrawMarkersRef.current.push(dot);

        if (customDrawPolyRef.current) dl.removeLayer(customDrawPolyRef.current);
        if (pts.length >= 2) {
          const poly = L.polygon(pts, { color: '#dc2626', fillColor: '#dc2626', fillOpacity: 0.15, weight: 2, dashArray: '5 4' });
          dl.addLayer(poly);
          customDrawPolyRef.current = poly;
          const area = computeArea(pts);
          setLiveArea({ sqm: area, pts: pts.length });
        }
      };

      const onDblClick = (e: L.LeafletMouseEvent) => {
        if (activeToolRef.current !== 'draw') return;
        L.DomEvent.stop(e);
        finishDraw();
      };

      map.on('click', onClick);
      map.on('dblclick', onDblClick);

      return () => {
        map.off('click', onClick);
        map.off('dblclick', onDblClick);
      };
    } else if (activeTool === 'edit') {
      if (!editableGroup) return;
      map.dragging.enable();
      const editHandler = new (L.EditToolbar.Edit as unknown as new (map: L.Map, opts: object) => { enable(): void; disable(): void })(map, {
        featureGroup: editableGroup,
        selectedPathOptions: { dashArray: '5 5', maintainColor: true },
      });
      editHandler.enable();
      drawHandlerRef.current = editHandler;
    } else if (activeTool === 'delete') {
      if (!editableGroup) return;
      map.dragging.enable();
      const deleteHandler = new (L.EditToolbar.Delete as unknown as new (map: L.Map, opts: object) => { enable(): void; disable(): void })(map, {
        featureGroup: editableGroup,
      });
      deleteHandler.enable();
      drawHandlerRef.current = deleteHandler;
    } else if (activeTool === 'measure') {
      map.dragging.enable();
      map.getContainer().style.cursor = 'crosshair';
      const ml = measureLayerRef.current;
      if (!ml) return;

      const onMeasureClick = (e: L.LeafletMouseEvent) => {
        if (activeToolRef.current !== 'measure') return;
        const pts = measurePointsRef.current;
        pts.push(e.latlng);

        const dot = L.circleMarker(e.latlng, { radius: 4, color: '#f59e0b', fillColor: '#f59e0b', fillOpacity: 1, weight: 2 });
        ml.addLayer(dot);

        if (pts.length >= 2) {
          const line = L.polyline(pts, { color: '#f59e0b', weight: 2, dashArray: '5 5' });
          ml.addLayer(line);
          let total = 0;
          for (let i = 0; i < pts.length - 1; i++) {
            total += pts[i].distanceTo(pts[i + 1]);
          }
          setMeasureDist(total);

          if (measureTooltipRef.current) map.removeLayer(measureTooltipRef.current);
          const lastPt = pts[pts.length - 1];
          const icon = L.divIcon({
            className: '',
            html: `<div style="background:rgba(0,0,0,0.75);color:#fbbf24;font-size:11px;padding:3px 7px;border-radius:4px;white-space:nowrap;font-family:Inter,sans-serif;font-weight:600">${formatDistance(total)}</div>`,
            iconAnchor: [-4, 10],
          });
          measureTooltipRef.current = L.marker(lastPt, { icon, interactive: false });
          measureTooltipRef.current.addTo(map);
        }
      };

      map.on('click', onMeasureClick);
      return () => { map.off('click', onMeasureClick); };
    } else if (activeTool === 'point') {
      map.dragging.enable();
      map.getContainer().style.cursor = 'cell';

      const onPointClick = (e: L.LeafletMouseEvent) => {
        if (activeToolRef.current !== 'point') return;
        onFeaturePointPlacedRef.current(e.latlng.lat, e.latlng.lng);
        map.getContainer().style.cursor = '';
        onToolChangeRef.current('pan');
      };

      map.on('click', onPointClick);
      return () => { map.off('click', onPointClick); };
    }
  }, [activeTool, drawingEnabled, stopCurrentDrawControl, clearMeasure, clearCustomDraw]);

  return (
    <div className="relative w-full h-full">
      <div ref={mapRef} className="w-full h-full" />

      {orthoState === 'loading' && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[1000] bg-slate-900/90 backdrop-blur-sm text-white rounded-xl px-4 py-2.5 flex items-center gap-2.5 shadow-xl border border-slate-700">
          <Loader2 className="w-4 h-4 text-emerald-400 animate-spin" />
          <span className="text-xs font-medium">Loading orthophoto...</span>
        </div>
      )}

      {orthoState === 'error' && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[1000] bg-red-950/90 backdrop-blur-sm text-white rounded-xl px-4 py-2.5 flex items-center gap-2.5 shadow-xl border border-red-800 max-w-xs">
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <span className="text-xs text-red-200">{orthoError}</span>
        </div>
      )}

      {isDrawing && liveArea && (
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-[1000] bg-slate-900/90 backdrop-blur-sm text-white rounded-xl px-4 py-2 flex items-center gap-3 shadow-xl border border-slate-700">
          <div className="text-xs font-medium text-slate-300">
            <span className="text-emerald-400 font-bold">{liveArea.pts}</span> pts
          </div>
          <div className="w-px h-4 bg-slate-600" />
          <div className="text-xs font-medium">
            Area: <span className="text-blue-400 font-bold">{formatArea(liveArea.sqm)}</span>
          </div>
          <div className="w-px h-4 bg-slate-600" />
          <div className="text-xs text-slate-400">Double-click or click first point to close</div>
        </div>
      )}

      {activeTool === 'measure' && measureDist !== null && (
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-[1000] bg-amber-900/90 backdrop-blur-sm text-white rounded-xl px-4 py-2 flex items-center gap-2 shadow-xl border border-amber-700">
          <span className="text-xs font-medium text-amber-200">Distance:</span>
          <span className="text-xs font-bold text-amber-400">{formatDistance(measureDist)}</span>
        </div>
      )}

      {activeTool === 'point' && (
        <div className="absolute bottom-10 left-1/2 -translate-x-1/2 z-[1000] bg-slate-900/90 backdrop-blur-sm text-white rounded-xl px-4 py-2 flex items-center gap-2 shadow-xl border border-slate-700">
          <span className="text-xs text-slate-300">Click on the map to place a feature point</span>
        </div>
      )}
    </div>
  );
}
