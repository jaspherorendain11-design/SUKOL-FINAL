import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { Project } from '../types';
import {
  Plus, Search, MapPin, Calendar, Pencil, Trash2, FolderKanban,
  Image as ImageIcon, CheckCircle, ChevronRight, Filter, Layers,
} from 'lucide-react';
import CreateProjectModal from '../components/CreateProjectModal';
import EditProjectModal from '../components/EditProjectModal';

function parseLocationWkt(wkt: string | null): { latitude: number; longitude: number } | null {
  if (!wkt) return null;
  const match = wkt.match(/POINT\(([^ ]+) ([^ ]+)\)/);
  if (!match) return null;
  return { longitude: parseFloat(match[1]), latitude: parseFloat(match[2]) };
}

interface ProjectWithStats extends Project {
  imageCount?: number;
  hasOrthomosaic?: boolean;
}

export default function Projects() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [projects, setProjects] = useState<ProjectWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectWithStats | null>(null);

  useEffect(() => {
    if (searchParams.get('new') === 'true') {
      setShowCreateModal(true);
      setSearchParams({});
    }
  }, [searchParams]);

  useEffect(() => {
    loadProjects();
  }, [user]);

  const loadProjects = async () => {
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from('projects_view')
        .select('id, user_id, name, description, created_at, updated_at, location_wkt')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const formattedProjects: ProjectWithStats[] = (data || []).map(p => ({
        id: p.id,
        user_id: p.user_id,
        name: p.name,
        description: p.description ?? null,
        created_at: p.created_at,
        updated_at: p.updated_at,
        location: parseLocationWkt(p.location_wkt),
      }));

      setProjects(formattedProjects);

      const projectIds = formattedProjects.map(p => p.id);
      if (projectIds.length > 0) {
        const [imagesRes, orthomosaicsRes] = await Promise.all([
          supabase.from('images').select('project_id').in('project_id', projectIds),
          supabase.from('processing_jobs')
            .select('project_id, status')
            .in('project_id', projectIds)
            .eq('status', 'completed'),
        ]);

        const imageCounts: Record<string, number> = {};
        (imagesRes.data || []).forEach(img => {
          imageCounts[img.project_id] = (imageCounts[img.project_id] || 0) + 1;
        });

        const processedProjects = new Set((orthomosaicsRes.data || []).map(j => j.project_id));

        setProjects(prev => prev.map(p => ({
          ...p,
          imageCount: imageCounts[p.id] || 0,
          hasOrthomosaic: processedProjects.has(p.id),
        })));
      }
    } catch (error) {
      console.error('Error loading projects:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Delete this project? This will also delete all associated images and boundaries. This cannot be undone.')) return;

    try {
      const { data: images } = await supabase
        .from('images')
        .select('storage_path')
        .eq('project_id', id);

      const storagePaths = (images || [])
        .filter(img => img.storage_path)
        .map(img => (img.storage_path as string).replace(/^uav-images\//, ''));

      if (storagePaths.length > 0) {
        await supabase.storage.from('uav-images').remove(storagePaths);
      }

      const { error } = await supabase.from('projects').delete().eq('id', id);
      if (error) throw error;
      setProjects(projects.filter(p => p.id !== id));
    } catch (error) {
      console.error('Error deleting project:', error);
      alert('Failed to delete project');
    }
  };

  const filteredProjects = projects.filter(p =>
    p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (p.description ?? '').toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full bg-base">
        <div className="flex flex-col items-center gap-4">
          <div
            className="w-10 h-10 rounded-full border-2 animate-spin"
            style={{ borderColor: 'rgba(52,211,153,0.2)', borderTopColor: '#34D399' }}
          />
          <p className="text-sm font-medium" style={{ color: '#475569' }}>Loading projects...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6 animate-fade-in">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <div
              className="w-8 h-8 flex items-center justify-center rounded-lg"
              style={{ background: 'rgba(52,211,153,0.1)', border: '1px solid rgba(52,211,153,0.2)' }}
            >
              <FolderKanban className="w-4 h-4" style={{ color: '#34D399' }} />
            </div>
            <h1 className="page-title">Project Registry</h1>
          </div>
          <p className="page-subtitle">{projects.length} projects &mdash; UAV survey management</p>
        </div>
        <button onClick={() => setShowCreateModal(true)} className="btn-primary btn-lg flex-shrink-0">
          <Plus className="w-4 h-4" />
          New Project
        </button>
      </div>

      <div className="flex items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4" style={{ color: '#334155' }} />
          <input
            type="text"
            placeholder="Search projects..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="input pl-10"
          />
        </div>
        <button className="btn-secondary gap-2">
          <Filter className="w-3.5 h-3.5" />
          Filter
        </button>
      </div>

      {filteredProjects.length === 0 ? (
        <div
          className="rounded-xl overflow-hidden"
          style={{ background: 'rgba(15,23,42,0.8)', border: '1px solid rgba(255,255,255,0.07)' }}
        >
          <div className="empty-state">
            <div className="empty-icon-wrap">
              <FolderKanban className="w-6 h-6" style={{ color: '#1E293B' }} />
            </div>
            <p className="text-sm font-semibold mb-1" style={{ color: '#475569' }}>
              {searchTerm ? 'No matching projects' : 'No projects yet'}
            </p>
            <p className="text-xs mb-5" style={{ color: '#334155' }}>
              {searchTerm ? 'Try a different search term' : 'Create your first UAV survey project'}
            </p>
            {!searchTerm && (
              <button onClick={() => setShowCreateModal(true)} className="btn-primary btn-sm">
                <Plus className="w-3.5 h-3.5" /> Create Project
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProjects.map(project => (
            <div
              key={project.id}
              className="rounded-xl overflow-hidden transition-all duration-200 group"
              style={{
                background: 'rgba(15,23,42,0.8)',
                border: '1px solid rgba(255,255,255,0.07)',
              }}
              onMouseEnter={e => {
                (e.currentTarget as HTMLDivElement).style.borderColor = project.hasOrthomosaic
                  ? 'rgba(52,211,153,0.25)'
                  : 'rgba(0,212,255,0.2)';
                (e.currentTarget as HTMLDivElement).style.boxShadow = '0 8px 32px rgba(0,0,0,0.3)';
              }}
              onMouseLeave={e => {
                (e.currentTarget as HTMLDivElement).style.borderColor = 'rgba(255,255,255,0.07)';
                (e.currentTarget as HTMLDivElement).style.boxShadow = 'none';
              }}
            >
              <div
                className="h-1"
                style={{
                  background: project.hasOrthomosaic
                    ? 'linear-gradient(90deg, rgba(52,211,153,0.6), rgba(52,211,153,0.2))'
                    : 'rgba(255,255,255,0.04)',
                }}
              />

              <div className="p-5">
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div
                      className="w-10 h-10 flex items-center justify-center rounded-xl flex-shrink-0"
                      style={{
                        background: project.hasOrthomosaic ? 'rgba(52,211,153,0.1)' : 'rgba(255,255,255,0.04)',
                        border: `1px solid ${project.hasOrthomosaic ? 'rgba(52,211,153,0.25)' : 'rgba(255,255,255,0.07)'}`,
                      }}
                    >
                      <FolderKanban
                        className="w-5 h-5"
                        style={{ color: project.hasOrthomosaic ? '#34D399' : '#475569' }}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-0.5">
                        <h3 className="text-sm font-semibold truncate" style={{ color: '#E2E8F0' }}>{project.name}</h3>
                        {project.hasOrthomosaic && (
                          <CheckCircle className="w-3.5 h-3.5 flex-shrink-0" style={{ color: '#34D399' }} />
                        )}
                      </div>
                      {project.description && (
                        <p className="text-xs line-clamp-1" style={{ color: '#334155' }}>{project.description}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 ml-2 flex-shrink-0">
                    <button
                      onClick={e => { e.stopPropagation(); setEditingProject(project); }}
                      className="btn-icon"
                      title="Edit project"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={e => { e.stopPropagation(); handleDelete(project.id); }}
                      className="btn-icon"
                      title="Delete project"
                      onMouseEnter={e => {
                        (e.currentTarget as HTMLButtonElement).style.color = '#F87171';
                        (e.currentTarget as HTMLButtonElement).style.background = 'rgba(248,113,113,0.08)';
                        (e.currentTarget as HTMLButtonElement).style.borderColor = 'rgba(248,113,113,0.15)';
                      }}
                      onMouseLeave={e => {
                        (e.currentTarget as HTMLButtonElement).style.color = '#475569';
                        (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
                        (e.currentTarget as HTMLButtonElement).style.borderColor = 'transparent';
                      }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5 mb-4">
                  {project.location && (
                    <div className="flex items-center gap-2 text-xs mono" style={{ color: '#334155' }}>
                      <MapPin className="w-3 h-3 flex-shrink-0" />
                      <span>{project.location.latitude.toFixed(6)}, {project.location.longitude.toFixed(6)}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-4">
                    <span className="flex items-center gap-1.5 text-xs mono" style={{ color: '#334155' }}>
                      <Calendar className="w-3 h-3" />
                      {new Date(project.created_at).toLocaleDateString()}
                    </span>
                    {project.imageCount !== undefined && (
                      <span className="flex items-center gap-1.5 text-xs mono" style={{ color: '#334155' }}>
                        <ImageIcon className="w-3 h-3" />
                        {project.imageCount} images
                      </span>
                    )}
                  </div>
                </div>

                {project.hasOrthomosaic && (
                  <div
                    className="flex items-center gap-2 px-3 py-2 rounded-lg mb-4"
                    style={{ background: 'rgba(52,211,153,0.06)', border: '1px solid rgba(52,211,153,0.15)' }}
                  >
                    <Layers className="w-3.5 h-3.5" style={{ color: '#34D399' }} />
                    <span className="text-xs font-medium" style={{ color: '#34D399' }}>Orthophoto Ready</span>
                  </div>
                )}

                <button
                  onClick={() => navigate(`/projects/${project.id}`)}
                  className="w-full flex items-center justify-between px-4 py-2.5 rounded-lg transition-all duration-150"
                  style={{
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.07)',
                    color: '#475569',
                  }}
                  onMouseEnter={e => {
                    (e.currentTarget as HTMLButtonElement).style.background = 'rgba(0,212,255,0.06)';
                    (e.currentTarget as HTMLButtonElement).style.borderColor = 'rgba(0,212,255,0.2)';
                    (e.currentTarget as HTMLButtonElement).style.color = '#00D4FF';
                  }}
                  onMouseLeave={e => {
                    (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.03)';
                    (e.currentTarget as HTMLButtonElement).style.borderColor = 'rgba(255,255,255,0.07)';
                    (e.currentTarget as HTMLButtonElement).style.color = '#475569';
                  }}
                >
                  <span className="text-xs font-semibold">Open Project</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showCreateModal && (
        <CreateProjectModal
          onClose={() => setShowCreateModal(false)}
          onSuccess={() => {
            setShowCreateModal(false);
            loadProjects();
          }}
        />
      )}

      {editingProject && (
        <EditProjectModal
          project={editingProject}
          onClose={() => setEditingProject(null)}
          onSuccess={updated => {
            setProjects(prev => prev.map(p => p.id === updated.id ? { ...p, ...updated } : p));
            setEditingProject(null);
          }}
        />
      )}
    </div>
  );
}
