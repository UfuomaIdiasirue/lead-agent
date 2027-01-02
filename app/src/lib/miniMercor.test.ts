import test from 'node:test';
import assert from 'node:assert/strict';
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
