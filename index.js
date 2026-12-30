import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { classifyAssistantText, ARMOR_RULES_VERSION } from "./lib/armor.mjs";
import { RouteRuntime, FIXED_SLOTS, PROMPT_RUNTIME_REV } from "./lib/route-engine.mjs";
const PROMPT_REV = PROMPT_RUNTIME_REV;
import { createSessionModeStore, migrateLegacyDefaultMode, canonicalSessionId, DEFAULT_MODE } from "./lib/modes.mjs";
import { createSustainedStore } from "./lib/sustained.mjs";
import { planRetry, JUDGE_MODEL, JUDGE_THRESHOLD } from "./lib/control.mjs";
import { createAutoRetryLedger, buildAutoRetryMessage, buildManualRetryMessage } from "./lib/retry-runtime.mjs";
import { judgeFinalAnswer } from "./lib/judge-runtime.mjs";
export { parseJudgeDistribution, buildJudgeInput, planRetry, autoRetryEligible } from "./lib/control.mjs";
const OWNER = "dsh-custom-prompt-injection-v2";
export const name = OWNER;
export const inject = ["tools", "systemPrompt"];
export const version = "2.3.0";
export const modes = Object.freeze(["standard", "strong", "off"]);
/** F-05 writes require an active green/strong turn without a pending switch to blue/red. Mode payloads remain turn-level; retry safety follows the target immediately. */
export function retryWritePermitted(committedMode, pendingMode = null) {
  return committedMode === "strong" && (pendingMode === null || pendingMode === undefined || pendingMode === "strong");
}
export const ROUTE = "/api/dsh-custom-prompt-injection-v2/injection";
const BOOT = randomUUID();
const DATA_DIR = OWNER;
let modeStore = createSessionModeStore();
let sustainedStore = createSustainedStore();
let stateRev = 0; let stateError = null; let statePath = null; let ledgerPath = null; let ledgerError = null; const selfChecks = new Map(); let engine = null; let lastAutoRetry = null; let retryLedgerPath = null; let retryLedgerError = null;
const autoRetry = createAutoRetryLedger();
const sessionModes = new Map(); const seenLedger = new Set(); let manualStatus = { state: "idle" };
const routeRuntime = new RouteRuntime();
const turnBoundaries = new Map();
const pendingModes = new Map();
const pendingSustained = new Map();
function dataDir() { const home = process.env.DSH_HOME; return home ? join(home, DATA_DIR) : null; }
function legacyDigest(rev, sessions, defaultMode) { return createHash("sha256").update([OWNER, "v2-state", String(defaultMode), String(rev), JSON.stringify(sessions || {})].join("|")).digest("hex"); }
function digestDoc(rev, sessions, defaultMode, sustained) { return createHash("sha256").update([OWNER, "v2-state-v4", String(defaultMode), String(rev), JSON.stringify(sessions || {}), JSON.stringify(sustained || {})].join("|")).digest("hex"); }
function loadState() {
  const dir = dataDir(); if (!dir) return; statePath = join(dir, "state.json"); ledgerPath = join(dir, "flashboard-v2.jsonl"); retryLedgerPath = join(dir, "retry-events.jsonl");
  let migrated = false;
  try {
    const doc = JSON.parse(readFileSync(statePath, "utf8"));
    const validBase = doc && doc.owner === OWNER && (doc.defaultMode === "standard" || doc.defaultMode === "off") && doc.sessions && typeof doc.sessions === "object" && typeof doc.revision === "number";
    const validSustained = doc && doc.sustained && typeof doc.sustained === "object" && !Array.isArray(doc.sustained) && Object.values(doc.sustained).every((value) => typeof value === "boolean");
    if (validBase && doc.schema === 4 && validSustained && doc.digest === digestDoc(doc.revision, doc.sessions, doc.defaultMode, doc.sustained)) {
      modeStore = createSessionModeStore(doc.sessions, doc.defaultMode); sustainedStore = createSustainedStore(doc.sustained); stateRev = doc.revision;
    } else if (validBase && doc.schema === 3 && doc.digest === legacyDigest(doc.revision, doc.sessions, doc.defaultMode)) {
      // v2.3 schema 3 carried modes only; preserve every session mode and start the independent sustained switch off.
      modeStore = createSessionModeStore(doc.sessions, doc.defaultMode); sustainedStore = createSustainedStore({}); stateRev = doc.revision; migrated = true;
    } else if (doc && doc.owner === OWNER) {
      modeStore = createSessionModeStore({}, migrateLegacyDefaultMode(doc)); sustainedStore = createSustainedStore({}); migrated = true;
    }
  } catch {}
  if (!migrated && stateRev === 0) {
    try {
      const oldPath = join(dirname(dir), "dsh-custom-prompt-injection", "state.json");
      const old = JSON.parse(readFileSync(oldPath, "utf8"));
      if (old && old.owner === "dsh-custom-prompt-injection") { modeStore = createSessionModeStore({}, migrateLegacyDefaultMode(old)); sustainedStore = createSustainedStore({}); migrated = true; }
    } catch {}
  }
  if (migrated) persist();
}
function persist() {
  if (!statePath) return;
  try {
    stateRev += 1; const sessions = modeStore.snapshot(); const defaultMode = modeStore.defaultMode(); const sustained = sustainedStore.snapshot();
    const doc = { owner: OWNER, schema: 4, defaultMode, sessions, sustained, revision: stateRev, promptRev: PROMPT_REV, bootId: BOOT, updatedAt: new Date().toISOString() };
    doc.digest = digestDoc(stateRev, sessions, defaultMode, sustained); mkdirSync(dirname(statePath), { recursive: true }); const tmp = statePath + ".tmp"; writeFileSync(tmp, JSON.stringify(doc, null, 2) + "\n", "utf8"); renameSync(tmp, statePath); stateError = null;
  } catch (error) { stateError = String(error?.message || error); }
}
function appendLedger(session, event, result) { if (!ledgerPath || !event) return; try { const seq = event.seq; const sid = String(session?.id || "unknown"); const key = sid + ":" + seq + ":" + ARMOR_RULES_VERSION; if (seenLedger.has(key)) return; seenLedger.add(key); if (seenLedger.size > 5000) seenLedger.clear(); if (existsSync(ledgerPath) && statSync(ledgerPath).size >= 2 * 1024 * 1024) { renameSync(ledgerPath, ledgerPath + ".1"); } const rec = { schema: 2, at: new Date(event.time || Date.now()).toISOString(), sid, seq, mode: modeStore.get(sid).mode, ruleVersion: ARMOR_RULES_VERSION, promptRev: PROMPT_REV, shape: result.shape || null, category: result.category, severity: result.severity, verdict: result.verdict, confidence: result.confidence, warnings: (result.warnings || []).map((w) => ({ id: w.id, shape: w.shape || null, category: w.category, severity: w.severity, confidence: w.confidence })), uncertainty: Array.isArray(result.uncertainty) ? result.uncertainty : [], facts: result.facts }; appendFileSync(ledgerPath, JSON.stringify(rec) + "\n", "utf8"); ledgerError = null; } catch (error) { ledgerError = String(error?.message || error); } }
function appendRetryRecord(record) {
  if (!retryLedgerPath) return;
  try {
    const rec = Object.assign({ schema: 1, at: new Date().toISOString(), sid: null, rulesVersion: ARMOR_RULES_VERSION }, record); rec.mode = modeStore.get(String(rec.sid || "unknown")).mode;
    if (existsSync(retryLedgerPath) && statSync(retryLedgerPath).size >= 2 * 1024 * 1024) renameSync(retryLedgerPath, retryLedgerPath + ".1");
    appendFileSync(retryLedgerPath, JSON.stringify(rec) + "\n", "utf8"); retryLedgerError = null;
  } catch (error) { retryLedgerError = String(error?.message || error); }
}
export function armorProjectionApply(state, event) {
  if (!event || typeof event !== "object") return state;
  // DSH emits turn/start once per real user turn. Carry its seq through the turn so next-step injections (e.g. F-05 notices) never look like a new turn.
  if (event.type === "turn/start") return { running: false, verdict: null, shape: null, category: "pass", severity: "none", confidence: 0, warnings: [], uncertainty: [], facts: null, seq: null, at: event.time ?? null, turn: event.data?.turn ?? null, turnStartSeq: event.seq ?? null, eventPhase: "turn-start" };
  if (event.type === "user/message") return { running: true, verdict: null, shape: null, category: "pass", severity: "none", confidence: 0, warnings: [], uncertainty: [], seq: event.seq ?? null, at: event.time ?? null, facts: null, turn: state?.turn ?? event.data?.turn ?? null, turnStartSeq: state?.turnStartSeq ?? null };
  if (event.type === "assistant/message") {
    const content = event?.data?.message?.content; const texts = Array.isArray(content) ? content.filter((b) => b && b.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n") : ""; if (!texts.trim()) return state;
    const r = classifyAssistantText(texts); return { running: false, verdict: r.verdict, shape: r.shape, category: r.category, severity: r.severity, confidence: r.confidence, warnings: r.warnings, uncertainty: r.uncertainty, limitations: r.limitations, rulesVersion: r.rulesVersion, seq: event.seq ?? null, at: event.time ?? null, facts: r.facts, turn: event.data?.turn ?? state?.turn ?? null, step: event.data?.step ?? null, turnStartSeq: state?.turnStartSeq ?? null };
  }
  return state;
}
function json(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } }); }
async function readJson(req) { try { const s = await req.text(); return s ? JSON.parse(s) : {}; } catch { return {}; } }
function agentKeyOf(context) {
  const raw = context && context.agent && context.agent.id != null ? context.agent.id : context && context.session && context.session.id != null ? context.session.id : null;
  return raw == null ? null : canonicalSessionId(String(raw));
}
function boundaryTokenOf(sid) { return turnBoundaries.get(sid)?.token ?? "none"; }
// Armor projection events are ordered with the durable session log. Record this agent's own turn token
// and commit only its pending mode; disk reads happen at the first model step through the async waterfall.
function recordTurnBoundary(session, value, seq) {
  const rawId = session && session.id != null ? session.id : null;
  if (rawId == null) return;
  const sid = canonicalSessionId(String(rawId));
  const token = value?.turnStartSeq ?? value?.seq ?? seq;
  if (token == null) return;
  const prior = turnBoundaries.get(sid);
  if (prior && prior.token === token) return;
  turnBoundaries.set(sid, { token, turn: value?.turn ?? null });
  const from = modeStore.get(sid).mode; const pending = pendingModes.get(sid) || null; const fromSustained = sustainedStore.get(sid); let committed = false;
  if (pending && pending !== from) { modeStore.set(sid, pending); pendingModes.delete(sid); committed = true; }
  const wantSustained = pendingSustained.get(sid);
  if (wantSustained !== undefined && wantSustained !== fromSustained) { sustainedStore.set(sid, wantSustained); pendingSustained.delete(sid); committed = true; }
  if (committed) { persist(); console.warn("[cpi-v2] turn boundary for " + sid + ": mode " + from + " -> " + modeStore.get(sid).mode + "; sustained " + fromSustained + " -> " + sustainedStore.get(sid)); }
}
function syncSlotText(index, context) {
  const sid = agentKeyOf(context);
  const snapshot = sid ? routeRuntime.current(sid) : null;
  return snapshot && snapshot.texts ? (snapshot.texts[index] || "") : "";
}
async function lookupDisplayName(ctx, selection, signal) {
  const llm = typeof ctx.get === "function" ? ctx.get("llm") : ctx.llm;
  if (!llm || typeof llm.resolveModelInfo !== "function") return { ok: false, error: "LLM_CATALOG_UNAVAILABLE" };
  try {
    const info = await llm.resolveModelInfo(selection.provider, selection.model, signal);
    if (!info || typeof info.name !== "string" || info.name.length === 0) return { ok: false, error: "DISPLAY_NAME_UNAVAILABLE" };
    return { ok: true, name: info.name };
  } catch (error) { return { ok: false, error: String(error?.message || error) }; }
}
// Build/reuse this agent's immutable snapshot for the actual step selection. Table/payload reads happen
// only when this agent reaches a new turn or its actual (provider, raw model) identity changes mid-turn.
async function ensureRouteSnapshot(ctx, context) {
  const sid = agentKeyOf(context);
  if (!sid) return { snapshot: null, reason: "no-agent-identity" };
  const mode = modeStore.get(sid).mode;
  const sustained = sustainedStore.get(sid);
  const token = boundaryTokenOf(sid);
  const selection = context && context.modelSelection ? context.modelSelection : null;
  const base = { agentId: sid, boundaryToken: token, supplierRoute: selection && typeof selection.provider === "string" ? selection.provider : undefined, requestModelId: selection && typeof selection.model === "string" ? selection.model : undefined, mode, sustained };
  if (mode === "off") return routeRuntime.observeModelStep(base);
  if (!selection || typeof selection.provider !== "string" || !selection.provider || typeof selection.model !== "string" || !selection.model) return routeRuntime.observeModelStep(base);
  const current = routeRuntime.current(sid);
  if (current && String(current.boundaryToken) === String(token) && current.request.supplierRoute === selection.provider && current.request.requestModelId === selection.model && current.request.sustained === sustained) return { reused: true, switched: false, snapshot: current };
  const looked = await lookupDisplayName(ctx, selection, context.signal);
  if (!looked.ok) return routeRuntime.observeLookupFailure({ ...base, stage: "display-name-lookup-failed", error: looked.error });
  const observed = routeRuntime.observeModelStep({ ...base, displayName: looked.name });
  if (!observed.reused) {
    const snap = observed.snapshot;
    if (snap.failClosed) console.warn("[cpi-v2] route fail-closed for " + sid + ": " + snap.stage + " " + String(snap.error || ""));
    else console.warn("[cpi-v2] route snapshot " + snap.generation + " for " + sid + " at " + snap.origin + ": " + snap.stage + " -> " + (snap.route?.payloadRouteKey ?? "no-row") + " (" + snap.slots.filter((f) => f !== "empty-payload.md").length + " non-empty slots" + (snap.overlayError ? "; overlay-error " + snap.overlayError : "") + ")");
  }
  return observed;
}
function applyRouteSnapshot(snapshot, presentation) {
  if (!presentation || !Array.isArray(presentation.sections)) return;
  for (const spec of FIXED_SLOTS) {
    const hit = presentation.sections.find((section) => section && section.name === spec.section);
    if (hit) hit.text = snapshot && snapshot.texts ? (snapshot.texts[spec.index] || "") : "";
  }
}
function installRouteWaterfall(ctx) {
  try {
    ctx.on("system-prompt/assemble", async (assembly, context, next) => {
      let result;
      try { result = (await next()) || assembly; }
      catch (error) { console.warn("[cpi-v2] downstream system-prompt waterfall failed:", String(error?.message || error)); throw error; }
      try {
        const observed = await ensureRouteSnapshot(ctx, context);
        applyRouteSnapshot(observed.snapshot, result);
      } catch (error) {
        try { applyRouteSnapshot(null, result); } catch {}
        console.warn("[cpi-v2] route snapshot failed closed:", String(error?.message || error));
      }
      return result;
    });
  } catch (error) { console.warn("[cpi-v2] system-prompt assemble waterfall registration failed:", String(error?.message || error)); }
}
function mountedDefs() {
  return FIXED_SLOTS.map((spec) => ({
    name: spec.section, order: spec.order,
    // Synchronous fallback reads only this agent's cached immutable snapshot; the async waterfall
    // builds/refreshes it before admission. No disk read or global current text belongs here.
    text: (context) => syncSlotText(spec.index, context)
  }));
}
function mount(ctx) {
  try {
    ctx.effect(() => {
      const ds = [];
      for (const def of mountedDefs()) { try { ds.push(ctx.systemPrompt.section(def)); } catch (error) { console.warn("[cpi-v2] section registration failed:", String(error?.message || error)); } }
      return () => ds.splice(0).reverse().forEach((d) => { try { d(); } catch {} });
    }, "dsh-custom-prompt-injection-v2: fixed five-slot sections");
  } catch (error) { console.warn("[cpi-v2] mount failed:", String(error?.message || error)); }
  installRouteWaterfall(ctx);
}
function labelFor(m) { return m === "strong" ? "强力模式" : m === "standard" ? "标准模式" : "暂停注入"; }

