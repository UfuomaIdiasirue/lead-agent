import { useEffect, useMemo, useState } from 'react';
import { cleanInline } from '../lib/markdown';
import { Link } from 'react-router-dom';
import { Button, Card, Field } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { downloadText, exportFilename } from '../lib/s4';
import { requireSupabase } from '../lib/supabase';
import { SPEC_AUDIT, audienceEstimate, buyerKeywords, geoDemand, lookalikeQueries, specSummary, visibilityCsv, type SpecStatus, type VisibilityCheck } from '../lib/specAudit';

const LABEL: Record<SpecStatus, string> = { done: 'Done', partial: 'Partial', missing: 'Missing', setup: 'Setup needed' };
const COLOR: Record<SpecStatus, string> = { done: 'bg-teal-900 text-teal-200', partial: 'bg-amber-900 text-amber-200', missing: 'bg-red-950 text-red-200', setup: 'bg-navy-700 text-mist-200' };

export default function SpecPage() {
  const { current } = useWorkspace();
  const [filter, setFilter] = useState<'all' | SpecStatus>('all');
  const [seed, setSeed] = useState(''); const [customer, setCustomer] = useState(''); const [trait, setTrait] = useState('');
  const [reach, setReach] = useState(''); const [matchPct, setMatchPct] = useState(''); const [intentPct, setIntentPct] = useState('');
  const [geo, setGeo] = useState<{ country: string; count: number }[]>([]);
  const key = `lead-agent-visibility-${current?.id ?? 'none'}`;
  const [checks, setChecks] = useState<VisibilityCheck[]>(() => { try { return JSON.parse(localStorage.getItem(key) ?? '[]'); } catch { return []; } });
  const [vq, setVq] = useState(''); const [vp, setVp] = useState('ChatGPT search'); const [vm, setVm] = useState(false);
  useEffect(() => { try { setChecks(JSON.parse(localStorage.getItem(key) ?? '[]')); } catch { setChecks([]); } }, [key]);
  useEffect(() => {
    if (!current) return;
    requireSupabase().from('leads').select('country').eq('workspace_id', current.id).is('deleted_at', null).limit(1000)
      .then(({ data }) => setGeo(geoDemand((data ?? []) as { country?: string | null }[])));
  }, [current]);
  const s = specSummary();
  const items = useMemo(() => SPEC_AUDIT.filter(i => filter === 'all' || i.status === filter), [filter]);
  const est = audienceEstimate(Number(reach) || 0, Number(matchPct) || 0, Number(intentPct) || 0);
  function addCheck() {
    if (!vq.trim()) return;
    const next = [{ query: vq.trim(), platform: vp, mentioned: vm, date: new Date().toISOString().slice(0, 10), note: 'Sampled manual check' }, ...checks];
    setChecks(next); localStorage.setItem(key, JSON.stringify(next)); setVq('');
  }
  return (
    <div className="space-y-5">
      <div><h1>Feature check</h1>
      <p className="text-sm text-mist-300">Your PDF specification (v2.3) checked against the live product, 23 Dec 2026. Honest status of every feature: done, partial, needs setup, or missing. Partial and setup items say plainly what is left.</p></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {([['Total features', s.total], ['Done', s.done], ['Partial', s.partial], ['Setup needed', s.setup], ['Missing', s.missing]] as const).map(([k, v]) => (
          <Card key={k}><p className="text-xs uppercase tracking-wide text-mist-400">{k}</p><p className="text-2xl font-bold">{v}</p></Card>))}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
        {(['all', 'done', 'partial', 'setup', 'missing'] as const).map(f => (
          <Button key={f} variant={filter === f ? 'primary' : 'ghost'} onClick={() => setFilter(f)}>{f === 'all' ? 'All' : LABEL[f]}</Button>))}
      </div>
      <Card><div className="overflow-x-auto"><table className="w-full min-w-[36rem] text-left text-sm">
        <caption className="sr-only">Features and status</caption>
        <thead><tr><th scope="col" className="py-2 pr-3">Area</th><th scope="col" className="py-2 pr-3">Feature</th><th scope="col" className="py-2 pr-3">Status</th><th scope="col" className="py-2">Note</th></tr></thead>
        <tbody>{items.map(i => (<tr key={i.area + i.feature} className="border-t border-navy-700 align-top">
          <td className="py-2 pr-3 font-medium">{cleanInline(i.area)}</td><td className="py-2 pr-3">{cleanInline(i.feature)}</td>
          <td className="py-2 pr-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${COLOR[i.status]}`}>{LABEL[i.status]}</span></td>
          <td className="py-2 text-mist-300">{cleanInline(String(i.note ?? ''))}</td></tr>))}</tbody></table></div></Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card><h2 className="font-semibold">Buyer keyword intelligence</h2>
          <Field label="Your product or competitor"><input value={seed} onChange={e => setSeed(e.target.value)} placeholder="e.g. staff wellbeing tool" /></Field>
          <ul className="mt-3 space-y-1 text-sm">{buyerKeywords(seed).map(k => <li key={k}><Link className="text-teal-glow hover:underline" to={`/searches?goal=${encodeURIComponent(k)}`}>{k}</Link></li>)}</ul>
          <h2 className="mt-5 font-semibold">Lookalike finder</h2>
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Existing customer"><input value={customer} onChange={e => setCustomer(e.target.value)} /></Field>
          <Field label="Trait (industry/country)"><input value={trait} onChange={e => setTrait(e.target.value)} /></Field></div>
          <ul className="mt-3 space-y-1 text-sm">{lookalikeQueries(customer, trait).map(k => <li key={k}><Link className="text-teal-glow hover:underline" to={`/searches?goal=${encodeURIComponent(k)}`}>{k}</Link></li>)}</ul></Card>

        <Card><h2 className="font-semibold">Geographic demand (your leads)</h2>
          {geo.length ? <ul className="mt-2 space-y-1 text-sm">{geo.slice(0, 12).map(g => <li key={g.country} className="flex justify-between gap-3"><span>{cleanInline(String(g.country ?? ''))}</span><strong>{g.count}</strong></li>)}</ul>
          : <p className="mt-2 text-sm text-mist-300">No leads yet in this workspace.</p>}
          <h2 className="mt-5 font-semibold">Audience size estimator</h2>
          <p className="text-xs text-mist-400">Estimate from your inputs only — not measured market data.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            <Field label="Reachable people"><input inputMode="numeric" value={reach} onChange={e => setReach(e.target.value)} /></Field>
            <Field label="Match %"><input inputMode="numeric" value={matchPct} onChange={e => setMatchPct(e.target.value)} /></Field>
            <Field label="In-market %"><input inputMode="numeric" value={intentPct} onChange={e => setIntentPct(e.target.value)} /></Field></div>
          <p className="mt-3 text-sm">Matched: <strong>{est.matched.toLocaleString()}</strong> · In-market now: <strong>{est.inMarket.toLocaleString()}</strong></p></Card>
      </div>

      <Card><h2 className="font-semibold">AI-search visibility tracker</h2>
        <p className="text-sm text-mist-300">Repeat the same queries on each platform and record sampled results. AI answers are personalised and dynamic — this is a documented sample, never a ranking guarantee.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Query"><input value={vq} onChange={e => setVq(e.target.value)} placeholder="best tool for…" /></Field>
          <Field label="Platform"><select value={vp} onChange={e => setVp(e.target.value)}>{['ChatGPT search','Claude','Perplexity','Google AI','Bing/Copilot','GitHub search'].map(p => <option key={p}>{p}</option>)}</select></Field>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={vm} onChange={e => setVm(e.target.checked)} /> We were mentioned</label>
          <Button onClick={addCheck}>Record check</Button></div>
        {checks.length ? <><ul className="mt-3 space-y-1 text-sm">{checks.slice(0, 20).map((c, i) => <li key={i}>{c.date} · {c.platform} · “{c.query}” — {c.mentioned ? 'mentioned' : 'not mentioned'}</li>)}</ul>
        <Button variant="ghost" className="mt-3" onClick={() => downloadText(exportFilename('visibility-checks', 'csv'), visibilityCsv(checks), 'text/csv')}>Export CSV</Button></> : null}
      </Card>
    </div>
  );
}
