import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approachPlan } from './approach';
import type { Business, Evidence, Lead } from './types';

const lead = (patch: Partial<Lead> = {}): Lead => ({
  id: 'l1', workspace_id: 'w', business_id: null, kind: 'person',
  name: '**Ada** #founder', website_url: 'https://example.org/post',
  domain: null, country: 'Nigeria', industry: null,
  classification: 'high_intent', stage: 'new', score: 80,
  score_breakdown: { reasons: ['Asking for help now'] },
  dedup_key: null, metadata: { author: 'Ada', title: 'Looking for tools' },
  source_keys: ['bluesky'], first_seen_at: '', last_seen_at: '',
  created_at: '', updated_at: '', ...patch,
});
const ev = (quote: string): Evidence[] => [{
  id: 'e1', workspace_id: 'w', lead_id: 'l1', search_run_id: null,
  source_key: 'bluesky', url: 'https://example.org/post', quote,
  signal_type: null, published_at: null, created_at: '',
} as Evidence];
const biz = {
  id: 'b', workspace_id: 'w', name: 'BestieConnect', website_url: null,
  description: 'Team wellbeing tools', keywords: ['staff wellbeing'],
  competitors: [], icp: { pains: 'burnout' }, created_at: '', updated_at: '',
} as Business;

test('approach plan: who, why, angle, steps, draft — no raw symbols', () => {
  const plan = approachPlan(lead(), ev('We need **wellbeing** tools #hr'), biz, 'Ufuoma');
  assert.match(plan.who, /Person/);
  assert.match(plan.angle, /BestieConnect/);
  assert.ok(plan.steps.length >= 4);
  assert.match(plan.draft, /Ufuoma/);
  assert.ok(!/[*#]/.test(plan.draft + plan.angle + plan.who));
  assert.match(plan.authorNote ?? '', /Ada/);
});

test('contacts only when publicly stated, never guessed', () => {
  const none = approachPlan(lead(), ev('Looking for help please'), biz);
  assert.ok(!none.contacts.some((c) => c.label.startsWith('Email')));
  assert.match(none.contactNote, /none guessed/i);
  const stated = approachPlan(lead(), ev('Reach me at ada@company.com or https://x.com/ada'), biz);
  assert.ok(stated.contacts.some((c) => c.value === 'ada@company.com'));
  assert.ok(stated.contacts.some((c) => c.value.includes('x.com/ada')));
});
