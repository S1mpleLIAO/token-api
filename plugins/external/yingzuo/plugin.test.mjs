import { strict as assert } from "assert";
import {
  meta, native, buildContentRequest,
  extractUsage,
  buildSubmitRequest,
  parseSubmitResponse,
  buildQueryRequest,
  parseTaskResult,
  listArtifacts,
} from "./plugin.js";

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); console.log("✓", name); passed++; }
  catch (e) { console.error("✗", name, "=>", e.message); failed++; }
}

// meta
test("meta.key is yingzuo", () => assert.equal(meta.key, "yingzuo"));
test("meta.version is 1.2.2", () => assert.equal(meta.version, "1.2.2"));
test("meta.models has 10 entries", () => assert.equal(meta.models.length, 10));
test("meta.models contains all resolutions for fast", () => {
  for (const r of ["480p","768p","1080p","4k"])
    assert.ok(meta.models.includes("video-minimaxH3-fast-" + r));
});
test("meta.models contains all resolutions for cinema", () => {
  for (const r of ["480p","768p","1080p","4k"])
    assert.ok(meta.models.includes("video-minimaxH3-cinema-" + r));
});

for (const mode of ["fast", "cinema"]) {
  const model = "minimax-h3-" + mode;
  for (const [resolution, width, height] of [["480P",832,480],["768P",1344,768],["1080P",1920,1080],["4K",3840,2160]]) {
    test(model + " routes and bills " + resolution + " with either name", () => {
      assert.ok(meta.models.includes(model));
      const old = "video-minimaxH3-" + mode + "-" + resolution.toLowerCase();
      for (const value of [{model,resolution}, {model:old}]) {
        const intent = native.create({body:{kind:"json",value:{...value,prompt:"test",duration:3.2}}});
        assert.equal(intent.model,model);
        const ctx = {...intent, upstreamModel:intent.model, baseUrl:"https://example.com"};
        const body = buildSubmitRequest(ctx).body;
        assert.deepEqual([body.width,body.height,body.model],[width,height,mode==="fast"?"video-fast":"video-cinema-a"]);
        assert.deepEqual(extractUsage(ctx),{seconds:4,resolution_tier:resolution.toLowerCase()});
      }
    });
  }
  test(model + " defaults to 768P and rejects invalid tiers",()=>{
    const ctx={model,requestBody:{model,prompt:"ok"}};
    assert.equal(extractUsage(ctx).resolution_tier,"768p");
    for(const resolution of [null, "", "720P", "2K", 480, ["4K"],"constructor","__proto__"]){
      assert.throws(()=>extractUsage({...ctx,requestBody:{...ctx.requestBody,resolution}}));
    }
  });
}

// extractUsage
test("extractUsage returns seconds only (no resolution field)", () => {
  const u = extractUsage({
    usagePurpose: "pre_check",
    model: "video-minimaxH3-fast-768p",
    upstreamModel: "video-minimaxH3-fast-768p",
    requestBody: { model: "video-minimaxH3-fast-768p", prompt: "test", duration: 7 },
  });
  assert.equal(u.seconds, 7);
  assert.equal(u.resolution, undefined);
});

test("extractUsage returns null for billing_ratios", () => {
  const u = extractUsage({ usagePurpose: "billing_ratios", model: "video-minimaxH3-fast-768p",
    upstreamModel: "video-minimaxH3-fast-768p", requestBody: { prompt: "x", duration: 5 } });
  assert.equal(u, null);
});

// buildSubmitRequest - resolution from model name
test("fast-768p sends correct width/height to upstream", () => {
  const r = buildSubmitRequest({
    baseUrl: "https://api.shanju.media", apiKey: "k",
    model: "video-minimaxH3-fast-768p", upstreamModel: "video-minimaxH3-fast-768p",
    publicTaskId: "tid-1",
    requestBody: { model: "video-minimaxH3-fast-768p", prompt: "test", duration: 5 },
  });
  assert.equal(r.body.width, 1344);
  assert.equal(r.body.height, 768);
  assert.equal(r.body.model, "video-fast");
});

