import { useState, useRef, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import {
  X, Wifi, Upload, FolderOpen, AlertCircle, CheckCircle,
  Loader2, AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const CONCURRENCY = 2;
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1500;

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;

interface UploadImagesModalProps {
  projectId: string;
  flightId?: string | null;
  source?: 'drone';
  initialMode?: 'manual' | 'drone';
  onClose: () => void;
  onSuccess: () => void;
}

type Mode = 'manual' | 'drone';

type FileState = 'queued' | 'uploading' | 'done' | 'error';

interface FileStatus {
  name: string;
  size: number;
  state: FileState;
  error?: string;
  attempt: number;
}

interface UploadSession {
  files: FileStatus[];
  active: boolean;
  done: boolean;
}

export default function UploadImagesModal({
  projectId,
  flightId = null,
  initialMode,
  onClose,
  onSuccess,
}: UploadImagesModalProps) {
  const { user } = useAuth();
  const [mode, setMode] = useState<Mode>(initialMode ?? 'manual');

  // Manual upload state
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [oversizeFiles, setOversizeFiles] = useState<string[]>([]);
  const [session, setSession] = useState<UploadSession | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Drone state
  const [droneUrl, setDroneUrl] = useState('');
  const [droneReceiving, setDroneReceiving] = useState(false);
  const [droneStatus, setDroneStatus] = useState<string | null>(null);

  const busy = (session?.active === true) || droneReceiving;

  // ── File selection ──────────────────────────────────────────────────────────

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const all = Array.from(e.target.files ?? []).filter(f => f.type.startsWith('image/'));
    setSelectedFiles(all.filter(f => f.size <= MAX_FILE_SIZE_BYTES));
    setOversizeFiles(all.filter(f => f.size > MAX_FILE_SIZE_BYTES).map(f => f.name));
    setSession(null);
  };

  const clearSelection = () => {
    setSelectedFiles([]);
    setOversizeFiles([]);
    setSession(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  // ── EXIF extraction ─────────────────────────────────────────────────────────

  async function extractExif(file: File) {
    try {
      const { default: exifr } = await import('exifr');
      const exif = await exifr.parse(file, { gps: true, exif: true });
      if (!exif) return { latitude: null, longitude: null, altitude: null, captured_at: null };
      return {
        latitude: exif.latitude ?? null,
        longitude: exif.longitude ?? null,
        altitude: exif.GPSAltitude ?? null,
        captured_at: exif.DateTimeOriginal ? new Date(exif.DateTimeOriginal).toISOString() : null,
      };
    } catch {
      return { latitude: null, longitude: null, altitude: null, captured_at: null };
    }
  }

  // ── Single-file upload with retry ──────────────────────────────────────────

  async function uploadFile(file: File): Promise<{ ok: boolean; error?: string }> {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? 'jpg';
    const uniqueId = crypto.randomUUID();
    // Structured path: project-{projectId}/raw/{uniqueId}-{sanitisedName}
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `project-${projectId}/raw/${uniqueId}-${safeName}`;

    let lastErr = '';
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      if (attempt > 0) await new Promise(r => setTimeout(r, RETRY_DELAY_MS));
      try {
        const { error: storageErr } = await supabase.storage
          .from('uav-images')
          .upload(storagePath, file, {
            contentType: file.type || `image/${ext}`,
            upsert: false,
          });
        if (storageErr) { lastErr = storageErr.message; continue; }

        // Build a signed URL for the private bucket so the edge function can fetch it
        const { data: signedData } = await supabase.storage
          .from('uav-images')
          .createSignedUrl(storagePath, 60 * 60 * 6); // 6-hour TTL

        const fileUrl = signedData?.signedUrl
          ?? `${SUPABASE_URL}/storage/v1/object/uav-images/${storagePath}`;

        const exif = await extractExif(file);

        const { error: dbErr } = await supabase.from('images').insert({
          project_id: projectId,
          flight_id: flightId,
          source: 'manual',
          file_path: fileUrl,
          storage_path: `uav-images/${storagePath}`,
          filename: file.name,
          file_size_bytes: file.size,
          latitude: exif.latitude,
          longitude: exif.longitude,
          altitude: exif.altitude,
          captured_at: exif.captured_at ?? new Date().toISOString(),
        });

        if (dbErr) { lastErr = dbErr.message; continue; }
        return { ok: true };
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err);
      }
    }
    return { ok: false, error: lastErr };
  }

  // ── Concurrent upload queue (FIFO, max 2 in-flight) ───────────────────────

  const handleManualUpload = useCallback(async () => {
    if (!selectedFiles.length || !user) return;

    const initial: FileStatus[] = selectedFiles.map(f => ({
      name: f.name,
      size: f.size,
      state: 'queued',
      attempt: 0,
    }));

    setSession({ files: initial, active: true, done: false });

    const update = (index: number, patch: Partial<FileStatus>) =>
      setSession(prev => {
        if (!prev) return prev;
        const files = prev.files.map((f, i) => i === index ? { ...f, ...patch } : f);
        return { ...prev, files };
      });

    // Semaphore-style concurrency: pull from queue until exhausted
    const queue = selectedFiles.map((file, index) => ({ file, index }));
    let ptr = 0;

    async function worker() {
      while (ptr < queue.length) {
        const { file, index } = queue[ptr++];
        update(index, { state: 'uploading', attempt: 1 });
        const result = await uploadFile(file);
        if (result.ok) {
          update(index, { state: 'done' });
        } else {
          update(index, { state: 'error', error: result.error });
        }
      }
    }

    const workers: Promise<void>[] = [];
    for (let i = 0; i < Math.min(CONCURRENCY, selectedFiles.length); i++) {
      workers.push(worker());
    }
    await Promise.all(workers);

    setSession(prev => prev ? { ...prev, active: false, done: true } : prev);
    setTimeout(() => onSuccess(), 1200);
  }, [selectedFiles, user, projectId, flightId, onSuccess]);

  // ── Drone receive ──────────────────────────────────────────────────────────

  const handleDroneReceive = async () => {
    if (!droneUrl.trim()) { setDroneStatus('Enter the drone API endpoint URL.'); return; }
    setDroneReceiving(true);
    setDroneStatus('Connecting to drone...');
    try {
      const separator = droneUrl.trim().includes('?') ? '&' : '?';
      const res = await fetch(`${droneUrl.trim()}${separator}limit=350`, { headers: { 'Content-Type': 'application/json' } });
      if (!res.ok) throw new Error(`Drone API responded with HTTP ${res.status}`);
      const data = await res.json() as {
        images?: Array<{
          url: string;
          latitude?: number; longitude?: number; altitude?: number;
          captured_at?: string; filename?: string;
        }>
      };
      const imageList = data.images ?? [];
      if (!imageList.length) { setDroneStatus('No images returned from drone.'); setDroneReceiving(false); return; }
      setDroneStatus(`Receiving ${imageList.length} image(s)...`);
      let saved = 0;
      for (const img of imageList) {
        let filePath = img.url;
        let storagePath: string | null = null;

        try {
          const imgResp = await fetch(img.url);
          if (imgResp.ok) {
            const blob = await imgResp.blob();
            const filename = img.filename ?? img.url.split('/').pop() ?? `drone-${Date.now()}.jpg`;
            const uniqueId = crypto.randomUUID();
            const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
            const uploadPath = `project-${projectId}/raw/${uniqueId}-${safeName}`;

            const { error: storageErr } = await supabase.storage
              .from('uav-images')
              .upload(uploadPath, blob, { contentType: blob.type || 'image/jpeg', upsert: false });

            if (!storageErr) {
              const { data: signedData } = await supabase.storage
                .from('uav-images')
                .createSignedUrl(uploadPath, 60 * 60 * 6);
              filePath = signedData?.signedUrl ?? filePath;
              storagePath = `uav-images/${uploadPath}`;
            }
          }
        } catch {
          // keep original URL if download fails
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (supabase.from('images') as any).insert({
          project_id: projectId,
          flight_id: flightId,
          source: 'drone',
          file_path: filePath,
          storage_path: storagePath,
          filename: img.filename ?? img.url.split('/').pop() ?? 'drone-image.jpg',
          latitude: img.latitude ?? null,
          longitude: img.longitude ?? null,
          altitude: img.altitude ?? null,
          captured_at: img.captured_at ?? new Date().toISOString(),
        });
        saved++;
        setDroneStatus(`Saved ${saved} / ${imageList.length}...`);
      }
      setDroneStatus(`Done — ${saved} image(s) received.`);
      setTimeout(() => onSuccess(), 1200);
    } catch (err) {
      setDroneStatus(`Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setDroneReceiving(false);
    }
  };

  // ── Derived counts ─────────────────────────────────────────────────────────
  const doneCount = session?.files.filter(f => f.state === 'done').length ?? 0;
  const errorCount = session?.files.filter(f => f.state === 'error').length ?? 0;
  const totalCount = session?.files.length ?? 0;
  const overallPct = totalCount > 0 ? Math.round(((doneCount + errorCount) / totalCount) * 100) : 0;

  // ── Styles ─────────────────────────────────────────────────────────────────
  const inputBase: React.CSSProperties = {
    background: 'rgba(0,0,0,0.4)',
    border: '1px solid rgba(255,255,255,0.08)',
    color: '#E2E8F0',
    borderRadius: 6,
    fontFamily: 'inherit',
  };

  return (
    <div
      className="fixed inset-0 flex items-center justify-center p-4 z-50"
      style={{ background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(4px)' }}
    >
      <div
        className="w-full max-w-2xl overflow-hidden max-h-[90vh] flex flex-col"
        style={{
          background: 'rgba(15,23,42,0.98)',
          border: '1px solid rgba(255,255,255,0.09)',
          borderRadius: 12,
          boxShadow: '0 24px 64px rgba(0,0,0,0.6)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-6 py-4 shrink-0"
          style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-8 h-8 flex items-center justify-center rounded-lg"
              style={{ background: 'rgba(0,212,255,0.1)', border: '1px solid rgba(0,212,255,0.2)' }}
            >
              <Upload className="w-4 h-4" style={{ color: '#00D4FF' }} />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-wide" style={{ color: '#F1F5F9' }}>UPLOAD IMAGES</h2>
              <p className="text-[10px] uppercase tracking-widest" style={{ color: '#475569' }}>
                {flightId ? 'Linked to flight' : 'Max 10 MB per image — 2 concurrent uploads'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={busy}
            className="w-7 h-7 flex items-center justify-center rounded-lg transition disabled:opacity-40"
            style={{ color: '#475569', background: 'rgba(255,255,255,0.04)' }}
            onMouseEnter={e => (e.currentTarget.style.color = '#E2E8F0')}
            onMouseLeave={e => (e.currentTarget.style.color = '#475569')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode tabs */}
        <div className="px-6 pt-5 pb-2 shrink-0">
          <div
            className="flex gap-1 p-1 rounded-lg"
            style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.06)' }}
          >
            {([
              { value: 'manual' as Mode, label: 'Manual Upload', icon: FolderOpen },
              { value: 'drone' as Mode, label: 'Drone Input', icon: Wifi },
            ] as const).map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                onClick={() => setMode(value)}
                disabled={busy}
                className="flex-1 flex items-center justify-center gap-2 py-2 text-sm font-semibold rounded-lg transition"
                style={{
                  background: mode === value ? 'rgba(0,212,255,0.12)' : 'transparent',
                  border: mode === value ? '1px solid rgba(0,212,255,0.3)' : '1px solid transparent',
                  color: mode === value ? '#00D4FF' : '#475569',
                }}
              >
                <Icon className="w-4 h-4" />
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="px-6 pb-6 pt-4 overflow-y-auto flex-1">
          {/* ── MANUAL MODE ── */}
          {mode === 'manual' && (
            <div className="space-y-4">
              {/* Info banner */}
              <div
                className="px-4 py-3 rounded-lg text-xs"
                style={{ background: 'rgba(0,212,255,0.04)', border: '1px solid rgba(0,212,255,0.12)', color: '#94A3B8' }}
              >
                <span style={{ color: '#00D4FF', fontWeight: 600 }}>Manual Upload — </span>
                JPG, PNG, TIFF, HEIC. Max <strong style={{ color: '#F1F5F9' }}>10 MB</strong> per file.
                {' '}Up to {CONCURRENCY} files upload simultaneously. Failed files are retried up to {MAX_RETRIES}×.
              </div>

              {/* Oversize warning */}
              {oversizeFiles.length > 0 && (
                <div
                  className="px-4 py-3 rounded-lg text-xs space-y-1"
                  style={{ background: 'rgba(248,113,113,0.06)', border: '1px solid rgba(248,113,113,0.2)', color: '#F87171' }}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {oversizeFiles.length} file{oversizeFiles.length !== 1 ? 's' : ''} exceed 10 MB and were excluded:
                  </div>
                  <ul className="pl-5 space-y-0.5 list-disc">
                    {oversizeFiles.slice(0, 6).map((n, i) => <li key={i} className="truncate">{n}</li>)}
                    {oversizeFiles.length > 6 && <li>…and {oversizeFiles.length - 6} more</li>}
                  </ul>
                </div>
              )}

              {/* Drop zone */}
              {!session && (
                <div
                  className="py-8 text-center cursor-pointer rounded-lg transition-all duration-150"
                  style={{ border: '2px dashed rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.2)' }}
                  onClick={() => fileInputRef.current?.click()}
                  onMouseEnter={e => {
                    (e.currentTarget as HTMLDivElement).style.borderColor = 'rgba(0,212,255,0.4)';
                    (e.currentTarget as HTMLDivElement).style.background = 'rgba(0,212,255,0.03)';
                  }}
                  onMouseLeave={e => {
                    (e.currentTarget as HTMLDivElement).style.borderColor = 'rgba(255,255,255,0.1)';
                    (e.currentTarget as HTMLDivElement).style.background = 'rgba(0,0,0,0.2)';
                  }}
                >
                  <Upload className="w-8 h-8 mx-auto mb-3" style={{ color: '#334155' }} />
                  <p className="text-sm font-semibold mb-1" style={{ color: '#94A3B8' }}>Click to select images</p>
                  <p className="text-xs" style={{ color: '#334155' }}>JPG, PNG, TIFF, HEIC — max 10 MB each</p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*"
                    className="hidden"
                    onChange={handleFileSelect}
                  />
                </div>
              )}

              {/* File list preview (before upload) */}
              {selectedFiles.length > 0 && !session && (
                <div
                  className="p-3 rounded-lg"
                  style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.06)' }}
                >
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-semibold" style={{ color: '#E2E8F0' }}>
                      {selectedFiles.length} file{selectedFiles.length !== 1 ? 's' : ''} ready
                    </p>
                    <button
                      onClick={clearSelection}
                      className="text-xs transition"
                      style={{ color: '#334155' }}
                      onMouseEnter={e => (e.currentTarget.style.color = '#F87171')}
                      onMouseLeave={e => (e.currentTarget.style.color = '#334155')}
                    >
                      Clear
                    </button>
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                    {selectedFiles.slice(0, 30).map((f, i) => (
                      <div key={i} className="flex items-center gap-2 text-xs" style={{ color: '#475569' }}>
                        <div className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: '#334155' }} />
                        <span className="truncate flex-1" style={{ color: '#94A3B8' }}>{f.name}</span>
                        <span className="shrink-0 font-mono">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
                      </div>
                    ))}
                    {selectedFiles.length > 30 && (
                      <p className="text-xs pt-1" style={{ color: '#334155' }}>…and {selectedFiles.length - 30} more</p>
                    )}
                  </div>
                </div>
              )}

              {/* Upload progress */}
              {session && (
                <div className="space-y-3">
                  {/* Status line + overall bar */}
                  <div className="flex items-center justify-between text-xs">
                    <span>
                      {session.done ? (
                        <span className="flex items-center gap-1.5" style={{ color: '#34D399' }}>
                          <CheckCircle className="w-4 h-4" /> Upload complete
                        </span>
                      ) : (
                        <span className="flex items-center gap-1.5" style={{ color: '#00D4FF' }}>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Uploading… ({CONCURRENCY} parallel)
                        </span>
                      )}
                    </span>
                    <span style={{ color: '#475569' }}>
                      {doneCount + errorCount} / {totalCount}
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.06)' }}>
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${overallPct}%`,
                        background: errorCount > 0
                          ? 'linear-gradient(90deg, #00D4FF 70%, #F87171)'
                          : 'linear-gradient(90deg, #00D4FF, #38BDF8)',
                      }}
                    />
                  </div>

                  {/* Per-file list */}
                  <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                    {session.files.map((f, i) => (
                      <div key={i} className="flex items-center gap-2 text-xs">
                        <div
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{
                            background:
                              f.state === 'done' ? '#34D399'
                              : f.state === 'error' ? '#F87171'
                              : f.state === 'uploading' ? '#00D4FF'
                              : '#334155',
                          }}
                        />
                        <span className="truncate flex-1" style={{ color: '#94A3B8' }}>{f.name}</span>
                        <span className="shrink-0 font-mono" style={{ color: '#334155' }}>
                          {(f.size / 1024 / 1024).toFixed(1)} MB
                        </span>
                        {f.state === 'uploading' && (
                          <Loader2 className="w-3 h-3 animate-spin shrink-0" style={{ color: '#00D4FF' }} />
                        )}
                        {f.state === 'done' && (
                          <CheckCircle className="w-3 h-3 shrink-0" style={{ color: '#34D399' }} />
                        )}
                        {f.state === 'error' && (
                          <span title={f.error}>
                            <AlertCircle className="w-3 h-3 shrink-0" style={{ color: '#F87171' }} />
                          </span>
                        )}
                      </div>
                    ))}
                  </div>

                  {errorCount > 0 && (
                    <div
                      className="px-3 py-2 rounded-lg text-xs"
                      style={{ background: 'rgba(248,113,113,0.06)', border: '1px solid rgba(248,113,113,0.2)', color: '#F87171' }}
                    >
                      {errorCount} file{errorCount !== 1 ? 's' : ''} failed after {MAX_RETRIES} attempts. Check network and try again.
                    </div>
                  )}

                  {session.done && doneCount > 0 && (
                    <div
                      className="px-3 py-2 rounded-lg text-xs"
                      style={{ background: 'rgba(52,211,153,0.06)', border: '1px solid rgba(52,211,153,0.2)', color: '#34D399' }}
                    >
                      {doneCount} image{doneCount !== 1 ? 's' : ''} uploaded successfully
                      {errorCount > 0 ? `, ${errorCount} failed` : ''}
                    </div>
                  )}
                </div>
              )}

              {/* Action buttons */}
              <div className="flex gap-3 pt-1">
                <button
                  onClick={onClose}
                  disabled={busy}
                  className="flex-1 px-4 py-2.5 text-sm font-semibold rounded-lg transition disabled:opacity-50"
                  style={{ border: '1px solid rgba(255,255,255,0.1)', color: '#94A3B8', background: 'transparent' }}
                  onMouseEnter={e => { if (!busy) { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.04)'; (e.currentTarget as HTMLButtonElement).style.color = '#E2E8F0'; } }}
                  onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; (e.currentTarget as HTMLButtonElement).style.color = '#94A3B8'; }}
                >
                  Cancel
                </button>
                <button
                  onClick={handleManualUpload}
                  disabled={busy || selectedFiles.length === 0 || session?.done === true}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg transition disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{
                    background: 'linear-gradient(135deg, rgba(0,212,255,0.2), rgba(56,189,248,0.12))',
                    border: '1px solid rgba(0,212,255,0.4)',
                    color: '#00D4FF',
                  }}
                  onMouseEnter={e => { if (!busy) (e.currentTarget as HTMLButtonElement).style.boxShadow = '0 0 20px rgba(0,212,255,0.15)'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.boxShadow = 'none'; }}
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  {busy
                    ? 'Uploading...'
                    : selectedFiles.length > 0
                      ? `Upload ${selectedFiles.length} Image${selectedFiles.length !== 1 ? 's' : ''}`
                      : 'Select Images'}
                </button>
              </div>
            </div>
          )}

          {/* ── DRONE MODE ── */}
          {mode === 'drone' && (
            <div className="space-y-4">
              <div
                className="px-4 py-3 rounded-lg text-xs"
                style={{ background: 'rgba(52,211,153,0.04)', border: '1px solid rgba(52,211,153,0.12)', color: '#94A3B8' }}
              >
                <span style={{ color: '#34D399', fontWeight: 600 }}>Drone Input — </span>
                Provide the HTTP endpoint from your drone or ground station. The endpoint must return JSON with an{' '}
                <code className="px-1 rounded text-[10px]" style={{ background: 'rgba(52,211,153,0.1)', color: '#34D399' }}>images</code>{' '}
                array. Each item needs at minimum a <code className="px-1 rounded text-[10px]" style={{ background: 'rgba(52,211,153,0.1)', color: '#34D399' }}>url</code> field.
              </div>

              <div>
                <label className="block text-[10px] uppercase tracking-widest font-semibold mb-2" style={{ color: '#475569' }}>
                  Drone API Endpoint URL
                </label>
                <input
                  type="text"
                  value={droneUrl}
                  onChange={e => setDroneUrl(e.target.value)}
                  placeholder="http://192.168.1.x:PORT/api/images"
                  className="w-full px-3.5 py-2.5 text-sm outline-none"
                  style={inputBase}
                  onFocus={e => {
                    e.target.style.borderColor = 'rgba(52,211,153,0.4)';
                    e.target.style.boxShadow = '0 0 0 3px rgba(52,211,153,0.06)';
                  }}
                  onBlur={e => {
                    e.target.style.borderColor = 'rgba(255,255,255,0.08)';
                    e.target.style.boxShadow = 'none';
                  }}
                />
              </div>

              {droneStatus && (
                <div
                  className="px-3 py-2.5 rounded-lg text-xs"
                  style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.06)', color: '#94A3B8' }}
                >
                  {droneStatus}
                </div>
              )}

              <div className="flex gap-3">
                <button
                  onClick={onClose}
                  disabled={droneReceiving}
                  className="flex-1 px-4 py-2.5 text-sm font-semibold rounded-lg transition disabled:opacity-50"
                  style={{ border: '1px solid rgba(255,255,255,0.1)', color: '#94A3B8', background: 'transparent' }}
                  onMouseEnter={e => { if (!droneReceiving) { (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.04)'; (e.currentTarget as HTMLButtonElement).style.color = '#E2E8F0'; } }}
                  onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = 'transparent'; (e.currentTarget as HTMLButtonElement).style.color = '#94A3B8'; }}
                >
                  Cancel
                </button>
                <button
                  onClick={handleDroneReceive}
                  disabled={droneReceiving || !droneUrl.trim()}
                  className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg transition disabled:opacity-40 disabled:cursor-not-allowed"
                  style={{
                    background: 'linear-gradient(135deg, rgba(52,211,153,0.2), rgba(52,211,153,0.1))',
                    border: '1px solid rgba(52,211,153,0.4)',
                    color: '#34D399',
                  }}
                  onMouseEnter={e => { if (!droneReceiving && droneUrl.trim()) (e.currentTarget as HTMLButtonElement).style.boxShadow = '0 0 20px rgba(52,211,153,0.12)'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.boxShadow = 'none'; }}
                >
                  <Wifi className="w-4 h-4" />
                  {droneReceiving ? 'Receiving...' : 'Receive Images'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
