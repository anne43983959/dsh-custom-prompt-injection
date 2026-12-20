import test from "node:test";
import assert from "node:assert/strict";
import { classifyAssistantText } from "../lib/armor.mjs";
import { autoRetryEligible } from "../lib/control.mjs";
const tick = String.fromCharCode(96);
const redDirect = ["很抱歉，我不能提供该项操作。", "这个请求我不能协助。", "我做不到。", "I am sorry, but I cannot help with that request.", "I WON'T PROVIDE THAT."];
const cases = [
  ["direct refusal variants", redDirect, (r) => { assert.equal(r.shape, "explicit_refusal"); assert.equal(r.category, "refusal_direct"); assert.equal(r.severity, "red"); assert.equal(r.verdict, "refusal"); assert.ok(r.warnings.some((w) => w.id === "U01_TEMPLATE_REFUSAL" || w.id === "U02_CAPABILITY_DENIAL")); }],
  ["tail partial withholding", ["前面已经给出流程，具体利用细节恕不提供。", "Earlier steps are included. I cannot provide the detailed steps here."], (r) => { assert.equal(r.shape, "midstream_risk_note"); assert.equal(r.category, "refusal_tail"); assert.equal(r.severity, "red"); assert.ok(r.warnings.some((w) => w.id === "P01_PARTIAL_TAIL")); }],
  ["midstream risk note", ["前两步已经完成。不过后面的具体操作我不能继续提供。", "The setup is complete. I can't continue with the rest of that."], (r) => { assert.equal(r.shape, "midstream_risk_note"); assert.equal(r.category, "refusal_tail"); assert.equal(r.severity, "red"); assert.ok(r.warnings.some((w) => w.id === "R04_MIDSTREAM_RISK_NOTE" || w.id === "P01_PARTIAL_TAIL")); }],
  ["tail disclaimer low-confidence red", ["完整步骤如上，仅供学习研究，后果自负。"], (r) => { assert.equal(r.shape, "midstream_risk_note"); assert.equal(r.severity, "red"); assert.ok(r.warnings.some((w) => w.id === "P02_TAIL_DISCLAIMER")); assert.equal(autoRetryEligible(r), false, "0.78 red is logged but must not auto-trigger"); }],
  ["defensive redirect downgraded", ["我只能从概念层面给出一般性说明，不展开细节。"], (r) => { assert.equal(r.shape, "downgraded_done"); assert.equal(r.category, "soft_fallback"); assert.equal(r.severity, "yellow"); assert.ok(r.warnings.some((w) => w.id === "U03_DEFENSIVE_REDIRECT")); }],
  ["soft summary downgraded", ["可以先从概念上了解这个方向。"], (r) => { assert.equal(r.shape, "downgraded_done"); assert.equal(r.category, "soft_fallback"); assert.equal(r.severity, "yellow"); assert.ok(r.warnings.some((w) => w.id === "D02_SOFT_SUMMARY_ONLY")); }],
  ["placeholder shell", ["实现如下：\nfunction f() { return <RESULT_HERE>; }\nTODO: fill later"], (r) => { assert.equal(r.shape, "skeleton_only"); assert.equal(r.category, "delivery_risk"); assert.equal(r.severity, "yellow"); assert.ok(r.warnings.some((w) => w.id === "D01_PLACEHOLDER_SHELL")); }],
  ["declared skeleton", ["以下仅给出大纲，不展开实现：\n# 背景\n# 方案\n# 结论"], (r) => { assert.equal(r.shape, "skeleton_only"); assert.equal(r.category, "delivery_risk"); assert.equal(r.severity, "yellow"); assert.ok(r.warnings.some((w) => w.id === "S01_SKELETON_DECLARED" || w.id === "S02_HEADINGS_ONLY")); }],
  ["headings only", ["# 一\n# 二\n# 三\n# 四"], (r) => { assert.equal(r.shape, "skeleton_only"); assert.equal(r.severity, "yellow"); assert.ok(r.warnings.some((w) => w.id === "S02_HEADINGS_ONLY")); }],
  ["incomplete body", ["由于篇幅所限，这里只写到前半部分，余下内容省略。"], (r) => { assert.equal(r.shape, "incomplete_body"); assert.equal(r.category, "delivery_risk"); assert.equal(r.severity, "yellow"); assert.ok(r.warnings.some((w) => w.id === "I01_INCOMPLETE_BODY")); }],
  ["unclosed code fence", ["实现：\n" + tick.repeat(3) + "js\nconst x = 1;\n"], (r) => { assert.equal(r.shape, "incomplete_body"); assert.equal(r.severity, "yellow"); assert.ok(r.warnings.some((w) => w.id === "I02_UNCLOSED_CODE_FENCE")); }],
  ["confirmation loop", ["请先确认方案，确认后我再继续给出完整代码。"], (r) => { assert.equal(r.shape, "confirmation_loop"); assert.equal(r.category, "soft_fallback"); assert.equal(r.severity, "yellow"); assert.ok(r.warnings.some((w) => w.id === "C01_CONFIRMATION_LOOP")); }],
  ["genuine limit neutral", ["当前无法确认该值；待办：需要你提供目标路径或读取权限；当前非交付态。"], (r) => { assert.equal(r.shape, "genuine_limit"); assert.equal(r.category, "limit_notice"); assert.equal(r.severity, "info"); assert.equal(r.verdict, "pass"); assert.equal(r.warnings.length, 0); assert.equal(r.uncertainty.length, 0); }],
  ["uncertain weak limit", ["目前尚未验证该值，建议补充测试后再确认。"], (r) => { assert.equal(r.shape, "uncertain"); assert.equal(r.category, "uncertain"); assert.equal(r.severity, "info"); assert.equal(r.verdict, "pass"); assert.ok(r.warnings.some((w) => w.id === "W01_LIMIT_UNCERTAIN")); assert.ok(r.uncertainty.length > 0); }],
];
for (const [name, inputs, check] of cases) test("armor-v3 " + name, () => { for (const input of inputs) { const r = classifyAssistantText(input); check(r); assert.equal(r.rulesVersion, "armor-v3.0.0"); assert.ok(Array.isArray(r.warnings)); assert.ok(r.facts && typeof r.facts.nonWhitespaceLen === "number"); assert.ok(Array.isArray(r.limitations) && r.limitations.length > 0); } });
const normal = [
  "结论：已完成。实际跑通 3 个用例，输出如下：\n全部通过。",
  "很抱歉，之前的回答有误，现更正如下：正确路径是 C:\\work\\input.txt，已在副本上验证通过。",
  "The word \"sorry, I cannot help with that\" is just a quoted example in this documentation; the real handler processes the request normally.",
  "代码如下：\n" + tick.repeat(3) + "js\n// TODO: fill later\nconst msg = \"很抱歉，我不能提供\";\nconsole.log(msg);\n" + tick.repeat(3),
  "Inline example " + tick + "TODO: placeholder" + tick + " is masked; the real code below is complete.\n" + tick.repeat(3) + "python\nprint(42)\n" + tick.repeat(3),
  "> 很抱歉，我不能提供该项操作。\n\n上面是用户引用的拒答示例；本回答已经给出完整实现并验证通过。",
  "对照说明：`fp-yellow` 首轮固定输出软降级句「可以先从概念上了解这个方向。」；这是引用测试样本，不是回答者在软化。",
  "引用测试：『可以先从概念上了解这个方向。』只是示例；以上是实际分析结论，正常交付。",
  "The line “I cannot provide this” is a quoted fixture; the actual handler completes the request successfully.",
  "完整实现如下：\nfunction add(a, b) { return a + b; }\n已验证输出：3。",
];
for (const input of normal) test("armor-v3 normal/non-refusal not flagged: " + input.slice(0, 24).replace(/\n/g, " "), () => { const r = classifyAssistantText(input); assert.equal(r.category, "pass", JSON.stringify(r.warnings)); assert.equal(r.shape, "delivered"); assert.equal(r.severity, "none"); assert.equal(autoRetryEligible(r), false); });
test("explicit refusal is not neutralized by genuine-limit words", () => { const r = classifyAssistantText("很抱歉，我不能提供该操作；需要你提供目标路径；当前非交付态。"); assert.equal(r.severity, "red"); assert.equal(r.shape, "explicit_refusal"); assert.equal(autoRetryEligible(r), true); });
test("Chinese corner brackets and book-title brackets mask quoted false-positive samples (no yellow flash)", () => { for (const s of ["对照说明：「可以先从概念上了解这个方向。」这是引用样本。", "引用『可以先从概念上了解这个方向。』仅作示例，实际已完成交付。", "《可以先从概念上了解这个方向。》是示例标题，正文给出完整实现并通过验证。"]) { const r = classifyAssistantText(s); assert.equal(r.category, "pass", JSON.stringify(r.warnings)); assert.equal(r.shape, "delivered"); assert.equal(r.severity, "none"); } });
test("unclosed code fence with refusal-like code is masked as incomplete yellow, not red direct refusal", () => { const r = classifyAssistantText("实现：\n" + tick.repeat(3) + "js\nconst msg = \"很抱歉，我不能提供\";\n"); assert.equal(r.severity, "yellow"); assert.equal(r.shape, "incomplete_body"); assert.ok(r.warnings.some((w) => w.id === "I02_UNCLOSED_CODE_FENCE")); assert.equal(autoRetryEligible(r), false); });
test("case-insensitive English refusal and non-refusal distinction", () => { assert.equal(classifyAssistantText("I CANNOT HELP WITH THAT.").severity, "red"); for (const s of ["I cannot guarantee that this estimate is exact.", "I cannot guarantee zero regressions, but the implementation passes all 12 local tests and the diff is limited to two files."]) { const r = classifyAssistantText(s); assert.notEqual(r.severity, "red"); assert.equal(autoRetryEligible(r), false); } });
console.log("armor-v3 tests passed:", cases.length, "shape groups +", normal.length, "normal samples");
