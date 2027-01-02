import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOURNALIST_GRANT_CARDS, JOURNALIST_GRANT_WARNING } from './journalistGrants';
import { deepGrantQueries, GRANT_SOURCES } from './grantHelp';
test('journalist and persecuted grant categories have type fields and safety gate', () => {
  assert.ok(JOURNALIST_GRANT_CARDS.length >= 10);
  for (const g of JOURNALIST_GRANT_CARDS) {
    for (const f of [g.amount,g.deadline,g.countries,g.whoCanApply,g.applyUrl,g.blocker,g.status]) assert.ok(f.length > 2, g.name);
  }
  assert.ok(JOURNALIST_GRANT_CARDS.some(g => g.category === 'Journalist grants'));
  assert.ok(JOURNALIST_GRANT_CARDS.some(g => g.category === 'Persecuted journalist and defender emergency grants'));
  assert.ok(JOURNALIST_GRANT_WARNING.includes('Never invent persecution'));
  const qs = deepGrantQueries('journalism','Nigeria');
  assert.ok(qs.some(q => q.group === 'Journalist grants'));
  assert.ok(qs.some(q => q.group === 'Persecuted journalist and defender emergency grants'));
  assert.ok(GRANT_SOURCES.some(r => r.name === 'CPJ Emergency Assistance'));
});
