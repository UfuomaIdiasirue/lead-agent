import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crossSourceKey, enrichFromPage, predictLead } from './insights';
import { suggestSearches } from './suggest';
import { SEARCH_MODES, DB_MODE } from './types';

test('prediction confidence-labelled, never guarantee', () => {
  const p = predictLead({ score: 80, evidenceCount: 4, sourceCount: 3, lastSeenAt: new Date().toISOString() });
  assert.equal(p.label, 'Likely to engage');
  assert.equal(p.confidence, 'high');
  assert.match(p.reason, /not a guarantee/);
  assert.equal(predictLead({ score: 20, evidenceCount: 1, sourceCount: 1 }).confidence, 'low');
});

test('cross-source dedup key same domain+name', () => {
  assert.equal(
    crossSourceKey({ name: '**Acme** Ltd', url: 'https://www.acme.com/blog/1' }),
    crossSourceKey({ name: 'Acme Ltd', url: 'https://acme.com/about' }));
});

test('enrichment only page-stated facts', () => {
  const e = enrichFromPage(`<html><head><title>Acme — wellbeing tools</title>
    <meta name="description" content="Acme helps HR teams prevent burnout."></head>
    <body><p>About us: we help HR teams prevent burnout. Contact hello@acme.com or fake@example.com.</p></body></html>`);
  assert.match(e.title, /Acme/);
  assert.deepEqual(e.emails, ['hello@acme.com']);
  assert.ok(e.keywords.includes('burnout'));
});

test('audience modes + suggested campus/tender angles', () => {
  const values = SEARCH_MODES.map((m) => m.value);
  for (const m of ['universities', 'communities', 'grant_givers', 'bids_tenders', 'campus_customers']) {
    assert.ok(values.includes(m as never), m);
    assert.ok(DB_MODE[m as keyof typeof DB_MODE]);
  }
  const s = suggestSearches({ name: 'BestieConnect', keywords: ['staff wellbeing'], icp: { who_uses: 'HR managers' } });
  const groups = s.map((x) => x.group);
  for (const g of ['Universities & Schools', 'Communities', 'Grant-givers', 'Bids & Tenders', 'Campus']) {
    assert.ok(groups.includes(g as never), g);
  }
});
