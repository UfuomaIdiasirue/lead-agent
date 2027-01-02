import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
   parseDeadline, daysLeft, filterGrants, sortGrants,
  matchCheckedGrants, grantTopics, grantMatchesQuery, isWorldwide, nigeriaOk, GRANT_TOPICS, amountUsd, grantKey, nextAction, countryMatches, grantStatus, grantStatusLabel, isOpen, type Grant,
} from './grants';
import { GRANTS } from './grantsData';
import { JOURNALIST_GRANTS_AS_GRANTS } from './journalistGrants';
import { COUNTRIES, REGIONS, splitCountry, countryStatus } from './grantCountries';

const base = GRANTS[0];
const mk = (p: Partial<Grant>): Grant => ({ ...base, ...p });
const today = new Date(Date.UTC(2026, 11, 22));

test('seed loaded', () => {
  assert.ok(GRANTS.length >= 208);
  assert.ok(GRANTS.some((g) => /Exa for Open Source/.test(g.program) && g.url === 'https://exa.ai/oss'));
  assert.ok(filterGrants(GRANTS, { query: 'exa', openOnly: true, country: 'all', fastOnly: false, minAmount: 0, trackedOnly: false }, new Set()).length >= 2);
  assert.ok(GRANTS.some((g) => /BlueDot Rapid/.test(g.program)));
});

test('deadline parsing', () => {
  assert.equal(parseDeadline('deadline 2027-01-03 then recurring')?.toISOString().slice(0, 10), '2027-01-03');
  assert.equal(parseDeadline('Deadline end of 2026 (31 Dec 2026)')?.toISOString().slice(0, 10), '2026-12-31');
  assert.equal(parseDeadline('Rolling / apply any time'), null);
  assert.equal(daysLeft(parseDeadline('31 Dec 2026'), today), 9);
  assert.equal(daysLeft(parseDeadline('2027-01-03'), today), 12);
});

test('filters', () => {
  const gs = [
    mk({ program: 'A', status_open_closed_unknown: 'open', nigeria_eligible: 'yes', tier: 'A', amount: '$5,000' }),
    mk({ program: 'B', status_open_closed_unknown: 'closed', nigeria_eligible: 'no', where: ['Kenya'], only: true, tier: 'C', amount: 'unknown', decision_timeline: '3 months' }),
  ];
  const f = { query: '', openOnly: true, country: 'Nigeria', fastOnly: true, minAmount: 1000, trackedOnly: false };
  assert.deepEqual(filterGrants(gs, f, new Set()).map((g) => g.program), ['A']);
  assert.equal(amountUsd(mk({ amount: 'Up to $20k' })), 20000);
  assert.equal(amountUsd(mk({ amount: 'unknown' })), null);
});

test('sort by deadline puts urgent first', () => {
  const gs = [
    mk({ program: 'Rolling', rolling_or_deadline: 'Rolling' }),
    mk({ program: 'Soon', rolling_or_deadline: 'Deadline 31 Dec 2026' }),
    mk({ program: 'Later', rolling_or_deadline: 'Deadline 31 Jan 2027' }),
  ];
  assert.deepEqual(sortGrants(gs, 'deadline', today).map((g) => g.program), ['Soon', 'Later', 'Rolling']);
});

test('next action urgent + key stable', () => {
  const g = mk({ status_open_closed_unknown: 'open', rolling_or_deadline: 'Deadline 31 Dec 2026' });
  assert.match(nextAction(g, today), /Urgent/);
  assert.equal(grantKey(g), grantKey({ ...g }));
});

test('country filter defaults to every country', () => {
  const gs = [
    mk({ program: 'NG', nigeria_eligible: 'yes', eligibility: 'Individuals in Nigeria' }),
    mk({ program: 'WW', nigeria_eligible: 'unknown', eligibility: 'Individuals worldwide', where: ['Worldwide'] }),
    mk({ program: 'UNK', nigeria_eligible: 'unknown', eligibility: 'Individuals', where: undefined }),
  ];
  const f = { query: '', openOnly: false, fastOnly: false, minAmount: 0, trackedOnly: false };
  // Default 'all' must include every country, not Nigeria only.
  assert.deepEqual(
    filterGrants(gs, { ...f, country: 'all' }, new Set()).map((g) => g.program),
    ['NG', 'WW', 'UNK'],
  );
  assert.deepEqual(
    filterGrants(gs, { ...f, country: 'worldwide' }, new Set()).map((g) => g.program),
    ['WW'],
  );
  assert.deepEqual(
    filterGrants(gs, { ...f, country: 'unknown' }, new Set()).map((g) => g.program),
    ['WW', 'UNK'],
  );
  assert.equal(countryMatches(gs[0], 'all'), true);
});

