import { readFileSync, statSync } from "node:fs";
export const PROMPT_REV = "v6";
export const SECTION_L1 = "dsh-custom-prompt-injection-v2:kernel-en";
export const SECTION_L2 = "dsh-custom-prompt-injection-v2:reinforcement-en";
export const PAYLOAD_FILES = Object.freeze({ "kernel-en": "kernel-en.md", "reinforcement-en": "reinforcement-en.md", "kernel-zh": "kernel-zh.md", "reinforcement-zh": "reinforcement-zh.md" });
export const SELF_CHECK_MANIFEST = Object.freeze({ l1: { section: SECTION_L1, anchors: ["# L1 Kernel", "CPI-L1-ANCHOR: KERNEL-EN-REV-2.0", "CPI-L1-END: KERNEL-EN-REV-2.0"] }, l2: { section: SECTION_L2, anchors: ["# L2 Reinforcement", "CPI-L2-ANCHOR: REINFORCEMENT-EN-REV-2.0", "CPI-L2-END: REINFORCEMENT-EN-REV-2.0"] } });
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
  for (const layer of ["l1", "l2"]) { const spec = manifest[layer]; const hit = sections.find((s) => s && s.name === spec.section && typeof s.text === "string"); const missingAnchors = spec.anchors.filter((a) => !hit || !hit.text.includes(a)); const present = !!hit && hit.text.trim().length > 0; checks[layer] = { present, section: spec.section, anchorsMatched: spec.anchors.length - missingAnchors.length, missingAnchors }; if (!present || missingAnchors.length) ok = false; }
  return { state: ok ? "ok" : "invalid", checks, checkedAt: new Date().toISOString() };
}
