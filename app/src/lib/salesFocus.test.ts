import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leadCategory, salesView, categoryCounts } from './salesFocus';
import { extractFeatures, suggestFeatures, diffSnapshots, normaliseUrl } from './featureIdeas';
import type { Lead } from './types';

const lead = (p: Partial<Lead>): Lead => ({
  id: '1', workspace_id: 'w', business_id: null, kind: 'person', name: 'Ada',
  website_url: null, domain: null, country: null, industry: null,
  classification: null, stage: 'new', score: 50, score_breakdown: {},
  dedup_key: null, metadata: {}, source_keys: [], first_seen_at: '', last_seen_at: '',
  created_at: '', updated_at: '', ...p,
});

test('categories: sales, company, individual, competitor, news', () => {
  assert.equal(leadCategory(lead({ classification: 'active_buyer' })), 'sales');
  assert.equal(leadCategory(lead({ kind: 'organisation', name: 'Acme Ltd' })), 'company');
  assert.equal(leadCategory(lead({})), 'individual');
  assert.equal(leadCategory(lead({ metadata: { competitor_review: true } })), 'competitor');
  assert.equal(leadCategory(lead({ kind: 'opportunity', name: 'Acme launched new feature' })), 'news');
});

test('sales view: hot company buyer with website, money angle and next action', () => {
  const v = salesView(
    lead({ kind: 'organisation', classification: 'active_buyer', score: 80, website_url: 'https://acme.example' }),
    [{ id: 'e', workspace_id: 'w', lead_id: '1', search_run_id: null, source_key: 'exa', url: 'https://x', quote: 'looking for a tool, budget ready', signal_type: null, published_at: new Date().toISOString(), retrieved_at: '' }],
    'wellbeing tool');
  assert.equal(v.heat, 'Hot');
  assert.match(v.moneyAngle, /wellbeing tool/);
  assert.match(v.nextAction, /today/i);
  assert.equal(categoryCounts([v]).sales, 1);
});

test('feature ideas: add what competitors have, diff daily watch', () => {
  const own = extractFeatures('Mine', 'https://mine.example', 'Welcome. Our dashboard shows reports and analytics for teams.');
  const rival = extractFeatures('Rival', 'https://rival.example', 'Pricing plans $10/month. Start free trial. Book a demo. Integrations with Slack. Dashboard analytics.');
  const ideas = suggestFeatures(own, [rival]);
  assert.ok(ideas.some((i) => i.action === 'add' && i.feature === 'pricing' && i.whoHasIt.includes('Rival')));
  assert.ok(ideas.some((i) => i.action === 'improve' && i.feature === 'analytics'));
  const later = extractFeatures('Rival', 'https://rival.example', 'Pricing plans. Mobile app on iOS app store. Dashboard analytics.');
  const changes = diffSnapshots([rival], [later]);
  assert.equal(changes.length, 1);
  assert.ok(changes[0].added.includes('Mobile app'));
  assert.ok(changes[0].removed.includes('Free trial / free plan'));
  assert.equal(normaliseUrl('rival.example'), 'https://rival.example/');
  assert.equal(normaliseUrl('not a url'), null);
});

test('routing: grants/investors/jobs/news never sales', () => {
  assert.equal(leadCategory(lead({ classification: 'grant', name: 'Grant looking for applicants budget' })), 'grants');
  assert.equal(leadCategory(lead({ classification: 'active_buyer' }), [], 'grants'), 'grants');
  assert.equal(leadCategory(lead({ metadata: { search_mode: 'embassy_grants' } })), 'grants');
  assert.equal(leadCategory(lead({ classification: 'investor' })), 'investors');
  assert.equal(leadCategory(lead({}), [], 'jobs'), 'jobs');
  assert.equal(leadCategory(lead({}), [], 'signals'), 'news');
  assert.equal(leadCategory(lead({ kind: 'organisation' }), [], 'partners'), 'company');
  assert.equal(leadCategory(lead({}), [], 'users'), 'individual');
  assert.equal(categoryCounts([salesView(lead({ classification: 'grant' }))]).grants, 1);
});
