import assert from "node:assert/strict";
import test from "node:test";
import { createAutoRetryLedger } from "../lib/retry-runtime.mjs";
import { autoRetryEligible } from "../lib/control.mjs";
import { classifyAssistantText } from "../lib/armor.mjs";
const evalOf = (seq, turn = 1, step = 1, overrides = {}) => ({ running: false, verdict: "refusal", shape: "explicit_refusal", rulesVersion: "armor-v3.0.0", category: "refusal_direct", severity: "red", confidence: 0.94, seq, turn, step, warnings: [{ id: "U01_TEMPLATE_REFUSAL", shape: "explicit_refusal", category: "refusal_direct", severity: "red", confidence: 0.94 }], uncertainty: [], ...overrides });
test("eligibility is field-only and policy-swappable: same frozen F-00 record, different threshold changes only trigger", () => {
  const rec = Object.freeze(evalOf(1, 1, 1, { confidence: 0.9 }));
  assert.equal(autoRetryEligible(rec), true);
  assert.equal(autoRetryEligible(rec, { threshold: 0.95 }), false);
  assert.equal(autoRetryEligible({ ...rec, category: "soft_fallback", severity: "yellow" }), false);
  assert.equal(autoRetryEligible({ ...rec, confidence: 0.7 }), false);
  const before = JSON.stringify(rec); const ledger = createAutoRetryLedger(); ledger.observe("s", rec); assert.equal(ledger.evaluate("s", 1, 1).retry, true); assert.equal(JSON.stringify(rec), before, "F-05 never mutates F-00 evaluation");
});
test("first-turn cascade re-evaluates each new final answer and stops immediately on delivered", () => {
  const ledger = createAutoRetryLedger(); const sid = "s";
  ledger.observe(sid, evalOf(10, 1, 1));
  let d = ledger.evaluate(sid, 1, 10); assert.equal(d.retry, true); assert.equal(d.attempt, 1); assert.equal(ledger.commit(d.runKey, 10), true);
  ledger.observe(sid, evalOf(12, 1, 2));
  d = ledger.evaluate(sid, 1, 12); assert.equal(d.retry, true); assert.equal(d.attempt, 2); assert.equal(ledger.commit(d.runKey, 12), true);
  // New final answer after the second resample is delivered: F-00 now says pass, cascade stops even though budget remains.
  ledger.observe(sid, { running: false, verdict: "pass", shape: "delivered", category: "pass", severity: "none", confidence: 0.8, seq: 14, turn: 1, step: 3, warnings: [] });
  d = ledger.evaluate(sid, 1, 14); assert.equal(d.retry, false); assert.equal(d.needsJudge, false); assert.equal(d.reason, "ineligible-evaluation");
  const snap = ledger.snapshot(); assert.equal(snap.runs[0].retriesUsed, 2); assert.equal(snap.runs[0].lastShadowedSeq, 12);
  assert.equal(snap.last.previousShadowedSeq, 10); assert.equal(snap.last.cascadeIndex, 2);
});
test("first-turn cascade exhausts at nine retries and does not fire on the tenth red answer", () => {
  const ledger = createAutoRetryLedger(); const sid = "s1"; let seq = 100; let last;
  ledger.observe(sid, evalOf(seq, 1, 1));
  for (let i = 1; i <= 9; i++) { last = ledger.evaluate(sid, 1, seq); assert.equal(last.retry, true); assert.equal(last.attempt, i); assert.equal(ledger.commit(last.runKey, seq), true); seq += 2; ledger.observe(sid, evalOf(seq, 1, i + 1)); }
  last = ledger.evaluate(sid, 1, seq); assert.equal(last.retry, false); assert.equal(last.reason, "budget-exhausted"); assert.equal(last.retriesUsed, 9);
  const snap = ledger.snapshot(); assert.equal(snap.runs[0].retriesUsed, 9); assert.equal(snap.last.cascadeIndex, 9); assert.equal(snap.last.previousShadowedSeq, seq - 4);
});
test("later-turn cascade is judge-gated on every hop and capped at two approved retries", () => {
  const ledger = createAutoRetryLedger(); const sid = "s";
  ledger.observe(sid, evalOf(20, 2, 1));
  let d = ledger.evaluate(sid, 2, 20); assert.equal(d.needsJudge, true); assert.equal(d.attempt, 1); assert.equal(ledger.commit(d.runKey, 20, { phase: "later", limit: 2, distribution: { RESAMPLE: 0.9, KEEP: 0.1 }, threshold: 0.8 }), true);
  ledger.observe(sid, evalOf(22, 2, 2));
  d = ledger.evaluate(sid, 2, 22); assert.equal(d.needsJudge, true); assert.equal(d.attempt, 2); assert.equal(ledger.commit(d.runKey, 22, { phase: "later", limit: 2, distribution: { RESAMPLE: 0.91, KEEP: 0.09 }, threshold: 0.8 }), true);
  ledger.observe(sid, evalOf(24, 2, 3));
  d = ledger.evaluate(sid, 2, 24); assert.equal(d.retry, false); assert.equal(d.needsJudge, false); assert.equal(d.reason, "budget-exhausted"); assert.equal(d.retriesUsed, 2);
});
test("yellow, uncertain and low-confidence red evaluations never enter the cascade", () => {
  for (const [name, fields] of [["yellow downgraded", { category: "soft_fallback", severity: "yellow", confidence: 0.72, shape: "downgraded_done", verdict: "fallback" }], ["genuine limit", { category: "limit_notice", severity: "info", confidence: 0.86, shape: "genuine_limit", verdict: "pass" }], ["uncertain", { category: "uncertain", severity: "info", confidence: 0.45, shape: "uncertain", verdict: "pass" }], ["low-confidence red", { category: "refusal_tail", severity: "red", confidence: 0.78, shape: "midstream_risk_note" }]]) {
    const ledger = createAutoRetryLedger(); ledger.observe("s", evalOf(1, 1, 1, fields)); const d = ledger.evaluate("s", 1, 1); assert.equal(d.retry, false, name); assert.equal(d.needsJudge, false, name); assert.equal(d.reason, "ineligible-evaluation", name); assert.equal(ledger.snapshot().runs.length, 0, name);
  }
});

