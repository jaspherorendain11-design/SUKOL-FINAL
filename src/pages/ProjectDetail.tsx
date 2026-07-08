import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { Project, Image, Flight, ProcessingOutput } from '../types';
import {
  ArrowLeft, MapPin, Calendar, Image as ImageIcon,
  Play, Download, CheckCircle, XCircle, Loader2, Settings,
  Trash2, RefreshCw, FileText, Layers, Eye, Plane, Upload,
  Mountain, CloudRain, Box, AlertTriangle,
  Wifi, FolderOpen, User, Paperclip,
  HardDrive, Radio, Navigation, Target
} from 'lucide-react';
import UploadImagesModal from '../components/UploadImagesModal';
import OrthomosaicViewer from '../components/OrthomosaicViewer';
import GCPManager from '../components/GCPManager';
import GCPAnnotationInterface from '../components/GCPAnnotationInterface';
import { getWebODMConfig, pollAndFinalizeJob, cancelJob } from '../services/webodm';
import { useWebODMStore } from '../stores/webodmStore';

const isElectron = typeof window !== 'undefined' &&
  window.navigator.userAgent.includes('Electron')

const WEBODM_PREFIX = isElectron
  ? 'http://localhost:5174/webodm-local'
  : '/webodm-local'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

function tokenExpiresAt(token: string): number {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return payload.exp ?? 0;
  } catch {
    return 0;
  }
}

async function getValidAccessToken(): Promise<string> {
  const { data: { session } } = await supabase.auth.getSession();

  if (session?.access_token) {
    const expiresAt = tokenExpiresAt(session.access_token);
    const isFresh = expiresAt > Date.now() / 1000 + 60;
    if (isFresh) return session.access_token;

    const { data: refreshed, error } = await supabase.auth.refreshSession(session);
    if (!error && refreshed.session?.access_token) return refreshed.session.access_token;
    return session.access_token;
  }

  throw new Error('Session expired — please log out and log in again.');
}

interface SignedImage {
  id: string;
  signedUrl: string | null;
  file_path: string | null;
  filename: string | null;
}

interface StartProcessingResult {
  jobId: string;
  odmProjectId: number;
  odmNodeId: number;
  odmAuthValue: string | null;
  odmUrl: string;
  supportedOptions: string[];
  images: SignedImage[];
}

async function initProcessingViaEdgeFunction(projectId: string): Promise<StartProcessingResult> {
  const config = getWebODMConfig();
  if (!config) throw new Error('WebODM is not configured. Go to Settings and enter your WebODM server URL.');

  const accessToken = await getValidAccessToken();

  const resp = await fetch(`${SUPABASE_URL}/functions/v1/start-processing/${projectId}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${accessToken}`,
      'Apikey': SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({
      webodm_url: config.url,
      auth_method: config.authMethod,
      webodm_api_token: config.apiToken || undefined,
      webodm_token: config.apiToken || undefined,
      webodm_username: config.username || undefined,
      webodm_password: config.password || undefined,
    }),
  });

  const result = await resp.json() as {
    success?: boolean;
    data?: {
      job_id: string;
      odm_project_id: number;
      odm_node_id: number;
      odm_auth_value: string | null;
      odm_url: string;
      supported_options: string[];
      images: SignedImage[];
    };
    error?: string;
  };
  if (!resp.ok || !result.success) throw new Error(result.error ?? `Edge function error (${resp.status})`);
  const d = result.data!;
  return {
    jobId: d.job_id,
    odmProjectId: d.odm_project_id,
    odmNodeId: d.odm_node_id,
    odmAuthValue: d.odm_auth_value,
    odmUrl: d.odm_url,
    supportedOptions: d.supported_options,
    images: d.images,
  };
}

const LOW_IMAGE_THRESHOLD = 10;

function buildTaskOptions(imageCount: number, supportedOptions: string[]): Array<{ name: string; value: string }> {
  const base = [
    { name: 'skip-3dmodel',                        value: 'true'  },
    { name: 'fast-orthophoto',                     value: 'true'  },
    { name: 'sm-no-align',                         value: 'true'  },
    { name: 'texturing-skip-global-seam-leveling', value: 'true'  },
    { name: 'skip-report',                         value: 'false' },
    { name: 'dsm',                                 value: 'false' },
    { name: 'dtm',                                 value: 'false' },
    { name: 'pc-ept',                              value: 'false' },
    { name: 'pc-las',                              value: 'false' },
    { name: 'pc-copc',                             value: 'false' },
    { name: 'pc-csv',                              value: 'false' },
    { name: 'ignore-gsd',                          value: 'false' },
  ];
  let tier: 'normal' | 'medium' | 'aggressive' | 'maximum';
  if      (imageCount < 30)  tier = 'normal';
  else if (imageCount < 60)  tier = 'medium';
  else if (imageCount < 100) tier = 'aggressive';
  else                       tier = 'maximum';
  const tierOpts: Record<typeof tier, Array<{ name: string; value: string }>> = {
    normal: [
      { name: 'resize-to',             value: '1800'   },
      { name: 'min-num-features',      value: '6000'   },
      { name: 'matcher-neighbors',     value: '12'     },
      { name: 'depthmap-resolution',   value: '640'    },
      { name: 'pc-quality',            value: 'medium' },
      { name: 'orthophoto-resolution', value: '5'      },
      { name: 'mesh-size',             value: '50000'  },
      { name: 'mesh-octree-depth',     value: '8'      },
      { name: 'max-concurrency',       value: '4'      },
      { name: 'cog',                   value: 'true'   },
    ],
    medium: [
      { name: 'resize-to',             value: '1600'   },
      { name: 'min-num-features',      value: '5000'   },
      { name: 'matcher-neighbors',     value: '10'     },
      { name: 'depthmap-resolution',   value: '512'    },
      { name: 'pc-quality',            value: 'low'    },
      { name: 'orthophoto-resolution', value: '7'      },
      { name: 'mesh-size',             value: '50000'  },
      { name: 'mesh-octree-depth',     value: '8'      },
      { name: 'max-concurrency',       value: '3'      },
      { name: 'cog',                   value: 'true'   },
    ],
    aggressive: [
      { name: 'resize-to',             value: '2048'   },
      { name: 'min-num-features',      value: '4000'   },
      { name: 'matcher-neighbors',     value: '8'      },
      { name: 'depthmap-resolution',   value: '640'    },
      { name: 'pc-quality',            value: 'medium' },
      { name: 'orthophoto-resolution', value: '10'     },
      { name: 'mesh-size',             value: '25000'  },
      { name: 'mesh-octree-depth',     value: '6'      },
      { name: 'max-concurrency',       value: '2'      },
      { name: 'cog',                   value: 'true'   },
    ],
    maximum: [
      { name: 'resize-to',             value: '2048'   },
      { name: 'min-num-features',      value: '3000'   },
      { name: 'matcher-neighbors',     value: '8'      },
      { name: 'depthmap-resolution',   value: '640'    },
      { name: 'pc-quality',            value: 'medium' },
      { name: 'orthophoto-resolution', value: '10'     },
      { name: 'mesh-size',             value: '25000'  },
      { name: 'mesh-octree-depth',     value: '6'      },
      { name: 'max-concurrency',       value: '8'      },
      { name: 'split',                 value: '150'    },
      { name: 'split-overlap',         value: '150'    },
      { name: 'optimize-disk-space',   value: 'true'   },
      { name: 'cog',                   value: 'true'   },
    ],
  };
  const opts = [...base, ...tierOpts[tier]];
  if (supportedOptions.length === 0) return opts;
  const supported = new Set(supportedOptions);
  // Always include fast-orthophoto and skip-3dmodel even if absent from node's
  // supported list — older node versions report incomplete option lists.
  const alwaysInclude = new Set(['fast-orthophoto', 'skip-3dmodel']);
  return opts.filter(o => supported.has(o.name) || alwaysInclude.has(o.name));
}

const BATCH_SIZE = 5;

function buildProxyBase(odmUrl: string, odmAuthValue: string | null): Record<string, unknown> {
  const base: Record<string, unknown> = { webodm_url: odmUrl, auth_method: 'none' };
  if (odmAuthValue) {
    if (odmAuthValue.startsWith('jwt:')) {
      const parts = odmAuthValue.slice(4).split(':');
      base.auth_method = 'jwt';
      base.webodm_username = parts[0];
      base.webodm_password = parts.slice(1).join(':');
    } else {
      const parts = odmAuthValue.split(' ');
      if (parts[0] === 'JWT') { base.auth_method = 'jwt'; base.webodm_jwt_token = parts.slice(1).join(' '); }
      else if (parts[0] === 'Token') { base.auth_method = 'token'; base.webodm_api_token = parts.slice(1).join(' '); }
    }
  }
  return base;
}

