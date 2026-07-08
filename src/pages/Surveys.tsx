import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { Project } from '../types';
import {
  Trash2, Search, MapPin, Loader2, CheckCircle,
  AlertCircle, Pencil, Save, X, Info, FileText,
  RefreshCw, ChevronDown, ChevronRight,
  Tag, StickyNote, Navigation, Upload, Plus,
} from 'lucide-react';
import SurveyMap, {
  ExistingBoundary, MapTool,
  formatArea, formatDistance,
} from '../components/SurveyMap';
import { prs92ToWgs84 } from '../utils/coordinateConversion';

interface SurveyBoundary {
  id: string;
  project_id: string;
  user_id: string;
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

interface ProjectWithOrtho extends Project {
  orthophotoUrl: string | null;
}

interface CadastralRecord {
  id?: string;
  lot_no: string;
  block_no: string;
  survey_no: string;
  title_no: string;
  registered_owner: string;
  survey_authority: string;
  land_classification: string;
  land_use: string;
  barangay: string;
  municipality: string;
  province: string;
  island: string;
  adjoining_owners: { line: string; name: string; description: string }[];
  parcel_id: string;
  previous_survey_no: string;
  registration_date: string;
  tax_declaration_no: string;
  assessed_value: string;
}

interface ParsedCoord {
  point: number;
  lat: number;
  lng: number;
  source: 'wgs84' | 'prs92';
}

interface CoordRow {
  id: string;
  latStr: string;
  lngStr: string;
}

type ActionState = 'idle' | 'saving' | 'editing' | 'deleting';
type StatusMsg = { type: 'success' | 'error' | 'info'; text: string };

const LAND_CLASSIFICATIONS = [
  'Agricultural', 'Residential', 'Commercial', 'Industrial',
  'Forest/Timberland', 'Grassland/Pasture', 'Wetland',
  'Public/Government', 'Conservation', 'Other',
];

const MAP_CONTAINER_ID = 'survey-map-container';

const PARCEL_COLORS = [
  '#ef4444', '#3b82f6', '#22c55e', '#f59e0b', '#a855f7',
  '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#84cc16',
];

function haversineDistance(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const dLat = lat2 - lat1;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function tryPRS92Convert(northing: number, easting: number): { lat: number; lng: number } | null {
  for (const zone of [3, 2, 4, 1, 5]) {
    try {
      const r = prs92ToWgs84(easting, northing, zone);
      if (r.latitude >= 4 && r.latitude <= 23 && r.longitude >= 115 && r.longitude <= 131) {
        return { lat: r.latitude, lng: r.longitude };
      }
    } catch { /* try next zone */ }
  }
  return null;
}

function parseCoordFile(content: string): ParsedCoord[] {
  const lines = content.split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
  if (lines.length === 0) throw new Error('File is empty or contains only comments');

  const sample = lines[0];
  let delimiter: string;
  if (sample.includes('\t')) delimiter = '\t';
  else if (sample.includes(';')) delimiter = ';';
  else if (sample.includes(',')) delimiter = ',';
  else delimiter = ' ';

  const split = (line: string): string[] =>
    delimiter === ' '
      ? line.split(/\s+/).filter(Boolean)
      : line.split(delimiter).map(s => s.trim());

  const firstTokens = split(lines[0]);
  const isHeader = firstTokens.some(t => isNaN(parseFloat(t)));

  let pointCol = -1, latCol = -1, lngCol = -1, isPRS92 = false;

  if (isHeader) {
    const h = firstTokens.map(t => t.toLowerCase().replace(/[^a-z0-9]/g, ''));
    pointCol = h.findIndex(c => ['point', 'pt', 'id', 'no', 'num', 'number'].includes(c));
    latCol = h.findIndex(c => ['lat', 'latitude', 'northing', 'y', 'n'].some(n => c === n || c.startsWith(n)));
    lngCol = h.findIndex(c => ['lon', 'long', 'longitude', 'easting', 'x', 'e'].some(n => c === n || c.startsWith(n)));
    isPRS92 = h.some(c => c.includes('northing') || c.includes('easting'));
  }

  const dataLines = isHeader ? lines.slice(1) : lines;
  if (dataLines.length === 0) throw new Error('No data rows found');

  const results: ParsedCoord[] = [];

  dataLines.forEach((line, idx) => {
    const tokens = split(line);
    if (tokens.length < 2) return;

    let pointNo = idx + 1;
    let v1: number, v2: number;

    if (isHeader && latCol >= 0 && lngCol >= 0) {
      if (pointCol >= 0 && tokens[pointCol]) pointNo = parseFloat(tokens[pointCol]) || idx + 1;
      v1 = parseFloat(tokens[latCol]);
      v2 = parseFloat(tokens[lngCol]);
    } else if (tokens.length >= 3) {
      pointNo = parseFloat(tokens[0]) || idx + 1;
      v1 = parseFloat(tokens[1]);
      v2 = parseFloat(tokens[2]);
    } else {
      v1 = parseFloat(tokens[0]);
      v2 = parseFloat(tokens[1]);
    }

    if (isNaN(v1) || isNaN(v2)) return;

    if (isPRS92) {
      const converted = tryPRS92Convert(v1, v2);
      if (!converted) return;
      results.push({ point: pointNo, lat: converted.lat, lng: converted.lng, source: 'prs92' });
    } else {
      results.push({ point: pointNo, lat: v1, lng: v2, source: 'wgs84' });
    }
  });

  if (results.length === 0) throw new Error('No valid coordinates found in file');
  return results;
}

let _rowIdCounter = 0;
function makeEmptyRow(): CoordRow {
  return { id: `row_${++_rowIdCounter}`, latStr: '', lngStr: '' };
}

function parseDMSorDD(input: string): number | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const dd = parseFloat(trimmed);
  if (!isNaN(dd) && !/[°'"NSEWnsew]/i.test(trimmed)) return dd;
  const m = trimmed.match(/(\d+)[°\s-](\d+)['\s](\d+\.?\d*)["'\s]?\s*([NSEWnsew])?/);
  if (!m) return null;
  let val = parseFloat(m[1]) + parseFloat(m[2]) / 60 + parseFloat(m[3]) / 3600;
  if (/[SWsw]/.test(m[4] || '')) val = -val;
  return val;
}

function computeAreaSqm(coords: { lat: number; lng: number }[]): number {
  let area = 0;
  const n = coords.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    area += (coords[j].lng - coords[i].lng) * Math.PI / 180
          * (2 + Math.sin(coords[i].lat * Math.PI / 180)
               + Math.sin(coords[j].lat * Math.PI / 180));
  }
  return Math.abs(area) / 2 * 6371000 ** 2;
}

function hasLatError(s: string): boolean {
  if (!s.trim()) return false;
  const v = parseDMSorDD(s);
  return v === null || v < -90 || v > 90;
}

function hasLngError(s: string): boolean {
  if (!s.trim()) return false;
  const v = parseDMSorDD(s);
  return v === null || v < -180 || v > 180;
}

export default function Surveys() {
  const { user } = useAuth();
  const [projects, setProjects] = useState<ProjectWithOrtho[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [boundaries, setBoundaries] = useState<SurveyBoundary[]>([]);
  const [loading, setLoading] = useState(true);
  const [projectsLoading, setProjectsLoading] = useState(true);

  const [actionState, setActionState] = useState<ActionState>('idle');
  const [statusMsg, setStatusMsg] = useState<StatusMsg | null>(null);

  // Coordinate input panel
  const [coordRows, setCoordRows] = useState<CoordRow[]>(() => [
    makeEmptyRow(), makeEmptyRow(), makeEmptyRow(), makeEmptyRow(),
  ]);
  const [inputMode, setInputMode] = useState<'manual' | 'import'>('manual');
  const [panelOpen, setPanelOpen] = useState(true);
  const [metaOpen, setMetaOpen] = useState(true);
  const [parseError, setParseError] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Survey details form fields (per-parcel cadastral data managed in BoundaryCard)
  const [fSurveyorName, setFSurveyorName] = useState('');
  const [fLicenseNo, setFLicenseNo] = useState('');
  const [fSurveyDate, setFSurveyDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [fSurveyAuthority, setFSurveyAuthority] = useState('SUKOL UAV Survey System');
  const [fNotes, setFNotes] = useState('');

  // Cadastral data per parcel
  const [cadastralMap, setCadastralMap] = useState<Record<string, CadastralRecord>>({});
  const [editingCadastralBoundaryId, setEditingCadastralBoundaryId] = useState<string | null>(null);
  const [cadastralForm, setCadastralForm] = useState<CadastralRecord>({
    lot_no: '', block_no: '', survey_no: '', title_no: '',
    registered_owner: '', survey_authority: 'SUKOL UAV Survey System',
    land_classification: '', land_use: '',
    barangay: '', municipality: '', province: '', island: 'Visayas',
    adjoining_owners: [],
    parcel_id: '', previous_survey_no: '', registration_date: '',
    tax_declaration_no: '', assessed_value: '',
  });

  // Boundary editing/selection
  const [editingBoundaryId, setEditingBoundaryId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [editingNotes, setEditingNotes] = useState('');
  const [editingLandClass, setEditingLandClass] = useState('');
  const [editingLotNo, setEditingLotNo] = useState('');
  const [editingOwner, setEditingOwner] = useState('');
  const [selectedBoundaryId, setSelectedBoundaryId] = useState<string | null>(null);
  const [deletingBoundaryId, setDeletingBoundaryId] = useState<string | null>(null);

  const [activeTool, setActiveTool] = useState<MapTool>('pan');
  const [resetViewTrigger, setResetViewTrigger] = useState(0);
  const [uploadingSnapshot, setUploadingSnapshot] = useState(false);
  const [snapshotUploaded, setSnapshotUploaded] = useState(false);
  const snapshotInputRef = useRef<HTMLInputElement>(null);
  const [expandedBoundaryId, setExpandedBoundaryId] = useState<string | null>(null);
  const [surveyorName, setSurveyorName] = useState('');
  const activeToolRef = useRef<MapTool>('pan');

  const selectedProject = projects.find(p => p.id === selectedProjectId) || null;
  const orthophotoUrl = selectedProject?.orthophotoUrl || null;
  const drawingEnabled = !!selectedProjectId;

  useEffect(() => { setFSurveyorName(surveyorName); }, [surveyorName]);

  const showStatus = useCallback((msg: StatusMsg) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 3500);
  }, []);

  useEffect(() => {
    if (selectedProjectId) {
      const key = `sukol_map_snapshot_${selectedProjectId}`;
      setSnapshotUploaded(!!localStorage.getItem(key));
    } else {
      setSnapshotUploaded(false);
    }
  }, [selectedProjectId]);

  async function handleSnapshotUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !selectedProjectId) return;

    if (!file.type.startsWith('image/')) {
      showStatus({ type: 'error', text: 'Please select an image file (PNG, JPG, etc.)' });
      return;
    }

    if (file.size > 4 * 1024 * 1024) {
      showStatus({ type: 'error', text: 'Image is too large. Please crop or compress it below 4MB.' });
      return;
    }

    setUploadingSnapshot(true);
    setSnapshotUploaded(false);
    try {
      const reader = new FileReader();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const storageKey = `sukol_map_snapshot_${selectedProjectId}`;
      localStorage.setItem(storageKey, dataUrl);
      setSnapshotUploaded(true);
      showStatus({ type: 'success', text: 'Map image saved — PDF page 2 will use this image' });
    } catch {
      showStatus({ type: 'error', text: 'Failed to save image. Try a smaller file.' });
    } finally {
      setUploadingSnapshot(false);
      if (snapshotInputRef.current) snapshotInputRef.current.value = '';
    }
  }

  const loadProjects = useCallback(async () => {
    if (!user) return;
    setProjectsLoading(true);
    const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;

    function resolveOrthophotoUrl(storagePath: string | null, filePath: string | null): string | null {
      if (storagePath && storagePath.trim() !== '') {
        const normalized = storagePath.startsWith('orthomosaics/')
          ? storagePath
          : `orthomosaics/${storagePath}`;
        return `${SUPABASE_URL}/storage/v1/object/public/${normalized}`;
      }
      if (filePath && filePath.startsWith('http') && !filePath.startsWith('blob:')) {
        return filePath;
      }
      return null;
    }

    try {
      const { data: projectsData } = await supabase
        .from('projects_view')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      const projectIds = (projectsData || []).map(p => p.id);
      const orthoMap: Record<string, string> = {};

      if (projectIds.length > 0) {
        const [outputsRes, orthomosaicsRes, jobsRes] = await Promise.all([
          supabase
            .from('processing_outputs')
            .select('project_id, file_path, storage_path')
            .in('project_id', projectIds)
            .eq('output_type', 'orthomosaic')
            .order('created_at', { ascending: false }),
          supabase
            .from('orthomosaics')
            .select('project_id, file_path')
            .in('project_id', projectIds)
            .order('created_at', { ascending: false }),
          supabase
            .from('processing_jobs')
            .select('project_id, orthomosaic_path')
            .in('project_id', projectIds)
            .eq('status', 'completed')
            .not('orthomosaic_path', 'is', null)
            .order('completed_at', { ascending: false }),
        ]);

        for (const j of jobsRes.data ?? []) {
          if (!orthoMap[j.project_id] && j.orthomosaic_path) {
            const url = resolveOrthophotoUrl(null, j.orthomosaic_path);
            if (url) orthoMap[j.project_id] = url;
          }
        }
        for (const o of orthomosaicsRes.data ?? []) {
          if (!orthoMap[o.project_id] && o.file_path) {
            const url = resolveOrthophotoUrl(null, o.file_path);
            if (url) orthoMap[o.project_id] = url;
          }
        }
        for (const o of outputsRes.data ?? []) {
          if (!orthoMap[o.project_id]) {
            const url = resolveOrthophotoUrl(
              (o as { storage_path?: string | null }).storage_path ?? null,
              o.file_path
            );
            if (url) orthoMap[o.project_id] = url;
          }
        }
      }

      const list: ProjectWithOrtho[] = (projectsData || []).map(p => ({
        ...p,
        orthophotoUrl: orthoMap[p.id] || null,
      }));

      setProjects(prev => {
        const hasChanges = list.some((newP, i) => {
          const oldP = prev[i];
          if (!oldP) return true;
          return oldP.id !== newP.id || oldP.orthophotoUrl !== newP.orthophotoUrl;
        }) || list.length !== prev.length;
        return hasChanges ? list : prev;
      });
      setSelectedProjectId(prev => {
        if (prev) return prev;
        if (list.length === 0) return '';
        const withOrtho = list.find(p => p.orthophotoUrl);
        return withOrtho?.id || list[0].id;
      });
    } catch {
      showStatus({ type: 'error', text: 'Failed to load projects' });
    } finally {
      setProjectsLoading(false);
      setLoading(false);
    }
  }, [user, showStatus]);

  useEffect(() => { loadProjects(); }, [loadProjects]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel('surveys-processing-watch')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'processing_jobs' }, (payload) => {
        const updated = payload.new as { status?: string };
        if (updated.status === 'completed' && activeToolRef.current !== 'draw') loadProjects();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orthomosaics' }, () => {
        if (activeToolRef.current !== 'draw') loadProjects();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'processing_outputs' }, (payload) => {
        const row = payload.new as { output_type?: string };
        if (row.output_type === 'orthomosaic' && activeToolRef.current !== 'draw') loadProjects();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user, loadProjects]);

