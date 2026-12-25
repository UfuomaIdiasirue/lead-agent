import { useState } from 'react';
import { Button, Card, EmptyState, Field } from './ui';
import { cleanInline } from '../lib/markdown';
import { bcCall } from '../lib/bestieconnectClient';
import type { Lead } from '../lib/types';
import { leadTaskPayload, isOverdue, STATUS_LABEL, type BcEmployee, type BcTask, type BcTaskStatus } from '../lib/bestieTasks';

const attemptId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/** Lead tasks assigned to BestieConnect people. The tasks live in BestieConnect; this shows them live. */
export default function BestieTeam({ workspaceId, leads, employees, tasks, canWrite, onChanged }: {
  workspaceId: string; leads: Lead[]; employees: BcEmployee[]; tasks: BcTask[]; canWrite: boolean; onChanged: () => Promise<void>;
}) {
  const [leadId, setLeadId] = useState(''); const [assigneeId, setAssigneeId] = useState('');
  const [due, setDue] = useState(''); const [priority, setPriority] = useState<'low' | 'normal' | 'high'>('normal');
  const [title, setTitle] = useState('');
  const [attempt, setAttempt] = useState(attemptId);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(''); const [error, setError] = useState('');
  const [notes, setNotes] = useState<Record<number, string>>({});

  async function assign() {
    const lead = leads.find((l) => l.id === leadId);
    if (!lead) { setError('Pick a lead first. If the list is empty, run a search to get leads.'); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const item = leadTaskPayload(workspaceId, lead, { attempt, assigneeId: assigneeId ? Number(assigneeId) : null, due, priority, title, origin: window.location.origin });
      const r = await bcCall<{ duplicate?: boolean; task?: BcTask }>(workspaceId, 'create_task', { item });
      const who = r.task?.assignee?.name ?? 'you';
      setNotice(r.duplicate ? 'That task was already in BestieConnect, so nothing new was added.' : `Task sent to BestieConnect and given to ${who}.`);
      setAttempt(attemptId()); setTitle(''); setDue('');
      await onChanged();
    } catch (e) { setError((e as Error).message); } // the same attempt is reused on retry, so no duplicate
    setBusy(false);
  }
  async function update(t: BcTask, patch: Record<string, unknown>, done: string) {
    setError(''); setNotice('');
    try { await bcCall(workspaceId, 'update_task', { taskId: t.task_id, patch }); setNotice(done); await onChanged(); }
    catch (e) { setError((e as Error).message); }
  }

  const sorted = [...tasks].sort((a, b) => (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0) || String(a.due_date ?? '9').localeCompare(String(b.due_date ?? '9')));
  return <Card>
    <h2 className="font-semibold">Team tasks on leads</h2>
    <p className="mt-1 text-sm text-mist-300">Give a lead to someone in BestieConnect. The task lands in their BestieConnect task list, counts towards their load, and its status shows here. Tasks people add on a lead inside BestieConnect show here too.</p>
    {canWrite ? <div className="mt-4 grid gap-4 sm:grid-cols-2">
      <Field label="Lead"><select value={leadId} onChange={(e) => setLeadId(e.target.value)}>
        <option value="">Pick a lead</option>{leads.map((l) => <option key={l.id} value={l.id}>{cleanInline(l.name)}{l.score != null ? ` (${l.score})` : ''}</option>)}</select></Field>
      <Field label="Give it to"><select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
        <option value="">Me (the person who connected)</option>{employees.map((p) => <option key={p.id} value={p.id}>{cleanInline(p.name)}{p.role ? ` (${p.role})` : ''}</option>)}</select></Field>
      <Field label="Task (optional)"><input value={title} maxLength={255} onChange={(e) => setTitle(e.target.value)} placeholder="Follow up lead: …" /></Field>
      <Field label="Due date"><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
      <Field label="Priority"><select value={priority} onChange={(e) => setPriority(e.target.value as 'low' | 'normal' | 'high')}>
        <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select></Field>
      <div className="flex items-end"><Button onClick={assign} disabled={busy}>{busy ? 'Sending…' : 'Assign in BestieConnect'}</Button></div>
    </div> : <p className="mt-3 text-sm text-mist-300">You can view tasks. Ask a workspace member with edit access to assign new ones.</p>}
    {error ? <p role="alert" className="mt-3 rounded-lg border border-rose-800 bg-rose-950/40 px-3 py-2 text-sm text-rose-200">{cleanInline(error)}</p> : null}
    {notice ? <p role="status" className="mt-3 rounded-lg border border-teal-800 bg-teal-950/50 px-3 py-2 text-sm text-teal-200">{cleanInline(notice)}</p> : null}
    <div className="mt-5">
      {sorted.length === 0 ? <EmptyState title="No lead tasks yet" body="Assign a lead above and it appears here with its live status." /> :
        <ul className="space-y-2">{sorted.map((t) => <li key={t.task_id} className="rounded-lg border border-navy-700 px-3 py-3 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <strong className="text-mist-100">{cleanInline(t.title)}</strong>
            <span className={t.status === 'done' ? 'text-teal-300' : t.status === 'blocked' ? 'text-amber-300' : isOverdue(t) ? 'text-rose-300' : 'text-mist-300'}>
              {STATUS_LABEL[t.status] ?? t.status}{isOverdue(t) ? ', overdue' : ''}</span>
          </div>
          <p className="mt-1 text-mist-300">{t.entity_name ? `Lead: ${cleanInline(t.entity_name)}. ` : ''}{t.assignee ? `Given to ${cleanInline(t.assignee.name)}` : 'No one yet'}{t.due_date ? `, due ${t.due_date}` : ''}{t.source === 'bestieconnect' ? '. Added in BestieConnect' : ''}</p>
          {canWrite ? <div className="mt-2 flex flex-wrap items-center gap-2">
            <select aria-label="Status" value={t.status === 'doing' ? 'todo' : t.status} onChange={(e) => update(t, { status: e.target.value as BcTaskStatus }, 'Status updated in BestieConnect.')}>
              <option value="todo">Open</option><option value="done">Done</option><option value="blocked">Paused</option></select>
            <select aria-label="Give it to" value={t.assignee?.id ?? ''} onChange={(e) => update(t, { assignee_id: Number(e.target.value) }, 'Task moved in BestieConnect.')}>
              {employees.map((p) => <option key={p.id} value={p.id}>{cleanInline(p.name)}</option>)}</select>
            <input aria-label="Note for the task" className="min-w-40 flex-1" placeholder="Add a note (shows as a comment in BestieConnect)" value={notes[t.task_id] ?? ''} onChange={(e) => setNotes({ ...notes, [t.task_id]: e.target.value })} />
            <Button variant="ghost" disabled={!(notes[t.task_id] ?? '').trim()} onClick={async () => { await update(t, { note: notes[t.task_id] }, 'Note added in BestieConnect.'); setNotes({ ...notes, [t.task_id]: '' }); }}>Add note</Button>
          </div> : null}
        </li>)}</ul>}
    </div>
    <p className="mt-4 text-xs text-mist-400">Day, week and month goals live in BestieConnect, under My goals, where it checks if each goal was met and what got in the way.</p>
  </Card>;
}
