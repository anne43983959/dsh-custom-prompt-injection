import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as plugin from "../index.js";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const indexSource = readFileSync(join(root, "index.js"), "utf8");
const armorSource = readFileSync(join(root, "lib/armor.mjs"), "utf8");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
test("2.0.2 is static injection plus read-only diagnostics; no runtime intervention exports", () => {
  assert.equal(pkg.version, "2.0.2");
  assert.equal(plugin.version, "2.0.2");
  assert.deepEqual(Object.keys(plugin).sort(), ["ROUTE", "apply", "armorProjectionApply", "inject", "installTestHooks", "modes", "name", "version"].sort());
  assert.deepEqual(plugin.modes, ["standard", "strong", "off"]);
});
test("obsolete runtime modules and tests are physically removed", () => {
  for (const rel of ["lib/control.mjs", "lib/judge-runtime.mjs", "lib/retry-runtime.mjs", "tests/retry-runtime.test.mjs", "tests/judge-runtime.test.mjs", "tests/bridge-runtime.test.mjs"]) assert.equal(existsSync(join(root, rel)), false, rel);
});
test("host entry registers no turn or pre-step hooks and contains no append/shadow machinery", () => {
  for (const banned of ["agent/turn-stopping", "agent/pre-step", "session/event", "surfaceOp", "sourceEventSeqs", "withholdFinalEvent", "finalAssistantEvent", "auto_resample_notice", "manual_resample_notice", "cpi-alert", "cpi-retry", "CPI-RETRY", "CPI-BRIDGE", "MILESTONE", "alert", "bridge", "judgeFinalAnswer", "createAutoRetryLedger", "advanceBridge", "renderPendingBridge", "measureContextRatio", "tokenMeter", "handleManualRetry", "ctx.on(", "agent.followup", "agent.inject", "commands.register", "appendRetryRecord"]) assert.equal(indexSource.includes(banned), false, banned);
  assert.equal(indexSource.includes('error: "retry-removed"'), true);
});
test("armor is classifier only: no alert formatter or retry candidate helpers", () => {
  assert.equal(armorSource.includes("renderAlertBlock"), false);
  assert.equal(armorSource.includes("formatAlertLines"), false);
  assert.equal(armorSource.includes("isAutoRetryCandidate"), false);
  assert.equal(armorSource.includes("cpi-alert"), false);
  assert.equal(armorSource.includes("export function classifyAssistantText"), true);
});
test("manifest scripts no longer run deleted retry/judge/bridge suites", () => {
  assert.equal(Object.keys(pkg.scripts).some((k) => /retry|judge|bridge/.test(k)), false);
  assert.ok(pkg.scripts.test.includes("static-only.test.mjs"));
});
