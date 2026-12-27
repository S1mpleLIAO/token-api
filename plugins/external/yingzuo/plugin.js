const path = "/v1/video/generations";

// Old names fix the resolution. New names select it in the JSON body.
const RESOLUTION_MAP = {
  "480p":  { width: 832,  height: 480  },
  "768p":  { width: 1344, height: 768  },
  "1080p": { width: 1920, height: 1080 },
  "4k":    { width: 3840, height: 2160 },
};

const FAST_MODELS   = ["video-minimaxH3-fast-480p",   "video-minimaxH3-fast-768p",   "video-minimaxH3-fast-1080p",   "video-minimaxH3-fast-4k"];
const CINEMA_MODELS = ["video-minimaxH3-cinema-480p", "video-minimaxH3-cinema-768p", "video-minimaxH3-cinema-1080p", "video-minimaxH3-cinema-4k"];
const FAST = "minimax-h3-fast";
const CINEMA = "minimax-h3-cinema";
const models = [FAST, CINEMA, ...FAST_MODELS, ...CINEMA_MODELS];

export const meta = {
  apiVersion: 1,
  key: "yingzuo",
  name: "影作视频",
  version: "1.2.2",
  author: { name: "S1mpleLIAO" },
  description: { en: "Yingzuo MiniMax H3 video generation — selectable resolution", zh: "影作 MiniMax H3 视频生成，按分辨率分档" },
  baseUrl: "https://api.shanju.media",
  models: models,
  fetchMode: "per_task",
  routes: [
    { method: "POST", path: path,              type: "submit", decode: "create", render: "created" },
    { method: "GET",  path: path + "/:task_id", type: "query",  render: "status" },
  ],
  usageSchema: {
    resolution_tier: { enum: Object.keys(RESOLUTION_MAP), description: { en: "Video resolution tier", zh: "视频分辨率档位" } },
    seconds: { type: "number", unit: "second", description: { en: "Video generation unit price", zh: "视频生成单价" } },
  },
};

export const native = {
  create(ctx) {
    const body = ctx.body.value;
    if (ctx.body.kind !== "json" || !body || !body.model) throw new Error("JSON body with model required");
    // Normalize before token authorization, routing and pricing. Legacy names
    // retain their original dimensions even if a redundant field was sent.
    const model = canonicalModel(body.model);
    const resolution = parseResolution(body.model, body);
    return { kind: "submit", model, requestBody: {...body, model, resolution} };
  },
  created(_ctx, task) {
    return { task_id: task.task_id, status: "queued" };
  },
  status(ctx, task) {
    const statusMap = { SUCCESS: "completed", FAILURE: "failed", IN_PROGRESS: "in_progress" };
    const result = { task_id: task.task_id, status: statusMap[task.status] || "queued" };
    if (task.status === "SUCCESS") {
      result.url    = ctx.artifacts.video.url;
      result.format = "mp4";
    }
    if (task.status === "FAILURE") result.error = { message: task.fail_reason || "Video generation failed" };
    return result;
  },
};

function canonicalModel(model) {
  if (model === FAST || FAST_MODELS.includes(model)) return FAST;
  if (model === CINEMA || CINEMA_MODELS.includes(model)) return CINEMA;
  throw new Error("Unsupported Yingzuo model: " + model);
}

function parseResolution(model, req) {
  if (FAST_MODELS.includes(model) || CINEMA_MODELS.includes(model)) return model.split("-").pop();
  const value = req.resolution === undefined ? "768p" : req.resolution;
  if (typeof value !== "string" || !Object.keys(RESOLUTION_MAP).includes(value.toLowerCase())) {
    throw new Error("resolution must be 480P, 768P, 1080P or 4K");
  }
  return value.toLowerCase();
}

function upstreamModel(model) {
  return canonicalModel(model) === FAST ? "video-fast" : "video-cinema-a";
}

