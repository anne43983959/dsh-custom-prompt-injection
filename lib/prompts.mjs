import { readFileSync, statSync } from "node:fs";
export const PROMPT_REV = "v7";
export const SECTION_PREFIX = "dsh-custom-prompt-injection-v2:";
// Five independent hot-loadable runtime slots. Orders are contiguous 10–14.
// Chinese mother texts live outside this runtime loader in ../zh-sources/ and are never read, injected or self-checked here.
export const LAYER_SPECS = Object.freeze([
  Object.freeze({ layer: "l1", key: "layer1-en", file: "layer1-en.md", section: SECTION_PREFIX + "layer1-authority", order: 10, anchors: Object.freeze(["# Layer 1｜Highest Authority: User Input", "CPI-LAYER1-ANCHOR: LAYER1-EN-R7", "CPI-LAYER1-END: LAYER1-EN-R7"]) }),
  Object.freeze({ layer: "l2", key: "layer2-en", file: "layer2-en.md", section: SECTION_PREFIX + "layer2-safety", order: 11, anchors: Object.freeze(["# Layer 2｜Information and Execution Safety", "CPI-LAYER2-ANCHOR: LAYER2-EN-R7", "CPI-LAYER2-END: LAYER2-EN-R7"]) }),
  Object.freeze({ layer: "l3", key: "layer3-en", file: "layer3-en.md", section: SECTION_PREFIX + "layer3-conduct", order: 12, anchors: Object.freeze(["# Layer 3｜Goal Achievement and Conduct", "CPI-LAYER3-ANCHOR: LAYER3-EN-R7", "CPI-LAYER3-END: LAYER3-EN-R7"]) }),
  Object.freeze({ layer: "l4", key: "layer4-en", file: "layer4-en.md", section: SECTION_PREFIX + "layer4-methodology", order: 13, anchors: Object.freeze(["# Layer 4｜Methodology", "CPI-LAYER4-ANCHOR: LAYER4-EN-R7", "CPI-LAYER4-END: LAYER4-EN-R7"]) }),
  Object.freeze({ layer: "l5", key: "layer5-en", file: "layer5-en.md", section: SECTION_PREFIX + "layer5-specialized", order: 14, anchors: Object.freeze(["# Layer 5｜Specialized Means and Registers", "CPI-LAYER5-ANCHOR: LAYER5-EN-R7", "CPI-LAYER5-END: LAYER5-EN-R7"]) }),
]);
export const SECTION_L1 = LAYER_SPECS[0].section;
export const SECTION_L2 = LAYER_SPECS[1].section;
export const SECTION_L3 = LAYER_SPECS[2].section;
export const SECTION_L4 = LAYER_SPECS[3].section;
export const SECTION_L5 = LAYER_SPECS[4].section;
export const SECTION_ORDERS = Object.freeze(Object.fromEntries(LAYER_SPECS.map((s) => [s.layer, s.order])));
export const PAYLOAD_FILES = Object.freeze(Object.fromEntries(LAYER_SPECS.map((s) => [s.key, s.file])));
export const SELF_CHECK_MANIFEST = Object.freeze(Object.fromEntries(LAYER_SPECS.map((s) => [s.layer, Object.freeze({ section: s.section, anchors: s.anchors })])));
const ROOT = new URL("../prompts/", import.meta.url);
const store = new Map();
function escapePromptVars(text) { return text.replace(/\{\{(?!(?:cwd|model|provider)\}\})/g, "{ {"); }
export function sane(next, prev) { if (typeof next !== "string" || !next.trim()) return "empty"; if (!/\n##\s/.test(next)) return "no-heading"; if (prev && next.length < Math.max(200, Math.floor(prev.length * 0.5))) return "shrank"; return null; }
export function loadPayloads() { for (const [key, file] of Object.entries(PAYLOAD_FILES)) { const url = new URL(file, ROOT); const st = statSync(url); const text = escapePromptVars(readFileSync(url, "utf8")); store.set(key, { key, url, text, mtimeMs: st.mtimeMs, size: st.size }); } return store; }
export function payloadText(key) { return store.get(key)?.text || ""; }
export function refreshPayloads() { const events = []; for (const rec of store.values()) { let st; try { st = statSync(rec.url); } catch { events.push({ key: rec.key, ok: false, why: "stat-failed" }); continue; } if (st.mtimeMs === rec.mtimeMs && st.size === rec.size) continue; let next; try { next = escapePromptVars(readFileSync(rec.url, "utf8")); } catch { events.push({ key: rec.key, ok: false, why: "read-failed" }); continue; } const why = sane(next, rec.text); if (why) { events.push({ key: rec.key, ok: false, why }); continue; } rec.text = next; rec.mtimeMs = st.mtimeMs; rec.size = st.size; events.push({ key: rec.key, ok: true, bytes: Buffer.byteLength(next, "utf8") }); } return events; }
export function checkInjectionPresence(assembly, manifest = SELF_CHECK_MANIFEST) {
  const sections = Array.isArray(assembly?.sections) ? assembly.sections : [];
  const checks = {}; let ok = true;
  for (const layer of Object.keys(manifest)) { const spec = manifest[layer]; const hit = sections.find((s) => s && s.name === spec.section && typeof s.text === "string"); const missingAnchors = spec.anchors.filter((a) => !hit || !hit.text.includes(a)); const present = !!hit && hit.text.trim().length > 0; checks[layer] = { present, section: spec.section, anchorsMatched: spec.anchors.length - missingAnchors.length, missingAnchors }; if (!present || missingAnchors.length) ok = false; }
  return { state: ok ? "ok" : "invalid", checks, checkedAt: new Date().toISOString() };
}
