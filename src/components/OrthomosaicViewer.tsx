import { useEffect, useRef, useState, useCallback } from 'react';
import { X, ZoomIn, ZoomOut, Maximize2, Layers, Download, AlertCircle, Loader2 } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
// @ts-expect-error - no types for georaster
import parseGeoraster from 'georaster';
// @ts-expect-error - no types for georaster-layer-for-leaflet
import GeoRasterLayer from 'georaster-layer-for-leaflet';

interface OrthomosaicViewerProps {
  url: string;
  projectName: string;
  projectLocation: { latitude: number; longitude: number } | null;
  onClose: () => void;
}

type LoadState = 'loading' | 'loaded' | 'error';

export default function OrthomosaicViewer({ url, projectName, projectLocation, onClose }: OrthomosaicViewerProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const georasterLayerRef = useRef<L.Layer | null>(null);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [opacity, setOpacity] = useState(100);

  const fitToOrthomosaic = useCallback(() => {
    if (!mapInstanceRef.current || !georasterLayerRef.current) return;
    const layer = georasterLayerRef.current as L.Layer & { getBounds?: () => L.LatLngBounds };
    if (layer.getBounds) {
      const bounds = layer.getBounds();
      if (bounds.isValid()) {
        mapInstanceRef.current.fitBounds(bounds, { padding: [20, 20] });
      }
    }
  }, []);

  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return;

    const center: [number, number] = projectLocation
      ? [projectLocation.latitude, projectLocation.longitude]
      : [14.5995, 120.9842];

    const map = L.map(mapRef.current, {
      center,
      zoom: 15,
      zoomControl: false,
    });
    mapInstanceRef.current = map;

    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Imagery &copy; Esri',
      maxZoom: 22,
      maxNativeZoom: 19,
    }).addTo(map);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 22,
      maxNativeZoom: 19,
      opacity: 0.3,
    }).addTo(map);

    let cancelled = false;

    const loadOrthomosaic = async () => {
      if (!url || url === 'undefined' || url === 'null' || !url.startsWith('http')) {
        setLoadState('error');
        setLoadError('Invalid orthomosaic URL');
        return;
      }
      try {
        setLoadState('loading');

        const response = await fetch(url);
        if (!response.ok) throw new Error(`Failed to fetch orthomosaic: HTTP ${response.status}`);
        const contentType = response.headers.get('content-type') ?? '';
        if (contentType.includes('text/html')) {
          throw new Error('Server returned HTML instead of image data. The orthophoto may not be available yet.');
        }

        const arrayBuffer = await response.arrayBuffer();
        if (cancelled) return;

        const georaster = await parseGeoraster(arrayBuffer);
        if (cancelled) return;

        const bandCount = georaster.numberOfRasters ?? 4;
        const nodataValue = georaster.noDataValue ?? null;

        const layer = new GeoRasterLayer({
          georaster,
          opacity: 1,
          resolution: 256,
          pixelValuesToColorFn: (pixelValues: number[]) => {
            if (!pixelValues || pixelValues.length === 0) return 'rgba(0,0,0,0)';

            // Check nodata using metadata value first (most accurate)
            if (nodataValue !== null && pixelValues[0] === nodataValue) {
              return 'rgba(0,0,0,0)';
            }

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
              const rr = Math.min(255, Math.max(0, Math.round(r)));
              const gg = Math.min(255, Math.max(0, Math.round(g)));
              const bb = Math.min(255, Math.max(0, Math.round(b)));
              return `rgba(${rr},${gg},${bb},1)`;
            }

            const v = pixelValues[0];
            if (v === null || v === undefined || v === nodataValue) {
              return 'rgba(0,0,0,0)';
            }
            const normalized = Math.min(255, Math.max(0, Math.round(v)));
            return `rgba(${normalized},${normalized},${normalized},1)`;
          },
        });

        georasterLayerRef.current = layer;
        layer.addTo(map);

        const bounds = layer.getBounds?.();
        if (bounds && bounds.isValid()) {
          map.fitBounds(bounds, { padding: [20, 20] });
        }

        setLoadState('loaded');
      } catch (err) {
        if (cancelled) return;
        console.error('OrthomosaicViewer error:', err);
        setLoadError(err instanceof Error ? err.message : 'Failed to load orthomosaic');
        setLoadState('error');
      }
    };

    loadOrthomosaic();

    return () => {
      cancelled = true;
      map.remove();
      mapInstanceRef.current = null;
      georasterLayerRef.current = null;
    };
  }, [url]);

  const handleOpacityChange = (value: number) => {
    setOpacity(value);
    const layer = georasterLayerRef.current as L.Layer & { setOpacity?: (v: number) => void };
    if (layer?.setOpacity) layer.setOpacity(value / 100);
  };

  const handleZoomIn = () => mapInstanceRef.current?.zoomIn();
  const handleZoomOut = () => mapInstanceRef.current?.zoomOut();

  return (
    <div className="fixed inset-0 z-[9999] flex flex-col bg-slate-950">
      <div className="flex items-center justify-between px-4 py-3 bg-slate-900 border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-md bg-emerald-600 flex items-center justify-center">
            <Layers className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white leading-tight">Orthomosaic Viewer</p>
            <p className="text-xs text-slate-400">{projectName}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {loadState === 'loaded' && (
            <div className="flex items-center gap-2 bg-slate-800 rounded-lg px-3 py-1.5">
              <span className="text-xs text-slate-400 whitespace-nowrap">Opacity</span>
              <input
                type="range"
                min={10}
                max={100}
                value={opacity}
                onChange={e => handleOpacityChange(Number(e.target.value))}
                className="w-20 accent-emerald-500"
              />
              <span className="text-xs text-slate-300 w-8 text-right">{opacity}%</span>
            </div>
          )}
          <a
            href={url}
            download="orthophoto.tif"
            className="flex items-center gap-1.5 text-xs text-slate-300 bg-slate-700 hover:bg-slate-600 px-3 py-1.5 rounded-lg transition font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            Download
          </a>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white hover:bg-slate-700 rounded-lg transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 overflow-hidden">
        <div ref={mapRef} className="w-full h-full" />

        {loadState === 'loading' && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm z-[1000]">
            <div className="bg-slate-800 border border-slate-700 rounded-2xl px-8 py-6 text-center shadow-2xl max-w-xs">
              <Loader2 className="w-8 h-8 text-emerald-400 animate-spin mx-auto mb-3" />
              <p className="text-sm font-semibold text-white mb-1">Loading Orthomosaic</p>
              <p className="text-xs text-slate-400">Fetching and rendering GeoTIFF...</p>
            </div>
          </div>
        )}

        {loadState === 'error' && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm z-[1000]">
            <div className="bg-slate-800 border border-red-800/50 rounded-2xl px-8 py-6 text-center shadow-2xl max-w-sm">
              <AlertCircle className="w-8 h-8 text-red-400 mx-auto mb-3" />
              <p className="text-sm font-semibold text-white mb-1">Could Not Render Orthomosaic</p>
              <p className="text-xs text-slate-400 mb-4 leading-relaxed">{loadError}</p>
              <p className="text-xs text-slate-400 mb-4 leading-relaxed">
                The file may be too large to render in-browser. Download it to view in QGIS or ArcGIS.
              </p>
              <a
                href={url}
                download="orthophoto.tif"
                className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium px-4 py-2 rounded-lg transition"
              >
                <Download className="w-3.5 h-3.5" />
                Download GeoTIFF
              </a>
            </div>
          </div>
        )}

        <div className="absolute top-4 left-4 z-[1000] flex flex-col gap-1.5">
          <button
            onClick={handleZoomIn}
            className="w-9 h-9 bg-white shadow-md rounded-lg flex items-center justify-center text-slate-300 hover:bg-slate-50 transition"
            title="Zoom in"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            onClick={handleZoomOut}
            className="w-9 h-9 bg-white shadow-md rounded-lg flex items-center justify-center text-slate-300 hover:bg-slate-50 transition"
            title="Zoom out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          {loadState === 'loaded' && (
            <button
              onClick={fitToOrthomosaic}
              className="w-9 h-9 bg-white shadow-md rounded-lg flex items-center justify-center text-slate-300 hover:bg-slate-50 transition"
              title="Fit orthomosaic to view"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          )}
        </div>

        {loadState === 'loaded' && (
          <div className="absolute bottom-4 left-4 z-[1000] bg-slate-900/80 backdrop-blur-sm text-white rounded-lg px-3 py-1.5 text-xs border border-slate-700">
            <span className="text-emerald-400 font-medium">Orthomosaic loaded</span>
            <span className="text-slate-400 ml-2">Use scroll to zoom, drag to pan</span>
          </div>
        )}
      </div>
    </div>
  );
}