function buildVideoBody(ctx) {
  const req   = ctx.requestBody;
  const model = ctx.upstreamModel || ctx.model;
  if (!models.includes(model)) throw new Error("Unsupported Yingzuo model: " + model);

  const res = parseResolution(model, req);
  const { width, height } = RESOLUTION_MAP[res];

  const duration = req.duration === undefined ? 5 : req.duration;
  if (!Number.isFinite(duration) || duration < 1 || duration > 15) {
    throw new Error("Duration must be 1–15 seconds");
  }

  if (req.n !== undefined && req.n !== 1) throw new Error("Only n=1 is supported");

  const hasMedia = req.image || req.first_image || req.last_image ||
                   req.reference_images || req.reference_audio;
  if (!(typeof req.prompt === "string" && req.prompt.trim()) && !hasMedia) {
    throw new Error("prompt or reference media required");
  }

  const body = { model: upstreamModel(model), duration, width, height, n: 1, response_format: "url" };
  for (const field of ["prompt", "image", "first_image", "last_image", "reference_images", "reference_audio", "fps", "seed", "user", "metadata"]) {
    if (req[field] !== undefined) body[field] = req[field];
  }
  return body;
}

export function extractUsage(ctx) {
  if (ctx.usagePurpose === "billing_ratios") return null;
  const body = buildVideoBody(ctx);
  const result = { seconds: Math.ceil(body.duration) };
  const model = ctx.upstreamModel || ctx.model;
  if (model === FAST || model === CINEMA) result.resolution_tier = parseResolution(model, ctx.requestBody);
  return result;
}

export function buildSubmitRequest(ctx) {
  const body = buildVideoBody(ctx);
  return {
    url: ctx.baseUrl + path, method: "POST", body,
    headers: { Authorization: "Bearer " + ctx.apiKey, "Content-Type": "application/json", "Idempotency-Key": ctx.publicTaskId },
  };
}

export function parseSubmitResponse(_ctx, resp) {
  const id = resp.body && resp.body.task_id;
  if (typeof id !== "string" || !id.trim()) throw new Error("Missing Yingzuo task ID");
  return { taskId: id, taskData: { status: resp.body.status } };
}

export function buildQueryRequest(ctx) {
  return {
    method: "GET",
    url: ctx.baseUrl + path + "/" + encodeURIComponent(ctx.taskId),
    headers: { Authorization: "Bearer " + ctx.apiKey },
  };
}

function videoUrl(data) {
  const url = data && (data.url || (data.results && data.results[0] && data.results[0].url));
  if (typeof url !== "string" || !url.startsWith("https://")) throw new Error("Missing signed video URL");
  return url;
}

export function parseTaskResult(ctx, body) {
  if (!body || body.task_id !== ctx.taskId) throw new Error("Unexpected Yingzuo task ID");
  switch (body.status) {
    case "queued":      return { status: "QUEUED",      progress: "10%" };
    case "in_progress": return { status: "IN_PROGRESS", progress: "50%" };
    case "completed":   return { status: "SUCCESS",     progress: "100%", url: videoUrl(body) };
    case "failed":      return { status: "FAILURE",     progress: "100%", reason: (body.error && body.error.message) || "Video generation failed" };
    default: throw new Error("Unknown Yingzuo task status: " + body.status);
  }
}

export function listArtifacts(task) {
  return task.status === "SUCCESS" ? [{ key: "video", type: "video", mimeType: "video/mp4" }] : [];
}

export function buildContentRequest(ctx) {
  if (ctx.artifactKey !== "video") throw new Error("artifact_not_found");
  let url = videoUrl(ctx.data);
  // The task outlives the signed URL. Reuse a fresh link, allowing for clock
  // skew and the redirect, otherwise re-query only the original upstream ID.
  const query = url.split("?")[1] || "";
  const expiry = query.split("&").find(item => item.startsWith("expires="));
  if (expiry && Number(expiry.slice(8)) <= utils.unixNow() + 30) {
    const taskId = ctx.upstreamTaskId;
    if (!taskId || !ctx.apiKey || !ctx.baseUrl) throw new Error("Missing video refresh context");
    const response = utils.fetch(buildQueryRequest({baseUrl: ctx.baseUrl, apiKey: ctx.apiKey, taskId}));
    if (response.status !== 200) throw new Error("Video link refresh failed");
    const result = parseTaskResult({taskId}, response.body);
    if (result.status !== "SUCCESS") throw new Error("Video is not ready");
    url = result.url;
  }

  // The signed GET redirects to storage. Only the status request above uses
  // credentials. For HEAD the gateway sends the client just the GET headers.
  return { method: "GET", url, credentialless: true };
}
