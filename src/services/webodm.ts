const isElectron = typeof window !== 'undefined' &&
  window.navigator.userAgent.includes('Electron')

const WEBODM_PREFIX = isElectron
  ? 'http://localhost:5174/webodm-local'
  : '/webodm-local'

// Polyfill for geotiff.js browser compatibility
if (typeof (window as Window & { global?: unknown }).global === 'undefined') {
  (window as Window & { global?: unknown }).global = window;
}

import { supabase } from '../lib/supabase';
import { getWebODMConfigFromStore, type WebODMConfig } from '../stores/webodmStore';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export type { WebODMConfig };

export function getWebODMConfig(): WebODMConfig | null {
  const config = getWebODMConfigFromStore();
  if (!config || !config.url) return null;
  return config;
}

function jwtExpiresAt(token: string): number {
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    return payload.exp ?? 0;
  } catch {
    return 0;
  }
}

function isTokenFresh(token: string): boolean {
  return jwtExpiresAt(token) > Date.now() / 1000 + 60;
}

async function getSupabaseBearer(): Promise<string> {
  console.log('[webodm] getSupabaseBearer: checking session');

  const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
  if (!refreshError && refreshed.session?.access_token) {
    console.log('[webodm] getSupabaseBearer: refresh succeeded');
    return refreshed.session.access_token;
  }

  const { data: { session } } = await supabase.auth.getSession();
  if (session?.access_token && isTokenFresh(session.access_token)) {
    console.log('[webodm] getSupabaseBearer: using existing fresh token');
    return session.access_token;
  }

  throw new Error('Session expired — please log out and log in again.');
}

async function getLocalWebODMAuth(config: WebODMConfig): Promise<string> {
  if (config.authMethod === 'jwt' && config.username && config.password) {
    const r = await fetch(`${WEBODM_PREFIX}/api/token-auth/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: config.username, password: config.password }),
    });
    if (r.ok) {
      const json = await r.json() as { token?: string };
      if (json.token) return `JWT ${json.token}`;
    }
  }
  if (config.authMethod === 'api_token' && config.apiToken) {
    return `Token ${config.apiToken}`;
  }
  return '';
}

function buildProxyPayload(config: WebODMConfig) {
  return {
    webodm_url: config.url,
    auth_method: config.authMethod,
    webodm_api_token: config.apiToken || undefined,
    webodm_token: config.apiToken || undefined,
    webodm_username: config.username || undefined,
    webodm_password: config.password || undefined,
  };
}

export function isLocalUrl(url: string): boolean {
  return url.includes('localhost') || url.includes('127.0.0.1') || url.includes('192.168.');
}

function localWebODMLocalPath(path: string) {
  const suffix = path.startsWith('/') ? path : `/${path}`
  return `${WEBODM_PREFIX}${suffix}`
}

async function getLocalWebODMAuthorization(config: WebODMConfig): Promise<string | null> {
  if (config.authMethod === 'jwt' && config.apiToken) return `JWT ${config.apiToken}`;
  if (config.authMethod === 'api_token' && config.apiToken) return `Token ${config.apiToken}`;
  if (config.authMethod === 'jwt' && config.username && config.password) {
    const resp = await fetch(localWebODMLocalPath('/api/token-auth/'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: config.username, password: config.password }),
    });
    if (!resp.ok) {
      throw new Error(`WebODM local auth failed (${resp.status})`);
    }
    const json = await resp.json() as { token?: string };
    if (!json.token) throw new Error('WebODM local auth did not return a token.');
    return `JWT ${json.token}`;
  }
  return null;
}

export async function directRequest(
  config: WebODMConfig,
  path: string,
  method = 'GET',
  payload?: unknown
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const authHeader = await getLocalWebODMAuthorization(config);
  if (authHeader) headers.Authorization = authHeader;

  // Prime CSRF cookie for POST/PATCH/DELETE requests
  if (method !== 'GET') {
    await fetch(`${WEBODM_PREFIX}/`, { credentials: 'include' });
  }
  const csrfToken = document.cookie
    .split(';')
    .map(c => c.trim())
    .find(c => c.startsWith('csrftoken='))
    ?.split('=')[1] ?? '';
  if (csrfToken && method !== 'GET') {
    headers['X-CSRFToken'] = csrfToken;
  }
  const resp = await fetch(localWebODMLocalPath(path), {
    method,
    headers,
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
    credentials: 'include',
  });

  const contentType = resp.headers.get('content-type') ?? '';
  let data: unknown = null;
  if (contentType.includes('application/json')) {
    data = await resp.json();
  } else if (resp.status !== 204) {
    data = await resp.text();
  }

  return { ok: resp.ok, status: resp.status, data };
}

export async function directBinaryDownload(
  config: WebODMConfig,
  path: string,
  forceMime?: string
): Promise<Blob> {
  const headers: Record<string, string> = {};
  const authHeader = await getLocalWebODMAuthorization(config);
  if (authHeader) headers.Authorization = authHeader;

  const resp = await fetch(localWebODMLocalPath(path), {
    method: 'GET',
    headers,
  });

  if (!resp.ok) {
    let errorMessage = `Binary download failed (${resp.status})`;
    try {
      const errJson = await resp.json() as { error?: string; detail?: string };
      errorMessage = errJson.error ?? errJson.detail ?? errorMessage;
    } catch {
      const text = await resp.text();
      if (text) errorMessage = text;
    }
    throw new Error(errorMessage);
  }

  const respContentType = resp.headers.get('content-type') ?? '';
  if (respContentType.includes('application/json')) {
    const text = await resp.text();
    let parsed: { error?: string; detail?: string } = {};
    try { parsed = JSON.parse(text); } catch { /* ignore */ }
    throw new Error(parsed.error ?? parsed.detail ?? `WebODM returned JSON instead of binary file for ${path}`);
  }

  const rawBlob = await resp.blob();
  if (rawBlob.size === 0) {
    throw new Error(`WebODM returned empty file for ${path}`);
  }

  const effectiveMime = forceMime ?? (rawBlob.type && !rawBlob.type.includes('application/json') ? rawBlob.type : 'application/octet-stream');
  return new Blob([rawBlob], { type: effectiveMime });
}

async function proxyRequest(
  config: WebODMConfig,
  path: string,
  method = 'GET',
  payload?: unknown
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const bearer = await getSupabaseBearer();

  const resp = await fetch(`${SUPABASE_URL}/functions/v1/webodm-proxy`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${bearer}`,
      'Apikey': SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ ...buildProxyPayload(config), path, method, payload }),
  });

  const result = await resp.json() as { ok: boolean; status: number; data: unknown; error?: string };
  if (!resp.ok) throw new Error(result.error ?? `Edge function HTTP error (${resp.status})`);
  if (result.error && !result.ok) throw new Error(result.error);
  return result;
}

