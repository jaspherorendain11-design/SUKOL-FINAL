import { supabase } from '../lib/supabase';

export interface GCPPoint {
  id: string;
  point_id: string;
  latitude: number | null;
  longitude: number | null;
  elevation: number | null;
}

export interface GCPObservation {
  gcp_id: string;
  pixel_x: number;
  pixel_y: number;
  image_filename: string;
}

export function buildFullGCPFile(
  gcps: GCPPoint[],
  observations: GCPObservation[]
): string {
  // Full WebODM format with pixel coordinates
  // lon lat elev filename px py gcp_name
  const lines = ['EPSG:4326'];
  for (const gcp of gcps) {
    if (!gcp.latitude || !gcp.longitude) continue;
    const lon = parseFloat(String(gcp.longitude)).toFixed(8);
    const lat = parseFloat(String(gcp.latitude)).toFixed(8);
    const elev = parseFloat(String(gcp.elevation ?? 0)).toFixed(3);
    const gcpObs = observations.filter(o => o.gcp_id === gcp.id);
    for (const obs of gcpObs) {
      const filename = obs.image_filename
        .split('?')[0]
        .split('/').pop()
        ?.replace(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}-/i, '')
        ?? 'unknown.jpg';
      const px = Math.round(obs.pixel_x);
      const py = Math.round(obs.pixel_y);
      lines.push(`${lon} ${lat} ${elev} ${filename} ${px} ${py} ${gcp.point_id}`);
    }
  }
  return lines.join('\n');
}

export function buildReferenceGCPFile(gcps: GCPPoint[]): string {
  // Reference format for POSM GCPi — no pixel coordinates
  // gcp_name lon lat elev
  const lines = ['EPSG:4326'];
  for (const gcp of gcps) {
    if (!gcp.latitude || !gcp.longitude) continue;
    const lon = parseFloat(String(gcp.longitude)).toFixed(8);
    const lat = parseFloat(String(gcp.latitude)).toFixed(8);
    const elev = parseFloat(String(gcp.elevation ?? 0)).toFixed(3);
    lines.push(`${gcp.point_id} ${lon} ${lat} ${elev}`);
  }
  return lines.join('\n');
}

// Compatibility shim for GCPAnnotationInterface — accepts raw image + observation
// records (joined by image_id) and an optional CRS override string.
export function generateGcpListTxt(
  gcps: Array<{ id: string; point_id: string; latitude: number | null; longitude: number | null; elevation: number | null }>,
  images: Array<{ id: string; filename: string | null; file_path: string }>,
  observations: Array<{ gcp_id: string; image_id: string; pixel_x: number; pixel_y: number }>,
  crs = 'EPSG:4326'
): string {
  if (observations.length === 0) {
    throw new Error('No observations to export. Tag at least one GCP in an image first.');
  }

  const lines: string[] = [crs];

  for (const obs of observations) {
    const gcp = gcps.find(g => g.id === obs.gcp_id);
    const image = images.find(i => i.id === obs.image_id);

    if (!gcp || !gcp.latitude || !gcp.longitude || gcp.elevation == null) continue;
    if (!image) continue;

    const rawPath = image.filename ?? image.file_path ?? '';
    const filename = (image.filename
      ? image.filename
      : rawPath.split('?')[0].split('/').pop()
          ?.replace(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}-/i, '')
      ) ?? 'unknown.jpg';

    const lon = parseFloat(String(gcp.longitude)).toFixed(8);
    const lat = parseFloat(String(gcp.latitude)).toFixed(8);
    const elev = parseFloat(String(gcp.elevation)).toFixed(3);
    const px = Math.round(obs.pixel_x);
    const py = Math.round(obs.pixel_y);
    lines.push(`${lon} ${lat} ${elev} ${filename} ${px} ${py} ${gcp.point_id}`);
  }

  if (lines.length === 1) {
    throw new Error('No valid observations to export. Make sure GCPs have complete coordinates (lat, lon, elevation).');
  }

  return lines.join('\n');
}

export async function exportGCPFile(
  projectId: string,
  gcps: GCPPoint[],
  format: 'full' | 'reference' = 'full'
): Promise<void> {
  let content = '';
  let filename = 'gcp_list.txt';

  if (format === 'full') {
    // Fetch observations with image filenames
    const { data: obsData } = await supabase
      .from('gcp_observations')
      .select('gcp_id, pixel_x, pixel_y, image:images(filename, file_path)')
      .eq('project_id', projectId);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const observations: GCPObservation[] = (obsData || []).map((o: any) => ({
      gcp_id: o.gcp_id,
      pixel_x: o.pixel_x,
      pixel_y: o.pixel_y,
      image_filename: o.image?.filename ?? o.image?.file_path ?? 'unknown.jpg',
    }));

    if (observations.length === 0) {
      // No observations — fall back to reference format
      alert('No pixel observations found. Exporting reference format instead.');
      content = buildReferenceGCPFile(gcps);
      filename = 'gcp_reference.txt';
    } else {
      content = buildFullGCPFile(gcps, observations);
      filename = 'gcp_list.txt';
    }
  } else {
    content = buildReferenceGCPFile(gcps);
    filename = 'gcp_reference.txt';
  }

  const blob = new Blob([content], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