  useEffect(() => { activeToolRef.current = activeTool; }, [activeTool]);

  useEffect(() => {
    if (!user) return;
    const interval = setInterval(async () => {
      if (!selectedProjectId) return;
      if (activeToolRef.current === 'draw') return;
      const currentProject = projects.find(p => p.id === selectedProjectId);
      if (currentProject?.orthophotoUrl) return;
      loadProjects();
    }, 10000);
    return () => clearInterval(interval);
  }, [user, loadProjects, selectedProjectId, projects]);

  useEffect(() => {
    if (selectedProjectId) {
      loadBoundaries(selectedProjectId);
      loadCadastralData(selectedProjectId);
    } else {
      setBoundaries([]);
      setCadastralMap({});
    }
    setSelectedBoundaryId(null);
    setEditingBoundaryId(null);
    setEditingCadastralBoundaryId(null);
    setActiveTool('pan');
    // Reset coordinate panel
    setCoordRows([makeEmptyRow(), makeEmptyRow(), makeEmptyRow(), makeEmptyRow()]);
    setInputMode('manual');
    setParseError('');
    setFLicenseNo('');
    setFSurveyDate(new Date().toISOString().split('T')[0]);
    setFSurveyAuthority('SUKOL UAV Survey System');
    setFNotes('');
  }, [selectedProjectId]);

