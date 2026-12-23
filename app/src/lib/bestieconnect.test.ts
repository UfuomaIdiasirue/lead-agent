import { test } from 'node:test'; import assert from 'node:assert';
import { validateLink, idempotencyKey, leadToTask, dedupeSync, wellbeingAggregate, stripForbidden, readBcLink, COHORT_MIN } from './bestieconnect.ts';
test('link validation requires consent+scope', () => {
  assert.ok(validateLink({ companyName: '', companyId: '', siteUrl: 'http://x', scopes: [], consentBy: '', consentAt: '' }).length >= 4);
  assert.equal(validateLink({ companyName: 'BC', companyId: 'c1', siteUrl: 'https://example.com', scopes: ['leads_to_tasks'], consentBy: 'Owner', consentAt: '2026-12-23T00:00:00Z' }).length, 0);
});
test('idempotency stable + dedupe', () => {
  const a = leadToTask('w1', { id: 'lead12345', name: 'Acme', stage: 'new', score: 80 });
  const b = leadToTask('w1', { id: 'lead12345', name: 'Acme', stage: 'new', score: 80 });
  assert.equal(a.idempotency_key, b.idempotency_key);
  assert.equal(dedupeSync([a, b]).length, 1);
  assert.notEqual(idempotencyKey('w1', 'lead', 'x', 'v1'), idempotencyKey('w1', 'lead', 'x', 'v2'));
});
test('wellbeing aggregate cohort guard', () => {
  assert.equal(wellbeingAggregate(COHORT_MIN - 1, 3), null);
  assert.deepEqual(wellbeingAggregate(12, 3.5), { cohortSize: 12, value: 3.5 });
});
test('forbidden wellbeing fields stripped', () => {
  const out = stripForbidden({ title: 'x', mood_score: 2, vent_text: 'secret', keep: 1 });
  assert.deepEqual(Object.keys(out).sort(), ['keep', 'title']);
});
test('readBcLink filters unknown scopes', () => {
  assert.deepEqual(readBcLink({ bestieconnect: { scopes: ['leads_to_tasks', 'bogus'] } }).scopes, ['leads_to_tasks']);
  assert.equal(readBcLink(null).companyName, '');
});
