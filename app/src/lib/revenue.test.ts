import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_REVENUE, affiliateTotals, checkoutLinks, dailyRevenue, experimentWinner,
  hotLeads, offerSummary, REVENUE_LEVERS, priceLadder, readRevenue, revenueMath,
} from './revenue';
import { formatDateForCountry, formatMoney } from './format';
import type { Lead } from './types';

const lead = (patch: Partial<Lead>): Lead => ({
  id: '1', workspace_id: 'w', business_id: null, kind: 'person', name: 'Lead',
  website_url: null, domain: null, country: null, industry: null,
  classification: null, stage: 'new', score: 50, score_breakdown: {},
  dedup_key: null, metadata: {}, source_keys: [],
  first_seen_at: '2026-12-23T00:00:00Z', last_seen_at: '2026-12-23T00:00:00Z',
  created_at: '2026-12-23T00:00:00Z', updated_at: '2026-12-23T00:00:00Z', ...patch,
});

test('500/day math: price drives sales, funnel drives outreach', () => {
  const m = revenueMath(500, 100, 10, 25);
  assert.equal(m.salesPerDay, 5);
  assert.equal(m.conversationsPerDay, 20);
  assert.equal(m.outreachPerDay, 200);
  assert.equal(m.pipelineValueNeeded, 2000);
  assert.equal(m.monthlyTarget, 15000);
  assert.equal(revenueMath(500, 500, 0, 0).salesPerDay, 1);
  assert.equal(revenueMath(500, 0, 10, 10).salesPerDay, null);
});

test('price ladder arithmetic', () => {
  assert.deepEqual(priceLadder(500).map((r) => r.salesPerDay), [20, 10, 5, 2, 1]);
});

test('daily revenue vs target, user can change target', () => {
  const now = new Date('2026-12-23T12:00:00Z');
  const log = [
    { id: 'a', date: '2026-12-23', amount: 250, source: 'Paystack', note: '' },
    { id: 'b', date: '2026-12-22', amount: 500, source: 'Partner', note: '' },
  ];
  const d = dailyRevenue(log, 500, now);
  assert.equal(d.today, 250); assert.equal(d.todayPct, 50); assert.equal(d.gapToday, 250);
  assert.equal(d.bestDay?.amount, 500);
  assert.equal(dailyRevenue(log, 250, now).todayPct, 100);
});

test('hot leads rank interested+recent+fit first, exclude customers', () => {
  const now = new Date('2026-12-23T12:00:00Z');
  const hot = hotLeads([
    lead({ id: 'cold', stage: 'new', score: 30, last_seen_at: '2026-09-01T00:00:00Z' }),
    lead({ id: 'hot', stage: 'interested', score: 90 }),
    lead({ id: 'done', stage: 'customer', score: 99 }),
  ], now);
  assert.equal(hot[0].lead.id, 'hot');
  assert.ok(!hot.some((h) => h.lead.id === 'done'));
});

test('offer/checkout validation and summary, no invented price', () => {
  const offer = { ...EMPTY_REVENUE.offer, product: 'Pro', price: 100, currency: 'USD', checkoutPaystack: 'https://paystack.com/pay/x', checkoutStripe: 'http://bad' };
  const links = checkoutLinks(offer);
  assert.equal(links.find((l) => l.provider === 'Paystack')?.valid, true);
  assert.equal(links.find((l) => l.provider === 'Stripe')?.valid, false);
  assert.match(offerSummary(offer, 'Lead Agent'), /Pay via Paystack/);
  assert.match(offerSummary(EMPTY_REVENUE.offer, 'X'), /you set this/);
});

test('experiment winner needs sample; affiliates owed', () => {
  assert.match(experimentWinner({ label: 'A', price: 50, visitors: 10, sales: 5 }, { label: 'B', price: 100, visitors: 10, sales: 1 }), /Too early/);
  assert.match(experimentWinner({ label: 'A', price: 50, visitors: 100, sales: 10 }, { label: 'B', price: 100, visitors: 100, sales: 8 }), /Variant B/);
  const t = affiliateTotals([{ id: '1', name: 'P', link: '', commissionPct: 20, sales: 5, revenue: 500, paid: 40 }]);
  assert.equal(t.owed, 60);
});

test('readRevenue defaults blank target, blank offer', () => {
  const r = readRevenue(null);
  assert.equal(r.dailyTarget, 0);
  assert.equal(r.offer.price, 0);
  assert.equal(readRevenue({ revenue: { dailyTarget: 1000 } }).dailyTarget, 1000);
});

test('revenue money and dates follow the workspace country; target stays user-set', () => {
  assert.equal(formatMoney(15000, 'Nigeria'), '₦15,000');
  assert.equal(formatDateForCountry('2026-12-31', 'Nigeria'), '31 Dec 2026');
  assert.equal(readRevenue(null).dailyTarget, 0);
  assert.ok(!REVENUE_LEVERS.join(' ').includes('$'));
});
