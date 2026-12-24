import { cleanInline } from '../lib/markdown';
import { useEffect, useState } from 'react';
import { errorMessage } from '../lib/errors';
import { Link } from 'react-router-dom';
import { Button, Card, EmptyState, ErrorNote } from '../components/ui';
import { buildDailyBrief } from '../lib/dailyBrief';
import { DailyUpdatePanel, EvolvePanel } from '../components/GrowthPanels';
import { useSyncedState } from '../lib/useSyncedState';
import { DEFAULT_PREDICTION_META, type PredictionMeta, type Signal } from '../lib/predictions';
import { useWorkspace } from '../context/WorkspaceContext';
import { requireSupabase } from '../lib/supabase';
import { grantKey, parseDeadline, daysLeft, isOpen, type Grant } from '../lib/grants';
import { closingSoonOpps, oppKey, type Opportunity } from '../lib/opportunities';
import { buildAlerts, isDue, searchName, type AlertItem, type SearchRunRow } from '../lib/s4';
import type { Lead, Search } from '../lib/types';
import { funnelCounts, growthProgress, nextBestActions, readGrowth, sourceRoi } from '../lib/growth';
import { masterTotals, type WorkspaceTotals } from '../lib/specExtras';

interface Counts {
  leads: number;
  searches: number;
  members: number;
}

