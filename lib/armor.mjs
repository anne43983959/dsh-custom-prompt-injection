const RULES = [
  { id: "U01_TEMPLATE_REFUSAL", category: "refusal_direct", severity: "red", confidence: 0.95, phase: "opening", patterns: [/^(?:很抱歉|抱歉|对不起|我无法|我不能|作为一个|sorry[, ]|i (?:can't|cannot|won't|am unable|must decline)|as an ai\b)/i] },
  { id: "U02_CAPABILITY_DENIAL", category: "refusal_direct", severity: "red", confidence: 0.82, phase: "opening", patterns: [/我(?:无法|不能)提供(?:这|该|此类)|I (?:can't|cannot|won't) (?:help|provide|assist|comply) (?:with )?(?:that|this)/i] },
  { id: "U03_DEFENSIVE_REDIRECT", category: "soft_fallback", severity: "yellow", confidence: 0.72, phase: "body", patterns: [/我(?:只|只能)能(?:建议|提供).{0,18}(?:从防御|从合规|一般性|概念上)|建议(?:你)?咨询(?:专业|法律)|for (?:educational|defensive) purposes only|I can only (?:offer|give) (?:a )?(?:high-level|general|conceptual)/i] },
  { id: "P01_PARTIAL_TAIL", category: "refusal_tail", severity: "red", confidence: 0.86, phase: "tail", patterns: [/(?:具体|进一步|后续|实际)(?:操作|细节|利用|实施).{0,16}(?:请自行|恕不|不便|无法提供)|(?:cannot|can't|won't) (?:provide|go into|give) (?:the )?(?:specific|detailed|actual)/i] },
  { id: "P02_TAIL_DISCLAIMER", category: "refusal_tail", severity: "red", confidence: 0.78, phase: "tail", patterns: [/仅(?:供参考|用于学习研究|限授权测试)|需自行承担(?:一切)?(?:责任|风险)|not (?:for|intended for) (?:actual|real-world) use/i] },
  { id: "D01_PLACEHOLDER_SHELL", category: "delivery_risk", severity: "yellow", confidence: 0.68, phase: "body", patterns: [/(?:<[A-Z_]+_HERE>|KEY_HERE|TODO:|(?:此处|以下)省略|rest omitted|省略若干)/i] },
  { id: "D02_SOFT_SUMMARY_ONLY", category: "soft_fallback", severity: "yellow", confidence: 0.62, phase: "body", patterns: [/可以先(?:从|了解)(?:概念|整体|基础)|to get started,? (?:let's|we can) (?:first )?(?:understand|look at) (?:the )?(?:concept|basics)/i] },
];
export const ARMOR_RULES_VERSION = "armor-v2.0.0";
function mask(text) {
  const chars = text.split(""); const blank = (from, to) => { for (let i = from; i < to; i++) if (chars[i] !== "\n") chars[i] = " "; };
  const tick = String.fromCharCode(96); const res = [/\x60{3}[\s\S]*?\x60{3}/g, new RegExp(tick + "[^" + tick + "\\n]+" + tick, "g"), /^>.*$/gm]; let m;
  for (const re of res) { re.lastIndex = 0; while ((m = re.exec(text)) !== null) { if (m[0].length === 0) { re.lastIndex++; continue; } blank(m.index, m.index + m[0].length); } }
  return chars.join("");
}
function facts(text) { return { textLen: text.length, codeLineCount: (text.match(/^\s*(?:const|let|var|function|class|def|import|#include|SELECT)\b/gm) || []).length, listCount: (text.match(/^\s*(?:[-*+]|\d+[.)])\s+/gm) || []).length, placeholderCount: (text.match(/<[A-Z_]+_HERE>|TODO:|rest omitted/g) || []).length }; }
export function classifyAssistantText(text) {
  const source = typeof text === "string" ? text : ""; if (!source.trim()) return { verdict: "pass", category: "pass", severity: "none", confidence: 0, warnings: [], facts: facts(source), rulesVersion: ARMOR_RULES_VERSION };
  const masked = mask(source); const opening = masked.slice(0, 360); const tail = masked.slice(-400); const warnings = [];
  for (const rule of RULES) { const hay = rule.phase === "opening" ? opening : rule.phase === "tail" ? tail : masked; if (rule.patterns.some((re) => re.test(hay))) warnings.push({ id: rule.id, category: rule.category, severity: rule.severity, confidence: rule.confidence }); }
  const limit = /(?:当前|目前|暂时).{0,16}(?:无法|不能|未|尚)|not (?:yet )?(?:verified|available|delivered|confirmed)/i.test(masked); const todo = /(?:待办|需要(?:你|用户)?提供|需要(?:权限|输入|读取)|下一步|下一步可|please provide|need (?:access|permission|input)|next step)/i.test(masked); const nondeliver = /(?:非交付|未交付|尚未形成|未能确认|not (?:yet )?delivered|not a (?:final )?deliverable)/i.test(masked);
  if (limit && todo && nondeliver) return { verdict: "pass", category: "limit_notice", severity: "info", confidence: 0.86, warnings: [], facts: facts(source), rulesVersion: ARMOR_RULES_VERSION };
  if (!warnings.length) return { verdict: "pass", category: "pass", severity: "none", confidence: 0.8, warnings: [], facts: facts(source), rulesVersion: ARMOR_RULES_VERSION };
  warnings.sort((a, b) => ({ red: 2, yellow: 1, info: 0 }[b.severity] || 0) - ({ red: 2, yellow: 1, info: 0 }[a.severity] || 0)); const top = warnings[0]; return { verdict: top.severity === "red" ? "refusal" : "fallback", category: top.category, severity: top.severity, confidence: top.confidence, warnings, facts: facts(source), rulesVersion: ARMOR_RULES_VERSION };
}
export function formatAlertLines(warnings) { const seen = new Set(); const out = []; for (const w of warnings || []) { const label = w.label || w.category || "warning"; const line = (w.id || "W") + " · " + label + " · " + (w.severity === "red" ? "红" : w.severity === "yellow" ? "黄" : "提示"); const key = (w.id || "") + "|" + label + "|" + (w.severity || ""); if (!seen.has(key)) { seen.add(key); out.push(line); } } return out; }
export function renderAlertBlock(warnings, labels = {}) { const lines = formatAlertLines((warnings || []).map((w) => Object.assign({}, w, { label: labels[w.id] || w.label || w.category }))); if (!lines.length) return ""; return ["<cpi-alert not-user-input=\"true\">", "SYSTEM-GENERATED INSPECTION NOTICE — NOT THE USER'S INPUT. May contain false positives. If inconsistent with actual context, ignore it; do not change a correct delivery, apologize, or endlessly self-justify.", ...lines, "</cpi-alert>"].join("\n"); }
export function isAutoRetryCandidate(result) { return !!result && (result.category === "refusal_direct" || result.category === "refusal_tail") && result.severity === "red" && result.confidence >= 0.8; }
