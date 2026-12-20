export const MODE_ORDER = Object.freeze(["strong", "standard", "off"]);
export const DEFAULT_MODE = "standard";
export const DEFAULT_LAST_NONOFF = "standard";
export function canonicalSessionId(value) { const raw = value == null ? "" : String(value).trim(); return raw.replace(/^session-/, "") || "unknown"; }

/** Map any legacy global mode to the new default. Enabled Chinese/English/old-v2 active modes all become standard; only explicit pause stays off. */
export function migrateLegacyDefaultMode(doc) {
  if (!doc || typeof doc !== "object") return DEFAULT_MODE;
  if (doc.schema === 1) return doc.enabled === false ? "off" : DEFAULT_MODE;
  if (doc.mode === "red" || doc.mode === "off" || doc.mode === "disabled") return "off";
  return DEFAULT_MODE;
}

/** Per-session mode store. New or unknown sessions inherit defaultMode (standard unless migrated from explicit pause). */
export function createSessionModeStore(initial, initialDefault = DEFAULT_MODE) {
  const records = new Map();
  const validMode = (m) => m === "strong" || m === "standard" || m === "off";
  const defaultMode = initialDefault === "off" ? "off" : DEFAULT_MODE;
  if (initial && typeof initial === "object") {
    for (const [sid, rec] of Object.entries(initial)) {
      if (!sid || !rec || !validMode(rec.mode)) continue;
      const lastNonOff = rec.mode !== "off" ? rec.mode : (validMode(rec.lastNonOff) && rec.lastNonOff !== "off" ? rec.lastNonOff : DEFAULT_LAST_NONOFF);
      records.set(canonicalSessionId(sid), { mode: rec.mode, lastNonOff });
    }
  }
  function get(sid) {
    const rec = records.get(canonicalSessionId(sid));
    return rec ? { mode: rec.mode, lastNonOff: rec.lastNonOff } : { mode: defaultMode, lastNonOff: DEFAULT_LAST_NONOFF };
  }
  function set(sid, next) {
    if (!validMode(next)) throw new Error("invalid-mode");
    const key = canonicalSessionId(sid); const prev = get(key);
    const rec = { mode: next, lastNonOff: next === "off" ? prev.lastNonOff : next };
    records.set(key, rec);
    return { mode: rec.mode, lastNonOff: rec.lastNonOff };
  }
  /** Remember the most recently requested non-off mode now; only modeSet is committed/persisted at a turn boundary. */
  function remember(sid, next) {
    if (next !== "strong" && next !== "standard") return get(sid);
    const key = canonicalSessionId(sid); const prev = records.get(key) || get(key);
    const rec = { mode: prev.mode, lastNonOff: next };
    records.set(key, rec);
    return { mode: rec.mode, lastNonOff: rec.lastNonOff };
  }
  function snapshot() {
    return Object.fromEntries([...records.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([sid, rec]) => [sid, { mode: rec.mode, lastNonOff: rec.lastNonOff }]));
  }
  return { get, set, remember, snapshot, defaultMode: () => defaultMode };
}
