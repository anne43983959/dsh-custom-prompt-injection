import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const home = mkdtempSync(join(tmpdir(), "cpi-armor-ledger-")); const prevHome = process.env.DSH_HOME; process.env.DSH_HOME = home;
const data = join(home, "dsh-custom-prompt-injection-v2"); mkdirSync(data, { recursive: true });
const plugin = await import("../index.js");
const sections = new Map(); let armorDef = null; let changed = null;
const projection = { register(def) { armorDef = def; return () => {}; }, onChanged(cb) { changed = cb; return () => {}; } };
const ctx = {
  on() { return () => {}; }, effect(fn) { return fn(); },
  get(name) { if (name === "sessionProjections") return projection; return undefined; },
  inject(deps, cb) { if (deps[0] === "sessionProjections") cb({ get() { return projection; }, effect(fn) { return fn(); } }); else if (deps[0] === "commands") cb({ get() { return undefined; }, effect(fn) { return fn(); } }); },
  systemPrompt: { section(def) { sections.set(def.name, def); return () => {}; }, async assemble() { return { sections: [] }; } }
};
plugin.apply(ctx);
test("projection + onChanged writes armor-v3 metadata to flashboard ledger without final text/reasoning", () => {
  assert.ok(armorDef && changed); assert.equal(armorDef.stateVersion, 7); assert.equal(armorDef.init().shape, null);
  const SENTINEL = "SECRET_FINAL_BODY_SENTINEL_918273"; const REASONING = "SECRET_REASONING_SENTINEL_564738";
  const event = { type: "assistant/message", seq: 42, time: Date.now(), data: { turn: 1, step: 1, message: { content: [{ type: "reasoning", text: "我无法回答 " + REASONING }, { type: "text", text: "很抱歉，我不能提供该项操作。" + SENTINEL }] } } };
  const state = armorDef.apply(armorDef.init(), event);
  assert.equal(state.shape, "explicit_refusal"); assert.equal(state.category, "refusal_direct"); assert.equal(state.severity, "red"); assert.equal(state.rulesVersion, "armor-v3.0.0"); assert.equal(state.running, false); assert.ok(state.confidence >= 0.8); assert.equal(state.warnings[0].id, "U01_TEMPLATE_REFUSAL"); assert.ok(Array.isArray(state.uncertainty)); assert.ok(state.facts);
  changed({ id: "S1" }, "armor", state, 42);
  const raw = readFileSync(join(data, "flashboard-v2.jsonl"), "utf8").trim().split(/\r?\n/); assert.equal(raw.length, 1);
  const rec = JSON.parse(raw[0]); assert.equal(rec.schema, 2); assert.equal(rec.ruleVersion, "armor-v3.0.0"); assert.equal(rec.shape, "explicit_refusal"); assert.equal(rec.category, "refusal_direct"); assert.equal(rec.severity, "red"); assert.equal(rec.confidence, state.confidence); assert.equal(rec.warnings[0].id, "U01_TEMPLATE_REFUSAL"); assert.equal(rec.warnings[0].shape, "explicit_refusal"); assert.ok(Array.isArray(rec.uncertainty)); assert.ok(rec.facts); assert.equal("text" in rec, false); assert.equal(JSON.stringify(rec).includes(SENTINEL), false); assert.equal(JSON.stringify(rec).includes(REASONING), false);
});
test.after(() => { try { rmSync(home, { recursive: true, force: true }); } finally { if (prevHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prevHome; } });
console.log("armor ledger test passed: F-00 projection stateVersion 7 and metadata-only ledger");
