import { useState, useEffect } from 'react';
import { MapContainer, TileLayer, Polygon, useMapEvents } from 'react-leaflet';
import { supabase } from '../lib/supabase';
import { Project } from '../types';
import { X, Info, Trash2, CheckCircle } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet-geometryutil';

interface DrawBoundaryModalProps {
  projects: Project[];
  onClose: () => void;
  onSuccess: () => void;
}

function DrawingControl({
  onPointsChange,
}: {
  onPointsChange: (points: [number, number][]) => void;
}) {
  const [points, setPoints] = useState<[number, number][]>([]);

  useMapEvents({
    click(e) {
      const newPoints = [...points, [e.latlng.lat, e.latlng.lng] as [number, number]];
      setPoints(newPoints);
      onPointsChange(newPoints);
    },
  });

  return points.length > 0 ? (
    <Polygon
      positions={points}
      pathOptions={{
        color: '#3b82f6',
        fillColor: '#3b82f6',
        fillOpacity: 0.2,
        weight: 2,
      }}
    />
  ) : null;
}

function buildTechnicalDescription(name: string, points: [number, number][], area: { sqm: number; hectares: number; acres: number }): string {
  const lines: string[] = [
    `Survey Boundary: ${name}`,
    `Total Points: ${points.length}`,
    ``,
    `Area Summary:`,
    `  Square Meters : ${area.sqm.toLocaleString(undefined, { maximumFractionDigits: 2 })} m²`,
    `  Hectares      : ${area.hectares.toFixed(4)} ha`,
    `  Acres         : ${area.acres.toFixed(4)} ac`,
    ``,
    `Coordinate List (WGS84, SRID 4326):`,
  ];
  points.forEach(([lat, lng], i) => {
    lines.push(`  Point ${i + 1}: Lat ${lat.toFixed(8)}, Lng ${lng.toFixed(8)}`);
  });
  lines.push(`  (Closing to Point 1)`);
  return lines.join('\n');
}

