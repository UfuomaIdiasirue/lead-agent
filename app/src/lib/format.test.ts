import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDate, formatNumber, plural } from './format.ts';
test('format: plain dates and numbers, unknown never invented', () => {
  assert.equal(formatDate('2026-12-23T00:00:00Z').includes('2026'), true);
  assert.equal(formatDate(null), 'Date unknown');
  assert.equal(formatDate('not-a-date'), 'Date unknown');
  assert.equal(formatNumber(1234567), '1,234,567');
  assert.equal(plural(1, 'day'), '1 day');
  assert.equal(plural(2, 'day'), '2 days');
});
