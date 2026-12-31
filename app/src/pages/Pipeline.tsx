import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, EmptyState, ErrorNote, Spinner } from '../components/ui';
import ApproachPlan from '../components/ApproachPlan';
import { useWorkspace } from '../context/WorkspaceContext';
import { errorMessage } from '../lib/errors';
import { cleanInline } from '../lib/markdown';
import {
  COMPETITORS, DELIVERABILITY_CHECKLIST, EMAIL_VERIFICATION_READINESS, ENRICHMENT_WATERFALL,
  PLAIN_STAGES, abVariants, businessForLead, campaignStats, crmCsv, dealCurrencies, effectiveProbability,
  forecast, intentSignal, isOverdue, leadDeal, pipelineScore, plainStage, preferredCurrency,
  sequencePlan, stageCounts,
  validateDeal, type Deal,
} from '../lib/pipeline';
import { downloadText, exportFilename } from '../lib/s4';
import { requireSupabase } from '../lib/supabase';
import type { Evidence, Lead, LeadStage } from '../lib/types';
import { currencyForCountry, displayName as libDisplayName, formatDateForCountry, plainLabel, plural } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { gatedSalesLeads } from '../lib/salesFocus';
import { dedupeLeads } from '../lib/cardFormats';

const PAGE_SIZE = 10;
/** Display casing only — saved names are never renamed. */
const displayName = (v: string | null | undefined): string => libDisplayName(cleanInline(String(v ?? '')));
const FUNDING_CLASS = new Set(['grant', 'grants', 'scholarship', 'scholarships', 'embassy_grant',
  'embassy_grants', 'tender', 'bids_tenders', 'credits', 'ngo_grant', 'ngo_grants', 'fellowship',
  'investor', 'accelerator', 'job', 'freelance']);
/** Grants/funding/jobs are not sales pipeline cards by default. */
const isFundingLead = (l: Lead): boolean =>
  FUNDING_CLASS.has((l.classification ?? '').trim().toLowerCase())
  || FUNDING_CLASS.has(String(l.metadata?.search_mode ?? '').trim().toLowerCase())
  || /\b(grants?|scholarships?|fellowships?|tenders?|embassy grant|call for proposals)\b/i
    .test(`${l.name} ${String(l.metadata?.title ?? '')}`);
const LOAD_CAP = 300;
/** Money shows the symbol only (₦5,000); the code (NGN) lives in the field label. */
const CURRENCY_SYMBOLS: Record<string, string> = {
  NGN: '₦', USD: '$', GBP: '£', EUR: '€', GHS: 'GH₵', KES: 'KSh ', ZAR: 'R', CAD: 'CA$', AUD: 'A$', INR: '₹',
};
const moneyDisplay = (amount: number, code: string): string => {
  const shown = amount.toLocaleString('en-NG', { maximumFractionDigits: 2 });
  const symbol = CURRENCY_SYMBOLS[code.trim().toUpperCase()];
  return symbol ? `${symbol}${shown}` : `${code.trim().toUpperCase()} ${shown}`;
};
/** Plain chips/labels: AI, SaaS, HR casing; never "(s)" or "closes in 0 days". */
const plainText = (v: string | null | undefined): string => cleanInline(String(v ?? ''))
  .replace(/\bAi\b/g, 'AI').replace(/\bSaa s\b/g, 'SaaS').replace(/\bHr\b/g, 'HR')
  .replace(/(\d+)\s+(\w+)\(s\)/g, (_m, n: string, w: string) => plural(Number(n), w))
  .replace(/\bcloses in 0 days\b/gi, 'closes today')
  .replace(/\b[be]stieconnect\b/gi, 'BestieConnect');

