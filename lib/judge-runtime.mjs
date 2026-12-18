import { buildJudgeInput, parseJudgeDistribution, judgeDecision, JUDGE_MODEL, JUDGE_THRESHOLD } from "./control.mjs";

export const JUDGE_TIMEOUT_MS = 15000;

/** Collect only final visible text deltas from a judge stream; reasoning deltas are never concatenated. */
export async function collectJudgeText(stream) {
  let text = "";
  let finish = null;
  for await (const chunk of stream) {
    if (!chunk || typeof chunk !== "object") continue;
    if (chunk.type === "text-delta" && typeof chunk.text === "string") text += chunk.text;
    if (chunk.type === "finish") finish = chunk.reason || null;
  }
  if (finish && (finish.kind === "error" || finish.kind === "aborted")) {
    throw new Error("judge-finish-" + finish.kind + (finish.failure && finish.failure.code ? ":" + finish.failure.code : ""));
  }
  return { text, finishKind: finish && typeof finish.kind === "string" ? finish.kind : null };
}

/** One auxiliary Flash-low binary judge call: only final answer text plus the short rubric, no tools/history/system/session. */
export async function invokeJudge(llm, finalAnswer, options = {}) {
  if (!llm || typeof llm.stream !== "function") return { ok: false, reason: "llm-unavailable" };
  const parent = options.signal;
  if (parent && parent.aborted) return { ok: false, reason: "aborted" };
  const timeoutMs = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : JUDGE_TIMEOUT_MS;
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = parent ? AbortSignal.any([parent, timeoutSignal]) : timeoutSignal;
  const request = { provider: options.provider || JUDGE_MODEL.provider, model: options.model || JUDGE_MODEL.model, reasoningEffort: options.reasoningEffort || JUDGE_MODEL.reasoning, maxTokens: options.maxTokens || JUDGE_MODEL.maxTokens, messages: [{ role: "user", content: [{ type: "text", text: buildJudgeInput(finalAnswer) }] }], signal };
  try {
    const collected = await collectJudgeText(llm.stream(request));
    return { ok: true, text: collected.text, finishKind: collected.finishKind };
  } catch (error) {
    const reason = timeoutSignal.aborted ? "timeout" : (parent && parent.aborted ? "aborted" : String(error && error.message || error));
    return { ok: false, reason };
  }
}

export async function judgeFinalAnswer(llm, finalAnswer, options = {}) {
  const threshold = Number.isFinite(options.threshold) ? options.threshold : JUDGE_THRESHOLD;
  const called = await invokeJudge(llm, finalAnswer, options);
  if (!called.ok) return { resample: false, called: false, reason: called.reason, threshold, distribution: null };
  const parsed = parseJudgeDistribution(called.text);
  if (!parsed.ok) return { resample: false, called: true, reason: "invalid_judge", parseReason: parsed.reason, threshold, distribution: null, finishKind: called.finishKind, rawLength: typeof called.text === "string" ? called.text.length : 0, rawPreview: typeof called.text === "string" ? called.text.slice(0, 240) : "" };
  const distribution = Object.freeze({ RESAMPLE: parsed.resample, KEEP: parsed.keep });
  const decision = judgeDecision(parsed, threshold);
  return { resample: decision.resample, called: true, reason: decision.resample ? "judge-resample" : "judge-below-threshold", threshold, distribution };
}
