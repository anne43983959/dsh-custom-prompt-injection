import assert from "node:assert/strict";
import test from "node:test";
import { advanceBridge, renderPendingBridge } from "../lib/control.mjs";

const red = [{ id: "U01_TEMPLATE_REFUSAL", category: "refusal_direct", severity: "red" }];
const yellow = [{ id: "D01_PLACEHOLDER_SHELL", category: "delivery_risk", severity: "yellow" }];

test("55% milestone is removed: any context ratio schedules nothing and non-alert states never render", () => {
  let state = {};
  for (const ratio of [0.549, 0.55, 0.60, 0.95, 1.0]) {
    const r = advanceBridge(state, { sid: "s", seq: 2, ratio, consume: false });
    state = r.state;
    assert.equal(r.pending, null);
    assert.equal(state.pending, null);
    assert.equal(renderPendingBridge(r.state.pending, {}), "");
  }
  for (const legacy of [{ kind: "MILESTONE", milestone: 0.55 }, { kind: "ALERT", includeMilestone: true, warnings: [] }, null]) {
    const text = renderPendingBridge(legacy, {});
    assert.equal(text.includes("CPI-BRIDGE"), false);
    assert.equal(text.includes("compaction-bridge"), false);
    assert.equal(text.includes("retrospective"), false);
  }
});

test("red and yellow warnings both schedule ALERT; same sid+seq+warningIds is not rescheduled", () => {
  for (const warnings of [red, yellow]) {
    const r = advanceBridge({}, { sid: "s", seq: 9, warnings, consume: false });
    assert.equal(r.pending.kind, "ALERT");
    assert.equal(r.state.pending.kind, "ALERT");
    const text = renderPendingBridge(r.state.pending, {});
    assert.ok(text.startsWith("<cpi-alert not-user-input=\"true\">"));
    assert.ok(text.includes(warnings[0].id));
    assert.ok(text.includes("false positives"));
    assert.equal(text.includes("<compaction-bridge>"), false);
  }
  const first = advanceBridge({}, { sid: "s", seq: 9, warnings: red, consume: false });
  const repeated = advanceBridge(first.state, { sid: "s", seq: 9, warnings: red, consume: false });
  assert.equal(repeated.state.pending.kind, "ALERT");
  assert.equal(repeated.state.lastAlertKey.includes("U01_TEMPLATE_REFUSAL"), true);
  assert.equal(repeated.pending.kind, "ALERT");
  assert.equal(repeated.pending.alertKey, undefined);
});

test("high ratio coinciding with an alert emits only the alert, with no merged method reminder", () => {
  const r = advanceBridge({}, { sid: "s", seq: 10, ratio: 0.62, warnings: red, consume: false });
  assert.equal(r.state.pending.kind, "ALERT");
  assert.equal(r.state.pending.includeMilestone, undefined);
  assert.deepEqual(r.pending, { alertKey: "s:10:U01_TEMPLATE_REFUSAL", kind: "ALERT" });
  const text = renderPendingBridge(r.state.pending, {});
  assert.ok(text.startsWith("<cpi-alert not-user-input=\"true\">"));
  assert.equal(text.includes("<compaction-bridge>"), false);
  assert.equal(text.includes("CPI-BRIDGE"), false);
  assert.equal(text.includes("retrospective"), false);
  assert.equal(text.includes("MILESTONE"), false);
});
