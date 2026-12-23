import assert from 'node:assert/strict';
import test from 'node:test';
import { AD_AND_NEWS_SOURCES, REVIEW_PLATFORMS, adNewsQueries, reviewQueries } from './discoveryAngles.ts';
test('review and ad angles: site queries, craigslist never queried', () => {
  assert.ok(REVIEW_PLATFORMS.some((p) => p.label === 'G2'));
  assert.match(reviewQueries('Acme', REVIEW_PLATFORMS)[0], /site:g2\.com "Acme"/);
  const q = adNewsQueries('wellbeing tools', 'Lagos', AD_AND_NEWS_SOURCES);
  assert.ok(q.some((x) => x.includes('facebook.com/ads/library')));
  assert.ok(!q.some((x) => x.includes('craigslist')));
  assert.ok(q.some((x) => x.includes('campus newspaper') || x.includes('student union')));
});
