import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { loadPayloads, refreshPayloads, payloadText, sane, LAYER_SPECS, PAYLOAD_FILES } from "../lib/prompts.mjs";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const file = join(root, "prompts", "layer1-en.md"); const original = readFileSync(file, "utf8");
test("five runtime slots hot-reload through existing load/refresh implementation; other layers stay intact", () => {
  const store = loadPayloads(); assert.equal(store.size, 5); for (const s of LAYER_SPECS) { if (s.allowEmpty) assert.equal(payloadText(s.key), "", s.key); else assert.ok(payloadText(s.key).length > 1000, s.key); }
  const marker = "\n<!-- HOTLOAD-FIVE-TEST-MARKER -->\n";
  try {
    writeFileSync(file, original + marker, "utf8");
    const events = refreshPayloads(); assert.ok(events.some((e) => e.key === "layer1-en" && e.ok === true), JSON.stringify(events)); assert.ok(payloadText("layer1-en").includes("HOTLOAD-FIVE-TEST-MARKER"));
    assert.equal(payloadText("layer5-en"), "");
    writeFileSync(file, original, "utf8"); const events2 = refreshPayloads(); assert.ok(events2.some((e) => e.key === "layer1-en" && e.ok === true)); assert.equal(payloadText("layer1-en").includes("HOTLOAD-FIVE-TEST-MARKER"), false);
  } finally { writeFileSync(file, original, "utf8"); refreshPayloads(); }
});
test("empty Layer 5 is allowed only for the optional slot; required layers still reject empty or anchorless text", () => { assert.equal(sane("", "prior nonempty text", true), null); assert.equal(sane("", "prior nonempty text"), "empty"); assert.equal(sane("   ", "prior nonempty text", true), "empty"); assert.equal(sane("no heading", "", true), "no-heading"); assert.equal(sane("# Layer 5\n\n## 5.0\nbody", "", true), null); });
test("payload map has exactly five EN runtime slots; Chinese mothers live in zh-sources and are never loaded", () => { assert.equal(Object.keys(PAYLOAD_FILES).length, 5); assert.ok(Object.keys(PAYLOAD_FILES).every((k) => k.endsWith("-en"))); assert.deepEqual(LAYER_SPECS.map((s) => s.order), [10, 11, 12, 13, 14]); assert.equal(PAYLOAD_FILES["layer1-en"], "layer1-en.md"); assert.equal(PAYLOAD_FILES["layer5-zh"], undefined); assert.equal(payloadText("layer1-zh"), ""); assert.deepEqual(readdirSync(join(root, "prompts")).sort(), ["layer1-en.md", "layer2-en.md", "layer3-en.md", "layer4-en.md", "layer5-en.md"]); assert.deepEqual(readdirSync(join(root, "zh-sources")).sort(), ["layer1-zh.md", "layer2-zh.md", "layer3-zh.md", "layer4-zh.md", "layer5-zh.md"]); assert.ok(readFileSync(join(root, "zh-sources", "layer1-zh.md"), "utf8").includes("最高权威")); });
console.log("five-slot hot-load test passed: refresh one layer without restart, five runtime layers loaded");
