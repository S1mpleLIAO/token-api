import { strict as assert } from "assert";
import {
  meta, native, buildContentRequest,
  extractUsage, extractUsageOnComplete,
  buildSubmitRequest,
  parseSubmitResponse,
  buildQueryRequest,
  parseTaskResult,
  listArtifacts,
} from "./plugin.js";

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log("✓", name);
    passed++;
  } catch (e) {
    console.error("✗", name, "=>", e.message);
    failed++;
  }
}

test("flat video requests select the same price and upstream fields", () => {
  for (const [model,resolution] of [["wan3.0-video","720P"],["MiniMax-H3","2K"]]) {
    const value = {model,prompt:"lake",duration:6,resolution,ratio:"16:9"};
    const ctx = native.create_video({body:{kind:"json",value}});
    const {body} = buildSubmitRequest(ctx);
    assert.equal(body.input.prompt || body.input.content[0].text, "lake");
    assert.equal(body.parameters.duration,6);
    assert.equal(body.parameters.resolution,resolution);
    assert.equal(extractUsage(ctx).output_seconds,6);
    assert.throws(()=>native.create_video({body:{kind:"json",value:{...value,parameters:{duration:8}}}}));
  }
});

// ── meta ──────────────────────────────────────────────────
test("meta.key is modelverse", () => assert.equal(meta.key, "modelverse"));
test("meta has all three model groups", () => {
  assert.ok(meta.models.includes("wan3.0-video"));
  assert.ok(meta.models.includes("MiniMax-H3"));
  assert.ok(meta.models.includes("IndexTTS-2.5"));
});

// ── extractUsage ──────────────────────────────────────────
test("wan: extractUsage returns output_seconds and resolution_tier", () => {
  const u = extractUsage({
    usagePurpose: "pre_check",
    model: "wan3.0-video",
    upstreamModel: "wan3.0-video",
    requestBody: { model: "wan3.0-video", parameters: { duration: 7, resolution: "720p" } },
  });
  assert.equal(u.output_seconds, 7);
  assert.equal(u.resolution_tier, "720p");
});

test("h3: extractUsage defaults to 768p 5s", () => {
  const u = extractUsage({
    usagePurpose: "pre_check",
    model: "MiniMax-H3",
    upstreamModel: "MiniMax-H3",
    requestBody: { model: "MiniMax-H3", parameters: {} },
  });
  assert.equal(u.output_seconds, 5);
  assert.equal(u.resolution_tier, "768p");
});

test("tts: extractUsage counts text characters", () => {
  const u = extractUsage({
    usagePurpose: "pre_check",
    model: "IndexTTS-2.5",
    upstreamModel: "IndexTTS-2.5",
    requestBody: { model: "IndexTTS-2.5", input: { text: "你好世界" }, parameters: {voice: {source: "preset", voice_id: "test"}} },
  });
  assert.equal(u.tts_chars, 4);
  const field = meta.usageSchema.tts_chars;
  assert.equal(field.unit, "count");
  assert.equal(field.unitLabel.zh, "字符");
  assert.equal(field.unitLabel.en, "character");
});

test("extractUsage returns null for billing_ratios", () => {
  const u = extractUsage({ usagePurpose: "billing_ratios", model: "wan3.0-video", upstreamModel: "wan3.0-video", requestBody: {} });
  assert.equal(u, null);
});

// ── buildSubmitRequest ────────────────────────────────────
test("wan: buildSubmitRequest constructs correct body", () => {
  const r = buildSubmitRequest({
    baseUrl: "https://api.modelverse.cn",
    apiKey: "test-key",
    model: "wan3.0-video",
    upstreamModel: "wan3.0-video",
    requestBody: {
      model: "wan3.0-video",
      input: { content: [{ type: "text", text: "小猫奔跑" }] },
      parameters: { resolution: "720p", duration: 5 },
    },
  });
  assert.equal(r.url, "https://api.modelverse.cn/v1/tasks/submit");
  assert.equal(r.method, "POST");
  assert.equal(r.body.model, "wan3.0-video");
  assert.equal(r.body.parameters.duration, 5);
  assert.equal(r.body.parameters.resolution, "720P");
  assert.ok(r.headers.Authorization.startsWith("Bearer "));
});

