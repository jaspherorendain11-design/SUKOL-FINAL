import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { ProcessingJob, ProcessingOutput, Project } from '../types';
import { cancelJob } from '../services/webodm';
import QualityBanner from '../components/QualityBanner';
import { assessQuality } from '../utils/qualityAssessor';
import {
  Loader2, CheckCircle, XCircle, ExternalLink,
  RefreshCw, Download, Eye, Mountain, Layers, CloudRain, Box,
  AlertTriangle, Ban, ChevronDown, ChevronRight, Image as ImageIcon,
  Radio, HardDrive, Activity, Zap, Timer,
  FolderOpen, Terminal,
} from 'lucide-react';
import OrthomosaicViewer from '../components/OrthomosaicViewer';

type JobWithProject = ProcessingJob & {
  project: Project;
  outputs: ProcessingOutput[];
  manualImageCount: number;
  droneImageCount: number;
  current_stage?: string | null;
  processing_logs?: string[] | null;
};

const OUTPUT_META: Record<string, { label: string; icon: React.ReactNode; color: string }> = {
  orthomosaic: { label: 'Orthomosaic', icon: <Layers className="w-3 h-3" />, color: '#34D399' },
  dsm: { label: 'DSM', icon: <Mountain className="w-3 h-3" />, color: '#00D4FF' },
  dtm: { label: 'DTM', icon: <Mountain className="w-3 h-3" />, color: '#26fffb' },
  pointcloud: { label: 'PointCloud', icon: <Box className="w-3 h-3" />, color: '#475569' },
  ndvi: { label: 'NDVI', icon: <CloudRain className="w-3 h-3" />, color: '#34D399' },
  contours: { label: 'Contours', icon: <Layers className="w-3 h-3" />, color: '#FBBF24' },
};

const PIPELINE_STAGES = [
  { key: 'upload', label: 'UPLOAD_RECV' },
  { key: 'preprocessing', label: 'PREPROCESS' },
  { key: 'orthophoto', label: 'ORTHO_GEN' },
  { key: 'quality', label: 'QC_CHECK' },
  { key: 'complete', label: 'COMPLETE' },
];

const STAGE_MAP: Record<string, number> = {
  UPLOAD_RECV: 1,
  PREPROCESS: 2,
  ORTHO_GEN: 3,
  QC_CHECK: 3,
  COMPLETE: 4,
  FAILED: -1,
};

function getPipelineStage(job: JobWithProject): number {
  if (job.status === 'failed') return -1;
  if (job.status === 'cancelled') return 0;
  if (job.status === 'completed') return 4;
  if (job.current_stage && STAGE_MAP[job.current_stage] !== undefined) {
    return STAGE_MAP[job.current_stage];
  }
  if (job.status === 'pending') return 0;
  if (job.status === 'processing') {
    if (job.progress < 20) return 1;
    if (job.progress < 70) return 2;
    return 3;
  }
  return 0;
}

