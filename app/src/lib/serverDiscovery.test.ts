import { test } from 'node:test';
import assert from 'node:assert/strict';
// Edge Function pure logic, tested with fixtures (no network, no secrets).
import {
  fetchBrave, fetchExa, fetchExaMcp, fetchReddit, filterCandidates, isJunkCandidate,
  isNearDuplicate, isSearchDue, pacedQueries, parseBrave, parseExa, parseExaMcp,
  parseReddit, recencyPoints, redditAccessToken, relevancePoints, scoreCandidate,
  stemWord, validateDiscoverRequest,
} from '../../../supabase/functions/discover/lib';
import {
  classifyInvokeError, parseRunSummary, parseServerStatus,
} from './serverStatus';

const WS = '11111111-1111-4111-8111-111111111111';
const SEARCH = '22222222-2222-4222-8222-222222222222';

test('validateDiscoverRequest accepts a good request, caps queries', () => {
  const v = validateDiscoverRequest({
    action: 'run', workspaceId: WS, searchId: SEARCH, businessId: null,
    mode: 'users', keywords: ['MCP', 'security'],
    queries: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    sources: ['brave', 'exa', 'brave', 'craigslist'], geography: 'United States',
  });
  assert.ok(v.ok);
  if (v.ok) {
    assert.equal(v.value.queries.length, 7); // cap raised to 12 so everywhere queries run
    assert.deepEqual(v.value.sources, ['brave', 'exa']); // craigslist never a source
    assert.deepEqual(v.value.keywords, ['mcp', 'security']);
  }
});

test('validateDiscoverRequest rejects bad ids, empty queries/sources', () => {
  for (const body of [
    null, { action: 'status' },
    { action: 'run', workspaceId: 'nope', searchId: SEARCH, queries: ['x'], keywords: ['x'], sources: ['brave'] },
    { action: 'run', workspaceId: WS, searchId: SEARCH, queries: [], keywords: ['x'], sources: ['brave'] },
    { action: 'run', workspaceId: WS, searchId: SEARCH, queries: ['x'], keywords: [], sources: ['brave'] },
    { action: 'run', workspaceId: WS, searchId: SEARCH, queries: ['x'], keywords: ['x'], sources: ['craigslist'] },
  ]) {
    assert.equal(validateDiscoverRequest(body).ok, false, JSON.stringify(body));
  }
});

test('parseBrave: evidence quote, host name, no invented date', () => {
  const out = parseBrave({ web: { results: [
    { title: 'Looking for <b>MCP</b> security', url: 'https://example.com/post?utm_source=x',
      description: 'We need MCP agent security tools, any recommendations?', age: '2 days ago' },
    { title: 'No quote', url: 'https://example.com/2', description: '' },
  ] } });
  assert.equal(out.length, 1);
  assert.equal(out[0].name, 'example.com');
  assert.equal(out[0].publishedAt, null); // relative age is not a date
  assert.match(out[0].quote, /recommendations/);
});

test('parseExa: highlights quote + publishedDate kept', () => {
  const out = parseExa({ results: [
    { title: 'HR wellbeing thread', url: 'https://blog.example.com/hr',
      highlights: ['HR managers struggling with staff burnout'],
      publishedDate: '2026-12-20T00:00:00.000Z', author: 'Ada' },
  ] });
  assert.equal(out.length, 1);
  assert.equal(out[0].publishedAt, '2026-12-20T00:00:00.000Z');
  assert.equal(out[0].author, 'Ada');
});

test('parseReddit: permalink, author, created_utc', () => {
  const out = parseReddit({ data: { children: [
    { data: { title: 'Need MCP security help', selftext: 'Looking for MCP agent security tools',
      permalink: '/r/mcp/comments/abc/need_help/', author: 'devuser',
      subreddit: 'mcp', created_utc: 1766275200 } },
    { data: { title: '', permalink: '' } },
  ] } });
  assert.equal(out.length, 1);
  assert.equal(out[0].url, 'https://www.reddit.com/r/mcp/comments/abc/need_help/');
  assert.equal(out[0].name, 'u/devuser');
  assert.ok(out[0].publishedAt);
});

