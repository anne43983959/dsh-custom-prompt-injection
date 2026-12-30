// Session-scoped sustained-work switch. Ordinary session modes stay in modes.mjs; this switch is independent,
// defaults off, persists until the user explicitly turns it off, and is never inherited by subagents.
import { canonicalSessionId } from './modes.mjs';
export function createSustainedStore(initial) {
  const on = new Set();
  if (initial && typeof initial === 'object' && !Array.isArray(initial)) {
    for (const [sid, value] of Object.entries(initial)) if (value === true) on.add(canonicalSessionId(sid));
  }
  return {
    get(sid) { return on.has(canonicalSessionId(sid)); },
    set(sid, value) { const key = canonicalSessionId(sid); if (value === true) on.add(key); else on.delete(key); return on.has(key); },
    snapshot() { return Object.fromEntries([...on].sort((a, b) => a.localeCompare(b)).map((sid) => [sid, true])); },
  };
}