  async function loadBoundaries(projectId: string) {
    const { data, error } = await supabase
      .from('survey_boundaries')
      .select('*')
      .eq('project_id', projectId)
      .order('is_main_boundary', { ascending: false })
      .order('created_at', { ascending: true });
    if (!error && data) setBoundaries(data as SurveyBoundary[]);
  }

  async function loadCadastralData(projectId: string) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.from('cadastral_data') as any)
      .select('*')
      .eq('project_id', projectId) as { data: CadastralRecord[] | null; error: unknown };
    if (!error && data) {
      const map: Record<string, CadastralRecord> = {};
      for (const row of data) {
        if (row.lot_no) map[row.lot_no] = row as CadastralRecord;
        if (row.parcel_id) map[row.parcel_id] = row as CadastralRecord;
      }
      setCadastralMap(map);
    }
  }

  const handleFileLoad = useCallback((file: File) => {
    setParseError('');
    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      try {
        const parsed = parseCoordFile(content);
        setCoordRows(parsed.map((c, i) => ({
          id: `row_import_${i}_${Date.now()}`,
          latStr: c.lat.toFixed(7),
          lngStr: c.lng.toFixed(7),
        })));
        setInputMode('manual');
      } catch (err) {
        setParseError(err instanceof Error ? err.message : 'Failed to parse file');
      }
    };
    reader.readAsText(file);
  }, []);

  async function handleCreateParcel() {
    if (!selectedProjectId || !user) return;
    if (validCoords.length < 3) { showStatus({ type: 'error', text: 'At least 3 valid coordinate rows are required' }); return; }

    setActionState('saving');
    try {
      const coords = validCoords;
      const area_sqm = computeAreaSqm(coords);
      const area_ha = area_sqm / 10000;
      let perimeter_m = 0;
      for (let i = 0; i < coords.length; i++) {
        perimeter_m += haversineDistance(coords[i], coords[(i + 1) % coords.length]);
      }
      const name = `Lot ${boundaries.length + 1}`;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: bError } = await (supabase.from('survey_boundaries') as any).insert({
        project_id: selectedProjectId,
        user_id: user.id,
        name,
        coordinates: coords,
        area_sqm,
        area_ha,
        perimeter_m,
        is_main_boundary: false,
        boundary_type: 'sub_parcel',
        land_classification: null,
        notes: fNotes.trim() || null,
        surveyor_name: fSurveyorName.trim() || null,
        surveyed_at: new Date(fSurveyDate).toISOString(),
      });
      if (bError) throw bError;

      // Remove preview immediately so it disappears from map before reload
      setCoordRows([makeEmptyRow(), makeEmptyRow(), makeEmptyRow(), makeEmptyRow()]);

      await loadBoundaries(selectedProjectId);

      showStatus({ type: 'success', text: 'Parcel saved. Fill in cadastral data then go to Survey Reports to generate PDF.' });

      setFLicenseNo('');
      setFSurveyDate(new Date().toISOString().split('T')[0]);
      setFSurveyAuthority('SUKOL UAV Survey System');
      setFNotes('');
    } catch (err) {
      showStatus({ type: 'error', text: err instanceof Error ? err.message : 'Failed to create parcel' });
    } finally {
      setActionState('idle');
    }
  }

  async function handleBoundaryEdited(id: string, coordinates: { lat: number; lng: number }[], area_sqm: number, area_ha: number, perimeter_m: number) {
    const { error } = await supabase
      .from('survey_boundaries')
      .update({ coordinates, area_sqm, area_ha, perimeter_m, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (!error) {
      setBoundaries(prev => prev.map(b => b.id === id ? { ...b, coordinates, area_sqm, area_ha, perimeter_m } : b));
      showStatus({ type: 'success', text: 'Boundary geometry updated' });
    }
  }

  async function handleBoundaryDeleted(id: string) {
    const { error } = await supabase.from('survey_boundaries').delete().eq('id', id);
    if (!error) {
      setBoundaries(prev => prev.filter(b => b.id !== id));
      if (selectedBoundaryId === id) setSelectedBoundaryId(null);
      showStatus({ type: 'success', text: 'Boundary deleted' });
    }
  }

  async function handleCoordinatesUpdate(id: string, coordinates: { lat: number; lng: number }[], area_sqm: number, area_ha: number, perimeter_m: number) {
    const { error } = await supabase
      .from('survey_boundaries')
      .update({ coordinates, area_sqm, area_ha, perimeter_m, updated_at: new Date().toISOString() })
      .eq('id', id);
    if (!error) {
      if (selectedProjectId) await loadBoundaries(selectedProjectId);
      showStatus({ type: 'success', text: 'Coordinates updated' });
    } else {
      showStatus({ type: 'error', text: 'Failed to update coordinates' });
    }
  }

  function openCadastralEdit(boundary: SurveyBoundary) {
    const lotNo = boundary.name.replace(/lot\s*/i, '').trim();
    const existing = cadastralMap[lotNo];
    setCadastralForm(existing ? {
      id: existing.id,
      lot_no: existing.lot_no || lotNo,
      block_no: existing.block_no || '',
      survey_no: existing.survey_no || '',
      title_no: existing.title_no || '',
      registered_owner: existing.registered_owner || '',
      survey_authority: existing.survey_authority || 'SUKOL UAV Survey System',
      land_classification: existing.land_classification || '',
      land_use: existing.land_use || '',
      barangay: existing.barangay || '',
      municipality: existing.municipality || '',
      province: existing.province || '',
      island: existing.island || 'Visayas',
      adjoining_owners: existing.adjoining_owners || [],
      parcel_id: existing.parcel_id || '',
      previous_survey_no: existing.previous_survey_no || '',
      registration_date: existing.registration_date || '',
      tax_declaration_no: existing.tax_declaration_no || '',
      assessed_value: existing.assessed_value?.toString() || '',
    } : {
      lot_no: lotNo,
      block_no: '', survey_no: '', title_no: '',
      registered_owner: '',
      survey_authority: 'SUKOL UAV Survey System',
      land_classification: '', land_use: '',
      barangay: '', municipality: '', province: '',
      island: 'Visayas', adjoining_owners: [],
      parcel_id: '', previous_survey_no: '',
      registration_date: '', tax_declaration_no: '',
      assessed_value: '',
    });
    setEditingCadastralBoundaryId(boundary.id);
  }

  async function saveCadastralForBoundary(boundaryId: string) {
    if (!selectedProjectId || !user) return;
    const boundary = boundaries.find(b => b.id === boundaryId);
    if (!boundary) return;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: existing } = await (supabase.from('cadastral_data') as any)
      .select('id')
      .eq('project_id', selectedProjectId)
      .eq('lot_no', cadastralForm.lot_no)
      .maybeSingle() as { data: { id: string } | null };

    const payload = {
      project_id: selectedProjectId,
      user_id: user.id,
      parcel_id: cadastralForm.parcel_id || null,
      lot_no: cadastralForm.lot_no || null,
      block_no: cadastralForm.block_no || null,
      survey_no: cadastralForm.survey_no || null,
      title_no: cadastralForm.title_no || null,
      registered_owner: cadastralForm.registered_owner || null,
      survey_authority: cadastralForm.survey_authority || null,
      land_classification: cadastralForm.land_classification || null,
      land_use: cadastralForm.land_use || null,
      barangay: cadastralForm.barangay || null,
      municipality: cadastralForm.municipality || null,
      province: cadastralForm.province || null,
      island: cadastralForm.island || null,
      adjoining_owners: cadastralForm.adjoining_owners,
      previous_survey_no: cadastralForm.previous_survey_no || null,
      registration_date: cadastralForm.registration_date || null,
      tax_declaration_no: cadastralForm.tax_declaration_no || null,
      assessed_value: cadastralForm.assessed_value ? parseFloat(cadastralForm.assessed_value) : null,
      reference_documents: [],
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const table = supabase.from('cadastral_data') as any;
    if (existing?.id) {
      await table.update({ ...payload, updated_at: new Date().toISOString() }).eq('id', existing.id);
    } else {
      await table.insert(payload);
    }

    await loadCadastralData(selectedProjectId);
    setEditingCadastralBoundaryId(null);
    showStatus({ type: 'success', text: 'Cadastral data saved' });
  }

  async function saveEditingBoundary() {
    if (!editingBoundaryId) return;
    setActionState('editing');
    const { error } = await supabase
      .from('survey_boundaries')
      .update({
        name: editingName.trim(),
        notes: editingNotes.trim() || null,
        land_classification: editingLandClass || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', editingBoundaryId);
    if (!error) {
      setBoundaries(prev => prev.map(b => b.id === editingBoundaryId
        ? { ...b, name: editingName.trim(), notes: editingNotes.trim() || null, land_classification: editingLandClass || null }
        : b
      ));
      setEditingBoundaryId(null);
      showStatus({ type: 'success', text: 'Boundary details updated' });
    }
    setActionState('idle');
  }

  const validCoords = useMemo(() =>
    coordRows.map(r => {
      const lat = parseDMSorDD(r.latStr);
      const lng = parseDMSorDD(r.lngStr);
      if (lat === null || lng === null) return null;
      if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
      return { lat, lng };
    }).filter((c): c is { lat: number; lng: number } => c !== null),
  [coordRows]);

  const liveEstimate = useMemo(() => {
    if (validCoords.length < 3) return null;
    const area_sqm = computeAreaSqm(validCoords);
    let perimeter_m = 0;
    for (let i = 0; i < validCoords.length; i++) {
      perimeter_m += haversineDistance(validCoords[i], validCoords[(i + 1) % validCoords.length]);
    }
    return { area_sqm, area_ha: area_sqm / 10000, perimeter_m };
  }, [validCoords]);

  const existingBoundariesForMap: ExistingBoundary[] = useMemo(() => {
    const result: ExistingBoundary[] = boundaries.map((b, i) => {
      const lotNo = b.name.replace(/lot\s*/i, '').trim();
      const cad = cadastralMap[lotNo];
      const displayName = cad?.registered_owner
        ? `${b.name} — ${cad.registered_owner}`
        : b.name;
      return {
        id: b.id,
        name: displayName,
        coordinates: b.coordinates,
        area_sqm: b.area_sqm,
        area_ha: b.area_ha,
        perimeter_m: b.perimeter_m,
        is_main_boundary: b.is_main_boundary,
        boundary_type: b.boundary_type,
        color: PARCEL_COLORS[i % PARCEL_COLORS.length],
      };
    });
    if (validCoords.length >= 3) {
      const area_sqm = computeAreaSqm(validCoords);
      result.push({
        id: '__preview__',
        name: 'Preview',
        coordinates: validCoords,
        area_sqm,
        area_ha: area_sqm / 10000,
        perimeter_m: 0,
        is_main_boundary: false,
        boundary_type: 'preview',
        color: '#22d3ee',
      });
    }
    return result;
  }, [boundaries, validCoords, cadastralMap]);

  const allParcels = boundaries.filter(b => b.id !== '__preview__');
  const totalArea = boundaries.reduce((s, b) => s + b.area_sqm, 0);

  if (loading || projectsLoading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <Loader2 className="w-8 h-8 text-emerald-500 animate-spin mx-auto mb-3" />
          <p className="text-slate-400 text-sm">Loading survey data...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full bg-slate-950 overflow-hidden">
      {/* Sidebar */}
      <div className="w-80 bg-slate-900 border-r border-slate-800 flex flex-col shrink-0 overflow-hidden">
        {/* Header */}
        <div className="px-4 pt-4 pb-3 border-b border-slate-800 shrink-0">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h1 className="text-sm font-bold text-white tracking-wide">Survey Editor</h1>
              <p className="text-xs text-slate-500 mt-0.5">Boundary & Feature Collection</p>
            </div>
          </div>

          {/* Surveyor Name */}
          <div className="mb-3">
            <label className="block text-xs text-slate-500 mb-1 font-medium">Surveyor Name</label>
            <input
              type="text"
              value={surveyorName}
              onChange={e => setSurveyorName(e.target.value)}
              placeholder="Enter surveyor name..."
              className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {/* Project selector */}
          <div className="relative">
            <div className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
              <Search className="w-3.5 h-3.5 text-slate-500" />
            </div>
            <select
              value={selectedProjectId}
              onChange={e => setSelectedProjectId(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="">Select project...</option>
              {projects.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name} {p.orthophotoUrl ? '✓' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Project Stats */}
        {selectedProjectId && (
          <div className="px-4 py-3 bg-slate-800/40 border-b border-slate-800 shrink-0">
            <div className="grid grid-cols-2 gap-2">
              <div className="text-center">
                <div className="text-lg font-bold text-white">{boundaries.length}</div>
                <div className="text-xs text-slate-500">Parcels</div>
              </div>
              <div className="text-center border-l border-slate-700">
                <div className="text-sm font-bold text-emerald-400">{formatArea(totalArea)}</div>
                <div className="text-xs text-slate-500">Total Area</div>
              </div>
            </div>
          </div>
        )}

        {/* ── Coordinate Input Panel ─────────────────────────── */}
        {selectedProjectId && (
          <div className="border-b border-slate-800 shrink-0 flex flex-col" style={{ maxHeight: '58vh' }}>
            {/* Panel header — collapsible toggle */}
            <div
              className="px-3 py-2 flex items-center justify-between cursor-pointer shrink-0 hover:bg-slate-800/40 transition"
              onClick={() => setPanelOpen(o => !o)}
            >
              <div className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-blue-400" />
                <span className="text-xs font-semibold text-slate-300">Coordinate Input</span>
                {validCoords.length > 0 && (
                  <span className="text-xs bg-blue-900/60 text-blue-300 border border-blue-700/50 px-1.5 py-0.5 rounded font-bold leading-none">
                    {validCoords.length} pts
                  </span>
                )}
              </div>
              {panelOpen
                ? <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                : <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              }
            </div>

            {panelOpen && (
              <div className="overflow-y-auto flex-1 px-3 pb-3">
                {/* Mode toggle */}
                <div className="flex gap-0.5 mb-2 bg-slate-800 rounded-lg p-0.5">
                  <button
                    onClick={() => setInputMode('manual')}
                    className={`flex-1 py-1 text-xs font-medium rounded-md transition ${
                      inputMode === 'manual' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Manual Entry
                  </button>
                  <button
                    onClick={() => setInputMode('import')}
                    className={`flex-1 py-1 text-xs font-medium rounded-md transition ${
                      inputMode === 'import' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Import File
                  </button>
                </div>

                {/* MODE A: Manual Entry */}
                {inputMode === 'manual' && (
                  <div className="mb-1">
                    {/* Column headers */}
                    <div
                      className="grid text-xs text-slate-500 font-semibold mb-0.5 px-0.5"
                      style={{ gridTemplateColumns: '24px 1fr 1fr 20px' }}
                    >
                      <span className="text-center">#</span>
                      <span className="pl-1">Latitude</span>
                      <span className="pl-1">Longitude</span>
                      <span />
                    </div>
                    <div className="space-y-0.5">
                      {coordRows.map((row, idx) => (
                        <div
                          key={row.id}
                          className="grid gap-1 items-center"
                          style={{ gridTemplateColumns: '24px 1fr 1fr 20px' }}
                        >
                          <span className="text-center text-xs text-slate-500 bg-slate-800/80 rounded py-1 leading-none font-mono">
                            {idx + 1}
                          </span>
                          <input
                            type="text"
                            value={row.latStr}
                            onChange={e => setCoordRows(prev =>
                              prev.map(r => r.id === row.id ? { ...r, latStr: e.target.value } : r)
                            )}
                            placeholder="14.5995"
                            className={`bg-slate-800 border rounded px-2 py-1 text-xs text-white placeholder-slate-600 focus:outline-none focus:ring-1 min-w-0 ${
                              hasLatError(row.latStr)
                                ? 'border-red-500 focus:ring-red-500'
                                : 'border-slate-700 focus:ring-blue-500'
                            }`}
                          />
                          <input
                            type="text"
                            value={row.lngStr}
                            onChange={e => setCoordRows(prev =>
                              prev.map(r => r.id === row.id ? { ...r, lngStr: e.target.value } : r)
                            )}
                            placeholder="120.9842"
                            className={`bg-slate-800 border rounded px-2 py-1 text-xs text-white placeholder-slate-600 focus:outline-none focus:ring-1 min-w-0 ${
                              hasLngError(row.lngStr)
                                ? 'border-red-500 focus:ring-red-500'
                                : 'border-slate-700 focus:ring-blue-500'
                            }`}
                          />
                          <button
                            onClick={() => setCoordRows(prev => prev.filter(r => r.id !== row.id))}
                            className="flex items-center justify-center p-0.5 text-slate-600 hover:text-red-400 transition"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <button
                      onClick={() => setCoordRows(prev => [...prev, makeEmptyRow()])}
                      className="mt-1.5 flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 transition"
                    >
                      <Plus className="w-3 h-3" /> Add Point
                    </button>
                    {liveEstimate && (
                      <div className="mt-2 text-xs text-slate-400 bg-slate-800/60 border border-slate-700/80 rounded-lg px-2.5 py-1.5 leading-relaxed">
                        Area:{' '}
                        <span className="text-emerald-400 font-medium">{liveEstimate.area_sqm.toFixed(1)} m²</span>
                        <span className="text-slate-600 mx-1">({liveEstimate.area_ha.toFixed(4)} ha)</span>
                        <span className="text-slate-600 mx-1">|</span>
                        Perimeter:{' '}
                        <span className="text-slate-300">{liveEstimate.perimeter_m.toFixed(1)} m</span>
                      </div>
                    )}
                  </div>
                )}

                {/* MODE B: Import File */}
                {inputMode === 'import' && (
                  <div className="mb-1">
                    <div
                      onDragOver={e => { e.preventDefault(); setIsDragOver(true); }}
                      onDragLeave={() => setIsDragOver(false)}
                      onDrop={e => {
                        e.preventDefault();
                        setIsDragOver(false);
                        const file = e.dataTransfer.files[0];
                        if (file) handleFileLoad(file);
                      }}
                      onClick={() => fileInputRef.current?.click()}
                      className={`border-2 border-dashed rounded-lg px-3 py-4 text-center cursor-pointer transition ${
                        isDragOver
                          ? 'border-blue-400 bg-blue-950/30 text-blue-300'
                          : 'border-slate-600 hover:border-slate-500 text-slate-500 hover:text-slate-400'
                      }`}
                    >
                      <Upload className="w-4 h-4 mx-auto mb-1 opacity-60" />
                      <p className="text-xs font-medium">Drop CSV/TXT or click to browse</p>
                      <p className="text-xs mt-0.5 opacity-60">WGS84 or PRS92 — auto-detected</p>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv,.txt"
                      className="hidden"
                      onChange={e => {
                        const file = e.target.files?.[0];
                        if (file) handleFileLoad(file);
                        e.target.value = '';
                      }}
                    />
                    {parseError && (
                      <div className="mt-2 text-xs text-red-400 bg-red-950/30 border border-red-800/50 rounded-lg px-2.5 py-1.5">
                        {parseError}
                      </div>
                    )}
                  </div>
                )}

                {/* Metadata form + Create Parcel — shown when 3+ valid coords */}
                {validCoords.length >= 3 && (
                  <div className="border-t border-slate-800 pt-2 mt-2">
                    {/* Collapsible header */}
                    <button
                      className="flex items-center justify-between w-full mb-2 text-left"
                      onClick={() => setMetaOpen(o => !o)}
                    >
                      <span className="text-xs font-bold text-slate-400 uppercase tracking-wide">Survey Details</span>
                      {metaOpen
                        ? <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        : <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      }
                    </button>

                    {metaOpen && (
                      <div className="space-y-1.5">
                        <div>
                          <label className="block text-xs text-slate-500 mb-0.5">Surveyor Name</label>
                          <input type="text" value={fSurveyorName} onChange={e => setFSurveyorName(e.target.value)} placeholder="Surveyor name"
                            className="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-xs text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-blue-500" />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-500 mb-0.5">PRC License No.</label>
                          <input type="text" value={fLicenseNo} onChange={e => setFLicenseNo(e.target.value)} placeholder="GE-XXXXXX"
                            className="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-xs text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-blue-500" />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-500 mb-0.5">Survey Date</label>
                          <input type="date" value={fSurveyDate} onChange={e => setFSurveyDate(e.target.value)}
                            className="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500" />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-500 mb-0.5">Survey Authority</label>
                          <input type="text" value={fSurveyAuthority} onChange={e => setFSurveyAuthority(e.target.value)}
                            className="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-xs text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-blue-500" />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-500 mb-0.5">Notes/Remarks</label>
                          <textarea value={fNotes} onChange={e => setFNotes(e.target.value)} rows={2} placeholder="Optional remarks..."
                            className="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-xs text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none" />
                        </div>
                      </div>
                    )}

                    {/* CREATE PARCEL button — always visible when 3+ valid coords */}
                    <button
                      onClick={handleCreateParcel}
                      disabled={actionState === 'saving'}
                      className="w-full mt-3 flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500 text-white text-xs font-bold py-2.5 rounded-lg transition disabled:cursor-not-allowed"
                    >
                      {actionState === 'saving'
                        ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Creating...</>
                        : <><Plus className="w-3.5 h-3.5" /> Create Parcel</>
                      }
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Content list */}
        <div className="flex-1 overflow-y-auto">
          <div className="p-2 space-y-1.5">
              {!selectedProjectId && (
                <div className="text-center py-8 text-slate-500 text-xs">Select a project to begin</div>
              )}

              {/* Flat parcels list */}
              {allParcels.length > 0 && (
                <div>
                  <div className="text-xs font-bold text-slate-400 px-1 mb-1 mt-1">PARCELS ({allParcels.length})</div>
                  {allParcels.map((b, i) => (
                    <BoundaryCard
                      key={b.id}
                      boundary={b}
                      cadastralData={cadastralMap[b.name.replace(/lot\s*/i, '').trim()] || null}
                      boundaryColor={PARCEL_COLORS[i % PARCEL_COLORS.length]}
                      isSelected={selectedBoundaryId === b.id}
                      isExpanded={expandedBoundaryId === b.id}
                      isEditing={editingBoundaryId === b.id}
                      editingName={editingName}
                      editingNotes={editingNotes}
                      editingLandClass={editingLandClass}
                      editingLotNo={editingLotNo}
                      editingOwner={editingOwner}
                      isDeleting={deletingBoundaryId === b.id}
                      onSelect={() => setSelectedBoundaryId(selectedBoundaryId === b.id ? null : b.id)}
                      onToggleExpand={() => setExpandedBoundaryId(expandedBoundaryId === b.id ? null : b.id)}
                      onEditStart={() => {
                        setEditingCadastralBoundaryId(null);
                        setEditingBoundaryId(b.id);
                        setEditingName(b.name);
                        setEditingNotes(b.notes || '');
                        setEditingLandClass(b.land_classification || '');
                        setEditingLotNo('');
                        setEditingOwner('');
                      }}
                      onEditSave={saveEditingBoundary}
                      onEditCancel={() => setEditingBoundaryId(null)}
                      onEditNameChange={setEditingName}
                      onEditNotesChange={setEditingNotes}
                      onEditLandClassChange={setEditingLandClass}
                      onEditingLotNoChange={setEditingLotNo}
                      onEditingOwnerChange={setEditingOwner}
                      onDeleteRequest={() => setDeletingBoundaryId(b.id)}
                      onDeleteCancel={() => setDeletingBoundaryId(null)}
                      onDeleteConfirm={() => handleBoundaryDeleted(b.id)}
                      onSaveCoordinates={handleCoordinatesUpdate}
                      onCadastralEdit={() => openCadastralEdit(b)}
                      isCadastralEditing={editingCadastralBoundaryId === b.id}
                      cadastralForm={cadastralForm}
                      onCadastralFormChange={(field, value) =>
                        setCadastralForm(prev => ({ ...prev, [field]: value }))
                      }
                      onCadastralSave={() => saveCadastralForBoundary(b.id)}
                      onCadastralCancel={() => setEditingCadastralBoundaryId(null)}
                      onAdjOwnerAdd={() =>
                        setCadastralForm(prev => ({
                          ...prev,
                          adjoining_owners: [...prev.adjoining_owners, { line: '', name: '', description: '' }],
                        }))
                      }
                      onAdjOwnerChange={(index, field, value) =>
                        setCadastralForm(prev => ({
                          ...prev,
                          adjoining_owners: prev.adjoining_owners.map((ao, j) =>
                            j === index ? { ...ao, [field]: value } : ao
                          ),
                        }))
                      }
                      onAdjOwnerDelete={(index) =>
                        setCadastralForm(prev => ({
                          ...prev,
                          adjoining_owners: prev.adjoining_owners.filter((_, j) => j !== index),
                        }))
                      }
                      actionState={actionState}
                    />
                  ))}
                </div>
              )}

              {selectedProjectId && allParcels.length === 0 && (
                <div className="text-center py-8 text-slate-500 text-xs">
                  <Upload className="w-6 h-6 mx-auto mb-2 text-slate-600" />
                  <p>No boundaries yet.</p>
                  <p className="mt-0.5 text-slate-600">Enter coordinates above to create a parcel.</p>
                </div>
              )}
            </div>
          </div>

        {/* Status toast */}
        {statusMsg && (
          <div className={`mx-3 mb-3 px-3 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2 border shrink-0 ${
            statusMsg.type === 'success' ? 'bg-emerald-950 text-emerald-300 border-emerald-800' :
            statusMsg.type === 'error' ? 'bg-red-950 text-red-300 border-red-800' :
            'bg-blue-950 text-blue-300 border-blue-800'
          }`}>
            {statusMsg.type === 'success' ? <CheckCircle className="w-3.5 h-3.5 shrink-0" /> :
             statusMsg.type === 'error' ? <AlertCircle className="w-3.5 h-3.5 shrink-0" /> :
             <Info className="w-3.5 h-3.5 shrink-0" />}
            {statusMsg.text}
          </div>
        )}
      </div>

      {/* Map area */}
      <div className="flex-1 flex flex-col relative overflow-hidden">
        {/* Map toolbar */}
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[1000] flex items-center gap-1.5 bg-slate-900/95 backdrop-blur-sm border border-slate-700 rounded-xl px-2 py-1.5 shadow-xl">
          <button
            onClick={() => setActiveTool('pan')}
            title="Pan"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
              activeTool === 'pan'
                ? 'bg-blue-600 text-white shadow-md'
                : 'text-slate-400 hover:text-white hover:bg-slate-700'
            }`}
          >
            <Navigation className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Pan</span>
          </button>
          <div className="w-px h-5 bg-slate-700 mx-0.5" />
          <button
            onClick={() => setResetViewTrigger(t => t + 1)}
            title="Reset view"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <div className="w-px h-5 bg-slate-700 mx-0.5" />
          <input
            ref={snapshotInputRef}
            type="file"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleSnapshotUpload}
          />
          <button
            onClick={() => snapshotInputRef.current?.click()}
            disabled={!selectedProjectId || uploadingSnapshot}
            title="Upload a screenshot of this map for use in PDF page 2"
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition disabled:opacity-30 disabled:cursor-not-allowed ${
              snapshotUploaded
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white hover:bg-slate-700'
            }`}
          >
            {uploadingSnapshot
              ? <><Loader2 className="w-3.5 h-3.5 animate-spin" /><span className="hidden sm:inline">Saving...</span></>
              : snapshotUploaded
              ? <><CheckCircle className="w-3.5 h-3.5" /><span className="hidden sm:inline">Map Saved</span></>
              : <><Upload className="w-3.5 h-3.5" /><span className="hidden sm:inline">Upload Map Image</span></>
            }
          </button>
        </div>

        {/* Map container */}
        <div id={MAP_CONTAINER_ID} className="w-full h-full">
          {selectedProjectId ? (
            <SurveyMap
              key={selectedProjectId}
              orthophotoUrl={orthophotoUrl}
              projectLocation={selectedProject?.location || null}
              existingBoundaries={existingBoundariesForMap}
              featurePoints={[]}
              drawingEnabled={drawingEnabled}
              activeTool={activeTool}
              onToolChange={setActiveTool}
              onBoundaryDrawn={() => {}}
              onBoundaryEdited={handleBoundaryEdited}
              onBoundaryDeleted={handleBoundaryDeleted}
              onBoundarySelected={setSelectedBoundaryId}
              onFeaturePointPlaced={() => {}}
              selectedBoundaryId={selectedBoundaryId}
              onResetView={() => setResetViewTrigger(t => t + 1)}
              resetViewTrigger={resetViewTrigger}
            />
          ) : (
            <div className="flex items-center justify-center w-full h-full bg-slate-950">
              <div className="text-center">
                <MapPin className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500 font-medium">Select a project to begin</p>
                <p className="text-slate-600 text-sm mt-1">Choose a project with a processed orthophoto</p>
              </div>
            </div>
          )}
        </div>

        {/* No orthophoto notice */}
        {selectedProjectId && !orthophotoUrl && (
          <div className="absolute top-3 right-3 z-[1000] pointer-events-none">
            <div className="bg-slate-900/90 border border-slate-700 rounded-xl px-3 py-2 text-center shadow-lg backdrop-blur-sm">
              <p className="text-slate-400 text-xs">No orthophoto — drawing on satellite imagery</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

interface BoundaryCardProps {
  boundary: SurveyBoundary;
  cadastralData: CadastralRecord | null;
  isSelected: boolean;
  isExpanded: boolean;
  isEditing: boolean;
  editingName: string;
  editingNotes: string;
  editingLandClass: string;
  editingLotNo: string;
  editingOwner: string;
  isDeleting: boolean;
  onSelect: () => void;
  onToggleExpand: () => void;
  onEditStart: () => void;
  onEditSave: () => void;
  onEditCancel: () => void;
  onEditNameChange: (v: string) => void;
  onEditNotesChange: (v: string) => void;
  onEditLandClassChange: (v: string) => void;
  onEditingLotNoChange: (v: string) => void;
  onEditingOwnerChange: (v: string) => void;
  onDeleteRequest: () => void;
  onDeleteCancel: () => void;
  onDeleteConfirm: () => void;
  onSaveCoordinates: (id: string, coords: { lat: number; lng: number }[], area_sqm: number, area_ha: number, perimeter_m: number) => Promise<void>;
  onCadastralEdit: () => void;
  isCadastralEditing: boolean;
  cadastralForm: CadastralRecord;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onCadastralFormChange: (field: keyof CadastralRecord, value: any) => void;
  onCadastralSave: () => void;
  onCadastralCancel: () => void;
  onAdjOwnerAdd: () => void;
  onAdjOwnerChange: (index: number, field: string, value: string) => void;
  onAdjOwnerDelete: (index: number) => void;
  boundaryColor: string;
  actionState: ActionState;
}

function BoundaryCard({
  boundary, cadastralData, isSelected, isExpanded, isEditing,
  editingName, editingNotes, editingLandClass, editingLotNo, editingOwner,
  isDeleting, onSelect, onToggleExpand, onEditStart, onEditSave, onEditCancel,
  onEditNameChange, onEditNotesChange, onEditLandClassChange,
  onEditingLotNoChange, onEditingOwnerChange,
  onDeleteRequest, onDeleteCancel, onDeleteConfirm, onSaveCoordinates,
  onCadastralEdit, isCadastralEditing, cadastralForm,
  onCadastralFormChange, onCadastralSave, onCadastralCancel,
  onAdjOwnerAdd, onAdjOwnerChange, onAdjOwnerDelete,
  boundaryColor, actionState,
}: BoundaryCardProps) {
  const [isEditingCoords, setIsEditingCoords] = useState(false);
  const [editCoordRows, setEditCoordRows] = useState<CoordRow[]>([]);
  const [coordSaving, setCoordSaving] = useState(false);

  useEffect(() => {
    if (isEditing) setIsEditingCoords(false);
  }, [isEditing]);

  const editCoordValidCoords = useMemo(() =>
    editCoordRows.map(r => {
      const lat = parseDMSorDD(r.latStr);
      const lng = parseDMSorDD(r.lngStr);
      if (lat === null || lng === null) return null;
      if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
      return { lat, lng };
    }).filter((c): c is { lat: number; lng: number } => c !== null),
  [editCoordRows]);

  const editLiveEstimate = useMemo(() => {
    if (editCoordValidCoords.length < 3) return null;
    const area_sqm = computeAreaSqm(editCoordValidCoords);
    let perimeter_m = 0;
    for (let i = 0; i < editCoordValidCoords.length; i++) {
      perimeter_m += haversineDistance(editCoordValidCoords[i], editCoordValidCoords[(i + 1) % editCoordValidCoords.length]);
    }
    return { area_sqm, perimeter_m };
  }, [editCoordValidCoords]);

  function openCoordsEditor() {
    setEditCoordRows(boundary.coordinates.map((c, i) => ({
      id: `edit_${boundary.id}_${i}`,
      latStr: c.lat.toFixed(7),
      lngStr: c.lng.toFixed(7),
    })));
    setIsEditingCoords(true);
  }

  async function handleSaveCoords() {
    const coords = editCoordValidCoords;
    if (coords.length < 3 || coordSaving) return;
    setCoordSaving(true);
    const area_sqm = computeAreaSqm(coords);
    const area_ha = area_sqm / 10000;
    let perimeter_m = 0;
    for (let i = 0; i < coords.length; i++) {
      perimeter_m += haversineDistance(coords[i], coords[(i + 1) % coords.length]);
    }
    try {
      await onSaveCoordinates(boundary.id, coords, area_sqm, area_ha, perimeter_m);
      setIsEditingCoords(false);
    } finally {
      setCoordSaving(false);
    }
  }

  const bgColor = isSelected ? 'bg-blue-950/20' : 'bg-slate-800';

  return (
    <div
      className={`rounded-xl border transition-all ${bgColor} ${isSelected ? '' : 'border-slate-700'}`}
      style={{ borderColor: isSelected ? boundaryColor : '' }}
    >
      <div className="p-2.5 cursor-pointer" onClick={onSelect}>
        <div className="flex items-start gap-2">
          <div className="w-2.5 h-2.5 rounded-full mt-0.5 shrink-0" style={{ backgroundColor: boundaryColor }} />
          <div className="flex-1 min-w-0">
            <span className="text-xs font-semibold text-white truncate block">{boundary.name}</span>
            {cadastralData?.registered_owner && (
              <div className="text-xs text-slate-400 truncate">{cadastralData.registered_owner}</div>
            )}
            <div className="flex items-center gap-2 mt-1 text-xs text-slate-400">
              <span className="text-emerald-400 font-medium">{formatArea(boundary.area_sqm)}</span>
              <span className="text-slate-600">·</span>
              <span>{formatDistance(boundary.perimeter_m)}</span>
              <span className="text-slate-600">·</span>
              <span>{boundary.coordinates.length} pts</span>
            </div>
            {boundary.land_classification && (
              <div className="flex items-center gap-1 mt-1">
                <Tag className="w-2.5 h-2.5 text-slate-500" />
                <span className="text-xs text-slate-500">{boundary.land_classification}</span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
            <button onClick={onToggleExpand} className="p-1 text-slate-500 hover:text-slate-300 transition">
              {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            </button>
            {!isEditing && !isDeleting && !isEditingCoords && !isCadastralEditing && (
              <>
                <button onClick={onEditStart} title="Edit details" className="p-1 text-slate-500 hover:text-blue-400 transition">
                  <Pencil className="w-3 h-3" />
                </button>
                <button onClick={onCadastralEdit} title="Edit Cadastral Data" className="p-1 text-slate-500 hover:text-amber-400 transition">
                  <FileText className="w-3 h-3" />
                </button>
                <button onClick={openCoordsEditor} title="Edit Coordinates" className="p-1 text-slate-500 hover:text-emerald-400 transition">
                  <Navigation className="w-3 h-3" />
                </button>
                <button onClick={onDeleteRequest} className="p-1 text-slate-500 hover:text-red-400 transition">
                  <Trash2 className="w-3 h-3" />
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {isEditing && (
        <div className="px-2.5 pb-2.5 space-y-2 border-t border-slate-700 pt-2">
          <input
            type="text"
            value={editingName}
            onChange={e => onEditNameChange(e.target.value)}
            className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Lot No.</label>
              <input type="text" value={editingLotNo} onChange={e => onEditingLotNoChange(e.target.value)} placeholder="e.g. 1"
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Owner</label>
              <input type="text" value={editingOwner} onChange={e => onEditingOwnerChange(e.target.value)} placeholder="Owner name"
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
            </div>
          </div>
          <select value={editingLandClass} onChange={e => onEditLandClassChange(e.target.value)}
            className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500">
            <option value="">No classification</option>
            {LAND_CLASSIFICATIONS.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <textarea value={editingNotes} onChange={e => onEditNotesChange(e.target.value)} placeholder="Notes / remarks..." rows={2}
            className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500 resize-none" />
          <div className="flex gap-1.5">
            <button onClick={onEditSave} disabled={actionState === 'editing'}
              className="flex-1 flex items-center justify-center gap-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold py-1.5 rounded-lg transition disabled:opacity-50">
              {actionState === 'editing' ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              Save
            </button>
            <button onClick={onEditCancel} className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-300 text-xs rounded-lg transition">
              Cancel
            </button>
          </div>
        </div>
      )}

      {isDeleting && (
        <div className="px-2.5 pb-2.5 border-t border-slate-700 pt-2">
          <p className="text-xs text-slate-400 mb-2">Delete this boundary?</p>
          <div className="flex gap-1.5">
            <button onClick={onDeleteConfirm} className="flex-1 bg-red-700 hover:bg-red-600 text-white text-xs font-semibold py-1.5 rounded-lg transition">
              Delete
            </button>
            <button onClick={onDeleteCancel} className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-300 text-xs rounded-lg transition">
              Cancel
            </button>
          </div>
        </div>
      )}

      {isEditingCoords && !isEditing && !isDeleting && (
        <div className="px-2.5 pb-2.5 border-t border-slate-700 pt-2">
          <p className="text-xs font-semibold text-slate-400 mb-1.5">Edit Coordinates</p>
          <div className="grid text-xs text-slate-500 font-semibold mb-0.5 px-0.5" style={{ gridTemplateColumns: '24px 1fr 1fr 20px' }}>
            <span className="text-center">#</span>
            <span className="pl-1">Latitude</span>
            <span className="pl-1">Longitude</span>
            <span />
          </div>
          <div className="space-y-0.5">
            {editCoordRows.map((row, idx) => (
              <div key={row.id} className="grid gap-1 items-center" style={{ gridTemplateColumns: '24px 1fr 1fr 20px' }}>
                <span className="text-center text-xs text-slate-500 bg-slate-700/80 rounded py-1 leading-none font-mono">{idx + 1}</span>
                <input
                  type="text"
                  value={row.latStr}
                  onChange={e => setEditCoordRows(prev => prev.map(r => r.id === row.id ? { ...r, latStr: e.target.value } : r))}
                  placeholder="14.5995"
                  className={`bg-slate-700 border rounded px-2 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 min-w-0 ${
                    hasLatError(row.latStr) ? 'border-red-500 focus:ring-red-500' : 'border-slate-600 focus:ring-blue-500'
                  }`}
                />
                <input
                  type="text"
                  value={row.lngStr}
                  onChange={e => setEditCoordRows(prev => prev.map(r => r.id === row.id ? { ...r, lngStr: e.target.value } : r))}
                  placeholder="120.9842"
                  className={`bg-slate-700 border rounded px-2 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 min-w-0 ${
                    hasLngError(row.lngStr) ? 'border-red-500 focus:ring-red-500' : 'border-slate-600 focus:ring-blue-500'
                  }`}
                />
                <button
                  onClick={() => setEditCoordRows(prev => prev.filter(r => r.id !== row.id))}
                  className="flex items-center justify-center p-0.5 text-slate-500 hover:text-red-400 transition"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
          <button
            onClick={() => setEditCoordRows(prev => [...prev, makeEmptyRow()])}
            className="mt-1.5 flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 transition"
          >
            <Plus className="w-3 h-3" /> Add Point
          </button>
          {editLiveEstimate && (
            <div className="mt-2 text-xs text-slate-400 bg-slate-700/40 border border-slate-600/80 rounded-lg px-2.5 py-1.5 leading-relaxed">
              Area: <span className="text-emerald-400 font-medium">{editLiveEstimate.area_sqm.toFixed(1)} m²</span>
              <span className="text-slate-600 mx-1">|</span>
              Perimeter: <span className="text-slate-300">{editLiveEstimate.perimeter_m.toFixed(1)} m</span>
            </div>
          )}
          <div className="flex gap-1.5 mt-2">
            <button
              onClick={handleSaveCoords}
              disabled={coordSaving || editCoordValidCoords.length < 3}
              className="flex-1 flex items-center justify-center gap-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold py-1.5 rounded-lg transition"
            >
              {coordSaving ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
              Save Coordinates
            </button>
            <button
              onClick={() => setIsEditingCoords(false)}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-300 text-xs rounded-lg transition"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {isCadastralEditing && !isEditing && !isDeleting && (
        <div className="px-2.5 pb-2.5 border-t border-slate-700 pt-2">
          <p className="text-xs font-semibold text-slate-400 mb-2">Cadastral Data</p>
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Parcel Identification</p>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Lot No.</label>
                <input type="text" value={cadastralForm.lot_no}
                  onChange={e => onCadastralFormChange('lot_no', e.target.value)}
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Block No.</label>
                <input type="text" value={cadastralForm.block_no} placeholder="Block A"
                  onChange={e => onCadastralFormChange('block_no', e.target.value)}
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Parcel ID</label>
              <input type="text" value={cadastralForm.parcel_id} placeholder="e.g. Lot 1, Psd-12345"
                onChange={e => onCadastralFormChange('parcel_id', e.target.value)}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Survey No.</label>
                <input type="text" value={cadastralForm.survey_no} placeholder="Psd-08-012345"
                  onChange={e => onCadastralFormChange('survey_no', e.target.value)}
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Previous Survey No.</label>
                <input type="text" value={cadastralForm.previous_survey_no} placeholder="Old survey ref"
                  onChange={e => onCadastralFormChange('previous_survey_no', e.target.value)}
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">TCT/OCT No.</label>
              <input type="text" value={cadastralForm.title_no}
                onChange={e => onCadastralFormChange('title_no', e.target.value)}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Registered Owner</label>
              <input type="text" value={cadastralForm.registered_owner}
                onChange={e => onCadastralFormChange('registered_owner', e.target.value)}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Registration Date</label>
                <input type="date" value={cadastralForm.registration_date}
                  onChange={e => onCadastralFormChange('registration_date', e.target.value)}
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Tax Declaration No.</label>
                <input type="text" value={cadastralForm.tax_declaration_no} placeholder="TD No."
                  onChange={e => onCadastralFormChange('tax_declaration_no', e.target.value)}
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Assessed Value (PHP)</label>
              <input type="number" value={cadastralForm.assessed_value} placeholder="1500000"
                onChange={e => onCadastralFormChange('assessed_value', e.target.value)}
                className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Land Classification</label>
                <select value={cadastralForm.land_classification}
                  onChange={e => onCadastralFormChange('land_classification', e.target.value)}
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500">
                  <option value="">Select...</option>
                  {LAND_CLASSIFICATIONS.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Land Use</label>
                <select value={cadastralForm.land_use}
                  onChange={e => onCadastralFormChange('land_use', e.target.value)}
                  className="w-full bg-slate-700 border border-slate-600 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500">
                  <option value="">Select...</option>
                  {['Farming','Residential','Commercial','Industrial','Vacant','Mixed Use','Conservation','Other'].map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </div>
            </div>

            <p className="text-xs font-bold text-slate-500 uppercase tracking-wide pt-1">Location</p>
            <div>
              <label className="block text-xs text-slate-500 mb-0.5">Barangay</label>
              <input type="text" value={cadastralForm.barangay}
                onChange={e => onCadastralFormChange('barangay', e.target.value)}
                className="w-full bg-slate-700 border border-slate-600 rounded px-2 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <div>
                <label className="block text-xs text-slate-500 mb-0.5">Municipality/City</label>
                <input type="text" value={cadastralForm.municipality}
                  onChange={e => onCadastralFormChange('municipality', e.target.value)}
                  className="w-full bg-slate-700 border border-slate-600 rounded px-2 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-0.5">Province</label>
                <input type="text" value={cadastralForm.province}
                  onChange={e => onCadastralFormChange('province', e.target.value)}
                  className="w-full bg-slate-700 border border-slate-600 rounded px-2 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-0.5">Island Group</label>
              <select value={cadastralForm.island}
                onChange={e => onCadastralFormChange('island', e.target.value)}
                className="w-full bg-slate-700 border border-slate-600 rounded px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-blue-500">
                <option value="Luzon">Luzon</option>
                <option value="Visayas">Visayas</option>
                <option value="Mindanao">Mindanao</option>
              </select>
            </div>

            <p className="text-xs font-bold text-slate-500 uppercase tracking-wide pt-1">Survey Authority</p>
            <input type="text" value={cadastralForm.survey_authority}
              onChange={e => onCadastralFormChange('survey_authority', e.target.value)}
              className="w-full bg-slate-700 border border-slate-600 rounded px-2 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />

            <div className="flex items-center justify-between pt-1">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Adjoining Owners</p>
              {cadastralForm.adjoining_owners.length < 10 && (
                <button onClick={onAdjOwnerAdd}
                  className="flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300 transition">
                  <Plus className="w-3 h-3" /> Add Line
                </button>
              )}
            </div>
            {cadastralForm.adjoining_owners.map((ao, i) => (
              <div key={i} className="flex gap-1 items-center">
                <input type="text" value={ao.line} placeholder="1-2"
                  onChange={e => onAdjOwnerChange(i, 'line', e.target.value)}
                  className="w-10 bg-slate-700 border border-slate-600 rounded px-1.5 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
                <input type="text" value={ao.name} placeholder="Owner name"
                  onChange={e => onAdjOwnerChange(i, 'name', e.target.value)}
                  className="flex-1 bg-slate-700 border border-slate-600 rounded px-1.5 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
                <input type="text" value={ao.description} placeholder="Desc"
                  onChange={e => onAdjOwnerChange(i, 'description', e.target.value)}
                  className="w-14 bg-slate-700 border border-slate-600 rounded px-1.5 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
                <button onClick={() => onAdjOwnerDelete(i)}
                  className="p-1 text-slate-600 hover:text-red-400 transition shrink-0">
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex gap-1.5 mt-2">
            <button onClick={onCadastralSave}
              className="flex-1 flex items-center justify-center gap-1 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold py-1.5 rounded-lg transition">
              <Save className="w-3 h-3" /> Save Cadastral
            </button>
            <button onClick={onCadastralCancel}
              className="px-3 py-1.5 bg-slate-700 hover:bg-slate-600 text-slate-300 text-xs rounded-lg transition">
              Cancel
            </button>
          </div>
        </div>
      )}

      {isExpanded && !isEditing && !isDeleting && !isEditingCoords && !isCadastralEditing && (
        <div className="px-2.5 pb-2.5 border-t border-slate-700/60 pt-2 space-y-1.5">
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            <div className="text-slate-500">Area (m²)</div>
            <div className="text-white font-mono text-right">{boundary.area_sqm.toFixed(2)}</div>
            <div className="text-slate-500">Area (ha)</div>
            <div className="text-white font-mono text-right">{boundary.area_ha.toFixed(4)}</div>
            <div className="text-slate-500">Perimeter</div>
            <div className="text-white font-mono text-right">{boundary.perimeter_m.toFixed(2)} m</div>
            <div className="text-slate-500">Vertices</div>
            <div className="text-white text-right">{boundary.coordinates.length}</div>
            {boundary.surveyor_name && (
              <>
                <div className="text-slate-500">Surveyor</div>
                <div className="text-white text-right truncate">{boundary.surveyor_name}</div>
              </>
            )}
            {boundary.surveyed_at && (
              <>
                <div className="text-slate-500">Surveyed</div>
                <div className="text-white text-right">{new Date(boundary.surveyed_at).toLocaleDateString()}</div>
              </>
            )}
          </div>
          {boundary.notes && (
            <div className="bg-slate-700/40 rounded-lg px-2.5 py-1.5">
              <div className="flex items-center gap-1 mb-1">
                <StickyNote className="w-2.5 h-2.5 text-slate-500" />
                <span className="text-xs text-slate-500 font-medium">Notes</span>
              </div>
              <p className="text-xs text-slate-300">{boundary.notes}</p>
            </div>
          )}
          {boundary.coordinates.length <= 10 && (
            <div>
              <div className="text-xs text-slate-500 font-medium mb-1">Vertex Coordinates</div>
              <div className="space-y-0.5 max-h-32 overflow-y-auto">
                {boundary.coordinates.map((c, i) => (
                  <div key={i} className="flex items-center gap-2 text-xs font-mono bg-slate-700/30 rounded px-2 py-0.5">
                    <span className="text-slate-500 w-4 text-right shrink-0">{i + 1}</span>
                    <span className="text-slate-300">{c.lat.toFixed(6)}</span>
                    <span className="text-slate-500">,</span>
                    <span className="text-slate-300">{c.lng.toFixed(6)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
