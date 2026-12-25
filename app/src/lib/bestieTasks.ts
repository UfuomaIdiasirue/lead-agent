/** BestieConnect team tasks on leads (Lead Agent side).
 * Lead Agent talks to BestieConnect through the bestieconnect-sync Edge Function, which holds the
 * connection key in Vault. Tasks live in BestieConnect, so status is always read from there.
 * Day, week and month productivity goals belong to BestieConnect only ("My goals" there).
 * Wellbeing data is never part of a task, a lead or a response. */
import { idempotencyKey, stripForbidden } from './bestieconnect';

export interface BcEmployee { id: number; name: string; email: string; role: string | null }
export type BcTaskStatus = 'todo' | 'doing' | 'done' | 'blocked';
export interface BcTask {
  task_id: number; title: string; status: BcTaskStatus; bc_status: string;
  due_date: string | null; priority: string; weight: string;
  assignee: { id: number; name: string; email: string } | null;
  completed_at: string | null; updated_at: string | null;
  entity_id: string | null; entity_name: string | null; idempotency_key: string; source: string;
}
export interface LeadForBc { id: string; name: string; website_url?: string | null; stage?: string | null; score?: number | null; country?: string | null; classification?: string | null; industry?: string | null }

export const STATUS_LABEL: Record<BcTaskStatus, string> = { todo: 'Open', doing: 'In progress', done: 'Done', blocked: 'Paused' };

/** Link back to the lead in Lead Agent, so BestieConnect can open it. */
export function leadUrl(origin: string, lead: { id: string }): string {
  return `${origin.replace(/\/$/, '')}/leads?lead=${encodeURIComponent(lead.id)}`;
}

/** New task on a lead. attempt is made once per click and reused on retry, so a retry never makes a second task. */
export function leadTaskPayload(workspaceId: string, lead: LeadForBc, opts: {
  attempt: string; assigneeId: number | null; due: string; priority: 'low' | 'normal' | 'high'; title?: string; origin: string;
}) {
  return stripForbidden({
    type: 'lead_task', title: (opts.title || `Follow up lead: ${lead.name}`).slice(0, 255),
    body: `Lead: ${lead.name}${lead.stage ? `. Stage ${lead.stage}` : ''}${lead.score != null ? `, score ${lead.score}` : ''}.`,
    source: 'lead-agent', entity_id: lead.id, entity_name: lead.name, url: leadUrl(opts.origin, lead),
    assignee_id: opts.assigneeId, due_date: opts.due || null, priority: opts.priority,
    idempotency_key: idempotencyKey(workspaceId, 'lead_task', lead.id, opts.attempt),
  });
}

/** Lead as sent to BestieConnect: business fields only. */
export function leadForBc(lead: LeadForBc, origin: string) {
  return stripForbidden({
    entity_id: lead.id, name: lead.name, website: lead.website_url || null, stage: lead.stage || null,
    score: lead.score ?? null, country: lead.country || null,
    summary: [lead.classification, lead.industry].filter(Boolean).join(', ') || null,
    url: leadUrl(origin, lead),
  });
}

/** Open / done / paused counts per lead, from BestieConnect tasks. */
export function countsByLead(tasks: BcTask[]): Record<string, { open: number; done: number; blocked: number }> {
  const out: Record<string, { open: number; done: number; blocked: number }> = {};
  for (const t of tasks) {
    if (!t.entity_id) continue;
    const c = out[t.entity_id] ?? (out[t.entity_id] = { open: 0, done: 0, blocked: 0 });
    if (t.status === 'done') c.done += 1; else if (t.status === 'blocked') c.blocked += 1; else c.open += 1;
  }
  return out;
}

/** Overdue = not done and the due date is before today. */
export function isOverdue(t: BcTask, now = new Date()): boolean {
  if (t.status === 'done' || !t.due_date) return false;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return new Date(t.due_date + 'T00:00:00').getTime() < today;
}
