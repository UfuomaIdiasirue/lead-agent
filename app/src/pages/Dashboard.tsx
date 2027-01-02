import { cleanInline } from '../lib/markdown';
import { friendlyError } from '../lib/friendlyError';
import StartWithWebsite from '../components/StartWithWebsite';
import { useEffect, useMemo, useState } from 'react';
import { errorMessage } from '../lib/errors';
import { Link } from 'react-router-dom';
import { Button, Card, EmptyState, ErrorNote } from '../components/ui';
import { buildDailyBrief } from '../lib/dailyBrief';
import { DailyUpdatePanel, EvolvePanel } from '../components/GrowthPanels';
import { useSyncedState } from '../lib/useSyncedState';
import { DEFAULT_PREDICTION_META, relevantSignals, sortSoonestFirst, type PredictionMeta, type Signal } from '../lib/predictions';
import { useWorkspace } from '../context/WorkspaceContext';
import { requireSupabase } from '../lib/supabase';
import { useApplications } from '../lib/useApplications';
import { grantKey, parseDeadline, daysLeft, isOpen, type Grant } from '../lib/grants';
import { closingSoonOpps, oppKey, type Opportunity } from '../lib/opportunities';
import { buildAlerts, isDue, searchName, type AlertItem, type SearchRunRow } from '../lib/s4';
import type { Evidence, Lead, Search } from '../lib/types';
import { funnelCounts, growthProgress, nextBestActions, readGrowth, sourceRoi } from '../lib/growth';
import { masterTotals, type WorkspaceTotals } from '../lib/specExtras';
import { daysLeftLabel, displayKeyword, plural, plainLabel, displayName as libDisplayName } from '../lib/format';
import { buildLeadDataset, dedupedLeadCount } from '../lib/leadDataset';

/** Display casing only — saved workspace/business names are never renamed. */
const displayName = (v: string | null | undefined): string => libDisplayName(cleanInline(String(v ?? '')));
/** Fix lib text like "2 lead(s)", "0day(s)" at display time. */
const plainCounts = (v: string): string => cleanInline(v)
  .replace(/closes in 0 days?\b/gi, 'closes today')
  .replace(/closes in 1 days\b/gi, 'closes in 1 day')
  .replace(/\b0 days left\b/gi, 'closes today')
  .replace(/\b1 days left\b/gi, '1 day left')
  .replace(/(\d[\d,]*)\s*([A-Za-z]+)\(s\)/g, (_m, n: string, w: string) =>
    plural(Number(n.replace(/,/g, '')), w))
  .replace(/(\d)(days?|leads?|deadlines?|searches|alerts?)\b/gi, '$1 $2')
  .replace(/\bN\/A\b/gi, 'not stated')
  .replace(/\bbestieconnect\b/gi, 'BestieConnect');

interface Counts {
  leads: number;
  searches: number;
  members: number;
}

