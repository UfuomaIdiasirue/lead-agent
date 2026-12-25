import { useState } from 'react';
import { Button, Card, EmptyState, Field } from './ui';
import { cleanInline } from '../lib/markdown';
import { useSyncedState } from '../lib/useSyncedState';
import type { Lead } from '../lib/types';
import {
  EMPTY_TEAM, assignedTaskPayload, goalProgress, periodLabel, whyNotCheck,
  type BcGoal, type BcTask, type BcTeamState, type GoalPeriod,
} from '../lib/bestieTasks';

const uid = () => Math.random().toString(36).slice(2, 10);

/** BestieConnect-only team feature, prepared in Lead Agent:
 *  lead tasks assigned to employees + day/week/month productivity goals
 *  with accomplished / why-not checks. Syncs to BestieConnect only when
 *  it is connected and approved — BestieConnect itself is untouched. */
export default function BestieTeam({ workspaceId, leads, connected }: {
  workspaceId: string; leads: Lead[]; connected: boolean;
}) {
  const [team, setTeam, status] = useSyncedState<BcTeamState>('la-bc-team', 'bcTeam', EMPTY_TEAM);
  const [empName, setEmpName] = useState(''); const [empEmail, setEmpEmail] = useState(''); const [empRole, setEmpRole] = useState('');
  const [leadId, setLeadId] = useState(''); const [assigneeId, setAssigneeId] = useState('');
  const [due, setDue] = useState(''); const [priority, setPriority] = useState<BcTask['priority']>('normal');
  const [goalEmp, setGoalEmp] = useState(''); const [goalPeriod, setGoalPeriod] = useState<GoalPeriod>('week');
  const [goalTarget, setGoalTarget] = useState('');
  const [notice, setNotice] = useState(''); const [error, setError] = useState('');

  const emp = (id: string) => team.employees.find((e) => e.id === id) ?? null;

  function addEmployee() {
    if (!empName.trim()) { setError('Type the employee name first.'); return; }
    if (empEmail.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(empEmail.trim())) { setError('That email does not look right — check it or leave it empty.'); return; }
    setTeam({ ...team, employees: [...team.employees, { id: uid(), name: empName.trim(), email: empEmail.trim(), role: empRole.trim() }] });
    setEmpName(''); setEmpEmail(''); setEmpRole(''); setError('');
    setNotice('Employee added. Now assign them a lead task below.');
  }
  function assignTask() {
    const lead = leads.find((l) => l.id === leadId);
    if (!lead) { setError('Pick a lead first. If the list is empty, run a search to get leads.'); return; }
    if (!assigneeId || !emp(assigneeId)) { setError('Pick the employee who will do this task.'); return; }
    const task: BcTask = {
      id: uid(), leadId: lead.id, leadName: lead.name,
      title: `Follow up lead: ${lead.name}`, assigneeId, due, priority,
      status: 'todo', whyNot: '', createdAt: new Date().toISOString(), doneAt: '',
    };
    setTeam({ ...team, tasks: [task, ...team.tasks] });
    setError('');
    setNotice(connected
      ? `Task assigned to ${emp(assigneeId)?.name}. It will sync to BestieConnect when sync is switched on.`
      : `Task assigned to ${emp(assigneeId)?.name} here in Lead Agent. It syncs to BestieConnect only after BestieConnect is connected and approved.`);
  }
  function setTask(id: string, patch: Partial<BcTask>) {
    setTeam({
      ...team,
      tasks: team.tasks.map((t) => t.id === id
        ? { ...t, ...patch, doneAt: patch.status === 'done' ? new Date().toISOString() : patch.status ? '' : t.doneAt }
        : t),
    });
  }
  function addGoal() {
    const target = Number(goalTarget);
    if (!goalEmp || !emp(goalEmp)) { setError('Pick the employee for this goal.'); return; }
    if (!Number.isFinite(target) || target <= 0) { setError('Set the target: how many tasks should they accomplish? You choose the number.'); return; }
    const existing = team.goals.find((g) => g.employeeId === goalEmp && g.period === goalPeriod);
    const goals: BcGoal[] = existing
      ? team.goals.map((g) => g.id === existing.id ? { ...g, target } : g)
      : [...team.goals, { id: uid(), employeeId: goalEmp, period: goalPeriod, target, whyNot: '' }];
    setTeam({ ...team, goals }); setGoalTarget(''); setError('');
    setNotice(`Goal set: ${emp(goalEmp)?.name} to accomplish ${target} tasks ${periodLabel(goalPeriod).toLowerCase()}.`);
  }

  return (
    <>
      <Card>
        <h2 className="font-semibold">Team tasks on leads — assign employees</h2>
        <p className="mt-1 text-sm text-mist-300">
          Pick a lead, assign it to an employee, set the due date. When BestieConnect is connected,
          these become their BestieConnect tasks. {connected ? '' : 'BestieConnect is not connected yet, so tasks stay here — nothing is sent.'}
        </p>
        <p className="mt-1 text-xs text-mist-400">{cleanInline(status)}</p>
        {notice ? <p role="status" className="mt-3 rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100">{cleanInline(notice)}</p> : null}
        {error ? <p role="alert" className="mt-3 rounded-lg border border-red-800/70 bg-red-950/50 px-3 py-2 text-sm text-red-200">{cleanInline(error)}</p> : null}

        <h3 className="mt-4 font-semibold">Employees</h3>
        {team.employees.length ? (
          <ul className="mt-2 space-y-2 text-sm">
            {team.employees.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-navy-700 px-3 py-2">
                <span>{cleanInline(e.name)}{e.role ? ` · ${cleanInline(e.role)}` : ''}{e.email ? ` · ${cleanInline(e.email)}` : ''}</span>
                <Button variant="ghost" onClick={() => setTeam({
                  employees: team.employees.filter((x) => x.id !== e.id),
                  tasks: team.tasks.map((t) => t.assigneeId === e.id ? { ...t, assigneeId: '' } : t),
                  goals: team.goals.filter((g) => g.employeeId !== e.id),
                })}>Remove</Button>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-mist-300">No employees yet — add your team below.</p>}
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <Field label="Employee name"><input className="w-full" value={empName} onChange={(e) => setEmpName(e.target.value)} placeholder="e.g. Ada" /></Field>
          <Field label="Email (optional)"><input className="w-full" value={empEmail} onChange={(e) => setEmpEmail(e.target.value)} placeholder="ada@company.com" /></Field>
          <Field label="Role (optional)"><input className="w-full" value={empRole} onChange={(e) => setEmpRole(e.target.value)} placeholder="e.g. Sales" /></Field>
          <div className="flex items-end"><Button onClick={addEmployee}>Add employee</Button></div>
        </div>

        <h3 className="mt-5 font-semibold">Assign a lead task</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <Field label="Lead">
            <select className="w-full" value={leadId} onChange={(e) => setLeadId(e.target.value)}>
              <option value="">Pick a lead…</option>
              {leads.map((l) => <option key={l.id} value={l.id}>{cleanInline(l.name)} ({cleanInline(l.stage)})</option>)}
            </select>
          </Field>
          <Field label="Assign to">
            <select className="w-full" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
              <option value="">Pick employee…</option>
              {team.employees.map((e) => <option key={e.id} value={e.id}>{cleanInline(e.name)}</option>)}
            </select>
          </Field>
          <Field label="Due date"><input type="date" className="w-full" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
          <Field label="Priority">
            <select className="w-full" value={priority} onChange={(e) => setPriority(e.target.value as BcTask['priority'])}>
              <option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option>
            </select>
          </Field>
        </div>
        <Button className="mt-3" onClick={assignTask}>Assign task</Button>

        {team.tasks.length ? (
          <ul className="mt-4 space-y-3 text-sm">
            {team.tasks.map((t) => (
              <li key={t.id} className="rounded-xl border border-navy-700 p-3">
                <p className="font-semibold">{cleanInline(t.title)}</p>
                <p className="text-mist-300">
                  Assigned to: {emp(t.assigneeId) ? cleanInline(emp(t.assigneeId)!.name) : 'nobody yet'}
                  {t.due ? ` · Due ${t.due}` : ''} · Priority {t.priority}
                  {t.status === 'done' && t.doneAt ? ` · Done ${new Date(t.doneAt).toLocaleDateString()}` : ''}
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  <label>Status
                    <select className="w-full rounded-lg bg-navy-900 p-2" value={t.status}
                      onChange={(e) => setTask(t.id, { status: e.target.value as BcTask['status'] })}>
                      <option value="todo">To do</option><option value="doing">Doing</option>
                      <option value="done">Done — accomplished</option><option value="blocked">Blocked</option>
                    </select>
                  </label>
                  <label>Reassign to
                    <select className="w-full rounded-lg bg-navy-900 p-2" value={t.assigneeId}
                      onChange={(e) => setTask(t.id, { assigneeId: e.target.value })}>
                      <option value="">Nobody</option>
                      {team.employees.map((e) => <option key={e.id} value={e.id}>{cleanInline(e.name)}</option>)}
                    </select>
                  </label>
                  <label>Why not done? (if blocked/late)
                    <input className="w-full rounded-lg bg-navy-900 p-2" value={t.whyNot}
                      placeholder="e.g. waiting for reply, no email found"
                      onChange={(e) => setTask(t.id, { whyNot: e.target.value })} />
                  </label>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button variant="ghost" onClick={() => {
                    const payload = assignedTaskPayload(workspaceId, t, emp(t.assigneeId));
                    void navigator.clipboard?.writeText(JSON.stringify(payload, null, 2))
                      .then(() => setNotice('Task details copied — this is exactly what will sync to BestieConnect when connected.'))
                      .catch(() => setError('Copy did not work in this browser.'));
                  }}>Copy task for BestieConnect</Button>
                  <Button variant="danger" onClick={() => setTeam({ ...team, tasks: team.tasks.filter((x) => x.id !== t.id) })}>Delete task</Button>
                </div>
              </li>
            ))}
          </ul>
        ) : <div className="mt-4"><EmptyState title="No team tasks yet" body="Add an employee, pick a lead, and assign the first task." /></div>}
      </Card>

      <Card>
        <h2 className="font-semibold">Productivity goals — day, week, month</h2>
        <p className="mt-1 text-sm text-mist-300">
          You set each employee&apos;s target (tasks to accomplish). Lead Agent checks accomplished or not,
          and says why not — blocked, overdue, or still open. Goals are about work done, never wellbeing data.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <Field label="Employee">
            <select className="w-full" value={goalEmp} onChange={(e) => setGoalEmp(e.target.value)}>
              <option value="">Pick employee…</option>
              {team.employees.map((e) => <option key={e.id} value={e.id}>{cleanInline(e.name)}</option>)}
            </select>
          </Field>
          <Field label="Period">
            <select className="w-full" value={goalPeriod} onChange={(e) => setGoalPeriod(e.target.value as GoalPeriod)}>
              <option value="day">Per day</option><option value="week">Per week</option><option value="month">Per month</option>
            </select>
          </Field>
          <Field label="Tasks to accomplish">
            <input type="number" min="1" className="w-full" value={goalTarget} placeholder="You set this"
              onChange={(e) => setGoalTarget(e.target.value)} />
          </Field>
          <div className="flex items-end"><Button onClick={addGoal}>Set goal</Button></div>
        </div>

        {team.goals.length ? (
          <ul className="mt-4 space-y-3 text-sm">
            {team.goals.map((g) => {
              const p = goalProgress(g, team.tasks);
              return (
                <li key={g.id} className="rounded-xl border border-navy-700 p-3">
                  <p className="font-semibold">
                    {emp(g.employeeId) ? cleanInline(emp(g.employeeId)!.name) : 'Employee'} — {periodLabel(g.period).toLowerCase()} goal: {p.done} of {p.target} accomplished ({p.pct}%)
                    {p.accomplished ? ' ✅' : ''}
                  </p>
                  <div className="mt-2 h-3 overflow-hidden rounded-full bg-navy-800" role="progressbar"
                    aria-valuenow={p.pct} aria-valuemin={0} aria-valuemax={100}
                    aria-label={`${emp(g.employeeId)?.name ?? 'Employee'} ${g.period} goal progress`}>
                    <div className="h-full bg-teal-400" style={{ width: `${p.pct}%` }} />
                  </div>
                  <p className="mt-2 text-mist-300">Check: {cleanInline(whyNotCheck(g, team.tasks))}</p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
                    <label>Why not accomplished? (record the reason)
                      <input className="w-full rounded-lg bg-navy-900 p-2" value={g.whyNot}
                        placeholder="e.g. leads had no contact, waiting on approvals"
                        onChange={(e) => setTeam({ ...team, goals: team.goals.map((x) => x.id === g.id ? { ...x, whyNot: e.target.value } : x) })} />
                    </label>
                    <div className="flex items-end">
                      <Button variant="danger" onClick={() => setTeam({ ...team, goals: team.goals.filter((x) => x.id !== g.id) })}>Remove goal</Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : <div className="mt-4"><EmptyState title="No goals yet" body="Pick an employee, choose day/week/month, and set how many tasks they should accomplish." /></div>}
      </Card>
    </>
  );
}
