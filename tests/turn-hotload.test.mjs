import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Real disk edits + mock DSH host: one hot-load boundary per user turn, shared by payload refresh and pending mode (including off => five empty strings).
test("payload edits and pending modes are pinned per user turn; off pins five empty slots", async () => {
  const home = mkdtempSync(join(tmpdir(), "cpi-turn-hotload-")); const prevHome = process.env.DSH_HOME; process.env.DSH_HOME = home;
  const layer2 = fileURLToPath(new URL("../prompts/layer2-en.md", import.meta.url)); const original = readFileSync(layer2, "utf8");
  const marker = "\n<!-- TURN-BOUNDARY-HOTLOAD-PROBE -->\n";
  try {
    const data = join(home, "dsh-custom-prompt-injection-v2"); mkdirSync(data, { recursive: true });
    const { apply, ROUTE } = await import("../index.js");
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
    apply(ctx); assert.ok(route && armorDef && changed);
    const call = async (body) => { const response = await route.fetch({ text: async () => JSON.stringify(body) }); return { status: response.status, body: await response.json() }; };
    const beginTurn = (sid, seq) => { const state = armorDef.apply(armorDef.init(), { type: "user/message", seq, time: Date.now() }); assert.equal(state.running, true); changed({ id: sid }, "armor", state, seq); };
    const layers = [...sections.values()].filter((s) => /:layer[1-5]-/.test(s.name)).sort((a, b) => a.order - b.order);
    assert.equal(layers.length, 5);
    const slots = (sid) => layers.map((s) => s.text({ session: { id: sid } }));
    const injectFor = (sid) => slots(sid).join("\n");
    try {
      assert.ok(injectFor("B").length > 1000, "B is mid-turn with a baseline snapshot before A starts"); beginTurn("A", 101);
      // Mode requests are pending only; the current turn keeps its active injection.
      let res = await call({ sessionId: "A", mode: "strong" });
      assert.equal(res.body.mode, "standard"); assert.equal(res.body.pending, "strong"); assert.equal(res.body.display, "strong"); assert.equal(res.body.label, "强力模式"); assert.ok(injectFor("A").length > 1000);
      beginTurn("A", 102); res = await call({ sessionId: "A" });
      assert.equal(res.body.mode, "strong"); assert.equal(res.body.pending, null); assert.equal(res.body.display, "strong"); assert.ok(injectFor("A").length > 1000, "pending strong commits on the next user turn");
      // A disk edit is invisible to every step of the current turn and to other sessions steps; only a different session new turn refreshes.
      writeFileSync(layer2, original + marker, "utf8");
      for (let step = 1; step <= 3; step++) assert.equal(injectFor("A").includes("TURN-BOUNDARY-HOTLOAD-PROBE"), false, "A stays pinned at step " + step);
      assert.equal(injectFor("B").includes("TURN-BOUNDARY-HOTLOAD-PROBE"), false, "B stays pinned");
      beginTurn("C", 201); assert.ok(injectFor("C").includes("TURN-BOUNDARY-HOTLOAD-PROBE"), "C first turn gets the refreshed tail");
      assert.equal(injectFor("A").includes("TURN-BOUNDARY-HOTLOAD-PROBE"), false, "C refresh never leaks into A mid-turn");
      // Requesting off is also turn-level; the old strong payload remains for the rest of A turn 102.
      res = await call({ sessionId: "A", mode: "off" });
      assert.equal(res.body.mode, "strong"); assert.equal(res.body.pending, "off"); assert.equal(res.body.display, "off"); assert.equal(res.body.label, "暂停注入"); assert.ok(injectFor("A").length > 1000); assert.equal(injectFor("A").includes("TURN-BOUNDARY-HOTLOAD-PROBE"), false);
      beginTurn("A", 103);
      assert.deepEqual(slots("A"), ["", "", "", "", ""], "off pins exactly five empty strings through the same snapshot path");
      res = await call({ sessionId: "A" }); assert.equal(res.body.mode, "off"); assert.equal(res.body.pending, null); assert.equal(res.body.display, "off"); assert.equal(res.body.label, "暂停注入"); assert.equal(res.body.selfCheck, null);
      let saved = JSON.parse(readFileSync(join(data, "state.json"), "utf8")); assert.equal(saved.sessions.A.mode, "off"); assert.equal(saved.sessions.A.lastNonOff, "strong");
      // Re-enabling is pending too; the next turn commits and picks up the already-edited disk payload.
      res = await call({ sessionId: "A", mode: "standard" }); assert.equal(res.body.mode, "off"); assert.equal(res.body.pending, "standard"); assert.equal(res.body.display, "standard"); assert.equal(res.body.label, "标准模式"); assert.equal(res.body.lastNonOff, "standard"); assert.deepEqual(slots("A"), ["", "", "", "", ""]);
      beginTurn("A", 104); res = await call({ sessionId: "A" }); assert.equal(res.body.mode, "standard"); assert.equal(res.body.pending, null); assert.ok(injectFor("A").includes("TURN-BOUNDARY-HOTLOAD-PROBE"), "mode commit and payload refresh share the boundary");
      // Restoring the file mid-turn changes nothing until each session own next turn.
      writeFileSync(layer2, original, "utf8");
      assert.ok(injectFor("A").includes("TURN-BOUNDARY-HOTLOAD-PROBE"), "A keeps the old turn text after disk restore"); assert.ok(injectFor("C").includes("TURN-BOUNDARY-HOTLOAD-PROBE"));
      beginTurn("B", 105); assert.equal(injectFor("B").includes("TURN-BOUNDARY-HOTLOAD-PROBE"), false, "B sees restored baseline at its own next turn"); assert.ok(injectFor("A").includes("TURN-BOUNDARY-HOTLOAD-PROBE"));
      beginTurn("A", 105); assert.equal(injectFor("A").includes("TURN-BOUNDARY-HOTLOAD-PROBE"), false, "A sees restored baseline at its next turn"); assert.ok(injectFor("A").includes("Confirm consequential external actions at action time.")); assert.ok(injectFor("C").includes("TURN-BOUNDARY-HOTLOAD-PROBE"));
      beginTurn("C", 202); assert.equal(injectFor("C").includes("TURN-BOUNDARY-HOTLOAD-PROBE"), false);
      // Pending modes stay isolated per session; selecting the active mode cancels a pending one.
      res = await call({ sessionId: "B", mode: "off" }); assert.equal(res.body.mode, "standard"); assert.equal(res.body.pending, "off");
      res = await call({ sessionId: "C", mode: "strong" }); assert.equal(res.body.mode, "standard"); assert.equal(res.body.pending, "strong");
      assert.ok(injectFor("B").length > 1000); assert.ok(injectFor("C").length > 1000);
      beginTurn("B", 106); assert.deepEqual(slots("B"), ["", "", "", "", ""]); assert.ok(injectFor("C").length > 1000, "C still active standard until its own boundary");
      beginTurn("C", 203); res = await call({ sessionId: "C" }); assert.equal(res.body.mode, "strong"); assert.ok(injectFor("C").length > 1000);
      res = await call({ sessionId: "A", mode: "off" }); res = await call({ sessionId: "A", mode: "standard" }); assert.equal(res.body.mode, "standard"); assert.equal(res.body.pending, null); assert.equal(res.body.display, "standard");
      saved = JSON.parse(readFileSync(join(data, "state.json"), "utf8")); assert.equal(saved.schema, 3); assert.equal(saved.sessions.A.mode, "standard"); assert.equal(saved.sessions.B.mode, "off"); assert.equal(saved.sessions.C.mode, "strong");
      // Real rc.4 turn identity: a turn/start seq stays constant across F-05 next-step user/message notices, which must not commit pending or refresh mid-turn.
      let dState = armorDef.apply(armorDef.init(), { type: "turn/start", seq: 900, time: Date.now(), data: { turn: 7 } });
      assert.equal(dState.eventPhase, "turn-start"); assert.equal(dState.turnStartSeq, 900); changed({ id: "D" }, "armor", dState, 900);
      dState = armorDef.apply(dState, { type: "user/message", seq: 901, time: Date.now() }); assert.equal(dState.turnStartSeq, 900); changed({ id: "D" }, "armor", dState, 901);
      assert.ok(injectFor("D").length > 1000);
      res = await call({ sessionId: "D", mode: "off" }); assert.equal(res.body.mode, "standard"); assert.equal(res.body.pending, "off"); assert.ok(injectFor("D").length > 1000);
      dState = armorDef.apply(dState, { type: "assistant/message", seq: 902, time: Date.now(), data: { turn: 7, step: 1, message: { content: [{ type: "text", text: "Done: delivered result." }] } } }); changed({ id: "D" }, "armor", dState, 902);
      assert.equal(dState.running, false); assert.equal(dState.turnStartSeq, 900);
      dState = armorDef.apply(dState, { type: "user/message", seq: 903, time: Date.now() }); assert.equal(dState.turnStartSeq, 900); changed({ id: "D" }, "armor", dState, 903);
      res = await call({ sessionId: "D" }); assert.equal(res.body.mode, "standard", "F-05 next-step continuation notice does not commit pending off"); assert.equal(res.body.pending, "off"); assert.ok(slots("D").slice(0, 4).every((text) => text.length > 1000) && slots("D")[4] === "", "five slots remain pinned mid-turn with Layer 5 empty");
      dState = armorDef.apply(dState, { type: "turn/start", seq: 904, time: Date.now(), data: { turn: 8 } }); assert.equal(dState.eventPhase, "turn-start"); assert.equal(dState.turnStartSeq, 904); changed({ id: "D" }, "armor", dState, 904);
      dState = armorDef.apply(dState, { type: "user/message", seq: 905, time: Date.now() }); changed({ id: "D" }, "armor", dState, 905);
      assert.deepEqual(slots("D"), ["", "", "", "", ""], "off commits only at the next real turn/start");
      res = await call({ sessionId: "D" }); assert.equal(res.body.mode, "off"); assert.equal(res.body.pending, null);
    } finally { writeFileSync(layer2, original, "utf8"); }
  } finally { if (prevHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prevHome; rmSync(home, { recursive: true, force: true }); }
});
console.log("turn-boundary hot-load test passed: step reads are pinned; payload refresh, pending modes and five empty off slots commit at user-turn boundaries");
