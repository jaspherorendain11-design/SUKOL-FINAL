import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { Download, Loader2, AlertTriangle, CheckCircle, Info, Crosshair, X, Trash2 } from 'lucide-react';
import GCPListPanel, { GCPPoint, GCPObservationCount, getGcpColor } from './GCPListPanel';
import ImageViewer, { Marker } from './ImageViewer';
import { generateGcpListTxt } from '../utils/gcpExport';

interface ProjectImage {
  id: string;
  filename: string | null;
  file_path: string;
  storage_path: string | null;
}

interface Observation {
  id: string;
  gcp_id: string;
  image_id: string;
  pixel_x: number;
  pixel_y: number;
}

interface Props {
  projectId: string;
  projectCrs?: string;
}

const MIN_OBSERVATIONS = 3;

export default function GCPAnnotationInterface({ projectId, projectCrs }: Props) {
  const [gcps, setGcps] = useState<GCPPoint[]>([]);
  const [images, setImages] = useState<ProjectImage[]>([]);
  const [observations, setObservations] = useState<Observation[]>([]);
  const [selectedGcp, setSelectedGcp] = useState<GCPPoint | null>(null);
  const [selectedImage, setSelectedImage] = useState<ProjectImage | null>(null);
  const [annotationMode, setAnnotationMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});

  const showStatus = (type: 'success' | 'error', text: string) => {
    setStatusMsg({ type, text });
    setTimeout(() => setStatusMsg(null), 3000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [gcpRes, imgRes, obsRes] = await Promise.all([
        supabase
          .from('ground_control_points')
          .select('id, point_id, latitude, longitude, elevation, monument_type')
          .eq('project_id', projectId)
          .order('point_id'),
        supabase
          .from('images')
          .select('id, filename, file_path, storage_path')
          .eq('project_id', projectId)
          .order('captured_at', { ascending: false }),
        supabase
          .from('gcp_observations')
          .select('*')
          .eq('project_id', projectId),
      ]);

      if (gcpRes.data) setGcps(gcpRes.data);
      if (imgRes.data) setImages(imgRes.data);
      if (obsRes.data) setObservations(obsRes.data);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => { loadData(); }, [loadData]);

  const getSignedUrl = useCallback(async (image: ProjectImage): Promise<string> => {
    if (signedUrls[image.id]) return signedUrls[image.id];
    if (!image.storage_path) return image.file_path;

    const pathWithoutBucket = image.storage_path.replace(/^uav-images\//, '');
    const { data } = await supabase.storage.from('uav-images').createSignedUrl(pathWithoutBucket, 3600);
    const url = data?.signedUrl ?? image.file_path;
    setSignedUrls(prev => ({ ...prev, [image.id]: url }));
    return url;
  }, [signedUrls]);

  const handleSelectImage = useCallback(async (image: ProjectImage) => {
    setSelectedImage(image);
    await getSignedUrl(image);
  }, [getSignedUrl]);

  const handleImageClick = useCallback(async (pixelX: number, pixelY: number) => {
    if (!selectedGcp || !selectedImage || saving) return;

    const existing = observations.find(o => o.gcp_id === selectedGcp.id && o.image_id === selectedImage.id);
    if (existing) {
      const { error } = await supabase
        .from('gcp_observations')
        .update({ pixel_x: pixelX, pixel_y: pixelY })
        .eq('id', existing.id);
      if (!error) {
        setObservations(prev => prev.map(o => o.id === existing.id ? { ...o, pixel_x: pixelX, pixel_y: pixelY } : o));
        showStatus('success', 'Marker updated');
      }
      return;
    }

    setSaving(true);
    try {
      const { data, error } = await supabase
        .from('gcp_observations')
        .insert({
          project_id: projectId,
          gcp_id: selectedGcp.id,
          image_id: selectedImage.id,
          pixel_x: pixelX,
          pixel_y: pixelY,
        })
        .select()
        .single();
      if (error) throw error;
      setObservations(prev => [...prev, data]);
      showStatus('success', `Marked ${selectedGcp.point_id} in this image`);
    } catch {
      showStatus('error', 'Failed to save marker');
    } finally {
      setSaving(false);
    }
  }, [selectedGcp, selectedImage, saving, observations, projectId]);

  const deleteObservation = useCallback(async (observationId: string) => {
    try {
      const { error } = await supabase
        .from('gcp_observations')
        .delete()
        .eq('id', observationId);
      if (error) throw error;
      setObservations(prev => prev.filter(o => o.id !== observationId));
      showStatus('success', 'Tag removed successfully');
    } catch {
      showStatus('error', 'Failed to remove tag');
    }
  }, []);

  const clearAllTagsForImage = useCallback(async (imageId: string) => {
    if (!confirm('Remove all tags for this image?')) return;
    try {
      const { error } = await supabase
        .from('gcp_observations')
        .delete()
        .eq('image_id', imageId);
      if (error) throw error;
      setObservations(prev => prev.filter(o => o.image_id !== imageId));
      showStatus('success', 'All tags cleared for this image');
    } catch {
      showStatus('error', 'Failed to clear tags');
    }
  }, []);

  const buildMarkersForViewer = useCallback((): Marker[] => {
    if (!selectedImage) return [];
    return observations
      .filter(o => o.image_id === selectedImage.id)
      .map(obs => {
        const gcpIdx = gcps.findIndex(g => g.id === obs.gcp_id);
        const gcp = gcps[gcpIdx];
        return {
          id: obs.id,
          gcpId: obs.gcp_id,
          gcpLabel: gcp?.point_id ?? '?',
          gcpIndex: gcpIdx,
          pixelX: obs.pixel_x,
          pixelY: obs.pixel_y,
        };
      });
  }, [observations, selectedImage, gcps]);

  const observationCounts: GCPObservationCount[] = gcps.map(g => ({
    gcpId: g.id,
    count: observations.filter(o => o.gcp_id === g.id).length,
  }));

  const handleExportGcpFile = () => {
    try {
      const txt = generateGcpListTxt(gcps, images, observations, projectCrs);
      const blob = new Blob([txt], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'gcp_list.txt';
      a.click();
      URL.revokeObjectURL(url);
      showStatus('success', 'gcp_list.txt exported');
    } catch (err) {
      showStatus('error', err instanceof Error ? err.message : 'Export failed');
    }
  };

  const getImageTaggedCount = (imageId: string) => {
    return observations.filter(o => o.image_id === imageId).length;
  };

  const totalObservations = observations.length;
  const gcpsComplete = gcps.filter(g => observationCounts.find(o => o.gcpId === g.id)?.count ?? 0 >= MIN_OBSERVATIONS).length;
  const canExport = totalObservations > 0;

  const currentImageUrl = selectedImage ? (signedUrls[selectedImage.id] ?? selectedImage.file_path) : null;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-6 h-6 animate-spin" style={{ color: '#00D4FF' }} />
      </div>
    );
  }

  return (
    <div className="flex flex-col" style={{ height: '75vh', minHeight: 500 }}>

      {/* Top bar */}
      <div
        className="flex items-center justify-between px-4 py-2.5 flex-shrink-0 border-b"
        style={{ background: 'rgba(0,0,0,0.3)', borderColor: 'rgba(255,255,255,0.07)' }}
      >
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold" style={{ color: '#94A3B8' }}>GCP Annotation</span>
            <span
              className="text-[10px] px-2 py-0.5 rounded-full font-semibold"
              style={{ background: 'rgba(0,212,255,0.1)', color: '#00D4FF', border: '1px solid rgba(0,212,255,0.2)' }}
            >
              {totalObservations} tags
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px]" style={{ color: '#475569' }}>
            <CheckCircle className="w-3 h-3" style={{ color: '#34D399' }} />
            {gcpsComplete}/{gcps.length} GCPs complete
          </div>
        </div>

        <div className="flex items-center gap-2">
          {statusMsg && (
            <div
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium animate-fade-in"
              style={{
                background: statusMsg.type === 'success' ? 'rgba(52,211,153,0.1)' : 'rgba(248,113,113,0.1)',
                color: statusMsg.type === 'success' ? '#34D399' : '#F87171',
                border: `1px solid ${statusMsg.type === 'success' ? 'rgba(52,211,153,0.2)' : 'rgba(248,113,113,0.2)'}`,
              }}
            >
              {statusMsg.type === 'success' ? <CheckCircle className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
              {statusMsg.text}
            </div>
          )}
          {saving && (
            <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: '#00D4FF' }} />
          )}
          {selectedImage && observations.some(o => o.image_id === selectedImage.id) && (
            <button
              onClick={() => clearAllTagsForImage(selectedImage.id)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all"
              style={{ background: 'rgba(239,68,68,0.1)', color: '#F87171', border: '1px solid rgba(239,68,68,0.25)' }}
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear All Tags
            </button>
          )}
          <button
            onClick={handleExportGcpFile}
            disabled={!canExport}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all disabled:opacity-40"
            style={{ background: 'rgba(251,191,36,0.1)', color: '#FBBF24', border: '1px solid rgba(251,191,36,0.25)' }}
          >
            <Download className="w-3.5 h-3.5" />
            Export gcp_list.txt
          </button>
        </div>
      </div>

      {/* Info banner if no GCPs */}
      {gcps.length === 0 && (
        <div
          className="flex items-center gap-2 px-4 py-3 text-xs flex-shrink-0"
          style={{ background: 'rgba(59,130,246,0.06)', borderBottom: '1px solid rgba(59,130,246,0.15)', color: '#60A5FA' }}
        >
          <Info className="w-3.5 h-3.5 flex-shrink-0" />
          No Ground Control Points found. Add GCPs in the GCPs tab with latitude, longitude, and elevation coordinates.
        </div>
      )}

      {/* Info banner if no images */}
      {gcps.length > 0 && images.length === 0 && (
        <div
          className="flex items-center gap-2 px-4 py-3 text-xs flex-shrink-0"
          style={{ background: 'rgba(251,191,36,0.06)', borderBottom: '1px solid rgba(251,191,36,0.15)', color: '#FBBF24' }}
        >
          <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
          No images uploaded for this project. Upload images in the Images tab first.
        </div>
      )}

      {/* Annotation mode indicator */}
      {selectedGcp && selectedImage && (
        <div
          className="flex items-center justify-between px-4 py-2 flex-shrink-0"
          style={{
            background: annotationMode ? 'rgba(0,212,255,0.08)' : 'rgba(0,0,0,0.2)',
            borderBottom: '1px solid rgba(255,255,255,0.06)',
          }}
        >
          <div className="flex items-center gap-2 text-xs">
            <div
              className="w-3 h-3 rounded-full"
              style={{ background: getGcpColor(gcps.findIndex(g => g.id === selectedGcp.id)) }}
            />
            <span style={{ color: '#94A3B8' }}>
              Tagging: <span className="font-bold" style={{ color: '#F1F5F9' }}>{selectedGcp.point_id}</span>
            </span>
            <span style={{ color: '#475569' }}>in</span>
            <span style={{ color: '#94A3B8' }} className="font-medium">{selectedImage.filename || 'image'}</span>
            {observations.find(o => o.gcp_id === selectedGcp.id && o.image_id === selectedImage.id) && (
              <span
                className="px-1.5 py-0.5 rounded text-[10px] font-bold"
                style={{ background: 'rgba(34,197,94,0.1)', color: '#22C55E' }}
              >
                Tagged — click to update
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setAnnotationMode(v => !v)}
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all"
              style={
                annotationMode
                  ? { background: 'rgba(0,212,255,0.2)', color: '#00D4FF', border: '1px solid rgba(0,212,255,0.4)' }
                  : { background: 'rgba(255,255,255,0.05)', color: '#475569', border: '1px solid rgba(255,255,255,0.1)' }
              }
            >
              <Crosshair className="w-3.5 h-3.5" />
              {annotationMode ? 'Click Mode ON' : 'Enable Clicking'}
            </button>
            <button
              onClick={() => { setAnnotationMode(false); setSelectedGcp(null); }}
              className="p-1 rounded transition-colors"
              style={{ color: '#475569' }}
              title="Clear selection"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main split pane */}
      <div className="flex flex-1 min-h-0">
        {/* Left: GCP list */}
        <div className="w-48 flex-shrink-0">
          <GCPListPanel
            gcps={gcps}
            selectedGcpId={selectedGcp?.id ?? null}
            observationCounts={observationCounts}
            onSelectGcp={gcp => {
              setSelectedGcp(gcp);
              setAnnotationMode(true);
            }}
            minRequired={MIN_OBSERVATIONS}
          />
        </div>

        {/* Center: Image viewer */}
        <div className="flex-1 min-w-0">
          <ImageViewer
            imageSrc={currentImageUrl}
            markers={buildMarkersForViewer()}
            annotationMode={annotationMode && !!selectedGcp}
            onImageClick={handleImageClick}
            onDeleteMarker={deleteObservation}
            selectedGcpId={selectedGcp?.id ?? null}
          />
        </div>

        {/* Right: Observations for current image */}
        {selectedImage && (
          <div
            className="w-44 flex-shrink-0 flex flex-col border-l overflow-hidden"
            style={{ background: 'rgba(0,0,0,0.2)', borderColor: 'rgba(255,255,255,0.07)' }}
          >
            <div
              className="px-3 py-2 flex items-center justify-between flex-shrink-0 border-b"
              style={{ borderColor: 'rgba(255,255,255,0.07)' }}
            >
              <span className="text-[10px] font-semibold" style={{ color: '#94A3B8' }}>
                Tags on image
              </span>
              <span className="text-[10px] font-bold" style={{ color: '#475569' }}>
                {observations.filter(o => o.image_id === selectedImage.id).length}
              </span>
            </div>
            <div className="flex-1 overflow-y-auto">
              {observations.filter(o => o.image_id === selectedImage.id).length === 0 ? (
                <div className="px-3 py-4 text-[10px] text-center" style={{ color: '#334155' }}>
                  No tags yet
                </div>
              ) : (
                observations
                  .filter(o => o.image_id === selectedImage.id)
                  .map(obs => {
                    const gcp = gcps.find(g => g.id === obs.gcp_id);
                    const gcpIdx = gcps.findIndex(g => g.id === obs.gcp_id);
                    return (
                      <div
                        key={obs.id}
                        className="flex items-center gap-2 px-3 py-1.5 border-b"
                        style={{ borderColor: 'rgba(255,255,255,0.04)' }}
                      >
                        <div
                          className="w-2 h-2 rounded-full flex-shrink-0"
                          style={{ background: getGcpColor(gcpIdx) }}
                        />
                        <span className="text-[10px] flex-1 font-medium truncate" style={{ color: '#CBD5E1' }}>
                          {gcp?.point_id ?? '?'}
                        </span>
                        <button
                          onClick={() => deleteObservation(obs.id)}
                          className="p-1 rounded transition-colors flex-shrink-0"
                          style={{ color: '#475569' }}
                          onMouseEnter={e => (e.currentTarget.style.color = '#F87171')}
                          onMouseLeave={e => (e.currentTarget.style.color = '#475569')}
                          title="Delete this observation"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom: Thumbnail strip */}
      <div
        className="flex-shrink-0 border-t"
        style={{ background: 'rgba(0,0,0,0.4)', borderColor: 'rgba(255,255,255,0.07)', height: 96 }}
      >
        {images.length === 0 ? (
          <div className="flex items-center justify-center h-full text-xs" style={{ color: '#334155' }}>
            No images available
          </div>
        ) : (
          <div className="flex gap-2 h-full overflow-x-auto px-3 py-2 items-center">
            {images.map(image => {
              const isSelected = selectedImage?.id === image.id;
              const tagCount = getImageTaggedCount(image.id);

              return (
                <button
                  key={image.id}
                  onClick={() => handleSelectImage(image)}
                  className="relative flex-shrink-0 rounded-lg overflow-hidden transition-all duration-150"
                  style={{
                    width: 72,
                    height: 72,
                    border: isSelected
                      ? '2px solid rgba(0,212,255,0.8)'
                      : '2px solid rgba(255,255,255,0.08)',
                    boxShadow: isSelected ? '0 0 12px rgba(0,212,255,0.3)' : 'none',
                  }}
                >
                  <img
                    src={signedUrls[image.id] ?? image.file_path}
                    alt={image.filename || 'image'}
                    className="w-full h-full object-cover"
                    onError={e => { e.currentTarget.style.display = 'none'; }}
                    onLoad={() => {}}
                  />
                  {tagCount > 0 && (
                    <div
                      className="absolute top-1 right-1 w-4 h-4 rounded-full flex items-center justify-center text-[9px] font-bold"
                      style={{ background: '#34D399', color: '#0F172A' }}
                    >
                      {tagCount}
                    </div>
                  )}
                  {isSelected && (
                    <div
                      className="absolute inset-0"
                      style={{ background: 'rgba(0,212,255,0.08)' }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
