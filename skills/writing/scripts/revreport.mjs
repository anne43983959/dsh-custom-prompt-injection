#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = name => argv.includes('--' + name);
const opt = (name, fallback) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};
const project = argv.length && !argv[0].startsWith('--') ? argv[0] : '.';
const fileOpt = opt('file', '');
const file = fileOpt ? (path.isAbsolute(fileOpt) ? fileOpt : path.join(project, fileOpt)) : path.join(project, '06-revisions.jsonl');
const turnFilter = opt('turn', '');
const asJson = flag('json');
const strict = flag('strict');

if (!fs.existsSync(file)) {
  console.error('[revreport] not found: ' + file);
  process.exit(2);
}
const aliases = {
  '扩写': 'expand', '改写': 'rewrite', '删节': 'delete', '校订': 'proof',
  '重构': 'restructure', '补证': 'evidence', '压缩': 'condense', '降级': 'calibrate'
};
const bands = {
  expand: [1.0, Infinity],
  evidence: [1.0, Infinity],
  rewrite: [0.8, 1.2],
  delete: [0, 0.999],
  condense: [0, 0.999],
  proof: [0.95, 1.05],
  restructure: [0.6, 1.4],
  calibrate: [0, 1.05]
};
const fmt = n => Number(n.toFixed(2));
const records = [];
const warnings = [];
let skipped = 0;
const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
for (let i = 0; i < lines.length; i++) {
  const s = lines[i].trim();
  if (!s) continue;
  let r;
  try { r = JSON.parse(s); } catch (e) {
    warnings.push({ kind: 'BAD_JSON', line: i + 1, detail: String(e.message).slice(0, 80) });
    skipped++;
    continue;
  }
  const type = aliases[r.type] || r.type;
  const original = Number(r.originalChars);
  const refill = Number(r.refillChars);
  if (!type || !Number.isFinite(original) || !Number.isFinite(refill) || original <= 0) {
    warnings.push({ kind: 'BAD_FIELDS', line: i + 1, detail: 'need type/originalChars/refillChars' });
    skipped++;
    continue;
  }
  if (turnFilter && String(r.turn) !== String(turnFilter)) continue;
  const ratio = refill / original;
  const band = bands[type];
  let status = 'OK';
  let note = '';
  if (!band) {
    status = 'WARN';
    note = 'unknown type';
  } else if (ratio < band[0] || ratio > band[1]) {
    status = 'WARN';
    note = 'ratio outside ' + band[0] + '..' + band[1];
  }
  const rec = {
    turn: r.turn,
    chapter: r.chapter || '',
    window: r.window || ('L' + (i + 1)),
    type,
    originalChars: original,
    refillChars: refill,
    ratio: fmt(ratio),
    nominalWindow: Number.isFinite(Number(r.nominalWindow)) ? Number(r.nominalWindow) : null,
    vsNominal: Number.isFinite(Number(r.nominalWindow)) && Number(r.nominalWindow) > 0 ? fmt(refill / Number(r.nominalWindow)) : null,
    reason: r.reason || '',
    status,
    note
  };
  if (status === 'WARN') warnings.push({ kind: 'RATIO', ...rec });
  records.push(rec);
}

if (!records.length) {
  console.error('[revreport] no valid records in ' + file + ' (skipped=' + skipped + ')');
  process.exit(2);
}

const totalOriginal = records.reduce((a, b) => a + b.originalChars, 0);
const totalRefill = records.reduce((a, b) => a + b.refillChars, 0);
const byType = {};
for (const r of records) {
  if (!byType[r.type]) byType[r.type] = { count: 0, min: Infinity, max: -Infinity, sum: 0 };
  const b = byType[r.type];
  b.count++;
  b.min = Math.min(b.min, r.ratio);
  b.max = Math.max(b.max, r.ratio);
  b.sum += r.ratio;
}
for (const k of Object.keys(byType)) {
  byType[k].min = fmt(byType[k].min);
  byType[k].max = fmt(byType[k].max);
  byType[k].avg = fmt(byType[k].sum / byType[k].count);
  delete byType[k].sum;
}
const summary = {
  windows: records.length,
  skipped,
  totalOriginalChars: totalOriginal,
  totalRefillChars: totalRefill,
  overallRatio: fmt(totalRefill / totalOriginal),
  byType,
  warnings: warnings.length
};

if (asJson) {
  console.log(JSON.stringify({ file, summary, records, warnings }, null, 1));
} else {
  console.log('[revreport] file=' + file);
  console.log('windows=' + summary.windows + ' skipped=' + summary.skipped);
  console.log('type counts: ' + Object.entries(byType).map(([k, v]) => k + '=' + v.count).join(' '));
  console.log('');
  console.log('chapter\twindow\ttype\torig\trefill\tratio\tnominal\tstatus');
  for (const r of records) {
    console.log((r.chapter || '-') + '\t' + r.window + '\t' + r.type + '\t' + r.originalChars + '\t' + r.refillChars + '\t' + r.ratio + '\t' + (r.vsNominal === null ? '-' : r.vsNominal) + '\t' + r.status);
  }
  console.log('');
  console.log('SUMMARY original=' + totalOriginal + ' refill=' + totalRefill + ' overall=' + summary.overallRatio);
  for (const [k, v] of Object.entries(byType)) {
    console.log('  ' + k + ': n=' + v.count + ' ratio=' + v.min + '..' + v.max + ' avg=' + v.avg);
  }
  for (const w of warnings) {
    if (w.kind === 'RATIO') console.log('WARN ' + (w.chapter || '-') + ' ' + w.window + ' ' + w.type + ' ' + w.ratio + ' (' + w.note + ')');
    else console.log('WARN ' + w.kind + ' line=' + w.line + ' ' + w.detail);
  }
  console.log('STATUS ' + (warnings.length ? 'WARN' : 'OK'));
}
if (strict && warnings.length) process.exit(2);
