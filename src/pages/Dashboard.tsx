import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import {
  FolderKanban, Map, FileText, TrendingUp, MapPin, Calendar, Plus,
  Image, BarChart2, Activity, ChevronRight, Layers, ArrowUpRight,
  Satellite, Cpu, Radio,
} from 'lucide-react';

interface RecentProject {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  location_wkt: string | null;
}

interface Stats {
  projects: number;
  boundaries: number;
  totalArea: number;
  images: number;
}

function parseLocationWkt(wkt: string | null): { latitude: number; longitude: number } | null {
  if (!wkt) return null;
  const match = wkt.match(/POINT\(([^ ]+) ([^ ]+)\)/);
  if (!match) return null;
  return { longitude: parseFloat(match[1]), latitude: parseFloat(match[2]) };
}

function StatCard({
  label, value, unit, color, icon: Icon, link,
}: {
  label: string;
  value: string | number;
  unit?: string;
  color: string;
  icon: typeof Activity;
  link?: string;
}) {
  const content = (
    <div
      className="stat-card group cursor-pointer"
      style={{ '--accent': color } as React.CSSProperties}
    >
      <div
        className="absolute top-0 left-0 right-0 h-px"
        style={{ background: `linear-gradient(90deg, transparent, ${color}50, transparent)` }}
      />
      <div className="flex items-start justify-between mb-4">
        <div
          className="w-10 h-10 flex items-center justify-center rounded-xl"
          style={{ background: `${color}14`, border: `1px solid ${color}25` }}
        >
          <Icon className="w-5 h-5" style={{ color }} />
        </div>
        <ArrowUpRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity" style={{ color }} />
      </div>
      <div className="metric-value" style={{ color }}>{value}</div>
      <p className="metric-label">{label}</p>
      {unit && <p className="text-xs mt-1" style={{ color: '#334155' }}>{unit}</p>}
    </div>
  );
  return link ? <Link to={link}>{content}</Link> : content;
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState<Stats>({ projects: 0, boundaries: 0, totalArea: 0, images: 0 });
  const [recentProjects, setRecentProjects] = useState<RecentProject[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadDashboard();
  }, [user]);

  const loadDashboard = async () => {
    if (!user) return;
    try {
      const projectsRes = await supabase
        .from('projects')
        .select('id', { count: 'exact' })
        .eq('user_id', user.id);

      const projectIds = projectsRes.data?.map(p => p.id) || [];

      const [boundariesRes, imagesRes, recentRes] = await Promise.all([
        projectIds.length > 0
          ? supabase.from('boundaries').select('area_hectares').in('project_id', projectIds)
          : Promise.resolve({ data: [] as { area_hectares: number }[], error: null }),
        projectIds.length > 0
          ? supabase.from('images').select('id', { count: 'exact' }).in('project_id', projectIds)
          : Promise.resolve({ count: 0, data: [], error: null }),
        supabase
          .from('projects_view')
          .select('id, name, description, created_at, location_wkt')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(6),
      ]);

      const boundaryData = (boundariesRes as { data: { area_hectares: number }[] | null }).data || [];
      const totalArea = boundaryData.reduce((sum, b) => sum + (b.area_hectares || 0), 0);

      setStats({
        projects: projectsRes.count || 0,
        boundaries: boundaryData.length,
        totalArea: Math.round(totalArea * 100) / 100,
        images: (imagesRes as { count: number | null }).count || 0,
      });

      setRecentProjects((recentRes.data || []) as RecentProject[]);
    } catch (error) {
      console.error('Error loading dashboard:', error);
    } finally {
      setLoading(false);
    }
  };

  const quickActions = [
    { label: 'New Project', desc: 'Create a survey project', icon: Plus, link: '/projects?new=true', color: '#00D4FF' },
    { label: 'Survey Editor', desc: 'Draw boundaries & features', icon: FileText, link: '/surveys', color: '#A78BFA' },
    { label: 'Survey Explorer', desc: 'View map & boundaries', icon: Map, link: '/map', color: '#38BDF8' },
    { label: 'Generate Reports', desc: 'Export survey data', icon: BarChart2, link: '/reports', color: '#FB923C' },
  ];

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full bg-base">
        <div className="flex flex-col items-center gap-4">
          <div
            className="w-10 h-10 rounded-full border-2 animate-spin"
            style={{ borderColor: 'rgba(0,212,255,0.2)', borderTopColor: '#00D4FF' }}
          />
          <p className="text-sm font-medium" style={{ color: '#475569' }}>Initializing system...</p>
        </div>
      </div>
    );
  }

  const systemMetrics = [
    { label: 'Projects', value: stats.projects, max: Math.max(stats.projects, 1), color: '#00D4FF', icon: FolderKanban },
    { label: 'Boundaries', value: stats.boundaries, max: Math.max(stats.boundaries, 1), color: '#A78BFA', icon: Layers },
    { label: 'Images', value: stats.images, max: Math.max(stats.images, 1), color: '#34D399', icon: Image },
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6 animate-fade-in">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 mb-1">
            <div
              className="w-8 h-8 flex items-center justify-center rounded-lg"
              style={{ background: 'rgba(0,212,255,0.1)', border: '1px solid rgba(0,212,255,0.2)' }}
            >
              <Satellite className="w-4 h-4" style={{ color: '#00D4FF' }} />
            </div>
            <h1 className="page-title">Control Center</h1>
          </div>
          <p className="page-subtitle">
            UAV survey operations overview &mdash; {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
          </p>
        </div>
        <Link to="/projects?new=true" className="btn-primary btn-lg flex-shrink-0">
          <Plus className="w-4 h-4" />
          New Project
        </Link>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Projects" value={stats.projects} unit="active survey projects" color="#00D4FF" icon={FolderKanban} link="/projects" />
        <StatCard label="Total Images" value={stats.images.toLocaleString()} unit="manual + drone uploads" color="#34D399" icon={Image} link="/projects" />
        <StatCard label="Survey Boundaries" value={stats.boundaries} unit="drawn parcels" color="#A78BFA" icon={Layers} link="/surveys" />
        <StatCard label="Total Area" value={stats.totalArea} unit="hectares surveyed" color="#FBBF24" icon={Map} link="/surveys" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div
          className="lg:col-span-2 rounded-xl overflow-hidden"
          style={{ background: 'rgba(15,23,42,0.8)', border: '1px solid rgba(255,255,255,0.07)' }}
        >
          <div className="panel-header">
            <div className="flex items-center gap-2.5">
              <Activity className="w-4 h-4" style={{ color: '#00D4FF' }} />
              <span className="panel-title">Recent Projects</span>
            </div>
            <Link
              to="/projects"
              className="flex items-center gap-1 text-xs font-medium transition-colors"
              style={{ color: '#334155' }}
              onMouseEnter={e => (e.currentTarget as HTMLAnchorElement).style.color = '#00D4FF'}
              onMouseLeave={e => (e.currentTarget as HTMLAnchorElement).style.color = '#334155'}
            >
              View all <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {recentProjects.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon-wrap">
                <FolderKanban className="w-6 h-6" style={{ color: '#1E293B' }} />
              </div>
              <p className="text-sm font-semibold mb-1" style={{ color: '#475569' }}>No projects yet</p>
              <p className="text-xs mb-5" style={{ color: '#334155' }}>Create your first UAV survey project to get started</p>
              <Link to="/projects?new=true" className="btn-primary btn-sm">
                <Plus className="w-3.5 h-3.5" /> Create Project
              </Link>
            </div>
          ) : (
            <div>
              {recentProjects.map((project, idx) => {
                const loc = parseLocationWkt(project.location_wkt);
                return (
                  <button
                    key={project.id}
                    onClick={() => navigate(`/projects/${project.id}`)}
                    className="w-full text-left px-5 py-3.5 flex items-center justify-between group transition-all duration-150"
                    style={{ borderBottom: idx < recentProjects.length - 1 ? '1px solid rgba(255,255,255,0.04)' : 'none' }}
                    onMouseEnter={e => (e.currentTarget as HTMLButtonElement).style.background = 'rgba(0,212,255,0.02)'}
                    onMouseLeave={e => (e.currentTarget as HTMLButtonElement).style.background = 'transparent'}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div
                        className="w-8 h-8 flex items-center justify-center rounded-lg flex-shrink-0"
                        style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)' }}
                      >
                        <FolderKanban className="w-4 h-4" style={{ color: '#475569' }} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate" style={{ color: '#E2E8F0' }}>{project.name}</p>
                        <div className="flex items-center gap-3 mt-0.5">
                          {loc && (
                            <span className="flex items-center gap-1 text-xs mono" style={{ color: '#334155' }}>
                              <MapPin className="w-3 h-3" />
                              {loc.latitude.toFixed(4)}, {loc.longitude.toFixed(4)}
                            </span>
                          )}
                          <span className="flex items-center gap-1 text-xs mono" style={{ color: '#334155' }}>
                            <Calendar className="w-3 h-3" />
                            {new Date(project.created_at).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </div>
                    <ChevronRight
                      className="w-4 h-4 flex-shrink-0 transition-all duration-150 opacity-0 group-hover:opacity-100 -translate-x-1 group-hover:translate-x-0"
                      style={{ color: '#00D4FF' }}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <div
            className="rounded-xl overflow-hidden"
            style={{ background: 'rgba(15,23,42,0.8)', border: '1px solid rgba(255,255,255,0.07)' }}
          >
            <div className="panel-header">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4" style={{ color: '#00D4FF' }} />
                <span className="panel-title">System Metrics</span>
              </div>
            </div>
            <div className="p-4 space-y-4">
              {systemMetrics.map(item => {
                const Icon = item.icon;
                const pct = item.max > 0 ? Math.min((item.value / item.max) * 100, 100) : 0;
                return (
                  <div key={item.label}>
                    <div className="flex items-center justify-between mb-2">
                      <span className="flex items-center gap-2 text-xs font-medium" style={{ color: '#475569' }}>
                        <Icon className="w-3.5 h-3.5" style={{ color: item.color }} />
                        {item.label}
                      </span>
                      <span className="text-sm font-bold mono" style={{ color: item.color }}>
                        {item.value.toLocaleString()}
                      </span>
                    </div>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: `${pct}%`,
                          background: item.color,
                          boxShadow: `0 0 8px ${item.color}60`,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div
        className="rounded-xl p-5"
        style={{ background: 'rgba(0,212,255,0.03)', border: '1px solid rgba(0,212,255,0.1)' }}
      >
        <div className="flex items-center gap-3 mb-3">
          <TrendingUp className="w-4 h-4" style={{ color: '#00D4FF' }} />
          <span className="text-sm font-semibold" style={{ color: '#94A3B8' }}>Platform Capabilities</span>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { icon: Satellite, label: 'WebODM Integration', desc: 'Real-time photogrammetry processing', color: '#00D4FF' },
            { icon: MapPin, label: 'Precision Mapping', desc: 'GPS-accurate boundary drawing', color: '#34D399' },
{ icon: FileText, label: 'PDF Reports', desc: 'Survey return documentation', color: '#FB923C' },
          ].map(cap => {
            const Icon = cap.icon;
            return (
              <div key={cap.label} className="flex items-start gap-3">
                <div
                  className="w-8 h-8 flex items-center justify-center rounded-lg flex-shrink-0 mt-0.5"
                  style={{ background: `${cap.color}10`, border: `1px solid ${cap.color}20` }}
                >
                  <Icon className="w-4 h-4" style={{ color: cap.color }} />
                </div>
                <div>
                  <p className="text-xs font-semibold" style={{ color: '#94A3B8' }}>{cap.label}</p>
                  <p className="text-xs mt-0.5" style={{ color: '#334155' }}>{cap.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
