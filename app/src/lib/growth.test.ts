import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  LAUNCH_CHANNELS, dailyActions, funnelCounts, growthProgress, launchChecklist,
  nextBestActions, parseDevHuntSitemap, postDrafts, readGrowth, sourceRoi,
  type GrowthState,
} from './growth';
import type { Lead } from './types';

const lead = (patch: Partial<Lead>): Lead => ({
  id: 'l1', workspace_id: 'w', business_id: null, kind: 'person', name: 'A',
  website_url: null, domain: null, country: null, industry: null,
  classification: null, stage: 'new', score: 50, score_breakdown: {},
  dedup_key: null, metadata: {}, source_keys: ['devhunt'],
  first_seen_at: '', last_seen_at: '', created_at: '', updated_at: '', ...patch,
});
const state: GrowthState = {
  target: { users: 100, companies: 10, revenue: 1000, currency: 'USD', deadline: '2027-01-22', manualUsers: 10, manualCompanies: 1, manualRevenue: 100 },
  campaigns: [],
};
const now = new Date('2026-12-23T12:00:00');

test('progress: manual + recorded conversions, gap and pace', () => {
  const leads = [
    lead({ stage: 'customer', metadata: { conversion: { type: 'user', value: 50, currency: 'USD', at: '' } } }),
    lead({ id: 'l2', stage: 'customer', metadata: { conversion: { type: 'company', value: 150, currency: 'USD', at: '' } } }),
  ];
  const p = growthProgress(state, leads, now);
  assert.equal(p.users, 11); assert.equal(p.companies, 2); assert.equal(p.revenue, 300);
  assert.equal(p.userGap, 89); assert.equal(p.daysLeft, 31);
  assert.ok((p.usersPerDay ?? 0) > 2.8 && (p.usersPerDay ?? 0) < 3.0);
  assert.equal(p.pctRevenue, 30);
});

test('readGrowth defaults and round-trips', () => {
  assert.equal(readGrowth(null).target.users, 0);
  assert.equal(readGrowth({ growth: state }).target.users, 100);
});

test('funnel + source ROI', () => {
  const leads = [
    lead({ stage: 'interested' }),
    lead({ id: 'l2', stage: 'customer', source_keys: ['hn_algolia'], metadata: { conversion: { type: 'user', value: 20, currency: 'USD', at: '' } } }),
  ];
  assert.equal(funnelCounts(leads).find((f) => f.stage === 'interested')?.count, 1);
  const roi = sourceRoi(leads);
  assert.equal(roi[0].source, 'Hacker News'); assert.equal(roi[0].revenue, 20);
});

test('launch channels honest + checklist + drafts no auto-post language', () => {
  const dh = LAUNCH_CHANNELS.find((c) => c.key === 'devhunt');
  assert.equal(dh?.status, 'live-search');
  assert.match(dh?.note ?? '', /manual/i);
  assert.ok(launchChecklist('devhunt').some((i) => i.id === 'devhunt-week'));
  const drafts = postDrafts({ name: 'Staycai', description: 'rest stop for agents', website_url: 'https://staycai.lifestyle', keywords: ['mcp'] });
  assert.ok(drafts.length >= 4);
  assert.match(drafts[0].body, /Staycai/);
});

test('next best actions prioritise closing interested leads + target pace', () => {
  const leads = [lead({ stage: 'interested' })];
  const acts = nextBestActions({
    progress: growthProgress(state, leads, now), funnel: funnelCounts(leads),
    roi: sourceRoi(leads), closingSoon: [{ label: 'Grant X', days: 3 }],
    dueSearches: 1, hasTarget: true, hasBusiness: true,
  });
  assert.match(acts[0].title, /Close 1 interested/);
  assert.ok(acts.some((a) => /Grant X closes in 3/.test(a.title)));
  assert.ok(dailyActions(growthProgress(state, leads, now), funnelCounts(leads)).length >= 5);
});

test('parse DevHunt sitemap', () => {
  const xml = '<urlset><url><loc>https://devhunt.org/tool/mcp-guard</loc><lastmod>2026-12-01T00:00:00Z</lastmod></url>' +
    '<url><loc>https://devhunt.org/tool/other</loc></url></urlset>';
  const tools = parseDevHuntSitemap(xml);
  assert.equal(tools.length, 2);
  assert.equal(tools[0].slug, 'mcp-guard');
  assert.equal(tools[1].lastmod, null);
});

test('no preset target: blank defaults, no pace/gap claim until user sets', () => {
  const empty = readGrowth(null);
  assert.deepEqual(
    [empty.target.users, empty.target.companies, empty.target.revenue, empty.target.currency, empty.target.deadline],
    [0, 0, 0, '', ''],
  );
  const withDeadlineOnly = { ...empty, target: { ...empty.target, deadline: '2027-01-22' } };
  const p = growthProgress(withDeadlineOnly, [], now);
  assert.equal(p.usersPerDay, null);
  assert.equal(p.companiesPerWeek, null);
  assert.equal(p.revenuePerWeek, null);
  assert.ok(!dailyActions(p, funnelCounts([])).some((a) => /Pace check/.test(a)));
});