async function proxyBinaryDownload(config: WebODMConfig, path: string, forceMime?: string): Promise<Blob> {
  const isLocalUrl = config.url.includes('localhost') || config.url.includes('127.0.0.1') || config.url.includes('192.168.');
  if (isLocalUrl) {
    const auth = await getLocalWebODMAuth(config);
    const r = await fetch(`${WEBODM_PREFIX}${path}`, {
      headers: auth ? { 'Authorization': auth } : {},
    });
    if (!r.ok) throw new Error(`WebODM download failed: HTTP ${r.status}`);
    const blob = await r.blob();
    if (blob.size === 0) throw new Error('WebODM returned empty file');
    return new Blob([blob], { type: forceMime ?? 'image/tiff' });
  }

  const bearer = await getSupabaseBearer();

  const resp = await fetch(`${SUPABASE_URL}/functions/v1/webodm-proxy`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${bearer}`,
      'Apikey': SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ ...buildProxyPayload(config), mode: 'download_file', path }),
  });

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` })) as { error?: string };
    throw new Error(err.error ?? `Binary download failed (${resp.status})`);
  }

  const respContentType = resp.headers.get('content-type') ?? '';
  console.log(`[proxyBinaryDownload] ${path} → response Content-Type: "${respContentType}"`);

  if (respContentType.includes('application/json')) {
    const text = await resp.text();
    console.error('[proxyBinaryDownload] Got JSON response instead of binary file:', text.slice(0, 500));
    let parsed: { error?: string; detail?: string } = {};
    try { parsed = JSON.parse(text); } catch { /* ignore */ }
    throw new Error(parsed.error ?? parsed.detail ?? `WebODM returned JSON instead of binary file for ${path}`);
  }

  const rawBlob = await resp.blob();
  console.log(`[proxyBinaryDownload] blob size=${rawBlob.size} type="${rawBlob.type}"`);

  if (rawBlob.size === 0) {
    throw new Error(`WebODM returned empty file for ${path}`);
  }

  const effectiveMime = forceMime ?? (rawBlob.type && !rawBlob.type.includes('application/json') ? rawBlob.type : 'application/octet-stream');
  return new Blob([rawBlob], { type: effectiveMime });
}