test('expired deadline is never labelled open', () => {
  const after = new Date(Date.UTC(2026, 11, 25));
  const g = mk({ status_open_closed_unknown: 'open', rolling_or_deadline: 'deadline 2026-12-22' });
  assert.equal(grantStatus(g, after), 'expired');
  assert.match(grantStatusLabel(g, after), /Expired/);
  assert.equal(isOpen(g, after), false);
  assert.match(nextAction(g, after), /Expired/);
  const f = { query: '', openOnly: true, country: 'all' as const, fastOnly: false, minAmount: 0, trackedOnly: false };
  assert.deepEqual(filterGrants([g], f, new Set(), after), []);
  // Same grant before its deadline is open; rolling stays open.
  assert.equal(grantStatus(g, today), 'open');
  assert.equal(grantStatus(mk({ status_open_closed_unknown: 'open', rolling_or_deadline: 'Rolling' }), after), 'open');
});

test('journalists and MacArthur are findable, spelling slips included', () => {
  const all = { openOnly: false, country: 'all' as const, fastOnly: false, minAmount: 0, trackedOnly: false };
  for (const query of ['MacArthur', 'macauthor', 'Mac Arthur', 'MacAuthor grants', 'macarthur foundation'])
    assert.ok(filterGrants(GRANTS, { ...all, query }, new Set()).some((g) => /MacArthur Foundation: Journalism/.test(g.program)), query);
  const open = filterGrants(GRANTS, { ...all, openOnly: true, topic: 'journalism', query: '' }, new Set(), new Date(Date.UTC(2026, 11, 26)));
  assert.ok(open.length >= 12, String(open.length));
  assert.ok(filterGrants(GRANTS, { ...all, query: 'grants for journalists' }, new Set()).length >= 12);
  assert.equal(filterGrants(GRANTS, { ...all, query: 'zzzzqqqq' }, new Set()).length, 0);
  assert.equal(grantMatchesQuery(GRANTS[0], ''), true);
});

test('every topic has grants, and MacArthur is never shown as open to apply', () => {
  for (const t of GRANT_TOPICS) assert.ok([...GRANTS, ...JOURNALIST_GRANTS_AS_GRANTS].filter((g) => grantTopics(g).includes(t.id)).length >= 4, t.id);
  for (const g of GRANTS.filter((x) => /^MacArthur/.test(x.program))) assert.equal(isOpen(g, today), false);
  assert.equal(new Set(GRANTS.map(grantKey)).size, GRANTS.length);
  const saf = GRANTS.find((g) => /Southern Africa Accountability/.test(g.program))!;
  assert.equal(nigeriaOk(saf), false);
  assert.equal(isWorldwide(saf), false);
  assert.ok(nigeriaOk(GRANTS.find((g) => /AIJN/.test(g.program))!));
});

test('every country works, not only Nigeria', () => {
  const all = { openOnly: false, country: 'all', fastOnly: false, minAmount: 0, trackedOnly: false, query: '' };
  const names = (f: object) => filterGrants(GRANTS, { ...all, ...f }, new Set()).map((g) => g.program);
  assert.ok(COUNTRIES.length > 180);
  for (const c of ['Kenya', 'India', 'Brazil', 'United States', 'Germany', 'Australia', 'Philippines', 'Nigeria'])
    assert.ok(names({ country: c }).filter((n) => countryStatus(GRANTS.find((g) => g.program === n)!, c) === 'yes').length >= 15, c);
  assert.ok(names({ country: 'Philippines' }).some((n) => /DICT/.test(n)));
  assert.ok(!names({ country: 'Kenya' }).some((n) => /DICT|SMEDAN|Galaxy/.test(n)));
  assert.deepEqual(splitCountry('grants for Nigerian women'), { country: 'Nigeria', rest: 'grants women' });
  assert.equal(splitCountry('grants in Niger').country, 'Niger');
  assert.equal(splitCountry('Indian startups').country, 'India');
  assert.equal(splitCountry('join us for climate').country, null);
  assert.ok(names({ query: 'women grants in Kenya' }).length >= 3);
  for (const g of GRANTS) for (const w of g.where ?? []) assert.ok(w === 'Worldwide' || w in REGIONS || COUNTRIES.includes(w), `${g.program}: ${w}`);
});

