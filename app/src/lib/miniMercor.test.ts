import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BESTIECONNECT_OFFER_AREAS, BESTIECONNECT_POSITIONING, BESTIECONNECT_RECRUITMENT_SEARCHES, MINI_MERCOR_CARDS, MINI_MERCOR_SEARCHES, MINI_MERCOR_WARNING, miniMercorDraft, filterMiniMercor, MINI_MERCOR_DAILY_SEARCHES } from './miniMercor';
test('AI data segment cards searches draft', () => {
  assert.ok(MINI_MERCOR_CARDS.length >= 43);
  for (const n of ['ElevenLabs','Deepgram','Gladia','Speechmatics','xAI']) assert.equal(MINI_MERCOR_CARDS.find(c=>c.name===n)?.kind,'Buyer',n);
  for (const n of ['Sieve','Defined.ai','David AI','Appen','LXT','Shaip','AfterQuery','Protege']) assert.equal(MINI_MERCOR_CARDS.find(c=>c.name===n)?.kind,'Data partner',n);
  assert.ok(MINI_MERCOR_CARDS.some(c => c.kind === 'Buyer'));
  assert.ok(MINI_MERCOR_CARDS.some(c => c.kind === 'Data partner'));
  assert.ok(MINI_MERCOR_CARDS.some(c => c.kind === 'Contributor route'));
  for (const c of MINI_MERCOR_CARDS) { assert.ok(c.evidence && c.dataNeeded && c.whyFit && c.contact && c.status); }
  assert.equal(MINI_MERCOR_SEARCHES.length, 6);
  assert.match(miniMercorDraft('Perit.AI'), /African voice data pilot for Perit.AI/);
  assert.match(miniMercorDraft('Perit.AI'), /consented Nigerian Pidgin/);
  assert.match(MINI_MERCOR_WARNING, /Do not present partners/);
  assert.match(BESTIECONNECT_POSITIONING, /Mini Mercor \/ micro1-style African experts/);
  assert.match(BESTIECONNECT_POSITIONING, /Pool size is not stated/);
  assert.deepEqual(BESTIECONNECT_OFFER_AREAS, ['African experts','Voice data','Annotation','Evaluation','Recruitment','Company buyers']);
  assert.equal(BESTIECONNECT_RECRUITMENT_SEARCHES.length, 3);
  assert.match(miniMercorDraft('Perit.AI'), /BestieConnect is our Mini Mercor/);
  for (const f of ['Small','Middle','Big','Europe','America','Newest','Voice','African','Foreign','Customer support','Localization','Research','Experts','Annotation','Evaluation','Contact route'] as const) assert.ok(filterMiniMercor(MINI_MERCOR_CARDS, f).length > 0, f);
  assert.equal(MINI_MERCOR_DAILY_SEARCHES.length, 5);
});
test('AI data is a main left-menu category with direct page and home card', () => {
  const shell = readFileSync('src/components/AppShell.tsx', 'utf8');
  const app = readFileSync('src/App.tsx', 'utf8');
  const dashboard = readFileSync('src/pages/Dashboard.tsx', 'utf8');
  const guide = readFileSync('src/lib/guide.ts', 'utf8');
  const homepage = readFileSync('../index.html', 'utf8');
  assert.match(shell, /\{ to: '\/ai-data', label: 'AI data', end: false \}/);
  assert.match(app, /path="\/ai-data"/);
  assert.match(dashboard, /\['\/ai-data','AI data'/);
  assert.match(guide, /\['\/ai-data','AI data'/);
  assert.match(homepage, /https:\/\/lead-agent\.pages\.dev\/ai-data/);
});
test('AI data Open draft and Send email gate', () => {
  const panel = readFileSync('src/components/GrowthPanels.tsx', 'utf8');
  assert.match(panel, /Open draft/);
  assert.match(panel, /scrollIntoView/);
  assert.match(panel, /Send email/);
  assert.match(panel, /ufuoma@bestieconnect\.com/);
  assert.match(panel, /disabled=\{!approved \|\| !to \|\| sending\}/);
  assert.match(panel, /Public email not stated/);
  assert.match(panel, /functions\.invoke\('send-email'/);
});
