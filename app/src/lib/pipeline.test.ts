import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forecast, crmCsv, sequencePlan, abVariants, campaignStats, icpFit, isOverdue } from './pipeline';
import type { Lead } from './types';
const lead = (p: Partial<Lead>): Lead => ({
  id: '1', workspace_id: 'w', business_id: null, kind: 'organisation', name: 'Acme',
  website_url: 'https://acme.example', domain: 'acme.example', country: 'Nigeria', industry: 'SaaS',
  classification: 'active_buyer', stage: 'interested', score: 80, score_breakdown: {},
  dedup_key: null, metadata: { deal: { value: 1000, currency: 'USD', probability: 50, closeDate: '', owner: 'U', nextStep: 'Call', nextStepDate: '2020-01-01', bookingLink: '', campaign: 'Launch' } },
  source_keys: ['hn'], first_seen_at: '', last_seen_at: '', created_at: '', updated_at: '', ...p,
});
test('weighted forecast + overdue', () => {
  const f = forecast([lead({}), lead({ id: '2', stage: 'customer' })]);
  assert.equal(f.weighted, 500); assert.equal(f.wonValue, 1000); assert.equal(f.overdueNextSteps, 1);
  assert.equal(isOverdue(lead({})), true);
});
test('sequence approve-before-send + A/B', () => {
  assert.ok(sequencePlan('Acme').every((s) => s.requiresApproval));
  assert.match(abVariants('Hello there').b, /Quick idea/);
});
test('crm csv + campaign stats + icp', () => {
  assert.match(crmCsv([lead({})]), /Weighted value/);
  assert.equal(campaignStats([lead({ stage: 'customer' })])[0].conversionPct, 100);
  assert.ok(icpFit(lead({}), ['acme']).score >= 80);
});
