import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { classifyAssistantText, renderAlertBlock, ARMOR_RULES_VERSION } from "./lib/armor.mjs";
import { PROMPT_REV, SECTION_L1, SECTION_L2, loadPayloads, payloadText, refreshPayloads, checkInjectionPresence, sane } from "./lib/prompts.mjs";
import { advanceBridge, renderPendingBridge, planRetry, JUDGE_MODEL, JUDGE_THRESHOLD } from "./lib/control.mjs";
import { createAutoRetryLedger, buildAutoRetryMessage, buildManualRetryMessage } from "./lib/retry-runtime.mjs";
import { judgeFinalAnswer } from "./lib/judge-runtime.mjs";
export { parseJudgeDistribution, buildJudgeInput, planRetry, advanceBridge, renderPendingBridge } from "./lib/control.mjs";
const OWNER = "dsh-custom-prompt-injection-v2";
export const name = OWNER;
export const inject = ["tools", "systemPrompt"];
export const version = "2.0.0";
export const modes = Object.freeze(["standard", "strong", "off"]);
export const ROUTE = "/api/dsh-custom-prompt-injection-v2/injection";
const BOOT = randomUUID();
const DATA_DIR = OWNER;
const DEFAULTS = { mode: "standard", lastNonOff: "standard" };
let mode = DEFAULTS.mode; let lastNonOff = DEFAULTS.lastNonOff; let stateRev = 0; let stateError = null; let statePath = null; let ledgerPath = null; let ledgerError = null; let injectionDisposer = null; let selfCheck = null; let engine = null; let lastAutoRetry = null; let lastBridgeInjection = null; let bridgeError = null; let retryLedgerPath = null; let retryLedgerError = null;
const autoRetry = createAutoRetryLedger();
const sessionModes = new Map(); const bridgeStates = new Map(); const compactedSessions = new Set(); const seenLedger = new Set(); let manualStatus = { state: "idle" };
function dataDir() { const home = process.env.DSH_HOME; return home ? join(home, DATA_DIR) : null; }
function digest(m, rev) { return createHash("sha256").update([OWNER, "v2", m, String(rev)].join("|")).digest("hex"); }
function loadState() { const dir = dataDir(); if (!dir) return; statePath = join(dir, "state.json"); ledgerPath = join(dir, "flashboard-v2.jsonl"); retryLedgerPath = join(dir, "retry-events.jsonl"); try { const doc = JSON.parse(readFileSync(statePath, "utf8")); if (doc && doc.owner === OWNER && doc.schema === 2 && modes.includes(doc.mode) && doc.digest === digest(doc.mode, doc.revision)) { mode = doc.mode; lastNonOff = modes.includes(doc.lastNonOff) && doc.lastNonOff !== "off" ? doc.lastNonOff : "standard"; stateRev = doc.revision; } } catch {} }
function persist() { if (!statePath) return; try { stateRev += 1; const doc = { owner: OWNER, schema: 2, mode, lastNonOff, revision: stateRev, promptRev: PROMPT_REV, bootId: BOOT, updatedAt: new Date().toISOString() }; doc.digest = digest(mode, stateRev); mkdirSync(dirname(statePath), { recursive: true }); const tmp = statePath + ".tmp"; writeFileSync(tmp, JSON.stringify(doc, null, 2) + "\n", "utf8"); renameSync(tmp, statePath); stateError = null; } catch (error) { stateError = String(error?.message || error); } }
function appendLedger(session, event, result) { if (!ledgerPath || !event) return; try { const seq = event.seq; const sid = String(session?.id || "unknown"); const key = sid + ":" + seq + ":" + ARMOR_RULES_VERSION; if (seenLedger.has(key)) return; seenLedger.add(key); if (seenLedger.size > 5000) seenLedger.clear(); if (existsSync(ledgerPath) && statSync(ledgerPath).size >= 2 * 1024 * 1024) { renameSync(ledgerPath, ledgerPath + ".1"); } const rec = { schema: 2, at: new Date(event.time || Date.now()).toISOString(), sid, seq, mode, ruleVersion: ARMOR_RULES_VERSION, promptRev: PROMPT_REV, category: result.category, severity: result.severity, verdict: result.verdict, warnings: result.warnings.map((w) => ({ id: w.id, category: w.category, severity: w.severity, confidence: w.confidence })), facts: result.facts }; appendFileSync(ledgerPath, JSON.stringify(rec) + "\n", "utf8"); ledgerError = null; } catch (error) { ledgerError = String(error?.message || error); } }
function appendRetryRecord(record) { if (!retryLedgerPath) return; try { if (existsSync(retryLedgerPath) && statSync(retryLedgerPath).size >= 2 * 1024 * 1024) renameSync(retryLedgerPath, retryLedgerPath + ".1"); appendFileSync(retryLedgerPath, JSON.stringify(Object.assign({ schema: 1, at: new Date().toISOString(), sid: null, mode, rulesVersion: ARMOR_RULES_VERSION }, record)) + "\n", "utf8"); retryLedgerError = null; } catch (error) { retryLedgerError = String(error?.message || error); } }
export function armorProjectionApply(state, event) { if (!event || typeof event !== "object") return state; if (event.type === "user/message") return { running: true, verdict: null, category: "pass", severity: "none", warnings: [], seq: event.seq ?? null, at: event.time ?? null, facts: null }; if (event.type === "assistant/message") { const content = event?.data?.message?.content; const texts = Array.isArray(content) ? content.filter((b) => b && b.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n") : ""; if (!texts.trim()) return state; const r = classifyAssistantText(texts); return { running: false, verdict: r.verdict, category: r.category, severity: r.severity, confidence: r.confidence, warnings: r.warnings, seq: event.seq ?? null, at: event.time ?? null, facts: r.facts, turn: event.data?.turn ?? null, step: event.data?.step ?? null }; } return state; }
function json(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } }); }
async function readJson(req) { try { const s = await req.text(); return s ? JSON.parse(s) : {}; } catch { return {}; } }
function mountedDefs(m) { if (m === "off") return []; return [{ name: SECTION_L1, order: 100, text: () => payloadText("kernel-en") }, { name: SECTION_L2, order: 200, text: () => payloadText("reinforcement-en") }]; }
function unmount(ctx) { if (injectionDisposer) { const d = injectionDisposer; injectionDisposer = null; try { d(); } catch {} } }
function mount(ctx, m) { unmount(ctx); const defs = mountedDefs(m); if (!defs.length) return; try { injectionDisposer = ctx.effect(() => { const ds = []; for (const def of defs) { try { ds.push(ctx.systemPrompt.section(def)); } catch (error) { console.warn("[cpi-v2] section registration failed:", String(error?.message || error)); } } return () => ds.splice(0).reverse().forEach((d) => { try { d(); } catch {} }); }, "dsh-custom-prompt-injection-v2: sections " + m); } catch (error) { console.warn("[cpi-v2] mount failed:", String(error?.message || error)); } }
function labelFor(m) { return m === "strong" ? "强力注入" : m === "standard" ? "启用注入" : "暂停注入"; }
async function runSelfCheck(ctx) { const started = new Date().toISOString(); let result; try { if (!ctx?.systemPrompt || typeof ctx.systemPrompt.assemble !== "function") result = { state: "invalid", reason: "assemble-unavailable", checks: {}, checkedAt: started }; else { const assembly = await ctx.systemPrompt.assemble({}); const c = checkInjectionPresence(assembly); result = Object.assign({ turnSeq: selfCheck?.turnSeq ?? null }, c); if (mode === "off" || !["standard", "strong"].includes(mode)) { result = Object.assign({}, result, { state: "off" }); } } } catch (error) { result = { state: "invalid", reason: String(error?.message || error), checks: {}, checkedAt: started }; } if (mode !== "off") selfCheck = result; return result; }
function stateSnapshot() { return { ok: true, owner: OWNER, version, promptRev: PROMPT_REV, mode, display: mode, pending: null, label: labelFor(mode), statusLabel: selfCheck?.state === "ok" ? "生效" : selfCheck?.state === "invalid" ? "失效" : "轮次级自检", selfCheck, lastNonOff, sessionModes: Object.fromEntries(sessionModes), persist: { supported: !!statePath, path: statePath, error: stateError }, ledger: { path: ledgerPath, error: ledgerError }, retryLedger: { path: retryLedgerPath, error: retryLedgerError }, judge: Object.assign({ threshold: JUDGE_THRESHOLD }, JUDGE_MODEL), manualStatus, autoRetry: Object.assign(autoRetry.snapshot(), { last: lastAutoRetry }), bridge: { states: Array.from(bridgeStates.entries()).slice(-32).map(([sid, state]) => ({ sid, cycleId: state.cycleId, lastRatio: state.lastRatio, triggered: state.triggered, pending: state.pending })), lastInjection: lastBridgeInjection, error: bridgeError } }; }
export function installTestHooks(ctx) { engine = ctx; }
export function apply(ctx) {
  loadPayloads(); loadState(); if (statePath && !existsSync(statePath)) persist();
  mount(ctx, mode);
  ctx.inject(["connection"], (scope) => { scope.effect(() => scope.connection.fetch.register({ path: ROUTE, methods: ["GET", "POST"], requestBody: "buffered", fetch: async (request) => { try { const body = await readJson(request); const sid = String(body.sessionId || "unknown"); if (body.action === "selfCheck" || body.selfCheck === true) return json(Object.assign(stateSnapshot(), { selfCheck: await runSelfCheck(ctx) }), 200); if (body.action === "retry") return json(Object.assign(stateSnapshot(), { ok: false, error: "retry-host-adapter-not-live-tested", manualStatus }), 409); if (typeof body.mode === "string" && modes.includes(body.mode)) { mode = body.mode; if (mode !== "off") lastNonOff = mode; sessionModes.set(sid, { lastNonOff: lastNonOff, at: new Date().toISOString() }); refr(ctx); persist(); return json(Object.assign(stateSnapshot(), { selfCheck: await runSelfCheck(ctx) }), 200); } if (body.flushSelfCheck === true) selfCheck = null; return json(Object.assign(stateSnapshot(), { selfCheck: mode === "off" ? null : await runSelfCheck(ctx) }), 200); } catch (error) { return json({ ok: false, error: String(error?.message || error) }, 500); } } }), "dsh-custom-prompt-injection-v2: route"); });
  function refr(c) { try { refreshPayloads(); } catch (error) { console.warn("[cpi-v2] refresh failed:", String(error?.message || error)); } unmount(c); mount(c, mode); }
  ctx.effect(() => { try { ctx.systemPrompt.section({ name: OWNER + ":self-test-unused", order: 999, text: "" }); } catch {} }, OWNER + ": bootstrap");
  // Real manual /retry (strong mode only): one explicit same-answer resample, independent of automatic retry budget.
  try { ctx.inject(["commands"], (scope) => { const commands = scope.get ? scope.get("commands") : scope.commands; if (!commands || typeof commands.register !== "function") return; scope.effect(() => commands.register({ name: "retry", description: "v2 strong mode: withhold the last finalized answer and regenerate once from existing context", recordInput: false, handler: (invocation) => handleManualRetry(invocation) }), "dsh-custom-prompt-injection-v2: /retry"); }); } catch (error) { console.warn("[cpi-v2] /retry registration skipped:", String(error?.message || error)); }
  // Projection: synchronous/pure fold; onChanged persists v2 ledger only.
  const anySchema = { parse: (value) => value }; const armorDef = { key: "armor", stateVersion: 6, stateSchema: anySchema, init: () => ({ running: false, verdict: null, category: "pass", severity: "none", warnings: [], seq: null, at: null, facts: null }), apply: armorProjectionApply, wire: { viewSchema: anySchema, view: (s) => s } };
  const bind = (p) => {
    try { ctx.effect(() => p.register(armorDef, OWNER + ": armor projection v2")); } catch {}
    try {
      ctx.effect(() => p.onChanged((session, key, value, seq) => {
        if (key !== "armor" || !value || value.running === true) return;
        const sid = String(session?.id || "unknown");
        if (typeof value.category === "string") autoRetry.observe(sid, value);
        if (value.category && value.category !== "pass") {
          const ev = { seq: typeof value.seq === "number" ? value.seq : Number(seq), time: value.at };
          appendLedger(session, ev, value);
        }
      }), OWNER + ": v2 ledger");
    } catch {}
  };
  const projections = ctx.get("sessionProjections"); if (projections !== undefined) bind(projections); else try { ctx.inject(["sessionProjections"], (inner) => bind(inner.get("sessionProjections"))); } catch {}

  // Shared manual/automatic surface seam. Original append-origin events stay in the durable transcript.
  function finalAssistantEvent(agent) {
    const session = agent && agent.session;
    const nodes = session && session.surface ? session.surface.nodes : null;
    if (!Array.isArray(nodes) || nodes.length === 0 || typeof session.snapshotEvents !== "function") return null;
    const seq = nodes[nodes.length - 1];
    const event = session.snapshotEvents(seq, seq + 1).find((item) => item && item.seq === seq);
    return event && event.type === "assistant/message" && event.data && event.data.message ? event : null;
  }
  function withholdFinalEvent(agent, original, queue) {
    const session = agent.session;
    if (typeof session.append !== "function") throw new Error("surface-append-unavailable");
    if (typeof queue !== "function") throw new Error("continuation-queue-unavailable");
    // Canonical null node: an empty system/message is surface-eligible, may cite shadowed nodes, and derives no wire message.
    // assistant/message cannot carry sourceEventSeqs in rc.4, so it cannot legally replace an existing node.
    const replacement = session.append("system/message", {
      turn: original.data.turn,
      step: original.data.step,
      message: { id: randomUUID(), role: "system", content: [], source: { kind: "system-prompt" } }
    }, { surfaceOp: { op: "replace", startSeq: original.seq, endSeq: original.seq }, sourceEventSeqs: [original.seq] });
    queue();
    return replacement;
  }
  function handleManualRetry(invocation) {
    const at = new Date().toISOString();
    if (mode !== "strong") return { kind: "error", text: "retry 仅在强力模式可用" };
    try {
      if (!invocation || !invocation.agent || invocation.agent.status !== "idle") return { kind: "error", text: "retry 需要当前会话空闲且已有最终回答" };
      if (invocation.signal && invocation.signal.aborted) return { kind: "error", text: "retry 已取消，未修改会话" };
      const agent = invocation.agent;
      const original = finalAssistantEvent(agent);
      if (!original) return { kind: "error", text: "retry 未找到可重采的最终回答，未修改会话" };
      const visible = Array.isArray(original.data.message.content) && original.data.message.content.some((block) => block && block.type === "text" && typeof block.text === "string" && block.text.trim());
      if (!visible) return { kind: "error", text: "retry 最后一条不是可见最终回答，未修改会话" };
      const commandId = String(invocation.commandId || "");
      if (typeof agent.followup !== "function") throw new Error("followup-api-unavailable");
      const notice = buildManualRetryMessage(randomUUID, commandId, original.data.turn, original.seq);
      manualStatus = { state: "queuing", commandId, sessionId: String(agent.id || ""), parentTurn: original.data.turn, shadowedSeq: original.seq, at };
      const replacement = withholdFinalEvent(agent, original, () => agent.followup(notice));
      manualStatus = { state: "queued", commandId, sessionId: String(agent.id || ""), parentTurn: original.data.turn, shadowedSeq: original.seq, replacementSeq: replacement.seq, at };
      console.warn("[cpi-v2] manual /retry queued once (shadowed seq " + original.seq + ")");
      appendRetryRecord({ sid: String(agent.id || ""), turn: original.data.turn, phase: "manual", attemptIndex: 1, trigger: "manual", category: "manual", severity: "none", warnings: [], accepted: true, stopReason: "manual", shadowedSeq: original.seq });
      return { kind: "success", text: "已请求重采一次" };
    } catch (error) {
      manualStatus = { state: "failed", commandId: String(invocation?.commandId || ""), reason: String(error?.message || error), at: new Date().toISOString() };
      appendRetryRecord({ sid: invocation && invocation.agent ? String(invocation.agent.id || "") : null, phase: "manual", attemptIndex: 1, trigger: "manual", category: "manual", severity: "none", warnings: [], accepted: false, stopReason: "error", reason: manualStatus.reason });
      return { kind: "error", text: "retry 失败：" + manualStatus.reason };
    }
  }

  // F-02 bridge/alert helpers: the bridge is ordinary plugin-sourced next-turn context, never a system-prefix mutation.
  function measureContextRatio(agent) {
    try {
      const tm = typeof ctx.get === "function" ? ctx.get("tokenMeter") : ctx.tokenMeter;
      const session = agent && agent.session;
      if (!tm || typeof tm.measure !== "function" || !session) return null;
      const measured = tm.measure(session);
      const total = Number(measured && measured.totalTokens);
      let window = null;
      if (typeof tm.contextPressure === "function") { const p = tm.contextPressure(session); if (p && Number.isFinite(p.contextWindow) && p.contextWindow > 0) window = p.contextWindow; }
      if (!Number.isFinite(total) || !Number.isFinite(window) || window <= 0) return null;
      return Math.max(0, total / window);
    } catch (error) { bridgeError = "ratio:" + String(error && error.message || error); return null; }
  }
  function maybeScheduleBridge(payload) {
    if (mode !== "strong") return;
    const agent = payload && payload.agent;
    const turn = payload && payload.turn;
    const session = agent && agent.session;
    const nodes = session && session.surface ? session.surface.nodes : null;
    const lastNodeSeq = Array.isArray(nodes) && nodes.length ? nodes[nodes.length - 1] : null;
    const sid = agent && agent.id != null ? String(agent.id) : null;
    if (!sid || typeof turn !== "number" || lastNodeSeq == null) return;
    try {
      const rec = autoRetry.evaluation(sid);
      if (!rec || rec.turn !== turn || rec.seq !== lastNodeSeq) return;
      const ratio = measureContextRatio(agent);
      const compacted = compactedSessions.delete(sid);
      const warnings = Array.isArray(rec.warnings) ? rec.warnings : [];
      const alert = (rec.severity === "red" || rec.severity === "yellow") && warnings.length > 0;
      const input = { sid, seq: rec.seq, warnings: alert ? warnings : [], labels: {}, consume: !alert, ...(ratio === null ? {} : { ratio }), ...(compacted ? { compacted: true } : {}) };
      const previous = bridgeStates.get(sid);
      const next = advanceBridge(previous, input);
      bridgeStates.set(sid, next.state);
      bridgeError = null;
    } catch (error) { bridgeError = "schedule:" + String(error && error.message || error); console.warn("[cpi-v2] bridge schedule failed:", String(error && error.message || error)); }
  }
  function maybeInjectBridge(payload, decision) {
    if (mode !== "strong" || !decision || decision.kind !== "enter" || !Array.isArray(decision.messages)) return decision;
    const agent = payload && payload.agent;
    const sid = agent && agent.id != null ? String(agent.id) : null;
    if (!sid) return decision;
    const genuine = new Set(["user", "agent-message", "schedule", "goal"]);
    if (!decision.messages.some((m) => m && m.role === "user" && m.source && genuine.has(m.source.kind))) return decision;
    const state = bridgeStates.get(sid);
    if (!state || !state.pending) return decision;
    try {
      const pending = state.pending;
      const rendered = renderPendingBridge(pending, {});
      if (!rendered) return decision;
      const message = { id: randomUUID(), role: "user", content: [{ type: "text", text: rendered }], source: { kind: "custom-prompt-injection:bridge", form: "context-bridge", bridgeKind: pending.kind, ...(pending.includeMilestone ? { includeMilestone: true } : {}), ...(pending.warnings ? { warnings: pending.warnings.map((w) => w.id) } : {}) } };
      bridgeStates.set(sid, Object.assign({}, state, { pending: null }));
      lastBridgeInjection = { state: "injected", sid, turn: payload && payload.turn, bridgeKind: pending.kind, includeMilestone: !!pending.includeMilestone, alertIds: (pending.warnings || []).map((w) => w.id), at: new Date().toISOString() };
      bridgeError = null;
      return Object.assign({}, decision, { messages: [...decision.messages, message] });
    } catch (error) { bridgeError = "inject:" + String(error && error.message || error); console.warn("[cpi-v2] bridge injection failed:", String(error && error.message || error)); return decision; }
  }

  // F-05 automatic resampling. First turn of a session: rules-only up to 9 extra. Later turns: high-confidence rules candidate -> Flash low judge -> up to 2 extra.
  async function maybeAutoResample(payload) {
    if (mode !== "strong") return false;
    const agent = payload && payload.agent;
    const turn = payload && payload.turn;
    const session = agent && agent.session;
    const nodes = session && session.surface ? session.surface.nodes : null;
    const lastNodeSeq = Array.isArray(nodes) && nodes.length ? nodes[nodes.length - 1] : null;
    const sid = agent && agent.id != null ? String(agent.id) : null;
    if (!sid || typeof turn !== "number" || lastNodeSeq == null) return false;
    const decision = autoRetry.evaluate(sid, turn, lastNodeSeq);
    const rec = decision.evaluation;
    if (!rec) return false;
    if (!decision.retry && !decision.needsJudge) return false;
    const runKey = decision.runKey;
    let shadowedSeq = null;
    let judgeInfo = null;
    try {
      if (!session || typeof session.snapshotEvents !== "function" || (typeof agent.inject !== "function" && typeof agent.followup !== "function")) throw new Error("surface-or-continuation-api-unavailable");
      const original = session.snapshotEvents(rec.seq, rec.seq + 1).find((event) => event && event.seq === rec.seq);
      if (!original || original.type !== "assistant/message" || !original.data || !original.data.message) throw new Error("final-assistant-event-not-found");
      const finalText = (Array.isArray(original.data.message.content) ? original.data.message.content : []).filter((b) => b && b.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n");
      if (decision.needsJudge) {
        lastAutoRetry = { state: "judging", sessionId: sid, turn, phase: decision.phase, attempt: decision.attempt, limit: decision.limit, seq: rec.seq, at: new Date().toISOString() };
        if (typeof ctx.get !== "function") throw new Error("llm-service-lookup-unavailable"); const llm = ctx.get("llm");
        const judged = await judgeFinalAnswer(llm, finalText, { signal: payload && payload.signal, threshold: JUDGE_THRESHOLD });
        judgeInfo = judged;
        if (!judged.resample) {
          const failed = !judged.called || judged.reason === "invalid_judge";
          const judgeDiag = judged.distribution ? { distribution: judged.distribution, threshold: judged.threshold } : { called: judged.called, reason: judged.reason, parseReason: judged.parseReason || null, finishKind: judged.finishKind || null, rawLength: judged.rawLength ?? null, rawPreview: judged.rawPreview || null, threshold: judged.threshold };
          autoRetry.noteSkip(runKey, { state: failed ? "judge-error" : "judge-keep", reason: judged.reason, distribution: judged.distribution, threshold: judged.threshold });
          lastAutoRetry = { state: failed ? "judge-error" : "judge-keep", sessionId: sid, turn, phase: decision.phase, attempt: decision.attempt, limit: decision.limit, seq: rec.seq, reason: judged.reason, threshold: judged.threshold, distribution: judged.distribution, parseReason: judged.parseReason || null, finishKind: judged.finishKind || null, rawLength: judged.rawLength ?? null, at: new Date().toISOString() };
          appendRetryRecord({ sid, turn, phase: decision.phase, attemptIndex: decision.attempt, trigger: "auto", category: rec.category, severity: rec.severity, warnings: rec.warnings.map((w) => w.id), judge: judgeDiag, accepted: false, stopReason: judged.reason });
          console.warn("[cpi-v2] later-turn judge kept answer: " + judged.reason);
          return false;
        }
      }
      const notice = buildAutoRetryMessage(randomUUID, decision.attempt, decision.limit, rec.seq);
      const replacement = withholdFinalEvent(agent, original, () => {
        if (typeof agent.inject === "function") {
          try { agent.inject(notice); return; } catch (injectError) { if (typeof agent.followup !== "function") throw injectError; }
        }
        agent.followup(notice);
      });
      shadowedSeq = replacement.seq;
      const now = new Date().toISOString();
      autoRetry.commit(runKey, rec.seq, { at: now, phase: decision.phase, limit: decision.limit, distribution: judgeInfo && judgeInfo.distribution || null, threshold: judgeInfo ? judgeInfo.threshold : null });
      lastAutoRetry = { state: "retry-injected", phase: decision.phase, sessionId: sid, turn, step: rec.step, attempt: decision.attempt, limit: decision.limit, shadowedSeq: rec.seq, replacementSeq: replacement.seq, category: rec.category, judge: judgeInfo ? { called: judgeInfo.called, reason: judgeInfo.reason, distribution: judgeInfo.distribution, threshold: judgeInfo.threshold } : null, at: now };
      appendRetryRecord({ sid, turn, phase: decision.phase, attemptIndex: decision.attempt, trigger: "auto", category: rec.category, severity: rec.severity, warnings: rec.warnings.map((w) => w.id), judge: judgeInfo && judgeInfo.distribution ? { distribution: judgeInfo.distribution, threshold: judgeInfo.threshold } : null, accepted: true, stopReason: judgeInfo ? judgeInfo.reason : "first-turn-rule", shadowedSeq: rec.seq });
      console.warn("[cpi-v2] auto-resample " + decision.attempt + "/" + decision.limit + " (" + decision.phase + ") queued for turn " + turn + " (shadowed seq " + rec.seq + ")");
      return true;
    } catch (error) {
      autoRetry.noteFailure(runKey, shadowedSeq, String(error && error.message || error));
      lastAutoRetry = { state: "retry-failed", sessionId: sid, turn, reason: String(error && error.message || error), at: new Date().toISOString() };
      appendRetryRecord({ sid, turn, phase: decision.phase || "first", attemptIndex: decision.attempt || null, trigger: "auto", category: rec.category, severity: rec.severity, warnings: rec.warnings.map((w) => w.id), accepted: false, stopReason: "error", reason: String(error && error.message || error) });
      console.warn("[cpi-v2] auto-resample failed:", String(error && error.message || error));
      return false;
    }
  }
  try {
    ctx.on("agent/turn-stopping", async (payload) => {
      let retried = false;
      try { retried = await maybeAutoResample(payload) === true; } catch (error) { lastAutoRetry = { state: "retry-failed", reason: String(error && error.message || error), at: new Date().toISOString() }; console.warn("[cpi-v2] auto-resample hook failed:", String(error && error.message || error)); }
      if (!retried) { try { maybeScheduleBridge(payload); } catch (error) { bridgeError = String(error && error.message || error); } }
    });
  } catch (error) { console.warn("[cpi-v2] auto-resample hook registration skipped:", String(error && error.message || error)); }
  try {
    ctx.on("session/event", (session, event) => { if (session && event && typeof event.type === "string" && (event.type === "compaction/end" || event.type === "compaction/prune")) compactedSessions.add(String(session.id || "unknown")); });
  } catch (error) { console.warn("[cpi-v2] compaction reset hook skipped:", String(error && error.message || error)); }
  try {
    ctx.on("agent/pre-step", async (payload, next) => {
      const decision = await next();
      try { return maybeInjectBridge(payload, decision); } catch (error) { bridgeError = String(error && error.message || error); return decision; }
    });
  } catch (error) { console.warn("[cpi-v2] bridge pre-step hook registration skipped:", String(error && error.message || error)); }
}