export default function DrawBoundaryModal({
  projects,
  onClose,
  onSuccess,
}: DrawBoundaryModalProps) {
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [boundaryName, setBoundaryName] = useState('');
  const [points, setPoints] = useState<[number, number][]>([]);
  const [area, setArea] = useState<{ sqm: number; hectares: number; acres: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedResult, setSavedResult] = useState<{ technicalDescription: string; areaInfo: { sqm: number; hectares: number; acres: number } } | null>(null);
  const [center, setCenter] = useState<[number, number]>([14.5995, 120.9842]);

  const projectsWithLocation = projects.filter((p) => p.location);

  useEffect(() => {
    if (projectsWithLocation.length > 0 && !selectedProjectId) {
      const firstProject = projectsWithLocation[0];
      setSelectedProjectId(firstProject.id);
      if (firstProject.location) {
        setCenter([firstProject.location.latitude, firstProject.location.longitude]);
      }
    }
  }, [projectsWithLocation]);

  useEffect(() => {
    const project = projects.find((p) => p.id === selectedProjectId);
    if (project?.location) {
      setCenter([project.location.latitude, project.location.longitude]);
    }
  }, [selectedProjectId, projects]);

  useEffect(() => {
    if (points.length >= 3) {
      const latLngs = points.map(([lat, lng]) => L.latLng(lat, lng));
      const areaSqm = L.GeometryUtil.geodesicArea(latLngs);
      setArea({
        sqm: areaSqm,
        hectares: areaSqm / 10000,
        acres: areaSqm / 4046.86,
      });
    } else {
      setArea(null);
    }
  }, [points]);

  const handleClearPoints = () => {
    setPoints([]);
    setArea(null);
    setSavedResult(null);
  };

  const handleSave = async () => {
    if (!selectedProjectId || points.length < 3 || !boundaryName) {
      alert('Please select a project, draw at least 3 points, and provide a name');
      return;
    }
    if (!area) return;

    setSaving(true);

    try {
      const coordinates = points.map(([lat, lng]) => ({ lng, lat }));
      const { data: boundaryData, error: boundaryError } = await supabase.rpc('create_boundary', {
        p_project_id: selectedProjectId,
        p_name: boundaryName,
        p_coordinates: coordinates,
      });

      if (boundaryError) throw boundaryError;

      const boundaryId: string | null = boundaryData ?? null;

      if (boundaryId) {
        const techDesc = buildTechnicalDescription(boundaryName, points, area);
        const coordsJson = points.map(([lat, lng], i) => ({ point: i + 1, latitude: lat, longitude: lng }));

        await supabase.from('survey_results').insert({
          boundary_id: boundaryId,
          area_sqm: area.sqm,
          area_hectares: area.hectares,
          area_acres: area.acres,
          technical_description: techDesc,
          coordinates_json: coordsJson,
        });

        setSavedResult({ technicalDescription: techDesc, areaInfo: area });
      } else {
        onSuccess();
      }
    } catch (error) {
      console.error('Error saving boundary:', error);
      alert('Failed to save boundary');
    } finally {
      setSaving(false);
    }
  };

  if (savedResult) {
    return (
      <div className="fixed inset-0 flex items-center justify-center p-4 z-50" style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)' }}>
        <div className="rounded-2xl max-w-2xl w-full p-6 max-h-[90vh] overflow-y-auto" style={{ background: 'rgba(15,23,42,0.98)', border: '1px solid rgba(255,255,255,0.1)', boxShadow: '0 24px 64px rgba(0,0,0,0.6)' }}>
          <div className="flex items-center gap-3 mb-5">
            <div className="rounded-full p-2" style={{ background: 'rgba(52,211,153,0.15)' }}>
              <CheckCircle className="w-6 h-6" style={{ color: '#34D399' }} />
            </div>
            <div>
              <h2 className="text-xl font-semibold" style={{ color: '#E2E8F0' }}>Boundary Saved</h2>
              <p className="text-sm" style={{ color: '#475569' }}>Survey result has been recorded</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 mb-5">
            <div className="rounded-xl p-3 text-center" style={{ background: 'rgba(0,212,255,0.08)', border: '1px solid rgba(0,212,255,0.2)' }}>
              <p className="text-lg font-bold" style={{ color: '#00D4FF' }}>{savedResult.areaInfo.sqm.toLocaleString(undefined, { maximumFractionDigits: 0 })}</p>
              <p className="text-xs font-medium" style={{ color: '#0097b8' }}>m²</p>
            </div>
            <div className="rounded-xl p-3 text-center" style={{ background: 'rgba(52,211,153,0.08)', border: '1px solid rgba(52,211,153,0.2)' }}>
              <p className="text-lg font-bold" style={{ color: '#34D399' }}>{savedResult.areaInfo.hectares.toFixed(4)}</p>
              <p className="text-xs font-medium" style={{ color: '#059669' }}>hectares</p>
            </div>
            <div className="rounded-xl p-3 text-center" style={{ background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.2)' }}>
              <p className="text-lg font-bold" style={{ color: '#FBBF24' }}>{savedResult.areaInfo.acres.toFixed(4)}</p>
              <p className="text-xs font-medium" style={{ color: '#d97706' }}>acres</p>
            </div>
          </div>

          <div className="mb-5">
            <p className="text-sm font-medium mb-2" style={{ color: '#94A3B8' }}>Technical Description</p>
            <pre className="rounded-lg p-4 text-xs font-mono whitespace-pre-wrap overflow-x-auto" style={{ background: 'rgba(0,0,0,0.4)', border: '1px solid rgba(255,255,255,0.08)', color: '#94A3B8' }}>
              {savedResult.technicalDescription}
            </pre>
          </div>

          <button
            onClick={onSuccess}
            className="w-full px-4 py-2.5 rounded-lg font-medium transition"
            style={{ background: 'rgba(0,212,255,0.15)', color: '#00D4FF', border: '1px solid rgba(0,212,255,0.3)' }}
            onMouseEnter={e => (e.currentTarget.style.background = 'rgba(0,212,255,0.22)')}
            onMouseLeave={e => (e.currentTarget.style.background = 'rgba(0,212,255,0.15)')}
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 flex items-center justify-center p-4 z-50" style={{ background: 'rgba(0,0,0,0.75)', backdropFilter: 'blur(4px)' }}>
      <div className="rounded-2xl max-w-5xl w-full h-[90vh] flex flex-col" style={{ background: 'rgba(15,23,42,0.98)', border: '1px solid rgba(255,255,255,0.1)', boxShadow: '0 24px 64px rgba(0,0,0,0.6)' }}>
        <div className="p-6" style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-semibold" style={{ color: '#E2E8F0' }}>Draw Survey Boundary</h2>
            <button onClick={onClose} className="transition" style={{ color: '#475569' }}
              onMouseEnter={e => (e.currentTarget.style.color = '#94A3B8')}
              onMouseLeave={e => (e.currentTarget.style.color = '#475569')}
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-2" style={{ color: '#94A3B8' }}>Select Project</label>
              <select
                value={selectedProjectId}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="input"
              >
                <option value="">Choose a project...</option>
                {projectsWithLocation.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium mb-2" style={{ color: '#94A3B8' }}>Boundary Name</label>
              <input
                type="text"
                value={boundaryName}
                onChange={(e) => setBoundaryName(e.target.value)}
                placeholder="e.g., North Field"
                className="input"
              />
            </div>
          </div>

          <div className="mt-4 p-4 rounded-lg" style={{ background: 'rgba(0,212,255,0.06)', border: '1px solid rgba(0,212,255,0.2)' }}>
            <p className="text-sm mb-2" style={{ color: '#94A3B8' }}>
              Click on the map to place points and create a polygon. At least 3 points are required.
            </p>
            <div className="flex items-center justify-between">
              <p className="text-sm" style={{ color: '#CBD5E1' }}>
                Points placed: <strong style={{ color: '#00D4FF' }}>{points.length}</strong>
                {points.length >= 3 && <span className="ml-2 font-medium" style={{ color: '#34D399' }}>Polygon ready</span>}
              </p>
              {points.length > 0 && (
                <button
                  onClick={handleClearPoints}
                  className="flex items-center space-x-1 text-sm transition"
                  style={{ color: '#F87171' }}
                  onMouseEnter={e => (e.currentTarget.style.color = '#FCA5A5')}
                  onMouseLeave={e => (e.currentTarget.style.color = '#F87171')}
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          {area && (
            <div className="mt-4 p-4 rounded-lg" style={{ background: 'rgba(52,211,153,0.06)', border: '1px solid rgba(52,211,153,0.2)' }}>
              <div className="flex items-start space-x-2">
                <Info className="w-5 h-5 mt-0.5 shrink-0" style={{ color: '#34D399' }} />
                <div className="flex-1">
                  <p className="text-sm font-semibold mb-2" style={{ color: '#34D399' }}>Live Area Calculation</p>
                  <div className="grid grid-cols-3 gap-4 text-sm">
                    <div className="rounded-lg p-2.5 text-center" style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(52,211,153,0.15)' }}>
                      <p className="text-lg font-bold" style={{ color: '#E2E8F0' }}>
                        {area.sqm.toLocaleString(undefined, { maximumFractionDigits: 0 })}
                      </p>
                      <p className="text-xs font-medium" style={{ color: '#475569' }}>m²</p>
                    </div>
                    <div className="rounded-lg p-2.5 text-center" style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(52,211,153,0.15)' }}>
                      <p className="text-lg font-bold" style={{ color: '#34D399' }}>{area.hectares.toFixed(4)}</p>
                      <p className="text-xs font-medium" style={{ color: '#475569' }}>ha</p>
                    </div>
                    <div className="rounded-lg p-2.5 text-center" style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(52,211,153,0.15)' }}>
                      <p className="text-lg font-bold" style={{ color: '#E2E8F0' }}>{area.acres.toFixed(4)}</p>
                      <p className="text-xs font-medium" style={{ color: '#475569' }}>ac</p>
                    </div>
                  </div>
                  <p className="text-xs mt-2" style={{ color: '#34D399' }}>
                    Computed using geodetic area calculation (WGS84, ST_Area compatible)
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex-1 relative">
          <MapContainer
            center={center}
            zoom={15}
            className="h-full w-full"
            style={{ background: '#f1f5f9' }}
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <DrawingControl onPointsChange={setPoints} />
          </MapContainer>
        </div>

        <div className="p-6" style={{ borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <div className="flex items-center space-x-3">
            <button
              onClick={onClose}
              className="flex-1 px-4 py-2.5 rounded-lg font-medium transition"
              style={{ border: '1px solid rgba(255,255,255,0.1)', color: '#94A3B8', background: 'transparent' }}
              onMouseEnter={e => { (e.currentTarget.style.background = 'rgba(255,255,255,0.04)'); (e.currentTarget.style.color = '#E2E8F0'); }}
              onMouseLeave={e => { (e.currentTarget.style.background = 'transparent'); (e.currentTarget.style.color = '#94A3B8'); }}
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              disabled={!selectedProjectId || points.length < 3 || !boundaryName || saving}
              className="flex-1 px-4 py-2.5 rounded-lg font-medium transition disabled:opacity-50 disabled:cursor-not-allowed"
              style={{ background: 'rgba(0,212,255,0.15)', color: '#00D4FF', border: '1px solid rgba(0,212,255,0.35)' }}
              onMouseEnter={e => { if (!saving) e.currentTarget.style.background = 'rgba(0,212,255,0.22)'; }}
              onMouseLeave={e => (e.currentTarget.style.background = 'rgba(0,212,255,0.15)')}
            >
              {saving ? 'Saving...' : 'Save Boundary & Generate Report'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
