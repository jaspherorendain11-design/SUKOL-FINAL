import { useRef, useState, useCallback, useEffect } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Crosshair } from 'lucide-react';
import { getGcpColor } from './GCPListPanel';

export interface Marker {
  id: string;
  gcpId: string;
  gcpLabel: string;
  gcpIndex: number;
  pixelX: number;
  pixelY: number;
}

interface Props {
  imageSrc: string | null;
  markers: Marker[];
  annotationMode: boolean;
  onImageClick: (pixelX: number, pixelY: number) => void;
  onDeleteMarker?: (markerId: string) => void;
  selectedGcpId: string | null;
}

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 8;

export default function ImageViewer({
  imageSrc,
  markers,
  annotationMode,
  onImageClick,
  onDeleteMarker,
  selectedGcpId,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [imageNaturalSize, setImageNaturalSize] = useState({ w: 0, h: 0 });
  const [imageDisplaySize, setImageDisplaySize] = useState({ w: 0, h: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; markerId: string } | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setImgLoaded(false);
  }, [imageSrc]);

  const handleImageLoad = useCallback(() => {
    const img = imageRef.current;
    if (!img) return;
    setImageNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
    setImageDisplaySize({ w: img.width, h: img.height });
    setImgLoaded(true);
  }, []);

  const getImageCoords = useCallback((clientX: number, clientY: number): { x: number; y: number } | null => {
    const container = containerRef.current;
    const img = imageRef.current;
    if (!container || !img || !imageNaturalSize.w) return null;

    const rect = container.getBoundingClientRect();
    const cx = rect.left + rect.width / 2 + pan.x;
    const cy = rect.top + rect.height / 2 + pan.y;

    const dispW = imageDisplaySize.w * zoom;
    const dispH = imageDisplaySize.h * zoom;

    const imgLeft = cx - dispW / 2;
    const imgTop = cy - dispH / 2;

    const relX = (clientX - imgLeft) / zoom;
    const relY = (clientY - imgTop) / zoom;

    const scaleX = imageNaturalSize.w / imageDisplaySize.w;
    const scaleY = imageNaturalSize.h / imageDisplaySize.h;

    const pixelX = relX * scaleX;
    const pixelY = relY * scaleY;

    if (pixelX < 0 || pixelY < 0 || pixelX > imageNaturalSize.w || pixelY > imageNaturalSize.h) return null;

    return { x: Math.round(pixelX), y: Math.round(pixelY) };
  }, [pan, zoom, imageNaturalSize, imageDisplaySize]);

  const markerToDisplay = useCallback((pixelX: number, pixelY: number): { x: number; y: number } => {
    const container = containerRef.current;
    if (!container || !imageDisplaySize.w) return { x: 0, y: 0 };
    const rect = container.getBoundingClientRect();

    const scaleX = imageDisplaySize.w / imageNaturalSize.w;
    const scaleY = imageDisplaySize.h / imageNaturalSize.h;

    const dispX = pixelX * scaleX * zoom;
    const dispY = pixelY * scaleY * zoom;

    const cx = rect.width / 2 + pan.x;
    const cy = rect.height / 2 + pan.y;

    const imgW = imageDisplaySize.w * zoom;
    const imgH = imageDisplaySize.h * zoom;

    return {
      x: cx - imgW / 2 + dispX,
      y: cy - imgH / 2 + dispY,
    };
  }, [pan, zoom, imageNaturalSize, imageDisplaySize]);

  const handleWheel = useCallback((e: WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.85 : 1.18;
    setZoom(prev => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, prev * delta)));
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [handleWheel]);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (e.button === 2) return;
    if (annotationMode) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX, y: e.clientY });
    setPanStart({ ...pan });
  }, [annotationMode, pan]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!isDragging) return;
    setPan({
      x: panStart.x + (e.clientX - dragStart.x),
      y: panStart.y + (e.clientY - dragStart.y),
    });
  }, [isDragging, dragStart, panStart]);

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  const handleClick = useCallback((e: React.MouseEvent) => {
    if (!annotationMode || !imageSrc) return;
    const coords = getImageCoords(e.clientX, e.clientY);
    if (!coords) return;
    onImageClick(coords.x, coords.y);
  }, [annotationMode, imageSrc, getImageCoords, onImageClick]);

  const handleContextMenu = useCallback((e: React.MouseEvent, markerId: string) => {
    e.preventDefault();
    e.stopPropagation();
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    setContextMenu({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
      markerId,
    });
  }, []);

  const handleReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  return (
    <div className="relative w-full h-full overflow-hidden select-none" style={{ background: '#0A0F1A' }}>
      {/* Toolbar */}
      <div className="absolute top-3 right-3 z-20 flex flex-col gap-1.5">
        <button
          onClick={() => setZoom(z => Math.min(MAX_ZOOM, z * 1.3))}
          className="w-8 h-8 rounded-lg flex items-center justify-center transition-all"
          style={{ background: 'rgba(0,0,0,0.7)', border: '1px solid rgba(255,255,255,0.12)', color: '#94A3B8' }}
          title="Zoom In"
        >
          <ZoomIn className="w-4 h-4" />
        </button>
        <button
          onClick={() => setZoom(z => Math.max(MIN_ZOOM, z * 0.77))}
          className="w-8 h-8 rounded-lg flex items-center justify-center transition-all"
          style={{ background: 'rgba(0,0,0,0.7)', border: '1px solid rgba(255,255,255,0.12)', color: '#94A3B8' }}
          title="Zoom Out"
        >
          <ZoomOut className="w-4 h-4" />
        </button>
        <button
          onClick={handleReset}
          className="w-8 h-8 rounded-lg flex items-center justify-center transition-all"
          style={{ background: 'rgba(0,0,0,0.7)', border: '1px solid rgba(255,255,255,0.12)', color: '#94A3B8' }}
          title="Reset View"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Zoom indicator */}
      <div
        className="absolute top-3 left-3 z-20 px-2 py-1 rounded text-[10px] font-mono font-bold"
        style={{ background: 'rgba(0,0,0,0.7)', color: '#475569' }}
      >
        {Math.round(zoom * 100)}%
      </div>

      {/* Annotation mode indicator */}
      {annotationMode && (
        <div
          className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold"
          style={{ background: 'rgba(0,212,255,0.15)', border: '1px solid rgba(0,212,255,0.4)', color: '#00D4FF' }}
        >
          <Crosshair className="w-3.5 h-3.5" />
          Click to place marker
        </div>
      )}

      {/* Canvas / viewport */}
      <div
        ref={containerRef}
        className="w-full h-full relative"
        style={{ cursor: annotationMode ? 'crosshair' : isDragging ? 'grabbing' : 'grab' }}

        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onClick={handleClick}
        onContextMenu={e => e.preventDefault()}
      >
        {imageSrc ? (
          <div
            className="absolute inset-0 flex items-center justify-center"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px)` }}
          >
            <div style={{ transform: `scale(${zoom})`, transformOrigin: 'center', position: 'relative' }}>
              <img
                ref={imageRef}
                src={imageSrc}
                alt="Annotation target"
                className="block max-w-full max-h-full"
                style={{ maxWidth: '100%', maxHeight: '100%', userSelect: 'none', pointerEvents: 'none' }}
                onLoad={handleImageLoad}
                draggable={false}
              />

              {/* Markers overlay — positioned relative to image display */}
              {imgLoaded && markers.map(marker => {
                const color = getGcpColor(marker.gcpIndex);
                const isActive = marker.gcpId === selectedGcpId;
                const scaleX = imageDisplaySize.w / imageNaturalSize.w;
                const scaleY = imageDisplaySize.h / imageNaturalSize.h;
                const x = marker.pixelX * scaleX;
                const y = marker.pixelY * scaleY;

                return (
                  <div
                    key={marker.id}
                    className="absolute"
                    style={{ left: x, top: y, transform: 'translate(-50%, -50%)', zIndex: 10 }}
                    onContextMenu={e => handleContextMenu(e, marker.id)}
                  >
                    {/* Cross hair arms */}
                    <div style={{
                      position: 'absolute',
                      top: '50%',
                      left: '50%',
                      transform: 'translate(-50%, -50%)',
                      width: 20,
                      height: 2,
                      background: color,
                      opacity: isActive ? 1 : 0.7,
                    }} />
                    <div style={{
                      position: 'absolute',
                      top: '50%',
                      left: '50%',
                      transform: 'translate(-50%, -50%)',
                      width: 2,
                      height: 20,
                      background: color,
                      opacity: isActive ? 1 : 0.7,
                    }} />
                    {/* Center dot */}
                    <div style={{
                      position: 'absolute',
                      top: '50%',
                      left: '50%',
                      transform: 'translate(-50%, -50%)',
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      background: color,
                      border: '1.5px solid white',
                      boxShadow: isActive ? `0 0 6px ${color}` : 'none',
                    }} />
                    {/* Label */}
                    <div style={{
                      position: 'absolute',
                      top: -22,
                      left: 8,
                      background: color,
                      color: 'white',
                      fontSize: 9,
                      fontWeight: 700,
                      padding: '1px 5px',
                      borderRadius: 4,
                      whiteSpace: 'nowrap',
                      pointerEvents: 'none',
                      opacity: isActive ? 1 : 0.75,
                    }}>
                      {marker.gcpLabel}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center h-full gap-3" style={{ color: '#334155' }}>
            <div className="w-16 h-16 rounded-full flex items-center justify-center" style={{ background: 'rgba(255,255,255,0.03)' }}>
              <Crosshair className="w-7 h-7" />
            </div>
            <p className="text-sm font-medium">Select an image below to annotate</p>
          </div>
        )}
      </div>

      {/* Context menu */}
      {contextMenu && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => setContextMenu(null)}
          />
          <div
            className="absolute z-40 rounded-lg overflow-hidden shadow-xl"
            style={{
              left: contextMenu.x,
              top: contextMenu.y,
              background: '#0F172A',
              border: '1px solid rgba(255,255,255,0.12)',
              minWidth: 140,
            }}
          >
            <button
              className="w-full px-4 py-2 text-xs text-left flex items-center gap-2 transition-colors"
              style={{ color: '#F87171' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(248,113,113,0.08)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
              onClick={() => {
                if (onDeleteMarker) onDeleteMarker(contextMenu.markerId);
                setContextMenu(null);
              }}
            >
              Delete marker
            </button>
          </div>
        </>
      )}
    </div>
  );
}
