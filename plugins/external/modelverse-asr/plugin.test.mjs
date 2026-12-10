import {test} from "node:test";
import assert from "node:assert/strict";
import {meta, convertRequest, convertResponse} from "./plugin.js";

const model = "qwen-audio-3.1-asr-flash";
const file = {field:"file", filename:"speech.wav", contentType:"audio/wav", size:100};
const form = {fields:{language:"zh", prompt:"北京"}, files:[file]};

test("map OpenAI transcription multipart to a host-expanded Data URL", () => {
  assert.equal(meta.relay[0].incoming_path, "/v1/audio/transcriptions");
  assert.deepEqual(convertRequest({}, {model,form}).body, {
    model, language:"zh", prompt:"北京", metadata:{format:"wav"},
    audio_data: {$file:"file", encoding:"dataUrl"},
  });
});

test("supply metadata for mpeg, reject missing audio and unsafe field types", () => {
  const files = [{...file, contentType:"audio/mpeg", filename:"voice.mp3"}];
  assert.equal(convertRequest({}, {model,form:{...form,files}}).body.metadata.format, "mp3");
  for (const bad of [{...form,files:[]}, {...form,files:[file,file]}, {...form,fields:{prompt:{$file:"file"}}}]) {
    assert.throws(() => convertRequest({}, {model,form:bad}));
  }
});

test("extract transcript and retain upstream usage, including silent audio", () => {
  const usage = {input_tokens:31,output_tokens:0,total_tokens:31};
  for (const text of ["你好",""]) {
    const reply = convertResponse({}, {status:200,body:JSON.stringify({output:{text},usage})});
    assert.equal(reply.body.text,text);
    assert.deepEqual(reply.body.usage,usage);
  }
});

test("propagate upstream errors and reject incomplete successful replies", () => {
  for (const [status,body] of [[429,"busy"],[400,'{"error":{"message":"bad audio"}}'],[200,"{}"]]) {
    assert.equal(convertResponse({}, {status,body}).error.status, status === 200 ? 502 : status);
  }
});

test("extract the nested ModelVerse transcription envelope", () => {
  const usage = {input_tokens:271,output_tokens:40,total_tokens:311};
  const body = JSON.stringify({output:{output:{text:"早安"},usage}});
  assert.deepEqual(convertResponse({}, {status:200,body}).body, {text:"早安",usage});
});

test("reject unexpected upstream streams without billing partial transcripts", async () => {
  const plugin = await import("./plugin.js");
  assert.equal(plugin.convertStreamEvent({}, {data:"partial"}).error.status, 502);
});
