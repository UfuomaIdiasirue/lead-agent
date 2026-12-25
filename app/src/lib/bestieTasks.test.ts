import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignedTaskPayload, goalProgress, whyNotCheck, type BcGoal, type BcTask } from './bestieTasks.ts';

const now = new Date('2026-12-25T10:00:00');
const task = (patch: Partial<BcTask>): BcTask => ({
  id: 't1', leadId: 'l1', leadName: 'Acme', title: 'Follow up lead: Acme',
  assigneeId: 'e1', due: '2026-12-24', priority: 'high', status: 'todo',
  whyNot: '', createdAt: '2026-12-24', doneAt: '', ...patch,
});
const goal: BcGoal = { id: 'g1', employeeId: 'e1', period: 'week', target: 3, whyNot: '' };

test('productivity goal accomplished check day/week/month', () => {
  const tasks = [
    task({ id: 'a', status: 'done', doneAt: '2026-12-25T09:00:00' }),
    task({ id: 'b', status: 'done', doneAt: '2026-12-23T09:00:00' }),
    task({ id: 'c', status: 'blocked', whyNot: 'no email' }),
  ];
  const week = goalProgress(goal, tasks, now);
  assert.equal(week.done, 2); assert.equal(week.accomplished, false); assert.equal(week.remaining, 1);
  const day = goalProgress({ ...goal, period: 'day', target: 1 }, tasks, now);
  assert.equal(day.done, 1); assert.equal(day.accomplished, true);
  assert.match(whyNotCheck(goal, tasks, now), /blocked/);
  assert.match(whyNotCheck({ ...goal, whyNot: 'waiting approvals' }, tasks, now), /waiting approvals/);
});

test('assigned task payload has assignee, no wellbeing fields, idempotent', () => {
  const p = assignedTaskPayload('ws1', task({}), { id: 'e1', name: 'Ada', email: 'ada@example.com', role: 'Sales' });
  assert.equal((p.assignee as { name: string }).name, 'Ada');
  assert.ok(!JSON.stringify(p).toLowerCase().includes('mood'));
  assert.equal(p.idempotency_key, assignedTaskPayload('ws1', task({}), null).idempotency_key);
});
