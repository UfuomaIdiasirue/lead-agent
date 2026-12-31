import { cleanInline } from '../lib/markdown';
import { friendlyError } from '../lib/friendlyError';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Card, EmptyState, ErrorNote, Field, NoWorkspace } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { errorMessage } from '../lib/errors';
import {
  lastChecked, parseDeadline, daysLeft, daysLeftLabel, isOpen, isWorldwide,
  countryMatches, countryStatus, whereLabel, grantTip, filterGrants, sortGrants,
  GRANT_TOPICS, grantTopics, type GrantTopic,
  grantKey, nextAction, grantStatus, grantStatusLabel, type Grant, type GrantSort, type CountryFilter,
} from '../lib/grants';
import { useCheckedGrants } from '../lib/loadCheckedGrants';
import { COUNTRIES } from '../lib/grantCountries';
import { requireSupabase } from '../lib/supabase';
import {
  GRANT_EXPORT_COLUMNS, downloadText, exportFilename, grantExportRows, toCsv, type DncRow,
} from '../lib/s4';
import type { Evidence, Lead } from '../lib/types';
import { DeepGrantsPanel } from '../components/GrowthPanels';
import { DailyFinds } from '../components/DailyFinds';
import { AppliedList, ApplyButtons } from '../components/Applied';
import { useApplications } from '../lib/useApplications';
import type { Applyable } from '../lib/applications';
import type { FindKind } from '../lib/dailyFinds';
import { grantExplainer } from '../lib/grantHelp';
import { applicantTypeLabel, dedupeCards } from '../lib/cardFormats';

const asItem = (g: Grant): Applyable => ({ kind: 'grant', itemKey: grantKey(g), title: g.program, funder: g.funder, url: g.url });
const DAILY_KINDS: FindKind[] = ['grant', 'credits'];
const COUNTRY_KEY = 'lead-agent:grant-country';
const savedCountry = (): string => {
  try { const c = localStorage.getItem(COUNTRY_KEY); return c && COUNTRIES.includes(c) ? c : 'all'; } catch { return 'all'; }
};
const STATUS_TEXT = { yes: 'Can apply', check: 'Check first', no: 'Cannot apply' } as const;

