import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
   parseDeadline, daysLeft, filterGrants, sortGrants,
  amountUsd, grantKey, nextAction, countryMatches, grantStatus, grantStatusLabel, isOpen, type Grant,
} from './grants';
import { GRANTS } from './grantsData';

const base = GRANTS[0];
const mk = (p: Partial<Grant>): Grant => ({ ...base, ...p });
const today = new Date(Date.UTC(2026, 11, 22));

test('seed loaded', () => {
  assert.equal(GRANTS.length, 103);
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
    mk({ program: 'B', status_open_closed_unknown: 'closed', nigeria_eligible: 'no', tier: 'C', amount: 'unknown', decision_timeline: '3 months' }),
  ];
  const f = { query: '', openOnly: true, country: 'nigeria' as const, fastOnly: true, minAmount: 1000, trackedOnly: false };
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
    mk({ program: 'WW', nigeria_eligible: 'unknown', eligibility: 'Individuals worldwide' }),
    mk({ program: 'UNK', nigeria_eligible: 'unknown', eligibility: 'Individuals' }),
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
