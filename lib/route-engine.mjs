// New model-aware routing runtime: version manifest -> live tables -> immutable per-agent snapshots.
// A snapshot is built at the first model step of a real turn and rebuilt only when that agent's
// actual (provider, raw model) changes inside the turn. No global "current payload" is stored here.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { canonicalizeModelIdentity } from './model-identity.mjs';

export const PROMPT_RUNTIME_REV = 'r2.3.0';
export const SLOT_COUNT = 5;
export const EMPTY_PAYLOAD = 'empty-payload.md';
export const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
export const SECTION_PREFIX = 'dsh-custom-prompt-injection-v2:';
export const FIXED_SLOTS = Object.freeze([
  Object.freeze({ index: 0, layer: 'l1', key: 'layer1-authority', section: SECTION_PREFIX + 'layer1-authority', order: 10 }),
  Object.freeze({ index: 1, layer: 'l2', key: 'layer2-safety', section: SECTION_PREFIX + 'layer2-safety', order: 11 }),
  Object.freeze({ index: 2, layer: 'l3', key: 'layer3-conduct', section: SECTION_PREFIX + 'layer3-conduct', order: 12 }),
  Object.freeze({ index: 3, layer: 'l4', key: 'layer4-methodology', section: SECTION_PREFIX + 'layer4-methodology', order: 13 }),
  Object.freeze({ index: 4, layer: 'l5', key: 'layer5-specialized', section: SECTION_PREFIX + 'layer5-specialized', order: 14 }),
]);
export const RUNTIME_MANIFEST = fileURLToPath(new URL('../prompts/runtime-manifest.json', import.meta.url));
const PROMPTS_ROOT = path.resolve(path.dirname(RUNTIME_MANIFEST));
const FILE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*\.md$/;
const VALID_MODES = new Set(['standard', 'strong', 'off']);
const EMPTY_SLOTS = Object.freeze([EMPTY_PAYLOAD, EMPTY_PAYLOAD, EMPTY_PAYLOAD, EMPTY_PAYLOAD, EMPTY_PAYLOAD]);