async function updateJob(jobId: string, updates: Record<string, unknown>) {
  await supabase.from('processing_jobs').update(updates).eq('id', jobId);
}

const LOW_IMAGE_THRESHOLD = 10;

export async function testWebODMConnection(config: WebODMConfig): Promise<{ ok: boolean; message: string }> {
  const isLocal =
    config.url.includes('localhost') ||
    config.url.includes('127.0.0.1') ||
    config.url.includes('192.168.');

  if (isLocal) {
    // Call WebODM directly from browser — no Edge Function needed for local
    try {
      let authHeader: string | null = null;
      const localBase = WEBODM_PREFIX;

      if (config.authMethod === 'jwt' && config.username && config.password) {
        const authResp = await fetch(`${localBase}/api/token-auth/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: config.username,
            password: config.password,
          }),
        });
        if (!authResp.ok) {
          return {
            ok: false,
            message: `WebODM rejected credentials (HTTP ${authResp.status}). Check username/password.`,
          };
        }
        const json = await authResp.json() as { token?: string };
        if (!json.token) {
          return { ok: false, message: 'WebODM did not return a token.' };
        }
        authHeader = `JWT ${json.token}`;
      } else if (config.authMethod === 'api_token' && config.apiToken) {
        authHeader = `Token ${config.apiToken}`;
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (authHeader) headers['Authorization'] = authHeader;

      const resp = await fetch(
        `${localBase}/api/processingnodes/?has_available_options=True`,
        { headers }
      );

      if (resp.ok) {
        const nodes = await resp.json() as unknown[];
        return {
          ok: true,
          message: `Connected. ${nodes.length} processing node(s) available.`,
        };
      }
      return {
        ok: false,
        message: `WebODM returned HTTP ${resp.status}. Check URL and credentials.`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        message: `Could not reach WebODM at ${config.url}. Make sure Docker is running and CORS is enabled. Error: ${msg}`,
      };
    }
  }

  // Remote URL (ngrok/public) — use Edge Function proxy
  try {
    await getSupabaseBearer();
  } catch (sessionErr) {
    const msg = sessionErr instanceof Error ? sessionErr.message : String(sessionErr);
    return { ok: false, message: `Authentication required: ${msg}` };
  }

  try {
    const result = await proxyRequest(config, '/api/processingnodes/?has_available_options=True');
    if (result.ok) {
      const nodes = Array.isArray(result.data) ? result.data : [];
      return { ok: true, message: `Connected. ${nodes.length} processing node(s) available.` };
    }
    if (result.status === 401 || result.status === 403) {
      return {
        ok: false,
        message: `WebODM rejected the credentials (HTTP ${result.status}). Check your username/password or API token in Settings.`,
      };
    }
    return { ok: false, message: `WebODM returned status ${result.status}. Check URL and credentials.` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, message: `Could not reach WebODM: ${msg}` };
  }
}

export async function pollAndFinalizeJob(
  jobId: string,
  projectId: string,
  odmProjectId: number,
  odmTaskId: string,
  config: WebODMConfig,
  onProgress?: (pct: number, status: string) => void
): Promise<void> {
  const isLowImageCount = await (async () => {
    const { data } = await supabase
      .from('processing_jobs')
      .select('low_image_count')
      .eq('id', jobId)
      .maybeSingle();
    return data?.low_image_count ?? false;
  })();

  const useDirect = isLocalUrl(config.url);
  const executeRequest = useDirect ? directRequest : proxyRequest;

  let attempts = 0;
  const maxAttempts = 1440; // 2 hours at 5s intervals
  let taskFailed = false;
  let taskCanceled = false;
  let consecutiveErrors = 0;
  const maxConsecutiveErrors = 6; // 30s of errors → abort

  // Stuck detection: track last progress change
  let lastProgressValue = -1;
  let lastProgressChangeAt = Date.now();
  const stuckTimeoutMs = 60 * 60 * 1000; // 60 minutes

  while (attempts < maxAttempts) {
    const { data: currentJob } = await supabase
      .from('processing_jobs')
      .select('status')
      .eq('id', jobId)
      .maybeSingle();

    if (currentJob?.status === 'cancelled') {
      try {
        await executeRequest(config, `/api/projects/${odmProjectId}/tasks/${odmTaskId}/cancel/`, 'POST');
      } catch { /* best-effort */ }
      return;
    }

    await new Promise((r) => setTimeout(r, 5000));

    let statusResult: { ok: boolean; status: number; data: unknown } | null = null;
    try {
      const isLocalUrl = config.url.includes('localhost') || config.url.includes('127.0.0.1') || config.url.includes('192.168.');
      if (isLocalUrl) {
        const r = await fetch(`${WEBODM_PREFIX}/api/projects/${odmProjectId}/tasks/${odmTaskId}/`, {
          headers: { 'Authorization': await getLocalWebODMAuth(config) },
          credentials: 'include',
        });
        const data = await r.json();
        statusResult = { ok: r.ok, status: r.status, data };
      } else {
        statusResult = await proxyRequest(config, `/api/projects/${odmProjectId}/tasks/${odmTaskId}/`);
      }
    } catch {
      consecutiveErrors++;
      if (consecutiveErrors >= maxConsecutiveErrors) {
        await updateJob(jobId, {
          status: 'failed',
          error_message: 'Lost connection to WebODM after repeated errors. The task may have crashed. Check WebODM logs.',
          completed_at: new Date().toISOString(),
          current_stage: 'FAILED',
        });
        return;
      }
      attempts++;
      continue;
    }

    // 404 = task was deleted or WebODM crashed (OOM)
    if (!statusResult.ok && statusResult.status === 404) {
      await updateJob(jobId, {
        status: 'failed',
        error_message: 'WebODM task crashed or was deleted — likely out of memory. Retry with fewer images or reduce quality settings.',
        completed_at: new Date().toISOString(),
        current_stage: 'FAILED',
      });
      return;
    }

    // Non-404 HTTP error: count as error and continue
    if (!statusResult.ok) {
      consecutiveErrors++;
      if (consecutiveErrors >= maxConsecutiveErrors) {
        await updateJob(jobId, {
          status: 'failed',
          error_message: `WebODM returned repeated errors (HTTP ${statusResult.status}). Task may have crashed.`,
          completed_at: new Date().toISOString(),
          current_stage: 'FAILED',
        });
        return;
      }
      attempts++;
      continue;
    }

    consecutiveErrors = 0;
    const statusData = statusResult.data as { status?: { code?: number } | number; running_progress?: number } | null;
    if (!statusData) { attempts++; continue; }

    const rawCode =
      typeof statusData.status === 'object'
        ? statusData.status?.code
        : statusData.status;

    // Normalize to number — WebODM sometimes returns "40" instead of 40
    const code = rawCode !== undefined && rawCode !== null
      ? Number(rawCode)
      : undefined;

    const rawProgress: number = statusData.running_progress ?? 0;
    // 68% = committed/queued, 87% = WebODM 100% done
    const mappedPct = rawProgress > 0 ? Math.min(68 + Math.round(rawProgress * 19), 87) : 68;

    // Stuck detection: if progress hasn't moved in 10 minutes, fail
    if (rawProgress !== lastProgressValue) {
      lastProgressValue = rawProgress;
      lastProgressChangeAt = Date.now();
    } else if (code !== 40 && Date.now() - lastProgressChangeAt > stuckTimeoutMs) {
      await updateJob(jobId, {
        status: 'failed',
        error_message: 'WebODM task appears stuck — no progress for 10 minutes. It may have run out of memory. Retry with fewer images.',
        completed_at: new Date().toISOString(),
        current_stage: 'FAILED',
      });
      return;
    }

    onProgress?.(mappedPct, `Processing... ${Math.round(rawProgress * 100)}%`);
    await updateJob(jobId, { progress: mappedPct, current_stage: 'ORTHO_GEN' });

    if (code === 40) break;
    if (code === 30) { taskFailed = true; break; }
    if (code === 50) { taskCanceled = true; break; }

    attempts++;
  }

  if (taskCanceled) {
    const { data: currentJob } = await supabase
      .from('processing_jobs').select('status').eq('id', jobId).maybeSingle();
    if (currentJob?.status !== 'cancelled') {
      await updateJob(jobId, {
        status: 'failed',
        error_message: 'WebODM task was canceled externally. Re-process to try again.',
        completed_at: new Date().toISOString(),
        current_stage: 'FAILED',
      });
    }
    return;
  }

  if (attempts >= maxAttempts) {
    await updateJob(jobId, {
      status: 'failed',
      error_message: 'Processing timed out after 1 hour.',
      completed_at: new Date().toISOString(),
      current_stage: 'FAILED',
    });
    return;
  }

  await updateJob(jobId, { progress: 89, current_stage: 'QC_CHECK' });
  onProgress?.(89, taskFailed ? 'Checking for recoverable outputs...' : 'Downloading orthomosaic...');

  const commonCauses = [
    'images must have embedded GPS/EXIF coordinates',
    'adjacent images should overlap by 60–80%',
    'use 20+ images per area for best results',
  ];

  if (taskFailed) {
    let hasOrthophoto = false;
    try {
      const assetsResult = await executeRequest(
        config,
        `/api/projects/${odmProjectId}/tasks/${odmTaskId}/`
      );
      if (assetsResult.ok) {
        const taskData = assetsResult.data as { available_assets?: string[] } | null;
        hasOrthophoto = Array.isArray(taskData?.available_assets) &&
          taskData.available_assets.some((a) => a === 'orthophoto.tif');
      }
    } catch { /* ignore — we'll attempt download anyway */ }

    if (!hasOrthophoto) {
      const msg = `WebODM processing failed — no orthomosaic was generated. Common causes: ${commonCauses.join('; ')}.`;
      await updateJob(jobId, {
        status: 'failed',
        error_message: msg,
        completed_at: new Date().toISOString(),
        current_stage: 'FAILED',
      });
      return;
    }

    onProgress?.(91, 'Partial task completed — recovering orthomosaic...');
  }

  // ── BROWSER downloads orthophoto directly from WebODM ──────────────────
  onProgress?.(93, 'Downloading orthomosaic from WebODM...');
  await updateJob(jobId, { progress: 93, current_stage: 'SAVING' });

  let tifBlob: Blob;
  try {
    tifBlob = await proxyBinaryDownload(
      config,
      `/api/projects/${odmProjectId}/tasks/${odmTaskId}/download/orthophoto.tif`,
      'image/tiff'
    );
  } catch (dlErr) {
    const msg = dlErr instanceof Error ? dlErr.message : String(dlErr);
    await updateJob(jobId, {
      status: 'failed',
      error_message: `Failed to download orthophoto from WebODM: ${msg}`,
      completed_at: new Date().toISOString(),
      current_stage: 'FAILED',
    });
    return;
  }

  // ── BROWSER uploads directly to Supabase Storage ───────────────────────
  onProgress?.(96, 'Uploading orthomosaic to storage...');
  await updateJob(jobId, { progress: 96, current_stage: 'SAVING' });

  const storagePath = `project-${projectId}/orthophoto.tif`;

  const { error: storageError } = await supabase.storage
    .from('orthomosaics')
    .upload(storagePath, tifBlob, {
      contentType: 'image/tiff',
      upsert: true,
    });

  if (storageError) {
    await updateJob(jobId, {
      status: 'failed',
      error_message: `Storage upload failed: ${storageError.message}`,
      completed_at: new Date().toISOString(),
      current_stage: 'FAILED',
    });
    return;
  }

  const { data: { publicUrl } } = supabase.storage
    .from('orthomosaics')
    .getPublicUrl(storagePath);

  // Convert TIFF to PNG using geotiff.js
  try {
    // Ensure global is defined for geotiff.js
    if (typeof (window as Window & { global?: unknown }).global === 'undefined') {
      (window as Window & { global?: unknown }).global = window;
    }

    const geotiff = await import('geotiff');
    const tifArrayBuffer = await tifBlob.arrayBuffer();
    const tiff = await geotiff.fromArrayBuffer(tifArrayBuffer);
    const image = await tiff.getImage();
    const width = image.getWidth();
    const height = image.getHeight();
    const samplesPerPixel = image.getSamplesPerPixel();

    const rasters = await image.readRasters({ interleave: true });
    const data = rasters as unknown as Uint8Array;

    const maxDim = 1024;
    const scale = Math.min(maxDim / width, maxDim / height, 1);
    const outW = Math.max(1, Math.round(width * scale));
    const outH = Math.max(1, Math.round(height * scale));

    const pngCanvas = document.createElement('canvas');
    pngCanvas.width = outW;
    pngCanvas.height = outH;
    const ctx = pngCanvas.getContext('2d')!;
    const imageData = ctx.createImageData(outW, outH);

    for (let y = 0; y < outH; y++) {
      for (let x = 0; x < outW; x++) {
        const srcX = Math.min(Math.floor(x / scale), width - 1);
        const srcY = Math.min(Math.floor(y / scale), height - 1);
        const srcIdx = (srcY * width + srcX) * samplesPerPixel;
        const dstIdx = (y * outW + x) * 4;
        imageData.data[dstIdx]     = data[srcIdx]     ?? 0;
        imageData.data[dstIdx + 1] = data[srcIdx + 1] ?? 0;
        imageData.data[dstIdx + 2] = data[srcIdx + 2] ?? 0;
        imageData.data[dstIdx + 3] = samplesPerPixel === 4
          ? (data[srcIdx + 3] ?? 255)
          : 255;
      }
    }

    ctx.putImageData(imageData, 0, 0);

    const pngDataUrl = pngCanvas.toDataURL('image/png');
    const pngBase64 = pngDataUrl.split(',')[1];
    const pngBytes = Uint8Array.from(atob(pngBase64), c => c.charCodeAt(0));
    const pngBlob = new Blob([pngBytes], { type: 'image/png' });
    const pngStoragePath = `project-${projectId}/orthophoto_preview.png`;

    await supabase.storage
      .from('orthomosaics')
      .upload(pngStoragePath, pngBlob, {
        contentType: 'image/png',
        upsert: true,
      });
    console.log('[PNG] Preview generated:', outW, 'x', outH, 'px');
  } catch (pngErr) {
    console.error('[PNG] Preview generation failed:', pngErr);
  }

  // ── BROWSER writes DB records directly ─────────────────────────────────
  onProgress?.(98, 'Saving orthomosaic record...');
  await updateJob(jobId, { progress: 98, current_stage: 'SAVING' });

  await supabase.from('processing_outputs').insert({
    processing_job_id: jobId,
    project_id: projectId,
    output_type: 'orthomosaic',
    file_path: publicUrl,
    storage_path: storagePath,
    mime_type: 'image/tiff',
    file_size_bytes: tifBlob.size,
  });

  await supabase.from('orthomosaics').delete().eq('project_id', projectId);
  await supabase.from('orthomosaics').insert({
    project_id: projectId,
    processing_job_id: jobId,
    file_path: publicUrl,
  });

  await updateJob(jobId, {
    status: 'completed',
    progress: 100,
    orthomosaic_path: publicUrl,
    completed_at: new Date().toISOString(),
    current_stage: 'COMPLETE',
  });

  const warningNote = taskFailed
    ? 'Orthomosaic recovered from partial processing. 3D reconstruction failed but the 2D orthophoto was produced. For best results use 20+ images with 60–80% overlap and accurate GPS/EXIF data.'
    : isLowImageCount
    ? 'Low number of images detected. Orthomosaic generated — quality may be reduced. For best results, use 20+ images with 60–80% lateral and frontal overlap and accurate GPS/EXIF data.'
    : null;

  if (warningNote) {
    await updateJob(jobId, { warning_message: warningNote });
  }

  onProgress?.(100, warningNote ?? 'Complete!');
}

export async function cancelJob(jobId: string): Promise<void> {
  await supabase
    .from('processing_jobs')
    .update({
      status: 'cancelled',
      completed_at: new Date().toISOString(),
      error_message: 'Cancelled by user.',
    })
    .eq('id', jobId);
}
