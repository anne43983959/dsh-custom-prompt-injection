#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const flag = name => argv.includes('--' + name);
const opt = (name, fallback) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};
const dir = argv.length && !argv[0].startsWith('--') ? argv[0] : '';
if (!dir) {
  console.error('usage: node scaffold.mjs <projectDir> --title <title> --mode fiction|report --chapters 9 --target 70000 [--floor 6000] [--force]');
  process.exit(5);
}
const title = opt('title', '未命名中篇');
const mode = opt('mode', 'fiction');
if (mode !== 'fiction' && mode !== 'report' && mode !== 'dissertation') {
  console.error('[scaffold] --mode must be fiction, report or dissertation');
  process.exit(5);
}
const chapters = Number(opt('chapters', '9'));
const target = Number(opt('target', mode === 'dissertation' ? '150000' : '70000'));
const floor = Number(opt('floor', mode === 'report' ? '4000' : '6000'));
const force = flag('force');
if (!Number.isFinite(chapters) || chapters < 1 || !Number.isFinite(target) || target < 1000) {
  console.error('[scaffold] chapters/target invalid');
  process.exit(5);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assets = path.join(__dirname, '..', 'assets');
const readAsset = name => fs.readFileSync(path.join(assets, name), 'utf8');
const date = new Date().toISOString().slice(0, 10);

const outDirs = ['chapters', 'backups', 'exports'];
const reportLike = mode !== 'fiction';
if (reportLike) outDirs.push('sources');
if (reportLike) outDirs.push('sources/snapshots');
if (mode === 'dissertation') outDirs.push('bib');
for (const d of outDirs) fs.mkdirSync(path.join(dir, d), { recursive: true });

const per = Math.floor(target / chapters);
let rows = '';
let sum = 0;
for (let i = 1; i <= chapters; i++) {
  const n = String(i).padStart(2, '0');
  const isLast = i === chapters;
  const w = isLast ? target - sum : per;
  sum += w;
  const label = String(i);
  rows += '| ' + label + ' |  |  |  |  |  | ' + w.toLocaleString('en-US') + ' |  | 未写 |\n';
}

const write = (name, content) => {
  const p = path.join(dir, name);
  if (fs.existsSync(p) && !force) {
    console.log('[scaffold] skip existing ' + name + ' (use --force to overwrite)');
    return;
  }
  fs.writeFileSync(p, content, 'utf8');
  console.log('[scaffold] wrote ' + name);
};

write('00-brief.md', readAsset('brief-template.md')
  .replaceAll('{{TITLE}}', title)
  .replaceAll('{{MODE}}', mode === 'fiction' ? '小说' : (mode === 'dissertation' ? '学位论文' : '报告'))
  .replaceAll('{{TARGET}}', String(target))
  .replaceAll('{{CHAPTERS}}', String(chapters))
  .replaceAll('{{FLOOR}}', String(floor)));

write('01-outline.md', readAsset('outline-template.md')
  .replace('{{ROWS}}', rows.trimEnd())
  .replaceAll('{{TOTAL}}', String(target))
  .replaceAll('{{TARGET}}', String(target)));

write(mode === 'fiction' ? '02-bible.md' : '02-evidence.md', readAsset(mode === 'fiction' ? 'bible-template.md' : 'evidence-template.md'));
if (reportLike) write('00-report-chain.md', readAsset('report-chain-template.md'));
write('03-voice.md', readAsset('voice-template.md'));
write('05-summaries.md', readAsset('summaries-template.md'));
write('99-qa.md', readAsset('qa-template.md'));
const revFile = path.join(dir, '06-revisions.jsonl');
if (!fs.existsSync(revFile)) {
  fs.writeFileSync(revFile, '', 'utf8');
  console.log('[scaffold] wrote 06-revisions.jsonl');
}
write('04-progress.md', readAsset('progress-template.md')
  .replaceAll('{{TARGET}}', String(target))
  .replaceAll('{{CHAPTERS}}', String(chapters))
  .replaceAll('{{DATE}}', date));

console.log('---');
console.log('[scaffold] project=' + path.resolve(dir));
console.log('[scaffold] mode=' + mode + ' chapters=' + chapters + ' target=' + target + ' floor=' + floor);
console.log('[scaffold] next: fill 00-brief.md' + (reportLike ? ', 00-report-chain.md, 02-evidence.md' : '') + (mode === 'dissertation' ? ', dissertation.md 的结构/字数口径' : '') + ' and 01-outline.md, then write chapters/ch01.md');