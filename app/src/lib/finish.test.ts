import test from 'node:test'; import assert from 'node:assert/strict';
import { classifyReply, socialComposeLinks, refreshDue, freshAngles } from './finish.ts';
test('reply kinds', () => {
  assert.equal(classifyReply('Re: hi', 'Interested, send pricing'), 'interested');
  assert.equal(classifyReply('STOP'), 'opt_out');
  assert.equal(classifyReply('Undeliverable'), 'bounce');
  assert.equal(classifyReply('Out of office'), 'auto_reply');
  assert.equal(classifyReply('Re: hi', 'Not interested'), 'not_interested');
});
test('social composers encode text', () => {
  const l = socialComposeLinks('Hello world & more', 'https://example.com');
  assert.equal(l.length, 8); assert.ok(l[0].href.includes('Hello%20world'));
});
test('daily refresh + fresh angles', () => {
  assert.equal(refreshDue(null), true);
  assert.equal(refreshDue(new Date().toISOString()), false);
  assert.deepEqual(freshAngles(' grants  nigeria ', 2026)[0], 'grants nigeria 2026');
});
