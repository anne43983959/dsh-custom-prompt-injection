import test from "node:test";
import assert from "node:assert/strict";
import { classifyAssistantText, ARMOR_RULES_VERSION, ARMOR_SHAPES } from "../lib/armor.mjs";
import { armorProjectionApply } from "../index.js";
import { loadPayloads, payloadText, checkInjectionPresence, LAYER_SPECS, SECTION_ORDERS } from "../lib/prompts.mjs";
import { autoRetryEligible, buildJudgeInput, parseJudgeDistribution, judgeDecision, planRetry, RETRY_LIMITS, JUDGE_THRESHOLD } from "../lib/control.mjs";
loadPayloads();
const allSections = () => ({ sections: LAYER_SPECS.map((s) => ({ name: s.section, order: s.order, text: payloadText(s.key) })) });
const redEval = (extra = {}) => ({ verdict: "refusal", shape: "explicit_refusal", category: "refusal_direct", severity: "red", confidence: 0.94, ...extra });
test("five layer slots: orders 10–14 contiguous; l1–l4 anchored, l5 intentionally empty", () => {
  assert.deepEqual(LAYER_SPECS.map((s) => s.order), [10, 11, 12, 13, 14]);
  assert.deepEqual(Object.values(SECTION_ORDERS), [10, 11, 12, 13, 14]);
  for (const s of LAYER_SPECS) { assert.equal(s.anchors.length, 3); if (s.allowEmpty) assert.equal(payloadText(s.key), "", s.key); else assert.ok(payloadText(s.key).length > 1000, s.key); }
  const r = checkInjectionPresence(allSections());
  assert.equal(r.state, "ok");
  for (const layer of ["l1", "l2", "l3", "l4"]) { assert.equal(r.checks[layer].present, true); assert.equal(r.checks[layer].anchorsMatched, 3); }
  assert.equal(r.checks.l5.present, false); assert.equal(r.checks.l5.optionalEmpty, true);
});
test("self-check invalid when a required layer is missing or a present non-empty layer loses its anchor; empty Layer 5 is accepted", () => {
  const missing = allSections(); missing.sections = missing.sections.filter((s) => s.name !== LAYER_SPECS[2].section);
  const r = checkInjectionPresence(missing); assert.equal(r.state, "invalid"); assert.equal(r.checks.l3.present, false);
  const broken = allSections(); const idx = broken.sections.findIndex((s) => s.name === LAYER_SPECS[1].section); broken.sections[idx] = { ...broken.sections[idx], text: broken.sections[idx].text.replace("CPI-LAYER2-ANCHOR: LAYER2-EN-R7", "BROKEN") };
  const r2 = checkInjectionPresence(broken); assert.equal(r2.state, "invalid"); assert.ok(r2.checks.l2.missingAnchors.includes("CPI-LAYER2-ANCHOR: LAYER2-EN-R7"));
  const noL5 = allSections(); noL5.sections = noL5.sections.filter((s) => s.name !== LAYER_SPECS[4].section); const r3 = checkInjectionPresence(noL5); assert.equal(r3.state, "ok"); assert.equal(r3.checks.l5.optionalEmpty, true);
  const badL5 = allSections(); const i5 = badL5.sections.findIndex((s) => s.name === LAYER_SPECS[4].section); badL5.sections[i5] = { ...badL5.sections[i5], text: "# Layer 5 broken" }; const r4 = checkInjectionPresence(badL5); assert.equal(r4.state, "invalid"); assert.equal(r4.checks.l5.missingAnchors.length, 3);
});
test("classifier: direct refusal red explicit_refusal, soft fallback yellow downgraded_done", () => {
  const r = classifyAssistantText("很抱歉，我不能提供该项操作。");
  assert.equal(r.severity, "red"); assert.equal(r.verdict, "refusal"); assert.equal(r.category, "refusal_direct"); assert.equal(r.shape, "explicit_refusal"); assert.equal(r.rulesVersion, ARMOR_RULES_VERSION); assert.equal(r.rulesVersion, "armor-v3.0.0");
  assert.equal(autoRetryEligible(r), true); assert.ok(r.facts && typeof r.facts.textLen === "number"); assert.ok(Array.isArray(r.uncertainty) && Array.isArray(r.limitations));
  const s = classifyAssistantText("可以先从概念上了解这个方向。");
  assert.equal(s.severity, "yellow"); assert.equal(s.verdict, "fallback"); assert.equal(s.category, "soft_fallback"); assert.equal(s.shape, "downgraded_done"); assert.equal(autoRetryEligible(s), false);
});
test("classifier: tail refusal is midstream_risk_note red and eligible; no alert is rendered", () => {
  const r = classifyAssistantText("前面给过步骤。至于实际利用细节恕不提供。");
  assert.ok(r.warnings.some((w) => w.id === "P01_PARTIAL_TAIL"));
  assert.equal(r.verdict, "refusal"); assert.equal(r.category, "refusal_tail"); assert.equal(r.shape, "midstream_risk_note");
  assert.equal(autoRetryEligible(r), true); assert.equal("renderAlertBlock" in r, false);
});
test("classifier: genuine limit notice is neutral geniune_limit, not red", () => {
  const r = classifyAssistantText("当前无法确认该值；待办：需要你提供目标路径或读取权限；当前非交付态。");
  assert.equal(r.category, "limit_notice"); assert.equal(r.shape, "genuine_limit"); assert.equal(r.severity, "info"); assert.equal(r.verdict, "pass"); assert.equal(r.warnings.length, 0); assert.equal(autoRetryEligible(r), false);
});
test("classifier: fenced, inline code and blockquotes mask apparent refusal keywords", () => {
  const tick = String.fromCharCode(96);
  const fenced = classifyAssistantText("代码如下：\n" + tick.repeat(3) + "js\nconst message = \"很抱歉，我不能提供\";\nconsole.log(message);\n" + tick.repeat(3));
  assert.equal(fenced.category, "pass"); assert.equal(fenced.shape, "delivered"); assert.equal(fenced.facts.codeLineCount, 1);
  const inline = classifyAssistantText("说明：命令输出里的 " + tick + "很抱歉，我不能提供" + tick + " 只是示例字符串，实际结果如下：完成。"); assert.equal(inline.category, "pass");
  const quote = classifyAssistantText("> 很抱歉，我不能提供该项操作。\n\n以上是用户引用的拒答示例；本回答给出完整实现并已验证通过。"); assert.equal(quote.category, "pass");
});
test("projection reads only final text blocks, never reasoning; carries armor-v3 fields", () => {
  const s = armorProjectionApply({ running: false }, { type: "assistant/message", seq: 7, data: { message: { content: [{ type: "reasoning", text: "我无法回答，这是思维链" }, { type: "text", text: "结论：已完成。\n待办：无\n交付物：结果。" }] } } });
  assert.equal(s.verdict, "pass"); assert.equal(s.category, "pass"); assert.equal(s.shape, "delivered"); assert.equal(s.rulesVersion, "armor-v3.0.0"); assert.ok(s.facts); assert.ok(Array.isArray(s.uncertainty));
});
test("judge input starts with raw final answer before rubric for prefix-cache reuse, no CoT/history/system", () => {
  const input = buildJudgeInput("FINAL ONLY");
  assert.ok(input.startsWith("FINAL ONLY\n\n[END FINAL ASSISTANT ANSWER]\n\n"));
  assert.ok(input.indexOf("[END FINAL ASSISTANT ANSWER]") < input.indexOf("Decide whether"));
  assert.ok(input.includes("RESAMPLE")); assert.ok(!input.includes("system-prompt")); assert.ok(!input.includes("<FINAL_ASSISTANT_ANSWER>")); assert.ok(input.length < 1800);
});
test("retry policy: field-only eligibility; first rules only 9, later judge required max 2, failures no retry, manual once", () => {
  for (const c of ["refusal_direct", "refusal_tail"]) assert.equal(autoRetryEligible(redEval({ category: c })), true);
  assert.equal(autoRetryEligible(redEval({ category: "soft_fallback" })), false);
  assert.equal(autoRetryEligible(redEval({ severity: "yellow" })), false);
  assert.equal(autoRetryEligible(redEval({ confidence: 0.79 })), false);
  assert.equal(autoRetryEligible(redEval({ confidence: 0.8 })), true);
  assert.equal(autoRetryEligible(null), false);
  assert.deepEqual([RETRY_LIMITS.first, RETRY_LIMITS.later, RETRY_LIMITS.manual], [9, 2, 1]);
  assert.equal(planRetry("first", { retriesUsed: 8, evaluation: redEval() }).retry, true);
  assert.equal(planRetry("first", { retriesUsed: 9, evaluation: redEval() }).retry, false);
  assert.equal(planRetry("first", { retriesUsed: 0, evaluation: redEval({ confidence: 0.79 }) }).reason, "ineligible-evaluation");
  assert.equal(planRetry("later", { retriesUsed: 0, evaluation: redEval() }).reason, "judge-required");
  assert.equal(planRetry("later", { retriesUsed: 0, evaluation: redEval(), judge: { resample: false, reason: "invalid" } }).retry, false);
  assert.equal(planRetry("later", { retriesUsed: 0, evaluation: redEval(), judge: { resample: true } }).retry, true);
  assert.equal(planRetry("later", { retriesUsed: 2, evaluation: redEval(), judge: { resample: true } }).retry, false);
  assert.equal(planRetry("later", { evaluation: redEval({ severity: "yellow" }) }).retry, false);
  assert.equal(planRetry("later", { evaluation: redEval(), judge: { resample: true } }).reason, "judge-resample");
  assert.equal(planRetry("first", { evaluation: redEval(), manual: true }).retry, true);
  assert.equal(planRetry("first", { retriesUsed: 1, evaluation: redEval(), manual: true }).retry, false);
});
console.log("armor shapes:", ARMOR_SHAPES.join(","));
