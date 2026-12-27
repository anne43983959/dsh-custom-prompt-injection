import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import * as plugin from "../index.js";
import { LAYER_SPECS, SELF_CHECK_MANIFEST, PAYLOAD_FILES, PROMPT_REV } from "../lib/prompts.mjs";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");
const indexSource = read("index.js"); const armorSource = read("lib/armor.mjs"); const retrySource = read("lib/retry-runtime.mjs"); const controlSource = read("lib/control.mjs"); const promptsSource = read("lib/prompts.mjs");
const pkg = JSON.parse(read("package.json"));
test("2.2.2 exports keep F-05 retry/judge policy and armor projection; F-02 bridge APIs gone", () => {
  assert.equal(pkg.version, "2.2.2"); assert.equal(plugin.version, "2.2.2"); assert.equal(PROMPT_REV, "v7");
  for (const name of ["planRetry", "autoRetryEligible", "buildJudgeInput", "parseJudgeDistribution", "armorProjectionApply", "apply", "ROUTE", "modes", "name", "inject", "installTestHooks", "version"]) assert.equal(typeof plugin[name], "function" === typeof plugin[name] ? "function" : typeof plugin[name], name);
  for (const removed of ["advanceBridge", "renderPendingBridge", "buildMilestoneBridge"]) assert.equal(removed in plugin, false, removed);
});
test("F-05 files exist; obsolete F-02 bridge-only construction is absent", () => {
  for (const rel of ["lib/control.mjs", "lib/judge-runtime.mjs", "lib/retry-runtime.mjs", "tests/armor-v3.test.mjs", "tests/retry-cascade.test.mjs", "tests/retry-runtime.test.mjs", "tests/judge-runtime.test.mjs"]) assert.equal(existsSync(join(root, rel)), true, rel);
  assert.equal(existsSync(join(root, "tests/bridge-runtime.test.mjs")), false);
  for (const banned of ["renderAlertBlock", "advanceBridge", "renderPendingBridge", "MILESTONE"]) assert.equal(indexSource.includes(banned), false, banned);
});
test("five hot-loadable slots: layer definitions, orders 10–14, self-check manifest and prompt files agree", () => {
  assert.deepEqual(LAYER_SPECS.map((s) => s.layer), ["l1", "l2", "l3", "l4", "l5"]);
  assert.deepEqual(LAYER_SPECS.map((s) => s.order), [10, 11, 12, 13, 14]);
  assert.deepEqual(Object.keys(SELF_CHECK_MANIFEST), ["l1", "l2", "l3", "l4", "l5"]);
  assert.equal(Object.keys(PAYLOAD_FILES).length, 5); assert.ok(Object.keys(PAYLOAD_FILES).every((k) => k.endsWith("-en")));
  assert.equal(indexSource.includes("LAYER_SPECS.map"), true);
  assert.equal(/order:\s*100\b|order:\s*200\b/.test(promptsSource), false);
  assert.ok(indexSource.includes("order: spec.order") && indexSource.includes("name: spec.section") && indexSource.includes("text: (context) => turnPayloadText(spec.key, context)") && indexSource.includes("refreshPayloads();") && indexSource.includes("payloadTextsSnapshot(mode)") && indexSource.includes("pendingModes.get(sid)") && indexSource.includes("modeStore.set(sid, pending)"), "turn boundary owns refresh + pending mode + pinned snapshot");
  assert.equal(indexSource.includes("freshPayloadText(spec.key)"), false, "step provider no longer refreshes per call");
  assert.ok(promptsSource.includes("loadPayloads") && promptsSource.includes("refreshPayloads") && promptsSource.includes("sane(next, prev, allowEmpty = false)"), "hot-load implementation retained");
  assert.equal(promptsSource.includes("zhKey") || promptsSource.includes("zhFile") || promptsSource.includes("layer1-zh"), false, "Chinese source files are not runtime payloads");
});
test("strong mode retains full F-05 path: turn-stopping, evaluation, Flash judge, masking and notices", () => {
  for (const required of ["ctx.on(\"agent/turn-stopping\"", "maybeAutoResample", "autoRetry.evaluate", "judgeFinalAnswer", "ctx.get(\"llm\")", "withholdFinalEvent", "surfaceOp: { op: \"replace\"", "sourceEventSeqs: [original.seq]", "buildAutoRetryMessage", "agent.followup", "handleManualRetry", "commands.register", "appendRetryRecord"]) assert.equal(indexSource.includes(required), true, required);
  assert.equal((indexSource.match(/ctx\.on\(\"agent\/turn-stopping\"/g) || []).length, 1);
  for (const required of ["<auto_resample_notice>", "<manual_resample_notice>", 'source: { kind: "cpi-retry"']) assert.equal(retrySource.includes(required), true, required);
});
test("no tail anchor or alert enters model context: no pre-step/bridge injection or alert renderer", () => {
  for (const banned of ["agent/pre-step", "session/event", "maybeScheduleBridge", "maybeInjectBridge", "bridgeStates", "lastBridgeInjection", "bridgeError", "custom-prompt-injection:bridge", "cpi-alert", "includeMilestone", "MILESTONE", "alertOnly", "renderAlertBlock", "tokenMeter", "measureContextRatio"]) assert.equal(indexSource.includes(banned), false, banned);
  for (const banned of ["renderAlertBlock", "formatAlertLines", "cpi-alert"]) assert.equal(armorSource.includes(banned), false, banned);
  assert.equal(indexSource.includes("runtimeAnchors"), false);
});
test("F-00/F-05 dependency direction: armor carries no action policy; retry runtime carries no text recognition; eligibility is field-only in policy", () => {
  assert.equal(armorSource.includes("isAutoRetryCandidate"), false);
  assert.equal(armorSource.includes("autoRetryEligible"), false);
  for (const banned of ["autoRetry", "planRetry", "RETRY_LIMITS", "JUDGE_", "judge", "resample", "retry", "budget", "threshold"]) assert.equal(new RegExp(banned, "i").test(armorSource), false, "armor must not contain " + banned);
  assert.equal(retrySource.includes("armor.mjs"), false);
  for (const banned of ["refusal_direct", "refusal_tail", "拒答", "很抱歉", "无法提供", "不能提供", "RegExp", ".test(", ".match(", "/g", "AUTO_RETRY_CATEGORIES"]) assert.equal(retrySource.includes(banned), false, "retry-runtime must not embed text recognition: " + banned);
  assert.equal(controlSource.includes("JUDGE_CRITERIA") && controlSource.includes("JUDGE_THRESHOLD") && controlSource.includes("JUDGE_MODEL"), true, "judge rubric remains F-05 policy only");
  assert.ok(controlSource.includes("export const AUTO_RETRY_CATEGORIES") && controlSource.includes("export function autoRetryEligible") && controlSource.includes("AUTO_RETRY_MIN_CONFIDENCE = 0.80"));
  assert.equal(retrySource.includes("import { autoRetryEligible, planRetry, RETRY_LIMITS } from \"./control.mjs\";"), true);
});
test("armor projection schema bumped and ledger/index carry armor-v3 metadata without body text", () => {
  assert.ok(indexSource.includes("stateVersion: 7"));
  for (const required of ["shape: result.shape", "ruleVersion: ARMOR_RULES_VERSION", "uncertainty", "warnings: (result.warnings || [])", "rulesVersion: r.rulesVersion"]) assert.ok(indexSource.includes(required), required);
  assert.ok(indexSource.includes('b.type === "text" && typeof b.text === "string"'), "projection keeps only final visible text blocks");
});
test("manifest test scripts cover armor-v3, cascade, retry, judge, boundary, and no deleted bridge suite", () => {
  for (const t of ["core.test.mjs", "armor-v3.test.mjs", "hotload-five.test.mjs", "armor-ledger.test.mjs", "runtime-boundary.test.mjs", "modes-runtime.test.mjs", "turn-hotload.test.mjs", "retry-runtime.test.mjs", "retry-cascade.test.mjs", "judge-runtime.test.mjs"]) assert.ok(pkg.scripts.test.includes(t), t);
  assert.equal(Object.keys(pkg.scripts).some((k) => /bridge/.test(k)), false);
});
