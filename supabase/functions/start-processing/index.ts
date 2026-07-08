import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

function respond(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function ts(): string {
  return new Date().toISOString().replace("T", " ").split(".")[0];
}

async function getWebODMToken(
  base: string,
  authMethod: string,
  opts: { username?: string; password?: string; apiToken?: string }
): Promise<string | null> {
  const method =
    authMethod === "basic" ? "jwt"
    : authMethod === "token" ? "api_token"
    : authMethod;

  if (method === "none") return null;

  if (method === "jwt") {
    if (!opts.username || !opts.password) {
      throw new Error("JWT auth requires username and password");
    }
    const resp = await fetch(`${base}/api/token-auth/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "ngrok-skip-browser-warning": "true",
        "User-Agent": "SUKOL/1.0",
      },
      body: JSON.stringify({ username: opts.username, password: opts.password }),
    });
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`WebODM auth failed (${resp.status}): ${text.slice(0, 200)}`);
    }
    const json = await resp.json() as { token?: string };
    if (!json.token) throw new Error("WebODM did not return a token");
    return `JWT ${json.token}`;
  }

  if (method === "api_token") {
    if (!opts.apiToken) throw new Error("api_token auth requires webodm_api_token");
    return `Token ${opts.apiToken}`;
  }

  throw new Error(`Unknown auth method: ${method}`);
}

function getUserIdFromJWT(token: string): string | null {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    return payload.sub ?? null;
  } catch {
    return null;
  }
}

const LOW_IMAGE_THRESHOLD = 10;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  const authHeader = req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return respond({ error: "Missing or invalid Authorization header" }, 401);
  }
  const token = authHeader.slice(7).trim();
  if (!token) return respond({ error: "Empty bearer token" }, 401);

  const userId = getUserIdFromJWT(token);
  if (!userId) {
    return respond({ error: "Could not parse user ID from token" }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return respond({ error: "Request body must be valid JSON" }, 400);
  }

  const url = new URL(req.url);
  const pathParts = url.pathname.replace(/\/+$/, "").split("/");
  const pathProjectId = pathParts[pathParts.length - 1];
  const projectId = (
    pathProjectId && pathProjectId !== "start-processing"
      ? pathProjectId
      : (body.project_id as string | undefined)
  );

  if (!projectId) return respond({ error: "project_id required" }, 400);

  const odmUrl = (body.webodm_url as string | undefined)?.replace(/\/+$/, "");
  if (!odmUrl) return respond({ error: "webodm_url is required" }, 400);
  const isLocalWebODM = odmUrl.includes('localhost') || odmUrl.includes('127.0.0.1') || odmUrl.includes('192.168.');

  const authMethod = (body.auth_method as string) || "jwt";
  const odmUsername = (body.webodm_username as string | undefined) || undefined;
  const odmPassword = (body.webodm_password as string | undefined) || undefined;
  const odmApiToken =
    (body.webodm_api_token as string | undefined) ||
    (body.webodm_token as string | undefined) ||
    undefined;

  const { data: project, error: projectError } = await adminClient
    .from("projects")
    .select("id, name, user_id")
    .eq("id", projectId)
    .eq("user_id", userId)
    .maybeSingle();

  if (projectError || !project) {
    return respond({ error: "Project not found or access denied" }, 404);
  }

  const { data: activeJob } = await adminClient
    .from("processing_jobs")
    .select("id, status")
    .eq("project_id", projectId)
    .in("status", ["pending", "processing"])
    .maybeSingle();

  if (activeJob) {
    return respond(
      { error: "A processing job is already running. Cancel it before starting a new one." },
      409
    );
  }

  const { data: images, error: imagesError } = await adminClient
    .from("images")
    .select("id, storage_path, file_path, filename")
    .eq("project_id", projectId);

  if (imagesError) return respond({ error: `Failed to fetch images: ${imagesError.message}` }, 500);
  if (!images || images.length < 3) {
    return respond({ error: `At least 3 images required. Found: ${images?.length ?? 0}` }, 400);
  }

  // Generate signed URLs for all images so the frontend can download them directly
  const signedImages: Array<{ id: string; signedUrl: string | null; file_path: string | null; filename: string | null }> = [];
  for (const img of images) {
    let signedUrl: string | null = null;
    if (img.storage_path) {
      const bucket = "uav-images";
      const objectPath = img.storage_path.startsWith(`${bucket}/`)
        ? img.storage_path.slice(bucket.length + 1)
        : img.storage_path;
      const { data } = await adminClient.storage.from(bucket).createSignedUrl(objectPath, 3600);
      signedUrl = data?.signedUrl ?? null;
    }
    signedImages.push({
      id: img.id,
      signedUrl: signedUrl ?? img.file_path,
      file_path: img.file_path,
      filename: img.filename,
    });
  }

  let odmAuthValue: string | null = null;
  if (!isLocalWebODM) {
    try {
      odmAuthValue = await getWebODMToken(odmUrl, authMethod, {
        username: odmUsername,
        password: odmPassword,
        apiToken: odmApiToken,
      });
    } catch (authErr) {
      const msg = authErr instanceof Error ? authErr.message : String(authErr);
      return respond({ error: `WebODM authentication failed: ${msg}` }, 500);
    }
  } else {
    if (authMethod === 'jwt' && odmUsername && odmPassword) {
      odmAuthValue = `jwt:${odmUsername}:${odmPassword}`;
    } else if (odmApiToken) {
      odmAuthValue = `Token ${odmApiToken}`;
    }
  }

  const odmHeaders: Record<string, string> = {
    "ngrok-skip-browser-warning": "true",
    "User-Agent": "SUKOL/1.0",
  };
  if (odmAuthValue) odmHeaders["Authorization"] = odmAuthValue;

  let nodeId: number = 1;
  let supportedOptions: string[] = [];
  if (!isLocalWebODM) {
    try {
      const nodesResp = await fetch(
        `${odmUrl}/api/processingnodes/?has_available_options=True`,
        { headers: { ...odmHeaders, "Content-Type": "application/json" } }
      );
      if (!nodesResp.ok) {
        const text = await nodesResp.text();
        throw new Error(`WebODM nodes unavailable (${nodesResp.status}): ${text.slice(0, 200)}`);
      }
      const nodes = await nodesResp.json() as Array<{
        id: number;
        available_options?: Array<{ name: string }>;
      }>;
      if (!Array.isArray(nodes) || nodes.length === 0) throw new Error("No processing nodes available");
      nodeId = nodes[0].id;
      supportedOptions = (nodes[0].available_options ?? []).map((o) => o.name);
    } catch (nodeErr) {
      const msg = nodeErr instanceof Error ? nodeErr.message : String(nodeErr);
      return respond({ error: msg }, 500);
    }
  }

  let odmProjectId: number = 0;
  if (!isLocalWebODM) {
    try {
      const createResp = await fetch(`${odmUrl}/api/projects/`, {
        method: "POST",
        headers: { ...odmHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ name: `sukol-${projectId.slice(0, 8)}-${Date.now()}` }),
      });
      if (!createResp.ok) {
        const text = await createResp.text();
        throw new Error(`ODM project creation failed (${createResp.status}): ${text.slice(0, 200)}`);
      }
      const odmProject = await createResp.json() as { id: number };
      odmProjectId = odmProject.id;
    } catch (projErr) {
      const msg = projErr instanceof Error ? projErr.message : String(projErr);
      return respond({ error: msg }, 500);
    }
  }

  const { data: job, error: jobError } = await adminClient
    .from("processing_jobs")
    .insert({
      project_id: projectId,
      status: "processing",
      started_at: new Date().toISOString(),
      progress: 5,
      low_image_count: images.length < LOW_IMAGE_THRESHOLD,
      current_stage: "UPLOAD_RECV",
      processing_logs: [`[${ts()}] Job created — ${images.length} images ready for upload`],
      odm_project_id: odmProjectId,
    })
    .select()
    .single();

  if (jobError || !job) {
    return respond({ error: `Failed to create job: ${jobError?.message}` }, 500);
  }

  return respond({
    success: true,
    data: {
      job_id: job.id,
      odm_project_id: odmProjectId,
      odm_node_id: nodeId,
      odm_auth_value: odmAuthValue,
      odm_url: odmUrl,
      supported_options: supportedOptions,
      images: signedImages,
    },
  }, 201);
});
