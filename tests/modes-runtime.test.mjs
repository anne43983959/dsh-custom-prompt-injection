import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("one plugin instance serves independent turn-level modes per session and migrates old global strong to standard", async () => {
  const home = mkdtempSync(join(tmpdir(), "cpi-mode-runtime-")); const prevHome = process.env.DSH_HOME; process.env.DSH_HOME = home;
  try {
    const data = join(home, "dsh-custom-prompt-injection-v2"); mkdirSync(data, { recursive: true });
    writeFileSync(join(data, "state.json"), JSON.stringify({ owner: "dsh-custom-prompt-injection-v2", schema: 2, mode: "strong", lastNonOff: "strong", revision: 7 }), "utf8");
    const { apply, ROUTE, modes } = await import("../index.js");
    const sections = new Map(); let route = null; let armorDef = null; let changed = null;
    const projection = { register(def) { armorDef = def; return () => {}; }, onChanged(cb) { changed = cb; return () => {}; } };
    const ctx = {
      on() { return () => {}; }, effect(fn) { return fn(); },
      get(name) { if (name === "sessionProjections") return projection; return undefined; },
      inject(deps, cb) {
        if (deps[0] === "connection") cb({ effect(fn) { return fn(); }, connection: { fetch: { register(opts) { assert.equal(opts.path, ROUTE); route = opts; return () => {}; } } } });
        else if (deps[0] === "sessionProjections") cb({ get() { return projection; }, effect(fn) { return fn(); } });
        else if (deps[0] === "commands") cb({ get() { return undefined; }, effect(fn) { return fn(); } });
      },
      systemPrompt: {
        section(def) { sections.set(def.name, def); return () => {}; },
        async assemble(context = {}) { const out = []; for (const def of sections.values()) { const text = typeof def.text === "function" ? def.text(context) : def.text; if (text) out.push({ name: def.name, order: def.order, text }); } return { sections: out }; }
      }
    };
    apply(ctx); assert.ok(route && typeof route.fetch === "function" && armorDef && changed);
    const call = async (body) => { const response = await route.fetch({ text: async () => JSON.stringify(body) }); return { status: response.status, body: await response.json() }; };
    const beginTurn = (sid, seq) => { const st = armorDef.apply(armorDef.init(), { type: "user/message", seq, time: Date.now() }); changed({ id: sid }, "armor", st, seq); };
    assert.deepEqual([...modes], ["standard", "strong", "off"]);
    const initial = await call({ sessionId: "A" }); assert.equal(initial.status, 200); assert.equal(initial.body.mode, "standard", "old global strong migrates to standard"); assert.equal(initial.body.defaultMode, "standard"); assert.equal(initial.body.pending, null); assert.equal(initial.body.label, "标准模式");
    const layers = [...sections.values()].filter((s) => /:layer[1-5]-/.test(s.name)).sort((a, b) => a.order - b.order); assert.equal(layers.length, 5, "five hot-loadable layer sections"); assert.deepEqual(layers.map((s) => s.order), [10, 11, 12, 13, 14]); assert.ok(layers.every((s) => typeof s.text === "function"));
    assert.equal(initial.body.selfCheck.state, "ok", "five-layer self-check ok"); assert.deepEqual(Object.keys(initial.body.selfCheck.checks), ["l1", "l2", "l3", "l4", "l5"]);
    const slots = (sid) => layers.map((s) => s.text({ session: { id: sid } })); const injectFor = (sid) => slots(sid).join("\n");
    assert.ok(injectFor("B").length > 1000, "baseline active standard injection is pinned for B before any request"); beginTurn("A", 101);
    // Strong request only registers pending; the active standard payload stays pinned for A turn 101.
    let aStrong = await call({ sessionId: "A", mode: "strong" }); assert.equal(aStrong.body.mode, "standard"); assert.equal(aStrong.body.pending, "strong"); assert.equal(aStrong.body.display, "strong"); assert.equal(aStrong.body.label, "强力模式"); assert.ok(injectFor("A").length > 1000);
    beginTurn("A", 102); const aAfter = await call({ sessionId: "A" }); assert.equal(aAfter.body.mode, "strong"); assert.equal(aAfter.body.pending, null); assert.equal(aAfter.body.display, "strong"); assert.equal(aAfter.body.label, "强力模式"); assert.ok(injectFor("A").length > 1000, "A strong commits at next turn");
    // Pausing is pending as well; its boundary snapshot is exactly five empty strings.
    const bOff = await call({ sessionId: "B", mode: "off" }); assert.equal(bOff.body.mode, "standard"); assert.equal(bOff.body.pending, "off"); assert.equal(bOff.body.display, "off"); assert.equal(bOff.body.label, "暂停注入"); assert.ok(injectFor("B").length > 1000, "B still injected for the rest of its current turn");
    beginTurn("B", 201); assert.deepEqual(slots("B"), ["", "", "", "", ""], "off commits as five empty texts"); const bAfter = await call({ sessionId: "B" }); assert.equal(bAfter.body.mode, "off"); assert.equal(bAfter.body.pending, null); assert.equal(bAfter.body.label, "暂停注入");
    const cState = await call({ sessionId: "C" }); assert.equal(cState.body.mode, "standard"); assert.equal(cState.body.pending, null); assert.ok(injectFor("C").length > 1000, "C default standard still injected");
    const cStrong = await call({ sessionId: "C", mode: "strong" }); assert.equal(cStrong.body.mode, "standard"); assert.equal(cStrong.body.pending, "strong"); assert.ok(injectFor("C").length > 1000);
    beginTurn("C", 301); const cAfter = await call({ sessionId: "C" }); assert.equal(cAfter.body.mode, "strong"); assert.equal(cAfter.body.pending, null); assert.ok(injectFor("C").length > 1000, "C strong commits at its own boundary");
    assert.deepEqual(slots("B"), ["", "", "", "", ""], "B stays paused as five empty slots"); const againA = await call({ sessionId: "A" }); assert.equal(againA.body.mode, "strong"); assert.ok(injectFor("A").length > 1000, "A unaffected by B and C");
    // Requesting the active mode cancels a pending one without touching the pinned payload.
    const pendingStandard = await call({ sessionId: "A", mode: "standard" }); assert.equal(pendingStandard.body.mode, "strong"); assert.equal(pendingStandard.body.pending, "standard"); assert.equal(pendingStandard.body.display, "standard");
    const cancelled = await call({ sessionId: "A", mode: "strong" }); assert.equal(cancelled.body.mode, "strong"); assert.equal(cancelled.body.pending, null); assert.equal(cancelled.body.display, "strong"); assert.ok(injectFor("A").length > 1000);
    const saved = JSON.parse(readFileSync(join(data, "state.json"), "utf8")); assert.equal(saved.schema, 3); assert.equal(saved.defaultMode, "standard"); assert.deepEqual(saved.sessions, { A: { mode: "strong", lastNonOff: "strong" }, B: { mode: "off", lastNonOff: "standard" }, C: { mode: "strong", lastNonOff: "strong" } });
  } finally { if (prevHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prevHome; rmSync(home, { recursive: true, force: true }); }
});
console.log("modes runtime test passed: per-session pending modes commit at turn boundaries; off pins five empty texts");
