import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseEmailList, craftListEmail, listSendProblem, seasonGreeting } from './listEmail';

test('parse bare, CSV, header, dedupe, invalid', () => {
  const raw = ['name,email,company,note', 'Ada, ada@acme.com, Acme, met at expo',
    'ada@acme.com', 'bob@beta.io, carol@gamma.co', 'not-an-email', 'Dan <dan@delta.com>'].join('\n');
  const p = parseEmailList(raw);
  assert.deepEqual(p.contacts.map((c) => c.email), ['ada@acme.com', 'bob@beta.io', 'carol@gamma.co', 'dan@delta.com']);
  assert.equal(p.contacts[0].name, 'Ada'); assert.equal(p.contacts[0].company, 'Acme');
  assert.equal(p.duplicates, 1); assert.deepEqual(p.invalid, ['not-an-email']);
});
test('30 emails parse', () => {
  const raw = Array.from({ length: 30 }, (_, i) => `user${i}@example${i}.com`).join('\n');
  assert.equal(parseEmailList(raw).contacts.length, 30);
});
test('craft personal sales/season with opt-out', () => {
  const c = { name: 'Ada Lovelace', email: 'ada@acme.com', company: 'Acme', note: '' };
  const sales = craftListEmail(c, { kind: 'sales', offer: 'We help teams cut support tickets.', businessName: 'BestieConnect', senderName: 'Ufuoma' });
  assert.match(sales.body, /Hi Ada,/); assert.match(sales.body, /no thanks/); assert.match(sales.subject, /BestieConnect/);
  const season = craftListEmail(c, { kind: 'season', offer: '', businessName: 'BestieConnect', senderName: 'Ufuoma', season: 'Merry Christmas' });
  assert.match(season.subject, /Merry Christmas/); assert.match(season.body, /Acme/);
  assert.equal(seasonGreeting(new Date('2026-12-24')), 'Merry Christmas');
});
test('consent + approve + offer required', () => {
  assert.ok(listSendProblem({ count: 3, consent: false, approved: true, offer: 'x', kind: 'sales' }));
  assert.ok(listSendProblem({ count: 3, consent: true, approved: false, offer: 'x', kind: 'sales' }));
  assert.equal(listSendProblem({ count: 3, consent: true, approved: true, offer: 'x', kind: 'sales' }), null);
});
