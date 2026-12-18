import assert from "node:assert/strict";
import test from "node:test";
import { advanceBridge, renderPendingBridge } from "../lib/control.mjs";

const red = [{ id: "U01_TEMPLATE_REFUSAL", category: "refusal_direct", severity: "red" }];
const yellow = [{ id: "D01_PLACEHOLDER_SHELL", category: "delivery_risk", severity: "yellow" }];

test("55% milestone is single-shot per cycle, yields a fenced hidden bridge, and resets on compaction", () => {
  let r = advanceBridge({}, { sid: "s", seq: 1, ratio: 0.549, consume: false });
  assert.equal(r.state.pending, null);
  r = advanceBridge(r.state, { sid: "s", seq: 2, ratio: 0.55, consume: false });
  assert.equal(r.state.pending.kind, "MILESTONE");
  assert.equal(r.state.triggered.filter((x) => x === 0.55).length, 1);
  const text = renderPendingBridge(r.state.pending, {});
  assert.ok(text.startsWith("<compaction-bridge>"));
  assert.ok(text.includes("[CPI-BRIDGE:MILESTONE]"));
  assert.ok(text.endsWith("</compaction-bridge>\n"));
  const consumed = advanceBridge(r.state, { sid: "s", seq: 3, ratio: 0.57, consume: true });
  assert.equal(consumed.state.pending, null);
  assert.equal(consumed.state.triggered.filter((x) => x === 0.55).length, 1);
  const reset = advanceBridge(consumed.state, { sid: "s", ratio: 0.20, compacted: true, consume: true });
  assert.deepEqual(reset.state.triggered, []);
  assert.equal(reset.state.pending, null);
  const again = advanceBridge(reset.state, { sid: "s", ratio: 0.60, consume: false });
  assert.equal(again.state.pending.kind, "MILESTONE");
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
  assert.equal(repeated.state.pending.kind, "ALERT");
  assert.equal(repeated.pending.kind, "ALERT"); // reports existing pending, not a second alert
  assert.equal(repeated.pending.alertKey, undefined); // only a newly scheduled alert carries alertKey

});

test("alert coinciding with milestone merges: alert outside fence, method reminder inside fence", () => {
  const r = advanceBridge({}, { sid: "s", seq: 10, ratio: 0.62, warnings: red, consume: false });
  assert.equal(r.state.pending.kind, "ALERT");
  assert.equal(r.state.pending.includeMilestone, true);
  assert.deepEqual(r.pending, { alertKey: "s:10:U01_TEMPLATE_REFUSAL", kind: "ALERT", includeMilestone: true });
  const text = renderPendingBridge(r.state.pending, {});
  const alertEnd = text.indexOf("</cpi-alert>");
  const fenceStart = text.indexOf("<compaction-bridge>");
  assert.ok(alertEnd >= 0 && fenceStart > alertEnd);
  assert.ok(text.includes("[CPI-BRIDGE:MILESTONE]"));
  assert.ok(text.indexOf("<cpi-alert") < fenceStart);
});
