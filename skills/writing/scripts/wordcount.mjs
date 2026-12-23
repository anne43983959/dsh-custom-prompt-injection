#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};
const flag = name => argv.includes('--' + name);
const num = (v, d) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};

const root = argv.length && !argv[0].startsWith('--') ? argv[0] : '.';
const floor = num(opt('floor', '0'), 0);
const target = num(opt('target', '0'), 0);
const min = num(opt('min', '0'), 0);
const max = num(opt('max', '0'), 0);
const asJson = flag('json');
const strict = flag('strict');

if (!fs.existsSync(root)) {
  console.error('[wordcount] not found: ' + root);
  process.exit(5);
}
const skip = /^(00-|01-|02-|03-|04-|99-|README|readme)/;
const st = fs.statSync(root);
let files;
let base;
if (st.isFile()) {
  if (!root.endsWith('.md')) {
    console.error('[wordcount] expect .md file or project dir: ' + root);
    process.exit(5);
  }
  base = path.dirname(root);
  files = [root];
} else {
  const chaptersDir = path.join(root, 'chapters');
  base = fs.existsSync(chaptersDir) ? chaptersDir : root;
  files = fs.readdirSync(base)
    .filter(f => f.endsWith('.md') && !f.startsWith('.') && !skip.test(f))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map(f => path.join(base, f));
}

const cleanForChars = text => text
  .replace(/<[^>]*>/g, '')
  .split(/\r?\n/)
  .filter(l => !/^\s*#/.test(l))
  .join('\n')
  .replace(/\s+/g, '');

const hanCount = text => (text.match(/\p{Script=Han}/gu) || []).length;
const titleOf = (text, file) => {
  const m = text.match(/^#+\s+(.+)$/m);
  return m ? m[1].trim() : path.basename(file, '.md');
};

const rows = [];
let totalHan = 0;
let totalChars = 0;
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const hanzi = hanCount(text);
  const chars = [...cleanForChars(text)].length;
  const lines = text.split(/\r?\n/).length;
  let status = 'OK';
  if (floor > 0 && hanzi < floor) status = 'SHORT';
  totalHan += hanzi;
  totalChars += chars;
  rows.push({ file: path.basename(file), title: titleOf(text, file), hanzi, chars, lines, status });
}

const totalStatus = [];
if (files.length === 0) totalStatus.push('NO_FILES');
if (min > 0 && totalHan < min) totalStatus.push('BELOW_MIN');
if (max > 0 && totalHan > max) totalStatus.push('ABOVE_MAX');
if (target > 0 && (totalHan < target * 0.95 || totalHan > target * 1.05)) totalStatus.push('OFF_TARGET');
if (floor > 0 && rows.some(r => r.status === 'SHORT')) totalStatus.push('CHAPTER_SHORT');

if (asJson) {
  console.log(JSON.stringify({ root, floor, target, min, max, rows, totalHan, totalChars, status: totalStatus }, null, 1));
} else {
  console.log('章\t汉字\t字符\t行\t状态\t标题');
  for (const r of rows) {
    console.log(r.file + '\t' + r.hanzi + '\t' + r.chars + '\t' + r.lines + '\t' + r.status + '\t' + r.title);
  }
  console.log('---');
  console.log('TOTAL\t' + totalHan + ' 汉字\t' + totalChars + ' 字符\t' + rows.length + ' 文件');
  if (floor > 0) console.log('FLOOR\t' + floor + ' 汉字/章');
  if (min > 0 || max > 0) console.log('RANGE\t' + min + ' - ' + max);
  console.log('STATUS\t' + (totalStatus.length ? totalStatus.join(',') : 'OK'));
  const short = rows.filter(r => r.status === 'SHORT');
  if (short.length) console.log('SHORT\t' + short.map(r => r.file).join(','));
}
if (files.length === 0) process.exit(2);
if (strict && (totalStatus.length || rows.some(r => r.status === 'SHORT'))) process.exit(1);