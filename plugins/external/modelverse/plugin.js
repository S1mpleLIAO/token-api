/**
 * 优刻得 ModelVerse 异步任务插件
 * 覆盖：Wan 3.0 视频、MiniMax H3 视频、IndexTTS 2.5 语音合成
 */

const SUBMIT_PATH = "/v1/tasks/submit";
const STATUS_PATH = "/v1/tasks/status";

const WAN_MODELS = ["wan3.0-video"];
const H3_MODELS  = ["MiniMax-H3"];
const TTS_MODELS = ["IndexTTS-2.5"];

export const meta = {
  apiVersion: 1,
  key: "modelverse",
  name: "优刻得 ModelVerse 异步任务",
  version: "1.0.9",
  author: { name: "S1mpleLIAO" },
  description: {
    en: "UCloud ModelVerse async tasks: Wan 3.0 video, MiniMax H3 video, IndexTTS 2.5 TTS",
    zh: "优刻得 ModelVerse 异步任务：Wan 3.0 视频、MiniMax H3 视频、IndexTTS 2.5 语音合成",
  },
  baseUrl: "https://api.modelverse.cn",
  models: [...WAN_MODELS, ...H3_MODELS, ...TTS_MODELS],
  fetchMode: "per_task",
  routes: [
    { method: "POST", path: "/modelverse/v1/video/generations", type: "submit", decode: "create_video", render: "created" },
    { method: "POST", path: "/modelverse/v1/audio/speech",      type: "submit", decode: "create_tts",   render: "created" },
    { method: "GET",  path: "/modelverse/v1/tasks/:task_id",    type: "query",  render: "status" },
  ],
  usageSchema: {
    // video fields
    output_seconds:  { type: "number", unit: "second",     description: { en: "Video output unit price",  zh: "视频输出单价" } },
    extra_images: { type: "number", unit: "count", unitLabel: { en: "image", zh: "张" },
      description: { en: "Input image unit price after the first five", zh: "第 6 张起的输入图片单价" } },
    input_seconds:   { type: "number", unit: "second",     description: { en: "Video input unit price",   zh: "视频输入单价" } },
    resolution_tier: { enum: ["480p", "720p", "768p", "1080p", "2K"],
                       description: { en: "Video resolution tier", zh: "视频分辨率档位" } },
    // TTS fields
    tts_chars: {
      type: "number",
      unit: "count",
      unitLabel: { en: "character", zh: "字符", "zh-TW": "字元", ja: "文字", fr: "caractère", ru: "символ", vi: "ký tự" },
      description: { en: "Speech synthesis input text unit price", zh: "语音合成输入文本单价" },
    },
  },
};

// ──────────────────────────────────────────────────────────
// native handlers (called by New API for route-based access)
// ──────────────────────────────────────────────────────────
export const native = {
  create_video(ctx) {
    const body = ctx.body.value;
    if (ctx.body.kind !== "json" || !body || !body.model) {
      throw new Error("JSON body with model required");
    }
    if (modelType(body.model) === "tts") throw new Error("Expected video model");
    const input = {...body.input};
    const parameters = {...body.parameters};
    if (body.prompt !== undefined) {
      if (input.content !== undefined || input.prompt !== undefined || input.text !== undefined) {
        throw new Error("Provide only one prompt");
      }
      input.prompt = body.prompt;
    }
    for (const key of ["resolution", "duration", "ratio"]) {
      if (body[key] === undefined) continue;
      if (parameters[key] !== undefined) throw new Error("Duplicate video parameter: " + key);
      parameters[key] = body[key];
    }
    return { kind: "submit", model: body.model, requestBody: {...body, input, parameters} };
  },
  create_tts(ctx) {
    const body = ctx.body.value;
    if (ctx.body.kind !== "json" || !body || !body.model) {
      throw new Error("JSON body with model required");
    }
    return { kind: "submit", model: body.model, requestBody: body };
  },
  created(_ctx, task) {
    return { task_id: task.task_id, status: "queued" };
  },
  status(ctx, task) {
    // TaskView fields: task_id, status ("SUCCESS"/"FAILURE"/"QUEUED"), data (upstream response), progress, fail_reason
    const statusMap = {
      SUCCESS:     "completed",
      FAILURE:     "failed",
      IN_PROGRESS: "in_progress",
      QUEUED:      "queued",
    };
    const result = {
      task_id: task.task_id,
      status:  statusMap[task.status] || "queued",
    };
    if (result.status === "completed") {
      const audio = ctx.artifacts && ctx.artifacts.audio;
      result.url = mediaUrl(task.data);
      result.format = audio || isAudio(task) ? "wav" : "mp4";
    }
    if (result.status === "failed") {
      result.error = { message: task.fail_reason || "Task failed" };
    }
    return result;
  },
};

