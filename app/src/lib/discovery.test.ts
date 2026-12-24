import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  classify, dateLabel, dedupKeyFor, extractKeywords, filterCandidates,
  filterCandidatesWithStats, normalizeUrl, planQueries, recencyCutoff,
  scoreCandidate, type Candidate,
} from './discovery';

const NOW = new Date('2026-12-22T12:00:00Z');

function cand(partial: Partial<Candidate>): Candidate {
  return {
    sourceKey: 'hn_algolia', name: 'Test Person', kind: 'person',
    title: 'Looking for MCP agent tools', quote: 'We are looking for an MCP agent tool with security checks.',
    url: 'https://news.ycombinator.com/item?id=1',
    publishedAt: '2026-12-21T12:00:00Z', ...partial,
  };
}

test('extractKeywords drops stopwords, keeps business keywords first', () => {
  const kws = extractKeywords('developers asking for MCP agent security tools', ['checkpoint']);
  assert.equal(kws[0], 'checkpoint');
  assert.ok(kws.includes('mcp') && kws.includes('agent'));
  assert.ok(!kws.includes('asking') && !kws.includes('tools'));
});

test('planQueries builds capped intent queries and keeps sources', () => {
  const plan = planQueries({ goal: 'developers asking for MCP agent tools', mode: 'users', geography: 'Nigeria' });
  assert.ok(plan.queries.length >= 3 && plan.queries.length <= 6);
  assert.ok(plan.queries.some((q) => q.includes('looking for')));
  assert.ok(plan.queries.some((q) => q.includes('Nigeria')));
  assert.equal(plan.sources.length, 13);
});

test('scoring: explicit fresh request scores high with reasons', () => {
  const plan = planQueries({ goal: 'MCP agent security', mode: 'users' });
  const score = scoreCandidate(cand({}), plan, NOW);
  assert.ok(score.total >= 60, `total ${score.total}`);
  assert.equal(score.intent, 25);
  assert.equal(score.recency, 15);
  assert.ok(score.reasons.length >= 3);
  assert.equal(classify(cand({}), score, 'users'), 'active_buyer');
});

test('scoring: old irrelevant mention scores low, unknown date labelled', () => {
  const plan = planQueries({ goal: 'MCP agent security', mode: 'users' });
  const old = cand({ title: 'Random post', quote: 'An agent did a thing once.', publishedAt: null });
  const score = scoreCandidate(old, plan, NOW);
  assert.ok(score.total < 45);
  assert.ok(score.reasons.some((r) => r.includes('date unknown')));
});

test('dedup: tracking params and www collapse to one key', () => {
  assert.equal(
    normalizeUrl('https://www.example.com/post/?utm_source=x&id=2#top'),
    'https://example.com/post?id=2',
  );
  const a = cand({ url: 'https://example.com/a?utm_medium=email' });
  const b = cand({ url: 'https://www.example.com/a/' });
  assert.equal(dedupKeyFor(a), dedupKeyFor(b));
});

test('filterCandidates dedups, requires evidence + relevance, sorts by score', () => {
  const plan = planQueries({ goal: 'MCP agent security', mode: 'users' });
  const kept = filterCandidates([
    cand({}),
    cand({ url: 'https://news.ycombinator.com/item?id=1&utm_source=x' }),
    cand({ url: 'https://example.com/2', quote: '' }),
    cand({ url: 'https://example.com/3', title: 'Cooking', quote: 'Best jollof recipe ever.' }),
  ], plan, NOW);
  assert.equal(kept.length, 1);
});

test('vague goal "get users iin usa": geography extracted, tooVague, no junk queries', () => {
  const plan = planQueries({ goal: 'get users iin usa', mode: 'users', businessKeywords: [] });
  assert.equal(plan.geography, 'United States');
  assert.equal(plan.tooVague, true);
  assert.equal(plan.queries.length, 0);
  assert.ok(plan.warnings.some((w) => w.includes('no topic')));
  const withBiz = planQueries({ goal: 'get users iin usa', mode: 'users', businessKeywords: ['staff wellbeing', 'burnout'] });
  assert.equal(withBiz.tooVague, false);
  assert.ok(withBiz.queries[0].includes('staff wellbeing'));
  assert.ok(withBiz.queries.some((q) => q.includes('United States')));
});

