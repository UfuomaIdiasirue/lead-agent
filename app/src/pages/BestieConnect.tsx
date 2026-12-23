import { useEffect, useState } from 'react';
import { Card, Field, Button, ErrorNote } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { requireSupabase } from '../lib/supabase';
import { errorMessage } from '../lib/errors';
import { BC_SCOPES, BC_CONTRACT, readBcLink, validateLink, readiness, leadToTask, dedupeSync, type BcLink, type BcScope } from '../lib/bestieconnect';
import type { Lead } from '../lib/types';

export default function BestieConnectPage() {
  const { current, businesses } = useWorkspace();
  const biz = businesses[0] ?? null;
  const [link, setLink] = useState<BcLink>(() => readBcLink(null));
  const [leads, setLeads] = useState<Lead[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (biz) setLink(readBcLink(biz.icp)); }, [biz?.id]); // eslint-disable-line
  useEffect(() => {
    if (!current) return;
    requireSupabase().from('leads').select('*').eq('workspace_id', current.id).order('score', { ascending: false }).limit(20)
      .then(({ data }) => setLeads((data ?? []) as Lead[]));
  }, [current?.id]); // eslint-disable-line
  const toggle = (s: BcScope) => setLink(l => ({ ...l, scopes: l.scopes.includes(s) ? l.scopes.filter(x => x !== s) : [...l.scopes, s] }));
  async function save(consent: boolean) {
    setErr(null); setMsg(null);
    if (!biz) { setErr('Add a business first (Settings), then link BestieConnect.'); return; }
    const next: BcLink = { ...link, consentAt: consent ? new Date().toISOString() : link.consentAt };
    const errs = validateLink(next);
    if (errs.length) { setErr(errs.join('. ')); return; }
    try {
      const icp = { ...(biz.icp ?? {}), bestieconnect: next };
      const { error } = await requireSupabase().from('businesses').update({ icp }).eq('id', biz.id);
      if (error) throw error;
      const { data: check } = await requireSupabase().from('businesses').select('icp').eq('id', biz.id).maybeSingle();
      const saved = readBcLink((check as { icp?: unknown } | null)?.icp);
      if (saved.companyId !== next.companyId) throw new Error('Save could not be verified — try again.');
      setLink(saved); setMsg('Link saved and verified in the database. Sync itself stays off until the BestieConnect API + secrets exist (below).');
    } catch (e) { setErr(errorMessage(e, 'Could not save link.')); }
  }
  const preview = current ? dedupeSync(leads.slice(0, 5).map(l => leadToTask(current.id, l))) : [];
  return <div className="space-y-6">
    <header><h1 className="text-2xl font-bold">BestieConnect integration</h1>
      <p className="mt-1 max-w-2xl text-sm text-mist-300">Lead Agent finds opportunities; BestieConnect runs the team. Link them so leads and campaigns become team tasks, and team wellbeing comes back only as group averages (5+ people, never one person). Audit-first: BestieConnect itself is not changed by this page.</p></header>
    <ErrorNote message={err} />{msg ? <p role="status" className="rounded-lg border border-teal-800 bg-teal-950/50 px-3 py-2 text-sm text-teal-200">{msg}</p> : null}
    <Card><h2 className="font-semibold">1. Link your BestieConnect company</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <Field label="Company name"><input value={link.companyName} onChange={e => setLink({ ...link, companyName: e.target.value })} placeholder="Your BestieConnect company" /></Field>
        <Field label="Company ID" hint="From BestieConnect company settings, once its API exists"><input value={link.companyId} onChange={e => setLink({ ...link, companyId: e.target.value })} placeholder="Company ID" /></Field>
        <Field label="BestieConnect site URL"><input value={link.siteUrl} onChange={e => setLink({ ...link, siteUrl: e.target.value })} placeholder="https://…" /></Field>
      </div>
      <fieldset className="mt-4"><legend className="text-sm font-semibold">Permissions you allow</legend>
        <div className="mt-2 space-y-2">{BC_SCOPES.map(s => <label key={s.id} className="flex min-h-11 items-center gap-3 text-sm text-mist-200">
          <input type="checkbox" checked={link.scopes.includes(s.id)} onChange={() => toggle(s.id)} /> {s.label} <span className="text-xs text-mist-400">({s.direction})</span></label>)}</div>
      </fieldset>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Consent given by (name/role)"><input value={link.consentBy} onChange={e => setLink({ ...link, consentBy: e.target.value })} placeholder="e.g. Company owner" /></Field>
      </div>
      {link.consentAt ? <p className="mt-2 text-sm text-mist-300">Consent recorded {new Date(link.consentAt).toLocaleString()} by {link.consentBy || 'owner'}. Unlink any time by clearing scopes and saving.</p> : null}
      <div className="mt-4 flex flex-wrap gap-3">
        <Button onClick={() => save(true)}>I consent — save link</Button>
        <Button variant="ghost" onClick={() => save(false)}>Save without consent yet</Button>
      </div>
      <p className="mt-3 text-xs text-mist-400">No password is stored here. API keys go only in Supabase Edge Functions Secrets, never in chat.</p>
    </Card>
    <Card><h2 className="font-semibold">2. What will sync (preview, nothing sent yet)</h2>
      {preview.length ? <ul className="mt-3 space-y-2 text-sm text-mist-200">{preview.map(t => <li key={t.idempotency_key} className="rounded-lg border border-navy-700 px-3 py-2"><strong>{t.title}</strong><br /><span className="text-mist-300">{t.body}</span><br /><span className="text-xs text-mist-400">Safe-retry key: {t.idempotency_key}</span></li>)}</ul>
        : <p className="mt-2 text-sm text-mist-300">No leads yet — run a search first, then preview shows the exact tasks that would be created.</p>}
      <Button disabled className="mt-4 opacity-50">Sync now (disabled until BestieConnect API + secrets are set)</Button>
    </Card>
    <Card><h2 className="font-semibold">3. Readiness — honest status</h2>
      <ul className="mt-3 space-y-2 text-sm">{readiness(link, false).map(r => <li key={r.step} className="flex gap-3"><span aria-hidden>{r.done ? '✅' : '⏳'}</span><span><strong className="text-mist-100">{r.step}</strong><br /><span className="text-mist-300">{r.note}</span></span></li>)}</ul>
      <p className="mt-3 text-sm text-mist-300">Why setup-dependent: the audit found BestieConnect has no tasks/projects tables and no API yet, plus privacy fixes needed first (possible anon-readable relationship view, session replay on mental-health content, missing schema baseline). Those need separate approval before any BestieConnect code or live change.</p>
    </Card>
    <Card><h2 className="font-semibold">API / webhook contract (for the BestieConnect build)</h2>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-mist-200">{BC_CONTRACT.map(c => <li key={c}>{c}</li>)}</ul>
      <p className="mt-3 text-xs text-mist-400">Full plan: docs/BESTIECONNECT_INTEGRATION.md in the repo. Wellbeing data: aggregate only, cohort of 5+, individual mood/vent/health fields are stripped and rejected.</p>
    </Card>
  </div>;
}
