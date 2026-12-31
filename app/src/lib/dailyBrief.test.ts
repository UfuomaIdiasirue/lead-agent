import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDailyBrief } from './dailyBrief';
import { salesTemplates, TEMPLATE_CATEGORIES } from './salesTemplates';
import type { Lead } from './types';

const lead = (p: Partial<Lead>): Lead => ({
  id: '1', workspace_id: 'w', business_id: null, kind: 'organisation', name: 'Acme',
  website_url: 'https://acme.example', domain: 'acme.example', country: null, industry: null,
  classification: 'active_buyer', stage: 'new', score: 90, score_breakdown: {}, dedup_key: null,
  metadata: { title: 'looking for a provider, budget ready' }, source_keys: [],
  first_seen_at: '2026-12-23T00:00:00Z', last_seen_at: '2026-12-23T00:00:00Z',
  created_at: '2026-12-23T00:00:00Z', updated_at: '2026-12-23T00:00:00Z', ...p,
});

test('daily brief: hot leads, predictions, deadlines, checklist, copy', () => {
  const brief = buildDailyBrief({
    leads: [lead({}), lead({ id: '2', name: 'Cold Co', classification: null, score: 10, metadata: {} }),
      lead({ id: '3', name: 'Grant X', classification: 'grant' })],
    signals: [{ title: 'Market growth and hiring demand rises', source: 'HN', date: '2026-12-23', url: 'https://x.example', area: 'Sales' }],
    topic: 'SaaS', dueSearches: 2, today: new Date('2026-12-24T08:00:00Z'),
    deadlines: [
      { label: 'Later grant', days: 20, href: '/grants', kind: 'Grant' },
      { label: 'Soon accelerator', days: 3, href: '/opportunities', kind: 'Accelerator' },
      { label: 'Past', days: -1, href: '/grants', kind: 'Grant' },
    ],
  });
  assert.equal(brief.hot[0].name, 'Acme');
  assert.ok(!brief.hot.some((h) => h.name === 'Grant X'));
  assert.equal(brief.deadlines[0].label, 'Soon accelerator');
  assert.equal(brief.deadlines.length, 2);
  assert.ok(brief.prediction.topAreas.length >= 1);
  assert.ok(brief.checklist.some((c) => c.includes('Approve every message')));
  assert.ok(brief.copyText.includes('Daily brief — 24 Dec 2026'));
  assert.ok(brief.copyText.includes('Not financial advice'));
});

test('daily brief empty state is honest', () => {
  const brief = buildDailyBrief({ leads: [], signals: [], deadlines: [], today: new Date('2026-12-24T08:00:00Z') });
  assert.ok(brief.headline.includes('Run a search'));
  assert.ok(brief.copyText.includes('None yet'));
});

test('sales templates: categories, true-claims, opt-out', () => {
  const all = salesTemplates({ business: 'Lead Agent', client: 'Ada', problem: 'finding customers', solution: 'hot-lead search', proof: '', price: '$50', nextStep: 'Reply yes.', website: '', audience: '' });
  assert.ok(all.length >= 15);
  for (const c of TEMPLATE_CATEGORIES.slice(1)) assert.ok(all.some((t) => t.category === c), c);
  assert.ok(all.filter((t) => t.body.includes('Ada')).length >= 10);
  assert.ok(all.some((t) => t.body.includes('STOP')));
  assert.ok(all.some((t) => t.body.includes('I will not invent proof')));
  assert.ok(!all.some((t) => /guarantee/i.test(t.body)));
});
