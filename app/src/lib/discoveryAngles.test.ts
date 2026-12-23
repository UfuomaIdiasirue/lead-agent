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

import { ANGLE_GUARDRAILS, EMBASSY_SOURCES, SCHOLARSHIP_SOURCES, angleQueries } from './discoveryAngles.ts';
test('new angles: scholarships, partnerships, data, students, boards, embassies', () => {
  assert.ok(SCHOLARSHIP_SOURCES.some((s) => s.label.includes('Chevening')));
  assert.ok(EMBASSY_SOURCES.some((s) => s.label.includes('US Embassy')));
  assert.match(angleQueries('scholarships', 'AI', 'Nigeria')[0], /site:chevening\.org/);
  assert.ok(angleQueries('embassy_grants', 'youth', 'Nigeria').some((q) => q.includes('ng.usembassy.gov')));
  assert.ok(angleQueries('partnerships', 'wellbeing', '').some((q) => /distributor|reseller/.test(q)));
  assert.ok(angleQueries('data_market', 'retail', '').some((q) => q.includes('datarade.ai')));
  assert.ok(angleQueries('student_research', 'health', '').some((q) => /survey|questionnaire/.test(q)));
  assert.ok(angleQueries('university_boards', 'tools', 'Lagos').some((q) => /notice board/.test(q)));
  assert.match(ANGLE_GUARDRAILS.dataMarket, /No personal-data trading/);
  assert.match(ANGLE_GUARDRAILS.studentResearch, /Never write assignments/);
});
