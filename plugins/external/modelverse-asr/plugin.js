const model = "qwen-audio-3.1-asr-flash";
const path = "/v1/audio/transcriptions";

export const meta = {
  apiVersion: 1,
  key: "modelverse-asr",
  name: "优刻得 Qwen ASR",
  version: "1.0.0",
  author: {name: "S1mpleLIAO"},
  description: {en: "Qwen audio transcription", zh: "通义千问语音识别"},
  baseUrl: "https://api.modelverse.cn",
  models: [model],
  relay: [{incoming_path: path, upstream_path: path, converter: "plugin", models: [model]}],
};

export function convertRequest(_ctx, request) {
  const form = request.form;
  if (request.model !== model || !form || !form.files || form.files.length !== 1 ||
      form.files[0].field !== "file" || !form.files[0].size) {
    throw new Error("Expected a single nonempty audio file");
  }
  const file = form.files[0];
  const mime = file.contentType.toLowerCase().split(";")[0];
  const formats = {"audio/x-wav":"wav", "audio/mpeg":"mp3", "audio/mp4":"m4a"};
  const format = formats[mime] || (mime.startsWith("audio/") ? mime.slice(6) : "");
  if (!/^[a-z0-9-]+$/.test(format)) throw new Error("Specify the file MIME type, e.g. audio/wav or audio/mpeg");
  const fields = form.fields || {};
  if (request.stream || fields.stream === "true" || (fields.response_format && fields.response_format !== "json")) {
    throw new Error("Only non-streaming JSON transcription is supported");
  }
  // The host expands this marker after conversion. Audio bytes stay outside JS.
  const body = {model, metadata:{format}, audio_data:{$file:"file", encoding:"dataUrl"}};
  for (const field of ["language", "prompt"]) {
    if (fields[field] === undefined) continue;
    if (typeof fields[field] !== "string") throw new Error("Expected one string for " + field);
    body[field] = fields[field];
  }
  return {body};
}

export function convertResponse(_ctx, response) {
  if (response.status < 200 || response.status >= 300) {
    return {error:{status:response.status >= 400 ? response.status : 502, message:"ModelVerse transcription failed"}};
  }
  const data = JSON.parse(response.body);
  const output = data.output || {};
  const transcript = output.output || output;
  if (typeof transcript.text !== "string") {
    return {error:{status:502, message:"ModelVerse returned no transcript"}};
  }
  return {body:{text:transcript.text, usage:data.usage || output.usage}};
}

// Required by the provider ABI even for non-streaming routes.
export function convertStreamEvent() {
  return {error:{status:502, message:"Expected a JSON transcription from ModelVerse"}};
}