function freezeDeep(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freezeDeep(child);
  }
  return value;
}
function sha256(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
function errorText(error) { return String(error && error.message ? error.message : error); }
function isRegularFile(file) {
  try { const st = fs.lstatSync(file); return st.isFile() && !st.isSymbolicLink(); } catch { return false; }
}
function plainFileName(name) { return typeof name === 'string' && FILE_RE.test(name); }
function safeChild(root, relative) {
  if (typeof relative !== 'string' || relative.length === 0 || path.isAbsolute(relative)) throw new Error('manifest path must be relative');
  const abs = path.resolve(root, relative);
  const rel = path.relative(root, abs);
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('manifest path escapes prompts directory');
  return abs;
}
/** Prompt text is literal; only the host's three known interpolation variables may pass through. */
export function escapePromptVars(text) { return text.replace(/\{\{(?!(?:cwd|model|provider)\}\})/g, '{ {'); }
function codePointsAt(value) { return String(value ?? ''); }

/** Validate the whole manual table before lookup. Any issue fails the table closed. */
export function validateManualTable(table, payloadDir) {
  const issues = [];
  if (!table || typeof table !== 'object' || Array.isArray(table)) return { ok: false, issues: ['table must be object'] };
  if (table.priority !== 1) issues.push('priority must be 1');
  if (!Array.isArray(table.entries)) return { ok: false, issues: [...issues, 'entries must be array'] };
  const seen = new Set();
  for (const [i, e] of table.entries.entries()) {
    const at = 'entries[' + i + ']';
    if (!e || typeof e !== 'object' || Array.isArray(e)) { issues.push(at + ' must be object'); continue; }
    if (typeof e.supplierRoute !== 'string' || e.supplierRoute.length === 0 || e.supplierRoute.trim() !== e.supplierRoute) issues.push(at + '.supplierRoute must be an exact non-empty provider route key');
    if (typeof e.requestModelId !== 'string' || e.requestModelId.length === 0 || e.requestModelId.trim() !== e.requestModelId) issues.push(at + '.requestModelId must be an exact non-empty raw model id');
    if (typeof e.enabled !== 'boolean') issues.push(at + '.enabled must be boolean');
    if (typeof e.resampleEligible !== 'boolean') issues.push(at + '.resampleEligible must be an explicit boolean');
    if (!Array.isArray(e.slots) || e.slots.length !== SLOT_COUNT) issues.push(at + '.slots must have exactly 5 filenames');
    else {
      for (const [j, f] of e.slots.entries()) {
        if (!plainFileName(f)) { issues.push(at + '.slots[' + j + '] must be a plain payload filename'); continue; }
        if (f !== EMPTY_PAYLOAD) {
          const fp = path.resolve(payloadDir, f);
          if (path.dirname(fp) !== path.resolve(payloadDir)) issues.push(at + '.slots[' + j + '] escapes payload directory');
          else if (!isRegularFile(fp)) issues.push(at + '.slots[' + j + '] missing regular payload: ' + f);
        }
      }
      if (e.slots[4] !== EMPTY_PAYLOAD) issues.push(at + '.slots[4] must be empty-payload.md');
    }
    const sentinelSupplier = e.supplierRoute === '__EXAMPLE_SUPPLIER_ROUTE_NEVER_REGISTERED__';
    const sentinelRequest = e.requestModelId === '__EXAMPLE_REQUEST_MODEL_ID_NEVER_SENT__';
    if (e.enabled === true && e.example === true && !(sentinelSupplier && sentinelRequest && Array.isArray(e.slots) && e.slots.every((f) => f === EMPTY_PAYLOAD) && e.resampleEligible === false)) issues.push(at + ': enabled example row must keep reserved sentinels, shared empty slots and resampleEligible=false');
    if ((sentinelSupplier || sentinelRequest) && e.example !== true && e.enabled === true) issues.push(at + ': reserved sentinel requires example:true');
    if (e.enabled === true && typeof e.supplierRoute === 'string' && typeof e.requestModelId === 'string') {
      const key = JSON.stringify([e.supplierRoute, e.requestModelId]);
      if (seen.has(key)) issues.push('duplicate enabled (supplierRoute, requestModelId): ' + key);
      seen.add(key);
    }
  }
  return { ok: issues.length === 0, issues };
}

/** Manual-table lookup happens before ANY name formatting. The lookup key is the effective display name exactly as supplied when it is set (non-empty/non-whitespace); only when no display name is set does it fall back to the raw requestModelId. SupplierRoute is always exact and isolated. */
export function manualLookupIdentity({ requestModelId, displayName = null }) {
  const byDisplay = typeof displayName === 'string' && displayName.trim() !== '';
  return byDisplay
    ? { byDisplay: true, key: displayName, matchedBy: 'display-name', source: 'manual-exact-supplier-route+display-name' }
    : { byDisplay: false, key: requestModelId, matchedBy: 'request-model-id-when-display-unset', source: 'manual-exact-supplier-route+request-model-id-when-display-unset' };
}

/** Priority 1: manual routing table only. If it hits, no display-name formatting or standard lookup is performed. Only on a complete manual miss is the display name formatted (falling back to ID ONLY when display name is unset), then matched against the standard routing table. A standard miss resolves to no payload (the runtime applies empty five slots). */
export function resolvePromptRoute({ supplierRoute, requestModelId, displayName = null, manualTable, lexicon, payloadDir }) {
  const checked = validateManualTable(manualTable, payloadDir);
  if (!checked.ok) return { ok: false, stage: 'manual', matched: false, failClosed: true, error: 'MANUAL_ROUTING_TABLE_INVALID', issues: checked.issues, standardEvaluated: false, supplierRoute, requestModelId };
  const manualIdentity = manualLookupIdentity({ requestModelId, displayName });
  const hits = manualTable.entries.filter((e) => e.enabled === true && e.supplierRoute === supplierRoute && e.requestModelId === manualIdentity.key);
  if (hits.length > 1) return { ok: false, stage: 'manual', matched: false, failClosed: true, error: 'MANUAL_ROUTING_DUPLICATE_COMPOSITE_HIT', standardEvaluated: false, supplierRoute, requestModelId };
  if (hits.length === 1) {
    const hit = hits[0];
    return { ok: true, stage: 'manual', matched: true, matchedBy: manualIdentity.matchedBy, manualLookupKey: manualIdentity.key, source: manualIdentity.source, supplierRoute, requestModelId, slots: [...hit.slots], resampleEligible: hit.resampleEligible, effectiveDisplayName: displayName, standardEvaluated: false, noFormattingPerformed: true, note: hit.note ?? null };
  }
  if (supplierRoute === '__EXAMPLE_SUPPLIER_ROUTE_NEVER_REGISTERED__' || requestModelId === '__EXAMPLE_REQUEST_MODEL_ID_NEVER_SENT__' || manualIdentity.key === '__EXAMPLE_REQUEST_MODEL_ID_NEVER_SENT__') return { ok: false, stage: 'manual', matched: false, failClosed: true, error: 'MANUAL_ROUTING_RESERVED_TEMPLATE_VALUE', standardEvaluated: false, supplierRoute, requestModelId };
  // Manual table completely missed: only now format the display name, or the raw ID ONLY when no display name was set. Never fall back to raw ID when a set display name cannot be formatted.
  const formattingInput = manualIdentity.byDisplay ? displayName : requestModelId;
  const formatted = canonicalizeModelIdentity({ wireId: formattingInput, displayName: manualIdentity.byDisplay ? displayName : null, lexicon });
  if (!formatted.ok) return { ...formatted, stage: 'standard', manualMatched: false, failClosed: true, standardEvaluated: true, manualLookupKey: manualIdentity.key, formattingInputSource: manualIdentity.byDisplay ? 'display-name' : 'raw-request-id-because-display-unset' };
  let standard = { ...formatted, wireId: requestModelId, formattedInput: formattingInput, formattingInputSource: manualIdentity.byDisplay ? 'display-name' : 'raw-request-id-because-display-unset' };
  // With a set-but-unrecognized display name there is no recognized identity. It must not borrow raw-ID fallback or an explicit raw fallback row; the regular table lookup will miss and resolve empty.
  if (manualIdentity.byDisplay && standard.mode === 'fallback-raw') standard = { ...standard, mode: 'display-name-unrecognized', source: 'display-name-format-unrecognized-no-raw-fallback', routeKey: null, recognizedModelKey: null, payloadRouteKey: null, brand: null };
  return { ...standard, stage: 'standard', manualMatched: false, standardEvaluated: true, manualLookupKey: manualIdentity.key };
}


export function validateStandardTable(table, payloadDir) {
  const issues = [];
  if (!table || typeof table !== 'object' || Array.isArray(table)) return { ok: false, issues: ['standard table must be object'] };
  if (typeof table.version !== 'string' || !table.version) issues.push('version must be non-empty string');
  if (!Array.isArray(table.rows) || table.rows.length === 0) return { ok: false, issues: [...issues, 'rows must be non-empty array'] };
  const seen = new Set();
  for (const [i, row] of table.rows.entries()) {
    const at = 'rows[' + i + ']';
    if (!row || typeof row !== 'object' || Array.isArray(row)) { issues.push(at + ' must be object'); continue; }
    if (typeof row.payloadRouteKey !== 'string' || !row.payloadRouteKey || typeof row.model !== 'string' || !row.model) issues.push(at + ' needs payloadRouteKey and model');
    else if (row.payloadRouteKey !== row.model) issues.push(at + ' payloadRouteKey must equal model');
    if (typeof row.payloadRouteKey === 'string') { if (seen.has(row.payloadRouteKey)) issues.push(at + ' duplicate payloadRouteKey ' + row.payloadRouteKey); seen.add(row.payloadRouteKey); }
    if (!Array.isArray(row.slots) || row.slots.length !== SLOT_COUNT) { issues.push(at + '.slots must have five filenames'); continue; }
    for (const [j, f] of row.slots.entries()) {
      if (!plainFileName(f)) { issues.push(at + '.slots[' + j + '] invalid filename'); continue; }
      if (f !== EMPTY_PAYLOAD && !isRegularFile(path.resolve(payloadDir, f))) issues.push(at + '.slots[' + j + '] missing regular payload ' + f);
    }
    if (row.slots[4] !== EMPTY_PAYLOAD) issues.push(at + ' fifth slot must be empty-payload.md');
  }
  return { ok: issues.length === 0, issues };
}

function validateManifest(doc) {
  if (!doc || typeof doc !== 'object' || doc.schema !== 1 || doc.name !== 'dsh-custom-prompt-injection-v2/runtime-manifest') throw new Error('RUNTIME_MANIFEST_INVALID');
  if (!doc.files || typeof doc.files !== 'object') throw new Error('RUNTIME_MANIFEST_FILES_MISSING');
  if (!Array.isArray(doc.modes) || !doc.modes.includes('standard') || !doc.modes.includes('strong') || !doc.modes.includes('off')) throw new Error('RUNTIME_MANIFEST_MODES_INVALID');
  if (!doc.slotPolicy || doc.slotPolicy.slotCount !== SLOT_COUNT || doc.slotPolicy.baseSlot5MustBe !== EMPTY_PAYLOAD) throw new Error('RUNTIME_MANIFEST_SLOT_POLICY_INVALID');
  const overlay = doc.slotPolicy.sustainedOverlay;
  if (!overlay || typeof overlay !== 'object' || overlay.default !== 'off' || typeof overlay.implemented !== 'boolean') throw new Error('RUNTIME_MANIFEST_OVERLAY_POLICY_INVALID');
  if (overlay.implemented === true && !plainFileName(overlay.payload)) throw new Error('RUNTIME_MANIFEST_OVERLAY_PAYLOAD_INVALID');
  return doc;
}

export class RouteRuntime {
  constructor({ manifestPath = RUNTIME_MANIFEST, readFile = fs.readFileSync, promptsRoot = null } = {}) {
    this.manifestPath = manifestPath;
    this.promptsRoot = promptsRoot ?? path.dirname(manifestPath);
    this.readFile = readFile;
    this.agents = new Map();
    this.generationCounter = 0;
    this.audit = [];
  }
  _readBuffer(file) { return typeof this.readFile === 'function' ? this.readFile(file) : fs.readFileSync(file); }
  _readJson(file) { const raw = this._readBuffer(file); const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw); return { raw, value: JSON.parse(text) }; }
  _finish(agentId, base, extra = {}) {
    const result = {
      ok: false, applied: false, matched: false, eligible: false, recognized: false, hasEffectiveContent: false,
      slots: [...EMPTY_SLOTS], texts: ['', '', '', '', ''], payloads: [], files: [], resampleEligible: false,
      failClosed: false, standardEvaluated: false, overlay: null, overlayError: null, ...extra,
    };
    const snapshot = freezeDeep({ ...base, ...result, generation: 'g' + (++this.generationCounter) });
    const prior = this.agents.get(agentId);
    this.agents.set(agentId, { turn: snapshot.turn, boundaryToken: snapshot.boundaryToken, snapshot, stepSeq: prior && prior.turn === snapshot.turn ? prior.stepSeq : 0 });
    const audit = { at: snapshot.builtAt, agentId, turn: snapshot.turn, generation: snapshot.generation, origin: snapshot.origin, stage: snapshot.stage, applied: snapshot.applied, matched: snapshot.matched, hasEffectiveContent: snapshot.hasEffectiveContent, resampleEligible: snapshot.resampleEligible, failClosed: snapshot.failClosed, files: snapshot.files.map((p) => p.filename) };
    this.audit.push(audit); if (this.audit.length > 256) this.audit.shift();
    return snapshot;
  }
  _build({ agentId, turn, origin, boundaryToken, supplierRoute, requestModelId, displayName = null, mode = 'standard', sustained = false }) {
    const base = { agentId, turn, origin, boundaryToken: boundaryToken ?? null, builtAt: new Date().toISOString(), request: { supplierRoute: supplierRoute ?? null, requestModelId: requestModelId ?? null, displayName: displayName ?? null, mode, sustained: sustained === true } };
    if (!VALID_MODES.has(mode)) return this._finish(agentId, base, { stage: 'invalid-mode', failClosed: true, error: 'UNKNOWN_MODE' });
    if (mode === 'off') return this._finish(agentId, base, { ok: true, stage: 'off-suppressed', suppressed: true, error: null });
    if (typeof supplierRoute !== 'string' || !supplierRoute || typeof requestModelId !== 'string' || !requestModelId) return this._finish(agentId, base, { stage: 'identity-missing', failClosed: true, error: 'MISSING_PROVIDER_OR_MODEL' });
    let manifest, meta;
    try { meta = this._readJson(this.manifestPath); manifest = validateManifest(meta.value); }
    catch (error) { return this._finish(agentId, base, { stage: 'manifest-failed', failClosed: true, error: errorText(error) }); }
    base.manifestVersion = manifest.version; base.rulesVersion = manifest.rulesVersion;
    let paths;
    try {
      paths = { lexicon: safeChild(this.promptsRoot, manifest.files.lexicon), standard: safeChild(this.promptsRoot, manifest.files.standardTable), manual: safeChild(this.promptsRoot, manifest.files.manualTable), payloadDir: safeChild(this.promptsRoot, manifest.files.payloadDir) };
    } catch (error) { return this._finish(agentId, base, { stage: 'manifest-path-invalid', failClosed: true, error: errorText(error) }); }
    let manualTable;
    try { manualTable = this._readJson(paths.manual).value; } catch (error) { return this._finish(agentId, base, { stage: 'manual-table-unreadable', failClosed: true, error: errorText(error) }); }
    let route;
    try {
      let lexicon;
      const precheck = validateManualTable(manualTable, paths.payloadDir);
      if (precheck.ok) {
        // Only load the lexicon when the valid manual table produced no hit.
        let maybeHit = false;
        const manualIdentity = manualLookupIdentity({ requestModelId, displayName: displayName ?? null });
        for (const e of manualTable.entries) if (e && e.enabled === true && e.supplierRoute === supplierRoute && e.requestModelId === manualIdentity.key) { maybeHit = true; break; }
        if (!maybeHit) {
          try { lexicon = this._readJson(paths.lexicon).value; } catch (error) { return this._finish(agentId, base, { stage: 'lexicon-unreadable', failClosed: true, error: errorText(error), standardEvaluated: true }); }
        }
      }
      route = resolvePromptRoute({ supplierRoute, requestModelId, displayName: displayName ?? null, manualTable, lexicon, payloadDir: paths.payloadDir });
    } catch (error) { return this._finish(agentId, base, { stage: 'route-resolution-error', failClosed: true, error: errorText(error) }); }
    if (!route.ok) return this._finish(agentId, base, { stage: route.stage + '-fail-closed', failClosed: true, error: route.error ?? 'ROUTE_NOT_OK', route, standardEvaluated: route.standardEvaluated === true, issues: route.issues });
    let slots, source, standardVersion = null, matched = false, eligible = false, standardEligible = false, recognized = false;
    base.route = route;
    if (route.stage === 'manual') { slots = route.slots; source = 'manual-direct-slots'; matched = true; eligible = true; recognized = true; base.standardEvaluated = false; }
    else {
      let standard;
      try { standard = this._readJson(paths.standard).value; } catch (error) { return this._finish(agentId, base, { stage: 'standard-table-unreadable', failClosed: true, error: errorText(error), standardEvaluated: true }); }
      const checked = validateStandardTable(standard, paths.payloadDir);
      if (!checked.ok) return this._finish(agentId, base, { stage: 'standard-table-invalid', failClosed: true, error: 'STANDARD_ROUTING_TABLE_INVALID', issues: checked.issues, standardEvaluated: true });
      standardVersion = standard.version; base.standardVersion = standardVersion; base.standardEvaluated = true;
      const row = standard.rows.find((r) => r && r.payloadRouteKey === route.payloadRouteKey);
      if (!row) return this._finish(agentId, base, { stage: 'standard-no-row', matched: false, recognized: route.mode === 'display-primary' || route.mode === 'wire-fallback', standardVersion, standardEvaluated: true });
      if (route.mode === 'fallback-raw' && row.routeKeyMode !== 'fallback-raw') return this._finish(agentId, base, { stage: 'standard-raw-fallback-not-explicit', failClosed: true, error: 'UNRECOGNIZED RAW MAY ONLY USE EXPLICIT FALLBACK ROW', standardVersion, standardEvaluated: true });
      slots = row.slots; source = 'standard-payload-route'; matched = true; eligible = true; recognized = true; standardEligible = row.resampleEligible === true;
    }
    if (!Array.isArray(slots) || slots.length !== SLOT_COUNT || slots[4] !== EMPTY_PAYLOAD) return this._finish(agentId, base, { stage: 'slots-invalid', failClosed: true, route, matched: false });
    const unique = new Map(); const payloads = [];
    for (const [i, filename] of slots.entries()) {
      if (filename === EMPTY_PAYLOAD) { payloads.push({ slot: i + 1, filename, bytes: 0, sha256: EMPTY_SHA256, text: '', read: false, implicitEmpty: true }); continue; }
      if (!plainFileName(filename)) return this._finish(agentId, base, { stage: 'payload-name-invalid', failClosed: true, route });
      if (!unique.has(filename)) {
        let buf;
        try { buf = this._readBuffer(path.join(paths.payloadDir, filename)); if (!Buffer.isBuffer(buf)) buf = Buffer.from(String(buf), 'utf8'); } catch (error) { return this._finish(agentId, base, { stage: 'payload-read-failed', failClosed: true, route, failedFile: filename, error: errorText(error) }); }
        const rawHash = sha256(buf);
        let text;
        try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return this._finish(agentId, base, { stage: 'payload-invalid-utf8', failClosed: true, route, failedFile: filename }); }
        unique.set(filename, { bytes: buf.length, sha256: rawHash, text: escapePromptVars(text), read: true, implicitEmpty: false });
      }
      const u = unique.get(filename); payloads.push({ slot: i + 1, filename, bytes: u.bytes, sha256: u.sha256, text: u.text, read: u.read, implicitEmpty: u.implicitEmpty });
    }
    let overlay = null; let overlayError = null;
    // Independent session overlay: the base tables keep slot 5 empty; only an explicit user sustained-mode
    // state replaces slot 5. An overlay asset failure empties slot 5 and reports it, never the first four slots.
    if (sustained === true) {
      const cfg = manifest.slotPolicy.sustainedOverlay;
      if (!cfg || cfg.implemented !== true) overlayError = 'SUSTAINED_OVERLAY_UNIMPLEMENTED';
      else {
        try {
          if (!plainFileName(cfg.payload) || cfg.payload === EMPTY_PAYLOAD) throw new Error('OVERLAY_PAYLOAD_NAME_INVALID');
          const buf = this._readBuffer(path.join(paths.payloadDir, cfg.payload)); const bytes = Buffer.isBuffer(buf) ? buf : Buffer.from(String(buf), 'utf8');
          if (bytes.length === 0) throw new Error('OVERLAY_PAYLOAD_EMPTY');
          let rawText;
          try { rawText = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { throw new Error('OVERLAY_PAYLOAD_INVALID_UTF8'); }
          const sha = sha256(bytes); payloads[4] = { slot: 5, filename: cfg.payload, bytes: bytes.length, sha256: sha, text: escapePromptVars(rawText), read: true, implicitEmpty: false };
          slots = [...slots]; slots[4] = cfg.payload; overlay = { applied: true, filename: cfg.payload, bytes: bytes.length, sha256: sha };
        } catch (error) { overlayError = errorText(error); }
      }
    }
    const resampleEligible = route.stage === 'manual' ? route.resampleEligible === true : standardEligible;
    const hasEffectiveContent = payloads.some((p) => p.bytes > 0);
    const files = payloads.map((p) => ({ slot: p.slot, filename: p.filename, bytes: p.bytes, sha256: p.sha256, read: p.read, implicitEmpty: p.implicitEmpty }));
    return this._finish(agentId, base, { ok: true, applied: true, stage: route.stage, source, route, slots: [...slots], texts: payloads.map((p) => p.text), payloads, files, matched, eligible, recognized, hasEffectiveContent, resampleEligible, standardVersion, overlay, overlayError, readCounts: Object.fromEntries([...unique.entries()].map(([name]) => [name, 1])) });
  }
  /** Called once per model step with the actual current selection. Reuses the immutable snapshot only while this agent's turn token and (provider, raw) identity are both unchanged. */
  observeModelStep({ agentId, boundaryToken = null, supplierRoute, requestModelId, displayName = null, mode = 'standard', sustained = false }) {
    if (typeof agentId !== 'string' || !agentId) throw new TypeError('agentId required');
    const token = boundaryToken == null ? 'none' : String(boundaryToken);
    const prior = this.agents.get(agentId);
    const sameTurn = prior !== undefined && prior.boundaryToken === token;
    const sameIdentity = sameTurn && prior.snapshot.request.supplierRoute === supplierRoute && prior.snapshot.request.requestModelId === requestModelId && prior.snapshot.request.sustained === (sustained === true);
    if (sameIdentity) return { reused: true, switched: false, snapshot: prior.snapshot };
    const turn = sameTurn ? prior.turn : (prior ? prior.turn + 1 : 1);
    const origin = !prior ? 'first-step' : sameTurn ? 'step-level-model-switch' : 'turn-boundary';
    const previous = prior ? { supplierRoute: prior.snapshot.request.supplierRoute, requestModelId: prior.snapshot.request.requestModelId } : null;
    const snapshot = this._build({ agentId, turn, origin, boundaryToken: token, supplierRoute, requestModelId, displayName, mode, sustained });
    if (sameTurn) { const st = this.agents.get(agentId); st.stepSeq = (prior.stepSeq ?? 0) + 1; }
    return { reused: false, switched: origin === 'step-level-model-switch', origin, previous, snapshot };
  }
  /** Fail closed for this agent/turn/identity without touching any other agent's snapshot. */
  observeLookupFailure({ agentId, boundaryToken = null, supplierRoute, requestModelId, mode = 'standard', sustained = false, stage = 'display-name-lookup-failed', error = 'DISPLAY_NAME_LOOKUP_FAILED' }) {
    if (typeof agentId !== 'string' || !agentId) throw new TypeError('agentId required');
    const token = boundaryToken == null ? 'none' : String(boundaryToken);
    const prior = this.agents.get(agentId);
    const sameTurn = prior !== undefined && prior.boundaryToken === token;
    const sameIdentity = sameTurn && prior.snapshot.request.supplierRoute === supplierRoute && prior.snapshot.request.requestModelId === requestModelId && prior.snapshot.request.sustained === (sustained === true);
    if (sameIdentity) return { reused: true, switched: false, snapshot: prior.snapshot };
    const turn = sameTurn ? prior.turn : (prior ? prior.turn + 1 : 1);
    const origin = !prior ? 'first-step' : sameTurn ? 'step-level-model-switch' : 'turn-boundary';
    const base = { agentId, turn, origin, boundaryToken: boundaryToken ?? null, builtAt: new Date().toISOString(), request: { supplierRoute: supplierRoute ?? null, requestModelId: requestModelId ?? null, displayName: null, mode, sustained: sustained === true } };
    if (mode === 'off') return { reused: false, switched: false, snapshot: this._build({ ...base, mode: 'off', sustained: false }) };
    const snapshot = this._finish(agentId, base, { stage, failClosed: true, error, lookupFailed: true });
    return { reused: false, switched: origin === 'step-level-model-switch', origin, previous: prior ? prior.snapshot.request : null, snapshot };
  }
  current(agentId) { return this.agents.get(agentId)?.snapshot ?? null; }
  resampleEligible(agentId) { const s = this.current(agentId); return !!(s && s.ok && s.applied && s.resampleEligible === true && s.failClosed !== true); }
  snapshotFor(agentId) {
    const s = this.current(agentId); if (!s) return null;
    return { agentId: s.agentId, turn: s.turn, origin: s.origin, generation: s.generation, builtAt: s.builtAt, manifestVersion: s.manifestVersion ?? null, rulesVersion: s.rulesVersion ?? null, standardVersion: s.standardVersion ?? null, ok: s.ok, applied: s.applied, stage: s.stage, matched: s.matched, recognized: s.recognized, eligible: s.eligible, hasEffectiveContent: s.hasEffectiveContent, resampleEligible: s.resampleEligible, failClosed: s.failClosed, suppressed: s.suppressed === true, error: s.error ?? null, overlay: s.overlay ?? null, overlayError: s.overlayError ?? null, request: s.request, route: s.route ? { mode: s.route.mode, source: s.route.source, routeKey: s.route.routeKey, recognizedModelKey: s.route.recognizedModelKey, payloadRouteKey: s.route.payloadRouteKey, effectiveDisplayName: s.route.effectiveDisplayName ?? null, sourceTag: s.route.source } : null, slots: [...s.slots], files: s.files.map((f) => ({ ...f })) };
  }
}
