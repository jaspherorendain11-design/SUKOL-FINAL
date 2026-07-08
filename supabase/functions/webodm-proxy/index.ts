import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const WO_BASE_HEADERS: Record<string, string> = {
  "ngrok-skip-browser-warning": "1",
  "User-Agent": "SUKOL-Proxy/1.0",
};

async function getWebODMJWT(base: string, username: string, password: string): Promise<string> {
  console.log(`[webodm-proxy] getWebODMJWT — POST ${base}/api/token-auth/`);
  const resp = await fetch(`${base}/api/token-auth/`, {
    method: "POST",
    headers: { ...WO_BASE_HEADERS, "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`WebODM login failed (HTTP ${resp.status}): ${text.slice(0, 150)}`);
  }
  const json = await resp.json() as { token?: string };
  if (!json.token) throw new Error("WebODM /api/token-auth/ returned no token");
  return json.token;
}

async function resolveODMAuthHeader(
  base: string,
  authMethod: string,
  opts: {
    webodm_jwt_token?: string;
    webodm_username?: string;
    webodm_password?: string;
    webodm_api_token?: string;
    webodm_token?: string;
    env_token?: string;
  }
): Promise<string | null> {
  const method =
    authMethod === "basic" ? "jwt"
    : authMethod === "token" ? "api_token"
    : authMethod;

  if (method === "jwt") {
    if (opts.webodm_jwt_token) {
      console.log("[webodm-proxy] using pre-provided JWT token");
      return `JWT ${opts.webodm_jwt_token}`;
    }
    if (opts.webodm_username && opts.webodm_password) {
      const jwt = await getWebODMJWT(base, opts.webodm_username, opts.webodm_password);
      return `JWT ${jwt}`;
    }
    if (opts.env_token) {
      if (opts.env_token.includes(":")) {
        const [u, ...pParts] = opts.env_token.split(":");
        const jwt = await getWebODMJWT(base, u, pParts.join(":"));
        return `JWT ${jwt}`;
      }
      return `JWT ${opts.env_token}`;
    }
    throw new Error("JWT auth requires username + password in Settings › WebODM Config.");
  }

  if (method === "api_token") {
    const token = opts.webodm_api_token || opts.webodm_token || opts.env_token;
    if (!token) throw new Error("API token auth requires webodm_api_token in Settings › WebODM Config.");
    return `Token ${token}`;
  }

  return null;
}

function odmHeaders(authHeader: string | null): Record<string, string> {
  const h: Record<string, string> = { ...WO_BASE_HEADERS };
  if (authHeader) h["Authorization"] = authHeader;
  return h;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const envWebODMToken = Deno.env.get("WEBODM_TOKEN") ?? Deno.env.get("WEBODM_URL");

  // Admin client — bypasses all RLS; used for storage uploads and DB writes
  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const respond = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) {
    return respond({ ok: false, error: "Missing Authorization header." }, 401);
  }

  const supabaseToken = authHeader.slice(7).trim();
  let userId: string | null = null;
  try {
    const payload = JSON.parse(atob(supabaseToken.split(".")[1]));
    userId = payload.sub ?? null;
  } catch { /* ignore */ }
  if (!userId) return respond({ ok: false, error: "Could not parse user ID from token." }, 401);

  try {
    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.includes("application/json")) {
      return respond({ ok: false, error: "Content-Type must be application/json." }, 400);
    }

    let body: Record<string, unknown>;
    try { body = await req.json(); }
    catch { return respond({ ok: false, error: "Request body is not valid JSON." }, 400); }

    const {
      webodm_url,
      auth_method = "jwt",
      webodm_jwt_token,
      webodm_api_token,
      webodm_token,
      webodm_username,
      webodm_password,
      path,
      method = "GET",
      payload,
      mode,
      image_urls,
      task_name,
      node_id,
      odm_project_id,
      task_options,
      odm_task_id,
      job_id,
      project_id,
    } = body as {
      webodm_url?: string;
      auth_method?: string;
      webodm_jwt_token?: string;
      webodm_api_token?: string;
      webodm_token?: string;
      webodm_username?: string;
      webodm_password?: string;
      path?: string;
      method?: string;
      payload?: unknown;
      mode?: string;
      image_urls?: string[];
      task_name?: string;
      node_id?: number;
      odm_project_id?: number;
      task_options?: unknown[];
      odm_task_id?: string;
      job_id?: string;
      project_id?: string;
    };

    if (!webodm_url) return respond({ ok: false, error: "webodm_url is required." }, 400);

    const base = String(webodm_url).replace(/\/+$/, "");

    let odmAuth: string | null;
    try {
      odmAuth = await resolveODMAuthHeader(base, String(auth_method), {
        webodm_jwt_token: webodm_jwt_token as string | undefined,
        webodm_username: webodm_username as string | undefined,
        webodm_password: webodm_password as string | undefined,
        webodm_api_token: webodm_api_token as string | undefined,
        webodm_token: webodm_token as string | undefined,
        env_token: envWebODMToken ?? undefined,
      });
    } catch (authErr) {
      const msg = authErr instanceof Error ? authErr.message : String(authErr);
      return respond({ ok: false, status: 401, error: msg, data: null });
    }

    const hdr = odmHeaders(odmAuth);
    const hdrJson = { ...hdr, "Content-Type": "application/json" };

    console.log(`[webodm-proxy] mode=${mode ?? "standard"} path=${path ?? "-"} auth=${odmAuth ? odmAuth.split(" ")[0] : "none"}`);

    // ── CREATE TASK (partial=true, no images yet) ─────────────────────────────
    if (mode === "create_task") {
      if (!odm_project_id) return respond({ ok: false, error: "odm_project_id required." }, 400);

      const fd = new FormData();
      if (task_name) fd.append("name", String(task_name));
      if (node_id != null) fd.append("processing_node", String(node_id));
      fd.append("options", JSON.stringify(task_options ?? []));
      fd.append("partial", "true");

      let r: Response;
      try {
        r = await fetch(`${base}/api/projects/${odm_project_id}/tasks/`, {
          method: "POST", headers: hdr, body: fd,
        });
      } catch (e) {
        return respond({ ok: false, status: 0, error: `Network error: ${e}`, data: null });
      }
      const txt = await r.text();
      console.log(`[webodm-proxy] create_task → ${r.status}: ${txt.slice(0, 300)}`);
      let data: unknown;
      try { data = JSON.parse(txt); } catch { data = txt; }
      return respond({ ok: r.ok, status: r.status, data });
    }

    // ── UPLOAD BATCH to existing partial task ─────────────────────────────────
    if (mode === "upload_batch") {
      if (!odm_project_id || !odm_task_id) {
        return respond({ ok: false, error: "odm_project_id and odm_task_id required." }, 400);
      }
      if (!image_urls || !Array.isArray(image_urls) || image_urls.length === 0) {
        return respond({ ok: false, error: "image_urls required." }, 400);
      }

      const settled = await Promise.allSettled(
        image_urls.map(async (url, i) => {
          const imgR = await fetch(url, { headers: { "User-Agent": "SUKOL-Proxy/1.0" } });
          if (!imgR.ok) throw new Error(`HTTP ${imgR.status} for image ${i + 1}`);
          const blob = await imgR.blob();
          let name = url.split("/").pop()?.split("?")[0] ?? `image-${i}.jpg`;
          name = name.replace(/^\d{10,}-/, "") || `image-${i}.jpg`;
          return { blob, name };
        })
      );

      const fd = new FormData();
      let fetched = 0;
      const errors: string[] = [];
      settled.forEach((r, i) => {
        if (r.status === "fulfilled") { fd.append("images", r.value.blob, r.value.name); fetched++; }
        else errors.push(`img${i + 1}: ${r.reason}`);
      });

      if (fetched === 0) return respond({ ok: false, error: `All images failed: ${errors.join("; ")}`, data: null });

      let r: Response;
      try {
        r = await fetch(`${base}/api/projects/${odm_project_id}/tasks/${odm_task_id}/upload/`, {
          method: "POST", headers: hdr, body: fd,
        });
      } catch (e) {
        return respond({ ok: false, status: 0, error: `Network error uploading batch: ${e}`, data: null });
      }
      const txt = await r.text();
      console.log(`[webodm-proxy] upload_batch (${fetched} imgs) → ${r.status}: ${txt.slice(0, 200)}`);
      let data: unknown;
      try { data = JSON.parse(txt); } catch { data = txt; }
      return respond({ ok: r.ok, status: r.status, data, fetched_count: fetched, errors: errors.length ? errors : undefined });
    }

    // ── COMMIT TASK (partial=false → starts processing) ───────────────────────
    if (mode === "commit_task") {
      if (!odm_project_id || !odm_task_id) {
        return respond({ ok: false, error: "odm_project_id and odm_task_id required." }, 400);
      }

      const taskUrl = `${base}/api/projects/${odm_project_id}/tasks/${odm_task_id}/`;

      let patchR: Response;
      try {
        patchR = await fetch(taskUrl, {
          method: "PATCH",
          headers: hdrJson,
          body: JSON.stringify({ partial: false }),
        });
      } catch (e) {
        return respond({ ok: false, status: 0, error: `Network error committing: ${e}`, data: null });
      }
      const patchTxt = await patchR.text();
      console.log(`[webodm-proxy] commit_task PATCH → ${patchR.status}: ${patchTxt.slice(0, 300)}`);
      let patchData: unknown;
      try { patchData = JSON.parse(patchTxt); } catch { patchData = patchTxt; }

      if (patchR.ok) return respond({ ok: true, status: patchR.status, data: patchData });

      let commitR: Response;
      try {
        commitR = await fetch(`${taskUrl}commit/`, {
          method: "POST", headers: hdrJson, body: "{}",
        });
      } catch (e) {
        return respond({ ok: false, status: 0, error: `Commit fallback network error: ${e}`, data: null });
      }
      const commitTxt = await commitR.text();
      console.log(`[webodm-proxy] commit_task POST /commit/ → ${commitR.status}: ${commitTxt.slice(0, 300)}`);
      let commitData: unknown;
      try { commitData = JSON.parse(commitTxt); } catch { commitData = commitTxt; }

      if (commitR.ok) return respond({ ok: true, status: commitR.status, data: commitData });

      try {
        const getR = await fetch(taskUrl, { method: "GET", headers: hdr });
        const getTxt = await getR.text();
        let getData: unknown;
        try { getData = JSON.parse(getTxt); } catch { getData = getTxt; }
        const s = (getData as { status?: number | { code?: number } })?.status;
        const code = typeof s === "object" ? s?.code : s;
        if (code === 10 || code === 20 || code === 40) {
          console.log(`[webodm-proxy] commit_task — task already active (status code ${code})`);
          return respond({ ok: true, status: 200, data: getData });
        }
      } catch { /* ignore */ }

      return respond({
        ok: false,
        status: patchR.status,
        error: `Commit failed. PATCH ${patchR.status}: ${patchTxt.slice(0, 100)}. POST /commit/ ${commitR.status}: ${commitTxt.slice(0, 100)}`,
        data: patchData,
      });
    }

    // ── SAVE ORTHOMOSAIC — receives blob from browser, uploads via service role ──
    if (mode === "save_orthomosaic") {
      const jobId = body.job_id as string | undefined;
      const projectId = body.project_id as string | undefined;
      const orthomosaicUrl = body.orthomosaic_url as string | undefined;
      const storagePath = body.storage_path as string | undefined;
      const fileSizeBytes = body.file_size_bytes as number | undefined;

      if (!jobId || !projectId || !orthomosaicUrl || !storagePath) {
        return respond({ ok: false, error: "job_id, project_id, orthomosaic_url, storage_path required." }, 400);
      }

      const markFailed = async (msg: string) => {
        await supabaseAdmin.from("processing_jobs").update({
          status: "failed",
          error_message: msg,
          completed_at: new Date().toISOString(),
          current_stage: "FAILED",
        }).eq("id", jobId);
      };

      try {
        await supabaseAdmin.from("processing_outputs").insert({
          processing_job_id: jobId,
          project_id: projectId,
          output_type: "orthomosaic",
          file_path: orthomosaicUrl,
          storage_path: storagePath,
          mime_type: "image/tiff",
          file_size_bytes: fileSizeBytes ?? 0,
        });

        await supabaseAdmin.from("orthomosaics").delete().eq("project_id", projectId);
        await supabaseAdmin.from("orthomosaics").insert({
          project_id: projectId,
          processing_job_id: jobId,
          file_path: orthomosaicUrl,
        });

        await supabaseAdmin.from("processing_jobs").update({
          status: "completed",
          progress: 100,
          orthomosaic_path: orthomosaicUrl,
          completed_at: new Date().toISOString(),
          current_stage: "COMPLETE",
        }).eq("id", jobId);

        return respond({ ok: true, orthomosaic_url: orthomosaicUrl });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        await markFailed(`DB write error: ${msg}`);
        return respond({ ok: false, error: msg });
      }
    }

    // ── FINALIZE JOB — receives file blob from browser, saves via service role ──
    if (mode === "finalize_job") {
      const contentType = req.headers.get("content-type") ?? "";
      if (!contentType.includes("multipart/form-data")) {
        return respond({ ok: false, error: "finalize_job requires multipart/form-data" }, 400);
      }

      let formData: FormData;
      try {
        formData = await req.formData();
      } catch (e) {
        return respond({ ok: false, error: `Failed to parse form data: ${e}` }, 400);
      }

      const jobId = formData.get("job_id") as string | null;
      const projectId = formData.get("project_id") as string | null;
      const file = formData.get("file") as File | null;

      if (!jobId || !projectId || !file) {
        return respond({ ok: false, error: "job_id, project_id, and file required." }, 400);
      }

      const markFailed = async (msg: string) => {
        console.error(`[webodm-proxy] finalize_job FAILED: ${msg}`);
        await supabaseAdmin.from("processing_jobs").update({
          status: "failed",
          error_message: msg,
          completed_at: new Date().toISOString(),
          current_stage: "FAILED",
        }).eq("id", jobId);
      };

      const tifArrayBuffer = await file.arrayBuffer();
      if (tifArrayBuffer.byteLength === 0) {
        await markFailed("Received empty orthophoto file.");
        return respond({ ok: false, error: "Empty file received." });
      }

      const storagePath = `project-${projectId}/orthophoto.tif`;
      console.log(`[webodm-proxy] finalize_job — uploading ${tifArrayBuffer.byteLength} bytes to ${storagePath}`);

      const { error: storageError } = await supabaseAdmin.storage
        .from("orthomosaics")
        .upload(storagePath, tifArrayBuffer, {
          contentType: "image/tiff",
          upsert: true,
        });

      if (storageError) {
        await markFailed(`Storage upload failed: ${storageError.message}`);
        return respond({ ok: false, error: storageError.message });
      }

      const { data: { publicUrl } } = supabaseAdmin.storage
        .from("orthomosaics")
        .getPublicUrl(storagePath);

      await supabaseAdmin.from("processing_outputs").insert({
        processing_job_id: jobId,
        project_id: projectId,
        output_type: "orthomosaic",
        file_path: publicUrl,
        storage_path: storagePath,
        mime_type: "image/tiff",
        file_size_bytes: tifArrayBuffer.byteLength,
      });

      await supabaseAdmin.from("orthomosaics").delete().eq("project_id", projectId);
      await supabaseAdmin.from("orthomosaics").insert({
        project_id: projectId,
        processing_job_id: jobId,
        file_path: publicUrl,
      });

      await supabaseAdmin.from("processing_jobs").update({
        status: "completed",
        progress: 100,
        orthomosaic_path: publicUrl,
        completed_at: new Date().toISOString(),
        current_stage: "COMPLETE",
      }).eq("id", jobId);

      console.log(`[webodm-proxy] finalize_job — complete for job ${jobId}`);
      return respond({ ok: true, orthomosaic_url: publicUrl });
    }

    // ── DOWNLOAD FILE (binary passthrough) ───────────────────────────────────
    if (mode === "download_file") {
      if (!path) return respond({ ok: false, error: "path required for download_file mode." }, 400);

      let r: Response;
      try {
        r = await fetch(`${base}${path}`, { method: "GET", headers: hdr });
      } catch (e) {
        return respond({ ok: false, status: 0, error: `Network error: ${e}`, data: null });
      }

      if (!r.ok) {
        const errText = await r.text();
        return respond({ ok: false, status: r.status, error: `WebODM ${r.status}: ${errText.slice(0, 100)}`, data: null });
      }

      let ct = r.headers.get("content-type") ?? "application/octet-stream";
      if (path.endsWith(".tif") || path.endsWith(".tiff") || path.includes("orthophoto")) ct = "image/tiff";
      else if (path.endsWith(".laz") || path.endsWith(".las")) ct = "application/octet-stream";
      else if (path.endsWith(".png")) ct = "image/png";

      const passHeaders: Record<string, string> = { ...corsHeaders, "Content-Type": ct };
      const disp = r.headers.get("content-disposition");
      if (disp) passHeaders["Content-Disposition"] = disp;

      return new Response(r.body, { status: 200, headers: passHeaders });
    }

    // ── STANDARD JSON PROXY ───────────────────────────────────────────────────
    if (!path) return respond({ ok: false, error: "path is required." }, 400);

    const fetchInit: RequestInit = {
      method: String(method),
      headers: hdrJson,
    };
    if (payload && String(method) !== "GET") fetchInit.body = JSON.stringify(payload);

    let upstream: Response;
    try {
      upstream = await fetch(`${base}${path}`, fetchInit);
    } catch (e) {
      return respond({ ok: false, status: 0, error: `Cannot reach WebODM at ${base}: ${e}`, data: null });
    }

    const text = await upstream.text();
    let data: unknown;
    try { data = JSON.parse(text); } catch { data = text; }

    if (upstream.status === 401 || upstream.status === 403) {
      return respond({
        ok: false,
        status: upstream.status,
        error: `WebODM auth failed (${upstream.status}). Check credentials in Settings. Said: ${text.slice(0, 150)}`,
        data,
      });
    }

    console.log(`[webodm-proxy] ${method} ${path} → ${upstream.status}`);
    return respond({ ok: upstream.ok, status: upstream.status, data });

  } catch (err) {
    console.error("[webodm-proxy] Unhandled error:", err);
    return respond({ ok: false, status: 0, error: err instanceof Error ? err.message : String(err), data: null });
  }
});