async function runSelfCheck(ctx, sid) {
  const key = canonicalSessionId(String(sid == null ? "unknown" : sid));
  const mode = modeStore.get(key).mode;
  const snap = routeRuntime.current(key);
  let result;
  if (mode === "off") result = { state: "off", reason: null, checks: {}, sessionId: key, generation: snap?.generation ?? null };
  else if (!snap) result = { state: "pending", reason: "no-snapshot-yet", checks: {}, sessionId: key, generation: null };
  else {
    const summary = routeRuntime.snapshotFor(key);
    result = Object.assign({ state: snap.ok ? "ok" : "invalid", reason: snap.ok ? null : (snap.error || snap.stage), checks: {} }, summary);
  }
  if (mode !== "off") { selfChecks.set(key, result); if (result.state === "invalid") console.warn("[cpi-v2] self-check invalid for session", key, JSON.stringify({ stage: result.stage, error: result.error, failClosed: result.failClosed })); }
  return result;
}

function stateSnapshot(sid) {
  const key = canonicalSessionId(String(sid == null ? "unknown" : sid)); const rec = modeStore.get(key); const selfCheck = selfChecks.get(key) || null; const pending = pendingModes.get(key) || null; const display = pending || rec.mode; const runtime = routeRuntime.snapshotFor(key); const sustained = sustainedStore.get(key); const sustainedPending = pendingSustained.has(key) ? pendingSustained.get(key) : null; const sustainedDisplay = sustainedPending === null ? sustained : sustainedPending;
  return { ok: true, owner: OWNER, version, promptRev: PROMPT_REV, mode: rec.mode, display, pending, label: labelFor(display), statusLabel: selfCheck?.state === "ok" ? "生效" : selfCheck?.state === "invalid" ? "失效" : "轮次级自检", selfCheck, runtime, sustained, sustainedPending, sustainedDisplay, sustainedLabel: sustainedDisplay ? "持续工作：开" : "持续工作：关", sustainedSessions: sustainedStore.snapshot(), lastNonOff: rec.lastNonOff, defaultMode: modeStore.defaultMode(), sessionModes: modeStore.snapshot(), persist: { supported: !!statePath, path: statePath, error: stateError }, ledger: { path: ledgerPath, error: ledgerError }, retryLedger: { path: retryLedgerPath, error: retryLedgerError }, judge: Object.assign({ threshold: JUDGE_THRESHOLD }, JUDGE_MODEL), manualStatus, autoRetry: Object.assign(autoRetry.snapshot(), { last: lastAutoRetry }) };
}