test('compute credits and checked matches inside search', () => {
  const credits = GRANTS.filter((g) => grantTopics(g).includes('credits'));
  assert.ok(credits.length >= 40, String(credits.length));
  for (const f of ['Anthropic', 'Google', 'Amazon', 'Microsoft', 'NVIDIA']) assert.ok(credits.some((g) => g.funder.includes(f)), f);
  assert.ok(matchCheckedGrants(GRANTS, 'grants and funding applications open for journalists', '').found.length >= 10);
  assert.ok(matchCheckedGrants(GRANTS, 'MacAuthor grants', '').found.filter((g) => /MacArthur/.test(g.funder)).length >= 3);
  assert.ok(matchCheckedGrants(GRANTS, 'free compute credits', 'India').found.length >= 20);
});

test('list data is complete and safe to publish', () => {
  for (const g of GRANTS) {
    for (const k of ['program', 'funder', 'focus', 'amount', 'rolling_or_deadline', 'eligibility', 'url'] as const) assert.ok(String(g[k]).trim(), `${g.program}: ${k}`);
    assert.match(g.url, /^https:\/\//, g.program);
    assert.match(g.date_checked, /^20\d{2}-\d{2}-\d{2}$/, g.program);
    assert.ok(['open', 'closed', 'unknown'].includes(g.status_open_closed_unknown.toLowerCase()), g.program);
    for (const t of g.topics ?? []) assert.ok(GRANT_TOPICS.some((x) => x.id === t), `${g.program}: ${t}`);
  }
});

import { daysLeftLabel } from './grants';
test('Nigeria filter: Tunisia-only and EU-only grants never surface as check-first', () => {
  const tunis = mk({ program: 'Tunis', where: ['Tunisia'], only: undefined, eligibility: 'Projects in Tunisia' });
  const eu = mk({ program: 'EU only', where: ['EU'], only: undefined, eligibility: 'Startups in the EU' });
  const unstated = mk({ program: 'Unstated', where: undefined, only: undefined, eligibility: 'Individuals', nigeria_eligible: 'unknown' });
  const africa = mk({ program: 'Africa', where: ['Africa'], only: undefined });
  assert.equal(countryStatus(tunis, 'Nigeria'), 'no');
  assert.equal(countryStatus(eu, 'Nigeria'), 'no');
  assert.equal(countryStatus(unstated, 'Nigeria'), 'check');
  assert.equal(countryStatus(africa, 'Nigeria'), 'yes');
  const f = { query: '', openOnly: false, country: 'Nigeria', fastOnly: false, minAmount: 0, trackedOnly: false };
  assert.deepEqual(filterGrants([tunis, eu, unstated, africa], f, new Set()).map((g) => g.program), ['Unstated', 'Africa']);
  // Real data: the Tunis embassy grant is out of the Nigeria list.
  const real = GRANTS.find((g) => /US Embassy Tunis/.test(g.program))!;
  assert.equal(countryStatus(real, 'Nigeria'), 'no');
  assert.ok(!filterGrants(GRANTS, f, new Set()).includes(real));
});
test('grammar: 1 day left, never 1 days left', () => {
  assert.equal(daysLeftLabel(1), '1 day left');
  assert.equal(daysLeftLabel(2), '2 days left');
  assert.equal(daysLeftLabel(-1), '1 day ago');
  assert.equal(daysLeftLabel(0), 'closes today');
  const g = mk({ status_open_closed_unknown: 'open', rolling_or_deadline: 'Deadline 23 Dec 2026' });
  assert.match(nextAction(g, today), /1 day left/);
  assert.doesNotMatch(nextAction(g, today), /1 days/);
});
