import { useCallback, useEffect, useState } from 'react';
import { cleanInline } from '../lib/markdown';
import { Card, Field, Button, ErrorNote } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { requireSupabase } from '../lib/supabase';
import { bcCall } from '../lib/bestieconnectClient';
import { leadForBc, countsByLead, type BcEmployee, type BcTask } from '../lib/bestieTasks';
import type { Lead } from '../lib/types';
import BestieTeam from '../components/BestieTeam';

interface Status { connected: boolean; company: string | null; connectedAt: string | null; canManage: boolean }

export default function BestieConnectPage() {
  const { current, currentRole } = useWorkspace();
  const ws = current?.id ?? '';
  const canWrite = currentRole !== 'viewer';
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
      const s = await bcCall<Status>(ws, 'status');
      setStatus(s);
      if (s.connected) await loadTeam();
    } catch (e) { setErr((e as Error).message); setStatus({ connected: false, company: null, connectedAt: null, canManage: false }); }
  }, [ws, loadTeam]);

  useEffect(() => { load(); }, [load]);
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

    <Card><h2 className="font-semibold">Connection</h2>
      {status === null ? <p className="mt-2 text-sm text-mist-300">Checking…</p> : status.connected ? <>
        <p className="mt-2 text-sm text-mist-200">Connected to <strong>{cleanInline(status.company || 'BestieConnect')}</strong>{status.connectedAt ? ` since ${new Date(status.connectedAt).toLocaleDateString()}` : ''}.</p>
        {status.canManage ? <Button variant="ghost" className="mt-3" onClick={disconnect} disabled={busy === 'disconnect'}>Disconnect</Button> : null}
      </> : status.canManage ? <>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-mist-200">
          <li>In BestieConnect, open Integrations, then Lead Agent, and click Connect Lead Agent.</li>
          <li>Copy the connection key it shows (it starts with bc_live_).</li>
          <li>Paste it here and click Connect.</li>
        </ol>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="BestieConnect connection key"><input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="bc_live_…" /></Field>
          <Field label="BestieConnect address" hint="Leave empty for bestieconnect.com"><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://bestieconnect.com/api/ext/v1" /></Field>
        </div>
        <Button className="mt-4" onClick={connect} disabled={!key.trim() || busy === 'connect'}>{busy === 'connect' ? 'Connecting…' : 'Connect'}</Button>
        <p className="mt-3 text-xs text-mist-400">The key is stored encrypted on the server and never shown again. No password is stored.</p>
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
