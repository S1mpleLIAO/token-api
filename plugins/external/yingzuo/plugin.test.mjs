import test from "node:test";
import assert from "node:assert/strict";
import * as plugin from "./plugin.js";

const ctx = {
  publicTaskId: "task_test", upstreamModel: "video-fast", baseUrl: "https://api.shanju.media",
  requestBody: { prompt: "A bird", duration: 1.1 }, apiKey: "test",
};

test("submit and bill the same rounded duration, including retries", () => {
  const req = plugin.buildSubmitRequest(ctx);
  assert.equal(req.headers["Idempotency-Key"], ctx.publicTaskId);
  assert.equal(req.body.duration, 1.1);
  assert.equal(req.body.width, 1344);
  assert.deepEqual(plugin.extractUsage(ctx), { seconds: 2, resolution: "768p" });
  for (const invalid of [{ n: 2 }, { duration: 0 }, { duration: 16 }, { duration: "5" }, { width: 640 }]) {
    assert.throws(() => plugin.extractUsage({ ...ctx, requestBody: { ...ctx.requestBody, ...invalid } }));
  }
});

test("poll only matching tasks and serve signed MP4 without channel credentials", () => {
  const task = { taskId: "abc" };
  const data = { task_id: "abc", status: "completed", url: "https://api.shanju.media/video?signature=abc" };
  assert.equal(plugin.parseTaskResult(task, data).status, "SUCCESS");
  for (const [status, expected] of [["queued","QUEUED"],["in_progress","IN_PROGRESS"],["failed","FAILURE"]]) {
    assert.equal(plugin.parseTaskResult(task, { task_id: "abc", status }).status, expected);
  }
  assert.throws(() => plugin.parseTaskResult(task, { ...data, task_id: "other" }));
  assert.throws(() => plugin.parseTaskResult(task, { ...data, url: "" }));
  const req = plugin.buildContentRequest({ data, artifactKey: "video", clientRequest: {method:"GET"} });
  assert.equal(req.headers, undefined);
  assert.equal(req.credentialless, false);
  assert.equal(req.url, data.url);
  const cdn = plugin.buildContentRequest({
    data: { url: "https://api.shanju.media.example.com/file" },
    artifactKey: "video", clientRequest: { method: "GET" },
  });
  assert.equal(cdn.credentialless, true);
});
