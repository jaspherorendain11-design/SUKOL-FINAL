import { useState } from 'react';
import {
  Search, ChevronDown, ChevronRight, MapPin, Layers,
  CheckCircle, AlertCircle, Calendar, FolderOpen, X
} from 'lucide-react';
import { MapProject, MapBoundary } from '../../services/mapViewService';

interface MapSidePanelProps {
  projects: MapProject[];
  boundaries: MapBoundary[];
  selectedProjectId: string;
  selectedBoundaryId: string | null;
  onSelectProject: (projectId: string) => void;
  onSelectBoundary: (boundaryId: string | null) => void;
  loading: boolean;
}

export default function MapSidePanel({
  projects,
  boundaries,
  selectedProjectId,
  selectedBoundaryId,
  onSelectProject,
  onSelectBoundary,
  loading,
}: MapSidePanelProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedProjects, setExpandedProjects] = useState<Set<string>>(new Set());

  const toggleExpand = (projectId: string) => {
    setExpandedProjects(prev => {
      const next = new Set(prev);
      if (next.has(projectId)) next.delete(projectId);
      else next.add(projectId);
      return next;
    });
  };

  const filteredProjects = projects.filter(p => {
    const q = searchTerm.toLowerCase();
    if (!q) return true;
    if (p.name.toLowerCase().includes(q)) return true;
    if (p.description?.toLowerCase().includes(q)) return true;
    return false;
  });

  const projectBoundaryMap = boundaries.reduce<Record<string, MapBoundary[]>>((acc, b) => {
    if (!acc[b.project_id]) acc[b.project_id] = [];
    acc[b.project_id].push(b);
    return acc;
  }, {});

  if (loading) {
    return (
      <div className="w-64 flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(8,12,18,0.98)', borderRight: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="text-center">
          <div className="w-8 h-8 rounded-full animate-spin mx-auto mb-2" style={{ borderWidth: '2px', borderStyle: 'solid', borderColor: 'rgba(0,212,255,0.2)', borderTopColor: '#00D4FF' }} />
          <p className="text-xs" style={{ color: '#475569' }}>Loading projects...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-64 flex flex-col overflow-hidden flex-shrink-0" style={{ background: 'rgba(8,12,18,0.98)', borderRight: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="px-4 pt-4 pb-3 shrink-0" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="flex items-center gap-2 mb-3">
          <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(0,212,255,0.15)' }}>
            <Layers className="w-3.5 h-3.5" style={{ color: '#00D4FF' }} />
          </div>
          <div>
            <h2 className="text-sm font-bold" style={{ color: '#E2E8F0' }}>Survey Explorer</h2>
            <p className="text-[10px]" style={{ color: '#475569' }}>{projects.length} project{projects.length !== 1 ? 's' : ''}</p>
          </div>
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: '#475569' }} />
          <input
            type="text"
            placeholder="Search projects..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="input pl-8 pr-7 py-1.5 text-xs"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 transition"
              style={{ color: '#475569' }}
              onMouseEnter={e => (e.currentTarget.style.color = '#94A3B8')}
              onMouseLeave={e => (e.currentTarget.style.color = '#475569')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        {filteredProjects.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-32 px-4 text-center">
            <FolderOpen className="w-7 h-7 mb-2" style={{ color: '#334155' }} />
            <p className="text-xs" style={{ color: '#475569' }}>
              {searchTerm ? 'No projects match your search' : 'No projects found'}
            </p>
          </div>
        ) : (
          <div className="py-1">
            {filteredProjects.map(project => {
              const isSelected = project.id === selectedProjectId;
              const isExpanded = expandedProjects.has(project.id);
              const projBoundaries = projectBoundaryMap[project.id] || [];
              const hasOrtho = !!project.orthophotoUrl;

              return (
                <div key={project.id}>
                  <div
                    className="flex items-center gap-1.5 px-3 py-2.5 cursor-pointer transition-colors group"
                    style={{
                      borderRight: isSelected ? '2px solid #00D4FF' : '2px solid transparent',
                      background: isSelected ? 'rgba(0,212,255,0.06)' : 'transparent',
                    }}
                    onMouseEnter={e => { if (!isSelected) (e.currentTarget as HTMLDivElement).style.background = 'rgba(255,255,255,0.03)'; }}
                    onMouseLeave={e => { if (!isSelected) (e.currentTarget as HTMLDivElement).style.background = 'transparent'; }}
                    onClick={() => {
                      onSelectProject(project.id);
                      if (!expandedProjects.has(project.id)) {
                        setExpandedProjects(prev => new Set([...prev, project.id]));
                      }
                    }}
                  >
                    <button
                      onClick={e => { e.stopPropagation(); toggleExpand(project.id); }}
                      className="flex-shrink-0 transition-colors"
                      style={{ color: '#475569' }}
                      onMouseEnter={e => (e.currentTarget.style.color = '#94A3B8')}
                      onMouseLeave={e => (e.currentTarget.style.color = '#475569')}
                    >
                      {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    </button>

                    <div className="w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0" style={{
                      background: isSelected ? 'rgba(0,212,255,0.2)' : 'rgba(255,255,255,0.06)',
                    }}>
                      <MapPin className="w-3 h-3" style={{ color: isSelected ? '#00D4FF' : '#475569' }} />
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold truncate" style={{ color: isSelected ? '#00D4FF' : '#E2E8F0' }}>
                        {project.name}
                      </p>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        {hasOrtho ? (
                          <span className="flex items-center gap-0.5 text-[10px] font-medium" style={{ color: '#34D399' }}>
                            <CheckCircle className="w-2.5 h-2.5" />Orthophoto
                          </span>
                        ) : (
                          <span className="flex items-center gap-0.5 text-[10px]" style={{ color: '#FBBF24' }}>
                            <AlertCircle className="w-2.5 h-2.5" />No ortho
                          </span>
                        )}
                        {projBoundaries.length > 0 && (
                          <span className="text-[10px]" style={{ color: '#475569' }}>
                            · {projBoundaries.length} {projBoundaries.length === 1 ? 'boundary' : 'boundaries'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', background: 'rgba(0,0,0,0.2)' }}>
                      {projBoundaries.length === 0 ? (
                        <div className="pl-10 pr-3 py-2 text-[11px] italic" style={{ color: '#475569' }}>
                          No boundaries drawn yet
                        </div>
                      ) : (
                        projBoundaries.map(b => {
                          const isBSelected = selectedBoundaryId === b.id;
                          return (
                            <div
                              key={b.id}
                              onClick={() => {
                                onSelectProject(project.id);
                                onSelectBoundary(isBSelected ? null : b.id);
                              }}
                              className="flex items-center gap-2 pl-9 pr-3 py-2 cursor-pointer transition-colors"
                              style={{
                                borderRight: isBSelected ? '2px solid #00D4FF' : '2px solid transparent',
                                background: isBSelected ? 'rgba(0,212,255,0.05)' : 'transparent',
                              }}
                              onMouseEnter={e => { if (!isBSelected) (e.currentTarget as HTMLDivElement).style.background = 'rgba(255,255,255,0.03)'; }}
                              onMouseLeave={e => { if (!isBSelected) (e.currentTarget as HTMLDivElement).style.background = 'transparent'; }}
                            >
                              <div className="w-1.5 h-1.5 rounded-full flex-shrink-0" style={{
                                background: isBSelected ? '#00D4FF' : '#334155',
                              }} />
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-medium truncate" style={{ color: isBSelected ? '#00D4FF' : '#CBD5E1' }}>
                                  {b.name}
                                </p>
                                <div className="flex items-center gap-2 mt-0.5">
                                  <span className="text-[10px]" style={{ color: '#475569' }}>{b.area_ha.toFixed(3)} ha</span>
                                  <span className="text-[10px]" style={{ color: '#334155' }}>{b.perimeter_m.toFixed(0)} m perim</span>
                                </div>
                              </div>
                              <div className="flex items-center gap-0.5 flex-shrink-0">
                                <Calendar className="w-2.5 h-2.5" style={{ color: '#334155' }} />
                                <span className="text-[9px]" style={{ color: '#475569' }}>
                                  {new Date(b.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                                </span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="px-4 py-3 shrink-0" style={{ borderTop: '1px solid rgba(255,255,255,0.06)', background: 'rgba(0,0,0,0.2)' }}>
        <div className="flex items-center gap-3 text-[10px]" style={{ color: '#475569' }}>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-sm" style={{ background: '#00D4FF' }} />
            <span>Selected project</span>
          </div>
          <div className="flex items-center gap-1">
            <div className="w-2 h-2 rounded-sm" style={{ background: 'rgba(0,212,255,0.4)' }} />
            <span>Selected boundary</span>
          </div>
        </div>
      </div>
    </div>
  );
}
