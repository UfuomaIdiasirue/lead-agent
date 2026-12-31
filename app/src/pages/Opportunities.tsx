import { cleanInline } from '../lib/markdown';
import { friendlyError } from '../lib/friendlyError';
import { displayName, formatDate, plainLabel, plural } from '../lib/format';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, EmptyState, ErrorNote, Field, NoWorkspace } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { errorMessage } from '../lib/errors';
import { requireSupabase } from '../lib/supabase';
import { downloadText, exportFilename, toCsv } from '../lib/s4';
import {
   OPP_CHECKED, parseDeadline, daysLeft, oppKey, filterOpps,
  sortOpps, closingSoonOpps, oppNextAction, oppExpired, oppOpen, buildCalendar, oppExportRows,
  OPP_EXPORT_COLUMNS, oppPlainText, oppFocusLabel, type Opportunity, type OppCountry, type OppKind, type OppSort,
} from '../lib/opportunities';
import { OPPORTUNITIES } from '../lib/opportunitiesData';
import { useCheckedGrants } from '../lib/loadCheckedGrants';
import { DailyFinds } from '../components/DailyFinds';
import { AppliedList, ApplyButtons } from '../components/Applied';
import { useApplications } from '../lib/useApplications';
import type { Applyable } from '../lib/applications';
import type { FindKind } from '../lib/dailyFinds';

type Tab = 'all' | OppKind | 'calendar';
/** Plain display text: no tech talk, no raw codes or separators. */
const plainText = (v: string | null | undefined, businessName?: string | null): string =>
  oppPlainText(cleanInline(String(v ?? '')), businessName);
const PAGE = 30;
const isInvestor = (o: Opportunity) => o.kind === 'investor' || o.kind === 'accelerator';
const asItem = (o: Opportunity): Applyable => ({ kind: isInvestor(o) ? 'investor' : 'grant', itemKey: oppKey(o), title: o.name, funder: o.org, url: o.url });
const CHECKED_URLS = OPPORTUNITIES.map((o) => o.url);
const DAILY_KINDS: Partial<Record<Tab, FindKind[]>> = {
  all: ['investor', 'accelerator', 'scholarship', 'embassy_grant'],
  investor: ['investor'], accelerator: ['accelerator'], scholarship: ['scholarship'],
  embassy_grant: ['embassy_grant'], tender_portal: ['tender'],
};
const STAGES = ['', 'pre-seed', 'seed', 'early', 'angel', 'masters', 'doctoral', 'small grant'];
const FOCUS = ['', 'AI', 'developer', 'wellbeing', 'productivity', 'Africa', 'SaaS', 'scholarship', 'embassy', 'masters', 'civil society'];