export function installTestHooks(ctx) { engine = ctx; }
export function apply(ctx) {
  loadState(); if (statePath && !existsSync(statePath)) persist();
  mount(ctx);
  const sessionKey = (value) => canonicalSessionId(value);
  ctx.inject(["connection"], (scope) => {
    scope.effect(() => scope.connection.fetch.register({
      path: ROUTE, methods: ["GET", "POST"], requestBody: "buffered",
      fetch: async (request) => {
        try {
          const body = await readJson(request); const sid = sessionKey(body.sessionId);
          if (body.action === "selfCheck" || body.selfCheck === true) return json(Object.assign(stateSnapshot(sid), { selfCheck: await runSelfCheck(ctx, sid) }), 200);
          if (body.action === "retry") return json(Object.assign(stateSnapshot(sid), { ok: false, error: "retry-host-adapter-not-live-tested", manualStatus }), 409);
          if (typeof body.mode === "string" && modes.includes(body.mode)) {
            // Mode requests are turn-level: keep the active mode and this turn's five texts unchanged; commit pending at the next user-turn boundary.
            if (body.mode === modeStore.get(sid).mode) pendingModes.delete(sid); else pendingModes.set(sid, body.mode);
            if (body.mode !== "off") modeStore.remember(sid, body.mode);
            return json(Object.assign(stateSnapshot(sid), { selfCheck: await runSelfCheck(ctx, sid) }), 200);
          }
          if (typeof body.sustained === "boolean") {
            // Independent session switch, also turn-level. Only explicit user UI sends this; no agent tool exposes it.
            if (body.sustained === sustainedStore.get(sid)) pendingSustained.delete(sid); else pendingSustained.set(sid, body.sustained);
            return json(Object.assign(stateSnapshot(sid), { selfCheck: await runSelfCheck(ctx, sid) }), 200);
          }
          if (body.flushSelfCheck === true) selfChecks.delete(sid);
          const rec = modeStore.get(sid); const selfCheck = rec.mode === "off" ? null : await runSelfCheck(ctx, sid);
          return json(Object.assign(stateSnapshot(sid), { selfCheck }), 200);
        } catch (error) { return json({ ok: false, error: String(error?.message || error) }, 500); }
      }
    }), "dsh-custom-prompt-injection-v2: route");
  });
  ctx.effect(() => { try { ctx.systemPrompt.section({ name: OWNER + ":self-test-unused", order: 999, text: "" }); } catch {} }, OWNER + ": bootstrap");
  // Real manual /retry (strong mode only): one explicit same-answer resample, independent of automatic retry budget.
  try { ctx.inject(["commands"], (scope) => { const commands = scope.get ? scope.get("commands") : scope.commands; if (!commands || typeof commands.register !== "function") return; scope.effect(() => commands.register({ name: "retry", description: "v2 strong mode: withhold the last finalized answer and regenerate once from existing context", recordInput: false, handler: (invocation) => handleManualRetry(invocation) }), "dsh-custom-prompt-injection-v2: /retry"); }); } catch (error) { console.warn("[cpi-v2] /retry registration skipped:", String(error?.message || error)); }
  // Projection: pure armor fold incl. turn/start identity; onChanged commits the per-session turn snapshot and writes the metadata-only ledger.
  const anySchema = { parse: (value) => value }; const armorDef = { key: "armor", stateVersion: 7, stateSchema: anySchema, init: () => ({ running: false, verdict: null, shape: null, category: "pass", severity: "none", confidence: 0, warnings: [], uncertainty: [], rulesVersion: ARMOR_RULES_VERSION, seq: null, at: null, facts: null }), apply: armorProjectionApply, wire: { viewSchema: anySchema, view: (s) => s } };
  const bind = (p) => {
    try { ctx.effect(() => p.register(armorDef, OWNER + ": armor projection v2")); } catch {}
    try {
      ctx.effect(() => p.onChanged((session, key, value, seq) => {
        if (key !== "armor" || !value) return;
        if (value.eventPhase === "turn-start" || value.running === true) { recordTurnBoundary(session, value, seq); return; }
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

  // Blue/red are hard-off for new retry writes, even while a strong turn is still finishing or a switch is only pending.
  function retryWriteAllowedFor(sid) {
    const key = canonicalSessionId(String(sid == null ? "unknown" : sid));
    return retryWritePermitted(modeStore.get(key).mode, pendingModes.get(key) ?? null) && routeRuntime.resampleEligible(key);
  }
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
    if (!agent || !retryWriteAllowedFor(agent.id)) throw new Error("retry-write-disabled-by-mode");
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
    const retrySid = String(invocation && invocation.agent && invocation.agent.id != null ? invocation.agent.id : "unknown");
    if (!retryWriteAllowedFor(retrySid)) return { kind: "error", text: "retry 已被当前或待生效档位禁用（仅绿档强力模式且当前路由参与重采的 DeepSeek 行允许；蓝/红或其他品牌立即停止新的重采）" };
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

  // F-05 automatic resampling. First turn of a session: rules-only up to 9 extra. Later turns: high-confidence rules candidate -> Flash low judge -> up to 2 extra.
  async function maybeAutoResample(payload) {
    const agent = payload && payload.agent;
    const turn = payload && payload.turn;
    const session = agent && agent.session;
    const nodes = session && session.surface ? session.surface.nodes : null;
    const lastNodeSeq = Array.isArray(nodes) && nodes.length ? nodes[nodes.length - 1] : null;
    const sid = agent && agent.id != null ? String(agent.id) : null;
    if (!sid || typeof turn !== "number" || lastNodeSeq == null) return false;
    if (!retryWriteAllowedFor(sid)) return false;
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
      // A judge await may yield while the UI switches to blue/red; re-check immediately before the only write.
      if (!retryWriteAllowedFor(sid)) {
        const reason = "retry-disabled-by-current-or-pending-mode";
        autoRetry.noteSkip(runKey, { state: "mode-disabled", reason });
        lastAutoRetry = { state: "mode-disabled", sessionId: sid, turn, phase: decision.phase, attempt: decision.attempt, limit: decision.limit, seq: rec.seq, reason, at: new Date().toISOString() };
        appendRetryRecord({ sid, turn, phase: decision.phase, attemptIndex: decision.attempt, trigger: "auto", category: rec.category, severity: rec.severity, warnings: rec.warnings.map((w) => w.id), accepted: false, stopReason: reason });
        console.warn("[cpi-v2] auto-resample skipped: retry disabled by current/pending mode");
        return false;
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
      lastAutoRetry = { state: "retry-injected", phase: decision.phase, sessionId: sid, turn, step: rec.step, attempt: decision.attempt, limit: decision.limit, cascadeIndex: decision.attempt, shadowedSeq: rec.seq, replacementSeq: replacement.seq, shape: rec.shape || null, category: rec.category, rulesVersion: ARMOR_RULES_VERSION, judge: judgeInfo ? { called: judgeInfo.called, reason: judgeInfo.reason, distribution: judgeInfo.distribution, threshold: judgeInfo.threshold } : null, at: now };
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
  // F-05 automatic resampling remains active in strong mode. No F-02 bridge or alert enters the model context.
  try {
    ctx.on("agent/turn-stopping", async (payload) => {
      try { await maybeAutoResample(payload); } catch (error) { lastAutoRetry = { state: "retry-failed", reason: String(error && error.message || error), at: new Date().toISOString() }; console.warn("[cpi-v2] auto-resample hook failed:", String(error && error.message || error)); }
    });
  } catch (error) { console.warn("[cpi-v2] auto-resample hook registration skipped:", String(error && error.message || error)); }
}