test("fast-480p sends correct width/height", () => {
  const r = buildSubmitRequest({
    baseUrl: "https://api.shanju.media", apiKey: "k",
    model: "video-minimaxH3-fast-480p", upstreamModel: "video-minimaxH3-fast-480p",
    publicTaskId: "tid-2",
    requestBody: { model: "video-minimaxH3-fast-480p", prompt: "test", duration: 3 },
  });
  assert.equal(r.body.width, 832);
  assert.equal(r.body.height, 480);
  assert.equal(r.body.model, "video-fast");
});

test("fast-1080p sends 1920x1080", () => {
  const r = buildSubmitRequest({
    baseUrl: "https://api.shanju.media", apiKey: "k",
    model: "video-minimaxH3-fast-1080p", upstreamModel: "video-minimaxH3-fast-1080p",
    publicTaskId: "tid-3",
    requestBody: { model: "video-minimaxH3-fast-1080p", prompt: "test", duration: 5 },
  });
  assert.equal(r.body.width, 1920);
  assert.equal(r.body.height, 1080);
});

test("fast-4k sends 3840x2160", () => {
  const r = buildSubmitRequest({
    baseUrl: "https://api.shanju.media", apiKey: "k",
    model: "video-minimaxH3-fast-4k", upstreamModel: "video-minimaxH3-fast-4k",
    publicTaskId: "tid-4",
    requestBody: { model: "video-minimaxH3-fast-4k", prompt: "test", duration: 5 },
  });
  assert.equal(r.body.width, 3840);
  assert.equal(r.body.height, 2160);
});

test("cinema-768p maps upstream to video-cinema-a", () => {
  const r = buildSubmitRequest({
    baseUrl: "https://api.shanju.media", apiKey: "k",
    model: "video-minimaxH3-cinema-768p", upstreamModel: "video-minimaxH3-cinema-768p",
    publicTaskId: "tid-5",
    requestBody: { model: "video-minimaxH3-cinema-768p", prompt: "test", duration: 5 },
  });
  assert.equal(r.body.model, "video-cinema-a");
  assert.equal(r.body.width, 1344);
});

test("duration out of range throws", () => {
  assert.throws(() => buildSubmitRequest({
    baseUrl: "https://api.shanju.media", apiKey: "k",
    model: "video-minimaxH3-fast-768p", upstreamModel: "video-minimaxH3-fast-768p",
    publicTaskId: "tid-6",
    requestBody: { model: "video-minimaxH3-fast-768p", prompt: "test", duration: 20 },
  }), /Duration/);
});

test("missing prompt throws", () => {
  assert.throws(() => buildSubmitRequest({
    baseUrl: "https://api.shanju.media", apiKey: "k",
    model: "video-minimaxH3-fast-768p", upstreamModel: "video-minimaxH3-fast-768p",
    publicTaskId: "tid-7",
    requestBody: { model: "video-minimaxH3-fast-768p" },
  }), /prompt/);
});

// parseSubmitResponse
test("parseSubmitResponse extracts task_id", () => {
  const r = parseSubmitResponse({}, { body: { task_id: "task-abc-123" } });
  assert.equal(r.taskId, "task-abc-123");
});

// buildQueryRequest
test("buildQueryRequest constructs correct URL", () => {
  const r = buildQueryRequest({ baseUrl: "https://api.shanju.media", apiKey: "k", taskId: "task-xyz" });
  assert.ok(r.url.includes("task-xyz"));
});

// parseTaskResult
test("parseTaskResult: queued → QUEUED", () => {
  const r = parseTaskResult({ taskId: "t1" }, { task_id: "t1", status: "queued" });
  assert.equal(r.status, "QUEUED");
});