export default function GrantsPage() {
  const { current } = useWorkspace();
  const grants = useCheckedGrants();
  const apps = useApplications(current?.id ?? null);
  const { find: findApplied } = apps;
  // Applied ones leave the lists below, so nobody applies twice.
  const pool = useMemo(() => dedupeCards(grants.filter((g) => findApplied(asItem(g))?.status !== 'applied'), (g) => `${g.program} ${g.funder}`, (g) => g.url), [grants, findApplied]);
  const checkedUrls = useMemo(() => grants.map((g) => g.url), [grants]);
  const [params] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [topic, setTopic] = useState<GrantTopic | 'all'>(
    () => GRANT_TOPICS.find((t) => t.id === params.get('for'))?.id ?? 'all');
  const [openOnly, setOpenOnly] = useState(true);
  const [country, setCountry] = useState<CountryFilter>(savedCountry);
  const chooseCountry = (c: CountryFilter) => {
    setCountry(c);
    try { localStorage.setItem(COUNTRY_KEY, c); } catch { /* private mode: keep it for this visit only */ }
  };
  const picked = COUNTRIES.includes(country) ? country : null;
  const [fastOnly, setFastOnly] = useState(false);
  const [minAmount, setMinAmount] = useState(0);
  const [trackedOnly, setTrackedOnly] = useState(false);
  const [sort, setSort] = useState<GrantSort>('deadline');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showCount, setShowCount] = useState(30);
  const [tracked, setTracked] = useState<Set<string>>(new Set());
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
      .from('leads').select('dedup_key')
      .eq('workspace_id', ws).eq('classification', 'grant')
      .is('deleted_at', null);
    if (gen !== loadGenRef.current || workspaceRef.current !== ws) return;
    if (qErr) setError(friendlyError(qErr));
    else setTracked(new Set((data ?? []).map((r) => r.dedup_key as string).filter(Boolean)));
  }, [current]);

  useEffect(() => { void loadTracked(); }, [loadTracked]);
  useEffect(() => { setShowCount(30); }, [query, topic, openOnly, country, fastOnly, minAmount, trackedOnly, sort]);

  const visible = useMemo(
    () => sortGrants(
      filterGrants(pool, { query, topic, openOnly, country, fastOnly, minAmount, trackedOnly }, tracked),
      sort,
    ),
    [pool, query, topic, openOnly, country, fastOnly, minAmount, trackedOnly, tracked, sort],
  );
  // Matches the "Open now" box is hiding, so a known funder never looks missing.
  const hiddenNotOpen = useMemo(
    () => (openOnly && (query.trim() || topic !== 'all')
      ? filterGrants(pool, { query, topic, openOnly: false, country, fastOnly, minAmount, trackedOnly }, tracked).length - visible.length
      : 0),
    [pool, query, topic, openOnly, country, fastOnly, minAmount, trackedOnly, tracked, visible],
  );

  const urgent = useMemo(
    () => pool.filter((g) => {
      const d = daysLeft(parseDeadline(g.rolling_or_deadline));
      return isOpen(g) && (topic === 'all' || grantTopics(g).includes(topic)) && countryMatches(g, country) && d !== null && d >= 0 && d <= 21;
    }).sort((a, b) =>
      (daysLeft(parseDeadline(a.rolling_or_deadline)) ?? 999) -
      (daysLeft(parseDeadline(b.rolling_or_deadline)) ?? 999)),
    [pool, topic, country],
  );

  if (!current) return <NoWorkspace />;

  async function exportTracked(format: 'csv' | 'json') {
    if (!current) return;
    setError(null);
    const db = requireSupabase();
    const [{ data: rows, error: qErr }, { data: dncRows }] = await Promise.all([
      db.from('leads').select('*').eq('workspace_id', current.id)
        .eq('classification', 'grant').is('deleted_at', null),
      db.from('do_not_contact').select('match_type, value').eq('workspace_id', current.id),
    ]);
    if (qErr) { setError(friendlyError(qErr)); return; }
    const seenKeys = new Set<string>();
    const trackedLeads = ((rows ?? []) as Lead[]).filter((l) => {
      const k = l.dedup_key || `${l.name}|${l.website_url ?? ''}`;
      if (seenKeys.has(k)) return false;
      seenKeys.add(k); return true;
    });
    const { data: evRows } = trackedLeads.length
      ? await db.from('evidence').select('*').eq('workspace_id', current.id)
          .in('lead_id', trackedLeads.map((l) => l.id))
      : { data: [] };
    const grouped: Record<string, Evidence[]> = {};
    for (const row of (evRows ?? []) as Evidence[]) (grouped[row.lead_id] ??= []).push(row);
    const out = grantExportRows(trackedLeads, grouped, (dncRows ?? []) as DncRow[]);
    if (format === 'csv') {
      downloadText(exportFilename('tracked-grants', 'csv'), toCsv(out, GRANT_EXPORT_COLUMNS), 'text/csv');
    } else {
      downloadText(exportFilename('tracked-grants', 'json'),
        JSON.stringify({ exported_at: new Date().toISOString(), workspace: current.name, grants: out }, null, 2),
        'application/json');
    }
    setNotice(`Exported ${out.length} tracked grants as ${format.toUpperCase()}.`);
  }

  async function track(g: Grant) {
    if (!current) return;
    const key = grantKey(g);
    if (busyRef.current.has(key)) return;
    if (tracked.has(key)) { setNotice(`“${g.program}” is already on your leads board.`); return; }
    busyRef.current.add(key);
    setBusyKey(key);
    setError(null);
    setNotice(null);
    try {
      const db = requireSupabase();
      const { data: existing } = await db.from('leads').select('id')
        .eq('workspace_id', current.id).eq('dedup_key', key)
        .is('deleted_at', null).limit(1);
      if (existing?.length) {
        setNotice(`“${g.program}” is already on your leads board — no duplicate added.`);
        await loadTracked();
        return;
      }
      const { data: lead, error: insErr } = await db.from('leads').insert({
        workspace_id: current.id,
        kind: 'opportunity',
        classification: 'grant',
        name: `${g.program} — ${g.funder}`.slice(0, 200),
        website_url: g.url,
        dedup_key: grantKey(g),
        stage: 'new',
        score: isOpen(g) ? 60 : 30,
        source_keys: ['grant-radar'],
        metadata: {
          amount: g.amount, deadline: g.rolling_or_deadline,
          decision_timeline: g.decision_timeline, tier: g.tier,
          eligibility: g.eligibility, individual_eligible: g.individual_eligible,
          focus: g.focus, application_effort: g.application_effort,
          fit_notes: grantTip(g), status: grantStatus(g),
          country: whereLabel(g), date_checked: g.date_checked,
          next_action: nextAction(g),
        },
      }).select('id').single();
      if (insErr || !lead) throw insErr ?? new Error('Could not track grant.');
      await db.from('evidence').upsert({
        workspace_id: current.id, lead_id: lead.id, source_key: 'grant-radar',
        url: g.url, quote: g.focus.slice(0, 300),
        signal_type: 'grant', published_at: null,
      }, { onConflict: 'lead_id,url', ignoreDuplicates: true });
      setNotice(`Tracking “${g.program}” on your leads board.`);
      await loadTracked();
    } catch (e) {
      setError(errorMessage(e, 'Could not track this grant.'));
    } finally {
      busyRef.current.delete(key);
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1>Grants</h1>
        <p className="mt-1 text-sm text-mist-300">
{grants.filter((g)=>isOpen(g)).length} open now of {grants.length} grants and free credits, for people in every country. List last updated {lastChecked(grants)}. Confirm details on the official page before applying.
        </p>
      </header>

      <AppliedList apps={apps} kinds={['grant']} />

      {urgent.length ? (
        <Card className="border-amber-800">
          <h2 className="font-semibold text-amber-300">Closing soon (next 21 days)</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {urgent.slice(0, 8).map((g) => (
              <li key={grantKey(g)}>
                <strong>{cleanInline(String(g.program ?? ''))}</strong> — {cleanInline(String(g.rolling_or_deadline ?? ''))}
                {' '}({daysLeftLabel(daysLeft(parseDeadline(g.rolling_or_deadline)))}) · {cleanInline(String(g.amount ?? ''))}
              </li>
            ))}
          </ul>
          {urgent.length > 8 ? <p className="mt-2 text-sm text-mist-300">{urgent.length - 8} more closing soon in the list below.</p> : null}
        </Card>
      ) : null}

      <ErrorNote message={error} />
      {notice ? (
        <Card className="border-teal-800">
          <p className="text-sm">{cleanInline(notice ?? '')} <Link className="font-semibold text-teal-glow hover:underline" to="/leads">Open leads board →</Link></p>
        </Card>
      ) : null}

      <Card>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Search">
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="MacArthur, journalism, women…" />
          </Field>
          <Field label="Who or what it is for">
            <select value={topic} onChange={(e) => setTopic(e.target.value as GrantTopic | 'all')}>
              <option value="all">Everyone ({grants.length})</option>
              {GRANT_TOPICS.map((t) => (
                <option key={t.id} value={t.id}>{t.label} ({grants.filter((g) => grantTopics(g).includes(t.id)).length})</option>
              ))}
            </select>
          </Field>
          <Field label="Your country">
            <select value={country} onChange={(e) => chooseCountry(e.target.value)}>
              <option value="all">All countries</option>
              <option value="worldwide">Open worldwide ({grants.filter(isWorldwide).length})</option>
              {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Minimum amount (USD)">
            <select value={minAmount} onChange={(e) => setMinAmount(Number(e.target.value))}>
              <option value={0}>Any / unstated</option>
              <option value={1000}>$1,000+</option>
              <option value={5000}>$5,000+</option>
              <option value={10000}>$10,000+</option>
            </select>
          </Field>
          <Field label="Sort by">
            <select value={sort} onChange={(e) => setSort(e.target.value as GrantSort)}>
              <option value="deadline">Deadline (soonest first)</option>
              <option value="amount">Amount</option>
              <option value="name">Name (A to Z)</option>
            </select>
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap gap-4 text-sm">
          {([
            ['Open now', openOnly, setOpenOnly],
            ['Fast decision', fastOnly, setFastOnly],
            ['Tracked by me', trackedOnly, setTrackedOnly],
          ] as const).map(([label, val, set]) => (
            <label key={label} className="flex items-center gap-2">
              <input type="checkbox" className="w-auto" checked={val}
                onChange={(e) => set(e.target.checked)} /> {label}
            </label>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="text-xs text-mist-400">Showing {Math.min(showCount, visible.length)} of {visible.length} matching programmes ({grants.filter((g)=>isOpen(g)).length} open now of {grants.length} tracked) · {tracked.size} tracked by you.</p>
          <Button variant="ghost" disabled={tracked.size === 0} onClick={() => void exportTracked('csv')}>Export tracked CSV</Button>
          <Button variant="ghost" disabled={tracked.size === 0} onClick={() => void exportTracked('json')}>Export tracked JSON</Button>
        </div>
      </Card>

      {picked ? <p className="text-sm text-mist-300">{visible.filter((g) => countryStatus(g, picked) === 'yes').length} confirmed for {picked}{visible.some((g) => countryStatus(g, picked) === 'check') ? `, and ${visible.filter((g) => countryStatus(g, picked) === 'check').length} do not state their country rules, so check those before applying` : ''}. Grants confirmed for other countries only are not shown here.</p> : null}

      <DailyFinds kinds={topic === 'credits' ? ['credits'] : DAILY_KINDS} checkedUrls={checkedUrls} query={query} country={picked} apps={apps} />

      {hiddenNotOpen > 0 ? (
        <Card>
          <p className="text-sm">{hiddenNotOpen} more {hiddenNotOpen === 1 ? 'match is' : 'matches are'} hidden because {hiddenNotOpen === 1 ? 'it is' : 'they are'} closed, by invitation, or not confirmed open.</p>
          <Button className="mt-3" variant="ghost" onClick={() => setOpenOnly(false)}>Show them too</Button>
        </Card>
      ) : null}

      {visible.length === 0 ? (
        <EmptyState title="No grants match those filters"
          body="Try All countries or clear a filter." />
      ) : (
        <ul className="space-y-3">
          {visible.slice(0, showCount).map((g) => {
            const key = grantKey(g);
            const d = daysLeft(parseDeadline(g.rolling_or_deadline));
            const isTracked = tracked.has(key);
            return (
              <li key={key}>
                <Card className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{cleanInline(String(g.program ?? ''))}</p>
                      <p className="text-sm text-mist-300">{cleanInline(String(g.funder ?? ''))} · {cleanInline(String(g.amount ?? ''))}</p>
                    </div>
                    <div className="flex gap-2 text-xs">
                      <span className={`rounded-full px-2 py-0.5 ${grantStatus(g) === 'expired' ? 'bg-red-950 font-semibold text-red-200' : grantStatus(g) === 'open' ? 'bg-teal-900 text-teal-100' : 'bg-navy-700'}`}>{grantStatusLabel(g)}</span>
                      {picked ? <span className={`rounded-full px-2 py-0.5 ${countryStatus(g, picked) === 'yes' ? 'bg-teal-900 text-teal-100' : 'bg-navy-700'}`}>{picked}: {STATUS_TEXT[countryStatus(g, picked)]}</span> : isWorldwide(g) ? <span className="rounded-full bg-navy-700 px-2 py-0.5">Worldwide</span> : null}
                      {isTracked ? <span className="rounded-full bg-teal-900 px-2 py-0.5">Tracked</span> : null}
                    </div>
                  </div>
                  <dl className="mt-3 grid gap-2 rounded-xl border-l-4 border-l-emerald-400 bg-navy-950/60 p-3 text-sm sm:grid-cols-2">
                    <div><dt className="font-semibold text-mist-400">Amount</dt>
                      <dd className="text-mist-100">{cleanInline(g.amount) || 'Not stated — check the official page'}</dd></div>
                    <div><dt className="font-semibold text-mist-400">Deadline</dt>
                      <dd className="text-mist-100">{cleanInline(String(g.rolling_or_deadline ?? '')) || 'Not stated — check the official page'}
                        {d !== null ? ` — ${daysLeftLabel(d)}${d < 0 ? ' (verify new round)' : ''}` : ''}
                        {' · '}Decision: {cleanInline(String(g.decision_timeline ?? '')) || 'not stated'}</dd></div>
                    <div><dt className="font-semibold text-mist-400">Eligible countries</dt>
                      <dd className="text-mist-100">{whereLabel(g)}</dd></div>
                    <div><dt className="font-semibold text-mist-400">Who can apply</dt>
                      <dd className="text-mist-100">{cleanInline(g.eligibility)} · Individuals: {cleanInline(String(g.individual_eligible ?? '')) || 'unknown — verify'}</dd></div>
                    <div><dt className="font-semibold text-mist-400">Applicant type</dt>
                      <dd className="text-mist-100">{applicantTypeLabel(g.eligibility, g.individual_eligible, g.focus)}</dd></div>
                    <div><dt className="font-semibold text-mist-400">Requirements / focus</dt>
                      <dd className="text-mist-100">{cleanInline(g.focus)} · Effort: {cleanInline(String(g.application_effort ?? '')) || 'not stated'}</dd></div>
                    {grantTip(g) ? <div><dt className="font-semibold text-mist-400">Good to know</dt>
                      <dd className="text-mist-100">{cleanInline(grantTip(g))}</dd></div> : null}
                  </dl>
                  {(() => { const ex = grantExplainer(g); return (
                    <div className="mt-3 rounded-xl bg-navy-800 p-4 text-sm text-mist-200">
                      <p className="font-semibold">Summary</p>
                      <p className="mt-2"><strong>What:</strong> {cleanInline(ex.what)}</p>
                      <p><strong>Who can apply:</strong> {cleanInline(ex.who)}</p>
                      <p><strong>Amount:</strong> {cleanInline(ex.amount)} · <strong>Deadline:</strong> {cleanInline(ex.deadline)}</p>
                      <p><strong>Country:</strong> {cleanInline(ex.country)} · <strong>Effort:</strong> {cleanInline(ex.effort)}</p>
                      <p className="mt-1 text-amber-300">{cleanInline(ex.warning)}</p>
                    </div> ); })()}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button variant="ghost" onClick={() => setExpanded(expanded === key ? null : key)}>
                      {expanded === key ? 'Hide details' : 'Details'}
                    </Button>
                    <ApplyButtons item={asItem(g)} apps={apps}
                      label={grantStatus(g) === 'expired' ? 'Check official page for a new round' : 'Apply on official page'} />
                    <Button disabled={isTracked || busyKey === key} onClick={() => void track(g)}>
                      {isTracked ? 'On leads board' : busyKey === key ? 'Tracking…' : 'Track'}
                    </Button>
                  </div>
                  {expanded === key ? (
                    <div className="mt-4 space-y-2 text-sm text-mist-200">
                      <p><strong>Effort:</strong> {cleanInline(String(g.application_effort ?? ''))} · <strong>Checked:</strong> {cleanInline(String(g.date_checked ?? ''))}</p>
                      <p className="text-teal-glow"><strong>Next action:</strong> {cleanInline(nextAction(g))}</p>
                      {picked && countryStatus(g, picked) === 'check' ? <p className="text-amber-300">{picked} is not confirmed. Check the official page first.</p> : null}
                    </div>
                  ) : null}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {visible.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-mist-300" role="status">Showing {Math.min(showCount, visible.length)} of {visible.length} matching programmes.</p>
          {showCount < visible.length ? (
            <Button variant="ghost" onClick={() => setShowCount((n) => n + 30)}>Show more ({visible.length - showCount} more)</Button>
          ) : null}
          {showCount > 30 ? <Button variant="ghost" onClick={() => setShowCount(30)}>Show fewer</Button> : null}
        </div>
      ) : null}

      <DeepGrantsPanel />
    </div>
  );
}