test('weak matches surface instead of silent zero, labelled weak', () => {
  const plan = planQueries({ goal: 'MCP agent security checkpoint', mode: 'users' });
  const weakOnly = [cand({ title: 'Agent chat', quote: 'My agent replied slowly today.', url: 'https://example.com/weak1' })];
  const out = filterCandidates(weakOnly, plan, NOW);
  assert.equal(out.length, 1);
  assert.equal(out[0].score.weak, true);
});

test('recency: old kept+labelled by default, newer ranks first; explicit window drops old', () => {
  const plan = planQueries({ goal: 'developers asking for MCP agent tools', mode: 'users' });
  assert.equal(plan.recency, 'any');
  const old = cand({ url: 'https://example.com/old', publishedAt: '2021-03-01T00:00:00Z' });
  const fresh = cand({ url: 'https://example.com/new', publishedAt: '2026-12-20T00:00:00Z' });
  const stats = filterCandidatesWithStats([old, fresh], plan, NOW);
  assert.equal(stats.kept.length, 2);
  assert.equal(stats.kept[0].candidate.url, 'https://example.com/new');
  assert.equal(stats.oldKept, 1);
  assert.match(dateLabel(old.publishedAt, NOW), /OLD \(2021\)/);
  assert.equal(dateLabel(null, NOW), 'Date unknown');
  const strict = planQueries({ goal: 'developers asking for MCP agent tools', mode: 'users', recency: '90d' });
  const dropped = filterCandidatesWithStats([old, fresh], strict, NOW);
  assert.equal(dropped.droppedOld, 1);
  assert.equal(dropped.kept.length, 1);
  assert.ok(recencyCutoff('12mo', NOW));
  assert.equal(recencyCutoff('any', NOW), null);
});

test('competitor reviews mode: complaint queries + classification', () => {
  const plan = planQueries({ goal: 'users unhappy with Acme bad reviews', mode: 'competitor_reviews' });
  assert.ok(plan.queries.some((q) => /unhappy with|switching from/.test(q)));
  const c = cand({ title: 'Unhappy with Acme', quote: 'Frustrated with Acme, switching from it, looking for MCP agent alternative.' });
  const score = scoreCandidate(c, plan, NOW);
  assert.equal(classify(c, score, 'competitor_reviews'), 'active_buyer');
});

test('grants/credits plan searches everywhere: companies, directories, X', () => {
  const plan = planQueries({ goal: 'open source AI search tool', mode: 'grants' });
  assert.ok(plan.queries.some((q) => q.includes('site:x.com')), plan.queries.join(' | '));
  assert.ok(plan.queries.some((q) => q.includes('site:f6s.com')));
  assert.ok(plan.queries.some((q) => q.includes('startupscredits.com')));
  assert.ok(plan.queries.some((q) => /for open source/.test(q)));
  assert.ok(plan.queries.some((q) => /eligibility countries individual company NGO/.test(q)));
  assert.ok(plan.queries.length <= 6);
  const credits = planQueries({ goal: 'AI search startup', mode: 'credits' });
  assert.ok(credits.queries.some((q) => q.includes('site:x.com')));
});

test('exact site: goal is kept verbatim, keywords stay clean', () => {
  const plan = planQueries({ goal: 'site:exa.ai grant credits open source apply', mode: 'grants' });
  assert.equal(plan.queries[0], 'site:exa.ai grant credits open source apply');
  assert.ok(!plan.keywords.some((k) => k.includes('site') || k.includes('exa.ai')));
});

test('grant page with one topic match + grant words is kept (Exa case)', () => {
  const plan = planQueries({ goal: 'open source AI search tool', mode: 'grants' });
  const exa = cand({
    name: 'exa.ai', title: 'Exa for Open Source',
    quote: 'Cash grants and Exa credits for open-source projects. Check eligibility and apply.',
    url: 'https://exa.ai/oss',
  });
  const kept = filterCandidates([exa], plan, NOW);
  assert.equal(kept.length, 1);
  assert.equal(classify(exa, kept[0].score, 'grants'), 'grant');
});