test("parseTaskResult: completed → SUCCESS with url", () => {
  const r = parseTaskResult({ taskId: "t1" }, { task_id: "t1", status: "completed", url: "https://cdn.example.com/v.mp4" });
  assert.equal(r.status, "SUCCESS");
  assert.ok(r.url.startsWith("https://"));
});

test("parseTaskResult: failed → FAILURE", () => {
  const r = parseTaskResult({ taskId: "t1" }, { task_id: "t1", status: "failed", error: { message: "oops" } });
  assert.equal(r.status, "FAILURE");
  assert.ok(r.reason.includes("oops"));
});

test("status returns the signed gateway URL and content uses nested provider data", () => {
  const data = { results: [{ url: "https://cdn.example.com/v.mp4" }] };
  const result = native.status({artifacts: {video: {url: "/download"}}}, {status:"SUCCESS", data});
  assert.equal(result.url, "/download");
  const req = buildContentRequest({data, artifactKey:"video", clientRequest:{method:"GET"}});
  assert.equal(req.url, data.results[0].url);
  assert.equal(req.credentialless, true);
});

const contentContext = {
  baseUrl: meta.baseUrl, apiKey: "test-key", taskId: "public-task", upstreamTaskId: "original",
  artifactKey: "video", clientRequest: {method: "GET"},
  data: {url: meta.baseUrl + "/v1/video/generations/original/content/0?signature=test&expires=1100"},
};

function withFetch(fetch, check) {
  const previous = globalThis.utils;
  globalThis.utils = {unixNow: () => 1000, fetch};
  try { check(); } finally { globalThis.utils = previous; }
}

test("a fresh signed download can redirect without channel credentials, including through the queue", () => {
  withFetch(() => assert.fail("unexpected refresh"), () => {
    for (const baseUrl of [meta.baseUrl, "http://queue:8080"]) {
      assert.deepEqual(buildContentRequest({...contentContext, baseUrl}),
        {method:"GET", url:contentContext.data.url, credentialless:true});
    }
  });
});

test("expired and expiring links refresh just the original task and return an unsigned request for the signed file", () => {
  for (const expires of [900, 1020]) {
    const url = meta.baseUrl + "/file?expires=4600&signature=new";
    const requests = [];
    withFetch(req => {
      requests.push(req);
      return {status:200, body:{task_id:"original", status:"completed", results:[{url}]}};
    }, () => {
      const ctx = {...contentContext, clientRequest:{method:"HEAD"}, data:{url:meta.baseUrl + "/old?expires=" + expires + "&signature=test"}};
      assert.deepEqual(buildContentRequest(ctx), {method:"GET", url, credentialless:true});
      assert.deepEqual(requests, [{method:"GET", url:meta.baseUrl + "/v1/video/generations/original", headers:{Authorization:"Bearer test-key"}}]);
    });
  }
});

test("a failed refresh, mismatched task or unsafe result cannot replace an expired artifact", () => {
  const ctx = {...contentContext, data:{url:meta.baseUrl + "/old?expires=900"}};
  const ok = {task_id:"original", status:"completed", url:"https://cdn.example.com/new"};
  for (const response of [
    {status:403, body:ok}, {status:200, body:{...ok, task_id:"other"}},
    {status:200, body:{...ok, status:"queued"}}, {status:200, body:{...ok, url:"http://invalid.example/file"}},
  ]) {
    withFetch(() => response, () => assert.throws(() => buildContentRequest(ctx)));
  }
});

// listArtifacts
test("listArtifacts returns video artifact on SUCCESS", () => {
  const a = listArtifacts({ status: "SUCCESS", url: "https://cdn.example.com/v.mp4" });
  assert.equal(a.length, 1);
  assert.equal(a[0].key, "video");
});

test("listArtifacts returns empty when not SUCCESS", () => {
  assert.equal(listArtifacts({ status: "IN_PROGRESS" }).length, 0);
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
