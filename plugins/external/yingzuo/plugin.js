const path = "/v1/video/generations";
const models = ["video-fast", "video-cinema-a", "video-cinema-b", "video-overseas-a", "video-overseas-b"];

export const meta = {
  apiVersion: 1,
  key: "yingzuo",
  name: "影作视频",
  version: "1.0.1",
  author: { name: "S1mpleLIAO" },
  description: { en: "Yingzuo video generation with text and reference media", zh: "影作文本和参考素材视频生成" },
  baseUrl: "https://api.shanju.media",
  models: models,
  fetchMode: "per_task",
  routes: [
    { method: "POST", path: path, type: "submit", decode: "create", render: "created" },
    { method: "GET", path: path + "/:task_id", type: "query", render: "status" },
  ],
  usageSchema: {
    seconds: { type: "number", unit: "second", description: { en: "Video generation unit price", zh: "视频生成单价" } },
    resolution: { enum: ["480p", "768p"], description: { en: "Output video resolution", zh: "输出视频分辨率" } },
  },
};

export const native = {
  create(ctx) {
    const body = ctx.body.value;
    if (ctx.body.kind !== "json" || !body || !body.model) throw new Error("JSON body with model required");
    return { kind: "submit", model: body.model, requestBody: body };
  },
  created(ctx, task) {
    return { task_id: task.task_id, status: "queued" };
  },
  status(ctx, task) {
    const status = { SUCCESS: "completed", FAILURE: "failed", IN_PROGRESS: "in_progress" };
    const result = { task_id: task.task_id, status: status[task.status] || "queued" };
    if (task.status === "SUCCESS") {
      result.url = ctx.artifacts.video.url;
      result.format = "mp4";
    }
    if (task.status === "FAILURE") result.error = { message: task.fail_reason || "Video generation failed" };
    return result;
  },
};

// Constrain output to known presets so overrides and the billing tier always agree.
function videoRequest(ctx) {
  const req = ctx.requestBody;
  const model = ctx.upstreamModel || ctx.model;
  if (!models.includes(model)) throw new Error("Unsupported Yingzuo model");
  if (req.n !== undefined && req.n !== 1) throw new Error("Only n=1 is supported");
  const duration = req.duration === undefined ? 5 : req.duration;
  if (!Number.isFinite(duration) || duration < 1 || duration > 15) throw new Error("Duration must be 1–15 seconds");
  const resolution = req.resolution || (req.height === 480 ? "480p" : "768p");
  if (resolution !== "480p" && resolution !== "768p") throw new Error("Expected 480p or 768p");
  const width = resolution === "480p" ? 832 : 1344;
  const height = resolution === "480p" ? 480 : 768;
  if ((req.width !== undefined && req.width !== width) || (req.height !== undefined && req.height !== height)) {
    throw new Error("Use 832x480 or 1344x768");
  }
  if (!(typeof req.prompt === "string" && req.prompt.trim()) && !req.image && !req.first_image &&
      !req.last_image && !req.reference_images && !req.reference_audio) throw new Error("Prompt or media required");
  const body = { model, duration, width, height, n: 1, response_format: "url" };
  for (const field of ["prompt", "image", "first_image", "last_image", "reference_images", "reference_audio", "fps", "seed", "user", "metadata"]) {
    if (req[field] !== undefined) body[field] = req[field];
  }
  return body;
}

export function extractUsage(ctx) {
  if (ctx.usagePurpose === "billing_ratios") return null;
  const body = videoRequest(ctx);
  return { seconds: Math.ceil(body.duration), resolution: body.height + "p" };
}

export function buildSubmitRequest(ctx) {
  const body = videoRequest(ctx);
  return {
    url: ctx.baseUrl + path, method: "POST", body,
    headers: { Authorization: "Bearer " + ctx.apiKey, "Content-Type": "application/json", "Idempotency-Key": ctx.publicTaskId },
  };
}

export function parseSubmitResponse(ctx, resp) {
  const id = resp.body && resp.body.task_id;
  if (typeof id !== "string" || !id.trim()) throw new Error("Missing Yingzuo task ID");
  return { taskId: id, taskData: { status: resp.body.status } };
}

export function buildQueryRequest(ctx) {
  return { method: "GET", url: ctx.baseUrl + path + "/" + encodeURIComponent(ctx.taskId),
    headers: { Authorization: "Bearer " + ctx.apiKey } };
}

function videoUrl(data) {
  const url = data && (data.url || (data.results && data.results[0] && data.results[0].url));
  if (typeof url !== "string" || !url.startsWith("https://")) throw new Error("Missing signed video URL");
  return url;
}

export function parseTaskResult(ctx, body) {
  if (!body || body.task_id !== ctx.taskId) throw new Error("Unexpected Yingzuo task ID");
  switch (body.status) {
    case "queued": return { status: "QUEUED", progress: "10%" };
    case "in_progress": return { status: "IN_PROGRESS", progress: "50%" };
    case "completed": return { status: "SUCCESS", progress: "100%", url: videoUrl(body) };
    case "failed": return { status: "FAILURE", progress: "100%", reason: (body.error && body.error.message) || "Video generation failed" };
    default: throw new Error("Unknown Yingzuo task status");
  }
}

export function listArtifacts(task) {
  return task.status === "SUCCESS" ? [{ key: "video", type: "video", mimeType: "video/mp4" }] : [];
}

export function buildContentRequest(ctx) {
  if (ctx.artifactKey !== "video") throw new Error("artifact_not_found");
  const url = videoUrl(ctx.data);
  // Use the configured channel transport for Yingzuo itself. CDN links must
  // use the gateway's credential-free fetcher with its own destination checks.
  return { method: ctx.clientRequest.method, url, credentialless: !url.startsWith(meta.baseUrl + "/") };
}
