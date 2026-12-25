import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leadTaskPayload, leadForBc, countsByLead, isOverdue, type BcTask } from './bestieTasks.ts';

const lead = { id: 'lead-1', name: 'Acme', website_url: 'https://acme.example', stage: 'qualified', score: 80, country: null, classification: 'buyer', industry: 'retail' };

test('lead task payload: assignee, link back, no wellbeing fields, same attempt = same key', () => {
  const p = leadTaskPayload('ws1', lead, { attempt: 'a1', assigneeId: 7, due: '2027-01-05', priority: 'high', origin: 'https://app.example/' });
  assert.equal(p.assignee_id, 7);
  assert.equal(p.url, 'https://app.example/leads?lead=lead-1');
  assert.ok(!JSON.stringify(p).toLowerCase().includes('mood'));
  const again = leadTaskPayload('ws1', lead, { attempt: 'a1', assigneeId: 7, due: '2027-01-05', priority: 'high', origin: 'https://app.example' });
  assert.equal(p.idempotency_key, again.idempotency_key);
  const other = leadTaskPayload('ws1', lead, { attempt: 'a2', assigneeId: 7, due: '', priority: 'normal', origin: 'https://app.example' });
  assert.notEqual(p.idempotency_key, other.idempotency_key);
  assert.equal(other.due_date, null);
});

test('lead sent to BestieConnect has business fields only', () => {
  const l = leadForBc(lead, 'https://app.example');
  assert.deepEqual(Object.keys(l).sort(), ['country', 'entity_id', 'name', 'score', 'stage', 'summary', 'url', 'website']);
  assert.equal(l.summary, 'buyer, retail');
});

const t = (p: Partial<BcTask>): BcTask => ({ task_id: 1, title: 'x', status: 'todo', bc_status: 'active', due_date: null, priority: 'medium', weight: 'medium',
  assignee: null, completed_at: null, updated_at: null, entity_id: 'lead-1', entity_name: 'Acme', idempotency_key: 'k', source: 'lead-agent', ...p });

test('counts per lead and overdue', () => {
  const c = countsByLead([t({}), t({ status: 'done' }), t({ status: 'blocked' }), t({ entity_id: null })]);
  assert.deepEqual(c['lead-1'], { open: 1, done: 1, blocked: 1 });
  const now = new Date('2026-12-25T10:00:00');
  assert.equal(isOverdue(t({ due_date: '2026-12-24' }), now), true);
  assert.equal(isOverdue(t({ due_date: '2026-12-25' }), now), false);
  assert.equal(isOverdue(t({ due_date: '2026-12-01', status: 'done' }), now), false);
});