function getCsrfToken(): string {
  return document.cookie
    .split(';')
    .map(c => c.trim())
    .find(c => c.startsWith('csrftoken='))
    ?.split('=')[1] ?? '';
}

async function getLocalWebODMToken(body: Record<string, unknown>): Promise<string> {
  const authMethod = body.auth_method as string;
  const username = body.webodm_username as string | undefined;
  const password = body.webodm_password as string | undefined;
  const apiToken = (body.webodm_api_token || body.webodm_token) as string | undefined;
  const jwtToken = body.webodm_jwt_token as string | undefined;

  if (jwtToken) return `JWT ${jwtToken}`;
  if (authMethod === 'jwt' && username && password) {
    const r = await fetch(`${WEBODM_PREFIX}/api/token-auth/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    if (r.ok) {
      const json = await r.json() as { token?: string };
      if (json.token) return `JWT ${json.token}`;
    }
  }
  if ((authMethod === 'token' || authMethod === 'api_token') && apiToken) {
    return `Token ${apiToken}`;
  }
  return '';
}

async function proxyCall(
  accessToken: string,
  body: Record<string, unknown>
): Promise<{ ok: boolean; status?: number; data?: unknown; error?: string; fetched_count?: number }> {
  const webodmUrl = body.webodm_url as string | undefined;
  const isLocal = webodmUrl && (
    webodmUrl.includes('localhost') ||
    webodmUrl.includes('127.0.0.1') ||
    webodmUrl.includes('192.168.')
  );

  if (isLocal) {
    const mode = body.mode as string;
    const auth = await getLocalWebODMToken(body);
    const headers: Record<string, string> = {};
    if (auth) headers['Authorization'] = auth;

    if (mode === 'create_task') {
      const odmProjectId = body.odm_project_id as number;
      const taskName = body.task_name as string;
      const nodeId = body.node_id as number;
      const taskOptions = body.task_options as unknown[];
      const fd = new FormData();
      if (taskName) fd.append('name', taskName);
      if (nodeId != null) fd.append('processing_node', String(nodeId));
      fd.append('options', JSON.stringify(taskOptions ?? []));
      fd.append('partial', 'true');
      await fetch(`${WEBODM_PREFIX}/api/projects/${odmProjectId}/tasks/`, { headers });
      const r = await fetch(`${WEBODM_PREFIX}/api/projects/${odmProjectId}/tasks/`, {
        method: 'POST', headers: { ...headers, 'X-CSRFToken': getCsrfToken() }, body: fd,
      });
      const data = await r.json();
      console.log('[create_task] status:', r.status, 'response:', JSON.stringify(data));
      return { ok: r.ok, status: r.status, data };
    }

    if (mode === 'upload_batch') {
      const odmProjectId = body.odm_project_id as number;
      const odmTaskId = body.odm_task_id as string;
      const imageUrls = body.image_urls as string[];
      const gcpContent = body.gcp_file_content as string | undefined;

      // Get CSRF token first
      await fetch(`${WEBODM_PREFIX}/`, { credentials: 'include' });
      const csrfToken = document.cookie
        .split(';')
        .map(c => c.trim())
        .find(c => c.startsWith('csrftoken='))
        ?.split('=')[1] ?? '';

      const settled = await Promise.allSettled(
        imageUrls.map(async (url, i) => {
          const imgR = await fetch(url);
          if (!imgR.ok) throw new Error(`HTTP ${imgR.status}`);
          const blob = await imgR.blob();
          const name = url.split('?')[0].split('/').pop() ?? `image-${i}.jpg`;
          return { blob, name };
        })
      );
      const fd = new FormData();
      let fetched = 0;
      settled.forEach((r) => {
        if (r.status === 'fulfilled') { fd.append('images', r.value.blob, r.value.name); fetched++; }
      });
      if (fetched === 0) return { ok: false, error: 'All images failed to fetch' };
      if (gcpContent) {
        const gcpFile = new File([gcpContent], 'gcp_list.txt', {
          type: 'text/plain'
        });
        // Upload gcp_list.txt — WebODM auto-detects by filename
        fd.append('images', gcpFile, 'gcp_list.txt');
        console.log('[GCP] Appended gcp_list.txt to first batch');
        console.log('[GCP] Sample GCP line will use UUID-prefixed filenames');
        console.log('[GCP] gcp_list.txt size:', gcpFile.size, 'bytes');
        console.log('[GCP] gcp_list.txt content:', await gcpFile.text());
      }
      const uploadHeaders = { ...headers, 'X-CSRFToken': csrfToken };
      const r = await fetch(`${WEBODM_PREFIX}/api/projects/${odmProjectId}/tasks/${odmTaskId}/upload/`, {
        method: 'POST', headers: uploadHeaders, body: fd,
      });
      const data = await r.json();
      return { ok: r.ok, status: r.status, data, fetched_count: fetched };
    }

    if (mode === 'commit_task') {
      const odmProjectId = body.odm_project_id as number;
      const odmTaskId = body.odm_task_id as string;
      // Get CSRF token first
      await fetch(`${WEBODM_PREFIX}/api/projects/${odmProjectId}/tasks/${odmTaskId}/`, { headers });
      const csrfToken = document.cookie
        .split(';')
        .map(c => c.trim())
        .find(c => c.startsWith('csrftoken='))
        ?.split('=')[1] ?? '';
      const r = await fetch(`${WEBODM_PREFIX}/api/projects/${odmProjectId}/tasks/${odmTaskId}/`, {
        method: 'PATCH',
        headers: { ...headers, 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken },
        body: JSON.stringify({ partial: false }),
      });
      const data = await r.json();
      return { ok: r.ok, status: r.status, data };
    }

    return { ok: false, error: `Unknown mode: ${mode}` };
  }

  // Remote URL — use Edge Function proxy
  const resp = await fetch(`${SUPABASE_URL}/functions/v1/webodm-proxy`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${accessToken}`,
      'Apikey': SUPABASE_ANON_KEY,
    },
    body: JSON.stringify(body),
  });
  return resp.json();
}

