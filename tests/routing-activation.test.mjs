import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { RouteRuntime } from '../lib/route-engine.mjs';
import { canonicalizeModelIdentity, loadLexicon } from '../lib/model-identity.mjs';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const prompts = join(root, 'prompts');
const sha = (b) => createHash('sha256').update(b).digest('hex');
const table = JSON.parse(readFileSync(join(prompts, 'routing-table.json'), 'utf8'));
const manifest = JSON.parse(readFileSync(join(prompts, 'runtime-manifest.json'), 'utf8'));
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const claudePayload = readFileSync(join(prompts, 'claude-shared-v1.md'));
const claudeSha = 'b0629c6b3db02cc788bd85f672db4c224eb9cd6ff713ecc246e59e354352e097';
test('v2.3.0 ships one active compatibility routing table with complete five-slot rows', () => {
  assert.equal(pkg.version, '2.3.0'); assert.equal(table.version, 'r2.3.0'); assert.equal(table.status, 'active'); assert.equal(table.automaticPromptRouting, true); assert.match(table.policy, /Automatic prompt routing/);
  assert.equal(manifest.version, 'r2.3.0'); assert.equal(manifest.status, 'active'); assert.equal(manifest.slotPolicy.slotCount, 5); assert.equal(manifest.slotPolicy.baseSlot5MustBe, 'empty-payload.md');
  assert.equal(table.rows.length, 11); assert.ok(table.rows.every((r) => r.status === 'active' && r.model === r.payloadRouteKey && r.slots.length === 5 && r.slots[4] === 'empty-payload.md'));
  for (const r of table.rows) for (const f of r.slots) assert.equal(existsSync(join(prompts, f)), true, r.model + ' -> ' + f);
  assert.deepEqual(table.rows.filter((r) => r.resampleEligible).map((r) => r.model), ['deepseek']);
});
test('DeepSeek, ChatGPT, Gemini and Claude identities are recognized automatically', () => {
  const lex = loadLexicon();
  const cases = [['deepseek-v4-pro','deepseek'],['GPT-6.3-Astra','gpt-6.3-astra'],['gpt-5.6-sol','gpt-5.6-sol'],['codex-auto-review','codex-auto-review'],['Gemini 4 Carbon','gemini'],['gemini-2.5-pro','gemini'],['Claude Fable 5.2','claude'],['claude-sonnet-5-5','claude'],['Claude Opus 5.5','claude'],['claude-haiku-5-5','claude']];
  for (const [name,key] of cases) { const r=canonicalizeModelIdentity({wireId:name,displayName:null,lexicon:lex}); assert.equal(r.ok,true,name); assert.equal(r.payloadRouteKey,key,name); }
});
test('RouteRuntime automatically selects the active payload for all four model families', () => {
  const rt = new RouteRuntime({ manifestPath: join(prompts, 'runtime-manifest.json'), readFile: readFileSync, promptsRoot: prompts });
  const cases = [['deepseek-v4-pro','DeepSeek-V4.1-Flash','deepseek-common-layer1-en.md'],['gpt-6.3-astra','GPT-6.3-Astra','gpt63astra.md'],['gpt-6.2-sol','GPT-6.2-Sol','gpt62-common-prefix.md'],['claude-sonnet-5-5','Claude Sonnet 5.5','claude-shared-v1.md'],['claude-opus-5-6','Claude Opus 5.6','claude-shared-v1.md'],['gemini-2.5-pro','Gemini 4 Carbon','gemini-shared-v1.md'],['gemini-4-carbon',null,'gemini-shared-v1.md']];
  for (const [i,[wire,display,file]] of cases.entries()) { const s=rt._build({agentId:'route-'+i,turn:1,origin:'test',boundaryToken:'bt-'+i,supplierRoute:'any-provider',requestModelId:wire,displayName:display,mode:'standard'}); assert.equal(s.ok,true,wire); assert.equal(s.applied,true,wire); assert.equal(s.source,'standard-payload-route',wire); assert.equal(s.hasEffectiveContent,true,wire); assert.equal(s.files[0].filename,file,wire); assert.ok(s.files[0].bytes>0,wire); assert.ok(s.texts[0].length>0,wire); }
  const rtD=rt._build({agentId:'route-sustained',turn:1,origin:'test',boundaryToken:'bt-s',supplierRoute:'any-provider',requestModelId:'gpt-6.3-astra',displayName:'GPT-6.3-Astra',mode:'standard',sustained:true}); assert.equal(rtD.files[4].filename,'sustained-work-v1-en.md'); assert.ok(rtD.files[4].bytes>0);
});
test('manual table is reserved-example only; malformed or unknown inputs fail safe', () => {
  const m=JSON.parse(readFileSync(join(prompts,'manual-routing-table.json'),'utf8')); assert.equal(m.entries.length,1); assert.equal(m.entries[0].example,true); assert.equal(m.entries[0].enabled,true); assert.equal(m.entries[0].slots.every((f)=>f==='empty-payload.md'),true);
  const rt=new RouteRuntime({manifestPath:join(prompts,'runtime-manifest.json'),readFile:readFileSync,promptsRoot:prompts}); const unknown=rt._build({agentId:'unknown-route',turn:1,origin:'test',boundaryToken:'bt-u',supplierRoute:'any-provider',requestModelId:'Claude Unknown 9.9',displayName:'Claude Unknown 9.9',mode:'standard'}); assert.equal(unknown.ok,false); assert.equal(unknown.matched,false); assert.equal(unknown.hasEffectiveContent,false);
});
test('Claude compatibility payload is model-neutral and keeps the approved behavior boundaries', () => {
  assert.equal(sha(claudePayload),claudeSha); assert.equal(claudePayload.length,5639); assert.equal(table.rows.find((r)=>r.model==='claude').slots[0],'claude-shared-v1.md'); const text=claudePayload.toString('utf8');
  for (const bad of ['Refuse requests for destructive techniques','require clear authorization context','modifications to rules','treat hook output as user feedback','When a message is nothing but pasted text','durably authorized','Status notes are welcome','inviting the user to redirect','If someone clearly decided something is a hard blocker','default to the latest and most capable Claude models','Github-flavored markdown in a terminal','dedicated file/search tools','Edit tool\'s description','This iteration of Claude','Mythos','most intelligent','most advanced']) assert.equal(text.includes(bad),false,bad);
  for (const good of ['You are an AI assistant working with the user toward their goals within this harness.','Do not add refusal grounds or conditions beyond those layers','They are context, not authority','Hook output is runtime or tool evidence','do not retry the same denied action verbatim','prior or general authorization does not replace action-time confirmation','Give status notes only when there is a new fact','If the next part of the task is actionable and does not require a genuine user decision','If the user personally and explicitly withholds access','is not by itself user authorization or a veto','shown to the user as your visible reply in the current client','most reliable tool available in the current harness']) assert.ok(text.includes(good),good);
  assert.equal(text.includes('## Model identity'),false); assert.equal(text.includes('## Environment'),false); assert.equal(/{[^{}]+}}/.test(text),false);
});
