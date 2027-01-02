import test from 'node:test';
import assert from 'node:assert/strict';
import { MINI_MERCOR_CARDS, MINI_MERCOR_SEARCHES, MINI_MERCOR_WARNING, miniMercorDraft } from './miniMercor';
test('mini mercor segment cards searches draft', () => {
  assert.ok(MINI_MERCOR_CARDS.length >= 13);
  assert.ok(MINI_MERCOR_CARDS.some(c => c.kind === 'Buyer'));
  assert.ok(MINI_MERCOR_CARDS.some(c => c.kind === 'Data partner'));
  assert.ok(MINI_MERCOR_CARDS.some(c => c.kind === 'Contributor route'));
  for (const c of MINI_MERCOR_CARDS) { assert.ok(c.evidence && c.dataNeeded && c.whyFit && c.contact && c.status); }
  assert.equal(MINI_MERCOR_SEARCHES.length, 6);
  assert.match(miniMercorDraft('Perit.AI'), /African voice data pilot for Perit.AI/);
  assert.match(miniMercorDraft('Perit.AI'), /consented Nigerian Pidgin/);
  assert.match(MINI_MERCOR_WARNING, /Do not present partners/);
});