async function uploadImagesToWebODM(
  init: StartProcessingResult,
  jobId: string,
  projectId: string,
  onProgress: (pct: number, status: string) => void
): Promise<string> {
  const { odmUrl, odmProjectId, odmAuthValue, supportedOptions, images } = init;
  let odmNodeId = init.odmNodeId;

  const imageUrls = images
    .map(img => img.signedUrl || img.file_path)
    .filter((u): u is string => !!u);

  if (imageUrls.length === 0) throw new Error('No image URLs available for upload.');

  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error('Session expired. Please log in again.');

  const authToken = session.access_token;
  let proxyBase = buildProxyBase(odmUrl, odmAuthValue);
  const taskOptions = buildTaskOptions(images.length, supportedOptions);

  let actualOdmProjectId = odmProjectId;
  let headers: Record<string, string> = {};
  const isLocal = odmUrl.includes('localhost') || odmUrl.includes('127.0.0.1') || odmUrl.includes('192.168.');
  if (isLocal && odmProjectId === 0) {
    let storedConfig = getWebODMConfig();
    if (!storedConfig) {
      await useWebODMStore.getState().loadFromSupabase();
      storedConfig = getWebODMConfig();
    }
    let auth = '';
    if (storedConfig) {
      if (storedConfig.authMethod === 'jwt' && storedConfig.username && storedConfig.password) {
        const r = await fetch(`${WEBODM_PREFIX}/api/token-auth/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: storedConfig.username, password: storedConfig.password }),
        });
        if (r.ok) {
          const json = await r.json() as { token?: string };
          if (json.token) auth = `JWT ${json.token}`;
        }
      } else if (storedConfig.authMethod === 'api_token' && storedConfig.apiToken) {
        auth = `Token ${storedConfig.apiToken}`;
      }
    } else if (odmAuthValue && odmAuthValue.startsWith('jwt:')) {
      const parts = odmAuthValue.slice(4).split(':');
      const r = await fetch(`${WEBODM_PREFIX}/api/token-auth/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: parts[0], password: parts.slice(1).join(':') }),
      });
      if (r.ok) {
        const json = await r.json() as { token?: string };
        if (json.token) auth = `JWT ${json.token}`;
      }
    }
    headers = {};
    if (auth) headers['Authorization'] = auth;
    // Get CSRF token — WebODM requires it for all POST requests
    await fetch(`${WEBODM_PREFIX}/api/projects/`, { headers });
    const projResp = await fetch(`${WEBODM_PREFIX}/api/projects/`, {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
        'X-CSRFToken': getCsrfToken(),
      },
      body: JSON.stringify({ name: `sukol-${jobId.slice(0, 8)}-${Date.now()}` }),
    });
    if (!projResp.ok) throw new Error('Failed to create WebODM project locally');
    const proj = await projResp.json() as { id: number };
    actualOdmProjectId = proj.id;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase.from('processing_jobs') as any).update({ odm_project_id: actualOdmProjectId }).eq('id', jobId);

    // Get actual node ID from local WebODM
    const nodesResp = await fetch(`${WEBODM_PREFIX}/api/processingnodes/?has_available_options=True`, {
      headers: auth ? { 'Authorization': auth } : {},
    });
    if (nodesResp.ok) {
      const nodes = await nodesResp.json() as Array<{ id: number }>;
      if (nodes.length > 0) {
        odmNodeId = nodes[0].id;
      }
    }
  }

  // Fetch GCPs + pixel observations and build proper gcp_list.txt
  let gcpFileContent: string | null = null;
  try {
    const { data: gcpData } = await supabase
      .from('ground_control_points')
      .select('*')
      .eq('project_id', projectId)
      .not('latitude', 'is', null)
      .not('longitude', 'is', null)
      .not('elevation', 'is', null);

    const { data: obsData } = await supabase
      .from('gcp_observations')
      .select('*')
      .eq('project_id', projectId);

    const { data: imgData } = await supabase
      .from('images')
      .select('id, filename, file_path')
      .eq('project_id', projectId);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const gcps = (gcpData as any[]) ?? [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const obs_rows = (obsData as any[]) ?? [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const imgs = (imgData as any[]) ?? [];

    if (gcps.length > 0 && obs_rows.length > 0 && imgs.length > 0) {
      const lines: string[] = ['EPSG:4326'];

      for (const obs of obs_rows) {
        const gcp = gcps.find((g: Record<string, unknown>) => g.id === obs.gcp_id);
        const img = imgs.find((i: Record<string, unknown>) => i.id === obs.image_id);

        if (!gcp || !img) continue;
        if (!gcp.latitude || !gcp.longitude) continue;

        // WebODM stores images with UUID prefix from Supabase path
        // file_path: .../raw/UUID-uav_filename.jpg?token=...
        // WebODM filename: UUID-uav_filename.jpg
        const rawPath = img.file_path ?? img.filename ?? '';
        const fullFilename = rawPath
          .split('?')[0]    // remove ?token=...
          .split('/').pop() // get last path segment
          ?? 'unknown.jpg';
        // fullFilename is now: UUID-uav_20260420_020415_00070.jpg
        const filename = fullFilename;
        console.log('[GCP] Using filename:', filename);
        const lon = parseFloat(String(gcp.longitude)).toFixed(8);
        const lat = parseFloat(String(gcp.latitude)).toFixed(8);
        const elev = parseFloat(String(gcp.elevation ?? 0)).toFixed(3);
        const px = Math.round(Number(obs.pixel_x));
        const py = Math.round(Number(obs.pixel_y));
        const line = `${lon} ${lat} ${elev} ${px} ${py} ${filename} ${gcp.point_id}`;
        console.log('[GCP] line:', line);
        lines.push(line);
      }

      if (lines.length > 1) {
        gcpFileContent = lines.join('\n');
        console.log('[GCP] gcp_list.txt built successfully:');
        console.log('[GCP] GCP count:', gcps.length);
        console.log('[GCP] Observation count:', obs_rows.length);
        console.log('[GCP] File content preview:', lines.slice(0, 4).join('\n'));
        onProgress(9, `Found ${gcps.length} GCPs with ${obs_rows.length} image tags — will use for georeferencing...`);
      }
    } else if (gcpData && gcpData.length > 0) {
      onProgress(9, `Found ${gcpData.length} GCPs but no image tags — tag GCPs in images first for accuracy improvement`);
    }
  } catch (err) {
    console.error('GCP fetch failed:', err);
  }

  if (gcpFileContent) {
    taskOptions.push({ name: 'sm-no-align',       value: 'true' });
    taskOptions.push({ name: 'fast-orthophoto',   value: 'true' });
    console.log('[GCP] GCP file ready — WebODM will auto-detect gcp_list.txt from images folder');
  }

  // Step 1: Create empty partial task
  onProgress(10, 'Creating WebODM task...');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (supabase.from('processing_jobs') as any).update({ progress: 10, current_stage: 'UPLOAD_RECV' }).eq('id', jobId);

  console.log('[OPTIONS] Task options:', JSON.stringify(taskOptions));
  const createResult = await proxyCall(authToken, {
    ...proxyBase,
    mode: 'create_task',
    odm_project_id: actualOdmProjectId,
    node_id: odmNodeId,
    task_name: `task-${jobId.slice(0, 8)}`,
    task_options: taskOptions,
  });

  if (!createResult.ok) {
    throw new Error(createResult.error ?? `Failed to create WebODM task (${createResult.status})`);
  }

  const odmTaskId = (createResult.data as { id?: string } | null)?.id;
  if (!odmTaskId) throw new Error('WebODM task created but returned no task ID');

  // Save task ID immediately so polling can start even if upload is interrupted
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (supabase.from('processing_jobs') as any).update({ odm_task_id: odmTaskId, progress: 15, current_stage: 'UPLOAD_RECV' }).eq('id', jobId);

  // Step 2: Upload images in batches
  const totalBatches = Math.ceil(imageUrls.length / BATCH_SIZE);
  for (let b = 0; b < totalBatches; b++) {
    const batchUrls = imageUrls.slice(b * BATCH_SIZE, (b + 1) * BATCH_SIZE);
    const pct = 15 + Math.round(((b + 1) / totalBatches) * 50);
    onProgress(pct, `Uploading images... (${Math.min((b + 1) * BATCH_SIZE, imageUrls.length)}/${imageUrls.length})`);

    const batchBody: Record<string, unknown> = {
      ...proxyBase,
      mode: 'upload_batch',
      odm_project_id: actualOdmProjectId,
      odm_task_id: odmTaskId,
      image_urls: batchUrls,
    };
    if (b === 0 && gcpFileContent) {
      batchBody.gcp_file_content = gcpFileContent
        .replace(/\r\n/g, '\n')
        .replace(/\r/g, '\n')
        .trim() + '\n';
      console.log('[GCP] Passing gcp_list.txt with first image batch');
      gcpFileContent = null;
    }

    let batchResult = await proxyCall(authToken, batchBody);

    // Retry once on 403 — token may have expired during long upload
    if (!batchResult.ok && batchResult.status === 403) {
      onProgress(pct, `Re-authenticating with WebODM (batch ${b + 1})...`);
      proxyBase = buildProxyBase(odmUrl, odmAuthValue);
      batchResult = await proxyCall(authToken, { ...batchBody, ...proxyBase });
    }

    if (!batchResult.ok) {
      throw new Error(batchResult.error ?? `Batch ${b + 1} upload failed (${batchResult.status})`);
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase.from('processing_jobs') as any).update({ progress: pct }).eq('id', jobId);
  }

  // Step 3: Commit the task to start processing
  onProgress(66, 'Committing task — WebODM is starting...');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (supabase.from('processing_jobs') as any).update({ progress: 66, current_stage: 'PREPROCESS' }).eq('id', jobId);

  const commitResult = await proxyCall(authToken, {
    ...proxyBase,
    mode: 'commit_task',
    odm_project_id: actualOdmProjectId,
    odm_task_id: odmTaskId,
  });

  if (!commitResult.ok) {
    throw new Error(commitResult.error ?? `Failed to commit WebODM task (${commitResult.status})`);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (supabase.from('processing_jobs') as any).update({
    progress: 68,
    current_stage: 'ORTHO_GEN',
  }).eq('id', jobId);   

  onProgress(68, `${imageUrls.length} images submitted — WebODM is processing...`);

  return odmTaskId;
}


interface ProcessingJob {
  id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  progress: number;
  error_message?: string;
  warning_message?: string | null;
  low_image_count?: boolean;
  created_at: string;
  started_at?: string;
  completed_at?: string;
  orthomosaic_path?: string;
  dsm_path?: string | null;
  dtm_path?: string | null;
  pointcloud_path?: string | null;
  ndvi_path?: string | null;
}

const OUTPUT_META: Record<string, { label: string; icon: React.ReactNode; colorClass: string }> = {
  orthomosaic: { label: 'Orthophoto', icon: <Layers className="w-3.5 h-3.5" />, colorClass: 'text-emerald-300 bg-emerald-900/30 border-emerald-700/50 hover:bg-emerald-900/50' },
  dsm: { label: 'DSM', icon: <Mountain className="w-3.5 h-3.5" />, colorClass: 'text-cyan-300 bg-cyan-900/30 border-cyan-700/50 hover:bg-cyan-900/50' },
  dtm: { label: 'DTM', icon: <Mountain className="w-3.5 h-3.5" />, colorClass: 'text-sky-300 bg-sky-900/30 border-sky-700/50 hover:bg-sky-900/50' },
  pointcloud: { label: 'Point Cloud', icon: <Box className="w-3.5 h-3.5" />, colorClass: 'text-slate-300 bg-slate-800/60 border-slate-600/50 hover:bg-slate-800/80' },
  ndvi: { label: 'NDVI', icon: <CloudRain className="w-3.5 h-3.5" />, colorClass: 'text-green-300 bg-green-900/30 border-green-700/50 hover:bg-green-900/50' },
  contours: { label: 'Contours', icon: <Layers className="w-3.5 h-3.5" />, colorClass: 'text-amber-300 bg-amber-900/30 border-amber-700/50 hover:bg-amber-900/50' },
};

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [project, setProject] = useState<Project | null>(null);
  const [images, setImages] = useState<Image[]>([]);
  const [processingJob, setProcessingJob] = useState<ProcessingJob | null>(null);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState('');
  const [processingPct, setProcessingPct] = useState(0);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [uploadMode, setUploadMode] = useState<'manual' | 'drone'>('manual');
  const [uploadFlightId, setUploadFlightId] = useState<string | null>(null);
  const [deletingImage, setDeletingImage] = useState<string | null>(null);
  const [selectedImage, setSelectedImage] = useState<Image | null>(null);
  const [activeTab, setActiveTab] = useState<'images' | 'processing' | 'gcps'>('images');
  const [showOrthomosaicViewer, setShowOrthomosaicViewer] = useState(false);
  const [flights, setFlights] = useState<Flight[]>([]);
  const [processingOutputs, setProcessingOutputs] = useState<ProcessingOutput[]>([]);
  const [gcpCount, setGcpCount] = useState(0);
  const [gcpObsCount, setGcpObsCount] = useState(0);

  const loadProjectData = useCallback(async () => {
    if (!id) return;
    try {
      let { data: projectData, error: projectError } = await supabase
        .from('projects').select('*').eq('id', id).single();
      if (projectError?.code === 'PGRST303') {
        await supabase.auth.refreshSession();
        ({ data: projectData, error: projectError } = await supabase
          .from('projects').select('*').eq('id', id).single());
      }
      if (projectError) throw projectError;

      const { data: locData } = await supabase
        .from('projects_view').select('location_wkt').eq('id', id).maybeSingle();

      let location = null;
      const wkt = locData?.location_wkt ?? null;
      if (wkt) {
        const match = wkt.match(/POINT\(([^ ]+) ([^ ]+)\)/);
        if (match) location = { longitude: parseFloat(match[1]), latitude: parseFloat(match[2]) };
      }
      setProject({ ...projectData, location });

      const { data: imagesData } = await supabase
        .from('images').select('*').eq('project_id', id).order('captured_at', { ascending: false });
      setImages(imagesData || []);

      const { data: flightsData } = await supabase
        .from('flights').select('*').eq('project_id', id).order('flight_date', { ascending: false });
      if (flightsData) {
        const imageCounts = (imagesData || []).reduce<Record<string, number>>((acc, img) => {
          if (img.flight_id) acc[img.flight_id] = (acc[img.flight_id] || 0) + 1;
          return acc;
        }, {});
        setFlights(flightsData.map(f => ({ ...f, image_count: imageCounts[f.id] || 0 })));
      }

      const { data: jobData } = await supabase
        .from('processing_jobs').select('*').eq('project_id', id)
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (jobData) {
        setProcessingJob(jobData);
        const { data: outputsData } = await supabase
          .from('processing_outputs').select('*')
          .eq('project_id', id).eq('processing_job_id', jobData.id)
          .order('created_at', { ascending: true });
        setProcessingOutputs(outputsData || []);
      }

    } catch (error) {
      console.error('Error loading project:', error);
    } finally {
      setLoading(false);
    }
  }, [id]);

  const loadProcessingStatus = useCallback(async () => {
    if (!id) return;
    const jobId = processingJob?.id;
    if (!jobId) return;
    const { data } = await supabase.from('processing_jobs').select('*').eq('id', jobId).single();
    if (!data) return;
    setProcessingJob(data);
    if (data.status === 'completed' || data.status === 'failed') {
      const { data: outputsData } = await supabase
        .from('processing_outputs').select('*')
        .eq('project_id', id).eq('processing_job_id', jobId)
        .order('created_at', { ascending: true });
      setProcessingOutputs(outputsData || []);
    }
  }, [id, processingJob?.id]);

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'processing') setActiveTab('processing');
  }, [searchParams]);

  useEffect(() => {
    if (activeTab !== 'gcps' || !id) return;
    Promise.all([
      supabase.from('ground_control_points').select('id', { count: 'exact' }).eq('project_id', id),
      supabase.from('gcp_observations').select('id', { count: 'exact' }).eq('project_id', id),
    ]).then(([gcpRes, obsRes]) => {
      setGcpCount(gcpRes.count ?? 0);
      setGcpObsCount(obsRes.count ?? 0);
    });
  }, [activeTab, id]);

  useEffect(() => {
    loadProjectData();
  }, [loadProjectData]);

  useEffect(() => {
    if (!processingJob) return;
    const active = processingJob.status === 'pending' || processingJob.status === 'processing';
    if (!active) return;

    const interval = setInterval(() => { loadProcessingStatus(); }, 5000);

    // Auto-resume polling if job was processing when page loaded
    // This handles browser refresh during processing
    const resumePolling = async () => {
      if (!processingJob.id) return;
      const { data: job } = await supabase
        .from('processing_jobs')
        .select('*')
        .eq('id', processingJob.id)
        .maybeSingle();
      
      if (!job || job.status !== 'processing') return;
      if (!job.odm_task_id || !job.odm_project_id) return;

      const config = getWebODMConfig();
      if (!config) return;

      // Resume polling from where it left off
      pollAndFinalizeJob(
        job.id,
        id!,
        job.odm_project_id,
        job.odm_task_id,
        config,
        (pct, status) => {
          setProcessingPct(pct);
          setProcessingStatus(status);
        }
      ).then(() => {
        loadProcessingStatus();
      }).catch((err) => {
        console.error('Resume polling error:', err);
        loadProcessingStatus();
      });
    };

    resumePolling();

    return () => clearInterval(interval);
  }, [processingJob?.id, processingJob?.status, loadProcessingStatus]);

  useEffect(() => {
    if (!id) return;
    const channel = supabase
      .channel(`project-detail-${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'processing_jobs', filter: `project_id=eq.${id}` }, (payload) => {
        const updated = payload.new as ProcessingJob;
        setProcessingJob(updated);
        if (updated.status === 'completed' || updated.status === 'failed') {
          supabase.from('processing_outputs').select('*')
            .eq('project_id', id).eq('processing_job_id', updated.id)
            .order('created_at', { ascending: true })
            .then(({ data }) => { if (data) setProcessingOutputs(data); });
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'processing_outputs', filter: `project_id=eq.${id}` }, () => {
        if (!processingJob?.id) return;
        supabase.from('processing_outputs').select('*')
          .eq('project_id', id).eq('processing_job_id', processingJob.id)
          .order('created_at', { ascending: true })
          .then(({ data }) => { if (data) setProcessingOutputs(data); });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [id, processingJob?.id]);

  const openManualUpload = () => {
    setUploadFlightId(null);
    setUploadMode('manual');
    setShowUploadModal(true);
  };

  const openDroneUpload = () => {
    setUploadFlightId(null);
    setUploadMode('drone');
    setShowUploadModal(true);
  };

  const handleGenerateOrthomosaic = async () => {
    if (!id || !user) return;
    if (processing) return;
    if (processingJob?.status === 'processing' || processingJob?.status === 'pending') {
      alert('A processing job is already running. Cancel it first.');
      return;
    }
    if (images.length === 0) { alert('Please upload images before generating an orthomosaic.'); return; }
    if (images.length < 3) { alert('At least 3 images are required for orthomosaic generation.'); return; }
    const config = getWebODMConfig();
    if (!config) { alert('WebODM is not configured. Go to Settings and enter your WebODM server URL.'); return; }

    setProcessing(true);
    setProcessingStatus('Connecting to WebODM...');
    setProcessingPct(3);
    setActiveTab('processing');

    try {
      const init = await initProcessingViaEdgeFunction(id);
      const { jobId, odmProjectId } = init;

      const { data: newJob } = await supabase.from('processing_jobs').select('*').eq('id', jobId).maybeSingle();
      if (newJob) setProcessingJob(newJob);

      setProcessingStatus('Uploading images...');
      setProcessingPct(10);

      let odmTaskId: string;
      try {
        odmTaskId = await uploadImagesToWebODM(init, jobId, id, (pct, status) => {
          setProcessingPct(pct);
          setProcessingStatus(status);
        });
      } catch (uploadErr) {
        const msg = uploadErr instanceof Error ? uploadErr.message : String(uploadErr);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (supabase.from('processing_jobs') as any).update({
          status: 'failed',
          error_message: msg,
          completed_at: new Date().toISOString(),
          current_stage: 'FAILED',
        }).eq('id', jobId);
        await loadProcessingStatus();
        return;
      }

      setProcessingStatus('Images uploaded — processing started...');
      setProcessingPct(65);

      const { data: updatedJob } = await supabase.from('processing_jobs').select('*').eq('id', jobId).maybeSingle();
      if (updatedJob) setProcessingJob(updatedJob);

      const { data: latestJob } = await supabase
        .from('processing_jobs')
        .select('odm_project_id')
        .eq('id', jobId)
        .maybeSingle();
      const finalOdmProjectId = latestJob?.odm_project_id ?? odmProjectId;

      pollAndFinalizeJob(jobId, id, finalOdmProjectId, odmTaskId, config, (pct, status) => {
        setProcessingPct(pct);
        setProcessingStatus(status);
      }).then(() => {
        loadProcessingStatus();
      }).catch((err) => {
        console.error('Polling error:', err);
        loadProcessingStatus();
      });

    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      alert(`Failed to start processing: ${msg}`);
      console.error('Processing error:', error);
    } finally {
      setProcessing(false);
      setProcessingStatus('');
      setProcessingPct(0);
    }
  };

  const handleCancelJob = async () => {
    if (!processingJob) return;
    try {
      await cancelJob(processingJob.id);
      await loadProcessingStatus();
    } catch (error) {
      console.error('Cancel error:', error);
    }
  };

  const handleDeleteImage = async (image: Image) => {
    if (!confirm(`Delete "${image.filename || 'this image'}"? This cannot be undone.`)) return;
    setDeletingImage(image.id);
    try {
      if (image.storage_path) {
        const pathWithoutBucket = image.storage_path.replace(/^uav-images\//, '');
        await supabase.storage.from('uav-images').remove([pathWithoutBucket]);
      }
      const { error } = await supabase.from('images').delete().eq('id', image.id);
      if (error) throw error;
      setImages(prev => prev.filter(img => img.id !== image.id));
      if (selectedImage?.id === image.id) setSelectedImage(null);
    } catch (error) {
      console.error('Error deleting image:', error);
      alert('Failed to delete image');
    } finally {
      setDeletingImage(null);
    }
  };

  const handleDeleteAllImages = async (sourceFilter: 'manual' | 'drone') => {
    const toDelete = images.filter(img => sourceFilter === 'drone' ? !!img.flight_id : !img.flight_id);
    if (toDelete.length === 0) return;
    if (!confirm(`Delete all ${toDelete.length} ${sourceFilter} images? This cannot be undone.`)) return;
    for (const img of toDelete) {
      if (img.storage_path) {
        const p = img.storage_path.replace(/^uav-images\//, '');
        await supabase.storage.from('uav-images').remove([p]);
      }
      await supabase.from('images').delete().eq('id', img.id);
    }
    setImages(prev => prev.filter(img => !toDelete.find(d => d.id === img.id)));
  };

  const formatDuration = (start: string, end: string) => {
    const ms = new Date(end).getTime() - new Date(start).getTime();
    const mins = Math.floor(ms / 60000);
    const secs = Math.floor((ms % 60000) / 1000);
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full bg-base">
        <div className="flex flex-col items-center gap-4">
          <div className="w-10 h-10 rounded-full border-2 animate-spin" style={{ borderColor: 'rgba(0,212,255,0.2)', borderTopColor: '#00D4FF' }} />
          <p className="text-sm font-medium" style={{ color: '#475569' }}>Loading project...</p>
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="flex items-center justify-center h-full">
        <p style={{ color: '#475569' }}>Project not found</p>
      </div>
    );
  }

  const manualImages = images.filter(img => !img.flight_id);
  const droneImages = images.filter(img => !!img.flight_id);
  const manualSizeMb = manualImages.reduce((s, i) => s + ((i as any).file_size_bytes || 0), 0) / 1024 / 1024;
  const droneSizeMb = droneImages.reduce((s, i) => s + ((i as any).file_size_bytes || 0), 0) / 1024 / 1024;
  const hasActiveJob = processingJob && (processingJob.status === 'pending' || processingJob.status === 'processing');
  const canProcess = !hasActiveJob && !processing;

  const ImageGrid = ({ imgs }: { imgs: Image[] }) => (
    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2 max-h-64 overflow-y-auto">
      {imgs.map(image => (
        <div
          key={image.id}
          className="relative group aspect-square rounded-lg overflow-hidden cursor-pointer transition-all duration-150"
          style={
            selectedImage?.id === image.id
              ? { border: '1px solid rgba(0,212,255,0.6)', boxShadow: '0 0 0 2px rgba(0,212,255,0.2)' }
              : { border: '1px solid rgba(255,255,255,0.1)' }
          }
          onClick={() => setSelectedImage(selectedImage?.id === image.id ? null : image)}
        >
          <img
            src={image.file_path}
            alt={image.filename || 'UAV image'}
            className="w-full h-full object-cover"
            onError={e => {
              const t = e.currentTarget;
              t.style.display = 'none';
              const p = t.parentElement;
              if (p) { p.classList.add('flex', 'items-center', 'justify-center'); p.style.background = 'rgba(255,255,255,0.04)'; }
            }}
          />
          <button
            onClick={e => { e.stopPropagation(); handleDeleteImage(image); }}
            disabled={deletingImage === image.id}
            className="absolute top-1 right-1 p-1 bg-red-600 text-white rounded opacity-0 group-hover:opacity-100 transition hover:bg-red-700 disabled:opacity-50"
          >
            {deletingImage === image.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
          </button>
          {image.latitude && image.longitude && (
            <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/70 to-transparent p-1 opacity-0 group-hover:opacity-100 transition">
              <p className="text-white text-[9px] truncate">{image.latitude.toFixed(3)}, {image.longitude.toFixed(3)}</p>
            </div>
          )}
        </div>
      ))}
    </div>
  );

  const tabs: Array<{ key: typeof activeTab; label: string; icon: React.ReactNode; badge?: string }> = [
    { key: 'images', label: 'Images', icon: <ImageIcon className="w-3.5 h-3.5" />, badge: images.length > 0 ? String(images.length) : undefined },
    { key: 'processing', label: 'Processing', icon: <Layers className="w-3.5 h-3.5" /> },
    { key: 'gcps', label: 'GCPs', icon: <Navigation className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-5 animate-fade-in">
      <button
        onClick={() => navigate('/projects')}
        className="flex items-center gap-1.5 transition-colors text-sm font-medium"
        style={{ color: '#475569' }}
        onMouseEnter={e => (e.currentTarget.style.color = '#E2E8F0')}
        onMouseLeave={e => (e.currentTarget.style.color = '#475569')}
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Projects
      </button>

      <div className="card">
        <div className="flex items-start justify-between mb-4">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-3 mb-1">
              <div className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(0,212,255,0.15)' }}>
                <FolderOpen className="w-5 h-5" style={{ color: '#00D4FF' }} />
              </div>
              <div>
                <h1 className="text-xl font-bold" style={{ color: '#E2E8F0' }}>{project.name}</h1>
                {project.description && <p className="text-sm" style={{ color: '#475569' }}>{project.description}</p>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 ml-4 flex-shrink-0">
            {processingJob?.status === 'completed' && (
              <span className="badge-green">
                <CheckCircle className="w-3 h-3" /> Processed
              </span>
            )}
            {hasActiveJob && (
              <span className="badge-blue">
                <Loader2 className="w-3 h-3 animate-spin" /> Processing
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-4 pt-3 border-t" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
          {project.location && (
            <span className="flex items-center gap-1.5 text-xs" style={{ color: '#475569' }}>
              <MapPin className="w-3.5 h-3.5" style={{ color: '#334155' }} />
              {project.location.latitude.toFixed(5)}, {project.location.longitude.toFixed(5)}
            </span>
          )}
          {(project as any).surveyor_name && (
            <span className="flex items-center gap-1.5 text-xs" style={{ color: '#475569' }}>
              <User className="w-3.5 h-3.5" style={{ color: '#334155' }} />
              {(project as any).surveyor_name}
            </span>
          )}
          {(project as any).flight_date && (
            <span className="flex items-center gap-1.5 text-xs" style={{ color: '#475569' }}>
              <Calendar className="w-3.5 h-3.5" style={{ color: '#334155' }} />
              Flight: {new Date((project as any).flight_date).toLocaleDateString()}
            </span>
          )}
          <span className="flex items-center gap-1.5 text-xs" style={{ color: '#475569' }}>
            <Calendar className="w-3.5 h-3.5" style={{ color: '#334155' }} />
            Created: {new Date(project.created_at).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}
          </span>
          <span className="flex items-center gap-1.5 text-xs" style={{ color: '#475569' }}>
            <ImageIcon className="w-3.5 h-3.5" style={{ color: '#334155' }} />
            {images.length} image{images.length !== 1 ? 's' : ''}
          </span>
          {(project as any).gcp_file_path && (
            <a href={(project as any).gcp_file_path} download className="flex items-center gap-1.5 text-xs transition-colors" style={{ color: '#00D4FF' }}>
              <Paperclip className="w-3.5 h-3.5" /> GCP File
            </a>
          )}
        </div>
      </div>

      <div className="flex gap-1 p-1 rounded-xl w-fit" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)' }}>
        {tabs.map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-all duration-150"
            style={
              activeTab === tab.key
                ? { background: 'rgba(0,212,255,0.12)', color: '#00D4FF', border: '1px solid rgba(0,212,255,0.2)' }
                : { color: '#475569', border: '1px solid transparent' }
            }
          >
            {tab.icon}
            {tab.label}
            {tab.badge && (
              <span
                className="px-1.5 py-0.5 rounded-full text-xs"
                style={
                  activeTab === tab.key
                    ? { background: 'rgba(0,212,255,0.08)', color: '#00D4FF' }
                    : { background: 'rgba(255,255,255,0.06)', color: '#475569' }
                }
              >
                {tab.badge}
              </span>
            )}
            {tab.key === 'processing' && processingJob && (
              <span
                className="px-1.5 py-0.5 rounded-full text-xs"
                style={
                  processingJob.status === 'completed'
                    ? { background: 'rgba(52,211,153,0.1)', color: '#34D399' }
                    : processingJob.status === 'failed'
                    ? { background: 'rgba(248,113,113,0.1)', color: '#F87171' }
                    : { background: 'rgba(0,212,255,0.08)', color: '#00D4FF' }
                }
              >{processingJob.status}</span>
            )}
          </button>
        ))}
      </div>

      {activeTab === 'images' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="card flex items-center gap-4" style={{ borderLeft: '4px solid rgba(0,212,255,0.5)' }}>
              <div className="w-11 h-11 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(0,212,255,0.15)' }}>
                <HardDrive className="w-5 h-5" style={{ color: '#00D4FF' }} />
              </div>
              <div>
                <p className="text-2xl font-bold" style={{ color: '#E2E8F0' }}>{manualImages.length}</p>
                <p className="text-xs" style={{ color: '#475569' }}>Manual uploads{manualSizeMb > 0 ? ` · ${manualSizeMb.toFixed(1)} MB` : ''}</p>
              </div>
            </div>
            <div className="card flex items-center gap-4" style={{ borderLeft: '4px solid rgba(52,211,153,0.5)' }}>
              <div className="w-11 h-11 rounded-lg flex items-center justify-center flex-shrink-0" style={{ background: 'rgba(52,211,153,0.15)' }}>
                <Radio className="w-5 h-5" style={{ color: '#34D399' }} />
              </div>
              <div>
                <p className="text-2xl font-bold" style={{ color: '#E2E8F0' }}>{droneImages.length}</p>
                <p className="text-xs" style={{ color: '#475569' }}>Drone images{droneSizeMb > 0 ? ` · ${droneSizeMb.toFixed(1)} MB` : ''}</p>
              </div>
            </div>
          </div>

          {selectedImage && (
            <div className="card" style={{ background: 'rgba(0,0,0,0.3)' }}>
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <p className="text-sm font-semibold" style={{ color: '#E2E8F0' }}>{selectedImage.filename || 'Image'}</p>
                    <span className={`badge ${selectedImage.source === 'drone' ? 'badge-green' : 'badge-blue'}`}>
                      {selectedImage.source === 'drone' ? 'Drone' : 'Manual'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs" style={{ color: '#475569' }}>
                    {selectedImage.latitude && selectedImage.longitude && (
                      <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{selectedImage.latitude.toFixed(6)}, {selectedImage.longitude.toFixed(6)}</span>
                    )}
                    {selectedImage.altitude && <span>Alt: {selectedImage.altitude.toFixed(1)} m</span>}
                    {selectedImage.captured_at && <span className="flex items-center gap-1"><Calendar className="w-3 h-3" />{new Date(selectedImage.captured_at).toLocaleString()}</span>}
                  </div>
                </div>
                <button onClick={() => setSelectedImage(null)} className="btn-ghost btn-sm text-xs">Close</button>
              </div>
            </div>
          )}

          <div className="card p-0 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
              <div>
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full" style={{ background: '#00D4FF' }} />
                  <h2 className="text-sm font-semibold" style={{ color: '#E2E8F0' }}>Manual Uploads</h2>
                  <span className="badge-slate text-xs">{manualImages.length}</span>
                </div>
                <p className="text-xs mt-0.5 ml-4" style={{ color: '#334155' }}>Drag-and-drop or select images from your device</p>
              </div>
              <div className="flex items-center gap-2">
                {manualImages.length > 0 && (
                  <button onClick={() => handleDeleteAllImages('manual')} className="btn-ghost btn-sm" style={{ color: '#F87171' }}>
                    <Trash2 className="w-3.5 h-3.5" /> Delete All
                  </button>
                )}
                <button onClick={openManualUpload} className="btn-secondary btn-sm">
                  <FolderOpen className="w-3.5 h-3.5" /> Upload Images
                </button>
              </div>
            </div>
            <div className="p-4">
              {manualImages.length === 0 ? (
                <div
                  className="rounded-lg py-8 text-center cursor-pointer transition-all duration-150"
                  style={{ border: '2px dashed rgba(0,212,255,0.2)', background: 'transparent' }}
                  onClick={openManualUpload}
                  onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.border = '2px dashed rgba(0,212,255,0.45)'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.border = '2px dashed rgba(0,212,255,0.2)'; }}
                >
                  <Upload className="w-7 h-7 mx-auto mb-2" style={{ color: '#334155' }} />
                  <p className="text-sm font-medium" style={{ color: '#334155' }}>Click to select and upload images</p>
                  <p className="text-xs mt-0.5" style={{ color: '#334155' }}>JPG, PNG, TIFF — GPS EXIF data auto-extracted</p>
                </div>
              ) : (
                <ImageGrid imgs={manualImages} />
              )}
            </div>
          </div>

          <div className="card p-0 overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
              <div>
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full" style={{ background: '#34D399' }} />
                  <h2 className="text-sm font-semibold" style={{ color: '#E2E8F0' }}>Drone Automatic Upload</h2>
                  <span className="badge-slate text-xs">{droneImages.length}</span>
                </div>
                <p className="text-xs mt-0.5 ml-4" style={{ color: '#334155' }}>Connect to drone or flight controller to receive images</p>
              </div>
              <div className="flex items-center gap-2">
                {droneImages.length > 0 && (
                  <button onClick={() => handleDeleteAllImages('drone')} className="btn-ghost btn-sm" style={{ color: '#F87171' }}>
                    <Trash2 className="w-3.5 h-3.5" /> Delete All
                  </button>
                )}
                <button
                  onClick={openDroneUpload}
                  className="btn btn-sm shadow-sm"
                  style={{ background: 'rgba(52,211,153,0.15)', color: '#34D399', border: '1px solid rgba(52,211,153,0.3)' }}
                >
                  <Wifi className="w-3.5 h-3.5" /> Start Drone Upload
                </button>
              </div>
            </div>
            <div className="p-4">
              {droneImages.length === 0 ? (
                <div
                  className="rounded-lg py-8 text-center cursor-pointer transition-all duration-150"
                  style={{ border: '2px dashed rgba(52,211,153,0.2)', background: 'transparent' }}
                  onClick={openDroneUpload}
                  onMouseEnter={e => { (e.currentTarget as HTMLDivElement).style.border = '2px dashed rgba(52,211,153,0.45)'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLDivElement).style.border = '2px dashed rgba(52,211,153,0.2)'; }}
                >
                  <Radio className="w-7 h-7 mx-auto mb-2" style={{ color: 'rgba(52,211,153,0.4)' }} />
                  <p className="text-sm font-medium" style={{ color: '#34D399' }}>Click to connect to drone API</p>
                  <p className="text-xs mt-0.5" style={{ color: '#334155' }}>Provide drone API endpoint URL to auto-receive images</p>
                </div>
              ) : (
                <>
                  {flights.map(flight => {
                    const fImgs = droneImages.filter(img => img.flight_id === flight.id);
                    if (fImgs.length === 0) return null;
                    return (
                      <div key={flight.id} className="mb-4 last:mb-0">
                        <div className="flex items-center gap-2 mb-2">
                          <Plane className="w-3.5 h-3.5" style={{ color: '#334155' }} />
                          <span className="text-xs font-semibold" style={{ color: '#94A3B8' }}>{flight.name}</span>
                          {flight.flight_date && <span className="text-xs" style={{ color: '#334155' }}>{new Date(flight.flight_date).toLocaleDateString()}</span>}
                          <span className="badge-green text-xs">{fImgs.length} images</span>
                        </div>
                        <ImageGrid imgs={fImgs} />
                      </div>
                    );
                  })}
                  {droneImages.filter(img => !img.flight_id).length > 0 && (
                    <div>
                      <p className="text-xs italic mb-2" style={{ color: '#334155' }}>Unassigned drone images</p>
                      <ImageGrid imgs={droneImages.filter(img => !img.flight_id)} />
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {images.length >= 3 && canProcess && (
            <div className="card flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle className="w-4 h-4" style={{ color: '#34D399' }} />
                <span className="text-sm font-medium" style={{ color: '#94A3B8' }}>{images.length} images ready for processing</span>
              </div>
              <button
                onClick={() => { setActiveTab('processing'); handleGenerateOrthomosaic(); }}
                className="btn btn-sm shadow-sm"
                style={{ background: 'rgba(52,211,153,0.15)', color: '#34D399', border: '1px solid rgba(52,211,153,0.3)' }}
              >
                <Play className="w-3.5 h-3.5" />
                Generate Orthomosaic
              </button>
            </div>
          )}
        </div>
      )}

      {activeTab === 'processing' && (
        <div className="card p-0 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
            <div>
              <h2 className="text-sm font-semibold" style={{ color: '#E2E8F0' }}>Orthomosaic Processing</h2>
              <p className="text-xs mt-0.5" style={{ color: '#475569' }}>Generate orthomosaic from your UAV images</p>
            </div>
            <div className="flex items-center gap-2">
              {!localStorage.getItem('webodm_url') && (
                <button
                  onClick={() => navigate('/settings')}
                  className="btn-secondary btn-sm"
                >
                  <Settings className="w-3.5 h-3.5" /> Configure WebODM
                </button>
              )}
              {canProcess && (
                <button
                  onClick={handleGenerateOrthomosaic}
                  disabled={images.length < 3}
                  className="btn btn-sm shadow-sm disabled:opacity-50"
                  style={{ background: 'rgba(52,211,153,0.15)', color: '#34D399', border: '1px solid rgba(52,211,153,0.3)' }}
                >
                  <Play className="w-3.5 h-3.5" />
                  {processingJob?.status === 'completed' || processingJob?.status === 'failed' ? 'Re-process' : 'Generate Orthomosaic'}
                </button>
              )}
              {processingJob && (
                <button onClick={loadProcessingStatus} className="btn-ghost btn-sm p-2">
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="p-5">
            {processing ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2 font-medium" style={{ color: '#94A3B8' }}>
                    <Loader2 className="w-4 h-4 animate-spin" style={{ color: '#00D4FF' }} />
                    {processingStatus || 'Submitting job...'}
                  </div>
                  <span className="text-sm font-bold" style={{ color: '#00D4FF' }}>{processingPct}%</span>
                </div>
                <div className="progress-track h-2.5">
                  <div className="progress-fill h-full" style={{ width: `${processingPct}%` }} />
                </div>
                <p
                  className="text-xs rounded-lg px-3 py-2"
                  style={{ color: '#34D399', background: 'rgba(52,211,153,0.06)', border: '1px solid rgba(52,211,153,0.15)' }}
                >
                  Processing runs on the server — you can close this tab or log out without interrupting it.
                </p>
              </div>
            ) : processingJob ? (
              <ProcessingJobDetail
                job={processingJob}
                outputs={processingOutputs}
                formatDuration={formatDuration}
                onViewOrthomosaic={() => setShowOrthomosaicViewer(true)}
                onCancel={handleCancelJob}
              />
            ) : (
              <div className="text-center py-12">
                <div className="w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-4" style={{ background: 'rgba(255,255,255,0.04)' }}>
                  <FileText className="w-6 h-6" style={{ color: '#334155' }} />
                </div>
                <h3 className="text-sm font-semibold mb-1" style={{ color: '#94A3B8' }}>No processing jobs yet</h3>
                <p className="text-xs mb-5 max-w-sm mx-auto" style={{ color: '#334155' }}>
                  {images.length === 0 ? 'Upload at least 3 UAV images first' :
                    images.length < 3 ? `Upload ${3 - images.length} more image${3 - images.length !== 1 ? 's' : ''} (minimum 3)` :
                    'Click "Generate Orthomosaic" to start'}
                </p>
                {images.length >= 3 && (
                  <button
                    onClick={handleGenerateOrthomosaic}
                    className="btn btn-sm shadow-sm mx-auto"
                    style={{ background: 'rgba(52,211,153,0.15)', color: '#34D399', border: '1px solid rgba(52,211,153,0.3)' }}
                  >
                    <Play className="w-3.5 h-3.5" /> Generate Orthomosaic
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}


      {activeTab === 'gcps' && (
        <div className="space-y-4">
          <div className="card">
            <GCPManager projectId={id!} />
          </div>
          <div className="card">
            <div className="flex items-center gap-2 mb-3">
              <Target className="w-4 h-4" style={{ color: '#00D4FF' }} />
              <h2 className="text-sm font-semibold" style={{ color: '#E2E8F0' }}>GCP Image Tagger</h2>
              <span className="text-xs" style={{ color: '#475569' }}>— Click on images to tag GCP pixel positions for WebODM</span>
            </div>
            <GCPAnnotationInterface projectId={id!} />
          </div>
          <div className="card flex items-center justify-between">
            <div className="flex items-center gap-2">
              {gcpObsCount > 0 && gcpCount > 0 ? (
                <CheckCircle className="w-4 h-4" style={{ color: '#34D399' }} />
              ) : (
                <AlertTriangle className="w-4 h-4" style={{ color: '#FBBF24' }} />
              )}
              <span className="text-sm font-medium" style={{ color: '#94A3B8' }}>
                {gcpCount > 0 && gcpObsCount > 0
                  ? `${gcpCount} GCPs with ${gcpObsCount} image tags — will be included in next processing job`
                  : gcpCount > 0
                  ? `${gcpCount} GCPs added but no image tags yet — tag GCPs on images above`
                  : 'No GCPs added yet — add GCP coordinates above then tag them on images'}
              </span>
            </div>
          </div>
        </div>
      )}

      {showUploadModal && (
        <UploadImagesModal
          projectId={project.id}
          flightId={uploadFlightId}
          source={uploadMode === 'drone' ? 'drone' : undefined}
          onClose={() => { setShowUploadModal(false); setUploadFlightId(null); }}
          onSuccess={() => { setShowUploadModal(false); setUploadFlightId(null); loadProjectData(); }}
          initialMode={uploadMode}
        />
      )}

      {showOrthomosaicViewer && processingJob?.orthomosaic_path && (
        <OrthomosaicViewer
          url={processingJob.orthomosaic_path}
          projectName={project.name}
          projectLocation={project.location}
          onClose={() => setShowOrthomosaicViewer(false)}
        />
      )}
    </div>
  );
}

function ProcessingJobDetail({
  job, outputs, formatDuration, onViewOrthomosaic, onCancel,
}: {
  job: ProcessingJob;
  outputs: ProcessingOutput[];
  formatDuration: (a: string, b: string) => string;
  onViewOrthomosaic: () => void;
  onCancel?: () => void;
}) {
  const [cancelConfirm, setCancelConfirm] = useState(false);
  const logs: string[] = (job as unknown as { processing_logs?: string[] }).processing_logs ?? [];
  const isActive = job.status === 'pending' || job.status === 'processing';
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {job.status === 'pending' && (
            <>
              <div className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: 'rgba(255,255,255,0.04)' }}>
                <Loader2 className="w-4 h-4 animate-spin" style={{ color: '#475569' }} />
              </div>
              <div>
                <p className="text-sm font-semibold" style={{ color: '#E2E8F0' }}>Queued</p>
                <p className="text-xs" style={{ color: '#475569' }}>Waiting to start</p>
              </div>
            </>
          )}
          {job.status === 'processing' && (
            <>
              <div className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: 'rgba(0,212,255,0.08)' }}>
                <Loader2 className="w-4 h-4 animate-spin" style={{ color: '#00D4FF' }} />
              </div>
              <div>
                <p className="text-sm font-semibold" style={{ color: '#E2E8F0' }}>Processing</p>
                <p className="text-xs" style={{ color: '#475569' }}>{job.progress}% complete</p>
              </div>
            </>
          )}
          {job.status === 'completed' && (
            <>
              <div className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: 'rgba(52,211,153,0.1)' }}>
                <CheckCircle className="w-4 h-4" style={{ color: '#34D399' }} />
              </div>
              <div>
                <p className="text-sm font-semibold" style={{ color: '#E2E8F0' }}>Completed</p>
                {job.started_at && job.completed_at && <p className="text-xs" style={{ color: '#475569' }}>Duration: {formatDuration(job.started_at, job.completed_at)}</p>}
              </div>
            </>
          )}
          {job.status === 'failed' && (
            <>
              <div className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: 'rgba(248,113,113,0.1)' }}>
                <XCircle className="w-4 h-4" style={{ color: '#F87171' }} />
              </div>
              <div>
                <p className="text-sm font-semibold" style={{ color: '#E2E8F0' }}>Failed</p>
                <p className="text-xs" style={{ color: '#475569' }}>Processing did not complete</p>
              </div>
            </>
          )}
        </div>
        <div className="text-right text-xs" style={{ color: '#334155' }}>
          <p>Started {new Date(job.created_at).toLocaleString()}</p>
          {job.completed_at && <p>Finished {new Date(job.completed_at).toLocaleString()}</p>}
        </div>
      </div>

      {(job.status === 'processing' || job.status === 'pending') && (
        <div className="space-y-2">
          <div className="flex justify-between text-xs mb-1.5" style={{ color: '#475569' }}>
            <span>Progress</span>
            <span className="font-bold" style={{ color: '#00D4FF' }}>{job.progress}%</span>
          </div>
          <div className="progress-track h-2.5">
            <div className="progress-fill h-full" style={{ width: `${job.progress}%` }} />
          </div>
          <p
            className="text-xs rounded-lg px-3 py-2"
            style={{ color: '#34D399', background: 'rgba(52,211,153,0.06)', border: '1px solid rgba(52,211,153,0.15)' }}
          >
            Processing runs on the server — you can close this tab or log out without interrupting it.
          </p>
          {isActive && onCancel && (
            <div className="flex justify-end">
              {cancelConfirm ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs" style={{ color: '#475569' }}>Confirm cancel?</span>
                  <button onClick={() => { onCancel(); setCancelConfirm(false); }} className="btn-ghost btn-sm" style={{ color: '#F87171' }}>Yes, cancel</button>
                  <button onClick={() => setCancelConfirm(false)} className="btn-ghost btn-sm">No</button>
                </div>
              ) : (
                <button onClick={() => setCancelConfirm(true)} className="btn-ghost btn-sm" style={{ color: '#F87171' }}>
                  <XCircle className="w-3.5 h-3.5" /> Cancel Job
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {job.warning_message && (
        <div className="p-3 rounded-lg flex gap-2.5" style={{ background: 'rgba(251,191,36,0.06)', border: '1px solid rgba(251,191,36,0.2)' }}>
          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: '#FBBF24' }} />
          <p className="text-xs" style={{ color: '#FBBF24' }}>{job.warning_message}</p>
        </div>
      )}

      {job.status === 'failed' && job.error_message && (
        <div className="p-4 rounded-lg" style={{ background: 'rgba(248,113,113,0.06)', border: '1px solid rgba(248,113,113,0.2)' }}>
          <p className="text-sm font-semibold mb-1" style={{ color: '#F87171' }}>Error Details</p>
          <p className="text-sm whitespace-pre-wrap break-words leading-relaxed" style={{ color: '#F87171' }}>{job.error_message}</p>
        </div>
      )}

      {job.status === 'completed' && job.orthomosaic_path && (
        <div className="space-y-4">
          <div className="p-4 rounded-lg flex items-start justify-between gap-4" style={{ background: 'rgba(52,211,153,0.06)', border: '1px solid rgba(52,211,153,0.15)' }}>
            <div>
              <p className="text-sm font-semibold mb-0.5" style={{ color: '#34D399' }}>Processing Complete</p>
              <p className="text-xs" style={{ color: '#34D399' }}>Orthomosaic and all outputs are ready for download or viewing.</p>
            </div>
            <button
              onClick={onViewOrthomosaic}
              className="btn btn-sm flex-shrink-0"
              style={{ background: 'rgba(52,211,153,0.15)', color: '#34D399', border: '1px solid rgba(52,211,153,0.3)' }}
            >
              <Eye className="w-3.5 h-3.5" /> View Orthomosaic
            </button>
          </div>
          <div>
            <p className="text-sm font-semibold mb-3" style={{ color: '#94A3B8' }}>
              Downloads {outputs.length > 0 ? `(${outputs.length} output${outputs.length !== 1 ? 's' : ''})` : ''}
            </p>
            {outputs.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {outputs.map(output => {
                  const meta = OUTPUT_META[output.output_type] || OUTPUT_META['orthomosaic'];
                  const ext = output.file_path.split('.').pop() || 'bin';
                  return (
                    <a key={output.id} href={output.file_path} download={`${output.output_type}.${ext}`}
                      className={`flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold border transition ${meta.colorClass}`}>
                      {meta.icon} {meta.label} <Download className="w-3 h-3 opacity-60 ml-auto" />
                    </a>
                  );
                })}
              </div>
            ) : (
              <a href={job.orthomosaic_path} download="orthophoto.tif"
                className="btn-primary btn-sm inline-flex">
                <Download className="w-3.5 h-3.5" /> Download Orthophoto (GeoTIFF)
              </a>
            )}
          </div>
        </div>
      )}

      {logs.length > 0 && (
        <details className="mt-2">
          <summary className="text-xs font-medium cursor-pointer transition-colors select-none" style={{ color: '#475569' }}>
            Processing Log ({logs.length} entries)
          </summary>
          <div className="mt-2 max-h-40 overflow-y-auto rounded-lg p-3 space-y-0.5" style={{ background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.08)' }}>
            {logs.map((line, i) => (
              <p key={i} className="text-[10px] font-mono leading-relaxed whitespace-pre-wrap break-words" style={{ color: '#475569' }}>{line}</p>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
