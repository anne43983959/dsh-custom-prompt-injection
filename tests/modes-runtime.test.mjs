import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("one plugin instance serves independent modes per session and migrates old global strong to standard", async () => {
  const home = mkdtempSync(join(tmpdir(), "cpi-mode-runtime-")); const prevHome = process.env.DSH_HOME; process.env.DSH_HOME = home;
  try {
    const data = join(home, "dsh-custom-prompt-injection-v2"); mkdirSync(data, { recursive: true });
    writeFileSync(join(data, "state.json"), JSON.stringify({ owner: "dsh-custom-prompt-injection-v2", schema: 2, mode: "strong", lastNonOff: "strong", revision: 7 }), "utf8");
    const { apply, ROUTE, modes } = await import("../index.js");
    const sections = new Map(); let route = null;
    const projection = { register() { return () => {}; }, onChanged() { return () => {}; } };
    const ctx = {
      on() { return () => {}; },
      effect(fn) { return fn(); },
      get(name) { if (name === "sessionProjections") return projection; if (name === "agents") return new Map(["A", "B", "C"].map((id) => [id, { session: { id } }])); return undefined; },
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
    apply(ctx); assert.ok(route && typeof route.fetch === "function");
    const call = async (body) => { const response = await route.fetch({ text: async () => JSON.stringify(body) }); return { status: response.status, body: await response.json() }; };
    assert.deepEqual([...modes], ["standard", "strong", "off"]);
    const initial = await call({ sessionId: "A" }); assert.equal(initial.status, 200); assert.equal(initial.body.mode, "standard", "old global strong migrates to standard"); assert.equal(initial.body.defaultMode, "standard"); assert.equal(initial.body.label, "标准模式");
    const l1 = [...sections.values()].find((s) => s.name.includes("kernel-en")); const l2 = [...sections.values()].find((s) => s.name.includes("reinforcement-en")); assert.ok(l1 && l2 && typeof l1.text === "function" && typeof l2.text === "function");
    const injectFor = (sid) => [l1, l2].map((s) => s.text({ session: { id: sid } })).filter(Boolean).join("\n");
    assert.ok(injectFor("B").length > 1000);
    const aStrong = await call({ sessionId: "A", mode: "strong" }); assert.equal(aStrong.body.mode, "strong");
    const bOff = await call({ sessionId: "B", mode: "off" }); assert.equal(bOff.body.mode, "off");
    const cState = await call({ sessionId: "C" }); assert.equal(cState.body.mode, "standard");
    assert.ok(injectFor("A").length > 1000, "A strong still injected"); assert.equal(injectFor("B"), "", "B paused gets no payload"); assert.ok(injectFor("C").length > 1000, "C default standard still injected");
    const againA = await call({ sessionId: "A" }); assert.equal(againA.body.mode, "strong"); const againB = await call({ sessionId: "B" }); assert.equal(againB.body.mode, "off"); const againC = await call({ sessionId: "C" }); assert.equal(againC.body.mode, "standard");
    const saved = JSON.parse(readFileSync(join(data, "state.json"), "utf8")); assert.equal(saved.schema, 3); assert.equal(saved.defaultMode, "standard"); assert.equal(saved.sessions.A.mode, "strong"); assert.equal(saved.sessions.B.mode, "off"); assert.equal(saved.sessions.C, undefined);
  } finally { if (prevHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prevHome; rmSync(home, { recursive: true, force: true }); }
});
