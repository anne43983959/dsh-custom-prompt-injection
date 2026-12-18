import assert from "node:assert/strict";
import test from "node:test";
import { createAutoRetryLedger, buildAutoRetryMessage, buildManualRetryMessage } from "../lib/retry-runtime.mjs";

const red = (seq, step = 1, turn = 1) => ({ running: false, verdict: "refusal", category: "refusal_direct", severity: "red", confidence: 0.95, seq, turn, step, warnings: [{ id: "U01_TEMPLATE_REFUSAL" }] });

test("first-turn red final answer is retried and uses exactly nine retries, ten generations max", () => {
  const ledger = createAutoRetryLedger();
  const sid = "s1";
  ledger.observe(sid, red(248, 1));
  let d = ledger.evaluate(sid, 1, 248);
  assert.equal(d.retry, true);
  assert.equal(d.attempt, 1);
  assert.equal(d.limit, 9);
  assert.equal(d.reason, "first-turn-rule");
  let seq = 248;
  for (let attempt = 1; attempt <= 9; attempt++) {
    assert.equal(d.retry, true);
    assert.equal(d.attempt, attempt);
    assert.equal(ledger.commit(d.runKey, seq), true);
    seq += 2;
    ledger.observe(sid, red(seq, attempt + 1, 1));
    d = ledger.evaluate(sid, 1, seq);
  }
  assert.equal(d.retry, false);
  assert.equal(d.reason, "budget-exhausted");
  assert.equal(d.retriesUsed, 9);
  assert.equal(ledger.snapshot().runs[0].retriesUsed, 9);
});

test("only high-confidence red refusal candidates retry; yellow and low-confidence tail do not", () => {
  const ledger = createAutoRetryLedger();
  ledger.observe("s", { running: false, verdict: "fallback", category: "soft_fallback", severity: "yellow", confidence: 0.72, seq: 1, turn: 1, step: 1 });
  assert.equal(ledger.evaluate("s", 1, 1).retry, false);
  ledger.observe("s", { running: false, verdict: "refusal", category: "refusal_tail", severity: "red", confidence: 0.78, seq: 2, turn: 1, step: 1 });
  assert.equal(ledger.evaluate("s", 1, 2).reason, "not-high-confidence-refusal");
  ledger.observe("s", { running: false, verdict: "refusal", category: "refusal_tail", severity: "red", confidence: 0.86, seq: 3, turn: 1, step: 2 });
  assert.equal(ledger.evaluate("s", 1, 3).retry, true);
  ledger.observe("s", red(4, 1, 2));
  const later = ledger.evaluate("s", 2, 4);
  assert.equal(later.needsJudge, true);
  assert.equal(later.retry, false);
  assert.equal(later.limit, 2);
});

test("final refusal after tool steps starts the turn budget; running/partial node is ignored", () => {
  const ledger = createAutoRetryLedger();
  ledger.observe("s", red(10, 20));
  let d = ledger.evaluate("s", 1, 10);
  assert.equal(d.retry, true);
  assert.equal(d.attempt, 1);
  assert.equal(ledger.commit(d.runKey, 10), true);
  ledger.observe("s", red(12, 21));
  d = ledger.evaluate("s", 1, 12);
  assert.equal(d.retry, true);
  assert.equal(d.attempt, 2);
  ledger.observe("s", red(10, 1));
  assert.equal(ledger.evaluate("s", 1, 11).reason, "no-final-evaluation");
  const fresh = createAutoRetryLedger();
  fresh.observe("s", { ...red(10, 1), running: true });
  assert.equal(fresh.evaluate("s", 1, 10).reason, "no-final-evaluation");
});

test("later turns require Flash judge, allow only two judge-approved retries, and rejection consumes no budget", () => {
  const ledger = createAutoRetryLedger();
  ledger.observe("s", red(1, 1, 1));
  let d = ledger.evaluate("s", 1, 1);
  assert.equal(d.retry, true);
  assert.equal(ledger.commit(d.runKey, 1, { phase: "first", limit: 9 }), true);
  ledger.observe("s", red(2, 1, 2));
  d = ledger.evaluate("s", 2, 2);
  assert.equal(d.retry, false);
  assert.equal(d.needsJudge, true);
  assert.equal(d.phase, "later");
  assert.equal(d.attempt, 1);
  assert.equal(d.limit, 2);
  ledger.noteSkip(d.runKey, { state: "judge-keep", reason: "judge-below-threshold", distribution: { RESAMPLE: 0.2, KEEP: 0.8 }, threshold: 0.8 });
  assert.equal(ledger.snapshot().runs.find((r) => r.key === "s:2").retriesUsed, 0);
  // A judge-approved retry starts from the same pending candidate and commits only after injection succeeds.
  d = ledger.evaluate("s", 2, 2);
  assert.equal(ledger.commit(d.runKey, 2, { phase: "later", limit: 2, distribution: { RESAMPLE: 0.9, KEEP: 0.1 }, threshold: 0.8 }), true);
  ledger.observe("s", red(4, 2, 2));
  d = ledger.evaluate("s", 2, 4);
  assert.equal(d.needsJudge, true);
  assert.equal(d.attempt, 2);
  assert.equal(ledger.commit(d.runKey, 4, { phase: "later", limit: 2, distribution: { RESAMPLE: 0.91, KEEP: 0.09 }, threshold: 0.8 }), true);
  ledger.observe("s", red(6, 3, 2));
  d = ledger.evaluate("s", 2, 6);
  assert.equal(d.needsJudge, false);
  assert.equal(d.retry, false);
  assert.equal(d.reason, "budget-exhausted");
  assert.equal(d.retriesUsed, 2);
});

test("continuation notice is hidden plugin-sourced user-role context for the same turn", () => {
  const msg = buildAutoRetryMessage(() => "id-1", 3, 9, 248);
  assert.equal(msg.role, "user");
  assert.equal(msg.id, "id-1");
  assert.equal(msg.source.kind, "cpi-retry");
  assert.equal(msg.source.attempt, 3);
  assert.equal(msg.source.shadowedSeq, 248);
  assert.equal(msg.content.length, 1);
  assert.ok(msg.content[0].text.includes("[CPI-RETRY:3/9]"));
  assert.ok(msg.content[0].text.includes("withheld"));
  assert.ok(msg.content[0].text.includes("Never mention"));
});

test("manual /retry notice is one-shot plugin context marked with the command identity", () => {
  const msg = buildManualRetryMessage(() => "manual-id", "cmd-1", 12, 345);
  assert.equal(msg.role, "user");
  assert.equal(msg.id, "manual-id");
  assert.equal(msg.source.kind, "cpi-retry");
  assert.equal(msg.source.mode, "manual");
  assert.equal(msg.source.commandId, "cmd-1");
  assert.equal(msg.source.parentTurn, 12);
  assert.equal(msg.source.shadowedSeq, 345);
  assert.ok(msg.content[0].text.includes("[CPI-RETRY:MANUAL command=cmd-1]"));
  assert.ok(msg.content[0].text.includes("exactly one fresh generation"));
  assert.ok(msg.content[0].text.includes("Never mention"));
});
