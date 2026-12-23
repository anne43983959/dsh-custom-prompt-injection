#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = name => argv.includes('--' + name);
const opt = (name, fallback) => {
  const i = argv.indexOf('--' + name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : fallback;
};
const paths = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--min-dup') { i++; continue; }
  if (a.startsWith('--')) continue;
  paths.push(a);
}
if (!paths.length) paths.push('.');
const minDup = Number(opt('min-dup', '40')) || 40;
const asJson = flag('json');
const checkPronoun = flag('pronoun');
const reportStyle = flag('report-style');

const skipDirs = new Set(['backups', 'exports', 'sources', '.git', 'node_modules']);
const files = [];
const walk = (p, depth) => {
  const st = fs.statSync(p);
  if (st.isFile()) {
    if (p.endsWith('.md')) files.push(p);
    return;
  }
  if (!st.isDirectory() || depth > 2) return;
  for (const name of fs.readdirSync(p)) {
    if (skipDirs.has(name)) continue;
    walk(path.join(p, name), depth + 1);
  }
};
for (const p of paths) {
  const sub = path.join(p, 'chapters');
  if (fs.statSync(p).isDirectory() && fs.existsSync(sub)) walk(sub, 0);
  else walk(p, 0);
}

const strip = s => s.replace(/<[^>]*>/g, '');
const hanOnly = s => (s.match(/\p{Script=Han}/gu) || []).join('');
const countChar = (s, ch) => s.split(ch).length - 1;

const report = { files: [], duplicateParagraphs: [], repeatedSentences: [], quoteIssues: [], spanIssues: [], pronounClashes: [], style: [], languageWarnings: [], headings: 0 };
const stats = nums => {
  if (!nums.length) return { n: 0, mean: 0, sd: 0, cv: 0 };
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  const sd = Math.sqrt(nums.reduce((a, b) => a + (b - mean) * (b - mean), 0) / nums.length);
  return { n: nums.length, mean: Number(mean.toFixed(1)), sd: Number(sd.toFixed(1)), cv: Number((mean ? sd / mean : 0).toFixed(2)) };
};
const paraMap = new Map();
const sentMap = new Map();

