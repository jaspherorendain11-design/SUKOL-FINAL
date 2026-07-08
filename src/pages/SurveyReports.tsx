import { Fragment, useEffect, useState, useCallback, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { generatePhilippineSurveyReturn } from '../utils/philippineReportGenerator';
import {
  Search, FileText, MapPin, Calendar, Layers,
  ChevronDown, ChevronRight, Loader2, AlertCircle, CheckCircle,
  RefreshCw, BarChart3, Ruler, FolderOpen, Tag, StickyNote,
  Triangle, Filter, Map, Navigation, BookOpen,
  ChevronUp, Eye, EyeOff,
} from 'lucide-react';
import TechnicalDescriptionMap from '../components/TechnicalDescriptionMap';
import SurveyReturns from '../components/SurveyReturns';

interface ProjectRecord {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  location: { latitude: number; longitude: number } | null;
}

interface BoundaryRecord {
  id: string;
  project_id: string;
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
  updated_at: string;
}

interface ReportEntry {
  project: ProjectRecord;
  boundaries: BoundaryRecord[];
  totalAreaHa: number;
  totalAreaSqm: number;
  mainBoundary: BoundaryRecord | null;
  subParcels: BoundaryRecord[];
}

type ExportState = 'idle' | 'ph_pdf';

interface CadastralRecord {
  id: string;
  parcel_id: string | null;
  lot_no: string | null;
  block_no: string | null;
  survey_no: string | null;
  title_no: string | null;
  registered_owner: string | null;
  survey_authority: string | null;
  adjoining_owners: { line: string; name: string; description: string }[];
  barangay: string | null;
  municipality: string | null;
  province: string | null;
  island: string | null;
  land_classification: string | null;
}

interface GCPRecord {
  id: string;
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

function formatArea(sqm: number): string {
  if (sqm >= 10000) return `${(sqm / 10000).toFixed(4)} ha`;
  return `${sqm.toFixed(2)} m²`;
}

function formatDist(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(3)} km`;
  return `${m.toFixed(2)} m`;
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

export default function SurveyReports() {
  const { user } = useAuth();
  const [reports, setReports] = useState<ReportEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterHasBoundary, setFilterHasBoundary] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [exportState, setExportState] = useState<ExportState>('idle');
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [expandedBoundaryId, setExpandedBoundaryId] = useState<string | null>(null);
  const [surveyorOverride, setSurveyorOverride] = useState('');
  const [surveyorLicenseNo, setSurveyorLicenseNo] = useState('');
  const [cadastralData, setCadastralData] = useState<CadastralRecord | null>(null);
  const [cadastralRecords, setCadastralRecords] = useState<CadastralRecord[]>([]);
  const [gcpData, setGcpData] = useState<GCPRecord[]>([]);
  const [showSurveyReturns, setShowSurveyReturns] = useState(false);
  const [showTDMap, setShowTDMap] = useState(false);
  const [selectedBoundaryForViewer, setSelectedBoundaryForViewer] = useState<string | null>(null);
  const [snapshotAvailable, setSnapshotAvailable] = useState<boolean | null>(null);

  const showStatus = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    setStatusMsg({ type, text });
    setTimeout(() => setStatusMsg(null), 3500);
  }, []);


  function loadMapSnapshot(projectId: string): string | null {
    const storageKey = `sukol_map_snapshot_${projectId}`;
    const dataUrl = localStorage.getItem(storageKey);
    console.log('[SUKOL] Snapshot from localStorage:', dataUrl ? 'found, length=' + dataUrl.length : 'not found');
    return dataUrl;
  }

  useEffect(() => { loadAll(); }, [user]);

  useEffect(() => {
    if (selectedProjectId) {
      loadPhilippineData(selectedProjectId);
      setSnapshotAvailable(!!loadMapSnapshot(selectedProjectId));
    }
  }, [selectedProjectId]);

  async function loadAll() {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [{ data: projectsData }, { data: boundariesData }] = await Promise.all([
        supabase.from('projects_view').select('*').eq('user_id', user.id).order('created_at', { ascending: false }),
        supabase.from('survey_boundaries').select('*').eq('user_id', user.id).order('is_main_boundary', { ascending: false }).order('created_at', { ascending: true }),
      ]);

      const projects: ProjectRecord[] = (projectsData || []);
      const boundaries: BoundaryRecord[] = (boundariesData || []) as BoundaryRecord[];

      const entries: ReportEntry[] = projects.map(p => {
        const pb = boundaries.filter(b => b.project_id === p.id);
        const totalAreaSqm = pb.reduce((s, b) => s + b.area_sqm, 0);
        return {
          project: p,
          boundaries: pb,
          totalAreaHa: totalAreaSqm / 10000,
          totalAreaSqm,
          mainBoundary: pb.find(b => b.is_main_boundary) || null,
          subParcels: pb.filter(b => !b.is_main_boundary),
        };
      });

      setReports(entries);
      if (entries.length > 0 && !selectedProjectId) {
        const withBoundaries = entries.find(r => r.boundaries.length > 0);
        setSelectedProjectId(withBoundaries?.project.id || entries[0].project.id);
      }
    } catch (err) {
      setError('Failed to load survey data');
    } finally {
      setLoading(false);
    }
  }

  async function loadPhilippineData(projectId: string) {
    const [{ data: cadastralList }, { data: gcps }] = await Promise.all([
      supabase.from('cadastral_data').select('*').eq('project_id', projectId).order('created_at', { ascending: true }),
      supabase.from('ground_control_points').select('*').eq('project_id', projectId).order('point_id'),
    ]);
    const records = (cadastralList || []) as CadastralRecord[];
    setCadastralData(records[0] || null);
    setCadastralRecords(records);
    setGcpData((gcps || []) as GCPRecord[]);
  }

  const selectedReport = reports.find(r => r.project.id === selectedProjectId) || null;

  const filteredReports = reports.filter(r => {
    const matchSearch = r.project.name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchFilter = !filterHasBoundary || r.boundaries.length > 0;
    return matchSearch && matchFilter;
  });

  async function exportPhilippinePDF(report: ReportEntry) {
    if (!report.boundaries.length) {
      showStatus('error', 'No boundaries to export');
      return;
    }

    setExportState('ph_pdf');
    try {
      const surveyor = surveyorOverride || report.mainBoundary?.surveyor_name || report.boundaries[0]?.surveyor_name || 'Licensed Geodetic Engineer';
      const location = [
        cadastralData?.barangay,
        cadastralData?.municipality,
        cadastralData?.province,
      ].filter(Boolean).join(', ') || (report.project.location ? `${report.project.location.latitude.toFixed(4)}, ${report.project.location.longitude.toFixed(4)}` : 'Philippines');

      // Load saved map snapshot directly from localStorage (no fetch needed)
      const mapImageDataUrl = loadMapSnapshot(report.project.id) || undefined;

      await generatePhilippineSurveyReturn({
        projectName: report.project.name,
        projectLocation: location,
        surveyorName: surveyor,
        surveyorLicenseNo: surveyorLicenseNo || undefined,
        surveyDate: report.mainBoundary?.surveyed_at
          ? new Date(report.mainBoundary.surveyed_at).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })
          : new Date().toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' }),
        boundaries: report.boundaries.map(b => ({
          id: b.id,
          name: b.name,
          coordinates: b.coordinates,
          area_sqm: b.area_sqm,
          area_ha: b.area_ha,
          perimeter_m: b.perimeter_m,
          is_main_boundary: b.is_main_boundary,
          land_classification: b.land_classification,
          notes: b.notes,
          surveyor_name: b.surveyor_name,
          surveyed_at: b.surveyed_at,
        })),
        featurePoints: [],
        gcps: gcpData.length > 0 ? gcpData.map(g => ({
          point_id: g.point_id,
          latitude: g.latitude,
          longitude: g.longitude,
          easting: g.easting,
          northing: g.northing,
          elevation: g.elevation,
          accuracy_horizontal: g.accuracy_horizontal,
          accuracy_vertical: g.accuracy_vertical,
          monument_type: g.monument_type,
        })) : undefined,
        cadastral: cadastralData ? {
          lot_no: cadastralData.lot_no,
          block_no: cadastralData.block_no,
          survey_no: cadastralData.survey_no,
          title_no: cadastralData.title_no,
          registered_owner: cadastralData.registered_owner,
          survey_authority: cadastralData.survey_authority,
          adjoining_owners: cadastralData.adjoining_owners,
          barangay: cadastralData.barangay,
          municipality: cadastralData.municipality,
          province: cadastralData.province,
          island: cadastralData.island,
          land_classification: cadastralData.land_classification,
        } : undefined,
        cadastralRecords: cadastralRecords.length > 0 ? cadastralRecords.map(c => ({
          lot_no: c.lot_no,
          block_no: c.block_no,
          survey_no: c.survey_no,
          title_no: c.title_no,
          registered_owner: c.registered_owner,
          survey_authority: c.survey_authority,
          adjoining_owners: c.adjoining_owners,
          barangay: c.barangay,
          municipality: c.municipality,
          province: c.province,
          island: c.island,
          land_classification: c.land_classification,
        })) : undefined,
        orthophotoImageDataUrl: mapImageDataUrl || undefined,
      });
      showStatus('success', 'Philippine Survey Returns PDF downloaded');
    } catch (e) {
      console.error(e);
      showStatus('error', 'Failed to generate Philippine PDF');
    } finally {
      setExportState('idle');
    }
  }

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', background: '#080C12' }}>
        <div style={{ textAlign: 'center' }}>
          <Loader2 style={{ width: 32, height: 32, color: '#00D4FF', margin: '0 auto 12px' }} className="animate-spin" />
          <p style={{ color: '#94A3B8', fontSize: 14 }}>Loading survey reports...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', background: '#080C12' }}>
        <div style={{ textAlign: 'center' }}>
          <AlertCircle style={{ width: 32, height: 32, color: '#F87171', margin: '0 auto 12px' }} />
          <p style={{ color: '#F1F5F9', fontWeight: 600, marginBottom: 8 }}>{error}</p>
          <button
            onClick={loadAll}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              fontSize: 13, color: '#00D4FF', background: 'none',
              cursor: 'pointer', padding: '6px 14px',
              borderRadius: 8, border: '1px solid rgba(0,212,255,0.3)',
            }}
          >
            <RefreshCw style={{ width: 13, height: 13 }} /> Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', height: '100%', background: '#080C12', overflow: 'hidden' }}>

      {/* ── LEFT SIDEBAR ── */}
      <div style={{
        width: 288,
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        background: 'rgba(8,12,18,0.98)',
        borderRight: '1px solid rgba(255,255,255,0.06)',
        height: '100%',
        overflow: 'hidden',
      }}>

        {/* Sidebar header */}
        <div style={{ padding: '18px 16px 14px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          <h1 style={{ fontSize: 11, fontWeight: 700, color: '#F1F5F9', letterSpacing: '0.12em', fontVariant: 'small-caps', marginBottom: 3 }}>
            SURVEY REPORTS
          </h1>
          <p style={{ fontSize: 11, color: '#475569' }}>Select a project</p>
        </div>

        {/* Search + filter */}
        <div style={{ padding: '10px 12px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ position: 'relative' }}>
            <Search style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', width: 13, height: 13, color: '#475569' }} />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search projects..."
              style={{
                width: '100%',
                boxSizing: 'border-box',
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 8,
                paddingLeft: 30,
                paddingRight: 10,
                paddingTop: 6,
                paddingBottom: 6,
                fontSize: 12,
                color: '#F1F5F9',
                outline: 'none',
              }}
              onFocus={e => { e.currentTarget.style.borderColor = '#00D4FF'; }}
              onBlur={e => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)'; }}
            />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={filterHasBoundary}
              onChange={e => setFilterHasBoundary(e.target.checked)}
              style={{ width: 13, height: 13, accentColor: '#00D4FF' }}
            />
            <span style={{ fontSize: 11, color: '#475569' }}>With boundaries only</span>
          </label>
        </div>

        {/* Project list */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '8px 8px' }}>
          {filteredReports.length === 0 && (
            <div style={{ textAlign: 'center', paddingTop: 32, color: '#334155', fontSize: 12 }}>
              <FolderOpen style={{ width: 22, height: 22, margin: '0 auto 8px', color: '#334155' }} />
              No projects found
            </div>
          )}
          {filteredReports.map(r => {
            const isSelected = selectedProjectId === r.project.id;
            return (
              <button
                key={r.project.id}
                onClick={() => setSelectedProjectId(r.project.id)}
                style={{
                  width: '100%',
                  textAlign: 'left',
                  display: 'block',
                  padding: '9px 12px',
                  marginBottom: 2,
                  borderRadius: 10,
                  border: 'none',
                  borderLeft: isSelected ? '2px solid #00D4FF' : '2px solid transparent',
                  background: isSelected ? 'rgba(0,212,255,0.06)' : 'transparent',
                  cursor: 'pointer',
                  transition: 'background 0.15s',
                }}
                onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = 'rgba(255,255,255,0.03)'; }}
                onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = 'transparent'; }}
              >
                <div style={{ fontSize: 12, fontWeight: 600, color: isSelected ? '#00D4FF' : '#94A3B8', marginBottom: 4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {r.project.name}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {r.boundaries.length > 0 ? (
                    <span style={{ fontSize: 11, color: '#34D399', fontWeight: 500 }}>{r.boundaries.length} {r.boundaries.length === 1 ? 'boundary' : 'boundaries'}</span>
                  ) : (
                    <span style={{ fontSize: 11, color: '#334155' }}>No boundaries</span>
                  )}
                </div>
                {r.totalAreaSqm > 0 && (
                  <div style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>{formatArea(r.totalAreaSqm)}</div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── MAIN CONTENT ── */}
      <div style={{ flex: 1, overflowY: 'auto', background: '#080C12', height: '100%' }}>
        {!selectedReport ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
            <div style={{ textAlign: 'center' }}>
              <FileText style={{ width: 44, height: 44, color: '#334155', margin: '0 auto 12px' }} />
              <p style={{ color: '#475569', fontWeight: 500, fontSize: 14 }}>Select a project to view its survey report</p>
            </div>
          </div>
        ) : (
          <div style={{ maxWidth: 896, margin: '0 auto', padding: '24px', display: 'flex', flexDirection: 'column', gap: 24 }}>

            {/* 1. HEADER PANEL */}
            <div style={{
              background: 'rgba(15,23,42,0.9)',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 16,
              padding: '20px 24px',
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
                {/* Left: project info */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 6 }}>
                    <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#00D4FF', flexShrink: 0 }} />
                    <span style={{ fontSize: 10, color: '#475569', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase' }}>Preliminary Survey Return</span>
                  </div>
                  <h2 style={{ fontSize: 20, fontWeight: 700, color: '#F1F5F9', margin: 0, marginBottom: 8 }}>
                    {selectedReport.project.name}
                  </h2>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: '#475569' }}>
                      <Calendar style={{ width: 12, height: 12 }} />
                      {new Date(selectedReport.project.created_at).toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })}
                    </span>
                    {selectedReport.project.location && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: '#475569', fontFamily: 'monospace' }}>
                        <MapPin style={{ width: 12, height: 12 }} />
                        {selectedReport.project.location.latitude.toFixed(4)}, {selectedReport.project.location.longitude.toFixed(4)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Right: export buttons + refresh */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  <button
                    onClick={loadAll}
                    disabled={exportState !== 'idle'}
                    title="Refresh"
                    style={{
                      padding: '7px',
                      borderRadius: 8,
                      border: '1px solid rgba(255,255,255,0.08)',
                      background: 'transparent',
                      color: '#475569',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      transition: 'color 0.15s',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.color = '#F1F5F9'; }}
                    onMouseLeave={e => { e.currentTarget.style.color = '#475569'; }}
                  >
                    <RefreshCw style={{ width: 15, height: 15 }} />
                  </button>

                  {selectedReport.boundaries.length > 0 && (
                    <>
                      {/* Philippine Survey Returns PDF */}
                      <button
                        onClick={() => exportPhilippinePDF(selectedReport)}
                        disabled={exportState !== 'idle'}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 6,
                          padding: '6px 14px',
                          fontSize: 11, fontWeight: 700,
                          borderRadius: 8,
                          border: '1px solid rgba(220,38,38,0.5)',
                          color: '#F87171',
                          background: 'linear-gradient(135deg, rgba(220,38,38,0.18), rgba(185,28,28,0.10))',
                          cursor: exportState !== 'idle' ? 'not-allowed' : 'pointer',
                          opacity: exportState !== 'idle' ? 0.5 : 1,
                          transition: 'box-shadow 0.15s',
                          boxShadow: 'none',
                        }}
                        onMouseEnter={e => { if (exportState === 'idle') e.currentTarget.style.boxShadow = '0 0 12px rgba(220,38,38,0.3)'; }}
                        onMouseLeave={e => { e.currentTarget.style.boxShadow = 'none'; }}
                      >
                        {exportState === 'ph_pdf' ? <Loader2 style={{ width: 13, height: 13 }} className="animate-spin" /> : <BookOpen style={{ width: 13, height: 13 }} />}
                        PH Survey Returns
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Surveyor override + viewer toggles */}
              <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <label style={{ fontSize: 11, color: '#475569', whiteSpace: 'nowrap' }}>Surveyor:</label>
                <input
                  type="text"
                  value={surveyorOverride}
                  onChange={e => setSurveyorOverride(e.target.value)}
                  placeholder={selectedReport.mainBoundary?.surveyor_name || selectedReport.boundaries[0]?.surveyor_name || 'Enter surveyor name...'}
                  style={{
                    maxWidth: 200,
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    borderRadius: 8,
                    padding: '6px 12px',
                    fontSize: 12,
                    color: '#F1F5F9',
                    outline: 'none',
                  }}
                  onFocus={e => { e.currentTarget.style.borderColor = '#00D4FF'; }}
                  onBlur={e => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)'; }}
                />
                <label style={{ fontSize: 11, color: '#475569', whiteSpace: 'nowrap' }}>PRC License No.:</label>
                <input
                  type="text"
                  value={surveyorLicenseNo}
                  onChange={e => setSurveyorLicenseNo(e.target.value)}
                  placeholder="e.g. 0012345"
                  style={{
                    maxWidth: 120,
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    borderRadius: 8,
                    padding: '6px 12px',
                    fontSize: 12,
                    color: '#F1F5F9',
                    outline: 'none',
                  }}
                  onFocus={e => { e.currentTarget.style.borderColor = '#00D4FF'; }}
                  onBlur={e => { e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)'; }}
                />
                {selectedReport.boundaries.length > 0 && (
                  <>
                    <div style={{ width: 1, height: 20, background: 'rgba(255,255,255,0.08)' }} />
                    <button
                      onClick={() => setShowTDMap(v => !v)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 6,
                        padding: '5px 12px',
                        fontSize: 11, fontWeight: 600,
                        borderRadius: 8,
                        border: `1px solid ${showTDMap ? 'rgba(34,197,94,0.5)' : 'rgba(255,255,255,0.1)'}`,
                        color: showTDMap ? '#4ADE80' : '#475569',
                        background: showTDMap ? 'rgba(34,197,94,0.08)' : 'transparent',
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                      }}
                    >
                      <Map style={{ width: 13, height: 13 }} />
                      TD Map
                    </button>
                    <button
                      onClick={() => setShowSurveyReturns(v => !v)}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 6,
                        padding: '5px 12px',
                        fontSize: 11, fontWeight: 600,
                        borderRadius: 8,
                        border: `1px solid ${showSurveyReturns ? 'rgba(251,191,36,0.5)' : 'rgba(255,255,255,0.1)'}`,
                        color: showSurveyReturns ? '#FBBF24' : '#475569',
                        background: showSurveyReturns ? 'rgba(251,191,36,0.08)' : 'transparent',
                        cursor: 'pointer',
                        transition: 'all 0.15s',
                      }}
                    >
                      <FileText style={{ width: 13, height: 13 }} />
                      Survey Returns
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* SNAPSHOT STATUS BANNER */}
            {selectedReport.boundaries.length > 0 && snapshotAvailable !== null && (
              <div style={{
                display: 'flex', flexDirection: 'column', gap: 4,
                padding: '10px 14px',
                borderRadius: 10,
                fontSize: 11, fontWeight: 500,
                background: snapshotAvailable ? 'rgba(52,211,153,0.06)' : 'rgba(251,191,36,0.06)',
                border: `1px solid ${snapshotAvailable ? 'rgba(52,211,153,0.25)' : 'rgba(251,191,36,0.25)'}`,
                color: snapshotAvailable ? '#34D399' : '#FBBF24',
              }}>
                <span>
                  {snapshotAvailable
                    ? <><CheckCircle style={{ width: 13, height: 13, flexShrink: 0, display: 'inline', verticalAlign: 'middle', marginRight: 4 }} /> Map image ready — page 2 will show your survey map</>
                    : <><AlertCircle style={{ width: 13, height: 13, flexShrink: 0, display: 'inline', verticalAlign: 'middle', marginRight: 4 }} /> No map image uploaded for this project</>
                  }
                </span>
                <span style={{ fontSize: 10, fontWeight: 400, color: '#64748B' }}>
                  {snapshotAvailable
                    ? 'To update: go to Survey Editor and click “Upload Map Image” to replace it.'
                    : 'Go to Survey Editor → take a screenshot of the map (Win + Shift + S) → click “Upload Map Image”. PDF still generates without it — page 2 will show a placeholder.'
                  }
                </span>
              </div>
            )}

            {/* 2. STATUS MESSAGE */}
            {statusMsg && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '10px 16px',
                borderRadius: 10,
                fontSize: 12, fontWeight: 500,
                background: statusMsg.type === 'success' ? 'rgba(52,211,153,0.08)' : statusMsg.type === 'info' ? 'rgba(96,165,250,0.08)' : 'rgba(248,113,113,0.08)',
                border: `1px solid ${statusMsg.type === 'success' ? 'rgba(52,211,153,0.3)' : statusMsg.type === 'info' ? 'rgba(96,165,250,0.3)' : 'rgba(248,113,113,0.3)'}`,
                color: statusMsg.type === 'success' ? '#34D399' : statusMsg.type === 'info' ? '#60A5FA' : '#F87171',
              }}>
                {statusMsg.type === 'success'
                  ? <CheckCircle style={{ width: 15, height: 15, flexShrink: 0 }} />
                  : <AlertCircle style={{ width: 15, height: 15, flexShrink: 0 }} />
                }
                {statusMsg.text}
              </div>
            )}

            {/* 3. EMPTY STATE */}
            {selectedReport.boundaries.length === 0 ? (
              <div style={{
                background: 'rgba(15,23,42,0.9)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 16,
                paddingTop: 48, paddingBottom: 48,
                textAlign: 'center',
              }}>
                <Triangle style={{ width: 30, height: 30, color: '#334155', margin: '0 auto 12px' }} />
                <p style={{ color: '#F1F5F9', fontWeight: 600, fontSize: 15, marginBottom: 6 }}>No Survey Data</p>
                <p style={{ color: '#475569', fontSize: 13 }}>This project has no boundaries or feature points yet. Open the Survey Editor to begin.</p>
              </div>
            ) : (
              <>
                {/* 4. SUMMARY STATS GRID */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
                  {[
                    { label: 'Total Parcels', value: String(selectedReport.boundaries.length), icon: Layers, color: '#00D4FF' },
                    { label: 'Total Area', value: formatArea(selectedReport.totalAreaSqm), icon: BarChart3, color: '#34D399' },
                    { label: 'Main Perimeter', value: selectedReport.mainBoundary ? formatDist(selectedReport.mainBoundary.perimeter_m) : '—', icon: Ruler, color: '#FBBF24' },
                  ].map(stat => (
                    <div key={stat.label} style={{
                      background: 'rgba(15,23,42,0.9)',
                      border: '1px solid rgba(255,255,255,0.08)',
                      borderRadius: 14,
                      padding: 16,
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                        <stat.icon style={{ width: 15, height: 15, color: stat.color }} />
                        <span style={{ fontSize: 11, color: '#475569' }}>{stat.label}</span>
                      </div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: stat.color }}>{stat.value}</div>
                    </div>
                  ))}
                </div>

                {/* 5. PARCEL & BOUNDARY TABLE */}
                {selectedReport.boundaries.length > 0 && (
                  <section style={{
                    background: 'rgba(15,23,42,0.9)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    borderRadius: 16,
                    overflow: 'hidden',
                  }}>
                    <div style={{
                      padding: '13px 20px',
                      borderBottom: '1px solid rgba(255,255,255,0.08)',
                      display: 'flex', alignItems: 'center', gap: 8,
                    }}>
                      <Layers style={{ width: 15, height: 15, color: '#00D4FF' }} />
                      <h3 style={{ fontSize: 11, fontWeight: 700, color: '#F1F5F9', letterSpacing: '0.1em', textTransform: 'uppercase', margin: 0 }}>
                        Parcel & Boundary Table
                      </h3>
                    </div>
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                        <thead>
                          <tr style={{ background: 'rgba(0,0,0,0.3)' }}>
                            {['#', 'Name', 'Type', 'Area (m²)', 'Area (ha)', 'Perimeter (m)', 'Vertices', 'Classification'].map((h, idx) => (
                              <th key={h} style={{
                                padding: '9px 14px',
                                textAlign: idx === 0 || idx === 6 ? 'center' : idx >= 3 && idx <= 5 ? 'right' : 'left',
                                fontSize: 11,
                                fontWeight: 600,
                                color: '#475569',
                                letterSpacing: '0.07em',
                                textTransform: 'uppercase',
                                whiteSpace: 'nowrap',
                              }}>{h}</th>
                            ))}
                            <th style={{ width: 32 }} />
                          </tr>
                        </thead>
                        <tbody>
                          {selectedReport.boundaries.map((b, i) => (
                            <Fragment key={b.id}>
                              <tr
                                onClick={() => setExpandedBoundaryId(expandedBoundaryId === b.id ? null : b.id)}
                                style={{
                                  cursor: 'pointer',
                                  borderLeft: b.is_main_boundary ? '2px solid #F87171' : '2px solid transparent',
                                  borderBottom: '1px solid rgba(255,255,255,0.04)',
                                  transition: 'background 0.12s',
                                }}
                                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.02)'; }}
                                onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                              >
                                <td style={{ padding: '9px 14px', textAlign: 'center', color: '#475569' }}>{i + 1}</td>
                                <td style={{ padding: '9px 14px' }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                    <div style={{ width: 7, height: 7, borderRadius: '50%', background: b.is_main_boundary ? '#F87171' : '#00D4FF', flexShrink: 0 }} />
                                    <span style={{ color: '#F1F5F9', fontWeight: 500 }}>{b.name}</span>
                                    {b.is_main_boundary && (
                                      <span style={{
                                        fontSize: 9, fontWeight: 700,
                                        background: 'rgba(248,113,113,0.15)',
                                        border: '1px solid rgba(248,113,113,0.3)',
                                        color: '#F87171',
                                        borderRadius: 4,
                                        padding: '1px 5px',
                                        letterSpacing: '0.05em',
                                      }}>MAIN</span>
                                    )}
                                  </div>
                                </td>
                                <td style={{ padding: '9px 14px', color: '#475569', textAlign: 'left' }}>{b.is_main_boundary ? 'Main' : 'Sub-Parcel'}</td>
                                <td style={{ padding: '9px 14px', textAlign: 'right', color: '#94A3B8', fontFamily: 'monospace' }}>{b.area_sqm.toFixed(2)}</td>
                                <td style={{ padding: '9px 14px', textAlign: 'right', color: '#34D399', fontFamily: 'monospace', fontWeight: 600 }}>{b.area_ha.toFixed(4)}</td>
                                <td style={{ padding: '9px 14px', textAlign: 'right', color: '#94A3B8', fontFamily: 'monospace' }}>{b.perimeter_m.toFixed(2)}</td>
                                <td style={{ padding: '9px 14px', textAlign: 'center', color: '#475569' }}>{b.coordinates.length}</td>
                                <td style={{ padding: '9px 14px', color: '#475569', fontSize: 11 }}>{b.land_classification || '—'}</td>
                                <td style={{ padding: '9px 8px', textAlign: 'center', color: '#475569' }}>
                                  {expandedBoundaryId === b.id
                                    ? <ChevronDown style={{ width: 14, height: 14 }} />
                                    : <ChevronRight style={{ width: 14, height: 14 }} />
                                  }
                                </td>
                              </tr>
                              {expandedBoundaryId === b.id && (
                                <tr key={`${b.id}-expand`}>
                                  <td colSpan={9} style={{ padding: '12px 18px', background: 'rgba(0,0,0,0.2)' }}>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                                      {(b.notes || b.surveyor_name) && (
                                        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap', fontSize: 12 }}>
                                          {b.surveyor_name && (
                                            <div><span style={{ color: '#475569' }}>Surveyor: </span><span style={{ color: '#94A3B8' }}>{b.surveyor_name}</span></div>
                                          )}
                                          {b.surveyed_at && (
                                            <div><span style={{ color: '#475569' }}>Surveyed: </span><span style={{ color: '#94A3B8' }}>{new Date(b.surveyed_at).toLocaleDateString()}</span></div>
                                          )}
                                          {b.notes && (
                                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 5 }}>
                                              <StickyNote style={{ width: 12, height: 12, color: '#475569', marginTop: 1, flexShrink: 0 }} />
                                              <span style={{ color: '#94A3B8' }}>{b.notes}</span>
                                            </div>
                                          )}
                                        </div>
                                      )}
                                      <div>
                                        <div style={{ fontSize: 11, fontWeight: 600, color: '#475569', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.07em' }}>Vertex Coordinates</div>
                                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, maxHeight: 192, overflowY: 'auto' }}>
                                          {b.coordinates.map((c, vi) => (
                                            <div key={vi} style={{
                                              display: 'flex', alignItems: 'center', gap: 8,
                                              background: 'rgba(255,255,255,0.03)',
                                              borderRadius: 6,
                                              padding: '5px 10px',
                                              fontSize: 11,
                                              fontFamily: 'monospace',
                                            }}>
                                              <span style={{ color: '#334155', width: 16, textAlign: 'right', flexShrink: 0 }}>{vi + 1}</span>
                                              <span style={{ color: '#94A3B8' }}>{c.lat.toFixed(6)}, {c.lng.toFixed(6)}</span>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr style={{ borderTop: '1px solid rgba(255,255,255,0.1)', background: 'rgba(0,0,0,0.2)' }}>
                            <td colSpan={3} style={{ padding: '9px 14px', fontSize: 11, fontWeight: 700, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.07em' }}>TOTAL</td>
                            <td style={{ padding: '9px 14px', textAlign: 'right', fontSize: 12, fontWeight: 700, color: '#F1F5F9', fontFamily: 'monospace' }}>{selectedReport.totalAreaSqm.toFixed(2)}</td>
                            <td style={{ padding: '9px 14px', textAlign: 'right', fontSize: 12, fontWeight: 700, color: '#34D399', fontFamily: 'monospace' }}>{selectedReport.totalAreaHa.toFixed(4)}</td>
                            <td style={{ padding: '9px 14px', textAlign: 'right', fontSize: 12, fontWeight: 700, color: '#94A3B8', fontFamily: 'monospace' }}>{selectedReport.mainBoundary ? selectedReport.mainBoundary.perimeter_m.toFixed(2) : '—'}</td>
                            <td style={{ padding: '9px 14px', textAlign: 'center', fontSize: 12, fontWeight: 700, color: '#F1F5F9' }}>{selectedReport.boundaries.reduce((s, b) => s + b.coordinates.length, 0)}</td>
                            <td /><td />
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </section>
                )}

                {/* 6. MAIN BOUNDARY VERTEX COORDINATES */}
                {selectedReport.mainBoundary && (
                  <section style={{
                    background: 'rgba(15,23,42,0.9)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    borderRadius: 16,
                    overflow: 'hidden',
                  }}>
                    <div style={{
                      padding: '13px 20px',
                      borderBottom: '1px solid rgba(255,255,255,0.08)',
                      display: 'flex', alignItems: 'center', gap: 8,
                    }}>
                      <Triangle style={{ width: 15, height: 15, color: '#F87171' }} />
                      <h3 style={{ fontSize: 11, fontWeight: 700, color: '#F1F5F9', letterSpacing: '0.1em', textTransform: 'uppercase', margin: 0, flex: 1 }}>
                        Main Boundary — Vertex Coordinates
                      </h3>
                      <span style={{
                        fontSize: 10, fontWeight: 500,
                        background: 'rgba(0,212,255,0.06)',
                        border: '1px solid rgba(0,212,255,0.2)',
                        color: '#00D4FF',
                        borderRadius: 6,
                        padding: '2px 8px',
                      }}>WGS84 / EPSG:4326</span>
                    </div>
                    <div style={{ overflowX: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                        <thead>
                          <tr style={{ background: 'rgba(0,0,0,0.3)' }}>
                            {['Pt.', 'Latitude (DD)', 'Longitude (DD)', 'Latitude (DMS)', 'Longitude (DMS)'].map((h, idx) => (
                              <th key={h} style={{
                                padding: '9px 14px',
                                textAlign: idx === 0 ? 'center' : idx <= 2 ? 'right' : 'center',
                                fontSize: 11, fontWeight: 600, color: '#475569',
                                letterSpacing: '0.07em', textTransform: 'uppercase',
                              }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {selectedReport.mainBoundary.coordinates.map((c, i) => (
                            <tr key={i} style={{
                              background: i % 2 === 0 ? 'rgba(255,255,255,0.01)' : 'transparent',
                              borderBottom: '1px solid rgba(255,255,255,0.03)',
                            }}>
                              <td style={{ padding: '7px 14px', textAlign: 'center', color: '#475569', fontFamily: 'monospace', fontWeight: 500 }}>{i + 1}</td>
                              <td style={{ padding: '7px 14px', textAlign: 'right', color: '#94A3B8', fontFamily: 'monospace' }}>{c.lat.toFixed(8)}</td>
                              <td style={{ padding: '7px 14px', textAlign: 'right', color: '#94A3B8', fontFamily: 'monospace' }}>{c.lng.toFixed(8)}</td>
                              <td style={{ padding: '7px 14px', textAlign: 'center', color: '#00D4FF', fontFamily: 'monospace', fontSize: 11 }}>{toDMS(c.lat, true)}</td>
                              <td style={{ padding: '7px 14px', textAlign: 'center', color: '#00D4FF', fontFamily: 'monospace', fontSize: 11 }}>{toDMS(c.lng, false)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {/* 7. SURVEY METADATA */}
                {selectedReport.boundaries.length > 0 && (
                  <section style={{
                    background: 'rgba(15,23,42,0.9)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    borderRadius: 16,
                    overflow: 'hidden',
                  }}>
                    <div style={{
                      padding: '13px 20px',
                      borderBottom: '1px solid rgba(255,255,255,0.08)',
                      display: 'flex', alignItems: 'center', gap: 8,
                    }}>
                      <FileText style={{ width: 15, height: 15, color: '#475569' }} />
                      <h3 style={{ fontSize: 11, fontWeight: 700, color: '#F1F5F9', letterSpacing: '0.1em', textTransform: 'uppercase', margin: 0 }}>
                        Survey Metadata
                      </h3>
                    </div>
                    <div style={{ padding: '20px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px 24px' }}>
                      {[
                        ['Project', selectedReport.project.name],
                        ['Surveyor', surveyorOverride || selectedReport.mainBoundary?.surveyor_name || selectedReport.boundaries[0]?.surveyor_name || 'Not specified'],
                        ['Main Boundary', selectedReport.mainBoundary?.name || 'Not defined'],
                        ['Land Classification', selectedReport.mainBoundary?.land_classification || selectedReport.boundaries[0]?.land_classification || 'Not specified'],
                        ['Survey Date', selectedReport.mainBoundary?.surveyed_at ? new Date(selectedReport.mainBoundary.surveyed_at).toLocaleDateString() : new Date(selectedReport.boundaries[0].created_at).toLocaleDateString()],
                        ['Coordinate System', 'WGS84 / EPSG:4326'],
                        ['Total Boundaries', String(selectedReport.boundaries.length)],
                        ['Survey Method', 'UAV Photogrammetry / Orthophoto Digitizing'],
                        ['Report Generated', new Date().toLocaleDateString('en-PH', { year: 'numeric', month: 'long', day: 'numeric' })],
                      ].map(([label, value]) => (
                        <div key={label} style={{ display: 'flex', gap: 10, fontSize: 12 }}>
                          <span style={{ color: '#475569', fontWeight: 500, width: 150, flexShrink: 0 }}>{label}:</span>
                          <span style={{ color: '#94A3B8' }}>{value}</span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* 9. TECHNICAL DESCRIPTION MAP */}
                {showTDMap && selectedReport.boundaries.length > 0 && (
                  <section style={{
                    background: 'rgba(15,23,42,0.9)',
                    border: '1px solid rgba(34,197,94,0.2)',
                    borderRadius: 16,
                    overflow: 'hidden',
                  }}>
                    <div style={{
                      padding: '13px 20px',
                      borderBottom: '1px solid rgba(34,197,94,0.15)',
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Map style={{ width: 15, height: 15, color: '#4ADE80' }} />
                        <h3 style={{ fontSize: 11, fontWeight: 700, color: '#F1F5F9', letterSpacing: '0.1em', textTransform: 'uppercase', margin: 0 }}>
                          Technical Description Map (DENR Style)
                        </h3>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        {selectedReport.boundaries.length > 1 && (
                          <select
                            value={selectedBoundaryForViewer || selectedReport.boundaries[0].id}
                            onChange={e => setSelectedBoundaryForViewer(e.target.value)}
                            style={{
                              background: 'rgba(255,255,255,0.04)',
                              border: '1px solid rgba(255,255,255,0.1)',
                              borderRadius: 6,
                              padding: '4px 8px',
                              fontSize: 11,
                              color: '#94A3B8',
                              outline: 'none',
                            }}
                          >
                            {selectedReport.boundaries.map(b => (
                              <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                          </select>
                        )}
                        <button
                          onClick={() => setShowTDMap(false)}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: '#475569',
                            cursor: 'pointer',
                            padding: 4,
                            display: 'flex',
                            alignItems: 'center',
                          }}
                        >
                          <ChevronUp style={{ width: 16, height: 16 }} />
                        </button>
                      </div>
                    </div>
                    <div style={{ padding: 20 }}>
                      {(() => {
                        const b = selectedReport.boundaries.find(b => b.id === (selectedBoundaryForViewer || selectedReport.boundaries[0].id)) || selectedReport.boundaries[0];
                        return (
                          <TechnicalDescriptionMap
                            boundary={{
                              id: b.id,
                              name: b.name,
                              coordinates: b.coordinates,
                              area_sqm: b.area_sqm,
                              area_ha: b.area_ha,
                              perimeter_m: b.perimeter_m,
                              is_main_boundary: b.is_main_boundary,
                              land_classification: b.land_classification,
                              surveyor_name: surveyorOverride || b.surveyor_name,
                              surveyed_at: b.surveyed_at,
                            }}
                            projectName={selectedReport.project.name}
                            surveyorName={surveyorOverride || b.surveyor_name || 'Licensed Geodetic Engineer'}
                            surveyorLicenseNo={surveyorLicenseNo || undefined}
                            barangay={cadastralData?.barangay || undefined}
                            municipality={cadastralData?.municipality || undefined}
                            province={cadastralData?.province || undefined}
                            island={cadastralData?.island || undefined}
                          />
                        );
                      })()}
                    </div>
                  </section>
                )}

                {/* 10. PHILIPPINE SURVEY RETURNS VIEWER */}
                {showSurveyReturns && selectedReport.boundaries.length > 0 && (
                  <section style={{
                    background: 'rgba(15,23,42,0.9)',
                    border: '1px solid rgba(251,191,36,0.2)',
                    borderRadius: 16,
                    overflow: 'hidden',
                  }}>
                    <div style={{
                      padding: '13px 20px',
                      borderBottom: '1px solid rgba(251,191,36,0.15)',
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <FileText style={{ width: 15, height: 15, color: '#FBBF24' }} />
                        <h3 style={{ fontSize: 11, fontWeight: 700, color: '#F1F5F9', letterSpacing: '0.1em', textTransform: 'uppercase', margin: 0 }}>
                          Philippine Survey Returns (DENR/LRA Format)
                        </h3>
                      </div>
                      <button
                        onClick={() => setShowSurveyReturns(false)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#475569',
                          cursor: 'pointer',
                          padding: 4,
                          display: 'flex',
                          alignItems: 'center',
                        }}
                      >
                        <ChevronUp style={{ width: 16, height: 16 }} />
                      </button>
                    </div>
                    <div style={{ padding: 20 }}>
                      {(() => {
                        const mainB = selectedReport.mainBoundary || selectedReport.boundaries[0];
                        return (
                          <SurveyReturns
                            boundary={{
                              id: mainB.id,
                              name: mainB.name,
                              coordinates: mainB.coordinates,
                              area_sqm: mainB.area_sqm,
                              area_ha: mainB.area_ha,
                              perimeter_m: mainB.perimeter_m,
                              is_main_boundary: mainB.is_main_boundary,
                              land_classification: mainB.land_classification,
                              notes: mainB.notes,
                              surveyor_name: surveyorOverride || mainB.surveyor_name,
                              surveyed_at: mainB.surveyed_at,
                            }}
                            projectName={selectedReport.project.name}
                            surveyorName={surveyorOverride || mainB.surveyor_name}
                            surveyorLicenseNo={surveyorLicenseNo || undefined}
                            cadastral={cadastralData ? {
                              lot_no: cadastralData.lot_no,
                              block_no: cadastralData.block_no,
                              survey_no: cadastralData.survey_no,
                              title_no: cadastralData.title_no,
                              registered_owner: cadastralData.registered_owner,
                              survey_authority: cadastralData.survey_authority,
                              adjoining_owners: cadastralData.adjoining_owners,
                              barangay: cadastralData.barangay,
                              municipality: cadastralData.municipality,
                              province: cadastralData.province,
                              island: cadastralData.island,
                              land_classification: cadastralData.land_classification,
                            } : undefined}
                          />
                        );
                      })()}
                    </div>
                  </section>
                )}

              </>
            )}
          </div>
        )}
      </div>

    </div>
  );
}