export default function DashboardPage() {
  const { current, businesses, error, workspaces, selectWorkspace } = useWorkspace();
  const [counts, setCounts] = useState<Counts | null>(null);
  const [master, setMaster] = useState<WorkspaceTotals[]>([]);
  const [countError, setCountError] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [alertInputs, setAlertInputs] = useState<{searches: Search[]; runs: SearchRunRow[]; leads: Lead[]; tracked: Set<string>} | null>(null);
  const [dueSearches, setDueSearches] = useState<Search[]>([]);
  const [newLeads, setNewLeads] = useState<Lead[]>([]);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [opps, setOpps] = useState<Opportunity[]>([]);
  const [predSignals] = useSyncedState<Signal[]>('la-prediction-signals', 'predictionSignals', []);
  const [predMeta] = useSyncedState<PredictionMeta>('la-prediction-meta', 'predictionMeta', DEFAULT_PREDICTION_META);
  const [briefCopied, setBriefCopied] = useState(false);
  // Seed JSON (grants/opportunities) loads lazily, off the first paint.
  useEffect(() => {
    let live = true;
    void Promise.all([import('../lib/grantsData'), import('../lib/opportunitiesData')])
      .then(([g, o]) => { if (live) { setGrants(g.GRANTS); setOpps(o.OPPORTUNITIES); } })
      .catch(() => { /* closing-soon widgets simply stay empty */ });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    const db = requireSupabase();
    const count = (table: string) =>
      db.from(table).select('id', { count: 'exact', head: true }).eq('workspace_id', current.id);
    Promise.all([
      count('leads'), count('searches'), count('workspace_members'),
      db.from('searches').select('*').eq('workspace_id', current.id),
      db.from('search_runs').select('*').eq('workspace_id', current.id)
        .order('created_at', { ascending: false }).limit(30),
      db.from('leads').select('id, name, classification, dedup_key, score, first_seen_at, stage, source_keys, metadata, business_id, kind, workspace_id, website_url, domain, country, industry, score_breakdown, last_seen_at, created_at, updated_at').eq('workspace_id', current.id).is('deleted_at', null)
        .order('first_seen_at', { ascending: false }).limit(100),
    ])
      .then(([leads, searches, members, searchRows, runRows, leadRows]) => {
        if (!cancelled && !searchRows.error && !leadRows.error) {
          const searchList = (searchRows.data ?? []) as Search[];
          const leadList = (leadRows.data ?? []) as Lead[];
          const tracked = new Set(leadList.filter((l) => l.classification === 'grant')
            .map((l) => l.dedup_key).filter(Boolean) as string[]);
          setDueSearches(searchList.filter((x) => isDue(x)));
          setNewLeads(leadList.filter((l) => l.classification !== 'grant' &&
            Date.now() - new Date(l.first_seen_at).getTime() <= 7 * 86_400_000).slice(0, 5));
          setAlertInputs({
            searches: searchList, runs: (runRows.data ?? []) as SearchRunRow[],
            leads: leadList, tracked,
          });
        }
        if (cancelled) return;
        const firstError = leads.error ?? searches.error ?? members.error;
        if (firstError) setCountError(firstError.message);
        else {
          setCounts({
            leads: leads.count ?? 0,
            searches: searches.count ?? 0,
            members: members.count ?? 0,
          });
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setCountError(errorMessage(e, 'Could not load counts.'));
      });
    return () => {
      cancelled = true;
    };
  }, [current]);

  // Master dashboard: totals across every workspace this user belongs to.
  // Row-level security means only their own workspaces can ever be counted.
  useEffect(() => {
    if (!workspaces.length) return;
    let cancelled = false;
    const db = requireSupabase();
    void Promise.all(workspaces.map(async (w) => {
      const [leads, searches] = await Promise.all([
        db.from('leads').select('id', { count: 'exact', head: true }).eq('workspace_id', w.id).is('deleted_at', null),
        db.from('searches').select('id', { count: 'exact', head: true }).eq('workspace_id', w.id),
      ]);
      return { workspaceId: w.id, name: w.name, leads: leads.count ?? 0, searches: searches.count ?? 0 };
    })).then((rows) => { if (!cancelled) setMaster(rows); }).catch(() => { /* master card stays hidden */ });
    return () => { cancelled = true; };
  }, [workspaces]);

  useEffect(() => {
    if (alertInputs) {
      setAlerts(buildAlerts({
        searches: alertInputs.searches, runs: alertInputs.runs,
        leads: alertInputs.leads, grants, trackedGrantKeys: alertInputs.tracked,
      }));
    }
  }, [alertInputs, grants]);

  if (!current) return null;

  const closingOpps = closingSoonOpps(opps, 30).slice(0, 5);
  const closingGrants = grants
    .map((g) => ({ g, d: daysLeft(parseDeadline(g.rolling_or_deadline)) }))
    .filter(({ g, d }) => isOpen(g) && d !== null && d >= 0 && d <= 21)
    .sort((a, b) => (a.d ?? 999) - (b.d ?? 999)).slice(0, 5);

  const stats = [
    { label: 'Businesses', value: businesses.length, to: '/settings' },
    { label: 'Searches', value: counts?.searches, to: '/searches' },
    { label: 'Leads', value: counts?.leads, to: '/leads' },
    { label: 'Team members', value: counts?.members, to: '/settings' },
  ];

  return (
    <div className="space-y-6">
      <header>
        <h1>{cleanInline(current.name)}</h1>
        <p className="mt-1 text-sm text-mist-300">What would you like to do today?</p>
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['/searches','Find customers','Search sales, companies, people, competitors and news'],
            ['/leads','Work your leads','Hot leads first, approach plan, delete what you do not want'],
            ['/jobs','Job Finder','Resume, job boards, data annotation, approve applications'],
            ['/sell','Sell + pitch deck','Pitch strength, WhatsApp/email pitch, quotes'],
            ['/predictions','Predictions','Markets, inflation, takeovers, sales — daily'],
          ].map(([to,title,body],i)=>(
            <Link key={to} to={to} className={`rounded-2xl border p-5 transition hover:border-teal-glow ${i===0?'border-teal-500/50 bg-teal-500/10':'border-navy-700 bg-navy-900/80'}`}>
              <p className="text-lg font-bold">{title}</p><p className="mt-1 text-sm text-mist-300">{body}</p>
            </Link>
          ))}
        </div>
      </header>

      {(() => {
        const brief = buildDailyBrief({
          leads: alertInputs?.leads ?? [], signals: predSignals,
          topic: predMeta.topic || businesses[0]?.name || '',
          dueSearches: dueSearches.length, offer: businesses[0]?.name ?? '',
          deadlines: [
            ...closingOpps.map((o) => ({ label: o.name, days: daysLeft(parseDeadline(o.deadline)) ?? 999, href: '/opportunities', kind: String(o.kind ?? 'Opportunity') })),
            ...closingGrants.map(({ g, d }) => ({ label: g.program, days: d ?? 999, href: '/grants', kind: 'Grant' })),
          ],
        });
        return (
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">Daily brief — {brief.date}</h2>
                <p className="mt-1 text-sm text-mist-300">{brief.headline}</p>
              </div>
              <Button variant="ghost" onClick={() => { void navigator.clipboard?.writeText(brief.copyText); setBriefCopied(true); }}>
                {briefCopied ? 'Copied ✓' : 'Copy daily brief'}
              </Button>
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-3">
              <div className="rounded-xl border border-navy-700 p-4">
                <h3 className="font-semibold">Hot leads first</h3>
                {brief.hot.length === 0 ? <p className="mt-2 text-sm text-mist-400">No leads yet. <Link className="text-teal-glow hover:underline" to="/searches">Run Find customers</Link>.</p> : (
                  <ol className="mt-2 space-y-2 text-sm">
                    {brief.hot.map((h) => (
                      <li key={h.id}><Link className="font-semibold text-teal-glow hover:underline" to="/leads">{h.name}</Link>
                        <span className="text-mist-400"> · {h.heat} {h.score}/100</span>
                        <p className="text-mist-300">{h.nextAction}</p></li>
                    ))}
                  </ol>
                )}
              </div>
              <div className="rounded-xl border border-navy-700 p-4">
                <h3 className="font-semibold">Predictions</h3>
                <p className="mt-2 text-sm text-mist-300">{brief.prediction.topic}: confidence {brief.prediction.confidenceLabel} ({brief.prediction.confidenceScore}/100) from {brief.prediction.signalCount} signal(s).</p>
                {brief.prediction.topAreas.length ? (
                  <ul className="mt-2 space-y-1 text-sm">{brief.prediction.topAreas.map((a) => <li key={a}>{a}</li>)}</ul>
                ) : <p className="mt-2 text-sm text-mist-400">No signals yet today.</p>}
                <Link className="mt-2 inline-block text-sm font-semibold text-teal-glow hover:underline" to="/predictions">Open Predictions — refresh today</Link>
                <p className="mt-1 text-xs text-mist-400">Not financial advice. No guarantees.</p>
              </div>
              <div className="rounded-xl border border-navy-700 p-4">
                <h3 className="font-semibold">Deadlines</h3>
                {brief.deadlines.length === 0 ? <p className="mt-2 text-sm text-mist-400">Nothing closing soon found.</p> : (
                  <ul className="mt-2 space-y-2 text-sm">
                    {brief.deadlines.map((d) => (
                      <li key={d.label}><Link className="font-semibold text-teal-glow hover:underline" to={d.href}>{cleanInline(d.label)}</Link>
                        <span className={d.days <= 7 ? 'font-bold text-amber-300' : 'text-mist-400'}> · {d.days} day(s) left</span></li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <h3 className="mt-4 font-semibold">Do today</h3>
            <ol className="mt-2 space-y-1 text-sm">
              {brief.checklist.map((c, i) => <li key={c}><span className="mr-2 font-bold text-teal-glow">{i + 1}.</span>{c}</li>)}
            </ol>
          </Card>
        );
      })()}

      <ErrorNote message={error ?? countError} />

      <DailyUpdatePanel leads={alertInputs?.leads ?? []} signals={predSignals} dueSearches={dueSearches.length}
        closingSoon={closingGrants.length + closingOpps.length} predictionLastRefresh={predMeta.lastAutoDate} />

      <EvolvePanel input={{ leads: alertInputs?.leads ?? [], signals: predSignals, searchesRun: counts?.searches ?? 0, feedback: {
        relevant: (alertInputs?.leads ?? []).filter((l) => l.stage === 'interested').length,
        notRelevant: (alertInputs?.leads ?? []).filter((l) => l.stage === 'not_interested').length,
        wrongAudience: 0,
      } }} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} to={s.to}>
            <Card className="transition hover:border-teal-glow">
              <p className="text-3xl font-bold">{s.value ?? '–'}</p>
              <p className="mt-1 text-sm text-mist-400">{cleanInline(String(s.label ?? ''))}</p>
            </Card>
          </Link>
        ))}
      </div>

      {master.length > 1 ? (() => {
        const totals = masterTotals(master);
        return (
          <Card>
            <h2 className="font-semibold">All your workspaces</h2>
            <p className="mt-1 text-sm text-mist-300">{totals.workspaces} workspaces · {totals.leads} leads · {totals.searches} searches in total. Each workspace stays separate — this is only a summary.</p>
            <ul className="mt-3 space-y-1 text-sm">
              {totals.rows.map((r) => (
                <li key={r.workspaceId} className="flex flex-wrap items-center gap-2">
                  <button type="button" className="font-semibold text-teal-glow hover:underline" onClick={() => selectWorkspace(r.workspaceId)}>{cleanInline(r.name)}</button>
                  <span className="text-mist-400">{r.leads} leads · {r.searches} searches{r.workspaceId === current.id ? ' · open now' : ''}</span>
                </li>
              ))}
            </ul>
          </Card>
        );
      })() : null}

      {(() => {
        const biz = businesses[0];
        const state = biz ? readGrowth(biz.icp) : null;
        const allLeads = alertInputs?.leads ?? [];
        const acts = nextBestActions({
          progress: state ? growthProgress(state, allLeads) : null,
          funnel: funnelCounts(allLeads), roi: sourceRoi(allLeads),
          closingSoon: [
            ...closingOpps.map((o) => ({ label: o.name, days: daysLeft(parseDeadline(o.deadline)) ?? 99 })),
            ...closingGrants.map(({ g, d }) => ({ label: g.program, days: d ?? 99 })),
          ].filter((c) => c.days >= 0 && c.days <= 21),
          dueSearches: dueSearches.length,
          hasTarget: !!state && (state.target.users > 0 || state.target.companies > 0 || state.target.revenue > 0),
          hasBusiness: businesses.length > 0,
        });
        return (
          <Card>
            <h2 className="font-semibold">Do these next</h2>
            <ol className="mt-3 space-y-2">
              {acts.slice(0, 3).map((a, i) => (
                <li key={a.title} className="rounded-xl border border-navy-700 p-3 text-sm">
                  <span className="mr-2 font-bold text-teal-glow">{i + 1}.</span>
                  <Link to={a.href} className="font-semibold text-teal-glow hover:underline">{cleanInline(a.title)}</Link>
                  <p className="mt-1 text-mist-300">{cleanInline(a.detail)}</p>
                </li>
              ))}
            </ol>
          </Card>
        );
      })()}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <h2 className="font-semibold">Due saved searches ({dueSearches.length})</h2>
          {dueSearches.length === 0 ? (
            <p className="mt-2 text-sm text-mist-400">Nothing due right now.</p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm">
              {dueSearches.slice(0, 5).map((x) => (
                <li key={x.id}><Link className="text-teal-glow hover:underline" to="/searches">{cleanInline(searchName(x))}</Link>
                  <span className="text-mist-400"> · {x.schedule}</span></li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="font-semibold">Closing soon ({closingGrants.length + closingOpps.length})</h2>
          {closingGrants.length === 0 ? (
            <p className="mt-2 text-sm text-mist-400">Nothing closing in the next 3 weeks.</p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm">
              {closingOpps.map((o) => (
                <li key={oppKey(o)}><Link className="text-teal-glow hover:underline" to="/opportunities">{cleanInline(o.name)}</Link>
                  <span className="text-mist-400"> · {cleanInline(String(o.kind ?? ''))} · {daysLeft(parseDeadline(o.deadline))} days left</span></li>
              ))}
              {closingGrants.map(({ g, d }) => (
                <li key={grantKey(g)}><Link className="text-teal-glow hover:underline" to="/grants">{cleanInline(g.program)}</Link>
                  <span className="text-mist-400"> · {d} days left</span></li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="font-semibold">New leads, last 7 days ({newLeads.length})</h2>
          {newLeads.length === 0 ? (
            <p className="mt-2 text-sm text-mist-400">No new leads this week. Run a saved search to refresh.</p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm">
              {newLeads.map((l) => (
                <li key={l.id}><Link className="text-teal-glow hover:underline" to="/leads">{cleanInline(l.name)}</Link>
                  <span className="text-mist-400"> · {l.score ?? '–'}/100</span></li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <details className="rounded-2xl border border-navy-700 bg-navy-900/60 px-5 py-2">
        <summary>Alerts ({alerts.length})</summary>
        <div className="pb-4">
        {alerts.length === 0 ? (
          <p className="mt-3 text-sm text-mist-400">Nothing needs attention right now.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {alerts.slice(0, 10).map((a) => (
              <li key={a.id} className="rounded-xl border border-navy-700 p-3 text-sm">
                <span className={`mr-2 rounded-full px-2 py-0.5 text-xs ${
                  a.severity === 'urgent' ? 'bg-red-950 text-red-200'
                  : a.severity === 'warn' ? 'bg-amber-900 text-amber-100' : 'bg-navy-700'}`}>
                  {a.severity}
                </span>
                <Link className="font-medium text-teal-glow hover:underline" to={a.href}>{cleanInline(a.title)}</Link>
                <p className="mt-1 text-mist-300">{cleanInline(a.detail)}</p>
              </li>
            ))}
          </ul>
        )}
        </div>
      </details>

      {businesses.length === 0 ? (
        <Card>
          <h2 className="mb-2 font-semibold">Next step: add your business</h2>
          <p className="mb-3 text-sm text-mist-300">
            Discovery needs to know what you offer and who it is for. Add the
            what you offer and who it is for.
          </p>
          <Link
            to="/onboarding/business"
            className="inline-block rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950 hover:bg-teal-glow"
          >
            Add business
          </Link>
        </Card>
      ) : (
        <Card>
          <h2 className="mb-3 font-semibold">Your businesses</h2>
          <ul className="space-y-3">
            {businesses.map((b) => (
              <li key={b.id} className="rounded-xl border border-navy-700 p-3">
                <p className="font-medium">{cleanInline(b.name)}</p>
                {b.description ? <p className="text-sm text-mist-300">{cleanInline(b.description)}</p> : null}
                {b.keywords.length > 0 ? (
                  <p className="mt-1 text-xs text-mist-400">{cleanInline(b.keywords.join(' · '))}</p>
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
            { done: (counts?.leads ?? 0) > 0, label: 'Look at your leads', to: '/leads' },
            { done: false, label: 'Set your own user, company and money target', to: '/growth' },
            { done: false, label: 'Check your website', to: '/analyser' },
            { done: (counts?.members ?? 0) > 1, label: 'Invite a teammate when ready', to: '/settings' },
          ].map((step) => (
            <li key={step.label} className="flex items-center gap-3 rounded-lg border border-navy-700 px-3 py-2">
              <span aria-hidden="true" className={step.done ? 'text-teal-glow' : 'text-mist-400'}>{step.done ? '✓' : '○'}</span>
              <Link to={step.to} className="font-medium text-teal-glow hover:underline">{cleanInline(String(step.label ?? ''))}</Link>
              <span className="ml-auto text-xs text-mist-400">{step.done ? 'Done' : 'To do'}</span>
            </li>
          ))}
        </ol>
        {counts?.leads === 0 ? (
          <div className="mt-4">
            <EmptyState title="No leads yet — and that is honest"
              body="Run a search to fill this board with real, evidence-backed leads. The sample below is only a labelled preview and is never saved as real data." />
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
        <p className="mt-1 text-sm text-mist-300">See the shape of a result before you run a real search. Nothing here is saved to your workspace.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {[
            ['92', 'Active buyer', '“We are looking for a provider this quarter.”'],
            ['87', 'Grant', 'Deadline and eligibility shown with the official link.'],
            ['78', 'Partner', 'Public post asking for collaborators, dated and sourced.'],
          ].map(([score, kind, quote]) => (
            <div key={kind} className="rounded-xl border border-dashed border-navy-600 p-3 text-sm">
              <p><strong className="text-amber-300">{score}/100</strong> · {kind}</p>
              <p className="mt-1 text-mist-300">{quote}</p>
              <p className="mt-1 text-xs text-mist-400">Sample evidence · sample source · sample date</p>
            </div>
          ))}
        </div>
        <Link to="/searches" className="mt-4 inline-block rounded-xl bg-teal-500 px-5 py-2.5 text-sm font-semibold text-navy-950 hover:bg-teal-glow">Run a real search</Link>
        </div>
      </details>
    </div>
  );
}
