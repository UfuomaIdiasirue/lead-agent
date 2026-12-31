import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { friendlyError } from '../lib/friendlyError';
import { Link } from 'react-router-dom';
import { Button, Card, ErrorNote, Field, Spinner, NoWorkspace } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { errorMessage } from '../lib/errors';
import { currencyForCountry, displayName, formatDateForCountry, formatMoney, formatNumber, plainLabel, plainSourceLabel, plural } from '../lib/format';
import { cleanInline } from '../lib/markdown';
import {
  ABANDONED_CADENCE, AFFILIATE_PLAYBOOK, REFERRAL_ASK, REVENUE_LEVERS, TESTIMONIAL_ASK,
  affiliateTotals, checkoutLinks, conversionRevenue, dailyRevenue, experimentWinner,
  hotLeadsPage, offerSummary, priceLadder, readRevenue, revenueMath, sourceRoi, variantStats,
  type RevenueState,
} from '../lib/revenue';
import { FREE_AD_CHANNELS, adDraft, adStats, postingPlan, utmLink } from '../lib/freeAds';
import { requireSupabase } from '../lib/supabase';
import type { Business, Evidence, Lead } from '../lib/types';
import { draftPlaceholders, normalizeDraftStatus } from '../lib/outreach';
import { buildLeadDataset } from '../lib/leadDataset';

/** Clean a generated/saved draft for display and copying: proper
 *  tracking tags, no double full stops, no repeated sentence. */
function cleanDraftText(text: string): string {
  let out = cleanInline(text)
    .replace(/bestieconnect/gi, 'BestieConnect')
    .replace(/utm[ _]source\s*=\s*lead[ -]agent/gi, 'utm_source=lead-agent')
    .replace(/utm[ _]medium\s*=\s*free[ -]ad/gi, 'utm_medium=free-ad')
    .replace(/utm[ _]campaign\s*=\s*/gi, 'utm_campaign=')
    .replace(/\.{2,}(?!\.)/g, '.');
  const sentences = out.split(/(?<=[.!?])\s+/);
  const seen = new Set<string>();
  out = sentences.filter((sentence) => {
    const key = sentence.trim().toLowerCase();
    if (key.length > 25 && seen.has(key)) return false;
    seen.add(key); return true;
  }).join(' ');
  return out;
}
const noDot = (v: unknown) => cleanDraftText(String(v ?? '')).replace(/\.+$/, '');

const num = (v: string) => Math.max(0, Number(v) || 0);
const uid = () => Math.random().toString(36).slice(2, 10);
interface DraftRow { id: string; lead_id: string; subject: string | null; body: string; status: string; created_at: string }