test('connectors send keys in headers only, parse fixtures', async () => {
  const seen: { url: string; headers?: Record<string, string> }[] = [];
  const brave = await fetchBrave('mcp security', 'test-key', async (url, init) => {
    seen.push({ url, headers: init?.headers });
    return { ok: true, status: 200, json: async () => ({ web: { results: [
      { title: 'T', url: 'https://a.example.com', description: 'mcp security help' }] } }) };
  });
  assert.equal(brave.length, 1);
  assert.equal(seen[0].headers?.['X-Subscription-Token'], 'test-key');
  assert.ok(!seen[0].url.includes('test-key'));

  const exa = await fetchExa('hr wellbeing', 'exa-key', async (_url, init) => {
    assert.equal(init?.headers?.['x-api-key'], 'exa-key');
    return { ok: true, status: 200, json: async () => ({ results: [
      { title: 'T', url: 'https://b.example.com', highlights: ['hr wellbeing burnout'] }] }) };
  });
  assert.equal(exa.length, 1);
});

test('reddit OAuth token + search use official hosts', async () => {
  const urls: string[] = [];
  const fetchFn = async (url: string, init?: { headers?: Record<string, string> }) => {
    urls.push(url);
    if (url.includes('access_token')) {
      assert.match(init?.headers?.Authorization ?? '', /^Basic /);
      return { ok: true, status: 200, json: async () => ({ access_token: 'tok' }) };
    }
    assert.equal(init?.headers?.Authorization, 'Bearer tok');
    return { ok: true, status: 200, json: async () => ({ data: { children: [
      { data: { title: 'Help', selftext: 'mcp security', permalink: '/r/x/1/', author: 'a' } }] } }) };
  };
  const token = await redditAccessToken(
    { clientId: 'id', clientSecret: 'secret', userAgent: 'web:test:0.1' }, fetchFn);
  const out = await fetchReddit('mcp security', token, 'web:test:0.1', fetchFn);
  assert.equal(out.length, 1);
  assert.ok(urls.every((u) => u.includes('reddit.com')));
});

test('pacedQueries runs sequentially with gaps', async () => {
  const order: string[] = [];
  let sleeps = 0;
  const out = await pacedQueries(['a', 'b', 'c'], 700,
    async (q) => { order.push(q); return q.toUpperCase(); },
    async () => { sleeps += 1; });
  assert.deepEqual(out, ['A', 'B', 'C']);
  assert.deepEqual(order, ['a', 'b', 'c']);
  assert.equal(sleeps, 2);
});

test('filterCandidates: relevance floor + weak labelled', () => {
  const kept = filterCandidates([
    { sourceKey: 'brave', name: 'a.com', kind: 'organisation', title: 'MCP security',
      quote: 'Looking for MCP agent security tools', url: 'https://a.com/1', publishedAt: null },
    { sourceKey: 'exa', name: 'b.com', kind: 'organisation', title: 'Cooking',
      quote: 'Best jollof recipe', url: 'https://b.com/1', publishedAt: null },
  ], ['mcp', 'security', 'agent'], '');
  assert.equal(kept.length, 1);
  assert.ok(kept[0].score.total > 40);
});

test('isSearchDue daily/weekly/paused', () => {
  const now = new Date('2026-12-23T12:00:00Z');
  assert.equal(isSearchDue('daily', '2026-12-22T11:00:00Z', false, now), true);
  assert.equal(isSearchDue('daily', '2026-12-23T11:00:00Z', false, now), false);
  assert.equal(isSearchDue('weekly', '2026-12-20T12:00:00Z', false, now), false);
  assert.equal(isSearchDue('daily', null, true, now), false);
  assert.equal(isSearchDue(null, null, false, now), false);
});

test('client: classifyInvokeError + status/summary parsing', () => {
  assert.equal(classifyInvokeError('Function not found', 404), 'not-deployed');
  assert.equal(classifyInvokeError('Failed to fetch'), 'unreachable');
  assert.equal(classifyInvokeError('You are not a member'), 'other');
  assert.deepEqual(
    parseServerStatus({ deployed: true, connectors: { brave: true, exa: false } })?.connectors,
    { brave: true, exa: false, 'exa-mcp': false, reddit: false, scheduled: false });
  const s = parseRunSummary({ summary: {
    runId: 'r1', status: 'partial', found: 10, kept: 3, newLeads: 2,
    perSource: { brave: { found: 10, error: null }, exa: { found: 0, error: 'HTTP 429' } },
  } });
  assert.equal(s?.status, 'partial');
  assert.equal(s?.perSource.exa.error, 'HTTP 429');
  assert.equal(parseRunSummary({}), null);
});