export default function PipelinePage() {
  const { current, businesses } = useWorkspace();
  const { user } = useAuth();
  const [country, setCountry] = useState('');
  const [leads, setLeads] = useState<Lead[]>([]);
  const [evidence, setEvidence] = useState<Record<string, Evidence[]>>({});
  const [totalLeads, setTotalLeads] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [edit, setEdit] = useState<Record<string, Deal>>({});
  const [cardProblems, setCardProblems] = useState<Record<string, string[]>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string>('');
  const [abBase, setAbBase] = useState('');
  const [query, setQuery] = useState('');
  const [pipelineView, setPipelineView] = useState<'sales' | 'funding' | 'all'>('sales');
  const [visible, setVisible] = useState<Record<string, number>>({});
  const [selEvidence, setSelEvidence] = useState<Evidence[]>([]);
  const [evidenceState, setEvidenceState] = useState<'idle' | 'loading' | 'error'>('idle');
  const planRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    if (!current) { setLoading(false); return; }
    setLoading(true);
    setLoadError(null);
    try {
      const { data, error: qErr, count } = await requireSupabase()
        .from('leads').select('*', { count: 'exact' }).eq('workspace_id', current.id).is('deleted_at', null)
        .order('score', { ascending: false, nullsFirst: false }).limit(LOAD_CAP);
      if (qErr) throw qErr;
      const list = (data ?? []) as Lead[];
      // Same gated dataset as Leads: proof loaded, duplicates hidden,
      // Sales = category Sales + eligible. Counts must agree.
      let grouped: Record<string, Evidence[]> = {};
      if (list.length) {
        const { data: ev } = await requireSupabase().from('evidence').select('*')
          .eq('workspace_id', current.id).in('lead_id', list.map((l) => l.id));
        for (const row of (ev ?? []) as Evidence[]) (grouped[row.lead_id] ??= []).push(row);
      }
      setEvidence(grouped);
      setLeads(dedupeLeads(list, grouped));
      setTotalLeads(count ?? list.length);
    } catch (e) {
      setLoadError(errorMessage(e, 'Could not load your sales list. Check your connection and try again.'));
    } finally {
      setLoading(false);
    }
  }, [current]);
  useEffect(() => { void load(); }, [load]);
  // Workspace country for currency prefill and plain dates: profile
  // country first, then the business geography. Blank stays blank.
  useEffect(() => {
    const geo = businesses[0]?.icp?.geographies?.split(/[,;/]/)[0]?.trim();
    if (geo) setCountry((v) => v || geo);
  }, [businesses]);
  useEffect(() => {
    if (!user) return;
    let live = true;
    requireSupabase().from('profiles').select('country').eq('id', user.id).maybeSingle()
      .then(({ data }) => { if (live && data?.country) setCountry(String(data.country)); }, () => {});
    return () => { live = false; };
  }, [user]);
  const prefillCurrency = currencyForCountry(country);
  const plainDate = (v: string) => formatDateForCountry(v, country);

  const offer = (businesses[0]?.keywords ?? []).slice(0, 3).join(' ');
  const fundingLeads = useMemo(() => leads.filter(isFundingLead), [leads]);
  const salesLeads = useMemo(
    () => gatedSalesLeads(leads, evidence, offer), [leads, evidence, offer]);
  const notSalesLeads = useMemo(
    () => leads.filter((l) => !isFundingLead(l) && !salesLeads.some((s) => s.id === l.id)), [leads, salesLeads]);
  const shownLeads = pipelineView === 'sales' ? salesLeads
    : pipelineView === 'funding' ? fundingLeads : leads;
  const f = useMemo(() => forecast(shownLeads), [shownLeads]);
  const moneyCurrency = preferredCurrency(businesses, leads) || prefillCurrency;
  const mixedCurrencies = dealCurrencies(shownLeads);
  const knownCurrency = mixedCurrencies[0] ?? moneyCurrency;
  const money = (amount: number) => mixedCurrencies.length > 1
    ? `${amount.toLocaleString('en-NG')} (mixed currencies: ${mixedCurrencies.map((c) => CURRENCY_SYMBOLS[c] ?? c).join(', ')} — check each card)`
    : knownCurrency
      ? moneyDisplay(amount, knownCurrency)
      : amount > 0
        ? `${amount.toLocaleString('en-NG')} (currency not stated — add it on the card)`
        : '0 (no amount typed yet)';
  const stats = useMemo(() => campaignStats(shownLeads), [shownLeads]);
  const counts = useMemo(() => stageCounts(shownLeads), [shownLeads]);
  const sel = leads.find((l) => l.id === selected);
  const selBusiness = sel ? businessForLead(sel, businesses) : undefined;
  const overdue = shownLeads.filter((l) => isOverdue(l));
  const needle = query.trim().toLowerCase();
  const matching = [...(needle
    ? shownLeads.filter((l) => displayName(l.name).toLowerCase().includes(needle))
    : shownLeads)].sort((a, b) =>
      pipelineScore(b, businessForLead(b, businesses)?.keywords ?? [], evidence[b.id] ?? []).score
      - pipelineScore(a, businessForLead(a, businesses)?.keywords ?? [], evidence[a.id] ?? []).score);

  useEffect(() => {
    if (!selected || !current) { setSelEvidence([]); setEvidenceState('idle'); return; }
    let live = true;
    setEvidenceState('loading');
    void requireSupabase().from('evidence').select('*')
      .eq('workspace_id', current.id).eq('lead_id', selected)
      .then(({ data, error: eErr }) => {
        if (!live) return;
        if (eErr) { setSelEvidence([]); setEvidenceState('error'); return; }
        setSelEvidence((data ?? []) as Evidence[]);
        setEvidenceState('idle');
      });
    return () => { live = false; };
  }, [selected, current]);

  // Bring the chosen person's plan to the user instead of leaving it at the
  // very bottom of a long page.
  useEffect(() => {
    if (selected && planRef.current) {
      planRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [selected]);

  function choose(lead: Lead) {
    setError(null);
    setNotice(null);
    if (selected === lead.id && planRef.current) {
      planRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    setSelected(lead.id);
  }

  async function saveDeal(lead: Lead) {
    const rawDeal = edit[lead.id] ?? leadDeal(lead);
    const deal = rawDeal.currency.trim() || !prefillCurrency ? rawDeal : { ...rawDeal, currency: prefillCurrency };
    const problems = validateDeal(deal);
    if (problems.length) {
      setCardProblems((p) => ({ ...p, [lead.id]: problems }));
      setNotice(null);
      return;
    }
    setCardProblems((p) => ({ ...p, [lead.id]: [] }));
    setSavingId(lead.id);
    setError(null);
    try {
      const metadata = { ...(lead.metadata ?? {}), deal };
      // Read the row back so "saved" means the database really has it.
      const { data, error: upErr } = await requireSupabase().from('leads')
        .update({ metadata }).eq('id', lead.id).select('*').single();
      if (upErr || !data) throw upErr ?? new Error('No row came back after saving.');
      const saved = data as Lead;
      const savedDeal = leadDeal(saved);
      if (savedDeal.nextStep !== deal.nextStep || savedDeal.nextStepDate !== deal.nextStepDate) {
        throw new Error('Saved, but the check-back did not match. Reload the page to see what is stored.');
      }
      setLeads((prev) => prev.map((l) => (l.id === lead.id ? saved : l)));
      setEdit((prev) => { const next = { ...prev }; delete next[lead.id]; return next; });
      setNotice(`Saved and checked for ${displayName(lead.name)}: next action “${deal.nextStep || 'none written yet'}”${deal.nextStepDate ? ` by ${plainDate(deal.nextStepDate)}` : ''}.`);
    } catch (e) {
      setError(errorMessage(e, `Could not save for ${displayName(lead.name)}. Nothing was changed — try again.`));
    } finally {
      setSavingId(null);
    }
  }

  async function moveStage(lead: Lead, stage: LeadStage) {
    if (stage === lead.stage) return;
    setMovingId(lead.id);
    setError(null);
    try {
      const { data, error: upErr } = await requireSupabase().from('leads')
        .update({ stage }).eq('id', lead.id).select('*').single();
      if (upErr || !data) throw upErr ?? new Error('No row came back after moving.');
      const saved = data as Lead;
      if (saved.stage !== stage) throw new Error('Moved, but the check-back shows a different stage. Reload to see the truth.');
      setLeads((prev) => prev.map((l) => (l.id === lead.id ? saved : l)));
      setNotice(`${displayName(lead.name)} is now “${plainStage(stage).label}”. Saved and checked. Next: ${plainStage(stage).action}`);
    } catch (e) {
      setError(errorMessage(e, `Could not move ${displayName(lead.name)}. They are still “${plainStage(lead.stage).label}” — try again.`));
    } finally {
      setMovingId(null);
    }
  }

  async function deleteItem(lead: Lead) {
    if (!window.confirm(`Remove “${displayName(lead.name)}” from your sales list and leads?`)) return;
    setError(null);
    const { error: delErr } = await requireSupabase().from('leads')
      .update({ deleted_at: new Date().toISOString() }).eq('id', lead.id);
    if (delErr) { setError('Could not remove that person. Please try again.'); return; }
    setLeads((prev) => prev.filter((l) => l.id !== lead.id));
    setTotalLeads((n) => Math.max(0, n - 1));
    if (selected === lead.id) setSelected('');
    setNotice(`Removed “${displayName(lead.name)}”.`);
  }

  if (!current) {
    return (
      <Card>
        <h1>Sales pipeline</h1>
        <p className="mt-2 text-sm text-mist-300">Open or create a workspace first (top of the menu), then come back here. Your sales list lives inside a workspace.</p>
      </Card>
    );
  }
  if (loading) return <Spinner label="Loading your sales list…" />;

  return (
    <div className="space-y-5">
      <header>
        <h1>Sales pipeline</h1>
        <p className="mt-1 max-w-3xl text-sm text-mist-300">
          This is your simple sales tracker. Each card is one person or company you want to sell to
          (or apply to). You move each card as things happen: not contacted, message sent, they replied,
          interested, then customer. Nothing is sent from this page by itself — you always approve first.
        </p>
        {totalLeads > leads.length || leads.length >= LOAD_CAP ? (
          <p className="mt-2 rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-sm text-amber-100" role="status">
            {totalLeads > leads.length
              ? `Showing the first ${plural(leads.length, 'person', 'people')} of ${plural(totalLeads, 'person', 'people')} in total. Highest scores are shown first — search by name to find someone outside this list.`
              : `Showing ${plural(leads.length, 'person', 'people')} — the most this page loads at once. Highest scores are shown first.`}
          </p>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Pipeline type">
          {([['sales', `Sales leads (${salesLeads.length})`],
            ['funding', `Grants and funding — separate (${fundingLeads.length})`],
            ['all', `All cards (${leads.length})`]] as const).map(([v, label]) => (
            <button key={v} type="button" role="tab" aria-selected={pipelineView === v}
              onClick={() => { setPipelineView(v); setVisible({}); }}
              className={`min-h-11 rounded-full border px-4 py-2 text-sm font-semibold ${pipelineView === v ? 'border-teal-400 bg-teal-950 text-teal-glow' : 'border-navy-600 text-mist-200'}`}>
              {label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-sm text-mist-300" role="status">
          {pipelineView === 'sales'
            ? `Sales pipeline only: ${plural(fundingLeads.length, 'grant, funding, investor or job card')} ${fundingLeads.length === 1 ? 'is' : 'are'} kept in the separate Grants and funding tab${notSalesLeads.length ? `, and ${plural(notSalesLeads.length, 'crypto, exchange, vendor or tender card')} ${notSalesLeads.length === 1 ? 'is' : 'are'} kept out of Sales (see All cards)` : ''}, so they do not crowd out buyers.`
            : pipelineView === 'funding'
              ? 'Grants and funding only — these are chances to apply for, not people to sell to.'
              : 'All cards together, including grants and funding.'}
        </p>
      </header>

      <ErrorNote message={loadError} />
      {loadError ? <Button onClick={() => void load()}>Try loading again</Button> : null}
      <ErrorNote message={error} />
      {notice ? <p role="status" className="rounded-xl border border-teal-900 bg-navy-800 p-3 text-sm">{cleanInline(notice)}</p> : null}

      <Card>
        <h2 className="font-semibold">How to use this page, step by step</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-mist-200">
          <li><strong>Find people.</strong> Use <Link className="font-semibold text-teal-glow hover:underline" to="/searches">Find customers</Link> to search, then check them on <Link className="font-semibold text-teal-glow hover:underline" to="/leads">Leads</Link>. Saved people appear here under “New — not contacted yet”.</li>
          <li><strong>Pick one person.</strong> Press “See plan and message” on their card. Their plan opens near the top of this page: who they are, why they may need you, how to contact them, and a draft message.</li>
          <li><strong>Sell or apply.</strong> Read and edit the draft. If a public email was found, you can approve sending from your connected mailbox, open your own email app, or open their official page and apply there yourself. Never send a message you have not read.</li>
          <li><strong>Move their card.</strong> After you send, change “Where are they now?” to “Message sent”. When they reply, move to “They replied”, and so on. The stage guide below says what each one means.</li>
          <li><strong>Write one next action and a date.</strong> Example: “Send one short follow-up” by Friday. Press Save. This page will remind you here when it is due, so nobody is forgotten.</li>
        </ol>
        <p className="mt-3 text-sm text-mist-300">
          Selling tip: work a few people properly each day instead of messaging everybody at once.
          One clear message about their problem, one polite follow-up, then move on if they say no.
        </p>
      </Card>

      {sel ? (
        <div ref={planRef} className="scroll-mt-24 space-y-3">
          <Card className="border-teal-900">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold uppercase tracking-wide text-teal-glow">You picked this person</p>
                <h2 className="mt-1 break-words text-xl font-bold">{displayName(sel.name)}</h2>
                <p className="mt-1 text-sm text-mist-300">
                  Where they are now: <strong>{plainStage(sel.stage).label}</strong>. {plainStage(sel.stage).meaning}
                </p>
                <p className="mt-1 text-sm text-mist-200"><strong>What to do now:</strong> {plainStage(sel.stage).action}</p>
                {selBusiness ? (
                  <p className="mt-1 text-sm text-mist-400">Selling as: {displayName(selBusiness.name)}</p>
                ) : (
                  <p className="mt-1 text-sm text-amber-200" role="status">
                    {sel.business_id
                      ? 'This person is linked to a business that is not in this workspace list, so the plan below does not guess which business you are selling as. Check the business details before sending.'
                      : 'This person is not linked to one business and you have more than one, so the plan below does not guess which one you are selling as. Check the message before sending.'}
                  </p>
                )}
                {evidenceState === 'loading' ? <p role="status" className="mt-1 text-sm text-mist-400">Loading the proof and links found for this person…</p> : null}
                {evidenceState === 'error' ? <p role="alert" className="mt-1 text-sm text-red-200">The proof and links for this person did not load. The plan below may be missing contact details — close it and pick the person again to retry.</p> : null}
              </div>
              <Button variant="ghost" onClick={() => setSelected('')}>Close plan</Button>
            </div>
          </Card>
          {/* key by lead: a new person must never inherit the last person's draft or approval.
              Wait for evidence first so the draft cannot change under the user's edits. */}
          {evidenceState === 'loading' ? (
            <p role="status" className="rounded-2xl border border-navy-700 bg-navy-900/60 p-4 text-sm text-mist-300">
              Loading {displayName(sel.name)}'s plan, proof, and contact links…
            </p>
          ) : (
            <ApproachPlan key={sel.id} lead={sel} evidence={selEvidence} business={selBusiness} />
          )}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-navy-600 bg-navy-900/40 p-3 text-sm text-mist-300" role="status">
          No person picked yet. Press “See plan and message” on any card below and their plan will open here, near the top.
        </p>
      )}

      <section aria-label="Your numbers" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {[
          ['People you are selling to', shownLeads.length, pipelineView === 'sales' ? 'Sales cards on this page' : 'Cards in this view'],
          ['Not contacted yet', counts.new, 'Start with these'],
          ['Waiting or talking', counts.sent + counts.replied + counts.interested, 'Sent, replied, or interested'],
          ['Customers won', counts.customer, 'They bought or started'],
          ['Follow-ups due now', f.overdueNextSteps, 'Next action date has passed'],
        ].map(([k, v, hint]) => (
          <Card key={String(k)} className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-mist-400">{k}</p>
            <p className="text-2xl font-bold">{v}</p>
            <p className="text-xs text-mist-400">{hint}</p>
          </Card>
        ))}
      </section>

      <Card>
        <h2 className="font-semibold">Money, in plain words (only from amounts you type in)</h2>
        <ul className="mt-2 space-y-1 text-sm text-mist-200">
          <li><strong>Possible money still open: {money(f.openValue)}</strong> — the amounts you typed for people who have not bought yet ({plural(f.openDeals, 'open deal')}).</li>
          <li><strong>Likely money: {money(f.weighted)}</strong> — possible money reduced by the chance of buying, so early talks count for less. It is a guide, not a promise.</li>
          <li><strong>Money already won: {money(f.wonValue)}</strong> — amounts you typed for customers.</li>
        </ul>
        <p className="mt-2 text-sm text-mist-400">Amounts start at {money(0)}. Open “Money and extra details” on a card and type your own amount — this tool never invents your prices or targets.</p>
        <div className="mt-3">
          <Button variant="ghost" onClick={() => downloadText(exportFilename('pipeline-crm', 'csv'), crmCsv(shownLeads), 'text/csv')}>
            Download this list (CSV file)
          </Button>
        </div>
      </Card>

      {overdue.length > 0 ? (
        <Card>
          <h2 className="font-semibold">Follow-ups due now ({overdue.length})</h2>
          <p className="mt-1 text-sm text-mist-300">These next actions are past their date. Do them today or pick a new date on the card.</p>
          <ul className="mt-2 space-y-2 text-sm">
            {overdue.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-2">
                <span><strong>{displayName(l.name)}</strong> — {cleanInline(leadDeal(l).nextStep || plainStage(l.stage).suggestedNextStep)} (was due {plainDate(leadDeal(l).nextStepDate)})</span>
                <Button variant="ghost" onClick={() => choose(l)}>See plan and message</Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card>
        <h2 className="font-semibold">What each stage means</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {PLAIN_STAGES.map((s, i) => (
            <div key={s.value} className="rounded-xl border border-navy-700 p-3 text-sm">
              <p className="font-semibold">{i + 1}. {s.label} <span className="text-mist-400">({counts[s.value]})</span></p>
              <p className="mt-1 text-mist-300">{s.meaning}</p>
              <p className="mt-1"><strong>You do:</strong> {s.action}</p>
            </div>
          ))}
        </div>
      </Card>

      <div>
        <label className="block text-sm font-semibold" htmlFor="pipeline-search">Find a person on this page</label>
        <input id="pipeline-search" value={query} onChange={(e) => { setQuery(e.target.value); setVisible({}); }}
          placeholder="Type a name, e.g. Acme" className="mt-1 max-w-md" />
        <p role="status" className="mt-1 text-sm text-mist-400">
          {shownLeads.length === 0
            ? 'Nobody is in this view yet.'
            : needle
              ? `Showing ${matching.length} of ${shownLeads.length} people matching “${query.trim()}”.`
              : (totalLeads > leads.length
                  ? `Showing first ${leads.length} of ${totalLeads} people in total, ${shownLeads.length} in this view.`
                  : `Showing ${shownLeads.length} ${shownLeads.length === 1 ? 'person' : 'people'} in this view.`)
                + ' Grouped by stage below, highest score first in each stage.'}
        </p>
        {needle && matching.length === 0 ? (
          <p role="alert" className="mt-2 rounded-xl border border-amber-900 bg-amber-950/40 p-3 text-sm text-amber-100">
            Nobody matches “{query.trim()}”. Check the spelling, or{' '}
            <button type="button" className="font-semibold underline" onClick={() => setQuery('')}>clear the search</button>{' '}
            to see everybody again.
          </p>
        ) : null}
      </div>

      {shownLeads.length === 0 && !loadError ? (
        <div className="space-y-3">
          <EmptyState
            title={pipelineView === 'funding' ? 'No grants or funding cards yet' : 'Nobody to sell to yet'}
            body={pipelineView === 'funding'
              ? 'Grant and funding cards you track will appear here, separate from your sales pipeline.'
              : 'This page fills up after you search. Step 1: run a search in Find customers. Step 2: save good people from Leads. Step 3: come back here, open their plan, approve a message, and move their card as they reply.'}
          />
          <div className="flex flex-wrap gap-2">
            <Link className="inline-flex min-h-11 items-center rounded-xl bg-teal-500 px-5 py-2.5 text-sm font-semibold text-navy-950" to="/searches">1. Find customers</Link>
            <Link className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-5 py-2.5 text-sm font-semibold" to="/leads">2. Check Leads</Link>
          </div>
        </div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {PLAIN_STAGES.map((stageInfo) => {
            const inStage = matching.filter((l) => l.stage === stageInfo.value);
            const totalInStage = counts[stageInfo.value];
            const limit = visible[stageInfo.value] ?? PAGE_SIZE;
            const shown = inStage.slice(0, limit);
            return (
              <section key={stageInfo.value} aria-label={stageInfo.label} className="space-y-3 rounded-2xl border border-navy-700/60 bg-navy-900/40 p-3">
                <div className="sticky top-16 z-10 rounded-xl bg-navy-900/95 p-2 lg:top-4">
                  <h2 className="font-semibold">{stageInfo.label} ({totalInStage})</h2>
                  <p className="mt-1 text-sm text-mist-300">{stageInfo.meaning}</p>
                  <p className="mt-1 text-sm"><strong>You do:</strong> {stageInfo.action}</p>
                  {inStage.length > 0 ? (
                    <p className="mt-1 text-xs text-mist-400">{`Showing ${shown.length} of ${inStage.length}${needle ? ' matching' : ''} in this stage.`}</p>
                  ) : null}
                </div>
                {inStage.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-navy-700 p-3 text-sm text-mist-400">
                    {needle && totalInStage > 0
                      ? `Nobody here matches your search (${totalInStage} in this stage in total).`
                      : 'Nobody here yet. People move here when you change “Where are they now?” on their card.'}
                  </p>
                ) : null}
                {shown.map((lead) => {
                  const deal = edit[lead.id] ?? leadDeal(lead);
                  const business = businessForLead(lead, businesses);
                  const fit = pipelineScore(lead, business?.keywords ?? [], evidence[lead.id] ?? []);
                  const problems = cardProblems[lead.id] ?? [];
                  const dirty = Boolean(edit[lead.id]);
                  const set = (patch: Partial<Deal>) => setEdit((p) => ({ ...p, [lead.id]: { ...deal, ...patch } }));
                  return (
                    <Card key={lead.id} className="p-4">
                      <h3 className="break-words font-semibold">{displayName(lead.name)}</h3>
                      <p className="mt-1 text-xs text-mist-400">
                        {plainText(intentSignal(lead, offer, evidence[lead.id] ?? []))} · {plainText(fit.label)}: {fit.score}/100
                        {business ? ` · Selling as ${displayName(business.name)}` : ''}
                      </p>
                      <Button className="mt-3 w-full" onClick={() => choose(lead)}>
                        {selected === lead.id ? 'Plan is open at the top — go to it' : 'See plan and message'}
                      </Button>

                      <label className="mt-4 block text-sm font-semibold">
                        What will you do next? (one action)
                        <input className="mt-1 w-full" value={deal.nextStep}
                          placeholder={`Example: ${stageInfo.suggestedNextStep}`}
                          onChange={(e) => set({ nextStep: e.target.value })} />
                      </label>
                      {!deal.nextStep ? (
                        <button type="button" className="mt-1 text-sm font-semibold text-teal-glow hover:underline"
                          onClick={() => set({ nextStep: stageInfo.suggestedNextStep })}>
                          Use suggested action: “{stageInfo.suggestedNextStep}”
                        </button>
                      ) : null}
                      <label className="mt-2 block text-sm font-semibold">
                        Do it by (date)
                        <input type="date" className="mt-1 w-full" value={deal.nextStepDate}
                          onChange={(e) => set({ nextStepDate: e.target.value })} />
                      </label>
                      {isOverdue(lead) && !dirty ? (
                        <p role="alert" className="mt-1 text-sm text-amber-200">This was due {plainDate(leadDeal(lead).nextStepDate)}. Do it today or pick a new date, then Save.</p>
                      ) : null}

                      <details className="mt-3">
                        <summary className="min-h-11 cursor-pointer text-sm font-semibold">Money and extra details (optional)</summary>
                        <div className="mt-2 grid grid-cols-2 gap-2 pb-2 text-sm">
                          <label>Possible money amount (you set it)
                            <input type="number" min="0" className="w-full rounded-lg bg-navy-900 p-2" value={deal.value || ''} placeholder="0 if unknown" onChange={(e) => set({ value: Number(e.target.value) || 0 })} />
                          </label>
                          <label>Currency code (NGN for ₦, USD for $)
                            <input className="w-full rounded-lg bg-navy-900 p-2" value={edit[lead.id] ? deal.currency : deal.currency || prefillCurrency} placeholder="NGN, USD, GBP…" onChange={(e) => set({ currency: e.target.value.toUpperCase().slice(0, 3) })} />
                          </label>
                          <label>Chance of buying, % (your guess)
                            <input type="number" min="0" max="100" className="w-full rounded-lg bg-navy-900 p-2" value={deal.probability || ''} placeholder={`Stage guide: ${effectiveProbability(lead)}`} onChange={(e) => set({ probability: Number(e.target.value) || 0 })} />
                          </label>
                          <label>Expected decision date
                            <input type="date" className="w-full rounded-lg bg-navy-900 p-2" value={deal.closeDate} onChange={(e) => set({ closeDate: e.target.value })} />
                          </label>
                          <label>Who is handling this?
                            <input className="w-full rounded-lg bg-navy-900 p-2" value={deal.owner} placeholder="Your name" onChange={(e) => set({ owner: e.target.value })} />
                          </label>
                          <label>Group name (optional)
                            <input className="w-full rounded-lg bg-navy-900 p-2" value={deal.campaign} placeholder="e.g. Lagos clinics" onChange={(e) => set({ campaign: e.target.value })} />
                          </label>
                          <label className="col-span-2">Your booking link (optional)
                            <input className="w-full rounded-lg bg-navy-900 p-2" value={deal.bookingLink} placeholder="https://cal.com/your-name" onChange={(e) => set({ bookingLink: e.target.value })} />
                          </label>
                        </div>
                        <p className="pb-1 text-xs text-mist-300">
                          Amount on this card: {deal.value > 0
                            ? (deal.currency.trim() || prefillCurrency)
                              ? moneyDisplay(deal.value, deal.currency.trim() || prefillCurrency)
                              : `${deal.value.toLocaleString('en-NG')} (currency not stated — type it above)`
                            : 'no amount typed yet'}
                        </p>
                        <p className="pb-2 text-xs text-mist-400">Chance of buying only changes the “likely money” guide. Leave it empty to use the stage guide ({effectiveProbability(lead)}% here).</p>
                      </details>

                      {problems.length ? (
                        <div role="alert" className="mt-2 rounded-xl border border-red-800/70 bg-red-950/50 p-3 text-sm text-red-100">
                          <p className="font-semibold">Fix this before saving:</p>
                          <ul className="mt-1 list-disc pl-5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
                        </div>
                      ) : null}
                      {dirty ? <p role="status" className="mt-2 text-sm text-amber-200">You changed this card. Press “Save next action” to keep it.</p> : null}

                      <div className="mt-3 flex flex-wrap items-end gap-2">
                        <Button disabled={savingId === lead.id} onClick={() => void saveDeal(lead)}>
                          {savingId === lead.id ? 'Saving and checking…' : 'Save next action'}
                        </Button>
                        <label className="text-sm font-semibold">
                          Where are they now?
                          <select className="mt-1 block w-full rounded-lg bg-navy-900 p-2 font-normal"
                            value={lead.stage} disabled={movingId === lead.id}
                            aria-label={`Where is ${displayName(lead.name)} now? Move them when this changes.`}
                            onChange={(e) => void moveStage(lead, e.target.value as LeadStage)}>
                            {PLAIN_STAGES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                          </select>
                        </label>
                        <Button variant="danger" onClick={() => void deleteItem(lead)}>Remove</Button>
                      </div>
                      {movingId === lead.id ? <p role="status" className="mt-1 text-sm text-mist-300">Moving and checking…</p> : null}
                    </Card>
                  );
                })}
                {inStage.length > shown.length ? (
                  <Button variant="ghost" className="w-full"
                    onClick={() => setVisible((v) => ({ ...v, [stageInfo.value]: limit + PAGE_SIZE }))}>
                    Show {Math.min(PAGE_SIZE, inStage.length - shown.length)} more ({inStage.length - shown.length} still hidden)
                  </Button>
                ) : null}
                {shown.length > PAGE_SIZE ? (
                  <Button variant="ghost" className="w-full"
                    onClick={() => setVisible((v) => ({ ...v, [stageInfo.value]: PAGE_SIZE }))}>
                    Show fewer
                  </Button>
                ) : null}
              </section>
            );
          })}
        </div>
      )}

      <details className="rounded-2xl border border-navy-700 bg-navy-900/60 px-5 py-2">
        <summary className="min-h-11 cursor-pointer font-semibold">Follow-up timing, groups, and avoiding the spam folder</summary>
        <div className="grid gap-4 pb-4 lg:grid-cols-2">
          <Card>
            <h2 className="font-semibold">When to follow up{sel ? ` — ${displayName(sel.name)}` : ''}</h2>
            <p className="text-sm text-mist-300">A gentle rhythm. You approve and send everything yourself; stop at once if they say no.</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
              {sequencePlan(sel ? displayName(sel.name) : 'your lead').map((s) => (
                <li key={s.day}>Day {s.day} · {plainLabel(s.channel)}: {plainText(s.action)}</li>
              ))}
            </ol>
            <label className="mt-3 block text-sm">Try two openings — paste yours
              <textarea className="mt-1 w-full rounded-lg bg-navy-900 p-2" rows={3} value={abBase}
                onChange={(e) => setAbBase(e.target.value)} placeholder="Your opening line…" />
            </label>
            {abBase ? (
              <div className="mt-2 space-y-1 text-sm">
                <p><strong>Version A:</strong> {abVariants(abBase).a}</p>
                <p><strong>Version B:</strong> {abVariants(abBase).b}</p>
              </div>
            ) : <p className="mt-2 text-sm text-mist-400">Paste an opening line above to see two versions.</p>}
          </Card>
          <Card>
            <h2 className="font-semibold">Results by group</h2>
            {stats.length === 0 ? <p className="text-sm">No groups yet. Add a group name on a card if you want to compare batches.</p> : (
              <ul className="mt-2 space-y-1 text-sm">
                {stats.map((s) => (
                  <li key={s.campaign}>{plainText(s.campaign)}: {plural(s.leads, 'person', 'people')}, {plural(s.customers, 'customer')}, {s.conversionPct}% became customers, won amount {money(s.value)}</li>
                ))}
              </ul>
            )}
            <h3 className="mt-4 font-semibold">Finding public contact details</h3>
            <ul className="list-disc pl-5 text-sm">{ENRICHMENT_WATERFALL.map((x) => <li key={x}>{plainText(x)}</li>)}</ul>
            <h3 className="mt-4 font-semibold">Avoiding the spam folder</h3>
            <ul className="list-disc pl-5 text-sm">{DELIVERABILITY_CHECKLIST.map((x) => <li key={x}>{plainText(x)}</li>)}</ul>
            <h3 className="mt-4 font-semibold">Checking email addresses you were given</h3>
            <ul className="list-disc pl-5 text-sm">{EMAIL_VERIFICATION_READINESS.map((x) => <li key={x}>{plainText(x)}</li>)}</ul>
          </Card>
        </div>
        <Card>
          <h2 className="font-semibold">How this compares with big sales tools (checked 23 Dec 2026)</h2>
          <div className="overflow-x-auto">
            <table className="mt-2 w-full text-left text-sm">
              <caption className="sr-only">Big sales tools compared with Lead Agent</caption>
              <thead><tr><th scope="col" className="p-2">Tool</th><th scope="col" className="p-2">Known for</th><th scope="col" className="p-2">Lead Agent way</th></tr></thead>
              <tbody>
                {COMPETITORS.map((c) => (
                  <tr key={c.name} className="border-t border-navy-800">
                    <th scope="row" className="p-2">{plainText(c.name)}</th>
                    <td className="p-2">{plainText(c.knownFor)}</td>
                    <td className="p-2">{plainText(c.leadAgent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-sm text-mist-300">Not included on purpose: bought contacts, guessed emails, automatic sending, or reading pages behind a login.</p>
        </Card>
      </details>
    </div>
  );
}
