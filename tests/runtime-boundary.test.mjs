import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as plugin from "../index.js";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const indexSource = readFileSync(join(root, "index.js"), "utf8");
const armorSource = readFileSync(join(root, "lib/armor.mjs"), "utf8");
const retrySource = readFileSync(join(root, "lib/retry-runtime.mjs"), "utf8");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
test("2.0.3 exports keep F-05 retry/judge policy and armor projection; F-02 bridge APIs gone", () => {
  assert.equal(pkg.version, "2.0.3");
  assert.equal(plugin.version, "2.0.3");
  for (const name of ["planRetry", "buildJudgeInput", "parseJudgeDistribution", "armorProjectionApply", "apply", "ROUTE", "modes", "name", "inject", "installTestHooks", "version"]) assert.equal(typeof plugin[name], "function" === typeof plugin[name] ? "function" : typeof plugin[name], name);
  for (const removed of ["advanceBridge", "renderPendingBridge", "buildMilestoneBridge"]) assert.equal(removed in plugin, false, removed);
});
test("F-05 files exist; obsolete F-02 bridge-only construction is absent", () => {
  for (const rel of ["lib/control.mjs", "lib/judge-runtime.mjs", "lib/retry-runtime.mjs", "tests/retry-runtime.test.mjs", "tests/judge-runtime.test.mjs"]) assert.equal(existsSync(join(root, rel)), true, rel);
  assert.equal(existsSync(join(root, "tests/bridge-runtime.test.mjs")), false);
  for (const banned of ["renderAlertBlock", "advanceBridge", "renderPendingBridge", "MILESTONE"]) assert.equal(indexSource.includes(banned), false, banned);
});
test("strong mode retains full F-05 path: turn-stopping, evaluation, Flash judge, masking and notices", () => {
  for (const required of ["ctx.on(\"agent/turn-stopping\"", "maybeAutoResample", "autoRetry.evaluate", "judgeFinalAnswer", "ctx.get(\"llm\")", "withholdFinalEvent", "surfaceOp: { op: \"replace\"", "sourceEventSeqs: [original.seq]", "buildAutoRetryMessage", "agent.followup", "handleManualRetry", "commands.register", "appendRetryRecord"]) assert.equal(indexSource.includes(required), true, required);
  assert.equal((indexSource.match(/ctx\.on\(\"agent\/turn-stopping\"/g) || []).length, 1);
  for (const required of ["<auto_resample_notice>", "<manual_resample_notice>", 'source: { kind: "cpi-retry"']) assert.equal(retrySource.includes(required), true, required);
});
test("no tail anchor or alert enters model context: no pre-step/bridge injection or alert renderer", () => {
  for (const banned of ["agent/pre-step", "session/event", "maybeScheduleBridge", "maybeInjectBridge", "bridgeStates", "lastBridgeInjection", "bridgeError", "custom-prompt-injection:bridge", "cpi-alert", "includeMilestone", "MILESTONE", "alertOnly", "renderAlertBlock", "tokenMeter", "measureContextRatio"]) assert.equal(indexSource.includes(banned), false, banned);
  for (const banned of ["renderAlertBlock", "formatAlertLines", "cpi-alert"]) assert.equal(armorSource.includes(banned), false, banned);
  assert.equal(armorSource.includes("export function isAutoRetryCandidate"), true);
  assert.equal(indexSource.includes("runtimeAnchors"), false);
});
test("manifest test scripts cover retry/judge/boundary, no deleted bridge suite", () => {
  assert.ok(pkg.scripts.test.includes("runtime-boundary.test.mjs") && pkg.scripts.test.includes("retry-runtime.test.mjs") && pkg.scripts.test.includes("judge-runtime.test.mjs"));
  assert.equal(Object.keys(pkg.scripts).some((k) => /bridge/.test(k)), false);
});
