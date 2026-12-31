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

import {
  PLAIN_STAGES, businessForLead, plainStage, stageCounts, validateDeal, EMPTY_DEAL,
} from './pipeline';
import type { Business } from './types';

test('plain stages keep exact database values, in order, with plain meaning and action', () => {
  assert.deepEqual(
    PLAIN_STAGES.map((s) => s.value),
    ['new', 'sent', 'replied', 'interested', 'customer', 'not_interested'],
  );
  for (const stage of PLAIN_STAGES) {
    assert.ok(stage.label.length > 3, stage.value);
    assert.ok(stage.meaning.length > 20, stage.value);
    assert.ok(stage.action.length > 20, stage.value);
    assert.ok(stage.suggestedNextStep.length > 10, stage.value);
    // No unexplained sales jargon in what the user reads.
    assert.doesNotMatch(
      `${stage.label} ${stage.meaning} ${stage.action}`,
      /\b(pipeline|weighted|forecast|ICP|cadence|sequence|conversion|deal stage)\b/i,
      stage.value,
    );
  }
  assert.match(plainStage('new').label, /not contacted/i);
  assert.match(plainStage('sent').label, /waiting for a reply/i);
  assert.match(plainStage('customer').label, /bought or started/i);
  assert.match(plainStage('not_interested').action, /do not keep chasing/i);
});

test('stage counts cover every stage including empty ones', () => {
  const counts = stageCounts([lead({ stage: 'new' }), lead({ id: '2', stage: 'new' }), lead({ id: '3', stage: 'customer' })]);
  assert.deepEqual(counts, { new: 2, sent: 0, replied: 0, interested: 0, customer: 1, not_interested: 0 });
});

test('businessForLead never guesses the wrong business', () => {
  const biz = (id: string): Business => ({
    id, workspace_id: 'w', name: id, website_url: null, description: null,
    icp: {}, keywords: [], competitors: [], created_at: '', updated_at: '',
  });
  const a = biz('a'); const b = biz('b');
  assert.equal(businessForLead({ business_id: 'b' }, [a, b])?.id, 'b');
  assert.equal(businessForLead({ business_id: 'missing' }, [a, b]), undefined);
  assert.equal(businessForLead({ business_id: null }, [a])?.id, 'a');
  assert.equal(businessForLead({ business_id: null }, [a, b]), undefined);
  assert.equal(businessForLead({ business_id: null }, []), undefined);
});

test('validateDeal explains problems in plain words and accepts a good next action', () => {
  assert.deepEqual(validateDeal({ ...EMPTY_DEAL, nextStep: 'Send follow-up', nextStepDate: '2026-12-30' }), []);
  assert.match(validateDeal({ ...EMPTY_DEAL, nextStepDate: '2026-12-30' }).join(' '), /did not write the next action/i);
  assert.match(validateDeal({ ...EMPTY_DEAL, probability: 140 }).join(' '), /between 0 and 100/i);
  assert.match(validateDeal({ ...EMPTY_DEAL, value: -5 }).join(' '), /cannot be below 0/i);
  assert.match(validateDeal({ ...EMPTY_DEAL, bookingLink: 'cal.com/me' }).join(' '), /https:\/\//i);
  assert.deepEqual(validateDeal({ ...EMPTY_DEAL, bookingLink: 'https://cal.com/me' }), []);
});

import { formatMoney, pipelineScore, preferredCurrency, showingFirstLabel } from './pipeline';
test('pipeline score is the one gated sales score everywhere', () => {
  const scored = pipelineScore(lead({ score: 87 }), []);
  assert.ok(scored.score < 87, 'stored score alone does not make a sales score');
  assert.match(scored.label, /gated|sales/i);
  const fallback = pipelineScore(lead({ score: null, classification: null, stage: 'new', metadata: {}, country: 'Nigeria', industry: null, website_url: null, domain: null }), []);
  assert.ok(fallback.score < 87);
  assert.match(fallback.label, /sales score/);
});
test('money shows currency and cap is stated plainly', () => {
  assert.equal(formatMoney(0, 'USD'), '$0 USD');
  assert.equal(formatMoney(1500, 'NGN'), '₦1,500 NGN');
  assert.equal(formatMoney(0, ''), '0 (currency not stated)');
  assert.equal(showingFirstLabel(300, 412), 'Showing first 300 of 412 people. Search by name to find someone outside this list.');
  assert.equal(preferredCurrency([], [lead({})]), 'USD');
});