// ──────────────────────────────────────────────────────────
// model type helpers
// ──────────────────────────────────────────────────────────
function modelType(model) {
  if (WAN_MODELS.includes(model)) return "wan";
  if (H3_MODELS.includes(model))  return "h3";
  if (TTS_MODELS.includes(model)) return "tts";
  throw new Error("Unsupported modelverse model: " + model);
}

// Validate the same values for precharge and submission, including defaults.
function videoParameters(type, params) {
  const wan = type === "wan";
  const min = wan ? 2 : 4;
  const max = wan ? 30 : 15;
  const raw = params.duration === undefined ? 5 : params.duration;
  const duration = typeof raw === "string" && /^[0-9]+$/.test(raw) ? Number(raw) : raw;
  if (!Number.isInteger(duration) || duration < min || duration > max) {
    throw new Error("duration must be an integer from " + min + " to " + max);
  }
  const resolution = params.resolution === undefined ? (wan ? "480P" : "768P") : params.resolution;
  const tiers = wan ? ["480P", "720P", "1080P"] : ["768P", "2K"];
  if (typeof resolution !== "string" || !tiers.includes(resolution.toUpperCase())) {
    throw new Error("Invalid resolution for this video model");
  }
  return {duration, resolution: resolution.toUpperCase()};
}

function speechText(req) {
  const text = req.input && req.input.text !== undefined ? req.input.text : req.text;
  if (typeof text !== "string" || !text.trim() || text.length > 4000 || Array.from(text).length > 2000) {
    throw new Error("IndexTTS requires 1–2000 characters");
  }
  return text;
}

function h3Content(input) {
  if (input.content !== undefined && !Array.isArray(input.content)) throw new Error("Expected input.content array");
  const content = input.content ? input.content.slice() : [{type: "text", text: input.text || input.prompt}];
  for (const field of ["first_image", "last_image"]) {
    if (input[field]) content.push({type: "image_url", role: field.replace("image", "frame"), image_url: {url: input[field]}});
  }
  return content;
}

// Source video duration is available only on the completed upstream task.
export function extractUsageOnComplete(task, result, body) {
  if (!H3_MODELS.includes(task.upstreamModel || task.model)) return null;
  const usage = body && body.usage;
  if (!usage) return null;
  const seconds = usage.input_video_duration;
  if (typeof seconds !== "number" && typeof seconds !== "string") return null;
  const duration = Number(seconds);
  if (!Number.isFinite(duration) || duration < 0 || duration > 15) return null;
  return {input_seconds: duration};
}

export function extractUsage(ctx) {
  if (ctx.usagePurpose === "billing_ratios") return null;
  const type = modelType(ctx.upstreamModel || ctx.model);
  const req = ctx.requestBody;
  if (type === "tts") return {tts_chars: Array.from(speechText(req)).length};
  const {duration, resolution} = videoParameters(type, req.parameters || {});
  const facts = {output_seconds: duration, resolution_tier: resolution.replace("P", "p")};
  if (type === "h3") {
    const content = h3Content(req.input || {});
    const images = content.filter(item => item.type === "image_url").length;
    if (images > 9) throw new Error("MiniMax-H3 accepts at most 9 images");
    facts.extra_images = Math.max(0, images - 5);
    facts.input_seconds = 0;
  }
  return facts;
}

export function buildSubmitRequest(ctx) {
  const req = ctx.requestBody;
  const model = ctx.upstreamModel || ctx.model;
  const type = modelType(model);
  const input = req.input || {};
  const params = req.parameters || {};
  let body;
  if (type === "tts") {
    const text = speechText(req);
    const voice = params.voice || {};
    const id = voice.source === "asset" ? voice.asset_id : voice.voice_id;
    if (!["asset", "custom", "preset"].includes(voice.source) || typeof id !== "string" || !id.trim()) {
      throw new Error("parameters.voice requires a preset/custom voice_id or an asset_id");
    }
    body = {model, input: {text}, parameters: params};
  } else {
    const parameters = videoParameters(type, params);
    if (type === "wan") {
      const prompt = input.prompt || input.text || req.prompt || (input.content && input.content[0] && input.content[0].text);
      if (typeof prompt !== "string" || !prompt.trim()) throw new Error("input.prompt is required");
      body = {model, input: {prompt}, parameters};
      if (input.media !== undefined) body.input.media = input.media;
      for (const key of ["ratio", "audio", "seed"]) {
        if (params[key] !== undefined) parameters[key] = params[key];
      }
    } else {
      const content = h3Content(input);
      const texts = content.filter(item => item.type === "text");
      if (texts.length !== 1 || typeof texts[0].text !== "string" || !texts[0].text.trim()) {
        throw new Error("MiniMax-H3 requires exactly one non-empty text item");
      }
      parameters.ratio = params.ratio || (content.length === 1 ? "16:9" : "adaptive");
      if (params.aigc_watermark !== undefined) parameters.aigc_watermark = params.aigc_watermark;
      body = {model, input: {content}, parameters};
    }
  }

  return {
    url:    ctx.baseUrl + SUBMIT_PATH,
    method: "POST",
    body,
    headers: {
      Authorization:   "Bearer " + ctx.apiKey,
      "Content-Type":  "application/json",
    },
  };
}

