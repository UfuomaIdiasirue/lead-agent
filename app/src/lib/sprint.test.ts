import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sprintPlan, freelanceQueries, signalQueries, sortFollowUps, replyRate,
  publishableProof, caseStudyText, dailyTop10,
} from './sprint';
import type { Lead } from './types';

test('sprint has 7 days with tasks and search angles, no guarantee language', () => {
  const plan = sprintPlan('BestieConnect', 'staff wellbeing');
  assert.equal(plan.length, 7);
  assert.ok(plan.every((d) => d.tasks.length >= 3 && d.searchGoal.includes('staff wellbeing')));
  assert.ok(!JSON.stringify(plan).toLowerCase().includes('guarantee sales'));
});

test('freelance queries cover all five platforms, public site search only', () => {
  const q = freelanceQueries('wordpress support');
  assert.equal(q.length, 5);
  for (const domain of ['upwork.com', 'fiverr.com', 'contra.com', 'toptal.com', 'freelancer.com']) {
    assert.ok(q.some((x) => x.query.includes(`site:${domain}`)), domain);
  }
});

test('signal queries cover hiring, funding, new website, bad reviews', () => {
  const q = signalQueries('hr tools');
  assert.deepEqual(q.map((x) => x.signal), [
    'Hiring now', 'Just raised funding', 'New website / launch', 'Bad reviews of competitors',
  ]);
});

test('follow-ups due first; reply rate counts replies and closes', () => {
  const list = sortFollowUps([
    { id: '1', name: 'A', channel: 'email', contactedAt: '2026-12-20', dueAt: '2026-12-27', status: 'waiting', note: '' },
    { id: '2', name: 'B', channel: 'email', contactedAt: '2026-12-18', dueAt: '2026-12-21', status: 'waiting', note: '' },
    { id: '3', name: 'C', channel: 'dm', contactedAt: '2026-12-18', dueAt: '2026-12-21', status: 'replied', note: '' },
  ], new Date('2026-12-23'));
  assert.equal(list[0].id, '2');
  assert.equal(list[0].due, true);
  assert.deepEqual(replyRate(list), { contacted: 3, replied: 1, pct: 33 });
});

test('proof publishes only with permission; case study says so', () => {
  const items = [
    { id: '1', kind: 'testimonial' as const, name: 'Ada', quote: 'Great help', result: 'Saved 5 hrs/week', permission: true, at: '2026-12-23' },
    { id: '2', kind: 'testimonial' as const, name: 'Ben', quote: 'Nice', result: '', permission: false, at: '2026-12-23' },
  ];
  assert.equal(publishableProof(items).length, 1);
  assert.ok(caseStudyText(items[0], 'BestieConnect').includes('Shared with permission'));
  assert.ok(caseStudyText(items[1], 'BestieConnect').includes('get permission first'));
});

test('daily top 10 caps at 10 and skips customers/do-not-contact', () => {
  const mk = (i: number, stage: string): Lead => ({
    id: String(i), workspace_id: 'w', business_id: null, kind: 'person', name: `Lead ${i}`,
    website_url: null, domain: null, country: null, industry: null, classification: 'high_intent', score: 80,
    score_breakdown: {}, stage: stage as Lead['stage'], source_keys: [], dedup_key: null,
    metadata: {}, first_seen_at: '2026-12-23', last_seen_at: '2026-12-23',
    created_at: '2026-12-23', updated_at: '2026-12-23',
  });
  const leads = [...Array.from({ length: 12 }, (_, i) => mk(i, 'new')), mk(99, 'customer')];
  assert.equal(dailyTop10(leads, new Date('2026-12-23')).length, 10);
});
