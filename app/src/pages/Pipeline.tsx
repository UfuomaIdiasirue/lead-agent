import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, EmptyState, ErrorNote, Spinner } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { errorMessage } from '../lib/errors';
import { cleanInline } from '../lib/markdown';
import {
  COMPETITORS, DELIVERABILITY_CHECKLIST, EMAIL_VERIFICATION_READINESS, ENRICHMENT_WATERFALL,
  abVariants, campaignStats, crmCsv, effectiveProbability, forecast, icpFit, intentSignal,
  isOverdue, leadDeal, sequencePlan, type Deal,
} from '../lib/pipeline';
import { downloadText, exportFilename } from '../lib/s4';
import { requireSupabase } from '../lib/supabase';
import { LEAD_STAGES, type Evidence, type Lead, type LeadStage } from '../lib/types';
import ApproachPlan from '../components/ApproachPlan';
import { Link } from 'react-router-dom';

export default function PipelinePage() {
  const { current, businesses } = useWorkspace();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [edit, setEdit] = useState<Record<string, Deal>>({});
  const [selected, setSelected] = useState<string>('');
  const [abBase, setAbBase] = useState('');
  const [query, setQuery] = useState('');
  const [selEvidence, setSelEvidence] = useState<Evidence[]>([]);

  const load = useCallback(async () => {
    if (!current) return;
    setLoading(true);
    const { data, error: qErr } = await requireSupabase()
      .from('leads').select('*').eq('workspace_id', current.id).is('deleted_at', null).limit(500);
    if (qErr) setError(qErr.message); else setLeads((data ?? []) as Lead[]);
    setLoading(false);
  }, [current]);
  useEffect(() => { void load(); }, [load]);

  const f = useMemo(() => forecast(leads), [leads]);
  const stats = useMemo(() => campaignStats(leads), [leads]);
  const keywords = businesses[0]?.keywords ?? [];
  const sel = leads.find((l) => l.id === selected);
  useEffect(() => {
    if (!selected || !current) { setSelEvidence([]); return; }
    void requireSupabase().from('evidence').select('*')
      .eq('workspace_id', current.id).eq('lead_id', selected)
      .then(({ data }) => setSelEvidence((data ?? []) as Evidence[]));
  }, [selected, current]);
  const overdue = leads.filter((l) => isOverdue(l));

  async function saveDeal(lead: Lead) {
    const deal = edit[lead.id] ?? leadDeal(lead);
    const metadata = { ...(lead.metadata ?? {}), deal };
    const { error: upErr } = await requireSupabase().from('leads').update({ metadata }).eq('id', lead.id);
    if (upErr) { setError(errorMessage(upErr, 'Could not save deal.')); return; }
    setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, metadata } : l)));
    setNotice(`Deal saved for ${cleanInline(lead.name)} — forecast updated.`);
  }
  async function moveStage(lead: Lead, stage: LeadStage) {
    const { error: upErr } = await requireSupabase().from('leads').update({ stage }).eq('id', lead.id);
    if (upErr) { setError(errorMessage(upErr, 'Could not move stage.')); return; }
    setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, stage } : l)));
  }

  async function deleteItem(lead: Lead) {
    if (!window.confirm(`Delete “${cleanInline(lead.name)}” from your pipeline and leads?`)) return;
    const { error: delErr } = await requireSupabase().from('leads')
      .update({ deleted_at: new Date().toISOString() }).eq('id', lead.id);
    if (delErr) { setError('Could not delete that item. Please try again.'); return; }
    setLeads((prev) => prev.filter((l) => l.id !== lead.id));
    if (selected === lead.id) setSelected('');
    setNotice(`Deleted “${cleanInline(lead.name)}”.`);
  }

  if (!current) return null;
  if (loading) return <Spinner label="Loading pipeline…" />;
  return (
    <div className="space-y-5">
      <div>
        <h1>Sales pipeline</h1>
        <p className="text-sm text-mist-300">Simple flow, left to right:</p>
        <ol className="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold">
          <li><Link className="rounded-full bg-teal-500/15 px-3 py-1.5 text-teal-glow" to="/searches">1. Search</Link></li>
          <li aria-hidden>→</li><li><Link className="rounded-full bg-navy-800 px-3 py-1.5" to="/leads">2. Lead</Link></li>
          <li aria-hidden>→</li><li><span className="rounded-full bg-navy-800 px-3 py-1.5">3. Contact</span></li>
          <li aria-hidden>→</li><li><span className="rounded-full bg-navy-800 px-3 py-1.5">4. Approach plan</span></li>
          <li aria-hidden>→</li><li><span className="rounded-full bg-navy-800 px-3 py-1.5">5. Next step</span></li>
        </ol>
        <label className="sr-only" htmlFor="pipeline-search">Search pipeline</label>
        <input id="pipeline-search" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Search pipeline by name…" className="mt-4 max-w-md" />
      </div>
      <ErrorNote message={error} />
      {notice && <p role="status" className="rounded-xl bg-navy-800 p-3 text-sm">{cleanInline(notice ?? '')}</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[['Open deals', f.openDeals], ['Open value', f.openValue], ['Weighted forecast', f.weighted], ['Won value', f.wonValue], ['Overdue next steps', f.overdueNextSteps]].map(([k, v]) => (
          <Card key={String(k)}><p className="text-xs uppercase tracking-wide text-mist-400">{k}</p><p className="text-2xl font-bold">{v}</p></Card>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => downloadText(exportFilename('pipeline-crm', 'csv'), crmCsv(leads), 'text/csv')}>Export CRM CSV (HubSpot/Pipedrive)</Button>
      </div>
      {overdue.length > 0 && (
        <Card><h2 className="font-semibold">Tasks due / overdue ({overdue.length})</h2>
          <ul className="mt-2 list-disc pl-5 text-sm">{overdue.map((l) => <li key={l.id}>{cleanInline(l.name)} — {cleanInline(leadDeal(l).nextStep || 'Follow up')} (due {leadDeal(l).nextStepDate})</li>)}</ul>
        </Card>
      )}
      {leads.length === 0 ? (
        <EmptyState title="No leads yet" body="Run a search first — leads appear here as pipeline deals you can value, forecast and follow up." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          {LEAD_STAGES.map(({ value: stage, label }) => (
            <section key={stage} aria-label={label} className="space-y-3">
              <h2 className="font-semibold">{label} ({leads.filter((l) => l.stage === stage).length})</h2>
              {leads.filter((l) => l.stage === stage && (!query.trim() || cleanInline(l.name).toLowerCase().includes(query.trim().toLowerCase()))).slice(0, 30).map((lead) => {
                const deal = edit[lead.id] ?? leadDeal(lead);
                const fit = icpFit(lead, keywords);
                const set = (patch: Partial<Deal>) => setEdit((p) => ({ ...p, [lead.id]: { ...deal, ...patch } }));
                return (
                  <Card key={lead.id}>
                    <button type="button" className="text-left font-semibold hover:underline" onClick={() => setSelected(lead.id)}>{cleanInline(lead.name)}</button>
                    <p className="text-xs text-mist-400">{intentSignal(lead)} · Customer fit {fit.score}/100 · win {effectiveProbability(lead)}%</p>
                    <label className="mt-3 block text-sm font-semibold">Next step
                      <input className="mt-1 w-full" value={deal.nextStep} placeholder="e.g. Send approved message"
                        onChange={(e) => set({ nextStep: e.target.value })} /></label>
                    <label className="mt-2 block text-sm">Next step date
                      <input type="date" className="mt-1 w-full" value={deal.nextStepDate}
                        onChange={(e) => set({ nextStepDate: e.target.value })} /></label>
                    <details className="mt-2">
                      <summary className="text-sm">Deal details (optional)</summary>
                    <div className="mt-2 grid grid-cols-2 gap-2 pb-2 text-sm">
                      <label>Value<input type="number" min="0" className="w-full rounded-lg bg-navy-900 p-2" value={deal.value || ''} placeholder="You set this" onChange={(e) => set({ value: Number(e.target.value) || 0 })} /></label>
                      <label>Currency<input className="w-full rounded-lg bg-navy-900 p-2" value={deal.currency} placeholder="USD" onChange={(e) => set({ currency: e.target.value })} /></label>
                      <label>Probability %<input type="number" min="0" max="100" className="w-full rounded-lg bg-navy-900 p-2" value={deal.probability || ''} placeholder={String(effectiveProbability(lead))} onChange={(e) => set({ probability: Number(e.target.value) || 0 })} /></label>
                      <label>Close date<input type="date" className="w-full rounded-lg bg-navy-900 p-2" value={deal.closeDate} onChange={(e) => set({ closeDate: e.target.value })} /></label>
                      <label>Owner<input className="w-full rounded-lg bg-navy-900 p-2" value={deal.owner} onChange={(e) => set({ owner: e.target.value })} /></label>
                      <label>Campaign<input className="w-full rounded-lg bg-navy-900 p-2" value={deal.campaign} onChange={(e) => set({ campaign: e.target.value })} /></label>
                      <label>Booking link<input className="w-full rounded-lg bg-navy-900 p-2" value={deal.bookingLink} placeholder="https://cal.com/…" onChange={(e) => set({ bookingLink: e.target.value })} /></label>
                    </div>
                    </details>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button onClick={() => void saveDeal(lead)}>Save next step</Button>
                      <Button variant="ghost" onClick={() => setSelected(lead.id)}>Approach plan</Button>
                      <Button variant="danger" onClick={() => void deleteItem(lead)}>Delete</Button>
                      <label className="text-sm">Stage
                        <select className="ml-1 rounded-lg bg-navy-900 p-2" value={lead.stage} onChange={(e) => void moveStage(lead, e.target.value as LeadStage)}>
                          {LEAD_STAGES.map((s) => <option key={s.value} value={s.value}>{cleanInline(String(s.label ?? ''))}</option>)}
                        </select>
                      </label>
                    </div>
                  </Card>
                );
              })}
            </section>
          ))}
        </div>
      )}
      {sel ? <ApproachPlan lead={sel} evidence={selEvidence} business={businesses[0]} /> : null}
      <details className="rounded-2xl border border-navy-700 bg-navy-900/60 px-5 py-2">
        <summary>Follow-up plan, campaigns and competitor notes</summary>
      <div className="grid gap-4 pb-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Follow-up plan{sel ? ` — ${cleanInline(sel.name)}` : ''}</h2>
          <p className="text-sm text-mist-300">Tap Approach plan on any lead. You approve and send everything yourself.</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
            {sequencePlan(sel ? cleanInline(sel.name) : 'your lead').map((s) => <li key={s.day}>Day {s.day} · {s.channel}: {cleanInline(String(s.action ?? ''))}</li>)}
          </ol>
          <label className="mt-3 block text-sm">A/B draft variants — paste an opener
            <textarea className="mt-1 w-full rounded-lg bg-navy-900 p-2" rows={3} value={abBase} onChange={(e) => setAbBase(e.target.value)} placeholder="Your opener…" />
          </label>
          {abBase && <div className="mt-2 space-y-1 text-sm"><p><strong>A:</strong> {abVariants(abBase).a}</p><p><strong>B:</strong> {abVariants(abBase).b}</p></div>}
        </Card>
        <Card>
          <h2 className="font-semibold">Campaign analytics</h2>
          {stats.length === 0 ? <p className="text-sm">No campaigns yet — set Campaign on a deal.</p> : (
            <ul className="mt-2 space-y-1 text-sm">{stats.map((s) => <li key={s.campaign}>{cleanInline(s.campaign)}: {s.leads} leads, {s.customers} customers, {s.conversionPct}% conversion, value {s.value}</li>)}</ul>
          )}
          <h3 className="mt-4 font-semibold">Enrichment waterfall (public only)</h3>
          <ul className="list-disc pl-5 text-sm">{ENRICHMENT_WATERFALL.map((x) => <li key={x}>{cleanInline(x)}</li>)}</ul>
          <h3 className="mt-4 font-semibold">Deliverability checklist</h3>
          <ul className="list-disc pl-5 text-sm">{DELIVERABILITY_CHECKLIST.map((x) => <li key={x}>{cleanInline(x)}</li>)}</ul>
          <h3 className="mt-4 font-semibold">Email verification readiness</h3>
          <ul className="list-disc pl-5 text-sm">{EMAIL_VERIFICATION_READINESS.map((x) => <li key={x}>{cleanInline(x)}</li>)}</ul>
        </Card>
      </div>
      <Card>
        <h2 className="font-semibold">Competitor gap — checked 23 Dec 2026 (public pages)</h2>
        <div className="overflow-x-auto"><table className="mt-2 w-full text-left text-sm">
          <caption className="sr-only">Competitor features versus Lead Agent</caption>
          <thead><tr><th scope="col" className="p-2">Competitor</th><th scope="col" className="p-2">Known for</th><th scope="col" className="p-2">Lead Agent approach</th></tr></thead>
          <tbody>{COMPETITORS.map((c) => <tr key={c.name} className="border-t border-navy-800"><th scope="row" className="p-2">{cleanInline(String(c.name ?? ''))}</th><td className="p-2">{cleanInline(String(c.knownFor ?? ''))}</td><td className="p-2">{cleanInline(String(c.leadAgent ?? ''))}</td></tr>)}</tbody>
        </table></div>
        <p className="mt-2 text-sm text-mist-300">Not added, on purpose: bought contact databases, guessed emails, inbox warmup pools, auto-sending at volume, logged-in scraping — spam/legal risk and against your approve-before-send rule.</p>
      </Card>
      </details>
    </div>
  );
}