// ──────────────────────────────────────────────────────────
// parseSubmitResponse – extract task_id from submit response
// ──────────────────────────────────────────────────────────
export function parseSubmitResponse(_ctx, resp) {
  const id = resp.body && resp.body.output && resp.body.output.task_id;
  if (typeof id !== "string" || !id.trim()) {
    throw new Error("ModelVerse submit: missing task_id in response");
  }
  return { taskId: id, taskData: {} };
}

// ──────────────────────────────────────────────────────────
// buildQueryRequest – poll task status
// ──────────────────────────────────────────────────────────
export function buildQueryRequest(ctx) {
  return {
    method: "GET",
    url:    ctx.baseUrl + STATUS_PATH + "?task_id=" + encodeURIComponent(ctx.taskId),
    headers: { Authorization: "Bearer " + ctx.apiKey },
  };
}

// ──────────────────────────────────────────────────────────
// parseTaskResult – map upstream status to plugin status
// ──────────────────────────────────────────────────────────
function mediaUrl(data) {
  const out = data && (data.output || data);
  const url = out && ((out.urls && out.urls[0]) || out.video_url || out.audio_url ||
    out.url || (out.choices && out.choices[0] && out.choices[0].url) || data.audio_url || data.url);
  if (typeof url !== "string" || !/^https:\/\/[^/\s]+\//i.test(url)) throw new Error("Missing HTTPS media URL");
  return url;
}

function isAudio(task) {
  if (task.state && task.state.media) return task.state.media === "audio";
  const data = task.data || task;
  const out = data.output || data;
  return !!(out.audio_url || data.audio_url || /\.wav(?:[?#]|$)/i.test(mediaUrl(data)));
}

export function parseTaskResult(ctx, body) {
  if (!body) throw new Error("Empty ModelVerse task result");
  const out = body.output || body;
  const id = out.task_id || body.task_id;
  if (id && ctx.taskId && id !== ctx.taskId) throw new Error("Unexpected ModelVerse task ID");
  const status = out.task_status || body.task_status || out.status || body.status;
  switch (String(status).toUpperCase()) {
    case "PENDING":
    case "QUEUED":
      return {status: "QUEUED", progress: "10%"};
    case "RUNNING":
      return {status: "IN_PROGRESS", progress: "50%"};
    case "SUCCESS":
    case "SUCCEEDED": {
      const usage = body.usage || {};
      const audio = TTS_MODELS.includes(ctx.upstreamModel || ctx.model) || isAudio({data:body});
      const result = {status:"SUCCESS", progress:"100%", url:mediaUrl(body), state:{media:audio ? "audio" : "video"}};
      const size = usage.size || usage.SR;
      if (size) result.resolution_tier = String(size).toUpperCase() === "2K" ? "2K" : String(size).replace(/p$/i,"") + "p";
      if (usage.output_video_duration !== undefined) result.output_seconds = usage.output_video_duration;
      if (usage.input_video_duration !== undefined) result.input_seconds = usage.input_video_duration;
      if (audio && usage.prompt_tokens !== undefined) result.tts_chars = usage.prompt_tokens;
      return result;
    }
    case "FAILURE":
    case "FAILED":
    case "CANCELLED":
    case "CANCELED":
      return {status:"FAILURE", progress:"100%", reason:out.error_message || out.task_status_msg || body.task_status_msg || "Task failed on ModelVerse"};
    default:
      throw new Error("Unknown ModelVerse task status");
  }
}

export function listArtifacts(task) {
  if (task.status !== "SUCCESS") return [];
  return isAudio(task)
    ? [{key:"audio", type:"audio", mimeType:"audio/wav"}]
    : [{key:"video", type:"video", mimeType:"video/mp4"}];
}

export function buildContentRequest(ctx) {
  if (ctx.artifactKey !== (isAudio(ctx) ? "audio" : "video")) throw new Error("artifact_not_found");
  return {method:ctx.clientRequest.method, url:mediaUrl(ctx.data), credentialless:true};
}