test("wan: duration out of range throws", () => {
  assert.throws(() => buildSubmitRequest({
    baseUrl: "https://api.modelverse.cn", apiKey: "k",
    model: "wan3.0-video", upstreamModel: "wan3.0-video",
    requestBody: { model: "wan3.0-video", input: { text: "test" }, parameters: { duration: 31 } },
  }), /duration must be/);
});

test("h3: buildSubmitRequest includes ratio", () => {
  const r = buildSubmitRequest({
    baseUrl: "https://api.modelverse.cn",
    apiKey: "test-key",
    model: "MiniMax-H3",
    upstreamModel: "MiniMax-H3",
    requestBody: {
      model: "MiniMax-H3",
      input: { content: [{ type: "text", text: "小猫" }] },
      parameters: { resolution: "768p", duration: 5, ratio: "16:9" },
    },
  });
  assert.equal(r.body.parameters.ratio, "16:9");
  assert.equal(r.body.parameters.resolution, "768P");
});

test("h3: duration < 4 throws", () => {
  assert.throws(() => buildSubmitRequest({
    baseUrl: "https://api.modelverse.cn", apiKey: "k",
    model: "MiniMax-H3", upstreamModel: "MiniMax-H3",
    requestBody: { model: "MiniMax-H3", input: { content: [{ type: "text", text: "test" }] }, parameters: { duration: 3 } },
  }), /duration must be/);
});

test("tts: buildSubmitRequest requires a voice", () => {
  assert.throws(() => buildSubmitRequest({
    baseUrl: "https://api.modelverse.cn", apiKey: "k",
    model: "IndexTTS-2.5", upstreamModel: "IndexTTS-2.5",
    requestBody: { model: "IndexTTS-2.5", input: { text: "你好" } },
  }), /voice/);
});

test("tts: buildSubmitRequest constructs correct body", () => {
  const r = buildSubmitRequest({
    baseUrl: "https://api.modelverse.cn",
    apiKey: "test-key",
    model: "IndexTTS-2.5",
    upstreamModel: "IndexTTS-2.5",
    requestBody: {
      model: "IndexTTS-2.5",
      input: { text: "你好世界" }, parameters: {voice: {source: "preset", voice_id: "test"}},
    },
  });
  assert.equal(r.body.input.text, "你好世界");
  assert.equal(r.body.parameters.voice.voice_id, "test");
});

// ── parseSubmitResponse ───────────────────────────────────
test("parseSubmitResponse extracts task_id", () => {
  const r = parseSubmitResponse({}, { body: { output: { task_id: "abc-123" } } });
  assert.equal(r.taskId, "abc-123");
});

test("parseSubmitResponse throws on missing task_id", () => {
  assert.throws(() => parseSubmitResponse({}, { body: {} }), /task_id/);
});

// ── buildQueryRequest ─────────────────────────────────────
test("buildQueryRequest constructs correct URL", () => {
  const r = buildQueryRequest({
    baseUrl: "https://api.modelverse.cn",
    apiKey: "test-key",
    taskId: "task-xyz-789",
  });
  assert.equal(r.method, "GET");
  assert.ok(r.url.includes("task-xyz-789"));
  assert.ok(r.url.includes("/v1/tasks/status"));
});

// ── parseTaskResult ───────────────────────────────────────
test("parseTaskResult: Pending → QUEUED", () => {
  const r = parseTaskResult({}, { task_status: "Pending" });
  assert.equal(r.status, "QUEUED");
});

test("parseTaskResult: Running → IN_PROGRESS", () => {
  const r = parseTaskResult({}, { task_status: "Running" });
  assert.equal(r.status, "IN_PROGRESS");
});

test("parseTaskResult: Succeeded extracts video url and usage", () => {
  const r = parseTaskResult({}, {
    task_status: "Succeeded",
    output: { video_url: "https://cdn.example.com/video.mp4" },
    usage: { SR: 720, output_video_duration: 5, input_video_duration: 0 },
  });
  assert.equal(r.status, "SUCCESS");
  assert.equal(r.url, "https://cdn.example.com/video.mp4");
  assert.equal(r.output_seconds, 5);
  assert.equal(r.resolution_tier, "720p");
});

test("parseTaskResult: Succeeded extracts tts_chars", () => {
  const r = parseTaskResult({}, {
    task_status: "Succeeded",
    output: { audio_url: "https://cdn.example.com/audio.wav" },
    usage: { prompt_tokens: 42 },
  });
  assert.equal(r.status, "SUCCESS");
  assert.equal(r.tts_chars, 42);
  assert.equal(r.url, "https://cdn.example.com/audio.wav");
});

