import { useCallback, useEffect, useState } from 'react';
import { cleanInline } from '../lib/markdown';
import { Card, Field, Button, ErrorNote } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { requireSupabase } from '../lib/supabase';
import { bcCall, startBcConnect, finishBcConnect } from '../lib/bestieconnectClient';
import { leadForBc, countsByLead, type BcEmployee, type BcTask } from '../lib/bestieTasks';
import type { Lead } from '../lib/types';
import BestieTeam from '../components/BestieTeam';

interface Status { connected: boolean; company: string | null; connectedAt: string | null; canManage: boolean }

export default function BestieConnectPage() {
  const { current, currentRole } = useWorkspace();
  const ws = current?.id ?? '';
  const canWrite = currentRole !== 'viewer';
  const isAdmin = currentRole === 'owner' || currentRole === 'admin';
  const [status, setStatus] = useState<Status | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [employees, setEmployees] = useState<BcEmployee[]>([]);
  const [tasks, setTasks] = useState<BcTask[]>([]);
  const [key, setKey] = useState(''); const [url, setUrl] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const loadTeam = useCallback(async () => {
    if (!ws) return;
    const [e, t] = await Promise.all([
      bcCall<{ employees: BcEmployee[] }>(ws, 'employees'),
      bcCall<{ tasks: BcTask[] }>(ws, 'tasks'),
    ]);
    setEmployees(e.employees ?? []); setTasks(t.tasks ?? []);
  }, [ws]);

  const load = useCallback(async () => {
    if (!ws) return;
    setErr(null);
    try {
      const raw = await bcCall<Partial<Status>>(ws, 'status');
      // An older server function answers without these fields: treat that as not connected yet.
      const s: Status = { connected: Boolean(raw.connected), company: raw.company ?? null, connectedAt: raw.connectedAt ?? null, canManage: raw.canManage ?? isAdmin };
      setStatus(s);
      if (s.connected) await loadTeam();
    } catch (e) { setErr((e as Error).message); setStatus({ connected: false, company: null, connectedAt: null, canManage: isAdmin }); }
  }, [ws, loadTeam, isAdmin]);

  useEffect(() => {
    if (!ws) return;
    finishBcConnect().then((r) => { if (r) { if (r.ok) setMsg(r.message); else setErr(r.message); } load(); })
      .catch((e) => { setErr((e as Error).message); load(); });
  }, [ws]); // eslint-disable-line
  useEffect(() => {
    if (!ws) return;
    requireSupabase().from('leads').select('*').eq('workspace_id', ws).order('score', { ascending: false }).limit(50)
      .then(({ data }) => setLeads((data ?? []) as Lead[]));
  }, [ws]);

  async function run(name: string, fn: () => Promise<string>) {
    setBusy(name); setErr(null); setMsg(null);
    try { setMsg(await fn()); } catch (e) { setErr((e as Error).message); }
    setBusy('');
  }
  const connect = () => run('connect', async () => {
    const r = await bcCall<{ company: string }>(ws, 'connect', { apiKey: key.trim(), apiUrl: url.trim() || undefined });
    setKey(''); await load();
    return `Connected to ${r.company || 'BestieConnect'}. Your BestieConnect people and lead tasks now show below.`;
  });
  const disconnect = () => run('disconnect', async () => {
    await bcCall(ws, 'disconnect'); setEmployees([]); setTasks([]); await load();
    return 'Disconnected. The key was deleted here. You can also revoke it in BestieConnect, under Integrations.';
  });
  const sendLeads = () => run('send', async () => {
    const chosen = leads.filter((l) => picked.has(l.id)).map((l) => leadForBc(l, window.location.origin));
    const r = await bcCall<{ saved: number }>(ws, 'push_leads', { leads: chosen });
    setPicked(new Set());
    return `${r.saved} lead${r.saved === 1 ? '' : 's'} sent. Your team can see ${r.saved === 1 ? 'it' : 'them'} on the Leads page in BestieConnect and plan tasks there.`;
  });
  const counts = countsByLead(tasks);
  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return <div className="space-y-6">
    <header><h1>BestieConnect</h1>
      <p className="mt-1 max-w-2xl text-sm text-mist-300">Connect BestieConnect so Lead Agent and your team work as one. Send leads to BestieConnect, give lead tasks to people there, and see their progress here. Wellbeing data such as moods and Burnout Watch never leaves BestieConnect.</p></header>
    <ErrorNote message={err} />
    {msg ? <p role="status" className="rounded-lg border border-teal-800 bg-teal-950/50 px-3 py-2 text-sm text-teal-200">{cleanInline(msg)}</p> : null}

    <Card><h2 className="font-semibold">How Lead Agent and BestieConnect work together</h2>
      <div className="mt-3 grid gap-5 text-sm text-mist-200 sm:grid-cols-2">
        <div><h3 className="font-semibold text-mist-100">What you can do from here</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5"><li>Send leads to BestieConnect, where your team sees them on its Leads page.</li>
            <li>Give a task on a lead to someone in BestieConnect, with a due date and priority. It counts towards their load there.</li>
            <li>See every lead task's status, and change status, due date or person, or add a note.</li></ul></div>
        <div><h3 className="font-semibold text-mist-100">What your team can do in BestieConnect</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5"><li>Open a lead, add tasks on it and give them to people.</li>
            <li>Mark lead tasks done or paused. You see it here.</li>
            <li>Set day, week and month goals under My goals. That stays in BestieConnect.</li></ul></div>
        <div><h3 className="font-semibold text-mist-100">What each app can see</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5"><li>Lead Agent sees: names, emails and roles of BestieConnect people (only your own if you are not an admin or manager), and lead tasks with status, person and due date.</li>
            <li>BestieConnect sees: the leads you send (business name, website, stage, score, country, link back), and nothing else from Lead Agent.</li>
            <li>Never shared: moods, Burnout Watch, attendance, goals or tasks that did not come from a lead.</li></ul></div>
        <div><h3 className="font-semibold text-mist-100">How it works</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5"><li>Click Connect BestieConnect below and sign in to BestieConnect, or create a free account.</li>
            <li>Click Allow. BestieConnect admins and managers can give lead tasks to anyone in their company; everyone else works with their own. The connection is stored encrypted on the server.</li>
            <li>Disconnect in either app and the link stops at once.</li></ul></div>
      </div>
    </Card>

    <Card><h2 className="font-semibold">Connection</h2>
      {status === null ? <p className="mt-2 text-sm text-mist-300">Checking…</p> : status.connected ? <>
        <p className="mt-2 text-sm text-mist-200">Connected to <strong>{cleanInline(status.company || 'BestieConnect')}</strong>{status.connectedAt ? ` since ${new Date(status.connectedAt).toLocaleDateString()}` : ''}.</p>
        {status.canManage ? <Button variant="ghost" className="mt-3" onClick={disconnect} disabled={busy === 'disconnect'}>Disconnect</Button> : null}
      </> : status.canManage ? <>
        <p className="mt-2 text-sm text-mist-200">Click the button, sign in to BestieConnect if asked, check what Lead Agent can do and see, and click Allow. You come straight back here, connected. Anyone with a BestieConnect account can connect; what Lead Agent can do follows your BestieConnect role.</p>
        <Button className="mt-4" onClick={() => run('connect', async () => { await startBcConnect(ws, current?.name ?? ''); return 'Opening BestieConnect…'; })} disabled={busy === 'connect'}>Connect BestieConnect</Button>
        <p className="mt-3 text-sm text-mist-300">No BestieConnect account yet? <a className="underline" href="https://bestieconnect.com/register" target="_blank" rel="noopener noreferrer">Create one free</a>, then click Connect BestieConnect.</p>
        <details className="mt-4"><summary className="text-sm text-mist-300">Advanced: connect with a key</summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <Field label="BestieConnect connection key"><input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="bc_live_…" /></Field>
            <Field label="BestieConnect address" hint="Leave empty for bestieconnect.com"><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://bestieconnect.com/api/ext/v1" /></Field>
          </div>
          <Button variant="ghost" className="mt-3" onClick={connect} disabled={!key.trim() || busy === 'connect'}>Connect with key</Button>
        </details>
        <p className="mt-3 text-xs text-mist-400">The connection is stored encrypted on the server, never in the browser. No password is stored.</p>
      </> : <p className="mt-2 text-sm text-mist-300">Not connected yet. Ask a workspace owner or admin to connect BestieConnect.</p>}
    </Card>

    {status?.connected ? <>
      <Card><h2 className="font-semibold">Send leads to BestieConnect</h2>
        <p className="mt-1 text-sm text-mist-300">Only business details go: name, website, stage, score, country and a link back here. Sending a lead again updates it.</p>
        {leads.length === 0 ? <p className="mt-3 text-sm text-mist-300">No leads yet. Run a search first.</p> : <>
          <ul className="mt-3 max-h-80 space-y-1 overflow-y-auto pr-1">{leads.map((l) => <li key={l.id}>
            <label className="flex min-h-11 items-center gap-3 text-sm text-mist-200">
              <input type="checkbox" checked={picked.has(l.id)} onChange={() => toggle(l.id)} />
              <span>{cleanInline(l.name)}{l.score != null ? ` (${l.score})` : ''}
                {counts[l.id] ? <span className="text-xs text-mist-400"> {counts[l.id].open} open, {counts[l.id].done} done in BestieConnect</span> : null}</span>
            </label></li>)}</ul>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button onClick={sendLeads} disabled={!canWrite || picked.size === 0 || busy === 'send'}>{busy === 'send' ? 'Sending…' : `Send ${picked.size || ''} to BestieConnect`}</Button>
            <Button variant="ghost" onClick={() => setPicked(new Set(leads.slice(0, 20).map((l) => l.id)))}>Pick top 20</Button>
          </div>
        </>}
      </Card>
      <BestieTeam workspaceId={ws} leads={leads} employees={employees} tasks={tasks} canWrite={canWrite}
        onChanged={async () => { try { await loadTeam(); } catch (e) { setErr((e as Error).message); } }} />
    </> : null}
  </div>;
}
