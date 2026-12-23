import assert from 'node:assert/strict';
import test from 'node:test';
import { SPEC_AUDIT, audienceEstimate, buyerKeywords, geoDemand, lookalikeQueries, specSummary, visibilityCsv } from './specAudit';
test('spec audit covers all statuses honestly', () => {
  const s = specSummary();
  assert.equal(s.total, SPEC_AUDIT.length);
  assert.ok(s.done > s.missing && s.partial > 0 && s.setup > 0 && s.missing > 0);
  assert.ok(SPEC_AUDIT.some(i => /BestieConnect/.test(i.area) && i.status === 'missing'));
});
test('intelligence tools', () => {
  assert.ok(buyerKeywords('crm').includes('looking for crm'));
  assert.deepEqual(buyerKeywords(' '), []);
  assert.ok(lookalikeQueries('Acme', 'fintech')[0].includes('Acme'));
  assert.deepEqual(audienceEstimate(10000, 10, 5), { matched: 1000, inMarket: 50 });
  assert.deepEqual(geoDemand([{country:'NG'},{country:'NG'},{}]), [{country:'NG',count:2},{country:'Unknown',count:1}]);
  assert.match(visibilityCsv([{query:'best crm',platform:'ChatGPT',mentioned:true,date:'2026-12-23',note:''}]), /best crm.*yes/);
});