export default function RevenuePage() {
  const { current, businesses, businessesLoading, refresh } = useWorkspace();
  const { user } = useAuth();
  const [bizId, setBizId] = useState('');
  const [leads, setLeads] = useState<Lead[]>([]);
  const [evidence, setEvidence] = useState<Record<string, Evidence[]>>({});
  const [searchModeByLead, setSearchModeByLead] = useState<Record<string, string | undefined>>({});
  const [drafts, setDrafts] = useState<DraftRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [state, setState] = useState<RevenueState | null>(null);
  const [entry, setEntry] = useState({ date: new Date().toLocaleDateString('en-CA'), amount: '', source: '', note: '' });
  const [aff, setAff] = useState({ name: '', link: '', commissionPct: '' });
  const [testi, setTesti] = useState({ name: '', quote: '', permission: false });
  const [adKey, setAdKey] = useState('product_hunt');
  const [adCat, setAdCat] = useState('');
  const [adLink, setAdLink] = useState('');
  const [adAudience, setAdAudience] = useState('');
  const [adProof, setAdProof] = useState('');
  const [country, setCountry] = useState('');

  const biz: Business | undefined = businesses.find((b) => b.id === bizId) ?? businesses[0];
  const latestRef = useRef<RevenueState | null>(null);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const approveBusyRef = useRef<Set<string>>(new Set());
  const loadGenRef = useRef(0);
  const workspaceRef = useRef<string | null>(null);
  workspaceRef.current = current?.id ?? null;
  useEffect(() => { if (biz && bizId !== biz.id) setBizId(biz.id); }, [biz, bizId]);
  useEffect(() => {
    if (biz) { const r = readRevenue(biz.icp); latestRef.current = r; setState(r); }
  }, [biz?.id]); // eslint-disable-line
  useEffect(() => { if (state) latestRef.current = state; }, [state]);
  // Currency and dates follow the workspace country (profile first,
  // then the business's own geography). Targets stay blank/user-set.
  useEffect(() => {
    if (biz?.icp?.geographies) setCountry((v) => v || biz.icp.geographies!.split(/[,;/]/)[0].trim());
    if (biz?.website_url) setAdLink((v) => v || biz.website_url!);
    if (biz?.icp?.who_uses) setAdAudience((v) => v || biz.icp.who_uses!);
  }, [biz?.id, biz?.website_url, biz?.icp?.geographies, biz?.icp?.who_uses]);
  useEffect(() => {
    if (!user) return;
    let live = true;
    requireSupabase().from('profiles').select('country').eq('id', user.id).maybeSingle()
      .then(({ data }) => { if (live && data?.country) setCountry(String(data.country)); }, () => {});
    return () => { live = false; };
  }, [user]);
  const money = (n: number) => formatMoney(n, country);
  const day = (d: string) => formatDateForCountry(d, country);
  const currency = currencyForCountry(country);

  const load = useCallback(async () => {
    if (!current) return;
    const gen = ++loadGenRef.current;
    const ws = current.id;
    setLoading(true);
    const db = requireSupabase();
    const [leadRes, draftRes] = await Promise.all([
      db.from('leads').select('*').eq('workspace_id', ws).is('deleted_at', null)
        .order('score', { ascending: false, nullsFirst: false }).limit(300),
      db.from('outreach_drafts').select('id,lead_id,subject,body,status,created_at')
        .eq('workspace_id', ws)
        .order('created_at', { ascending: false }).limit(20),
    ]);
    if (gen !== loadGenRef.current || workspaceRef.current !== ws) return;
    if (leadRes.error) setError(friendlyError(leadRes.error));
    else {
      const list = (leadRes.data ?? []) as Lead[];
      setLeads(list);
      if (list.length) {
        const [{ data: ev }, { data: searchRows }, { data: lsRows }] = await Promise.all([
          db.from('evidence').select('*').eq('workspace_id', ws).in('lead_id', list.map((l) => l.id)),
          db.from('searches').select('id, mode, plan').eq('workspace_id', ws),
          db.from('lead_searches').select('lead_id, search_id').eq('workspace_id', ws).limit(1000),
        ]);
        if (gen !== loadGenRef.current || workspaceRef.current !== ws) return;
        const grouped: Record<string, Evidence[]> = {};
        for (const row of (ev ?? []) as Evidence[]) (grouped[row.lead_id] ??= []).push(row);
        setEvidence(grouped);
        const modes: Record<string, string> = {};
        for (const r of (searchRows ?? []) as { id: string; mode: string; plan?: { mode?: string } }[]) {
          modes[r.id] = r.plan?.mode || r.mode;
        }
        const byLead: Record<string, string | undefined> = {};
        for (const r of (lsRows ?? []) as { lead_id: string; search_id: string }[]) byLead[r.lead_id] = modes[r.search_id];
        setSearchModeByLead(byLead);
      } else { setEvidence({}); setSearchModeByLead({}); }
    }
    setDrafts(((draftRes.data ?? []) as DraftRow[]).filter((d) => normalizeDraftStatus(d.status, d.body) === 'draft'));
    setLoading(false);
  }, [current]);
  useEffect(() => { void load(); }, [load]);

  // Same deduped dataset as Home/Leads: totals, hot leads and sources agree.
  const dataset = useMemo(
    () => buildLeadDataset(leads, evidence, (biz?.keywords ?? []).slice(0, 3).join(' '), searchModeByLead),
    [leads, evidence, biz, searchModeByLead]);
  const dedupedLeads = dataset.leads;
  const bizLeads = useMemo(
    () => (biz ? dedupedLeads.filter((l) => !l.business_id || l.business_id === biz.id) : dedupedLeads),
    [dedupedLeads, biz],
  );

  /** Serialized transform-save (same contract as Growth): compute from
   * the latest state, run saves one by one, re-read icp fresh and
   * change only `revenue` — Growth/Settings icp keys are never
   * overwritten by a stale copy. */
  function save(transform: (prev: RevenueState) => RevenueState, msg: string) {
    if (!biz || !latestRef.current) return;
    const bizId = biz.id;
    const ws = current?.id;
    const next = transform(latestRef.current);
    latestRef.current = next;
    setState(next);
    saveChainRef.current = saveChainRef.current.then(async () => {
      const db = requireSupabase();
      const { data: freshRow, error: readErr } = await db
        .from('businesses').select('icp').eq('id', bizId).maybeSingle();
      if (readErr || !freshRow) {
        setError('Could not save revenue data — nothing was overwritten. Check your connection and try again.');
        return;
      }
      const icp = { ...((freshRow.icp as Record<string, unknown> | null) ?? {}), revenue: next };
      let q = db.from('businesses').update({ icp }).eq('id', bizId);
      if (ws) q = q.eq('workspace_id', ws);
      const { error: upErr } = await q;
      if (upErr) {
        setError(errorMessage(upErr, 'Could not save revenue data.'));
        if (latestRef.current === next) {
          const back = readRevenue(freshRow.icp);
          latestRef.current = back; setState(back);
        }
        return;
      }
      const { data: check } = await db
        .from('businesses').select('icp').eq('id', bizId).maybeSingle();
      const saved = readRevenue((check as { icp?: unknown } | null)?.icp);
      setNotice(JSON.stringify(saved) === JSON.stringify(next)
        ? `${msg} Saved.`
        : `${msg} Saved, but read-back differed — reload to check.`);
      await refresh(ws);
    }).catch(() => setError('Could not save revenue data.'));
  }

  async function approveDraft(d: DraftRow) {
    if (!current || approveBusyRef.current.has(d.id) || draftPlaceholders(d.body).length) return;
    approveBusyRef.current.add(d.id);
    try {
    const { data, error: upErr } = await requireSupabase().from('outreach_drafts')
      .update({ status: 'approved', approved_by: user?.id ?? null, approved_at: new Date().toISOString() })
      .eq('id', d.id).eq('workspace_id', current.id).select('id');
    if (upErr) { setError(errorMessage(upErr, 'Could not approve draft.')); return; }
    if (!data?.length) {
      setError('That draft already changed — reloading the list. Check it in Messages to approve before sending.');
      setDrafts((prev) => prev.filter((x) => x.id !== d.id));
      return;
    }
    setDrafts((prev) => prev.filter((x) => x.id !== d.id));
    setNotice('Approved. Send it yourself from Outreach.');
    } finally { approveBusyRef.current.delete(d.id); }
  }

  if (!current) return <NoWorkspace />;
  if (businessesLoading) return <Spinner label="Loading revenue…" />;
  if (businesses.length === 0) {
    const hotPage0 = hotLeadsPage(dedupedLeads, new Date(), 10, '', evidence, searchModeByLead); const hot0 = hotPage0.shown; const roi0 = sourceRoi(dedupedLeads);
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">Revenue</h1>
        <p className="rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-sm text-amber-100">No business added yet in this workspace, so offer/target tracking is off — but your {plural(dedupedLeads.length, 'saved lead')} still count below. <Link to="/settings" className="font-semibold underline">Add what you sell</Link></p>
        <Card><h2 className="font-semibold">Hot leads ({hotPage0.total} of {plural(dedupedLeads.length, 'lead')})</h2>
        {hotPage0.showingLabel ? <p className="text-sm text-mist-300">{hotPage0.showingLabel}</p> : null}
        {hot0.length===0?<p className="mt-2 text-sm text-mist-400">No hot leads yet — hot means real buying intent or a reply. <Link className="text-teal-glow hover:underline" to="/searches">Find customers</Link></p>:<ul className="mt-2 space-y-1 text-sm">{hot0.map(h=><li key={h.lead.id}>{displayName(cleanInline(h.lead.name))} · Hot · sales score {h.hotScore}/100</li>)}</ul>}
        <p className="mt-2 text-sm">Recorded from leads: {money(conversionRevenue(dedupedLeads))} · Drafts waiting: {plural(drafts.length, 'draft')}</p>
        {roi0.length?<p className="mt-1 text-sm text-mist-300">Sources: {roi0.map(r=>`${plainSourceLabel(r.source)} ${r.leads}`).join(' · ')}. One lead can count under more than one source.</p>:null}</Card>
      </div>
    );
  }
  if (!biz || !state) return <Spinner label="Loading revenue…" />;

  const math = revenueMath(state.dailyTarget, state.calc.price || state.offer.price, state.calc.replyRatePct, state.calc.closeRatePct);
  const daily = dailyRevenue(state.log, state.dailyTarget);
  const approvableDrafts = drafts.filter((d) => draftPlaceholders(d.body).length === 0);
  const needsFilling = drafts.length - approvableDrafts.length;
  const hotPage = hotLeadsPage(bizLeads, new Date(), 10, (biz.keywords ?? []).slice(0, 3).join(' '), evidence, searchModeByLead);
  const hot = hotPage.shown;
  const roi = sourceRoi(bizLeads);
  const links = checkoutLinks(state.offer);
  const affTotals = affiliateTotals(state.affiliates);
  const leadName = (id: string) => cleanInline(dedupedLeads.find((l) => l.id === id)?.name ?? leads.find((l) => l.id === id)?.name ?? 'Lead');
  const set = (patch: Partial<RevenueState>) =>
    setState((prev) => (prev ? { ...prev, ...patch } : prev));
  const setOffer = (patch: Partial<RevenueState['offer']>) =>
    setState((prev) => (prev ? { ...prev, offer: { ...prev.offer, ...patch } } : prev));

  return (
    <div className="space-y-5">
      <header>
        <h1>{state.dailyTarget>0?`Revenue — ${money(state.dailyTarget)} a day`:'Revenue — set your daily target'}</h1>
        <p className="mt-1 text-sm text-mist-300">
{state.dailyTarget>0?`No one can guarantee ${money(state.dailyTarget)} a day.`:'Your target starts blank — you set it.'} Track your offer, hot leads and daily total here.
        </p>
      </header>
      <ErrorNote message={error} />
      {notice ? <p role="status" className="rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100">{cleanInline(notice ?? '')}</p> : null}

      <div className="flex flex-wrap items-end gap-3">
        <Field label="Business">
          <select value={biz.id} onChange={(e) => setBizId(e.target.value)} className="block">
            {businesses.map((b) => <option key={b.id} value={b.id}>{cleanInline(String(b.name ?? '')).replace(/bestieconnect/gi, 'BestieConnect')}</option>)}
          </select>
        </Field>
        {loading ? <span className="text-sm text-mist-400">Loading leads…</span> : null}
      </div>

      {/* Daily dashboard */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[
          ['Today', `${money(daily.today)} / ${money(state.dailyTarget)}`],
          ['Today progress', `${daily.todayPct}%`],
          ['Gap today', money(daily.gapToday)],
          ['Last 7 days avg/day', money(daily.last7Avg)],
          ['Best day', daily.bestDay ? `${money(daily.bestDay.amount)} (${day(daily.bestDay.date)})` : '—'],
        ].map(([k, v]) => (
          <Card key={k}><p className="text-xs uppercase tracking-wide text-mist-400">{k}</p><p className="text-xl font-bold">{v}</p></Card>
        ))}
      </div>
      <div className="h-3 overflow-hidden rounded-full bg-navy-800" role="progressbar" aria-valuenow={daily.todayPct} aria-valuemin={0} aria-valuemax={100} aria-label="Today revenue progress">
        <div className="h-full bg-teal-500" style={{ width: `${daily.todayPct}%` }} />
      </div>
      <p className="text-sm text-mist-300">
        Recorded from leads: {money(conversionRevenue(bizLeads))}.
        {daily.bySource.length ? ` Log by source: ${daily.bySource.map((s) => `${plainSourceLabel(s.source)} ${money(s.amount)}`).join(' · ')}` : ''}
      </p>

      <Card>
        <h2 className="font-semibold">Log revenue received</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <Field label="Date" hint={entry.date ? day(entry.date) : undefined}><input type="date" className="w-full" value={entry.date} onChange={(e) => setEntry({ ...entry, date: e.target.value })} /></Field>
          <Field label={`Amount${currency ? ` (${currency})` : ''}`}><input type="number" min="0" className="w-full" value={entry.amount} placeholder="You enter this" onChange={(e) => setEntry({ ...entry, amount: e.target.value })} /></Field>
          <Field label="Source"><input className="w-full" value={entry.source} placeholder="Paystack / partner / outreach…" onChange={(e) => setEntry({ ...entry, source: e.target.value })} /></Field>
          <Field label="Note"><input className="w-full" value={entry.note} onChange={(e) => setEntry({ ...entry, note: e.target.value })} /></Field>
        </div>
        <Button className="mt-3" disabled={!entry.date || !(num(entry.amount) > 0)}
          onClick={() => save((prev) => ({ ...prev, log: [{ id: uid(), date: entry.date, amount: num(entry.amount), source: entry.source.trim(), note: entry.note.trim() }, ...prev.log] }), 'Revenue logged.')}>
          Log revenue
        </Button>
        {state.log.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm">
            {state.log.slice(0, 8).map((e) => (
              <li key={e.id} className="flex flex-wrap gap-2">
                <span>{day(e.date)} — {money(e.amount)}{e.source ? ` via ${plainSourceLabel(e.source)}` : ''}{e.note ? ` (${cleanInline(e.note)})` : ''}</span>
                <button type="button" className="text-red-300 hover:underline" onClick={() => save((prev) => ({ ...prev, log: prev.log.filter((x) => x.id !== e.id) }), 'Entry removed.')}>Remove</button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Calculator */}
      <Card>
        <h2 className="font-semibold">{state.dailyTarget > 0 ? `What ${money(state.dailyTarget)} a day takes` : 'What your daily target takes'}</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <Field label={`Daily target${currency ? ` (${currency})` : ''}`} hint="Change any time.">
            <input type="number" min="0" className="w-full" value={state.dailyTarget || ''} onChange={(e) => set({ dailyTarget: num(e.target.value) })} />
          </Field>
          <Field label={`Your price${currency ? ` (${currency})` : ''}`} hint="Per sale.">
            <input type="number" min="0" className="w-full" value={state.calc.price || ''} placeholder="You set this" onChange={(e) => set({ calc: { ...state.calc, price: num(e.target.value) } })} />
          </Field>
          <Field label="Reply rate %" hint="Share who reply.">
            <input type="number" min="0" max="100" className="w-full" value={state.calc.replyRatePct || ''} placeholder="e.g. your real rate" onChange={(e) => set({ calc: { ...state.calc, replyRatePct: num(e.target.value) } })} />
          </Field>
          <Field label="Close rate %" hint="Share who buy.">
            <input type="number" min="0" max="100" className="w-full" value={state.calc.closeRatePct || ''} placeholder="e.g. your real rate" onChange={(e) => set({ calc: { ...state.calc, closeRatePct: num(e.target.value) } })} />
          </Field>
        </div>
        <Button className="mt-3" onClick={() => save((prev) => ({ ...prev, dailyTarget: state.dailyTarget, calc: state.calc }), 'Calculator saved.')}>Save calculator</Button>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[
            ['Sales / day', math.salesPerDay], ['Conversations / day', math.conversationsPerDay],
            ['Outreach / day', math.outreachPerDay], ['Fresh leads / day', math.leadsPerDay],
            [`Pipeline in play${currency ? ` (${currency})` : ''}`, math.pipelineValueNeeded],
          ].map(([k, v]) => (
            <div key={String(k)} className="rounded-xl bg-navy-800 p-3">
              <p className="text-xs uppercase tracking-wide text-mist-400">{k}</p>
              <p className="text-xl font-bold">{v === null ? '—' : String(k).startsWith('Pipeline') ? money(Number(v)) : formatNumber(Number(v))}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm">{cleanInline(math.verdict)}</p>
        <p className="mt-1 text-sm text-mist-300">
          Monthly target: {money(math.monthlyTarget)}.
          {priceLadder(state.dailyTarget).length
            ? <> Price options: {priceLadder(state.dailyTarget).map((r) => `${money(r.price)} → ${plural(r.salesPerDay, 'sale')} a day`).join(' · ')}. Higher price means fewer buyers needed.</>
            : ' Set a daily target to see price options.'}
        </p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">{REVENUE_LEVERS.map((x) => <li key={x}>{cleanInline(x)}</li>)}</ul>
      </Card>

      {/* Hot leads + approve queue */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Hot leads today ({hotPage.total})</h2>
          <p className="text-sm text-mist-300">Work these first.{hotPage.showingLabel ? ` ${hotPage.showingLabel}` : ''}</p>
          {hot.length === 0 ? <p className="mt-2 text-sm">No hot leads yet — hot means real buying intent in the proof, or a reply. Work the warm leads in <Link className="text-teal-glow hover:underline" to="/leads">Leads</Link>.</p> : (
            <ol className="mt-2 space-y-2 text-sm">
              {hot.map((h) => (
                <li key={h.lead.id} className="rounded-xl border border-navy-700 p-3">
                  <Link to="/leads" className="font-semibold text-teal-glow hover:underline">{displayName(cleanInline(h.lead.name))}</Link>
                  <span className="text-mist-400"> · Hot · sales score {h.hotScore}/100 · {plainLabel(h.lead.stage)}</span>
                  <p className="text-mist-300">{cleanInline(h.reasons.join(' · ')) || 'Open lead'}</p>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <Card>
          <h2 className="font-semibold">Outreach to approve ({approvableDrafts.length})</h2>
          <p className="text-sm text-mist-300">Approve here, then send it yourself.{needsFilling ? ' ' + plural(needsFilling, 'more draft') + (needsFilling === 1 ? ' still needs filling first and is not counted above.' : ' still need filling first and are not counted above.') : ''}</p>
          {drafts.length === 0 ? <p className="mt-2 text-sm">No drafts waiting.</p> : (
            <ul className="mt-2 space-y-2 text-sm">
              {drafts.map((d) => (
                <li key={d.id} className="rounded-xl border border-navy-700 p-3">
                  <p className="font-semibold">{leadName(d.lead_id)}{d.subject ? ` — ${cleanInline(d.subject)}` : ''}</p>
                  <p className="mt-1 line-clamp-3 text-mist-300">{cleanInline(d.body)}</p>
                  {draftPlaceholders(d.body).length ? (
                    <p className="mt-1 text-sm text-amber-200">Still to fill: {draftPlaceholders(d.body).join(', ')}. Fill these in Messages to approve first — this cannot be approved yet.</p>
                  ) : null}
                  <Button className="mt-2" disabled={draftPlaceholders(d.body).length > 0}
                    title={draftPlaceholders(d.body).length ? 'Fill the placeholders first' : ''}
                    onClick={() => void approveDraft(d)}>Approve</Button>
                </li>
              ))}
            </ul>
          )}
          <h3 className="mt-4 font-semibold">Best sources</h3>
          {roi.length === 0 ? <p className="text-sm">No recorded conversions yet.</p> : (
            <ul className="mt-1 space-y-1 text-sm">
              {roi.slice(0, 8).map((r) => <li key={r.source}>{plainSourceLabel(r.source)}: {plural(r.leads, 'lead')}, {plural(r.customers, 'customer')}, {money(r.revenue)} recorded</li>)}
            </ul>
          )}
        </Card>
      </div>

      {/* Offer builder */}
      <Card>
        <h2 className="font-semibold">Offer and checkout links</h2>
        <p className="text-sm text-mist-300">Your price, your checkout links (Stripe, Paystack, Flutterwave, Gumroad). Lead Agent does not take payments.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Product / offer"><input className="w-full" value={state.offer.product} placeholder="What they get" onChange={(e) => setOffer({ product: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Price"><input type="number" min="0" className="w-full" value={state.offer.price || ''} placeholder="You set this" onChange={(e) => setOffer({ price: num(e.target.value) })} /></Field>
            <Field label="Currency"><input className="w-full" value={state.offer.currency} placeholder={currency || 'Your currency'} onChange={(e) => setOffer({ currency: e.target.value })} /></Field>
          </div>
          <Field label="Guarantee"><input className="w-full" value={state.offer.guarantee} placeholder="Only what you will honour" onChange={(e) => setOffer({ guarantee: e.target.value })} /></Field>
          <Field label="Bonus"><input className="w-full" value={state.offer.bonus} onChange={(e) => setOffer({ bonus: e.target.value })} /></Field>
          <Field label="Urgency (true only)"><input className="w-full" value={state.offer.urgency} placeholder="e.g. 3 onboarding slots this week — if true" onChange={(e) => setOffer({ urgency: e.target.value })} /></Field>
          <Field label="Upsell"><input className="w-full" value={state.offer.upsell} placeholder="Bigger/faster version" onChange={(e) => setOffer({ upsell: e.target.value })} /></Field>
          <Field label="Upsell price"><input type="number" min="0" className="w-full" value={state.offer.upsellPrice || ''} onChange={(e) => setOffer({ upsellPrice: num(e.target.value) })} /></Field>
          <Field label="Cross-sell"><input className="w-full" value={state.offer.crossSell} placeholder="Goes well with…" onChange={(e) => setOffer({ crossSell: e.target.value })} /></Field>
          <Field label="Stripe checkout link"><input className="w-full" value={state.offer.checkoutStripe} placeholder="https://buy.stripe.com/…" onChange={(e) => setOffer({ checkoutStripe: e.target.value })} /></Field>
          <Field label="Paystack checkout link"><input className="w-full" value={state.offer.checkoutPaystack} placeholder="https://paystack.com/pay/…" onChange={(e) => setOffer({ checkoutPaystack: e.target.value })} /></Field>
          <Field label="Flutterwave checkout link"><input className="w-full" value={state.offer.checkoutFlutterwave} placeholder="https://flutterwave.com/pay/…" onChange={(e) => setOffer({ checkoutFlutterwave: e.target.value })} /></Field>
          <Field label="Gumroad link"><input className="w-full" value={state.offer.checkoutGumroad} placeholder="https://…gumroad.com/l/…" onChange={(e) => setOffer({ checkoutGumroad: e.target.value })} /></Field>
        </div>
        {links.some((l) => !l.valid) && <p className="mt-2 text-sm text-red-300">Fix invalid checkout links before sharing.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => save((prev) => ({ ...prev, offer: state.offer }), 'Offer saved.')}>Save offer</Button>
          <Button variant="ghost" onClick={() => { void navigator.clipboard.writeText(cleanDraftText(offerSummary({ ...state.offer, currency: state.offer.currency || currency }, biz.name))); setNotice('Offer summary copied.'); }}>Copy offer summary</Button>
          {links.filter((l) => l.valid).map((l) => (
            <a key={l.provider} href={l.url} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center rounded-lg border border-navy-600 px-4 py-2 text-sm hover:border-teal-glow">Test {l.provider} link</a>
          ))}
        </div>
        <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-navy-800 p-3 text-sm">{cleanDraftText(offerSummary({ ...state.offer, currency: state.offer.currency || currency }, biz.name))}</pre>
      </Card>

      {/* Affiliates + experiment */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Affiliate / partner tracker</h2>
          <p className="text-sm text-mist-300">{plural(affTotals.sales, 'sale')} · {money(affTotals.revenue)} revenue · {money(affTotals.owed)} commission owed.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Field label="Partner name"><input className="w-full" value={aff.name} onChange={(e) => setAff({ ...aff, name: e.target.value })} /></Field>
            <Field label="Their tracked link"><input className="w-full" value={aff.link} placeholder="https://…" onChange={(e) => setAff({ ...aff, link: e.target.value })} /></Field>
            <Field label="Commission %"><input type="number" min="0" max="100" className="w-full" value={aff.commissionPct} onChange={(e) => setAff({ ...aff, commissionPct: e.target.value })} /></Field>
          </div>
          <Button className="mt-3" disabled={!aff.name.trim()} onClick={() => {
            save((prev) => ({ ...prev, affiliates: [...prev.affiliates, { id: uid(), name: aff.name.trim(), link: aff.link.trim(), commissionPct: num(aff.commissionPct), sales: 0, revenue: 0, paid: 0 }] }), 'Partner added.');
            setAff({ name: '', link: '', commissionPct: '' });
          }}>Add partner</Button>
          <ul className="mt-3 space-y-2 text-sm">
            {state.affiliates.map((a) => (
              <li key={a.id} className="rounded-xl border border-navy-700 p-3">
                <p className="font-semibold">{cleanInline(a.name)} <span className="font-normal text-mist-400">{a.commissionPct}% commission</span></p>
                <div className="mt-2 grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
                  {(['sales', 'revenue', 'paid'] as const).map((k) => (
                    <label key={k} className="capitalize">{k}
                      <input type="number" min="0" className="w-full rounded-lg bg-navy-900 p-2" value={a[k] || ''}
                        onChange={(e) => set({ affiliates: state.affiliates.map((x) => x.id === a.id ? { ...x, [k]: num(e.target.value) } : x) })} />
                    </label>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          {state.affiliates.length > 0 && <Button className="mt-2" onClick={() => save((prev) => ({ ...prev, affiliates: state.affiliates }), 'Partner numbers saved.')}>Save partner numbers</Button>}
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">{AFFILIATE_PLAYBOOK.map((x) => <li key={x}>{cleanInline(x)}</li>)}</ul>
        </Card>

        <Card>
          <h2 className="font-semibold">Pricing experiment A/B</h2>
          <Field label="Experiment name"><input className="w-full" value={state.experiment.name} placeholder="Name this price test" onChange={(e) => set({ experiment: { ...state.experiment, name: e.target.value } })} /></Field>
          {(['a', 'b'] as const).map((key) => {
            const v = state.experiment[key]; const s = variantStats(v);
            const patch = (p: Partial<typeof v>) => set({ experiment: { ...state.experiment, [key]: { ...v, ...p } } });
            return (
              <div key={key} className="mt-3 rounded-xl border border-navy-700 p-3">
                <p className="font-semibold">Variant {v.label} — {s.conversionPct}% conversion · {money(s.revenuePerVisitor)}/visitor · {money(s.revenue)}</p>
                <div className="mt-2 grid grid-cols-1 gap-2 min-[420px]:grid-cols-3 text-sm">
                  <label>Price<input type="number" min="0" className="w-full rounded-lg bg-navy-900 p-2" value={v.price || ''} onChange={(e) => patch({ price: num(e.target.value) })} /></label>
                  <label>Visitors<input type="number" min="0" className="w-full rounded-lg bg-navy-900 p-2" value={v.visitors || ''} onChange={(e) => patch({ visitors: num(e.target.value) })} /></label>
                  <label>Sales<input type="number" min="0" className="w-full rounded-lg bg-navy-900 p-2" value={v.sales || ''} onChange={(e) => patch({ sales: num(e.target.value) })} /></label>
                </div>
              </div>
            );
          })}
          <p className="mt-2 text-sm">{cleanInline(experimentWinner(state.experiment.a, state.experiment.b))}</p>
          <Button className="mt-2" onClick={() => save((prev) => ({ ...prev, experiment: state.experiment }), 'Experiment saved.')}>Save experiment</Button>

          <h3 className="mt-5 font-semibold">Abandoned-checkout follow-up</h3>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
            {ABANDONED_CADENCE.map((s) => <li key={s.when}><strong>{cleanInline(String(s.when ?? ''))}:</strong> {cleanInline(String(s.action ?? ''))}</li>)}
          </ol>
        </Card>
      </div>

      {/* Referral + testimonials */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Referral ask</h2>
          <p className="mt-1 text-sm">{cleanInline(REFERRAL_ASK)}</p>
          <Button variant="ghost" className="mt-2" onClick={() => { void navigator.clipboard.writeText(REFERRAL_ASK); setNotice('Referral ask copied.'); }}>Copy</Button>
          <h3 className="mt-4 font-semibold">Testimonial ask</h3>
          <p className="mt-1 text-sm">{cleanInline(TESTIMONIAL_ASK)}</p>
          <Button variant="ghost" className="mt-2" onClick={() => { void navigator.clipboard.writeText(TESTIMONIAL_ASK); setNotice('Testimonial ask copied.'); }}>Copy</Button>
        </Card>
        <Card>
          <h2 className="font-semibold">Testimonial collector</h2>
          <p className="text-sm text-mist-300">Publish only with permission. Never invent quotes.</p>
          <div className="mt-3 grid gap-3">
            <Field label="Name / company"><input className="w-full" value={testi.name} onChange={(e) => setTesti({ ...testi, name: e.target.value })} /></Field>
            <Field label="Their exact words"><textarea className="w-full" rows={3} value={testi.quote} onChange={(e) => setTesti({ ...testi, quote: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={testi.permission} onChange={(e) => setTesti({ ...testi, permission: e.target.checked })} />
              They said yes to publishing with their name
            </label>
          </div>
          <Button className="mt-3" disabled={!testi.name.trim() || !testi.quote.trim()} onClick={() => {
            save((prev) => ({ ...prev, testimonials: [{ id: uid(), ...testi, at: new Date().toISOString().slice(0, 10) }, ...prev.testimonials] }), 'Testimonial saved.');
            setTesti({ name: '', quote: '', permission: false });
          }}>Save testimonial</Button>
          <ul className="mt-3 space-y-2 text-sm">
            {state.testimonials.map((t) => (
              <li key={t.id} className="rounded-xl border border-navy-700 p-3">
                “{cleanInline(t.quote)}” — {cleanInline(t.name)}
                <span className={t.permission ? 'text-teal-glow' : 'text-red-300'}> · {t.permission ? 'permission yes' : 'NO permission — do not publish'}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Free Ads Finder */}
      <Card>
        <h2 className="font-semibold">Free Ads Finder</h2>
        <p className="text-sm text-mist-300">
          Checked 23 Dec 2026. Free posting does not guarantee sales. Approve a draft,
          post it yourself, and follow each site’s rules.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <Field label="Category">
            <select className="w-full" value={adCat} onChange={(e) => setAdCat(e.target.value)}>
              <option value="">All categories</option>
              {[...new Set(FREE_AD_CHANNELS.map((c) => c.category))].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Your landing/checkout link (https)"><input className="w-full" value={adLink} placeholder="https://…" onChange={(e) => setAdLink(e.target.value)} /></Field>
          <Field label="Audience"><input className="w-full" value={adAudience} placeholder="Who is it for?" onChange={(e) => setAdAudience(e.target.value)} /></Field>
          <Field label="True proof (optional)"><input className="w-full" value={adProof} placeholder="Only facts you can back up" onChange={(e) => setAdProof(e.target.value)} /></Field>
        </div>
        {(() => {
          const stats = adStats(state.adPosts);
          return <p className="mt-2 text-sm">Tracker: {stats.posted} posted · {plural(stats.clicks, 'click')} · {plural(stats.sales, 'sale')} · {money(stats.revenue)} revenue{stats.best ? ` · best: ${FREE_AD_CHANNELS.find((c) => c.key === stats.best!.channelKey)?.name ?? stats.best.channelKey}` : ''}</p>;
        })()}
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          {FREE_AD_CHANNELS.filter((c) => !adCat || c.category === adCat).map((c) => {
            const utm = utmLink(adLink, c.key, 'free-ad', biz.name);
            const draft = adDraft(c, {
              bizName: biz.name, product: state.offer.product || biz.description || '',
              audience: adAudience, priceLine: state.offer.price > 0 ? `Price: ${(state.offer.currency || currency) ? `${state.offer.currency || currency} ${formatNumber(state.offer.price)}` : money(state.offer.price)}.` : '',
              link: utm, proof: adProof,
            });
            const approved = state.approvedAds.includes(c.key);
            const post = state.adPosts.find((x) => x.channelKey === c.key);
            return (
              <div key={c.key} className="rounded-xl border border-navy-700 p-3 text-sm">
                <p className="font-semibold">
                  <a href={c.url} target="_blank" rel="noreferrer" className="text-teal-glow hover:underline">{cleanInline(String(c.name ?? ''))}</a>
                  <span className="font-normal text-mist-400"> · {cleanInline(String(c.category ?? ''))} · {cleanInline(String(c.cost ?? ''))}</span>
                </p>
                <p className="text-mist-300">Audience: {noDot(c.audience)}. Best for: {noDot(c.bestFor)}.</p>
                <p className="text-mist-400">Rules: {cleanDraftText(String(c.rules ?? ''))}</p>
                {adKey === c.key && (
                  <div className="mt-2 rounded-lg bg-navy-800 p-3">
                    <p className="font-semibold">{cleanDraftText(String(draft.title ?? ''))}</p>
                    <p className="mt-1 whitespace-pre-line">{cleanDraftText(draft.body)}</p>
                    {utm ? <p className="mt-1 break-all text-xs text-mist-400">Tracked link: {utm}</p> : <p className="mt-1 text-xs text-mist-400">Add your link above for a tracked link.</p>}
                  </div>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button variant="ghost" onClick={() => setAdKey(adKey === c.key ? '' : c.key)}>{adKey === c.key ? 'Hide draft' : 'Draft my ad'}</Button>
                  <Button variant="ghost" onClick={() => save((prev) => ({ ...prev, approvedAds: prev.approvedAds.includes(c.key) ? prev.approvedAds.filter((k) => k !== c.key) : [...prev.approvedAds, c.key] }), approved ? 'Approval removed.' : 'Ad approved. Post it yourself.')}>
                    {approved ? 'Approved ✓ (undo)' : 'Approve draft'}
                  </Button>
                  <Button variant="ghost" disabled={!approved} title={approved ? '' : 'Approve first'}
                    onClick={() => { void navigator.clipboard.writeText(`${cleanDraftText(draft.title)}\n\n${cleanDraftText(draft.body)}`); setNotice('Ad copied. Post it yourself.'); }}>
                    {approved ? 'Copy ad' : 'Copy (approve first)'}
                  </Button>
                  {!post && (
                    <Button variant="ghost" onClick={() => save((prev) => prev.adPosts.some((x) => x.channelKey === c.key) ? prev : { ...prev, adPosts: [...prev.adPosts, { id: uid(), channelKey: c.key, date: new Date().toISOString().slice(0, 10), url: '', status: 'planned' as const, clicks: 0, sales: 0, revenue: 0 }] }, 'Added to posting tracker.')}>Track posting</Button>
                  )}
                </div>
                {post && (
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <label>Status
                      <select className="w-full rounded-lg bg-navy-900 p-2" value={post.status}
                        onChange={(e) => set({ adPosts: state.adPosts.map((x) => x.id === post.id ? { ...x, status: e.target.value as typeof post.status } : x) })}>
                        <option value="planned">Planned</option><option value="posted">Posted</option><option value="live">Live</option>
                      </select>
                    </label>
                    <label>Date<input type="date" className="w-full rounded-lg bg-navy-900 p-2" value={post.date}
                      onChange={(e) => set({ adPosts: state.adPosts.map((x) => x.id === post.id ? { ...x, date: e.target.value } : x) })} /></label>
                    {(['clicks', 'sales', 'revenue'] as const).map((k) => (
                      <label key={k} className="capitalize">{k}
                        <input type="number" min="0" className="w-full rounded-lg bg-navy-900 p-2" value={post[k] || ''}
                          onChange={(e) => set({ adPosts: state.adPosts.map((x) => x.id === post.id ? { ...x, [k]: num(e.target.value) } : x) })} />
                      </label>
                    ))}
                    <label className="col-span-2 sm:col-span-5">Post URL
                      <input className="w-full rounded-lg bg-navy-900 p-2" value={post.url} placeholder="https://…"
                        onChange={(e) => set({ adPosts: state.adPosts.map((x) => x.id === post.id ? { ...x, url: e.target.value } : x) })} />
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {state.adPosts.length > 0 && <Button className="mt-3" onClick={() => save((prev) => ({ ...prev, adPosts: state.adPosts }), 'Posting tracker saved.')}>Save posting tracker</Button>}
        <h3 className="mt-4 font-semibold">Posting calendar</h3>
        <ul className="mt-1 space-y-1 text-sm">
          {postingPlan(FREE_AD_CHANNELS).map((r) => <li key={r.day}><strong>{r.day}:</strong> {cleanInline(r.channels.join(', '))} — {cleanInline(String(r.note ?? ''))}</li>)}
        </ul>
      </Card>
    </div>
  );
}