test("parseTaskResult: Failed → FAILURE with reason", () => {
  const r = parseTaskResult({}, { task_status: "Failed", task_status_msg: "generation error" });
  assert.equal(r.status, "FAILURE");
  assert.ok(r.reason.includes("generation error"));
});

// ── listArtifacts ─────────────────────────────────────────
test("listArtifacts: video artifact for mp4 URL", () => {
  const arts = listArtifacts({ status: "SUCCESS", url: "https://cdn.example.com/video.mp4" });
  assert.equal(arts.length, 1);
  assert.equal(arts[0].key, "video");
});

test("listArtifacts: audio artifact for wav URL", () => {
  const arts = listArtifacts({ status: "SUCCESS", url: "https://cdn.example.com/audio.wav" });
  assert.equal(arts.length, 1);
  assert.equal(arts[0].key, "audio");
});

test("listArtifacts: empty when not SUCCESS", () => {
  const arts = listArtifacts({ status: "IN_PROGRESS" });
  assert.equal(arts.length, 0);
});

test("video defaults agree with precharge and invalid multipliers fail", () => {
  for (const model of ["wan3.0-video", "MiniMax-H3"]) {
    const ctx = {model, requestBody: {input: {text: "test"}}};
    assert.equal(extractUsage(ctx).output_seconds, buildSubmitRequest(ctx).body.parameters.duration);
    for (const parameters of [{duration: 0}, {duration: 4.5}, {duration: "abc"}, {resolution: "360p"}]) {
      ctx.requestBody.parameters = parameters;
      assert.throws(() => extractUsage(ctx));
      assert.throws(() => buildSubmitRequest(ctx));
    }
  }
});

test("TTS uses the same Unicode text for charging and synthesis", () => {
  const ctx = {model: "IndexTTS-2.5", requestBody: {text: "你 🌍", parameters: {voice: {source: "asset", asset_id: "id"}}}};
  assert.equal(extractUsage(ctx).tts_chars, 3);
  assert.equal(buildSubmitRequest(ctx).body.input.text, "你 🌍");
  ctx.requestBody.text = "x".repeat(2001);
  assert.throws(() => extractUsage(ctx));
});

test("nested status and signed artifacts use the task media type", () => {
  for (const [model, key, format] of [["IndexTTS-2.5","audio","wav"],["MiniMax-H3","video","mp4"]]) {
    const url = "https://example.org/opaque?token=abc";
    const data = {output: {task_id:"id", task_status:"Success", urls:[url]}};
    const r = parseTaskResult({model,taskId:"id"},data);
    const task = {status:r.status, data, state:r.state};
    assert.equal(listArtifacts(task)[0].key,key);
    assert.equal(buildContentRequest({...task,artifactKey:key,clientRequest:{method:"GET"}}).url,url);
    assert.equal(native.status({artifacts:{[key]:{url:"/download"}}},task).format,format);
    assert.throws(() => parseTaskResult({model,taskId:"other"},data));
  }
});

test("polling recognises cancellation and rejects unusable results", () => {
  for (const task_status of ["CANCELLED","Failure","FAILED"]) {
    assert.equal(parseTaskResult({}, {output:{task_status}}).status,"FAILURE");
  }
  assert.throws(() => parseTaskResult({}, {output:{task_status:"Success",urls:[]}}));
  assert.throws(() => parseTaskResult({}, {output:{task_status:"Success",urls:["file:///tmp/media"]}}));
});

test("H3 charges only input images beyond five and reads measured input seconds", () => {
  for (const n of [0, 5, 6, 9]) {
    const content = Array.from({length:n}, () => ({type:"image_url"}));
    const facts = extractUsage({model:"MiniMax-H3", requestBody:{input:{content}}});
    assert.equal(facts.extra_images, Math.max(0, n - 5));
  }
  const complete = n => extractUsageOnComplete({model:"MiniMax-H3"}, {}, {usage:{input_video_duration:n}});
  assert.deepEqual(complete(3.5), {input_seconds:3.5});
  for (const bad of [undefined, -1, 999, "unknown"]) assert.equal(complete(bad), null);
});

// ── summary ───────────────────────────────────────────────
console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
