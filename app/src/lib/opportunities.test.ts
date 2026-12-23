import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
   filterOpps, sortOpps, closingSoonOpps, buildCalendar,
  oppKey, oppExportRows, type Opportunity,
} from './opportunities';
import { OPPORTUNITIES } from './opportunitiesData';
import type { Grant } from './grants';

const base = { tab: 'all' as const, query: '', country: 'all' as const, stage: '', focus: '', openOnly: false, trackedOnly: false };
const mk = (p: Partial<Opportunity>): Opportunity => ({
  kind: 'investor', name: 'X', org: 'Y', focus: 'AI', stage: 'pre-seed', amount: 'unknown',
  deadline: 'Rolling', eligibility: 'worldwide', country: 'worldwide', status: 'open',
  fit: 3, fit_notes: '', url: 'https://example.com', date_checked: '2026-12-23', ...p,
});

test('seed loads 60-100 with both kinds, checked date, urls', () => {
  assert.ok(OPPORTUNITIES.length >= 60 && OPPORTUNITIES.length <= 110, String(OPPORTUNITIES.length));
  assert.ok(OPPORTUNITIES.some((o) => o.kind === 'investor'));
  assert.ok(OPPORTUNITIES.some((o) => o.kind === 'accelerator'));
  for (const o of OPPORTUNITIES) {
    assert.match(o.url, /^https?:\/\//); assert.equal(o.date_checked, '2026-12-23');
    assert.ok(o.fit >= 1 && o.fit <= 5);
  }
  assert.equal(new Set(OPPORTUNITIES.map(oppKey)).size, OPPORTUNITIES.length);
});
test('all-countries default includes nigeria/worldwide/unknown', () => {
  const list = [mk({ name: 'A', country: 'nigeria' }), mk({ name: 'B', country: 'worldwide' }), mk({ name: 'C', country: 'unknown' })];
  assert.equal(filterOpps(list, base, new Set()).length, 3);
  assert.equal(filterOpps(list, { ...base, country: 'nigeria' }, new Set()).length, 1);
});
test('tab/stage/focus/open filters', () => {
  const list = [mk({ name: 'A' }), mk({ name: 'B', kind: 'accelerator', stage: 'seed', focus: 'wellbeing', status: 'unknown' })];
  assert.equal(filterOpps(list, { ...base, tab: 'accelerator' }, new Set()).length, 1);
  assert.equal(filterOpps(list, { ...base, openOnly: true }, new Set()).length, 1);
  assert.equal(filterOpps(list, { ...base, focus: 'wellbeing' }, new Set()).length, 1);
});
test('deadline sort + closing soon', () => {
  const today = new Date(Date.UTC(2026, 11, 23));
  const list = [mk({ name: 'Roll' }), mk({ name: 'Soon', deadline: '10 Jan 2027' }), mk({ name: 'Later', deadline: '1 Mar 2027' })];
  assert.deepEqual(sortOpps(list, 'deadline', today).map((o) => o.name), ['Soon', 'Later', 'Roll']);
  assert.deepEqual(closingSoonOpps(list, 30, today).map((o) => o.name), ['Soon']);
});
test('calendar merges grants + opportunities by month, tracked flagged', () => {
  const today = new Date(Date.UTC(2026, 11, 23));
  const opp = mk({ name: 'Acc', kind: 'accelerator', deadline: '15 Jan 2027' });
  const grant = { program: 'G', funder: 'F', rolling_or_deadline: '31 Dec 2026', amount: '$1k',
    url: 'https://example.com/g', status_open_closed_unknown: 'open' } as Grant;
  const cal = buildCalendar([opp], new Set([oppKey(opp)]), [grant], new Set(), today);
  assert.equal(cal.length, 2);
  assert.equal(cal[0].items[0].kind, 'grant');
  assert.equal(cal[1].items[0].tracked, true);
});
test('export rows carry tracked flag', () => {
  const o = mk({});
  assert.equal(oppExportRows([o], new Set([oppKey(o)]))[0].tracked, 'yes');
});

test('scholarship and embassy grant tabs have checked entries', () => {
  assert.ok(OPPORTUNITIES.filter((o) => o.kind === 'scholarship').length >= 6);
  assert.ok(OPPORTUNITIES.filter((o) => o.kind === 'embassy_grant').length >= 5);
  assert.equal(filterOpps(OPPORTUNITIES, { ...base, tab: 'scholarship' }, new Set()).every((o) => o.kind === 'scholarship'), true);
  assert.ok(OPPORTUNITIES.some((o) => /MEXT/.test(o.name) && o.deadline.includes('14 Jan 2027')));
});
