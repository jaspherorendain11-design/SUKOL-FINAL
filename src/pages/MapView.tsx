import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { MapPin } from 'lucide-react';
import SurveyMap, { DrawnBoundary, ExistingBoundary } from '../components/SurveyMap';
import MapSidePanel from '../components/map/MapSidePanel';
import MapToolbar, { ActionState, StatusMsg } from '../components/map/MapToolbar';
import MapBoundaryPanel from '../components/map/MapBoundaryPanel';
import {
  MapProject, MapBoundary,
  fetchMapProjects, fetchBoundariesForProject,
  saveBoundary, updateBoundaryGeometry,
  renameBoundary, deleteBoundary,
} from '../services/mapViewService';
const MAP_ELEMENT_ID = 'mapview-map-container';

export default function MapView() {
  const { user } = useAuth();

  const [projects, setProjects] = useState<MapProject[]>([]);
  const [allBoundaries, setAllBoundaries] = useState<MapBoundary[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [selectedBoundaryId, setSelectedBoundaryId] = useState<string | null>(null);

  const [projectsLoading, setProjectsLoading] = useState(true);
  const [boundariesLoading, setBoundariesLoading] = useState(false);

  const [actionState, setActionState] = useState<ActionState>('idle');
  const [statusMsg, setStatusMsg] = useState<StatusMsg | null>(null);

  const [pendingBoundary, setPendingBoundary] = useState<DrawnBoundary | null>(null);
  const [pendingName, setPendingName] = useState('');
  const [savingPending, setSavingPending] = useState(false);

  const [editingBoundaryId, setEditingBoundaryId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [boundarySearchTerm, setBoundarySearchTerm] = useState('');

  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showStatus = useCallback((msg: StatusMsg) => {
    setStatusMsg(msg);
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    if (msg.type !== 'error') {
      statusTimerRef.current = setTimeout(() => setStatusMsg(null), 4000);
    }
  }, []);

  const selectedProject = useMemo(() => projects.find(p => p.id === selectedProjectId) || null, [projects, selectedProjectId]);
  const projectBoundaries = useMemo(() => allBoundaries.filter(b => b.project_id === selectedProjectId), [allBoundaries, selectedProjectId]);
  const orthophotoUrl = selectedProject?.orthophotoUrl || null;
  const drawingEnabled = !!orthophotoUrl;

  const refreshProjects = useCallback(() => {
    if (!user) return;
    fetchMapProjects(user.id)
      .then(data => {
        setProjects(data);
        setSelectedProjectId(prev => {
          if (prev) return prev;
          const withOrtho = data.find(p => p.orthophotoUrl);
          return (withOrtho || data[0])?.id || '';
        });
      })
      .catch(err => {
        console.error('Error loading projects:', err);
      });
  }, [user]);

  useEffect(() => {
    if (!user) return;
    setProjectsLoading(true);
    fetchMapProjects(user.id)
      .then(data => {
        setProjects(data);
        const withOrtho = data.find(p => p.orthophotoUrl);
        const first = data[0];
        const auto = withOrtho || first;
        if (auto) setSelectedProjectId(auto.id);
      })
      .catch(err => {
        console.error('Error loading projects:', err);
        showStatus({ type: 'error', text: 'Failed to load projects.' });
      })
      .finally(() => setProjectsLoading(false));
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel('mapview-processing-watch')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'processing_jobs' }, (payload) => {
        const updated = payload.new as { status?: string };
        if (updated.status === 'completed') refreshProjects();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orthomosaics' }, () => {
        refreshProjects();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'processing_outputs' }, (payload) => {
        const row = payload.new as { output_type?: string };
        if (row.output_type === 'orthomosaic') refreshProjects();
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user, refreshProjects]);

  useEffect(() => {
    if (!user) return;
    const interval = setInterval(() => refreshProjects(), 10000);
    return () => clearInterval(interval);
  }, [user, refreshProjects]);

  useEffect(() => {
    if (!selectedProjectId) {
      return;
    }
    const alreadyLoaded = allBoundaries.some(b => b.project_id === selectedProjectId);
    if (alreadyLoaded) return;

    setBoundariesLoading(true);
    fetchBoundariesForProject(selectedProjectId)
      .then(data => {
        setAllBoundaries(prev => {
          const filtered = prev.filter(b => b.project_id !== selectedProjectId);
          return [...filtered, ...data];
        });
      })
      .catch(err => {
        console.error('Error loading boundaries:', err);
        showStatus({ type: 'error', text: 'Failed to load boundaries.' });
      })
      .finally(() => setBoundariesLoading(false));
  }, [selectedProjectId]);

  const handleSelectProject = useCallback((projectId: string) => {
    setSelectedProjectId(projectId);
    setSelectedBoundaryId(null);
    setPendingBoundary(null);
    setPendingName('');
    setBoundarySearchTerm('');
  }, []);

  const handleSelectBoundary = useCallback((id: string | null) => {
    setSelectedBoundaryId(id);
  }, []);

  const handleBoundaryDrawn = useCallback((boundary: DrawnBoundary) => {
    const count = allBoundaries.filter(b => b.project_id === selectedProjectId).length;
    setPendingBoundary(boundary);
    setPendingName(`Boundary ${count + 1}`);
    showStatus({ type: 'info', text: 'Boundary drawn. Enter a name and save.' });
  }, [allBoundaries, selectedProjectId, showStatus]);

  const handleSavePending = useCallback(async () => {
    if (!pendingBoundary || !selectedProjectId || !user) return;
    const name = pendingName.trim() || `Boundary ${projectBoundaries.length + 1}`;
    setSavingPending(true);
    try {
      const saved = await saveBoundary(
        selectedProjectId,
        user.id,
        name,
        pendingBoundary.coordinates,
        pendingBoundary.area_sqm,
        pendingBoundary.area_ha,
        pendingBoundary.perimeter_m,
      );
      setAllBoundaries(prev => [saved, ...prev]);
      setPendingBoundary(null);
      setPendingName('');
      showStatus({ type: 'success', text: `"${name}" saved successfully.` });
    } catch (err) {
      console.error('Save error:', err);
      showStatus({ type: 'error', text: 'Failed to save boundary. Please try again.' });
    } finally {
      setSavingPending(false);
    }
  }, [pendingBoundary, selectedProjectId, user, pendingName, projectBoundaries.length, showStatus]);

  const handleCancelPending = useCallback(() => {
    setPendingBoundary(null);
    setPendingName('');
    setStatusMsg(null);
  }, []);

  const handleBoundaryEdited = useCallback(async (
    id: string,
    coordinates: { lat: number; lng: number }[],
    area_sqm: number,
    area_ha: number,
    perimeter_m: number
  ) => {
    setActionState('saving');
    try {
      await updateBoundaryGeometry(id, coordinates, area_sqm, area_ha, perimeter_m);
      setAllBoundaries(prev => prev.map(b =>
        b.id === id ? { ...b, coordinates, area_sqm, area_ha, perimeter_m } : b
      ));
      showStatus({ type: 'success', text: 'Boundary updated.' });
    } catch (err) {
      console.error('Edit error:', err);
      showStatus({ type: 'error', text: 'Failed to update boundary.' });
    } finally {
      setActionState('idle');
    }
  }, [showStatus]);

  const handleBoundaryDeletedFromMap = useCallback(async (id: string) => {
    setDeletingId(id);
    setActionState('deleting');
    try {
      await deleteBoundary(id);
      setAllBoundaries(prev => prev.filter(b => b.id !== id));
      if (selectedBoundaryId === id) setSelectedBoundaryId(null);
      showStatus({ type: 'success', text: 'Boundary deleted.' });
    } catch (err) {
      console.error('Delete error:', err);
      showStatus({ type: 'error', text: 'Failed to delete boundary.' });
    } finally {
      setActionState('idle');
      setDeletingId(null);
    }
  }, [selectedBoundaryId, showStatus]);

  const handleDeleteFromPanel = useCallback(async (id: string, name: string) => {
    if (!confirm(`Delete boundary "${name}"? This cannot be undone.`)) return;
    await handleBoundaryDeletedFromMap(id);
  }, [handleBoundaryDeletedFromMap]);

  const handleDeleteSelectedFromToolbar = useCallback(async () => {
    if (!selectedBoundaryId) return;
    const b = allBoundaries.find(b => b.id === selectedBoundaryId);
    if (!b) return;
    if (!confirm(`Delete boundary "${b.name}"? This cannot be undone.`)) return;
    await handleBoundaryDeletedFromMap(selectedBoundaryId);
  }, [selectedBoundaryId, allBoundaries, handleBoundaryDeletedFromMap]);

  const handleStartRename = useCallback((b: MapBoundary) => {
    setEditingBoundaryId(b.id);
    setEditingName(b.name);
  }, []);

  const handleSaveRename = useCallback(async (id: string) => {
    const name = editingName.trim();
    if (!name) return;
    try {
      await renameBoundary(id, name);
      setAllBoundaries(prev => prev.map(b => b.id === id ? { ...b, name } : b));
      setEditingBoundaryId(null);
      showStatus({ type: 'success', text: 'Boundary renamed.' });
    } catch (err) {
      console.error('Rename error:', err);
      showStatus({ type: 'error', text: 'Failed to rename boundary.' });
    }
  }, [editingName, showStatus]);

  const handleCancelRename = useCallback(() => {
    setEditingBoundaryId(null);
    setEditingName('');
  }, []);

  const mapBoundaries: ExistingBoundary[] = useMemo(() => projectBoundaries.map(b => ({
    id: b.id,
    name: b.name,
    coordinates: b.coordinates,
    area_sqm: b.area_sqm,
    area_ha: b.area_ha,
    perimeter_m: b.perimeter_m,
    is_main_boundary: false,
    boundary_type: 'boundary',
  })), [projectBoundaries]);

  return (
    <div className="flex flex-col" style={{ height: 'calc(100vh - 65px)' }}>
      {/* Toolbar */}
      <MapToolbar
        drawingEnabled={drawingEnabled}
        selectedBoundaryId={selectedBoundaryId}
        actionState={actionState}
        statusMsg={statusMsg}
        pendingBoundary={!!pendingBoundary}
        onDeleteSelected={handleDeleteSelectedFromToolbar}
        onDismissStatus={() => setStatusMsg(null)}
      />

      {/* Main content */}
      <div className="flex flex-1 overflow-hidden min-h-0">
        {/* Left: Project/Survey hierarchy panel */}
        <MapSidePanel
          projects={projects}
          boundaries={allBoundaries}
          selectedProjectId={selectedProjectId}
          selectedBoundaryId={selectedBoundaryId}
          onSelectProject={handleSelectProject}
          onSelectBoundary={handleSelectBoundary}
          loading={projectsLoading}
        />

        {/* Center: Map */}
        <div id={MAP_ELEMENT_ID} className="flex-1 relative min-h-0">
          {selectedProjectId ? (
            <>
              {boundariesLoading && (
                <div className="absolute inset-0 flex items-center justify-center bg-surface-50/80 z-[500]">
                  <div className="text-center">
                    <div className="w-8 h-8 border-2 border-primary-600 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                    <p className="text-sm text-surface-500">Loading map data...</p>
                  </div>
                </div>
              )}
              <SurveyMap
                orthophotoUrl={orthophotoUrl}
                projectLocation={selectedProject?.location || null}
                existingBoundaries={mapBoundaries}
                drawingEnabled={drawingEnabled}
                onBoundaryDrawn={handleBoundaryDrawn}
                onBoundaryEdited={handleBoundaryEdited}
                onBoundaryDeleted={handleBoundaryDeletedFromMap}
                onBoundarySelected={handleSelectBoundary}
                selectedBoundaryId={selectedBoundaryId}
              />
            </>
          ) : (
            <div className="flex items-center justify-center h-full bg-surface-50">
              <div className="text-center">
                <div className="w-16 h-16 bg-surface-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <MapPin className="w-8 h-8 text-surface-300" />
                </div>
                <p className="text-surface-600 font-semibold text-base">Select a project</p>
                <p className="text-surface-400 text-sm mt-1 max-w-xs">
                  Choose a project from the panel on the left to view its map and boundaries.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Right: Boundary list panel */}
        <MapBoundaryPanel
          boundaries={projectBoundaries}
          selectedBoundaryId={selectedBoundaryId}
          searchTerm={boundarySearchTerm}
          onSearchChange={setBoundarySearchTerm}
          onSelectBoundary={handleSelectBoundary}
          pendingBoundary={pendingBoundary}
          pendingName={pendingName}
          onPendingNameChange={setPendingName}
          onSavePending={handleSavePending}
          onCancelPending={handleCancelPending}
          savingPending={savingPending}
          editingBoundaryId={editingBoundaryId}
          editingName={editingName}
          onEditingNameChange={setEditingName}
          onStartRename={handleStartRename}
          onSaveRename={handleSaveRename}
          onCancelRename={handleCancelRename}
          onDeleteBoundary={handleDeleteFromPanel}
          deletingId={deletingId}
          drawingEnabled={drawingEnabled}
          selectedProjectName={selectedProject?.name || ''}
        />
      </div>
    </div>
  );
}