test('parseExaMcp + fetchExaMcp: JSON-RPC tools/call, key optional header', async () => {
  const payload = { jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text',
    text: 'Title: Acme wellbeing\nURL: https://acme.example/blog\nPublished: 2026-12-01\nText: HR teams looking for wellbeing tools.' }] } };
  const parsed = parseExaMcp(payload);
  assert.equal(parsed[0].sourceKey, 'exa-mcp');
  assert.equal(parsed[0].url, 'https://acme.example/blog');
  let seen: Record<string, string> = {}; let body = '';
  const out = await fetchExaMcp('wellbeing tools', '', async (url, init) => {
    assert.equal(url, 'https://mcp.exa.ai/mcp'); seen = init?.headers ?? {}; body = init?.body ?? '';
    return { ok: true, status: 200, json: async () => payload, text: async () => JSON.stringify(payload) };
  });
  assert.equal(out.length, 1);
  assert.equal(seen['x-api-key'], undefined);
  assert.match(body, /web_search_exa/);
});

test('credits mode survives validation and grant pages are kept', () => {
  const v = validateDiscoverRequest({
    action: 'run', workspaceId: WS, searchId: SEARCH, businessId: null,
    mode: 'credits', keywords: ['open', 'source', 'search'],
    queries: ['site:x.com grant credits'], sources: ['exa'], geography: '',
  });
  assert.ok(v.ok);
  if (v.ok) assert.equal(v.value.mode, 'credits');
  const kept = filterCandidates([
    { sourceKey: 'exa', name: 'exa.ai', kind: 'organisation', title: 'Exa for Open Source',
      quote: 'Cash grants and credits for open-source projects. Check eligibility and apply.',
      url: 'https://exa.ai/oss', publishedAt: null },
  ], ['open', 'source', 'search'], '', new Date(), 'credits');
  assert.equal(kept.length, 1);
});

test('server scoring mirrors client: title-weighted, stemmed, recency buckets', () => {
  const now = new Date('2026-12-22T12:00:00Z');
  assert.equal(stemWord('managers'), stemWord('managing'));
  assert.equal(relevancePoints('MCP agent security guide', 'Some text.', ['mcp', 'agent', 'security']).points, 25);
  assert.ok(recencyPoints(null, now) < recencyPoints('2026-12-12T12:00:00Z', now));
  assert.equal(recencyPoints('2027-06-01T00:00:00Z', now), recencyPoints(null, now)); // future clamped
  const undated = scoreCandidate(
    { sourceKey: 'exa', name: 'a.com', kind: 'organisation', title: 'MCP agent security', quote: 'Looking for MCP agent security help', url: 'https://a.com/1', publishedAt: null },
    ['mcp', 'agent', 'security'], '', now);
  const fresh = scoreCandidate(
    { sourceKey: 'exa', name: 'b.com', kind: 'organisation', title: 'MCP agent security', quote: 'Looking for MCP agent security help', url: 'https://b.com/1', publishedAt: '2026-12-20T12:00:00Z' },
    ['mcp', 'agent', 'security'], '', now);
  assert.ok(fresh.total > undated.total);
  assert.ok(undated.reasons.some((r) => r.includes('date unknown')));
});

test('server filter: junk dropped, near-duplicates deduped, stemmed floor', () => {
  const now = new Date('2026-12-22T12:00:00Z');
  assert.ok(isJunkCandidate('Grant help', 'Wire transfer fee to claim your grant today', 'https://spam.example.com'));
  const a = { title: 'Acme launches staff wellbeing tool for remote teams', quote: 'Acme launched a staff wellbeing tool for remote teams with burnout alerts.', url: 'https://news-a.example.com/s', publishedAt: '2026-12-20T00:00:00Z' };
  const b = { title: 'Acme launches staff wellbeing tool for remote teams!', quote: 'Acme launched a staff wellbeing tool for remote teams with burnout alerts included.', url: 'https://news-b.example.com/s', publishedAt: '2026-12-21T00:00:00Z' };
  assert.ok(isNearDuplicate(a, b));
  const kept = filterCandidates([
    { sourceKey: 'exa', name: 'news-a.example.com', kind: 'organisation', ...a },
    { sourceKey: 'brave', name: 'news-b.example.com', kind: 'organisation', ...b },
    { sourceKey: 'exa', name: 'spam.example.com', kind: 'organisation', title: 'Staff wellbeing burnout giveaway', quote: 'Crypto giveaway, double your bitcoin! Staff wellbeing burnout fans apply.', url: 'https://spam.example.com/x', publishedAt: '2026-12-21T00:00:00Z' },
    { sourceKey: 'exa', name: 'hr.example.com', kind: 'organisation', title: 'People team', quote: 'Managing staff wellbeing here, hired to fight burnout.', url: 'https://hr.example.com/post', publishedAt: '2026-12-19T00:00:00Z' },
  ], ['staff', 'wellbeing', 'burnout'], '', now);
  assert.equal(kept.length, 2); // one syndicated copy + stemmed HR post; junk gone
  assert.ok(!kept.some((k) => k.candidate.url.includes('spam.example.com')));
});
