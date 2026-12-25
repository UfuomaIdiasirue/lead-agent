/** BestieConnect team tasks + productivity goals (Lead Agent side only).
 * BestieConnect itself is untouched: tasks/goals are prepared here and
 * only sync when BestieConnect's task area + approval exist.
 * Wellbeing data is never part of a task or goal. */
import { idempotencyKey, stripForbidden } from './bestieconnect';

export interface BcEmployee { id: string; name: string; email: string; role: string }
export type BcTaskStatus = 'todo' | 'doing' | 'done' | 'blocked';
export interface BcTask {
  id: string; leadId: string; leadName: string; title: string;
  assigneeId: string; due: string; priority: 'low' | 'normal' | 'high';
  status: BcTaskStatus; whyNot: string; createdAt: string; doneAt: string;
}
export type GoalPeriod = 'day' | 'week' | 'month';
export interface BcGoal {
  id: string; employeeId: string; period: GoalPeriod;
  target: number; // tasks to accomplish — set by the user, never preset
  whyNot: string; // reason recorded when the goal is missed
}
export interface BcTeamState { employees: BcEmployee[]; tasks: BcTask[]; goals: BcGoal[] }
export const EMPTY_TEAM: BcTeamState = { employees: [], tasks: [], goals: [] };

export function periodStart(period: GoalPeriod, now = new Date()): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === 'week') d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Monday
  if (period === 'month') d.setDate(1);
  return d;
}
export function periodLabel(period: GoalPeriod): string {
  return period === 'day' ? 'Today' : period === 'week' ? 'This week' : 'This month';
}

/** Accomplished check: done tasks in the period vs the user's target. */
export function goalProgress(goal: BcGoal, tasks: BcTask[], now = new Date()) {
  const start = periodStart(goal.period, now).getTime();
  const done = tasks.filter((t) => t.assigneeId === goal.employeeId
    && t.status === 'done' && t.doneAt && new Date(t.doneAt).getTime() >= start).length;
  const open = tasks.filter((t) => t.assigneeId === goal.employeeId
    && (t.status === 'todo' || t.status === 'doing')).length;
  const blocked = tasks.filter((t) => t.assigneeId === goal.employeeId && t.status === 'blocked').length;
  const target = Math.max(0, goal.target);
  return {
    done, open, blocked, target,
    pct: target > 0 ? Math.min(100, Math.round((done / target) * 100)) : 0,
    accomplished: target > 0 && done >= target,
    remaining: Math.max(0, target - done),
  };
}

/** Plain why-not check: what is stopping this goal, from real task state. */
export function whyNotCheck(goal: BcGoal, tasks: BcTask[], now = new Date()): string {
  const p = goalProgress(goal, tasks, now);
  if (p.target === 0) return 'No target set yet — set how many tasks to accomplish.';
  if (p.accomplished) return 'Accomplished. Well done.';
  const mine = tasks.filter((t) => t.assigneeId === goal.employeeId);
  if (mine.length === 0) return 'No tasks assigned yet — assign a lead task first.';
  const overdue = mine.filter((t) => t.status !== 'done' && t.due
    && new Date(t.due).getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()).length;
  const parts: string[] = [`${p.remaining} more to accomplish ${periodLabel(goal.period).toLowerCase()}.`];
  if (p.blocked) parts.push(`${p.blocked} task${p.blocked === 1 ? ' is' : 's are'} blocked — check the why-not note on each.`);
  if (overdue) parts.push(`${overdue} task${overdue === 1 ? ' is' : 's are'} overdue.`);
  if (!p.blocked && !overdue && p.open) parts.push(`${p.open} task${p.open === 1 ? ' is' : 's are'} still open — finish those first.`);
  if (goal.whyNot.trim()) parts.push(`Recorded reason: ${goal.whyNot.trim()}`);
  return parts.join(' ');
}

/** Task payload for BestieConnect when connected (assignee + due included).
 *  Forbidden wellbeing fields stripped; idempotent so retries never duplicate. */
export function assignedTaskPayload(workspaceId: string, task: BcTask, employee: BcEmployee | null) {
  return stripForbidden({
    type: 'lead_task', title: task.title,
    body: `Lead: ${task.leadName}. Priority ${task.priority}${task.due ? `, due ${task.due}` : ''}. Open in Lead Agent for evidence.`,
    assignee: employee ? { name: employee.name, email: employee.email } : null,
    due_date: task.due || null, priority: task.priority, status: task.status,
    source: 'lead-agent', entity_id: task.leadId || task.id,
    idempotency_key: idempotencyKey(workspaceId, 'lead_task', task.id, `${task.assigneeId}:${task.due}:${task.status}`),
  });
}
