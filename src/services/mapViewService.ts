import { supabase } from '../lib/supabase';

export interface MapProject {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  location: { latitude: number; longitude: number } | null;
  created_at: string;
  orthophotoUrl: string | null;
}

export interface MapBoundary {
  id: string;
  project_id: string;
  user_id: string;
  name: string;
  coordinates: { lat: number; lng: number }[];
  area_sqm: number;
  area_ha: number;
  perimeter_m: number;
  created_at: string;
  updated_at: string;
}

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;

function parseLocationWkt(wkt: string | null): { latitude: number; longitude: number } | null {
  if (!wkt) return null;
  const match = wkt.match(/POINT\(([^ ]+) ([^ ]+)\)/);
  if (!match) return null;
  return { longitude: parseFloat(match[1]), latitude: parseFloat(match[2]) };
}

/**
 * Resolves a storage_path or file_path to a usable URL.
 * - orthomosaics bucket is PUBLIC → use /object/public/ URL
 * - uav-images bucket is PRIVATE → use /object/public/ only for orthomosaic outputs;
 *   raw image paths stay as stored file_path (signed URL already baked in at upload time)
 */
function resolveOrthophotoUrl(storagePath: string | null, filePath: string | null): string | null {
  if (storagePath && typeof storagePath === 'string' && storagePath.trim() !== '') {
    const normalized = storagePath.startsWith('orthomosaics/')
      ? storagePath
      : `orthomosaics/${storagePath}`;
    const url = `${SUPABASE_URL}/storage/v1/object/public/${normalized}`;
    console.log('resolveOrthophotoUrl via storagePath:', url);
    return url;
  }
  if (
    filePath &&
    typeof filePath === 'string' &&
    (filePath.startsWith('http://') || filePath.startsWith('https://')) &&
    !filePath.startsWith('blob:')
  ) {
    console.log('resolveOrthophotoUrl via filePath:', filePath);
    return filePath;
  }
  if (filePath) {
    console.warn('resolveOrthophotoUrl: BLOCKED invalid URL:', filePath);
  }
  return null;
}

export async function fetchMapProjects(userId: string): Promise<MapProject[]> {
  const { data: projectsData, error } = await supabase
    .from('projects_view')
    .select('id, user_id, name, description, created_at, location_wkt')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw error;

  const projectIds = (projectsData ?? []).map(p => p.id);
  const orthoMap: Record<string, string> = {};

  if (projectIds.length > 0) {
    // Query all three orthophoto sources in parallel
    const [outputsRes, jobsRes, orthomosaicsRes] = await Promise.all([
      supabase
        .from('processing_outputs')
        .select('project_id, file_path, storage_path, created_at')
        .in('project_id', projectIds)
        .eq('output_type', 'orthomosaic')
        .order('created_at', { ascending: false }),
      supabase
        .from('processing_jobs')
        .select('project_id, orthomosaic_path, completed_at')
        .in('project_id', projectIds)
        .eq('status', 'completed')
        .not('orthomosaic_path', 'is', null)
        .order('completed_at', { ascending: false }),
      supabase
        .from('orthomosaics')
        .select('project_id, file_path, created_at')
        .in('project_id', projectIds)
        .order('created_at', { ascending: false }),
    ]);

    // Priority 1: latest completed processing_job orthomosaic_path
    for (const j of jobsRes.data ?? []) {
      if (!orthoMap[j.project_id] && j.orthomosaic_path) {
        const url = resolveOrthophotoUrl(null, j.orthomosaic_path);
        if (url) orthoMap[j.project_id] = url;
      }
    }

    // Priority 2: orthomosaics table (one-per-project, updated on each reprocess)
    for (const o of orthomosaicsRes.data ?? []) {
      if (!orthoMap[o.project_id] && o.file_path) {
        const url = resolveOrthophotoUrl(null, o.file_path);
        if (url) orthoMap[o.project_id] = url;
      }
    }

    // Priority 3: processing_outputs (may have stale rows from old jobs)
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

  return (projectsData ?? []).map(p => ({
    id: p.id,
    user_id: p.user_id,
    name: p.name,
    description: p.description,
    location: parseLocationWkt((p as { location_wkt?: string | null }).location_wkt ?? null),
    created_at: p.created_at,
    orthophotoUrl: orthoMap[p.id] ?? null,
  }));
}

export async function fetchBoundariesForProject(projectId: string): Promise<MapBoundary[]> {
  const { data, error } = await supabase
    .from('survey_boundaries')
    .select('*')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false });

  if (error) throw error;

  return (data ?? []).map(b => ({
    ...b,
    coordinates: Array.isArray(b.coordinates) ? b.coordinates : JSON.parse(b.coordinates as string),
    area_ha: b.area_ha ?? (b.area_sqm / 10000),
    perimeter_m: b.perimeter_m ?? 0,
  }));
}

export async function saveBoundary(
  projectId: string,
  userId: string,
  name: string,
  coordinates: { lat: number; lng: number }[],
  area_sqm: number,
  area_ha: number,
  perimeter_m: number
): Promise<MapBoundary> {
  const { data, error } = await supabase
    .from('survey_boundaries')
    .insert({ project_id: projectId, user_id: userId, name, coordinates, area_sqm, area_ha, perimeter_m })
    .select()
    .single();

  if (error) throw error;

  return {
    ...data,
    coordinates: Array.isArray(data.coordinates) ? data.coordinates : JSON.parse(data.coordinates as string),
    area_ha: data.area_ha ?? (data.area_sqm / 10000),
    perimeter_m: data.perimeter_m ?? 0,
  };
}

export async function updateBoundaryGeometry(
  id: string,
  coordinates: { lat: number; lng: number }[],
  area_sqm: number,
  area_ha: number,
  perimeter_m: number
): Promise<void> {
  const { error } = await supabase
    .from('survey_boundaries')
    .update({ coordinates, area_sqm, area_ha, perimeter_m })
    .eq('id', id);
  if (error) throw error;
}

export async function renameBoundary(id: string, name: string): Promise<void> {
  const { error } = await supabase
    .from('survey_boundaries')
    .update({ name })
    .eq('id', id);
  if (error) throw error;
}

export async function deleteBoundary(id: string): Promise<void> {
  const { error } = await supabase
    .from('survey_boundaries')
    .delete()
    .eq('id', id);
  if (error) throw error;
}

/**
 * Fetch the best available orthophoto URL for a single project.
 * Checks all three sources in priority order.
 */
export async function fetchOrthophotoForProject(projectId: string): Promise<string | null> {
  const [outputsRes, orthomosaicsRes, jobsRes] = await Promise.all([
    supabase
      .from('processing_outputs')
      .select('file_path, storage_path')
      .eq('project_id', projectId)
      .eq('output_type', 'orthomosaic')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('orthomosaics')
      .select('file_path')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('processing_jobs')
      .select('orthomosaic_path')
      .eq('project_id', projectId)
      .eq('status', 'completed')
      .not('orthomosaic_path', 'is', null)
      .order('completed_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (outputsRes.data) {
    const url = resolveOrthophotoUrl(
      (outputsRes.data as { storage_path?: string | null }).storage_path ?? null,
      outputsRes.data.file_path
    );
    if (url) return url;
  }

  if (orthomosaicsRes.data?.file_path) {
    const url = resolveOrthophotoUrl(null, orthomosaicsRes.data.file_path);
    if (url) return url;
  }

  if (jobsRes.data?.orthomosaic_path) {
    const url = resolveOrthophotoUrl(null, jobsRes.data.orthomosaic_path);
    if (url) return url;
  }

  return null;
}