function formatBytes(bytes: number | null) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDuration(start: string, end: string) {
  const ms = new Date(end).getTime() - new Date(start).getTime();
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  if (mins >= 60) { const hrs = Math.floor(mins / 60); return `${hrs}h ${mins % 60}m`; }
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

function getStatusColor(status: string): string {
  switch (status) {
    case 'pending': return '#475569';
    case 'processing': return '#FBBF24';
    case 'completed': return '#34D399';
    case 'failed': return '#F87171';
    case 'cancelled': return '#334155';
    default: return '#475569';
  }
}

export default function Processing() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [jobs, setJobs] = useState<JobWithProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [viewerJob, setViewerJob] = useState<JobWithProject | null>(null);
  const [cancellingIds, setCancellingIds] = useState<Set<string>>(new Set());
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const loadJobs = useCallback(async () => {
    if (!user) return;
    try {
      const { data: projectsData } = await supabase
        .from('projects_view')
        .select('id, user_id, name, description, created_at, updated_at, location_wkt')
        .eq('user_id', user.id);

      const formattedProjects: Project[] = (projectsData || []).map(p => {
        let location = null;
        const wkt = (p as { location_wkt?: string | null }).location_wkt ?? null;
        if (wkt) {
          const match = wkt.match(/POINT\(([^ ]+) ([^ ]+)\)/);
          if (match) location = { longitude: parseFloat(match[1]), latitude: parseFloat(match[2]) };
        }
        return { ...p, location };
      });

      const projectIds = formattedProjects.map(p => p.id);
      if (projectIds.length > 0) {
        const [jobsRes, outputsRes, imagesRes] = await Promise.all([
          supabase.from('processing_jobs').select('*').in('project_id', projectIds).order('created_at', { ascending: false }),
          supabase.from('processing_outputs').select('*').in('project_id', projectIds).order('created_at', { ascending: true }),
          supabase.from('images').select('project_id, flight_id').in('project_id', projectIds),
        ]);

        const imagesByProject: Record<string, { manual: number; drone: number }> = {};
        (imagesRes.data || []).forEach(img => {
          if (!imagesByProject[img.project_id]) imagesByProject[img.project_id] = { manual: 0, drone: 0 };
          if (img.flight_id) imagesByProject[img.project_id].drone++;
          else imagesByProject[img.project_id].manual++;
        });

        const jobsWithProjects: JobWithProject[] = (jobsRes.data || []).map(j => ({
          ...j,
          project: formattedProjects.find(p => p.id === j.project_id)!,
          outputs: (outputsRes.data || []).filter(o => o.processing_job_id === j.id),
          manualImageCount: imagesByProject[j.project_id]?.manual ?? 0,
          droneImageCount: imagesByProject[j.project_id]?.drone ?? 0,
        }));

        setJobs(jobsWithProjects);
      } else {
        setJobs([]);
      }
    } catch (error) {
      console.error('Error loading jobs:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  useEffect(() => {
    loadJobs();
    const interval = setInterval(loadJobs, 5000);
    return () => clearInterval(interval);
  }, [loadJobs]);

  const handleRefresh = async () => { setRefreshing(true); await loadJobs(); };

  const handleCancel = async (jobId: string) => {
    setCancellingIds(prev => new Set(prev).add(jobId));
    setJobs(prev => prev.map(j =>
      j.id === jobId ? { ...j, status: 'cancelled' as const, completed_at: new Date().toISOString(), error_message: 'Cancelled by user.' } : j
    ));
    try { await cancelJob(jobId); } finally {
      setCancellingIds(prev => { const n = new Set(prev); n.delete(jobId); return n; });
    }
  };

  const toggleExpanded = (id: string) => {
    setExpandedIds(prev => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  };

  const downloadFile = (url: string, filename: string) => {
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
  };

  const activeJobs = jobs.filter(j => j.status === 'pending' || j.status === 'processing');
  const completedJobs = jobs.filter(j => j.status === 'completed');
  const failedJobs = jobs.filter(j => j.status === 'failed');
  const cancelledJobs = jobs.filter(j => j.status === 'cancelled');
  const totalManual = jobs.reduce((s, j) => s + j.manualImageCount, 0);
  const totalDrone = jobs.reduce((s, j) => s + j.droneImageCount, 0);

  const completedWithTiming = completedJobs.filter(j => j.started_at && j.completed_at);
  const avgMs = completedWithTiming.length > 0
    ? completedWithTiming.reduce((s, j) => s + (new Date(j.completed_at!).getTime() - new Date(j.started_at!).getTime()), 0) / completedWithTiming.length
    : 0;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full" style={{ background: '#080C12' }}>
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-t-transparent rounded-full animate-spin" style={{ borderColor: '#00D4FF', borderTopColor: 'transparent' }} />
          <p className="text-[11px] uppercase tracking-widest" style={{ color: '#475569' }}>Loading pipeline...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-5 max-w-7xl mx-auto space-y-5 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Terminal className="w-3.5 h-3.5" style={{ color: '#00D4FF' }} />
            <h1 className="page-title">Processing Pipeline</h1>
          </div>
          <p className="page-subtitle">// Photogrammetry jobs — real-time pipeline monitor</p>
        </div>
        <button onClick={handleRefresh} disabled={refreshing} className="btn-secondary">
          <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
          REFRESH
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <KpiCard label="IN_QUEUE" value={activeJobs.length} color="#FBBF24" />
        <KpiCard label="COMPLETED" value={completedJobs.length} color="#34D399" />
        <KpiCard label="FAILED" value={failedJobs.length} color="#F87171" />
        <KpiCard label="CANCELLED" value={cancelledJobs.length} color="#334155" />
        <div style={{ background: 'rgba(15,23,42,0.9)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '2px', padding: '12px' }}>
          <p className="text-[9px] uppercase tracking-widest mb-2" style={{ color: '#334155' }}>IMAGES</p>
          <div className="flex items-center gap-3">
            <div>
              <p className="text-sm font-semibold font-mono" style={{ color: '#00D4FF' }}>{totalManual}</p>
              <p className="text-[9px] uppercase tracking-widest mt-0.5" style={{ color: '#334155' }}>
                <HardDrive className="w-2.5 h-2.5 inline mr-0.5" />Manual
              </p>
            </div>
            <div className="w-px h-6" style={{ background: 'rgba(255,255,255,0.08)' }} />
            <div>
              <p className="text-sm font-semibold font-mono" style={{ color: '#34D399' }}>{totalDrone}</p>
              <p className="text-[9px] uppercase tracking-widest mt-0.5" style={{ color: '#334155' }}>
                <Radio className="w-2.5 h-2.5 inline mr-0.5" />Drone
              </p>
            </div>
          </div>
        </div>
        <div style={{ background: 'rgba(15,23,42,0.9)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '2px', padding: '12px' }}>
          <p className="text-[9px] uppercase tracking-widest mb-2" style={{ color: '#334155' }}>AVG_DURATION</p>
          <p className="text-sm font-semibold font-mono" style={{ color: '#FBBF24' }}>
            {avgMs > 0 ? formatDuration(new Date(0).toISOString(), new Date(avgMs).toISOString()) : '—'}
          </p>
          <p className="text-[9px] uppercase tracking-widest mt-0.5" style={{ color: '#334155' }}>per job</p>
        </div>
      </div>

      {jobs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-14 text-center"
          style={{ background: 'rgba(15,23,42,0.9)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '2px' }}>
          <div className="w-12 h-12 flex items-center justify-center mb-4"
            style={{ border: '1px solid rgba(255,255,255,0.08)' }}>
            <Activity className="w-5 h-5" style={{ color: '#334155' }} />
          </div>
          <p className="text-xs font-medium uppercase tracking-widest mb-1" style={{ color: '#475569' }}>No processing jobs</p>
          <p className="text-[10px] max-w-xs mx-auto mb-5" style={{ color: '#334155' }}>
            Upload images to a project and start orthomosaic generation. Jobs appear here with real-time tracking.
          </p>
          <button onClick={() => navigate('/projects')} className="btn-primary btn-sm">
            <FolderOpen className="w-3 h-3" /> GO_TO_PROJECTS
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {jobs.map(job => {
            const isExpanded = expandedIds.has(job.id);
            const stageIdx = getPipelineStage(job);
            const statusColor = getStatusColor(job.status);

            return (
              <div key={job.id} style={{ background: 'rgba(15,23,42,0.9)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '2px' }}>
                <div className="p-4">
                  <div className="flex items-start gap-3">
                    <button
                      onClick={() => toggleExpanded(job.id)}
                      className="mt-0.5 flex-shrink-0 transition-colors"
                      style={{ color: '#334155' }}
                      onMouseEnter={e => (e.currentTarget as HTMLButtonElement).style.color = '#00D4FF'}
                      onMouseLeave={e => (e.currentTarget as HTMLButtonElement).style.color = '#334155'}
                    >
                      {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    </button>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2.5 mb-1">
                        <div className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                          style={{ background: statusColor, boxShadow: `0 0 4px ${statusColor}`,
                            animation: job.status === 'processing' ? 'pulse 1s ease-in-out infinite' : 'none' }} />
                        <h3 className="text-xs font-medium truncate" style={{ color: '#E2E8F0' }}>{job.project?.name || 'Unknown'}</h3>
                        <span className="ml-auto flex-shrink-0 text-[10px] font-medium uppercase tracking-widest px-2 py-0.5"
                          style={{ color: statusColor, border: `1px solid ${statusColor}30`, borderRadius: '2px', background: `${statusColor}08` }}>
                          {job.status}
                        </span>
                      </div>
                      <p className="text-[10px] font-mono ml-4" style={{ color: '#334155' }}>
                        JOB:{job.id.slice(0, 8).toUpperCase()} &middot; {new Date(job.created_at).toISOString().replace('T', ' ').split('.')[0]}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 ml-7 flex items-center gap-4 flex-wrap">
                    <span className="flex items-center gap-1 text-[10px] font-mono" style={{ color: '#334155' }}>
                      <HardDrive className="w-2.5 h-2.5" style={{ color: '#00D4FF' }} />
                      <span style={{ color: '#00D4FF' }}>{job.manualImageCount}</span> manual
                    </span>
                    <span className="flex items-center gap-1 text-[10px] font-mono" style={{ color: '#334155' }}>
                      <Radio className="w-2.5 h-2.5" style={{ color: '#34D399' }} />
                      <span style={{ color: '#34D399' }}>{job.droneImageCount}</span> drone
                    </span>
                    <span className="flex items-center gap-1 text-[10px] font-mono" style={{ color: '#334155' }}>
                      <ImageIcon className="w-2.5 h-2.5" />
                      {job.manualImageCount + job.droneImageCount} total
                    </span>
                    <QualityBanner
                      imageCount={job.manualImageCount + job.droneImageCount}
                      compact
                    />
                    {job.started_at && job.completed_at && (
                      <span className="flex items-center gap-1 text-[10px] font-mono" style={{ color: '#334155' }}>
                        <Timer className="w-2.5 h-2.5" />
                        {formatDuration(job.started_at, job.completed_at)}
                      </span>
                    )}
                  </div>

                  {(() => {
                    const totalImages = job.manualImageCount + job.droneImageCount;
                    const qa = assessQuality(totalImages);
                    if (qa.tier === 'LOW' || qa.tier === 'REDUCED') {
                      return (
                        <div className="mt-3 ml-7">
                          <QualityBanner imageCount={totalImages} />
                        </div>
                      );
                    }
                    return null;
                  })()}

                  {job.status !== 'cancelled' && (
                    <div className="mt-3 ml-7">
                      <PipelineStages stageIdx={stageIdx} failed={job.status === 'failed'} />
                    </div>
                  )}

                  {job.status === 'processing' && (
                    <div className="mt-3 ml-7">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[10px] uppercase tracking-widest" style={{ color: '#334155' }}>PROGRESS</span>
                        <span className="text-xs font-semibold font-mono" style={{ color: '#FBBF24' }}>{job.progress}%</span>
                      </div>
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${job.progress}%`, background: '#FBBF24', boxShadow: '0 0 6px rgba(251,191,36,0.6)', height: '3px' }} />
                      </div>
                    </div>
                  )}

                  {job.warning_message && job.status === 'completed' && (
                    <div className="mt-3 ml-7 p-2.5 flex gap-2"
                      style={{ background: 'rgba(255,214,0,0.06)', border: '1px solid rgba(255,214,0,0.2)', borderRadius: '2px' }}>
                      <AlertTriangle className="w-3 h-3 flex-shrink-0 mt-0.5" style={{ color: '#FBBF24' }} />
                      <p className="text-[10px]" style={{ color: '#FBBF24' }}>{job.warning_message}</p>
                    </div>
                  )}
                  {job.error_message && job.status === 'failed' && (
                    <div className="mt-3 ml-7 p-2.5"
                      style={{ background: 'rgba(255,82,82,0.06)', border: '1px solid rgba(255,82,82,0.2)', borderRadius: '2px' }}>
                      <p className="text-[10px] font-medium mb-0.5 uppercase tracking-widest" style={{ color: '#F87171' }}>Error</p>
                      <p className="text-[10px] font-mono break-words" style={{ color: '#F87171' }}>{job.error_message}</p>
                    </div>
                  )}
                </div>

                {isExpanded && (
                  <div className="px-5 py-4 space-y-4" style={{ borderTop: '1px solid rgba(255,255,255,0.08)', background: '#080C12' }}>
                    {job.status === 'completed' && job.outputs.length > 0 && (
                      <div>
                        <p className="text-[10px] uppercase tracking-widest mb-2" style={{ color: '#334155' }}>Available Outputs</p>
                        <div className="flex flex-wrap gap-2">
                          {job.outputs.map(output => {
                            const meta = OUTPUT_META[output.output_type] || OUTPUT_META['orthomosaic'];
                            const ext = output.file_path.split('.').pop() || 'bin';
                            return (
                              <button
                                key={output.id}
                                onClick={() => downloadFile(output.file_path, `${output.output_type}.${ext}`)}
                                className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-widest px-2.5 py-1.5 transition-all duration-150"
                                title={formatBytes(output.file_size_bytes)}
                                style={{ border: `1px solid ${meta.color}30`, color: meta.color, borderRadius: '2px', background: `${meta.color}08` }}
                                onMouseEnter={e => (e.currentTarget as HTMLButtonElement).style.boxShadow = `0 0 8px ${meta.color}30`}
                                onMouseLeave={e => (e.currentTarget as HTMLButtonElement).style.boxShadow = 'none'}
                              >
                                {meta.icon} {meta.label} <Download className="w-2.5 h-2.5 opacity-60" />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-[10px] font-mono">
                      <div>
                        <p className="uppercase tracking-widest mb-1" style={{ color: '#334155' }}>CREATED_AT</p>
                        <p style={{ color: '#475569' }}>{new Date(job.created_at).toISOString().replace('T', ' ').split('.')[0]}</p>
                      </div>
                      {job.started_at && (
                        <div>
                          <p className="uppercase tracking-widest mb-1" style={{ color: '#334155' }}>STARTED_AT</p>
                          <p style={{ color: '#475569' }}>{new Date(job.started_at).toISOString().replace('T', ' ').split('.')[0]}</p>
                        </div>
                      )}
                      {job.completed_at && (
                        <div>
                          <p className="uppercase tracking-widest mb-1" style={{ color: '#334155' }}>COMPLETED_AT</p>
                          <p style={{ color: '#475569' }}>{new Date(job.completed_at).toISOString().replace('T', ' ').split('.')[0]}</p>
                        </div>
                      )}
                      {job.started_at && job.completed_at && (
                        <div>
                          <p className="uppercase tracking-widest mb-1" style={{ color: '#334155' }}>DURATION</p>
                          <p style={{ color: '#00D4FF' }}>{formatDuration(job.started_at, job.completed_at)}</p>
                        </div>
                      )}
                    </div>

                    {job.processing_logs && job.processing_logs.length > 0 && (
                      <div>
                        <p className="text-[10px] uppercase tracking-widest mb-2" style={{ color: '#334155' }}>Processing Log</p>
                        <div className="max-h-40 overflow-y-auto space-y-0.5 p-3 font-mono"
                          style={{ background: '#030712', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '2px' }}>
                          {job.processing_logs.map((line, i) => (
                            <p key={i} className="text-[10px] leading-relaxed break-words"
                              style={{ color: line.includes('ERROR') ? '#F87171' : line.includes('Warning') ? '#FBBF24' : '#475569' }}>
                              {line}
                            </p>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="px-4 py-2.5 flex items-center justify-between flex-wrap gap-2"
                  style={{ borderTop: '1px solid rgba(255,255,255,0.08)', background: 'rgba(15,23,42,0.9)' }}>
                  <button
                    onClick={() => navigate(`/projects/${job.project_id}`)}
                    className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest transition-colors"
                    style={{ color: '#334155' }}
                    onMouseEnter={e => (e.currentTarget as HTMLButtonElement).style.color = '#00D4FF'}
                    onMouseLeave={e => (e.currentTarget as HTMLButtonElement).style.color = '#334155'}
                  >
                    <ExternalLink className="w-3 h-3" /> VIEW_PROJECT
                  </button>
                  <div className="flex items-center gap-3 flex-wrap">
                    {job.orthomosaic_path && job.status === 'completed' && (
                      <>
                        <button
                          onClick={() => setViewerJob(job)}
                          className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest transition-colors"
                          style={{ color: '#34D399' }}
                          onMouseEnter={e => (e.currentTarget as HTMLButtonElement).style.textShadow = '0 0 8px #34D39960'}
                          onMouseLeave={e => (e.currentTarget as HTMLButtonElement).style.textShadow = 'none'}
                        >
                          <Eye className="w-3 h-3" /> VIEW_ORTHO
                        </button>
                        <a
                          href={job.orthomosaic_path}
                          download="orthophoto.tif"
                          className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest transition-colors"
                          style={{ color: '#00D4FF' }}
                        >
                          <Download className="w-3 h-3" /> DOWNLOAD
                        </a>
                      </>
                    )}
                    {(job.status === 'failed' || job.status === 'cancelled') && (
                      <button
                        onClick={() => navigate(`/projects/${job.project_id}?tab=processing`)}
                        className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest transition-colors"
                        style={{ color: '#FBBF24' }}
                      >
                        <RefreshCw className="w-3 h-3" /> RESTART
                      </button>
                    )}
                    <button
                      onClick={() => navigate(`/projects/${job.project_id}`)}
                      className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest transition-colors"
                      style={{ color: '#334155' }}
                      onMouseEnter={e => (e.currentTarget as HTMLButtonElement).style.color = '#475569'}
                      onMouseLeave={e => (e.currentTarget as HTMLButtonElement).style.color = '#334155'}
                    >
                      <ImageIcon className="w-3 h-3" /> MANAGE_IMAGES
                    </button>
                    {(job.status === 'pending' || job.status === 'processing') && (
                      <button
                        onClick={() => handleCancel(job.id)}
                        disabled={cancellingIds.has(job.id)}
                        className="flex items-center gap-1.5 text-[10px] uppercase tracking-widest transition-colors disabled:opacity-40"
                        style={{ color: '#F87171' }}
                      >
                        {cancellingIds.has(job.id) ? <Loader2 className="w-3 h-3 animate-spin" /> : <Ban className="w-3 h-3" />}
                        {cancellingIds.has(job.id) ? 'CANCELLING...' : 'CANCEL'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {viewerJob && viewerJob.orthomosaic_path && (
        <OrthomosaicViewer
          url={viewerJob.orthomosaic_path}
          projectName={viewerJob.project?.name ?? 'Project'}
          projectLocation={null}
          onClose={() => setViewerJob(null)}
        />
      )}
    </div>
  );
}

function KpiCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div style={{ background: 'rgba(15,23,42,0.9)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '2px', padding: '12px' }}>
      <p className="text-[9px] uppercase tracking-widest mb-2" style={{ color: '#334155' }}>{label}</p>
      <p className="text-2xl font-semibold font-mono" style={{ color, textShadow: `0 0 10px ${color}40` }}>{value}</p>
    </div>
  );
}

function PipelineStages({ stageIdx, failed }: { stageIdx: number; failed: boolean }) {
  return (
    <div className="flex items-center gap-0">
      {PIPELINE_STAGES.map((stage, i) => {
        const isDone = !failed && stageIdx > i;
        const isActive = !failed && stageIdx === i;
        const isFailed = failed && i <= 2;

        const color = isFailed ? '#F87171' : isDone ? '#34D399' : isActive ? '#FBBF24' : 'rgba(255,255,255,0.08)';
        const textColor = isFailed ? '#F87171' : isDone ? '#34D399' : isActive ? '#FBBF24' : '#334155';

        return (
          <div key={stage.key} className="flex items-center">
            <div className="flex flex-col items-center">
              <div className="w-5 h-5 flex items-center justify-center transition-all"
                style={{ border: `1px solid ${color}`, borderRadius: '2px', background: isDone || isActive ? `${color}10` : 'transparent',
                  boxShadow: isActive ? `0 0 8px ${color}40` : 'none' }}>
                {isFailed ? <XCircle className="w-2.5 h-2.5" style={{ color }} /> :
                  isDone ? <CheckCircle className="w-2.5 h-2.5" style={{ color }} /> :
                  isActive ? <Zap className="w-2.5 h-2.5" style={{ color }} /> :
                  <div className="w-1.5 h-1.5" style={{ background: 'rgba(255,255,255,0.08)' }} />
                }
              </div>
              <span className="text-[8px] mt-0.5 text-center uppercase tracking-widest leading-tight font-medium" style={{ width: '3.5rem', color: textColor }}>
                {stage.label}
              </span>
            </div>
            {i < PIPELINE_STAGES.length - 1 && (
              <div className="mb-3.5" style={{ width: '1rem', height: '1px', background: !failed && stageIdx > i ? '#34D399' : 'rgba(255,255,255,0.08)', flexShrink: 0 }} />
            )}
          </div>
        );
      })}
    </div>
  );
}
