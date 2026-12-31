import { cleanInline } from '../lib/markdown';
import { friendlyError } from '../lib/friendlyError';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { plural } from '../lib/format';

/** Fix lib text like "3 day(s)" / "0day(s)" at display time. */
const plainCounts = (v: string | null | undefined): string => cleanInline(String(v ?? ''))
  .replace(/(\d[\d,]*)\s*([A-Za-z]+)\(s\)/g, (_m, n: string, w: string) =>
    plural(Number(n.replace(/,/g, '')), w))
  .replace(/(\d)(days?|grants?|programmes?)\b/gi, '$1 $2')
  .replace(/\s*\|\s*/g, ' · ')
  .replace(/\bbestieconnect\b/gi, 'BestieConnect');
/**
 * Country status for display/filtering. The lib status is trusted when it
 * knows; when country rules are unstated in the structured data, clear
 * restrictive wording ("EU-supported, European dimension", "South
 * Mediterranean", "Caribbean member countries only", "ASEAN") still rules
 * a country out — it must not sit in that country's view as "check first".
 * Truly unstated stays "check", in its own labelled section.
 */
const RESTRICTIVE: [RegExp, string[]][] = [
  [/\b(eu[- ]supported|european dimension|horizon europe|eu only|europe only|european union|one european|invisible life)\b/i,
    ['Austria','Belgium','Bulgaria','Croatia','Cyprus','Czechia','Denmark','Estonia','Finland','France','Germany','Greece','Hungary','Ireland','Italy','Latvia','Lithuania','Luxembourg','Malta','Netherlands','Poland','Portugal','Romania','Slovakia','Slovenia','Spain','Sweden']],
  [/\b(south(ern)? mediterranean|mediterranean region)\b/i,
    ['Algeria','Egypt','Israel','Jordan','Lebanon','Libya','Morocco','Palestine','Syria','Tunisia','Turkey']],
  [/\b(asean|southeast asia|south-east asia)\b/i,
    ['Brunei','Cambodia','Indonesia','Laos','Malaysia','Myanmar','Philippines','Singapore','Thailand','Vietnam']],
  [/\b(caribbean)\b/i,
    ['Antigua and Barbuda','Bahamas','Barbados','Belize','Cuba','Dominica','Dominican Republic','Grenada','Guyana','Haiti','Jamaica','Saint Kitts and Nevis','Saint Lucia','Saint Vincent and the Grenadines','Suriname','Trinidad and Tobago']],
  [/\b(latin america)\b/i,
    ['Argentina','Bolivia','Brazil','Chile','Colombia','Costa Rica','Cuba','Dominican Republic','Ecuador','El Salvador','Guatemala','Haiti','Honduras','Mexico','Nicaragua','Panama','Paraguay','Peru','Uruguay','Venezuela']],
  [/\b(invisible europe|europe(an)? (artists|filmmakers|residents|citizens|organisations|organizations) only)\b/i,
    ['Austria','Belgium','Bulgaria','Croatia','Cyprus','Czechia','Denmark','Estonia','Finland','France','Germany','Greece','Hungary','Ireland','Italy','Latvia','Lithuania','Luxembourg','Malta','Netherlands','Poland','Portugal','Romania','Slovakia','Slovenia','Spain','Sweden','United Kingdom','Norway','Switzerland']],
];
const pageCountryStatus = (g: Grant, country: string): 'yes' | 'no' | 'check' => {
  const lib = countryStatus(g, country);
  if (lib !== 'check') return lib;
  const text = `${g.program} ${g.funder} ${g.eligibility} ${g.nigeria_eligible} ${g.focus}`;
  if (country === 'Nigeria' && /^no\b/i.test(g.nigeria_eligible.trim())) return 'no';
  if (new RegExp(`\\b${country}\\b[^.]{0,40}\\b(not|excluded|ineligible)\\b`, 'i').test(text)) return 'no';
  if (new RegExp(`\\b${country} only\\b`, 'i').test(text)) return 'yes';
  for (const [re, members] of RESTRICTIVE) {
    if (re.test(text) && !members.includes(country)
      && !/\b(worldwide|global|any country|all countries|nigeria)\b/i.test(text)) return 'no';
  }
  return 'check';
};
/** Eligible-countries label: "X only" only when that is truly stated. */
const eligibleLabel = (g: Grant, picked: string | null): string => {
  const where = (g.where ?? []).filter(Boolean);
  if (where.length) return whereLabel(g);
  const text = `${g.eligibility} ${g.nigeria_eligible}`;
  if (picked && new RegExp(`\\b${picked} only\\b`, 'i').test(text)) return `${picked} only`;
  if (/\b(worldwide|global|any country|all countries)\b/i.test(text)) return 'Worldwide';
  return 'Country rules not stated — check the official page';
};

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

  const visible = useMemo(() => {
    const base = sortGrants(
      filterGrants(pool, { query, topic, openOnly, country, fastOnly, minAmount, trackedOnly }, tracked),
      sort,
    ).filter((g) => !picked || pageCountryStatus(g, picked) !== 'no');
    // Confirmed for the chosen country first; truly unstated after, labelled.
    return picked
      ? [...base.filter((g) => pageCountryStatus(g, picked) === 'yes'),
         ...base.filter((g) => pageCountryStatus(g, picked) === 'check')]
      : base;
  }, [pool, query, topic, openOnly, country, fastOnly, minAmount, trackedOnly, tracked, sort, picked]);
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
      return isOpen(g) && (topic === 'all' || grantTopics(g).includes(topic)) && countryMatches(g, country) && (!picked || pageCountryStatus(g, picked) !== 'no') && d !== null && d >= 0 && d <= 21;
    }).sort((a, b) =>
      (daysLeft(parseDeadline(a.rolling_or_deadline)) ?? 999) -
      (daysLeft(parseDeadline(b.rolling_or_deadline)) ?? 999)),
    [pool, topic, country, picked],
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
{plural(grants.filter((g)=>isOpen(g)).length, 'grant')} open now of {plural(grants.length, 'grant')} and free credits, for people in every country. List last updated {lastChecked(grants)}. Confirm details on the official page before applying.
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
          <p className="text-xs text-mist-400">Showing {Math.min(showCount, visible.length)} of {plural(visible.length, 'matching programme')} ({plural(grants.filter((g)=>isOpen(g)).length, 'grant')} open now of {plural(grants.length, 'tracked grant')}) · {tracked.size} tracked by you.</p>
          <Button variant="ghost" disabled={tracked.size === 0} onClick={() => void exportTracked('csv')}>Export tracked CSV</Button>
          <Button variant="ghost" disabled={tracked.size === 0} onClick={() => void exportTracked('json')}>Export tracked JSON</Button>
        </div>
      </Card>

      {picked ? <p className="text-sm text-mist-300">{plural(visible.filter((g) => pageCountryStatus(g, picked) === 'yes').length, 'grant')} confirmed for {picked}{visible.some((g) => pageCountryStatus(g, picked) === 'check') ? `, and ${plural(visible.filter((g) => pageCountryStatus(g, picked) === 'check').length, 'grant')} in the separate Check first section below do not state their country rules, so check those before applying` : ''}. Grants for other countries or regions only are not shown in the {picked} view.</p> : null}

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
          {visible.slice(0, showCount).map((g, idx, shownList) => {
            const key = grantKey(g);
            const statusHere = picked ? pageCountryStatus(g, picked) : null;
            const prevStatus = picked && idx > 0 ? pageCountryStatus(shownList[idx - 1], picked) : null;
            const sectionHead = !picked || statusHere === prevStatus ? null
              : statusHere === 'yes'
                ? <li className="pt-2"><h2 className="font-semibold">Confirmed for {picked}</h2></li>
                : <li className="pt-4"><h2 className="font-semibold text-amber-300">Check first — country rules not stated</h2>
                    <p className="mt-1 text-sm text-mist-300">These do not state whether {picked} can apply. Check the official page before spending time on them. Grants confirmed for other countries or regions only are not shown here.</p></li>;
            const d = daysLeft(parseDeadline(g.rolling_or_deadline));
            const isTracked = tracked.has(key);
            return (
              <Fragment key={key}>
              {sectionHead}
              <li>
                <Card className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{cleanInline(String(g.program ?? ''))}</p>
                      <p className="text-sm text-mist-300">{cleanInline(String(g.funder ?? ''))} · {cleanInline(String(g.amount ?? ''))}</p>
                    </div>
                    <div className="flex gap-2 text-xs">
                      <span className={`rounded-full px-2 py-0.5 ${grantStatus(g) === 'expired' ? 'bg-red-950 font-semibold text-red-200' : grantStatus(g) === 'open' ? 'bg-teal-900 text-teal-100' : 'bg-navy-700'}`}>{grantStatusLabel(g)}</span>
                      {picked ? <span className={`rounded-full px-2 py-0.5 ${pageCountryStatus(g, picked) === 'yes' ? 'bg-teal-900 text-teal-100' : 'bg-navy-700'}`}>{picked}: {STATUS_TEXT[pageCountryStatus(g, picked)]}</span> : isWorldwide(g) ? <span className="rounded-full bg-navy-700 px-2 py-0.5">Worldwide</span> : null}
                      {isTracked ? <span className="rounded-full bg-teal-900 px-2 py-0.5">Tracked</span> : null}
                    </div>
                  </div>
                  <dl className="mt-3 grid gap-2 rounded-xl border-l-4 border-l-emerald-400 bg-navy-950/60 p-3 text-sm sm:grid-cols-2">
                    <div><dt className="font-semibold text-mist-400">Amount</dt>
                      <dd className="text-mist-100">{plainCounts(g.amount) || 'Not stated — check the official page'}</dd></div>
                    <div><dt className="font-semibold text-mist-400">Deadline</dt>
                      <dd className="text-mist-100">{cleanInline(String(g.rolling_or_deadline ?? '')) || 'Not stated — check the official page'}
                        {d !== null ? ` — ${daysLeftLabel(d)}${d < 0 ? ' (verify new round)' : ''}` : ''}
                        {' · '}Decision: {cleanInline(String(g.decision_timeline ?? '')) || 'not stated'}</dd></div>
                    <div><dt className="font-semibold text-mist-400">Eligible countries</dt>
                      <dd className="text-mist-100">{eligibleLabel(g, picked)}</dd></div>
                    <div><dt className="font-semibold text-mist-400">Who can apply</dt>
                      <dd className="text-mist-100">{plainCounts(g.eligibility)} · Individuals: {cleanInline(String(g.individual_eligible ?? '')) || 'unknown — verify'}</dd></div>
                    <div><dt className="font-semibold text-mist-400">Applicant type</dt>
                      <dd className="text-mist-100">{applicantTypeLabel(g.eligibility, g.individual_eligible, g.focus)}</dd></div>
                    <div><dt className="font-semibold text-mist-400">Requirements / focus</dt>
                      <dd className="text-mist-100">{plainCounts(g.focus)} · Effort: {cleanInline(String(g.application_effort ?? '')) || 'not stated'}</dd></div>
                    {grantTip(g) ? <div><dt className="font-semibold text-mist-400">Good to know</dt>
                      <dd className="text-mist-100">{plainCounts(grantTip(g))}</dd></div> : null}
                  </dl>
                  {(() => { const ex = grantExplainer(g); return (
                    <div className="mt-3 rounded-xl bg-navy-800 p-4 text-sm text-mist-200">
                      <p className="font-semibold">Summary</p>
                      <p className="mt-2"><strong>What:</strong> {plainCounts(ex.what)}</p>
                      <p><strong>Who can apply:</strong> {plainCounts(ex.who)}</p>
                      <p><strong>Amount:</strong> {plainCounts(ex.amount)} · <strong>Deadline:</strong> {plainCounts(ex.deadline)}</p>
                      <p><strong>Country:</strong> {eligibleLabel(g, picked)} · <strong>Effort:</strong> {plainCounts(ex.effort)}</p>
                      <p className="mt-1 text-amber-300">{plainCounts(ex.warning)}</p>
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
                      <p className="text-teal-glow"><strong>Next action:</strong> {plainCounts(nextAction(g))}</p>
                      {picked && pageCountryStatus(g, picked) === 'check' ? <p className="text-amber-300">{picked} is not confirmed. Check the official page first.</p> : null}
                    </div>
                  ) : null}
                </Card>
              </li>
              </Fragment>
            );
          })}
        </ul>
      )}
      {visible.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-mist-300" role="status">Showing {Math.min(showCount, visible.length)} of {plural(visible.length, 'matching programme')}.</p>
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
