import { createHash, randomUUID } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { classifyAssistantText, ARMOR_RULES_VERSION } from "./lib/armor.mjs";
import { PROMPT_REV, SECTION_L1, SECTION_L2, loadPayloads, payloadText, refreshPayloads, checkInjectionPresence } from "./lib/prompts.mjs";

export const name = "dsh-custom-prompt-injection-v2";
export const inject = ["tools", "systemPrompt"];
export const version = "2.0.2";
export const modes = Object.freeze(["standard", "strong", "off"]);
export const ROUTE = "/api/dsh-custom-prompt-injection-v2/injection";
const OWNER = name;
const BOOT = randomUUID();
const DATA_DIR = OWNER;
const DEFAULTS = { mode: "standard", lastNonOff: "standard" };
let mode = DEFAULTS.mode;
let lastNonOff = DEFAULTS.lastNonOff;
let stateRev = 0;
let stateError = null;
let statePath = null;
let ledgerPath = null;
let ledgerError = null;
let injectionDisposer = null;
let selfCheck = null;
let engine = null;
const sessionModes = new Map();
const seenLedger = new Set();

function dataDir() { const home = process.env.DSH_HOME; return home ? join(home, DATA_DIR) : null; }
function digest(m, rev) { return createHash("sha256").update([OWNER, "v2", m, String(rev)].join("|")).digest("hex"); }

function loadState() {
  const dir = dataDir(); if (!dir) return;
  statePath = join(dir, "state.json"); ledgerPath = join(dir, "flashboard-v2.jsonl");
  try {
    const doc = JSON.parse(readFileSync(statePath, "utf8"));
    if (doc && doc.owner === OWNER && doc.schema === 2 && modes.includes(doc.mode) && doc.digest === digest(doc.mode, doc.revision)) {
      mode = doc.mode; lastNonOff = modes.includes(doc.lastNonOff) && doc.lastNonOff !== "off" ? doc.lastNonOff : "standard"; stateRev = doc.revision;
    }
  } catch {}
}

function persist() {
  if (!statePath) return;
  try {
    stateRev += 1;
    const doc = { owner: OWNER, schema: 2, mode, lastNonOff, revision: stateRev, promptRev: PROMPT_REV, bootId: BOOT, updatedAt: new Date().toISOString() };
    doc.digest = digest(mode, stateRev);
    mkdirSync(dirname(statePath), { recursive: true });
    const tmp = statePath + ".tmp";
    writeFileSync(tmp, JSON.stringify(doc, null, 2) + "\n", "utf8");
    renameSync(tmp, statePath);
    stateError = null;
  } catch (error) { stateError = String(error?.message || error); }
}

function appendLedger(session, event, result) {
  if (!ledgerPath || !event) return;
  try {
    const seq = event.seq; const sid = String(session?.id || "unknown"); const key = sid + ":" + seq + ":" + ARMOR_RULES_VERSION;
    if (seenLedger.has(key)) return;
    seenLedger.add(key); if (seenLedger.size > 5000) seenLedger.clear();
    if (existsSync(ledgerPath) && statSync(ledgerPath).size >= 2 * 1024 * 1024) renameSync(ledgerPath, ledgerPath + ".1");
    const rec = { schema: 2, at: new Date(event.time || Date.now()).toISOString(), sid, seq, mode, ruleVersion: ARMOR_RULES_VERSION, promptRev: PROMPT_REV, category: result.category, severity: result.severity, verdict: result.verdict, warnings: result.warnings.map((w) => ({ id: w.id, category: w.category, severity: w.severity, confidence: w.confidence })), facts: result.facts };
    appendFileSync(ledgerPath, JSON.stringify(rec) + "\n", "utf8"); ledgerError = null;
  } catch (error) { ledgerError = String(error?.message || error); }
}

export function armorProjectionApply(state, event) {
  if (!event || typeof event !== "object") return state;
  if (event.type === "user/message") return { running: true, verdict: null, category: "pass", severity: "none", warnings: [], seq: event.seq ?? null, at: event.time ?? null, facts: null };
  if (event.type === "assistant/message") {
    const content = event?.data?.message?.content;
    const texts = Array.isArray(content) ? content.filter((b) => b && b.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n") : "";
    if (!texts.trim()) return state;
    const r = classifyAssistantText(texts);
    return { running: false, verdict: r.verdict, category: r.category, severity: r.severity, confidence: r.confidence, warnings: r.warnings, seq: event.seq ?? null, at: event.time ?? null, facts: r.facts, turn: event.data?.turn ?? null, step: event.data?.step ?? null };
  }
  return state;
}

function json(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } }); }
async function readJson(req) { try { const s = await req.text(); return s ? JSON.parse(s) : {}; } catch { return {}; } }
function mountedDefs(m) { if (m === "off") return []; return [{ name: SECTION_L1, order: 100, text: () => payloadText("kernel-en") }, { name: SECTION_L2, order: 200, text: () => payloadText("reinforcement-en") }]; }
function unmount() { if (injectionDisposer) { const d = injectionDisposer; injectionDisposer = null; try { d(); } catch {} } }
function mount(ctx, m) {
  unmount(ctx); const defs = mountedDefs(m); if (!defs.length) return;
  try {
    injectionDisposer = ctx.effect(() => {
      const ds = [];
      for (const def of defs) { try { ds.push(ctx.systemPrompt.section(def)); } catch (error) { console.warn("[cpi-v2] section registration failed:", String(error?.message || error)); } }
      return () => ds.splice(0).reverse().forEach((d) => { try { d(); } catch {} });
    }, "dsh-custom-prompt-injection-v2: sections " + m);
  } catch (error) { console.warn("[cpi-v2] mount failed:", String(error?.message || error)); }
}
function labelFor(m) { return m === "strong" ? "强力注入" : m === "standard" ? "启用注入" : "暂停注入"; }