export default function OpportunitiesPage() {
  const { current, businesses } = useWorkspace();
  const businessName = displayName(current?.name) || null;
  const fitLabel = businessName ? `Fit for ${businessName}` : 'Fit for your business';
  const plain = (v: string | null | undefined) => plainText(v, businessName);
  const checkedGrants = useCheckedGrants();
  const apps = useApplications(current?.id ?? null);
  const { find: findApplied } = apps;
  const pool = useMemo(() => OPPORTUNITIES.filter((o) => findApplied(asItem(o))?.status !== 'applied'), [findApplied]);
  const [tab, setTab] = useState<Tab>('all');
  const [query, setQuery] = useState('');
  const [country, setCountry] = useState<OppCountry>('all');
  useEffect(() => {
    const geo = businesses.map((b) => String(b.icp?.geographies ?? '')).join(' ');
    if (/\bnigeria\b/i.test(geo)) setCountry((c) => c === 'all' ? 'nigeria' : c);
    else if (/\bafrica\b/i.test(geo)) setCountry((c) => c === 'all' ? 'africa' : c);
  }, [businesses]);
  const [stage, setStage] = useState('');
  const [focus, setFocus] = useState('');
  const [openOnly, setOpenOnly] = useState(true);
  const [trackedOnly, setTrackedOnly] = useState(false);
  const [sort, setSort] = useState<OppSort>('deadline');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showCount, setShowCount] = useState(PAGE);
  const [tracked, setTracked] = useState<Set<string>>(new Set());
  const [trackedGrants, setTrackedGrants] = useState<Set<string>>(new Set());
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const busyRef = useRef<Set<string>>(new Set());
  const loadGenRef = useRef(0);
  const workspaceRef = useRef<string | null>(null);
  workspaceRef.current = current?.id ?? null;

  const loadTracked = useCallback(async () => {
    if (!current) return;
    const gen = ++loadGenRef.current;
    const ws = current.id;
    const { data, error: qErr } = await requireSupabase()
      .from('leads').select('dedup_key, classification')
      .eq('workspace_id', ws).is('deleted_at', null)
      .in('classification', ['investor', 'accelerator', 'grant']);
    if (gen !== loadGenRef.current || workspaceRef.current !== ws) return;
    if (qErr) setError(friendlyError(qErr));
    else {
      const rows = data ?? [];
      setTracked(new Set(rows.filter((r) => r.classification !== 'grant')
        .map((r) => r.dedup_key as string).filter(Boolean)));
      setTrackedGrants(new Set(rows.filter((r) => r.classification === 'grant')
        .map((r) => r.dedup_key as string).filter(Boolean)));
    }
  }, [current]);
  useEffect(() => { void loadTracked(); }, [loadTracked]);

  const trackedAll = useMemo(() => new Set([...tracked, ...trackedGrants]), [tracked, trackedGrants]);
  const trackedCount = useMemo(
    () => OPPORTUNITIES.filter((o) => trackedAll.has(oppKey(o))).length, [trackedAll]);
  const visible = useMemo(() => sortOpps(filterOpps(pool, {
    tab: tab === 'calendar' ? 'all' : tab, query, country, stage, focus, openOnly, trackedOnly,
  }, trackedAll), sort), [pool, tab, query, country, stage, focus, openOnly, trackedOnly, trackedAll, sort]);
  useEffect(() => { setShowCount(PAGE); }, [tab, query, country, stage, focus, openOnly, trackedOnly, sort]);
  const urgent = useMemo(() => closingSoonOpps(pool, 30), [pool]);
  const calendar = useMemo(() => buildCalendar(OPPORTUNITIES, trackedAll, checkedGrants, trackedGrants),
    [trackedAll, checkedGrants, trackedGrants]);
  const counts = {
    investor: OPPORTUNITIES.filter((o) => o.kind === 'investor').length,
    accelerator: OPPORTUNITIES.filter((o) => o.kind === 'accelerator').length,
    grant_giver: OPPORTUNITIES.filter((o) => o.kind === 'grant_giver').length,
    tender_portal: OPPORTUNITIES.filter((o) => o.kind === 'tender_portal').length,
    scholarship: OPPORTUNITIES.filter((o) => o.kind === 'scholarship').length,
    embassy_grant: OPPORTUNITIES.filter((o) => o.kind === 'embassy_grant').length,
  };
  if (!current) return <NoWorkspace />;

  async function track(o: Opportunity) {
    if (!current) return;
    const key = oppKey(o);
    if (busyRef.current.has(key)) return; // double-click: one insert only
    if (trackedAll.has(key)) { setNotice(`“${o.name}” is already on your leads board.`); return; }
    busyRef.current.add(key);
    setBusyKey(key); setError(null); setNotice(null);
    try {
      const db = requireSupabase();
      const { data: existing } = await db.from('leads').select('id')
        .eq('workspace_id', current.id).eq('dedup_key', key)
        .is('deleted_at', null).limit(1);
      if (existing?.length) {
        setNotice(`“${o.name}” is already on your leads board — no duplicate added.`);
        await loadTracked();
        return;
      }
      const { data: lead, error: insErr } = await db.from('leads').insert({
        workspace_id: current.id, kind: 'opportunity', classification: o.kind === 'investor' || o.kind === 'accelerator' ? o.kind : 'grant',
        name: `${o.name} — ${o.org}`.slice(0, 200), website_url: o.url,
        dedup_key: oppKey(o), stage: 'new', score: o.fit * 20,
        source_keys: ['opportunity-radar'],
        metadata: { amount: o.amount, deadline: o.deadline, stage: o.stage, focus: o.focus,
          country: o.country, eligibility: o.eligibility, fit_notes: o.fit_notes,
          status: o.status, date_checked: o.date_checked, next_action: oppNextAction(o) },
      }).select('id').single();
      if (insErr || !lead) throw insErr ?? new Error('Could not track opportunity.');
      await db.from('evidence').upsert({
        workspace_id: current.id, lead_id: lead.id, source_key: 'opportunity-radar',
        url: o.url, quote: (o.fit_notes || o.focus).slice(0, 300),
        signal_type: o.kind, published_at: null,
      }, { onConflict: 'lead_id,url', ignoreDuplicates: true });
      setNotice(`Tracking “${o.name}” on your leads board.`);
      await loadTracked();
    } catch (e) { setError(errorMessage(e, 'Could not track this opportunity.')); }
    finally { busyRef.current.delete(key); setBusyKey(null); }
  }

  function exportCsv() {
    downloadText(exportFilename('opportunities', 'csv'),
      toCsv(oppExportRows(visible, trackedAll), OPP_EXPORT_COLUMNS), 'text/csv');
    setNotice(`Exported ${plural(visible.length, 'opportunity', 'opportunities')} as CSV.`);
  }

  return (
    <div className="space-y-6">
      <header>
        <h1>Investors and more</h1>
        <p className="mt-1 text-sm text-mist-300">
Investors, accelerators, scholarships, embassy grants and tenders, all countries. Checked {formatDate(OPP_CHECKED)}. Confirm on the official page.
        </p>
      </header>

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Opportunity type">
        {([['all', `All (${OPPORTUNITIES.length})`], ['investor', `Investors (${counts.investor})`],
          ['accelerator', `Accelerators (${counts.accelerator})`], ['grant_giver', `Grant-givers (${counts.grant_giver})`], ['tender_portal', `Bids/Tenders (${counts.tender_portal})`], ['scholarship', `Scholarships (${counts.scholarship})`], ['embassy_grant', `Embassy grants (${counts.embassy_grant})`], ['calendar', 'Calendar']] as [Tab, string][])
          .map(([t, label]) => (
            <Button key={t} variant={tab === t ? 'primary' : 'ghost'} onClick={() => setTab(t)}>{label}</Button>
          ))}
      </div>

      {urgent.length && tab !== 'calendar' ? (
        <Card className="border-amber-800">
          <h2 className="font-semibold text-amber-300">Closing soon (next 30 days)</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {urgent.map((o) => (
              <li key={oppKey(o)}><strong>{plain(o.name)}</strong> ({plainLabel(o.kind)}) — {plain(o.deadline)}
                {' '}({(daysLeft(parseDeadline(o.deadline)) ?? 0) === 0 ? 'closes today' : `${plural(daysLeft(parseDeadline(o.deadline)) ?? 0, 'day')} left`}) · {plain(o.amount)}</li>
            ))}
          </ul>
        </Card>
      ) : null}

      <ErrorNote message={error} />
      {notice ? <Card className="border-teal-800"><p className="text-sm">{cleanInline(notice ?? '')}{' '}
        <Link className="font-semibold text-teal-glow hover:underline" to="/leads">Open leads board →</Link></p></Card> : null}

      {tab === 'calendar' ? (
        <div className="space-y-4">
          <p className="text-sm text-mist-300">Dated deadlines by month. Rolling deadlines are not shown.</p>
          {calendar.length === 0 ? <EmptyState title="No dated deadlines"
            body="Most investors accept pitches year-round." /> :
            calendar.map(({ month, items }) => (
              <Card key={month}>
                <h2 className="font-semibold">{month} ({items.length})</h2>
                <ul className="mt-2 space-y-2 text-sm">
                  {items.map((it) => (
                    <li key={it.key} className="flex flex-wrap gap-x-2">
                      <span className="rounded-full bg-navy-700 px-2 py-0.5 text-xs capitalize">{plainLabel(it.kind)}</span>
                      <a className="font-medium text-teal-glow hover:underline" href={it.url} target="_blank" rel="noreferrer">{plain(it.title)}</a>
                      <span className="text-mist-400">{plain(it.org)} · {formatDate(it.date)} · {it.days < 0 ? `${plural(-it.days, 'day')} ago` : it.days === 0 ? 'closes today' : `${plural(it.days, 'day')} left`} · {plain(it.amount)}{it.tracked ? ' · Tracked' : ''}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
        </div>
      ) : (
        <>
          <Card>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Search"><input value={query} onChange={(e) => setQuery(e.target.value)}
                placeholder="AI agents, wellbeing, Africa…" /></Field>
              <Field label="Country eligibility">
                <select value={country} onChange={(e) => setCountry(e.target.value as OppCountry)}>
                  <option value="all">All countries ({OPPORTUNITIES.length})</option>
                  <option value="worldwide">Worldwide / global / remote</option>
                  <option value="africa">Africa incl. Nigeria</option>
                  <option value="nigeria">Nigeria mentioned</option>
                  <option value="unknown">Unknown — verify</option>
                </select></Field>
              <Field label="Stage"><select value={stage} onChange={(e) => setStage(e.target.value)}>
                {STAGES.map((s) => <option key={s} value={s}>{s ? oppFocusLabel(s) : 'Any stage'}</option>)}</select></Field>
              <Field label="Focus"><select value={focus} onChange={(e) => setFocus(e.target.value)}>
                {FOCUS.map((s) => <option key={s} value={s}>{s ? oppFocusLabel(s) : 'Any focus'}</option>)}</select></Field>
              <Field label="Sort by"><select value={sort} onChange={(e) => setSort(e.target.value as OppSort)}>
                <option value="deadline">Deadline (soonest first)</option>
                <option value="fit">{fitLabel}</option></select></Field>
            </div>
            <div className="mt-4 flex flex-wrap gap-4 text-sm">
              {([['Open / accepting', openOnly, setOpenOnly], ['Tracked by me', trackedOnly, setTrackedOnly]] as const)
                .map(([label, val, set]) => (
                  <label key={label} className="flex items-center gap-2">
                    <input type="checkbox" className="w-auto" checked={val}
                      onChange={(e) => set(e.target.checked)} /> {label}</label>
                ))}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <p className="text-xs text-mist-400" role="status">
                Showing{' '}{Math.min(showCount, visible.length)}{' '}of{' '}{plural(visible.length, 'matching opportunity', 'matching opportunities')}
                {' '}({OPPORTUNITIES.length} in total; the tab, filters{openOnly ? ', Open / accepting' : ''} and already-applied items hide the rest)
                {' '}· {trackedCount} tracked.
                {visible.length > showCount ? ` Press Show more below to see the next ${Math.min(PAGE, visible.length - showCount)}.` : ''}
              </p>
              <Button variant="ghost" disabled={visible.length === 0} onClick={exportCsv}>Export CSV</Button>
            </div>
          </Card>

          <AppliedList apps={apps} kinds={['grant', 'investor']} />
          {DAILY_KINDS[tab] ? <DailyFinds key={tab} kinds={DAILY_KINDS[tab]} checkedUrls={CHECKED_URLS} checkedTitles={OPPORTUNITIES.flatMap((o) => [o.name, `${o.name} ${o.org}`])} query={query} country={country === 'nigeria' ? 'Nigeria' : country === 'africa' ? 'Nigeria' : null} apps={apps} /> : null}
          {visible.length === 0 ? <EmptyState title="No opportunities match those filters"
            body="Try All countries or clear a filter." /> : (
            <ul className="space-y-3">{visible.slice(0, showCount).map((o) => {
              const key = oppKey(o); const d = daysLeft(parseDeadline(o.deadline));
              const isTracked = trackedAll.has(key);
              return (
                <li key={key}><Card className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><p className="font-semibold">{plain(o.name)}</p>
                      <p className="text-sm text-mist-300">{plain(o.org)} · {plain(o.amount)} · {plain(o.stage)}</p></div>
                    <div className="flex gap-2 text-xs">
                      <span className="rounded-full bg-navy-700 px-2 py-0.5 capitalize">{plainLabel(o.kind)}</span>
                      <span className="rounded-full bg-navy-700 px-2 py-0.5">Fit {o.fit}/5</span>
                      <span className="rounded-full bg-navy-700 px-2 py-0.5 capitalize">{oppExpired(o)?'Expired — deadline passed':oppOpen(o)?'Open':plain(o.status)}</span>
                      {isTracked ? <span className="rounded-full bg-teal-900 px-2 py-0.5">Tracked</span> : null}
                    </div>
                  </div>
                  <dl className={`mt-3 grid gap-2 rounded-xl border-l-4 bg-navy-950/60 p-3 text-sm sm:grid-cols-2 ${o.kind === 'investor' || o.kind === 'accelerator' ? 'border-l-violet-400' : 'border-l-emerald-400'}`}>
                    <div><dt className="font-semibold text-mist-400">{o.kind === 'investor' || o.kind === 'accelerator' ? 'Cheque size' : 'Amount'}</dt>
                      <dd className="text-mist-100">{plain(o.amount) || 'Not stated — check the official page'}</dd></div>
                    <div><dt className="font-semibold text-mist-400">{o.kind === 'investor' || o.kind === 'accelerator' ? 'Stage' : 'Who it is for'}</dt>
                      <dd className="text-mist-100">{plain(o.stage) || 'Not stated — check the official page'}</dd></div>
                    <div><dt className="font-semibold text-mist-400">Focus</dt>
                      <dd className="text-mist-100">{plain(o.focus)}</dd></div>
                    <div><dt className="font-semibold text-mist-400">Eligible countries</dt>
                      <dd className="text-mist-100">{plain(o.country)} · {plain(o.eligibility)}</dd></div>
                    <div><dt className="font-semibold text-mist-400">Deadline</dt>
                      <dd className="text-mist-100">{plain(o.deadline)}
                        {d !== null ? ` — ${d < 0 ? `${plural(-d, 'day')} ago (verify new round)` : d === 0 ? 'closes today' : `${plural(d, 'day')} left`}` : ''}</dd></div>
                    <div><dt className="font-semibold text-mist-400">{fitLabel}</dt>
                      <dd className="text-mist-100">Fit {o.fit}/5 — {plain(o.fit_notes)}</dd></div>
                  </dl>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="ghost" onClick={() => setExpanded(expanded === key ? null : key)}>
                      {expanded === key ? 'Hide details' : 'Details'}</Button>
                    <ApplyButtons item={asItem(o)} apps={apps} label={isInvestor(o) ? 'Pitch on official page' : 'Apply on official page'} />
                    <Button disabled={isTracked || busyKey === key} onClick={() => void track(o)}>
                      {isTracked ? 'On leads board' : busyKey === key ? 'Tracking…' : 'Track'}</Button>
                  </div>
                  {expanded === key ? (
                    <div className="mt-4 space-y-2 text-sm text-mist-200">
                      <p><strong>Checked:</strong> {plain(o.date_checked)}</p>
                      <p className="text-teal-glow"><strong>Next action:</strong> {plain(oppNextAction(o))}</p>
                    </div>) : null}
                </Card></li>
              );
            })}</ul>
          )}
          {visible.length > 0 ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm text-mist-300" role="status">Showing{' '}{Math.min(showCount, visible.length)}{' '}of{' '}{plural(visible.length, 'matching opportunity', 'matching opportunities')}.</p>
              {showCount < visible.length ? (
                <Button variant="ghost" onClick={() => setShowCount((n) => n + PAGE)}>Show more ({visible.length - showCount} more)</Button>
              ) : null}
              {showCount > PAGE ? <Button variant="ghost" onClick={() => setShowCount(PAGE)}>Show fewer</Button> : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