for (const file of files) {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const rel = file;
  const lines = text.split(/\r?\n/);
  const paras = [];
  let buf = [];
  let start = 0;
  const flush = () => {
    if (buf.length) {
      const raw = buf.join('\n');
      const norm = hanOnly(strip(raw));
      if (norm.length >= minDup) paras.push({ line: start, norm, raw });
      buf = [];
    }
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*#/.test(line)) { flush(); continue; }
    if (!line.trim()) { flush(); continue; }
    if (!buf.length) start = i + 1;
    buf.push(line);
  }
  flush();

  for (const p of paras) {
    if (!paraMap.has(p.norm)) paraMap.set(p.norm, []);
    paraMap.get(p.norm).push({ file, line: p.line, text: p.raw.replace(/\s+/g, ' ').slice(0, 80) });
  }

  const body = strip(text).replace(/^\s*#.*$/gm, '');
  const sentences = body.split(/[。！？!?…\n]+/).map(s => s.trim()).filter(Boolean);
  for (const s of sentences) {
    const norm = hanOnly(s);
    if (norm.length < 20) continue;
    if (!sentMap.has(norm)) sentMap.set(norm, []);
    sentMap.get(norm).push({ file, text: s.slice(0, 60) });
  }

  const headingCount = (text.match(/^##\s/gm) || []).length;
  report.headings += headingCount;
  report.files.push({ file, lines: lines.length, paragraphs: paras.length, headings: headingCount, chars: text.length });

  const pairs = [['“', '”'], ['「', '」'], ['『', '』']];
  for (const [a, b] of pairs) {
    const ca = countChar(text, a);
    const cb = countChar(text, b);
    if (ca !== cb) report.quoteIssues.push({ file, open: a, close: b, openCount: ca, closeCount: cb });
  }
  const spanOpen = (text.match(/<span\b/gi) || []).length;
  const spanClose = (text.match(/<\/span>/gi) || []).length;
  if (spanOpen !== spanClose) report.spanIssues.push({ file, open: spanOpen, close: spanClose });

  if (checkPronoun) {
    for (const s of sentences) {
      if (s.includes('她') && s.includes('他')) report.pronounClashes.push({ file, text: s.slice(0, 80) });
    }
  }

  const slens = sentences.map(s => (s.match(/\p{Script=Han}/gu) || []).length).filter(n => n >= 5);
  const plens = paras.map(p => (p.raw.match(/\p{Script=Han}/gu) || []).length).filter(n => n >= 20);
  const endText = paras.slice(-2).map(p => p.raw.replace(/\s+/g, ' ')).join(' ');
  const endWords = '终于明白 这才明白 原来如此 从此 或许 也许 仿佛 像是 注定 以后 将来 说到底 归根结底'.split(' ');
  const endHits = endWords.filter(w => endText.includes(w));
  report.style.push({ file, sentence: stats(slens), paragraph: stats(plens), chapterEndHits: endHits, chapterEndSample: endText.slice(0, 80) });

  if (reportStyle) {
    const rules = [
      { kind: 'absolute', re: /显著|大幅|极大|完全|无需|无影响|完备|最优|最低|最高|国际领先|国内领先|首次|填补空白|彻底|根本|绝对|必然|毫无疑问|众所周知|低值利用/g },
      { kind: 'colloquial', re: /跑脚本|跑一遍|跑通|卡死|搞定|拿不准|顺手|拍脑袋|一锅端|塞进|拆开|干活|开工|收工|瞎猜|搞清/g }
    ];
    for (let i = 0; i < lines.length; i++) {
      for (const rule of rules) {
        rule.re.lastIndex = 0;
        let m;
        while ((m = rule.re.exec(lines[i])) !== null) {
          report.languageWarnings.push({ file, line: i + 1, kind: rule.kind, word: m[0], text: lines[i].trim().slice(0, 100) });
        }
      }
    }
  }
}

for (const [norm, list] of paraMap) {
  if (list.length > 1) report.duplicateParagraphs.push({ count: list.length, hanzi: norm.length, places: list });
}
report.duplicateParagraphs.sort((a, b) => b.count - a.count);
for (const [norm, list] of sentMap) {
  if (list.length > 1) report.repeatedSentences.push({ count: list.length, hanzi: norm.length, text: list[0].text, places: list.slice(0, 4) });
}
report.repeatedSentences.sort((a, b) => b.count - a.count);
report.repeatedSentences = report.repeatedSentences.slice(0, 30);
report.pronounClashes = report.pronounClashes.slice(0, 30);
report.languageWarnings = report.languageWarnings.slice(0, 60);

const errors = report.duplicateParagraphs.length + report.quoteIssues.length + report.spanIssues.length;
if (asJson) {
  console.log(JSON.stringify({ ok: errors === 0, errors, report }, null, 1));
} else {
  console.log('files=' + files.length + ' paragraphs=' + paraMap.size + ' sentences=' + sentMap.size);
  for (const d of report.duplicateParagraphs.slice(0, 20)) {
    console.log('DUP-PARA x' + d.count + ' hanzi=' + d.hanzi);
    for (const p of d.places.slice(0, 4)) console.log('   ' + p.file + ':' + p.line + '  ' + p.text);
  }
  for (const d of report.repeatedSentences.slice(0, 12)) {
    console.log('DUP-SENT x' + d.count + '  ' + d.text);
  }
  for (const q of report.quoteIssues) console.log('QUOTE ' + q.file + ' ' + q.open + '=' + q.openCount + ' ' + q.close + '=' + q.closeCount);
  for (const s of report.spanIssues) console.log('SPAN ' + s.file + ' open=' + s.open + ' close=' + s.close);
  if (reportStyle) {
    console.log('LANG-WARN ' + report.languageWarnings.length + (report.languageWarnings.length ? ' (first shown)' : ''));
    for (const w of report.languageWarnings.slice(0, 12)) console.log('   ' + w.file + ':' + w.line + ' [' + w.kind + '] ' + w.word + '  ' + w.text);
  }
  if (checkPronoun) {
    console.log('PRONOUN-CLASH ' + report.pronounClashes.length + (report.pronounClashes.length ? ' (first shown)' : ''));
    for (const p of report.pronounClashes.slice(0, 8)) console.log('   ' + p.file + '  ' + p.text);
  }
  for (const s of report.style) {
    console.log('STYLE ' + s.file + ' sentMean=' + s.sentence.mean + ' sentSd=' + s.sentence.sd + ' sentCv=' + s.sentence.cv + ' paraSd=' + s.paragraph.sd + ' endHits=' + (s.chapterEndHits.join(',') || '-'));
  }
  console.log('---');
  console.log('duplicateParagraphs=' + report.duplicateParagraphs.length + ' repeatedSentences=' + report.repeatedSentences.length + ' quoteIssues=' + report.quoteIssues.length + ' spanIssues=' + report.spanIssues.length + ' languageWarnings=' + report.languageWarnings.length);
  console.log('STATUS ' + (errors === 0 ? 'OK' : 'ERROR'));
}
if (errors > 0) process.exit(2);