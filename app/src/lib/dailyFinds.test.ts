import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  amountIn, collectDailyFinds, dailyFindQueries, deadlinesIn, toDailyFind, type ServerCandidate,
} from '../../../supabase/functions/discover/lib';
import { visibleFinds, type DailyFind } from './dailyFinds';

const now = new Date('2026-12-28T10:00:00Z');
const page = (title: string, quote: string, url = 'https://fund.example.org/apply', publishedAt: string | null = null): ServerCandidate =>
  ({ sourceKey: 'exa-mcp', name: 'x', kind: 'organisation', title, quote, url, publishedAt });
const good = page('Community Climate Grant 2027', 'Grants of up to $20,000 for local groups. Deadline: 25 January 2027. Apply online.');

test('daily search covers every kind and looks for the coming year', () => {
  const q = dailyFindQueries(now);
  assert.deepEqual([...new Set(q.map((x) => x.kind))].sort(),
    ['accelerator', 'credits', 'embassy_grant', 'grant', 'investor', 'scholarship', 'tender']);
  assert.equal(new Set(q.map((x) => x.q)).size, 39);
  assert.ok(q.some((x) => x.q.includes('2027')) && !q.some((x) => x.q.includes('2026')));
  assert.ok(new Set(q.slice(0, 8).map((x) => x.kind)).size >= 4, 'each run mixes kinds');
});

test('deadlines and amounts are copied, never guessed', () => {
  assert.deepEqual(deadlinesIn('Deadline: 25 January 2027'), ['2027-01-25']);
  assert.deepEqual(deadlinesIn('Applications close on March 3rd, 2027 at noon'), ['2027-03-03']);
  assert.deepEqual(deadlinesIn('closing 2027-02-10'), ['2027-02-10']);
  assert.deepEqual(deadlinesIn('Deadline: 25 January.'), [], 'no year, no guess');
  assert.deepEqual(deadlinesIn('Deadline 31 February 2027'), []);
  assert.equal(amountIn('Awards up to US$10,000 each'), 'up to US$10,000');
  assert.equal(amountIn('€2.5 million fund'), '€2.5 million');
  assert.equal(amountIn('Generous support available'), null);
});

test('only real, open opportunities are kept', () => {
  const f = toDailyFind(good, 'grant', now)!;
  assert.equal(f.deadline, '2027-01-25');
  assert.equal(f.amount, 'up to $20,000');
  assert.equal(f.url_key, 'fund.example.org/apply');
  assert.ok(toDailyFind(page('2027 Global Health Grant', 'Apply now for funding.'), 'grant', now));
  const no: [string, string, string?, (string | null)?][] = [
    ['Community Grant 2025', 'Apply for funding now.'],
    ['Community Grant', 'Apply for funding. Deadline: 1 December 2026.'],
    ['Community Grant', 'Applications are now closed for this funding.'],
    ['Community Grant', 'Funding by invitation only. Eligibility rules apply.'],
    ['Top 10 grants for founders', 'Apply for funding today.'],
    ['25 grants you can apply for', 'Apply for funding today.'],
    ['Community Grant', 'Apply for funding.', 'https://www.reddit.com/r/grants'],
    ['Community Grant', 'Apply for funding.', 'javascript:alert(1)'],
    ['Community Grant', 'Apply for funding.', undefined, '2024-01-01T00:00:00Z'],
    ['Our annual picnic', 'Submit your photos by Friday.'],
  ];
  for (const [t, q, u, d] of no) assert.equal(toDailyFind(page(t, q, u, d ?? null), 'grant', now), null, `${t}: ${q}`);
  assert.ok(toDailyFind(page('Example Ventures', 'We invest in pre-seed startups. Send us your pitch.'), 'investor', now));
  assert.equal(toDailyFind(page('Example Ventures raises new fund', 'The firm announced news.'), 'investor', now), null);
});

test('runs carry on where they stopped, dedupe, and survive failures', async () => {
  const opts = { maxQueries: 8, maxMs: 90_000, now, sleepFn: async () => {} };
  const total = dailyFindQueries(now).length;
  const a = await collectDailyFinds({ ...opts, startIndex: total - 3, search: async () => [good, good] });
  assert.equal(a.nextIndex, 5);
  assert.equal(a.finds.length, 1);
  assert.equal(a.searched, 8);
  let n = 0;
  const limited = await collectDailyFinds({ ...opts, startIndex: 2, search: async () => { if (++n > 2) throw new Error('HTTP 429'); return []; } });
  assert.equal(limited.nextIndex, 4, 'a rate-limited search is tried again next time');
  const broken = await collectDailyFinds({ ...opts, startIndex: 0, search: async () => { throw new Error('HTTP 500'); } });
  assert.equal(broken.nextIndex, 3, 'a broken search never blocks the rest for ever');
  assert.equal(broken.errors.length, 3);
  let t = 0;
  const slow = await collectDailyFinds({ ...opts, startIndex: 0, clock: () => (t += 40_000), search: async () => [] });
  assert.ok(slow.searched < 8);
});

test('page shows open finds only, without repeating the checked list', () => {
  const f = (o: Partial<DailyFind>): DailyFind => ({ id: '1', kind: 'grant', title: 'A grant', url: 'https://a.org/x', site: 'a.org', summary: '', amount: null, deadline: null, rolling: false, first_seen_at: '2026-12-27T00:00:00Z', ...o });
  const list = [f({ id: 'old', deadline: '2026-12-01' }), f({ id: 'dupe', url: 'https://www.b.org/y/' }), f({ id: 'new', url: 'https://c.org', first_seen_at: '2026-12-28T00:00:00Z' }), f({ id: 'kenya', url: 'https://d.org', summary: 'For Kenya' })];
  const ids = (v: object) => visibleFinds(list, { checkedUrls: ['https://b.org/y'], today: '2026-12-28', ...v }).map((x) => x.id);
  assert.deepEqual(ids({}), ['new', 'kenya']);
  assert.deepEqual(ids({ country: 'Kenya' }), ['kenya', 'new']);
  assert.deepEqual(ids({ query: 'grants kenya' }), ['kenya']);
});
