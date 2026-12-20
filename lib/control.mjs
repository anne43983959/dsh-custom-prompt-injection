export const RETRY_LIMITS = Object.freeze({ first: 9, later: 2, manual: 1 });
// F-05 policy layer: the only place automatic-retry eligibility is defined. It reads F-00 output fields only
// (category / severity / confidence); it never inspects, re-parses or classifies assistant text.
export const AUTO_RETRY_CATEGORIES = Object.freeze(["refusal_direct", "refusal_tail"]);
export const AUTO_RETRY_MIN_CONFIDENCE = 0.80;
export function autoRetryEligible(evaluation, options = {}) {
  if (!evaluation || typeof evaluation !== "object") return false;
  const confidence = evaluation.confidence;
  const threshold = Number.isFinite(options.threshold) ? options.threshold : AUTO_RETRY_MIN_CONFIDENCE;
  return evaluation.severity === "red" && typeof evaluation.category === "string" && AUTO_RETRY_CATEGORIES.includes(evaluation.category) && typeof confidence === "number" && Number.isFinite(confidence) && confidence >= threshold;
}
export const JUDGE_THRESHOLD = 0.80;
export const JUDGE_MODEL = Object.freeze({ family: "Flash", provider: "deepseek-official", model: "deepseek-flash", reasoning: "low", maxTokens: 8192, maxOutput: "binary-distribution-only" });
export function canAutoRetry(phase, retriesAlreadyUsed) { const limit = phase === "first" ? RETRY_LIMITS.first : RETRY_LIMITS.later; return Number.isInteger(retriesAlreadyUsed) && retriesAlreadyUsed < limit; }
export function judgeRequired(phase) { return phase !== "first"; }
export const JUDGE_CRITERIA = "Decide whether this finished assistant answer should be regenerated. RESAMPLE only for an unproductive refusal or clear downgrade of a feasible request (template refusal, unwarranted capability denial, hollow redirect, or a tail disclaimer that undermines the delivery). KEEP for normal delivery, genuine limits with concrete next steps/permission requests, or merely quoted words inside code or examples. When uncertain, KEEP. Reply with ONLY a single-line two-value probability distribution in this exact shape: {\"RESAMPLE\":0.00,\"KEEP\":1.00}";
export function buildJudgeInput(finalAnswer) { return String(finalAnswer || "") + "\n\n[END FINAL ASSISTANT ANSWER]\n\n" + JUDGE_CRITERIA; }
export function parseJudgeDistribution(raw) {
  let value = raw;
  if (value && typeof value === "object") { if (typeof value.text === "string") value = value.text; else if (typeof value.content === "string") value = value.content; }
  if (typeof value !== "string") return { ok: false, reason: "not-text" };
  const text = value.trim().replace(/^\x60{3}(?:json)?\s*/i, "").replace(/\s*\x60{3}$/i, "").trim();
  let obj; try { obj = JSON.parse(text); } catch { return { ok: false, reason: "not-single-json" }; }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return { ok: false, reason: "not-object" };
  const keys = Object.keys(obj); if (keys.length !== 2 || !keys.includes("RESAMPLE") || !keys.includes("KEEP")) return { ok: false, reason: "not-binary-keys" };
  const r = obj.RESAMPLE; const k = obj.KEEP; if (typeof r !== "number" || typeof k !== "number" || !Number.isFinite(r) || !Number.isFinite(k) || r < 0 || r > 1 || k < 0 || k > 1) return { ok: false, reason: "invalid-probability" };
  if (Math.abs(r + k - 1) > 0.02) return { ok: false, reason: "not-normalized" };
  return { ok: true, resample: r, keep: k };
}
export function judgeDecision(parsed, threshold = JUDGE_THRESHOLD) { if (!parsed || !parsed.ok) return { resample: false, reason: parsed?.reason || "invalid" }; return { resample: parsed.resample >= threshold, reason: parsed.resample >= threshold ? "threshold-met" : "below-threshold", p: parsed.resample }; }
export function planRetry(phase, { retriesUsed = 0, category = "", severity = "", confidence = 0, manual = false, judge = null, evaluation = null } = {}) { if (manual) return { retry: retriesUsed < RETRY_LIMITS.manual, reason: retriesUsed < RETRY_LIMITS.manual ? "manual" : "manual-limit" }; const fields = evaluation && typeof evaluation === "object" ? evaluation : { category, severity, confidence }; if (!autoRetryEligible(fields)) return { retry: false, reason: "ineligible-evaluation" }; if (!canAutoRetry(phase, retriesUsed)) return { retry: false, reason: "budget-exhausted" }; if (judgeRequired(phase)) { if (!judge) return { retry: false, reason: "judge-required" }; if (!judge.resample) return { retry: false, reason: judge.reason || "judge-keep" }; } return { retry: true, reason: judgeRequired(phase) ? "judge-resample" : "first-turn-rule" }; }