async function runSelfCheck(ctx) {
  let result;
  try {
    if (!ctx?.systemPrompt || typeof ctx.systemPrompt.assemble !== "function") result = { state: "invalid", reason: "assemble-unavailable", checks: {} };
    else { const c = checkInjectionPresence(await ctx.systemPrompt.assemble({})); result = Object.assign({ turnSeq: selfCheck?.turnSeq ?? null }, c); if (mode === "off" || !["standard", "strong"].includes(mode)) result = Object.assign({}, result, { state: "off" }); }
  } catch (error) { result = { state: "invalid", reason: String(error?.message || error), checks: {} }; }
  if (mode !== "off") selfCheck = result; return result;
}

function stateSnapshot() {
  return { ok: true, owner: OWNER, version, promptRev: PROMPT_REV, mode, display: mode, pending: null, label: labelFor(mode), statusLabel: selfCheck?.state === "ok" ? "生效" : selfCheck?.state === "invalid" ? "失效" : "轮次级自检", selfCheck, lastNonOff, sessionModes: Object.fromEntries(sessionModes), persist: { supported: !!statePath, path: statePath, error: stateError }, ledger: { path: ledgerPath, error: ledgerError }, runtimeAnchors: { enabled: false } };
}

export function installTestHooks(ctx) { engine = ctx; }

export function apply(ctx) {
  loadPayloads(); loadState(); if (statePath && !existsSync(statePath)) persist();
  mount(ctx, mode);
  ctx.inject(["connection"], (scope) => {
    scope.effect(() => scope.connection.fetch.register({
      path: ROUTE, methods: ["GET", "POST"], requestBody: "buffered",
      fetch: async (request) => {
        try {
          const body = await readJson(request); const sid = String(body.sessionId || "unknown");
          if (body.action === "retry") return json(Object.assign(stateSnapshot(), { ok: false, error: "retry-removed" }), 410);
          if (body.action === "selfCheck" || body.selfCheck === true) return json(Object.assign(stateSnapshot(), { selfCheck: await runSelfCheck(ctx) }), 200);
          if (typeof body.mode === "string" && modes.includes(body.mode)) { mode = body.mode; if (mode !== "off") lastNonOff = mode; sessionModes.set(sid, { lastNonOff, at: new Date().toISOString() }); refr(ctx); persist(); return json(Object.assign(stateSnapshot(), { selfCheck: await runSelfCheck(ctx) }), 200); }
          if (body.flushSelfCheck === true) selfCheck = null;
          return json(Object.assign(stateSnapshot(), { selfCheck: mode === "off" ? null : await runSelfCheck(ctx) }), 200);
        } catch (error) { return json({ ok: false, error: String(error?.message || error) }, 500); }
      }
    }), "dsh-custom-prompt-injection-v2: route");
  });
  function refr(c) { try { refreshPayloads(); } catch (error) { console.warn("[cpi-v2] refresh failed:", String(error?.message || error)); } unmount(c); mount(c, mode); }
  ctx.effect(() => { try { ctx.systemPrompt.section({ name: OWNER + ":self-test-unused", order: 999, text: "" }); } catch {} }, OWNER + ": bootstrap");

  // Read-only diagnostics: classify finalized text and persist metadata only. Never edit messages or history.
  const anySchema = { parse: (value) => value };
  const armorDef = { key: "armor", stateVersion: 6, stateSchema: anySchema, init: () => ({ running: false, verdict: null, category: "pass", severity: "none", warnings: [], seq: null, at: null, facts: null }), apply: armorProjectionApply, wire: { viewSchema: anySchema, view: (s) => s } };
  const bind = (p) => {
    try { ctx.effect(() => p.register(armorDef, OWNER + ": armor projection v2")); } catch {}
    try {
      ctx.effect(() => p.onChanged((session, key, value, seq) => {
        if (key !== "armor" || !value || value.running === true) return;
        if (value.category && value.category !== "pass") { const ev = { seq: typeof value.seq === "number" ? value.seq : Number(seq), time: value.at }; appendLedger(session, ev, value); }
      }), OWNER + ": v2 ledger");
    } catch {}
  };
  const projections = ctx.get("sessionProjections"); if (projections !== undefined) bind(projections); else try { ctx.inject(["sessionProjections"], (inner) => bind(inner.get("sessionProjections"))); } catch {}
}