export default function DashboardPage() {
  const { current, businesses, businessesLoading, hiddenDuplicates, error, allWorkspaces, selectWorkspace } = useWorkspace();
  const [counts, setCounts] = useState<Counts | null>(null);
  const [master, setMaster] = useState<WorkspaceTotals[]>([]);
  const [countError, setCountError] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [alertInputs, setAlertInputs] = useState<{searches: Search[]; runs: SearchRunRow[]; tracked: Set<string>} | null>(null);
  const [dueSearches, setDueSearches] = useState<Search[]>([]);
  // The same loaded set Leads uses (first 300 by score, with proof and
  // search modes), deduped once — every Home count comes from it.
  const [rawLeads, setRawLeads] = useState<Lead[]>([]);
  const [evidence, setEvidence] = useState<Record<string, Evidence[]>>({});
  const [searchModeByLead, setSearchModeByLead] = useState<Record<string, string | undefined>>({});
  const [websiteChecked, setWebsiteChecked] = useState(false);
  const [allGrants, setGrants] = useState<Grant[]>([]);
  const { find: findApplied } = useApplications(current?.id ?? null);
  // No reminders for grants already applied for.
  const grants = useMemo(() => allGrants.filter((g) => findApplied({ itemKey: grantKey(g), url: g.url })?.status !== 'applied'), [allGrants, findApplied]);
  const [opps, setOpps] = useState<Opportunity[]>([]);
  const [rawPredSignals] = useSyncedState<Signal[]>('la-prediction-signals', 'predictionSignals', []);
  const predSignals = Array.isArray(rawPredSignals) ? rawPredSignals : [];
  const [rawPredMeta] = useSyncedState<PredictionMeta>('la-prediction-meta', 'predictionMeta', DEFAULT_PREDICTION_META);
  const predMeta: PredictionMeta = { ...DEFAULT_PREDICTION_META, ...(rawPredMeta && typeof rawPredMeta === 'object' ? rawPredMeta : {}) };
  const offer = (businesses[0]?.keywords ?? []).slice(0, 3).join(' ');
  const dataset = useMemo(
    () => buildLeadDataset(rawLeads, evidence, offer, searchModeByLead),
    [rawLeads, evidence, offer, searchModeByLead]);
  const newLeads = useMemo(() => dataset.leads.filter((l) =>
    Date.now() - new Date(l.first_seen_at).getTime() <= 7 * 86_400_000
    && dataset.gates.get(l.id)?.eligible && dataset.gates.get(l.id)?.category === 'sales').slice(0, 5),
  [dataset]);
  const [briefCopied, setBriefCopied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [countsLoading, setCountsLoading] = useState(true);
  const [detailsResolved, setDetailsResolved] = useState(false);
  const [seedLoading, setSeedLoading] = useState(true);
  const [masterLoading, setMasterLoading] = useState(false);
  // Seed JSON (grants/opportunities) loads lazily, off the first paint.
  useEffect(() => {
    let live = true;
    void Promise.all([import('../lib/loadCheckedGrants').then((m) => m.loadCheckedGrants()), import('../lib/opportunitiesData')])
      .then(([g, o]) => { if (live) { setGrants(g); setOpps(o.OPPORTUNITIES); } })
      .catch(() => { if (live) setNotice('Grants and investor deadlines could not load. The rest of Home still works. Reload to try again.'); })
      .finally(() => { if (live) setSeedLoading(false); });
    return () => { live = false; };
  }, []);

  const currentId = current?.id ?? null;
  useEffect(() => {
    // Workspace switch: clear the old workspace's numbers at once.
    setCounts(null); setAlerts([]); setAlertInputs(null); setDueSearches([]);
    setRawLeads([]); setEvidence({}); setSearchModeByLead({}); setWebsiteChecked(false);
    setMaster([]); setCountError(null); setBriefCopied(false);
    setDetailsResolved(false);
    if (!current) { setCountsLoading(false); return; }
    setCountsLoading(true);
    let cancelled = false;
    const db = requireSupabase();
    const count = (table: string) =>
      db.from(table).select('id', { count: 'exact', head: true }).eq('workspace_id', current.id);
    Promise.all([
      count('searches'), count('workspace_members'),
      db.from('searches').select('*').eq('workspace_id', current.id),
      db.from('search_runs').select('*').eq('workspace_id', current.id)
        .order('created_at', { ascending: false }).limit(30),
      // Exactly the Leads page load: first 300 by score. Home counts the
      // deduped set, so Home and Leads can never show different totals.
      db.from('leads').select('*').eq('workspace_id', current.id).is('deleted_at', null)
        .order('score', { ascending: false, nullsFirst: false }).limit(300),
      db.from('lead_searches').select('lead_id, search_id').eq('workspace_id', current.id).limit(1000),
      db.from('site_analyses').select('id', { count: 'exact', head: true }).eq('workspace_id', current.id),
    ])
      .then(async ([searches, members, searchRows, runRows, leadRows, lsRows, analyses]) => {
        const detailError = searchRows.error ?? runRows.error ?? leadRows.error;
        if (!cancelled && detailError) {
          setCountError(`Some Home details could not load: ${friendlyError(detailError)}`);
        }
        if (!cancelled) setWebsiteChecked((analyses.count ?? 0) > 0);
        if (!cancelled && !searchRows.error && !leadRows.error) {
          const searchList = (searchRows.data ?? []) as Search[];
          const leadList = (leadRows.data ?? []) as Lead[];
          const tracked = new Set(leadList.filter((l) => l.classification === 'grant')
            .map((l) => l.dedup_key).filter(Boolean) as string[]);
          setDueSearches(searchList.filter((x) => isDue(x)));
          const modes: Record<string, string> = {};
          for (const r of searchList) {
            const plan = (r as Search & { plan?: { mode?: string } }).plan;
            modes[r.id] = plan?.mode || r.mode;
          }
          const byLead: Record<string, string | undefined> = {};
          for (const r of (lsRows.data ?? []) as { lead_id: string; search_id: string }[]) {
            byLead[r.lead_id] = modes[r.search_id];
          }
          setSearchModeByLead(byLead);
          setRawLeads(leadList);
          setAlertInputs({
            searches: searchList, runs: (runRows.data ?? []) as SearchRunRow[], tracked,
          });
          if (leadList.length) {
            const { data: ev } = await db.from('evidence').select('*')
              .eq('workspace_id', current.id).in('lead_id', leadList.map((l) => l.id))
              .order('published_at', { ascending: false, nullsFirst: false });
            if (!cancelled) {
              const grouped: Record<string, Evidence[]> = {};
              for (const row of (ev ?? []) as Evidence[]) (grouped[row.lead_id] ??= []).push(row);
              setEvidence(grouped);
            }
          }
        }
        if (cancelled) return;
        setCountsLoading(false); setDetailsResolved(true);
        const firstError = searches.error ?? members.error;
        if (firstError) setCountError(friendlyError(firstError));
        else {
          setCounts({
            // Filled from the deduped dataset below; raw row count is
            // never shown (300 saved rows can be 277 real chances).
            leads: 0,
            searches: searches.count ?? 0,
            members: members.count ?? 0,
          });
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) { setCountsLoading(false); setDetailsResolved(true); setCountError(errorMessage(e, 'Could not load counts.')); }
      });
    return () => {
      cancelled = true;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);

  // Master dashboard: totals across every workspace this user belongs to.
  // Row-level security means only their own workspaces can ever be counted.
  useEffect(() => {
    setMaster([]);
    if (!allWorkspaces.length) { setMasterLoading(false); return; }
    setMasterLoading(true);
    let cancelled = false;
    const db = requireSupabase();
    void Promise.all(allWorkspaces.map(async (w) => {
      const [leadRows, searches] = await Promise.all([
        db.from('leads').select('id, name, website_url, domain, score').eq('workspace_id', w.id)
          .is('deleted_at', null).order('score', { ascending: false, nullsFirst: false }).limit(300),
        db.from('searches').select('id', { count: 'exact', head: true }).eq('workspace_id', w.id),
      ]);
      if (leadRows.error || searches.error) throw leadRows.error ?? searches.error;
      const rows = (leadRows.data ?? []) as Lead[];
      let grouped: Record<string, Evidence[]> = {};
      if (rows.length) {
        const { data: ev } = await db.from('evidence').select('id, lead_id, url')
          .eq('workspace_id', w.id).in('lead_id', rows.map((l) => l.id));
        for (const row of (ev ?? []) as Evidence[]) (grouped[row.lead_id] ??= []).push(row);
      }
      return { workspaceId: w.id, name: w.name, leads: dedupedLeadCount(rows, grouped), searches: searches.count ?? 0 };
    })).then((rows) => { if (!cancelled) setMaster(rows); })
      .catch(() => { if (!cancelled) setNotice('Totals for all your workspaces could not load. This workspace still works.'); })
      .finally(() => { if (!cancelled) setMasterLoading(false); });
    return () => { cancelled = true; };
  }, [allWorkspaces]);

  useEffect(() => {
    if (alertInputs) {
      setAlerts(buildAlerts({
        searches: alertInputs.searches, runs: alertInputs.runs,
        leads: dataset.leads, grants, trackedGrantKeys: alertInputs.tracked,
      }));
    }
  }, [alertInputs, grants, dataset]);

  if (!current) return (
    <div className="space-y-3" role="status" aria-live="polite">
      <h1>Home</h1><p className="text-sm text-mist-300">Loading your workspace...</p>
    </div>
  );

  const closingOppsAll = closingSoonOpps(opps, 21);
  const closingGrantsAll = grants
    .map((g) => ({ g, d: daysLeft(parseDeadline(g.rolling_or_deadline)) }))
    .filter(({ g, d }) => isOpen(g) && d !== null && d >= 0 && d <= 21);
  // One combined list, soonest first across grants + opportunities.
  // Past deadlines are excluded here (sortSoonestFirst also puts any
  // past item last, so a 1-day deadline always leads).
  const closingAll = sortSoonestFirst([
    ...closingOppsAll.map((o) => ({
      key: oppKey(o), label: o.name, href: '/opportunities',
      kind: String(o.kind ?? 'Opportunity'), days: daysLeft(parseDeadline(o.deadline)),
    })),
    ...closingGrantsAll.map(({ g, d }) => ({
      key: grantKey(g), label: g.program, href: '/grants', kind: 'Grant', days: d,
    })),
  ]).filter((c): c is typeof c & { days: number } => c.days !== null && c.days >= 0);
  const closingSoon = closingAll.slice(0, 5);
  const homeLoading = countsLoading || businessesLoading || seedLoading || !detailsResolved;

  const stats = [
    { label: 'What you sell (businesses)', value: businessesLoading ? undefined : businesses.length, to: '/settings' },
    { label: 'Searches you ran', value: counts?.searches, to: '/searches' },
    { label: 'People and chances found', value: counts ? dataset.total : undefined, to: '/leads' },
    { label: 'People on your team', value: counts?.members, to: '/settings' },
  ];

  return (
    <div className="space-y-6">
      <header>
        <h1>{displayName(current.name)}</h1>
        <p className="mt-1 text-sm text-mist-300">This is your home page for this workspace. What would you like to do today?</p>
        {hiddenDuplicates > 0 ? (
          <div className="mt-3 flex flex-col gap-3 rounded-xl border-2 border-amber-700 bg-amber-950/40 px-4 py-3 text-sm text-amber-100 sm:flex-row sm:items-center">
            <p className="flex-1">
              <strong>You have {plural(hiddenDuplicates, 'extra duplicate workspace')} with the same name.</strong>{' '}
              See every copy with its leads/searches count, then delete the ones you do not want. Nothing was deleted automatically.
            </p>
            <Link to="/settings#delete-workspace"
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl border border-red-400/50 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/10">
              Delete a workspace
            </Link>
          </div>
        ) : null}
        {notice ? <p className="mt-2 rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-sm text-amber-100" role="alert">{notice}</p> : null}
        {homeLoading ? (
          <p className="mt-2 text-sm text-mist-400" role="status" aria-live="polite">Loading your latest numbers...</p>
        ) : null}
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['/searches','Find customers','Sales, companies, people, news'],
            ['/ai-data','AI data','Europe and America companies that buy data'],
            ['/leads','Work your leads','Hot leads first, with next steps'],
            ['/jobs','Job Finder','Tailored resume, boards, applications'],
            ['/sell','Sell + pitch deck','Pitch deck, messages, quotes'],
            ['/predictions','Predictions','Daily market and sales outlook'],
            ['/guide','How Lead Agent works','Simple guide to every feature'],
          ].map(([to,title,body],i)=>(
            <Link key={to} to={to} className={`rounded-2xl border p-5 transition hover:border-teal-glow ${i===0?'border-teal-500/50 bg-teal-500/10':'border-navy-700 bg-navy-900/80'}`}>
              <p className="text-lg font-bold">{title}</p><p className="mt-1 text-sm text-mist-300">{body}</p>
            </Link>
          ))}
        </div>
      </header>

      {!businessesLoading && businesses.length === 0 ? (
        <Card className="border-amber-800">
          <h2 className="font-semibold text-amber-200">No business added yet in this workspace</h2>
          <p className="mt-1 text-sm text-mist-300">
            The leads, searches and deadlines below are saved data for the
            {' '}{displayName(current.name)} workspace — they are not a business profile,
            and the daily brief is not personalised yet. Add what you sell below
            (analyse your website or type your keywords) so searches, messages
            and predictions use your true offer.
          </p>
          <Link to="/onboarding/business"
            className="mt-3 inline-block rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950 hover:bg-teal-glow">
            Add what I sell
          </Link>
        </Card>
      ) : null}

      <StartWithWebsite />
      {homeLoading ? (
        <Card><h2 className="text-xl font-bold">Daily brief</h2>
          <p className="mt-2 text-sm text-mist-300" role="status" aria-live="polite">Loading your leads, deadlines and predictions...</p></Card>
      ) : (() => {
        const briefTopic = predMeta.topic || businesses[0]?.name || '';
        const brief = buildDailyBrief({
          leads: dataset.leads, evidence, searchModes: searchModeByLead, signals: relevantSignals(briefTopic, predSignals),
          topic: briefTopic,
          dueSearches: dueSearches.length, offer,
          deadlines: closingSoon.map((c) => ({ label: c.label, days: c.days, href: c.href, kind: c.kind })),
        });
        return (
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">Daily brief — {brief.date}</h2>
                <p className="mt-1 text-sm text-mist-300">{plainCounts(brief.headline)}</p>
              </div>
              <Button variant="ghost" onClick={() => {
                if (!navigator.clipboard?.writeText) { setNotice('Copy is not available in this browser. Open the brief and copy the words by hand.'); return; }
                void navigator.clipboard.writeText(plainCounts(brief.copyText))
                  .then(() => { setBriefCopied(true); setNotice(null); })
                  .catch(() => { setBriefCopied(false); setNotice('Copy failed. Your browser blocked it. Copy the brief words by hand.'); });
              }}>
                {briefCopied ? 'Copied ✓' : 'Copy daily brief'}
              </Button>
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-3">
              <div className="rounded-xl border border-navy-700 p-4">
                <h3 className="font-semibold">Hot leads first</h3>
                {brief.hot.length === 0 ? <p className="mt-2 text-sm text-mist-400">{dataset.total > 0 ? `${plural(dataset.total, 'lead')} saved — none are hot yet. Work the warm ones in Leads.` : 'No leads yet.'} <Link className="text-teal-glow hover:underline" to="/searches">Run Find customers</Link>.</p> : (
                  <ol className="mt-2 space-y-2 text-sm">
                    {brief.hot.map((h) => (
                      <li key={h.id}><Link className="font-semibold text-teal-glow hover:underline" to="/leads">{displayName(h.name)}</Link>
                        <span className="text-mist-400"> · {h.heat} {h.score}/100</span>
                        <p className="text-mist-300">{plainCounts(h.nextAction)}</p></li>
                    ))}
                    {brief.hotTotal > brief.hot.length ? <li className="text-xs text-mist-400">Showing first {brief.hot.length} of {plural(brief.hotTotal, 'hot lead')}.</li> : null}
                  </ol>
                )}
              </div>
              <div className="rounded-xl border border-navy-700 p-4">
                <h3 className="font-semibold">Predictions</h3>
                <p className="mt-2 text-sm text-mist-300">{displayName(brief.prediction.topic)}: {brief.prediction.confidenceLabel} confidence ({brief.prediction.confidenceScore}/100), {plural(brief.prediction.signalCount, 'news item')}.</p>
                {brief.prediction.topAreas.length ? (
                  <ul className="mt-2 space-y-1 text-sm">{brief.prediction.topAreas.map((a) => <li key={a}>{a}</li>)}</ul>
                ) : <p className="mt-2 text-sm text-mist-400">No news yet today.</p>}
                <Link className="mt-2 inline-block text-sm font-semibold text-teal-glow hover:underline" to="/predictions">Open Predictions</Link>
                <p className="mt-1 text-xs text-mist-400">Not financial advice. No guarantees.</p>
              </div>
              <div className="rounded-xl border border-navy-700 p-4">
                <h3 className="font-semibold">Deadlines</h3>
                {brief.deadlines.length === 0 ? <p className="mt-2 text-sm text-mist-400">Nothing closing soon.</p> : (
                  <ul className="mt-2 space-y-2 text-sm">
                    {brief.deadlines.map((d) => (
                      <li key={d.label}><Link className="font-semibold text-teal-glow hover:underline" to={d.href}>{cleanInline(d.label)}</Link>
                        <span className={d.days <= 7 ? 'font-bold text-amber-300' : 'text-mist-400'}> · {daysLeftLabel(d.days)}</span></li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <h3 className="mt-4 font-semibold">Do today</h3>
            <ol className="mt-2 space-y-1 text-sm">
              {brief.checklist.map((c, i) => <li key={c}><span className="mr-2 font-bold text-teal-glow">{i + 1}.</span>{plainCounts(c)}</li>)}
            </ol>
          </Card>
        );
      })()}

      <ErrorNote message={error ?? countError} />

      {!homeLoading ? <>
      <DailyUpdatePanel leads={dataset.leads} signals={relevantSignals(predMeta.topic || businesses[0]?.name || '', predSignals)} dueSearches={dueSearches.length}
        closingSoon={closingAll.length} predictionLastRefresh={predMeta.lastAutoDate} />

      <EvolvePanel input={{ leads: dataset.leads, hotCount: dataset.hotCount, signals: relevantSignals(predMeta.topic || businesses[0]?.name || '', predSignals), searchesRun: counts?.searches ?? 0, feedback: {
        relevant: dataset.leads.filter((l) => l.stage === 'interested').length,
        notRelevant: dataset.leads.filter((l) => l.stage === 'not_interested').length,
        wrongAudience: 0,
      } }} />
      </> : null}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} to={s.to}>
            <Card className="transition hover:border-teal-glow">
              <p className={s.value === undefined && homeLoading ? 'text-xl font-bold' : 'text-3xl font-bold'} role={s.value === undefined && homeLoading ? 'status' : undefined}>{s.value ?? (homeLoading ? 'Loading…' : '–')}</p>
              <p className="mt-1 text-sm text-mist-400">{cleanInline(String(s.label ?? ''))}</p>
            </Card>
          </Link>
        ))}
      </div>

      {masterLoading ? (
        <Card><h2 className="font-semibold">All your workspaces</h2><p className="mt-2 text-sm text-mist-300" role="status" aria-live="polite">Loading totals for all your workspaces...</p></Card>
      ) : master.length > 1 ? (() => {
        const totals = masterTotals(master);
        return (
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">All your workspaces (tap a name to open it)</h2>
              <Link to="/settings#delete-workspace" className="inline-flex min-h-11 items-center rounded-xl border border-red-400/50 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/10">Delete a workspace</Link>
            </div>
            <p className="mt-1 text-sm text-mist-300">{plural(totals.workspaces, 'workspace')} · {plural(totals.leads, 'lead')} · {plural(totals.searches, 'search', 'searches')} in total.</p>
            <ul className="mt-3 space-y-1 text-sm">
              {totals.rows.map((r) => (
                <li key={r.workspaceId} className="flex flex-wrap items-center gap-2">
                  <button type="button" className="font-semibold text-teal-glow hover:underline" onClick={() => selectWorkspace(r.workspaceId)}>{displayName(r.name)}</button>
                  <span className="text-mist-400">{plural(r.leads, 'lead')} · {plural(r.searches, 'search', 'searches')}{r.workspaceId === current.id ? ' · open now' : ''}</span>
                </li>
              ))}
            </ul>
          </Card>
        );
      })() : null}

      {(() => {
        const biz = businesses[0];
        const state = biz ? readGrowth(biz.icp) : null;
        const allLeads = dataset.leads;
        const acts = nextBestActions({
          progress: state ? growthProgress(state, allLeads) : null,
          funnel: funnelCounts(allLeads), roi: sourceRoi(allLeads),
          closingSoon: closingSoon.map((c) => ({ label: c.label, days: c.days })),
          dueSearches: dueSearches.length,
          hasTarget: !!state && (state.target.users > 0 || state.target.companies > 0 || state.target.revenue > 0),
          hasBusiness: businesses.length > 0,
        });
        if (homeLoading) return (
          <Card><h2 className="font-semibold">Do these next</h2>
            <p className="mt-2 text-sm text-mist-300" role="status" aria-live="polite">Loading your next steps...</p></Card>
        );
        return (
          <Card>
            <h2 className="font-semibold">Do these next</h2>
            <ol className="mt-3 space-y-2">
              {acts.slice(0, 3).map((a, i) => (
                <li key={a.title} className="rounded-xl border border-navy-700 p-3 text-sm">
                  <span className="mr-2 font-bold text-teal-glow">{i + 1}.</span>
                  <Link to={a.href} className="font-semibold text-teal-glow hover:underline">{plainCounts(a.title)}</Link>
                  <p className="mt-1 text-mist-300">{plainCounts(a.detail)}</p>
                </li>
              ))}
            </ol>
          </Card>
        );
      })()}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <h2 className="font-semibold">Saved searches due now ({homeLoading ? 'Loading…' : dueSearches.length})</h2>
          {homeLoading ? (
            <p className="mt-2 text-sm text-mist-400" role="status">Loading saved searches...</p>
          ) : dueSearches.length === 0 ? (
            <p className="mt-2 text-sm text-mist-400">Nothing due right now.</p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm">
              {dueSearches.length > 5 ? <li className="text-xs text-mist-400">Showing first 5 of {plural(dueSearches.length, 'saved search', 'saved searches')}.</li> : null}
              {dueSearches.slice(0, 5).map((x) => (
                <li key={x.id}><Link className="text-teal-glow hover:underline" to="/searches">{plainCounts(searchName(x))}</Link>
                  <span className="text-mist-400"> · {x.schedule}</span></li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="font-semibold">Closing soon ({seedLoading ? 'Loading…' : closingAll.length})</h2>
          {seedLoading ? (
            <p className="mt-2 text-sm text-mist-400" role="status">Loading grants and investor deadlines...</p>
          ) : closingSoon.length === 0 ? (
            <p className="mt-2 text-sm text-mist-400">Nothing closing in the next 3 weeks.</p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm">
              {closingAll.length > closingSoon.length ? (
                <li className="text-xs text-mist-400">Showing the soonest {closingSoon.length} of {closingAll.length}, soonest first.</li>
              ) : null}
              {closingSoon.map((c) => (
                <li key={c.key}><Link className="text-teal-glow hover:underline" to={c.href}>{cleanInline(c.label)}</Link>
                  <span className={c.days <= 7 ? 'font-bold text-amber-300' : 'text-mist-400'}> · {plainLabel(c.kind)} · {daysLeftLabel(c.days)}</span></li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="font-semibold">New leads, last 7 days ({homeLoading ? 'Loading…' : `showing ${newLeads.length}`})</h2>
          {homeLoading ? (
            <p className="mt-2 text-sm text-mist-400" role="status">Loading new leads...</p>
          ) : newLeads.length === 0 ? (
            <p className="mt-2 text-sm text-mist-400">No new leads this week.</p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm">
              {rawLeads.length >= 300 ? <li className="text-xs text-mist-400">Counts come from your first 300 saved leads, duplicates hidden — the same set as Leads ({plural(dataset.total, 'lead')}).</li> : null}
              {newLeads.map((l) => { const v = dataset.views.get(l.id)!; return (
                <li key={l.id}><Link className="text-teal-glow hover:underline" to="/leads">{displayName(l.name)}</Link>
                  <span className="text-mist-400"> · {v.heat} · sales score {v.salesScore}/100</span></li>
              ); })}
            </ul>
          )}
        </Card>
      </div>

      <details className="rounded-2xl border border-navy-700 bg-navy-900/60 px-5 py-2">
        <summary>Alerts ({homeLoading ? 'Loading…' : alerts.length})</summary>
        <div className="pb-4">
        {homeLoading ? (
          <p className="mt-3 text-sm text-mist-400" role="status">Loading alerts...</p>
        ) : alerts.length === 0 ? (
          <p className="mt-3 text-sm text-mist-400">Nothing needs attention right now.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {alerts.length > 10 ? <li className="text-xs text-mist-400">Showing first 10 of {plural(alerts.length, 'alert')}.</li> : null}
            {alerts.slice(0, 10).map((a) => (
              <li key={a.id} className="rounded-xl border border-navy-700 p-3 text-sm">
                <span className={`mr-2 rounded-full px-2 py-0.5 text-xs ${
                  a.severity === 'urgent' ? 'bg-red-950 text-red-200'
                  : a.severity === 'warn' ? 'bg-amber-900 text-amber-100' : 'bg-navy-700'}`}>
                  {plainLabel(a.severity)}
                </span>
                <Link className="font-medium text-teal-glow hover:underline" to={a.href}>{plainCounts(a.title)}</Link>
                <p className="mt-1 text-mist-300">{plainCounts(a.detail)}</p>
              </li>
            ))}
          </ul>
        )}
        </div>
      </details>

      {businessesLoading ? (
        <Card><p className="text-sm text-mist-300" role="status">Loading what you sell...</p></Card>
      ) : businesses.length === 0 ? (
        <Card>
          <h2 className="mb-2 font-semibold">Next step: tell Lead Agent what you sell</h2>
          <p className="mb-3 text-sm text-mist-300">
            Add your business name, website, what you offer and who it is for. Searches and messages use only these true facts.
          </p>
          <Link
            to="/onboarding/business"
            className="inline-block rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950 hover:bg-teal-glow"
          >
            Add what I sell
          </Link>
        </Card>
      ) : (
        <Card>
          <h2 className="mb-3 font-semibold">What you sell</h2>
          <p className="mb-3 text-sm text-mist-400">Lead Agent uses this to find the right people. Edit it in Settings.</p>
          <ul className="space-y-3">
            {businesses.map((b) => (
              <li key={b.id} className="rounded-xl border border-navy-700 p-3">
                <p className="font-medium">{displayName(b.name)}</p>
                {b.description ? <p className="text-sm text-mist-300">{plainCounts(b.description)}</p> : null}
                {b.keywords.length > 0 ? (
                  <p className="mt-1 text-xs text-mist-400">{b.keywords.map((k) => displayKeyword(cleanInline(k))).join(' · ')}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h2 className="mb-2 font-semibold">Getting started</h2>
        <ol className="space-y-2 text-sm">
          {[
            { done: businesses.length > 0, label: 'Add your business and ideal customer', to: '/settings' },
            { done: (counts?.searches ?? 0) > 0, label: 'Run your first search', to: '/searches' },
            { done: dataset.total > 0, label: 'Look at your leads', to: '/leads' },
            { done: businesses.length > 0 && (() => { const t = readGrowth(businesses[0].icp).target; return t.users > 0 || t.companies > 0 || t.revenue > 0; })(), label: 'Set your user, company and money target', to: '/growth' },
            { done: websiteChecked, label: 'Check your website', to: '/analyser' },
            { done: (counts?.members ?? 0) > 1, label: 'Invite a teammate', to: '/settings' },
          ].map((step) => (
            <li key={step.label} className="flex items-center gap-3 rounded-lg border border-navy-700 px-3 py-2">
              <span aria-hidden="true" className={!homeLoading && step.done ? 'text-teal-glow' : 'text-mist-400'}>{!homeLoading && step.done ? '✓' : '○'}</span>
              <Link to={step.to} className="font-medium text-teal-glow hover:underline">{cleanInline(String(step.label ?? ''))}</Link>
              <span className="ml-auto text-xs text-mist-400">{homeLoading ? 'Loading…' : step.done ? 'Done' : 'To do'}</span>
            </li>
          ))}
        </ol>
        {!homeLoading && dataset.total === 0 ? (
          <div className="mt-4">
            <EmptyState title="No leads yet"
              body="Run a search to find real leads with proof. The sample below is only a preview." />
          </div>
        ) : null}
      </Card>

      <details className="rounded-2xl border border-navy-700 bg-navy-900/60 px-5 py-2">
        <summary>See a sample result</summary>
        <div className="pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">Sample preview</h2>
          <span className="rounded-full bg-amber-950 px-2 py-0.5 text-xs font-semibold text-amber-300">Sample data — not real leads</span>
        </div>
        <p className="mt-1 text-sm text-mist-300">Preview only. Nothing here is saved.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {[
            ['92', 'Active buyer', '“We are looking for a provider this quarter.”'],
            ['87', 'Grant', 'Amount, deadline, eligibility, official link.'],
            ['78', 'Partner', 'Dated public post, with source.'],
          ].map(([score, kind, quote]) => (
            <div key={kind} className="rounded-xl border border-dashed border-navy-600 p-3 text-sm">
              <p><strong className="text-amber-300">{score}/100</strong> · {kind}</p>
              <p className="mt-1 text-mist-300">{quote}</p>
              <p className="mt-1 text-xs text-mist-400">Sample only</p>
            </div>
          ))}
        </div>
        <Link to="/searches" className="mt-4 inline-block rounded-xl bg-teal-500 px-5 py-2.5 text-sm font-semibold text-navy-950 hover:bg-teal-glow">Run a real search</Link>
        </div>
      </details>
    </div>
  );
}
