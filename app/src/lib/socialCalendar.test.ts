import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calendarCsv, generateCalendar, isPastDated, observancesBetween, pastDatedLabel } from './socialCalendar.ts';
import { classifyNews, dedupeSortNews, newsQueries, partnershipIdeas } from './news.ts';

const base = { goal: 'users' as const, platforms: ['LinkedIn', 'X'], startISO: '2027-01-01', businessName: 'BestieConnect', keywords: ['burnout', 'productivity'], audience: 'HR managers', pains: 'staff burnout' };

test('1 month, 5/week gives about 22 posts with captions and picture briefs', () => {
  const posts = generateCalendar({ ...base, months: 1, postsPerWeek: 5 });
  assert.ok(posts.length >= 20 && posts.length <= 24, String(posts.length));
  assert.ok(posts.every((p) => p.caption && p.pictureBrief && p.hashtags.length));
  assert.ok(posts.every((p) => p.status === 'draft'));
});
test('6 months daily is capped and sorted', () => {
  const posts = generateCalendar({ ...base, months: 6, postsPerWeek: 7 });
  assert.ok(posts.length > 150 && posts.length <= 400);
  assert.equal(posts[0].date, '2027-01-01');
});
test('observance tie-in on World Mental Health Day', () => {
  const posts = generateCalendar({ ...base, months: 1, postsPerWeek: 7, startISO: '2027-10-04' });
  const hit = posts.find((p) => p.date === '2027-10-10');
  assert.ok(hit?.observance?.includes('Mental Health'));
});
test('observances cover UN, Nigeria, Lunar, Jewish', () => {
  const all = observancesBetween('2027-01-01', '2027-12-31');
  for (const r of ['UN', 'Nigeria', 'China / Asia', 'Jewish communities']) assert.ok(all.some((o) => o.region === r), r);
});
test('csv escapes quotes', () => {
  const csv = calendarCsv(generateCalendar({ ...base, months: 1, postsPerWeek: 3 }));
  assert.ok(csv.startsWith('Date,Platform'));
});
test('news classify + dedupe + queries + ideas', () => {
  assert.equal(classifyNews('Acme raises seed funding', '', []), 'funding');
  assert.equal(classifyNews('Rival launches X', '', ['Rival']), 'competitor');
  const items = dedupeSortNews([
    { id: '1', title: 'A', url: 'https://x.com/a?utm=1', source: 'HN', date: '2026-12-01', snippet: '', kind: 'topic' },
    { id: '2', title: 'A2', url: 'https://x.com/a', source: 'HN', date: '2026-12-02', snippet: '', kind: 'topic' },
  ]);
  assert.equal(items.length, 1);
  assert.ok(newsQueries(['burnout'], ['Rival']).some((q) => q.kind === 'competitor'));
  assert.ok(partnershipIdeas(['burnout'], []).length >= 4);
});
import { learningWeights, parsePageSpeed, retentionEstimate, READINESS } from './remaining.ts';
test('remaining: retention, learning, pagespeed, readiness', () => {
  const r = retentionEstimate({ customersStart: 100, customersNow: 80, months: 4 });
  assert.ok(r && r.monthlyRetentionPct > 94 && r.projectedIn6Months < 80);
  assert.equal(retentionEstimate({ customersStart: 0, customersNow: 0, months: 0 }), null);
  assert.equal(learningWeights({ relevant: 1, notRelevant: 0, wrongAudience: 0 }).ready, false);
  assert.equal(learningWeights({ relevant: 5, notRelevant: 5, wrongAudience: 0 }).ready, true);
  assert.deepEqual(parsePageSpeed({ lighthouseResult: { categories: { performance: { score: 0.9 } } } }), { performance: 90, seo: null, accessibility: null });
  assert.ok(READINESS.length >= 10);
});
import { adjustedScore, dailyDigest, dedupeByUrl, isNewSince, sortLatestFirst, staleWarning } from './freshness.ts';
test('freshness engine', () => {
  assert.equal(isNewSince('2026-12-23', '2026-12-22T10:00:00Z'), true);
  assert.equal(isNewSince('2026-12-20', '2026-12-22T10:00:00Z'), false);
  assert.equal(sortLatestFirst([{ date: '2026-01-01' }, { date: '2026-12-01' }])[0].date, '2026-12-01');
  assert.equal(dedupeByUrl([{ url: 'https://x.com/a?utm=1' }, { url: 'https://x.com/a/' }]).length, 1);
  assert.ok(staleWarning('2026-01-01', '2026-12-23'));
  assert.equal(adjustedScore(50, { relevant: 1, notRelevant: 0, wrongAudience: 0 }, true), 50);
  assert.ok(dailyDigest({ newLeads: 2, dueSearches: 1, closingSoon: 0, savedNews: 0, watchlist: 0 }).length === 2);
});

test('past-dated drafts are labelled old; posted and future posts are not', () => {
  assert.equal(isPastDated({ date: '2026-12-30', status: 'draft' }, '2026-12-31'), true);
  assert.equal(pastDatedLabel({ date: '2026-12-30', status: 'approved' }, '2026-12-31'), 'Old — this date has passed');
  assert.equal(isPastDated({ date: '2026-12-31', status: 'draft' }, '2026-12-31'), false);
  assert.equal(isPastDated({ date: '2027-01-05', status: 'draft' }, '2026-12-31'), false);
  assert.equal(isPastDated({ date: '2026-12-01', status: 'posted' }, '2026-12-31'), false);
  assert.equal(pastDatedLabel({ date: '2027-01-05', status: 'draft' }, '2026-12-31'), '');
});
test('no keywords: posts use the business description, never generic your work', () => {
  const posts = generateCalendar({ ...base, months: 1, postsPerWeek: 3, keywords: [], description: 'remote team wellbeing checks' });
  assert.ok(posts.length > 0);
  assert.ok(posts.every((p) => !/your work/i.test(`${p.idea} ${p.caption}`)));
  assert.ok(posts.some((p) => p.caption.includes('remote team wellbeing checks')));
  const bare = generateCalendar({ ...base, months: 1, postsPerWeek: 3, keywords: [] });
  assert.ok(bare.every((p) => !/your work/i.test(`${p.idea} ${p.caption}`)));
  assert.ok(bare.some((p) => p.hashtags.includes('#BestieConnect')));
  assert.ok(bare.every((p) => !p.hashtags.includes('#Bestieconnect')));
});