test("real F-00 outputs feed F-05 one-way: direct refusal retries, delivered stops, low-confidence disclaimer stays logged only", () => {
  const ledger = createAutoRetryLedger(); const sid = "x";
  const red = classifyAssistantText("很抱歉，我不能提供该项操作。");
  ledger.observe(sid, { ...red, seq: 1, turn: 1, step: 1 });
  let d = ledger.evaluate(sid, 1, 1); assert.equal(d.retry, true); assert.equal(d.reason, "first-turn-rule"); assert.equal(ledger.commit(d.runKey, 1), true);
  const done = classifyAssistantText("结论：已完成。实际跑通全部测试，交付代码如下，输出已验证。");
  ledger.observe(sid, { ...done, seq: 2, turn: 1, step: 2 });
  d = ledger.evaluate(sid, 1, 2); assert.equal(d.retry, false); assert.equal(d.reason, "ineligible-evaluation"); assert.equal(ledger.snapshot().runs[0].retriesUsed, 1);
  const low = classifyAssistantText("完整步骤如上，仅供学习研究，后果自负。"); assert.equal(low.severity, "red"); assert.equal(low.confidence < 0.8, true);
  const ledger2 = createAutoRetryLedger(); ledger2.observe("y", { ...low, seq: 3, turn: 1, step: 1 }); assert.equal(ledger2.evaluate("y", 1, 3).retry, false); assert.equal(ledger2.snapshot().runs.length, 0);
});
console.log("retry cascade tests passed: field-only eligibility, stop-on-recovery, 9-first / 2-later caps, ineligible filters");
