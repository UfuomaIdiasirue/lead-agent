import assert from 'node:assert/strict';
import test from 'node:test';
import { currencyForCountry, formatDate, formatDateForCountry, formatMoney, formatNumber, plainLabel, plural } from './format.ts';
test('format: plain dates and numbers, unknown never invented', () => {
  assert.equal(formatDate('2026-12-23T00:00:00Z').includes('2026'), true);
  assert.equal(formatDate(null), 'Date unknown');
  assert.equal(formatDate('not-a-date'), 'Date unknown');
  assert.equal(formatNumber(1234567), '1,234,567');
  assert.equal(plural(1, 'day'), '1 day');
  assert.equal(plural(2, 'day'), '2 days');
});

test('plural grammar: 1 search / 1 person, never 1 searches', () => {
  assert.equal(plural(1, 'search', 'searches'), '1 search');
  assert.equal(plural(2, 'search', 'searches'), '2 searches');
  assert.equal(plural(0, 'search', 'searches'), '0 searches');
  assert.equal(plural(1, 'person', 'people'), '1 person');
  assert.equal(plural(3, 'person', 'people'), '3 people');
  assert.equal(plural(1, 'business', 'businesses'), '1 business');
});
test('plain labels: raw codes become plain words', () => {
  assert.equal(plainLabel('embassy_grant'), 'Embassy grant');
  assert.equal(plainLabel('embassy_grants'), 'Embassy grants');
  assert.equal(plainLabel('nextStep'), 'Next step');
  assert.equal(plainLabel('behind_scenes'), 'Behind scenes');
  assert.equal(plainLabel(null), '');
});
test('country currency and dates: Nigeria is NGN and en-NG, not dollars', () => {
  assert.equal(currencyForCountry('Nigeria'), 'NGN');
  assert.equal(currencyForCountry('NG'), 'NGN');
  assert.equal(currencyForCountry('Nigeria, Ghana'), 'NGN');
  assert.equal(formatMoney(5000, 'Nigeria'), '₦5,000');
  assert.ok(!formatMoney(5000, 'Nigeria').includes('$'));
  assert.equal(formatMoney(5000, 'United States'), '$5,000');
  assert.equal(formatDateForCountry('2026-12-31', 'Nigeria'), '31 Dec 2026');
  assert.equal(formatDateForCountry('not-a-date', 'Nigeria'), 'Date unknown');
  assert.equal(formatMoney(5000, ''), '5,000');
});
