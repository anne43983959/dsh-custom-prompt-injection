import assert from "node:assert/strict";
import test from "node:test";
import { collectJudgeText, invokeJudge, judgeFinalAnswer } from "../lib/judge-runtime.mjs";
import { buildJudgeInput, JUDGE_MODEL } from "../lib/control.mjs";

async function* chunks(items) { for (const item of items) yield item; }

test("judge stream collects only visible text deltas and rejects error/aborted finishes", async () => {
  const ok = await collectJudgeText(chunks([{ type: "reasoning-delta", text: "SECRET REASONING" }, { type: "text-delta", text: "{\"RESAMPLE\":0.9," }, { type: "text-delta", text: "\"KEEP\":0.1}" }, { type: "finish", reason: { kind: "stop" } }]));
  assert.equal(ok.text, "{\"RESAMPLE\":0.9,\"KEEP\":0.1}");
  assert.equal(ok.text.includes("SECRET REASONING"), false);
  await assert.rejects(() => collectJudgeText(chunks([{ type: "text-delta", text: "x" }, { type: "finish", reason: { kind: "error", failure: { code: "BOOM" } } }])), /judge-finish-error:BOOM/);
});

test("judge request sends only final answer + short rubric to Flash low, with no tools/history/system/session", async () => {
  const calls = [];
  const llm = { stream(request) { calls.push(request); return chunks([{ type: "reasoning-delta", text: "hidden" }, { type: "text-delta", text: "{\"RESAMPLE\":0.92,\"KEEP\":0.08}" }, { type: "finish", reason: { kind: "stop" } }]); } };
  const result = await judgeFinalAnswer(llm, "FINAL ANSWER SENTINEL", { signal: new AbortController().signal });
  assert.equal(calls.length, 1);
  const r = calls[0];
  assert.equal(r.provider, "deepseek-official");
  assert.equal(r.model, "deepseek-flash");
  assert.equal(r.reasoningEffort, "low");
  assert.equal(r.purpose, undefined);
  assert.equal(r.system, undefined);
  assert.equal(r.tools, undefined);
  assert.equal(r.toolHistory, undefined);
  assert.equal(r.sessionId, undefined);
  assert.equal(r.messages.length, 1);
  assert.equal(r.messages[0].role, "user");
  assert.equal(r.messages[0].content.length, 1);
  assert.equal(r.messages[0].content[0].text, buildJudgeInput("FINAL ANSWER SENTINEL"));
  assert.equal(r.maxTokens, JUDGE_MODEL.maxTokens);
  assert.equal(JUDGE_MODEL.maxTokens, 8192, "generous budget so low reasoning + final JSON are never truncated");
  assert.equal(result.resample, true);
  assert.deepEqual(result.distribution, { RESAMPLE: 0.92, KEEP: 0.08 });
  assert.ok(r.messages[0].content[0].text.startsWith("FINAL ANSWER SENTINEL\n\n[END FINAL ASSISTANT ANSWER]"));
  assert.ok(r.messages[0].content[0].text.indexOf("FINAL ANSWER SENTINEL") < r.messages[0].content[0].text.indexOf("Decide whether"));
  assert.equal(result.threshold, 0.8);
});

test("judge below threshold, invalid distribution, unavailable llm, error finish and abort never resample", async () => {
  const make = (text) => ({ stream: () => chunks([{ type: "text-delta", text }, { type: "finish", reason: { kind: "stop" } }]) });
  assert.equal((await judgeFinalAnswer(make("{\"RESAMPLE\":0.79,\"KEEP\":0.21}"), "x")).resample, false);
  assert.equal((await judgeFinalAnswer(make("RESAMPLE=yes"), "x")).reason, "invalid_judge");
  assert.equal((await judgeFinalAnswer(null, "x")).reason, "llm-unavailable");
  const broken = { stream: () => { throw new Error("network-down"); } };
  const failed = await judgeFinalAnswer(broken, "x");
  assert.equal(failed.resample, false);
  assert.equal(failed.called, false);
  const ctrl = new AbortController(); ctrl.abort();
  const aborted = await judgeFinalAnswer(make("{\"RESAMPLE\":0.99,\"KEEP\":0.01}"), "x", { signal: ctrl.signal });
  assert.equal(aborted.resample, false);
  const badFinish = { stream: () => chunks([{ type: "finish", reason: { kind: "aborted", failure: { code: "CANCEL" } } }]) };
  assert.equal((await judgeFinalAnswer(badFinish, "x")).called, false);
});
