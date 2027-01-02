import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { friendlyError } from '../lib/friendlyError';
import { plainSearchLabel } from '../lib/continueBuild';
import { DirectoriesPanel, IndustryPacksPanel, MiniMercorPanel, WorldPacksPanel } from '../components/GrowthPanels';
import { formatDateTime, plainLabel, plainSearchName, plural, searchDedupeKey } from '../lib/format';
import { errorMessage } from '../lib/errors';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Card, EmptyState, ErrorNote, Field, Spinner, NoWorkspace } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { PLANNED_SOURCES, RECENCY_OPTIONS, SOURCES, planQueries, type RecencyWindow, type SearchPlan, type SourceKey } from '../lib/discovery';
import { runDiscovery, type RunSummary } from '../lib/runDiscovery';
import { requireSupabase } from '../lib/supabase';
import { DB_MODE, SEARCH_MODES, type Search, type SearchMode } from '../lib/types';
import CheckedGrants from '../components/CheckedGrants';
import SuggestedSearches from '../components/SuggestedSearches';
import type { SuggestedSearch } from '../lib/suggest';
import { isDue, isPaused, nextDue, savedMeta, scheduleOf, searchName, type Schedule } from '../lib/s4';
import { ServerSearchPanel } from '../components/ServerSearch';
import {
  ServerUnavailableError, runServerDiscovery, type ServerSourceKey,
} from '../lib/serverDiscovery';
import { cleanInline } from '../lib/markdown';
import { parseBudget, budgetCheck, recordSearchUse } from '../lib/partials';
import { parseRunParams, autoRunKey, groupForMode, emptyRunMessage, enqueueRun, dequeueRun, searchStatusLabel, GUIDED_CHOICES, EXAMPLE_SEARCHES, type QueuedRun, type RunParams, type SearchGroup } from '../lib/searchRun';
import { AD_AND_NEWS_SOURCES, ANGLE_GUARDRAILS, REVIEW_PLATFORMS, adNewsQueries, angleQueries, reviewQueries, type AngleKind } from '../lib/discoveryAngles';
import { splitNigeriaSearches } from '../lib/grantCountries';

/** Plain display text: no tech talk, no repeated word ("scholarship scholarship"). */
const plainText = (v: string | null | undefined): string => plainSearchLabel(plainTextRaw(v));
const plainTextRaw = (v: string | null | undefined): string => {
  const cleaned = cleanInline(String(v ?? ''))
    .replace(/\bBrave API runs server-side[^.]*\.?/gi, 'Wider web search is available after one-time setup in Settings.')
    // Query syntax and tech talk never show in the normal UI; the raw
    // search words stay available under Advanced options only.
    .replace(/\(\s*site:[^)]*\)/gi, '')
    .replace(/-?\bsite:\S+/gi, ' ')
    .replace(/\bpublic indexed pages\b/gi, 'public pages')
    .replace(/\bindexed pages\b/gi, 'public pages')
    .replace(/\bpublic indexed\b/gi, 'public')
    .replace(/\bno logged-in (scraping|search|access)\b/gi, 'public pages only')
    .replace(/\blogged-in\b/gi, 'private')
    .replace(/\b(Exa|Brave)(\s+(MCP|API))?\b/gi, 'web search')
    .replace(/\b(server-side|server side|scraping|scraped|scrape[sd]?|403|HTML|CORS|robots)\b/gi, 'web search')
    .replace(/\b(API|MCP)\b/g, 'search')
    .replace(/\bAi\b/g, 'AI').replace(/\bSaa s\b/g, 'SaaS').replace(/\bHr\b/g, 'HR')
    .replace(/\b[be]stieconnect\b/gi, 'BestieConnect')
    .replace(/\(\s*\)/g, ' ').replace(/\s+([.,;:])/g, '$1').replace(/\s{2,}/g, ' ').trim();
  const out: string[] = [];
  for (const w of cleaned.split(/\s+/).filter(Boolean)) {
    const stem = w.toLowerCase().replace(/[^a-z]/g, '').replace(/s$/, '');
    const prev = out[out.length - 1]?.toLowerCase().replace(/[^a-z]/g, '').replace(/s$/, '');
    if (stem.length > 2 && stem === prev) continue;
    out.push(w);
  }
  return out.join(' ');
};
/** A source failure in plain words — never raw codes in the normal UI. */
const plainSourceError = (v: string | null | undefined): string =>
  /api|403|scrape|server|html|fetch|network|timeout/i.test(String(v ?? ''))
    ? 'that source did not answer this time'
    : plainText(v);

export default function SearchesPage() {
  const { current, businesses } = useWorkspace();
  const [params] = useSearchParams();
  const [searches, setSearches] = useState<Search[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const paramsString = params.toString();
  const runParams = useMemo(() => parseRunParams(new URLSearchParams(paramsString)), [paramsString]);
  const [goal, setGoal] = useState(runParams.goal);
  const [mode, setMode] = useState<SearchMode>(runParams.mode as SearchMode);
  const [geography, setGeography] = useState(params.get('geo') ?? '');
  const [businessId, setBusinessId] = useState<string>('');
  const [selectedSources, setSelectedSources] = useState<SourceKey[]>(SOURCES.map((s) => s.key));
  const [editedQueries, setEditedQueries] = useState<string | null>(runParams.autorun ? runParams.goal : null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [progress, setProgress] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [schedule, setSchedule] = useState<Schedule>('off');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingPaused, setEditingPaused] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [engine, setEngine] = useState<'browser' | 'server'>(runParams.engine);
  const [serverSources, setServerSources] = useState<ServerSourceKey[]>(['exa-mcp', 'exa']);
  const [recency, setRecency] = useState<RecencyWindow>('any');
  const [reviewPlatforms, setReviewPlatforms] = useState<string[]>(['g2', 'capterra', 'trustpilot', 'producthunt', 'alternativeto', 'saashub']);
  const [selectedSearches, setSelectedSearches] = useState<Set<string>>(new Set());
  const [searchGroup, setSearchGroup] = useState<SearchGroup>(runParams.group);
  const [adSources, setAdSources] = useState<string[]>(['meta-ads', 'google-ads', 'newspapers', 'campus-news', 'jiji']);
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState(0);
  // One global lock for every run/save path: a double-click, a pack link
  // and a manual Run can never run (or save) in parallel. Extra autorun
  // clicks queue instead of being dropped or duplicating the search.
  const busyRef = useRef(false);
  const queueRef = useRef<QueuedRun<RunParams>[]>([]);
  const lastAutoKey = useRef('');
  const lastClickRef = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const loadGenRef = useRef(0);
  const workspaceRef = useRef<string | null>(null);
  const goalRef = useRef<HTMLTextAreaElement | null>(null);
  const formRef = useRef<HTMLDivElement | null>(null);
  workspaceRef.current = current?.id ?? null;
  function useAngleSearch(goalText: string, queries: string[], angleMode: SearchMode) {
    setEditingId(null); setName(''); setSchedule('off'); setEditingPaused(false);
    setGoal(goalText); setMode(angleMode); setSearchGroup(groupForMode(angleMode));
    setEditedQueries(queries.join('\n')); setEngine('server');
    setServerSources(['exa-mcp', 'exa']);
    setNotice('Ready below. Press Run search.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const business = businesses.find((b) => b.id === businessId) ?? businesses[0] ?? null;

  const plan: SearchPlan | null = useMemo(() => {
    if (!goal.trim()) return null;
    const base = planQueries({
      goal, mode, geography,
      businessKeywords: business?.keywords ?? [],
      sources: selectedSources,
      recency,
    });
    if (editedQueries !== null) {
      base.queries = editedQueries.split('\n').map((q) => q.trim()).filter(Boolean).slice(0, 6);
    }
    base.saved = { name: name.trim() || undefined, paused: editingPaused };
    return base;
  }, [goal, mode, geography, business, selectedSources, editedQueries, name, editingPaused, recency]);

  const load = useCallback(async () => {
    if (!current) return;
    const gen = ++loadGenRef.current;
    const ws = current.id;
    setLoading(true);
    const { data, error: qErr } = await requireSupabase()
      .from('searches').select('*')
      .eq('workspace_id', ws)
      .order('created_at', { ascending: false });
    if (gen !== loadGenRef.current || workspaceRef.current !== ws) return; // stale load
    if (qErr) setError(friendlyError(qErr));
    else setSearches((data ?? []) as Search[]);
    setLoading(false);
  }, [current]);

  useEffect(() => { void load(); }, [load]);
  // Switching workspace must not keep the old workspace's results,
  // summary, selection or edit target on screen.
  const prevWorkspaceRef = useRef<string | null>(null);
  useEffect(() => {
    const id = current?.id ?? null;
    if (prevWorkspaceRef.current && id && prevWorkspaceRef.current !== id) {
      setSearches([]); setSummary(null); setProgress([]); setSelectedSearches(new Set());
      setEditingId(null); setNotice(null); setError(null);
      queueRef.current = []; setQueued(0);
    }
    if (id) prevWorkspaceRef.current = id;
  }, [current?.id]);

  async function execute(search: Search, runPlan: SearchPlan, engineOverride?: 'browser' | 'server'): Promise<boolean> {
    if (!current) return false;
    const budgetKey = `lead-agent:search-budget:${current.id}`;
    const budget = parseBudget(localStorage.getItem(budgetKey), new Date().toISOString());
    const check = budgetCheck(budget);
    if (!check.allowed) { setError(check.note); setProgress([]); return false; }
    localStorage.setItem(budgetKey, JSON.stringify(recordSearchUse(budget, new Date().toISOString())));
    setSearchGroup(groupForMode(runPlan.mode || search.mode));
    setRunningId(search.id);
    setError(null);
    setSummary(null);
    setProgress(['Starting…']);
    setSearches((prev) => prev.map((x) => x.id === search.id
      ? { ...x, status: 'running' as Search['status'], updated_at: new Date().toISOString() } : x));
    try {
      if ((engineOverride ?? engine) === 'server') {
        try {
          setProgress((prev) => [...prev, 'Looking across the wider web…']);
          const result = await runServerDiscovery({
            workspaceId: current.id, businessId: search.business_id,
            searchId: search.id, mode: runPlan.mode || search.mode,
            keywords: runPlan.keywords, queries: runPlan.queries,
            sources: serverSources, geography: runPlan.geography,
          });
          setSummary(result);
          setSearches((prev) => prev.map((x) => x.id === search.id
            ? { ...x, status: (result.status === 'failed' ? 'failed' : 'done') as Search['status'], last_run_at: new Date().toISOString(), updated_at: new Date().toISOString() } : x));
          return result.status !== 'failed';
        } catch (e) {
          if (!(e instanceof ServerUnavailableError)) throw e;
          setNotice('Used free sources for this run.');
          setProgress((prev) => [...prev, e.message]);
        }
      }
      const result = await runDiscovery({
        workspaceId: current.id,
        businessId: search.business_id,
        searchId: search.id,
        mode: runPlan.mode || search.mode,
        plan: runPlan,
        onProgress: (step) => setProgress((prev) => [...prev, step]),
      });
      setSummary(result);
      setSearches((prev) => prev.map((x) => x.id === search.id
        ? { ...x, status: (result.status === 'failed' ? 'failed' : 'done') as Search['status'], last_run_at: new Date().toISOString(), updated_at: new Date().toISOString() } : x));
      return result.status !== 'failed';
    } catch (e) {
      setError(errorMessage(e, 'That search did not finish. Please try again.'));
      setSearches((prev) => prev.map((x) => x.id === search.id
        ? { ...x, status: 'failed' as Search['status'], updated_at: new Date().toISOString() } : x));
      return false;
    } finally {
      setRunningId(null);
      await load();
    }
  }

  function tryLock(): boolean {
    if (busyRef.current) return false;
    busyRef.current = true; setBusy(true); return true;
  }
  function unlock() {
    busyRef.current = false; setBusy(false);
    drainQueue();
  }
  function drainQueue() {
    if (busyRef.current || !workspaceRef.current) return;
    const { next, rest } = dequeueRun(queueRef.current);
    if (!next) return;
    queueRef.current = rest; setQueued(rest.length);
    setNotice(`Running your queued ${next.value.group} search now.`);
    void persist(true, next.value);
  }
  function queueAuto(rp: RunParams, key: string) {
    const before = queueRef.current.length;
    queueRef.current = enqueueRun(queueRef.current, key, rp);
    setQueued(queueRef.current.length);
    setNotice(queueRef.current.length > before
      ? `One search is already running — this ${rp.group} search is queued (${queueRef.current.length} waiting) and will start right after.`
      : 'That search is already queued — it will run next. No need to click again.');
  }
  /** Start an autorun click: run now, or queue behind the current run.
   * A rapid double-click on the same choice is one request, not two. */
  function startAuto(rp: RunParams, key: string) {
    const now = Date.now();
    const clickKey = `${rp.mode}\n${rp.goal}`;
    if (lastClickRef.current.key === clickKey && now - lastClickRef.current.at < 1000) {
      setNotice('That search is already starting — watch the progress below.');
      return;
    }
    lastClickRef.current = { key: clickKey, at: now };
    setGoal(rp.goal); setMode(rp.mode as SearchMode); setSearchGroup(rp.group);
    setEngine(rp.engine); setEditedQueries(null); setEditingId(null);
    setName(''); setSchedule('off'); setEditingPaused(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (busyRef.current) { queueAuto(rp, key); return; }
    setNotice(`Running your ${rp.group} search now — watch the progress below. Results land under ${rp.group} on Leads.`);
    setProgress(['Starting your search…']);
    void persist(true, rp);
  }
  async function persist(run: boolean, override?: RunParams) {
    if (!tryLock()) {
      if (override) queueAuto(override, `${override.mode}\n${override.goal}\n${Date.now()}`);
      else setNotice('A search is already running — wait for it to finish, then press Run again.');
      return;
    }
    try { await persistLocked(run, override); } finally { unlock(); }
  }
  async function persistLocked(run: boolean, override?: RunParams) {
    const effGoal = override?.goal ?? goal;
    const effMode = (override?.mode ?? mode) as SearchMode;
    const effPlan = override
      ? (() => { const bp = planQueries({ goal: effGoal, mode: effMode, geography: params.get('geo') ?? '', businessKeywords: business?.keywords ?? [], sources: selectedSources, recency });
          bp.saved = {}; return bp; })()
      : plan;
    if (!current) { setError('No workspace selected yet — pick a workspace, then run again.'); return; }
    if (!effPlan || effPlan.queries.length === 0) {
      setError('Add a topic word, then run again.');
      setProgress([]);
      return;
    }
    if (selectedSources.length === 0 && (override?.engine ?? engine) !== 'server') {
      setError('Tick at least one source in Advanced options.');
      return;
    }
    setError(null);
    setNotice(null);
    setSummary(null);
    setSearchGroup(groupForMode(effMode));
    const editId = override ? null : editingId;
    setProgress([editId ? 'Saving changes…' : 'Saving search…']);
    const payload = {
      workspace_id: current.id,
      business_id: business?.id ?? null,
      goal_text: effGoal.trim(),
      mode: DB_MODE[effMode] ?? 'users',
      is_saved: true,
      schedule: override || schedule === 'off' ? null : schedule,
      plan: effPlan as unknown as Record<string, unknown>,
    };
    const db = requireSupabase();
    const { data, error: saveErr } = editId
      ? await db.from('searches').update(payload).eq('id', editId).eq('workspace_id', current.id).select('*').single()
      : await db.from('searches').insert({ ...payload, status: 'draft' }).select('*').single();
    if (saveErr || !data) {
      setError(`Could not save search: ${friendlyError(saveErr)}`);
      setProgress([]);
      return;
    }
    const saved = data as Search;
    // Read-back verification: only claim "saved" if the row reads back.
    const { data: check, error: checkErr } = await db
      .from('searches').select('id').eq('id', saved.id).maybeSingle();
    if (checkErr || !check) {
      setError(
        `Search save could not be verified (${friendlyError(checkErr)}). ` +
        'It may not have saved — reload to check before relying on it.',
      );
      setProgress([]);
      return;
    }
    // Show it immediately and leave edit mode: the next Save creates a NEW
    // search instead of silently overwriting this one (the old bug).
    setSearches((prev) => [saved, ...prev.filter((x) => x.id !== saved.id)]);
    if (!override) { setEditingId(null); setEditingPaused(false); }
    if (run) {
      const ok = await execute(saved, effPlan, override?.engine);
      if (ok) setNotice(`Done — “${cleanInline(searchName(saved))}” is saved below.`);
    } else {
      setProgress([]);
      setNotice(
        `Saved “${cleanInline(searchName(saved))}”${schedule === 'off' ? '' : ` (${schedule})`} — it will still be here when you come back.`, 
      );
      await load();
    }
  }

  async function saveAndRun(e: FormEvent) {
    e.preventDefault();
    await persist(true);
  }

  // Run-search links (?autorun=1) must run EVERY time — including
  // same-page links (industry packs, world packs, directories, NGO card)
  // where only the URL changes and this page never remounts. Keyed by
  // workspace + mode + goal + nonce; a click during a run is queued,
  // never silently dropped and never run in parallel.
  useEffect(() => {
    if (!current) return;
    const key = autoRunKey(new URLSearchParams(paramsString));
    if (!key) return;
    const fullKey = `${current.id}\n${key}`;
    if (fullKey === lastAutoKey.current) return;
    lastAutoKey.current = fullKey;
    startAuto(runParams, fullKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsString, current]);

  if (!current) return <NoWorkspace />;

  function editSearch(search: Search) {
    if (busyRef.current) { setNotice('Wait for the running search to finish, then edit.'); return; }
    const saved = search.plan as unknown as SearchPlan;
    setEditingId(search.id);
    setGoal(search.goal_text);
    setMode(((saved as unknown as { mode?: SearchMode })?.mode) || search.mode);
    setRecency(saved?.recency ?? 'any');
    setGeography(saved?.geography ?? '');
    setBusinessId(search.business_id ?? '');
    setSelectedSources(saved?.sources?.length ? saved.sources : SOURCES.map((x) => x.key));
    setEditedQueries(saved?.queries?.length ? saved.queries.join('\n') : null);
    setName(savedMeta(search).name ?? '');
    setSchedule(scheduleOf(search));
    setEditingPaused(isPaused(search));
    setNotice(`Editing “${searchName(search)}” — Save changes, or Save & run.`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function newSearch() {
    setEditingId(null); setGoal(''); setName(''); setSchedule('off');
    setGeography(''); setEditedQueries(null); setEditingPaused(false); setNotice(null); setRecency('any');
  }

  async function togglePause(search: Search) {
    if (busyRef.current) { setNotice('Wait for the running search to finish first.'); return; }
    const planObj = { ...(search.plan as Record<string, unknown>) };
    planObj.saved = { ...savedMeta(search), paused: !isPaused(search) };
    const { error: upErr } = await requireSupabase()
      .from('searches').update({ plan: planObj }).eq('id', search.id);
    if (upErr) setError(friendlyError(upErr));
    else {
      setNotice(isPaused(search) ? `Resumed “${searchName(search)}”.` : `Paused “${searchName(search)}” — it will not flag as due.`);
      await load();
    }
  }

  async function deleteSearch(search: Search, withLeads = false) {
    if (busyRef.current) { setNotice('Wait for the running search to finish first.'); return; }
    const db = requireSupabase();
    let leadIds: string[] = [];
    if (withLeads && current) {
      const { data } = await db.from('lead_searches').select('lead_id')
        .eq('workspace_id', current.id).eq('search_id', search.id);
      leadIds = [...new Set(((data ?? []) as { lead_id: string }[]).map((r) => r.lead_id))];
    }
    const question = withLeads
      ? `Delete search “${searchName(search)}” AND its ${leadIds.length} lead${leadIds.length === 1 ? '' : 's'} from the board?`
      : `Delete saved search “${searchName(search)}”? Leads already found stay on the board.`;
    if (!window.confirm(question)) return;
    if (leadIds.length) {
      const { error: leadErr } = await db.from('leads')
        .update({ deleted_at: new Date().toISOString() }).in('id', leadIds);
      if (leadErr) { setError('Could not delete those leads. Nothing was deleted.'); return; }
    }
    const { error: delErr } = await db.from('searches').delete().eq('id', search.id);
    if (delErr) setError(friendlyError(delErr));
    else {
      if (editingId === search.id) newSearch();
      setSelectedSearches((prev) => { const next = new Set(prev); next.delete(search.id); return next; });
      setNotice(`Deleted “${searchName(search)}”${leadIds.length ? ` and its ${leadIds.length} leads` : ''}.`);
      await load();
    }
  }

  async function bulkDeleteSearches(withLeads: boolean) {
    if (busyRef.current) { setNotice('Wait for the running search to finish first.'); return; }
    const chosen = searches.filter((x) => selectedSearches.has(x.id));
    if (!chosen.length || !current) return;
    if (!window.confirm(`Delete ${chosen.length} selected search${chosen.length === 1 ? '' : 'es'}${withLeads ? ' and all their leads' : ''}?`)) return;
    const db = requireSupabase();
    if (withLeads) {
      const { data } = await db.from('lead_searches').select('lead_id')
        .eq('workspace_id', current.id).in('search_id', chosen.map((x) => x.id));
      const leadIds = [...new Set(((data ?? []) as { lead_id: string }[]).map((r) => r.lead_id))];
      if (leadIds.length) {
        const { error: leadErr } = await db.from('leads')
          .update({ deleted_at: new Date().toISOString() }).in('id', leadIds);
        if (leadErr) { setError('Could not delete those leads. Nothing was deleted.'); return; }
      }
    }
    const { error: delErr } = await db.from('searches').delete().in('id', chosen.map((x) => x.id));
    if (delErr) { setError(friendlyError(delErr)); return; }
    setSelectedSearches(new Set());
    setNotice(`Deleted ${chosen.length} searches${withLeads ? ' and their leads' : ''}.`);
    await load();
  }

  async function rerun(search: Search) {
    const saved = search.plan as unknown as SearchPlan;
    const runPlan: SearchPlan =
      saved && Array.isArray(saved.queries) && saved.queries.length
        ? saved
        : planQueries({ goal: search.goal_text, mode: (saved as unknown as {mode?:string})?.mode || search.mode, businessKeywords: business?.keywords ?? [] });
    if (!tryLock()) { setNotice('A search is already running — this one will wait. Press Run now again when it finishes.'); return; }
    try { await execute(search, runPlan); } finally { unlock(); }
  }

  function useSuggestion(s: SuggestedSearch) {
    setEditingId(null); setName(''); setSchedule('off'); setEditingPaused(false);
    setGoal(s.goal); setMode(s.mode); setGeography(s.geography); setSearchGroup(groupForMode(s.mode));
    if (s.sources.length) setSelectedSources(s.sources);
    setEditedQueries(null); setName('');
    setNotice('Filled in below. Press Run.');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function saveSuggestion(s: SuggestedSearch, run: boolean) {
    if (!current) return;
    if (!tryLock()) { setNotice('A search is already running — wait for it to finish, then press Run again.'); return; }
    try { await saveSuggestionLocked(s, run); } finally { unlock(); }
  }
  async function saveSuggestionLocked(s: SuggestedSearch, run: boolean) {
    if (!current) return;
    const runPlan = planQueries({
      goal: s.goal, mode: s.mode, geography: s.geography,
      businessKeywords: business?.keywords ?? [], sources: selectedSources, recency,
    });
    if (runPlan.tooVague) { useSuggestion(s); return; }
    const { data, error: saveErr } = await requireSupabase().from('searches').insert({
      workspace_id: current.id, business_id: business?.id ?? null,
      goal_text: s.goal, mode: DB_MODE[s.mode], is_saved: true, schedule: null,
      status: 'draft', plan: runPlan as unknown as Record<string, unknown>,
    }).select('*').single();
    if (saveErr || !data) { setError(`Could not save suggested search: ${friendlyError(saveErr)}`); return; }
    setSearches((prev) => [data as Search, ...prev.filter((x) => x.id !== (data as Search).id)]);
    if (run) await execute(data as Search, runPlan);
    else { setNotice(`Saved “${plainSearchName(s.goal)}” for later.`); await load(); }
  }

  function onRootClick(e: React.MouseEvent) {
    const a = (e.target as HTMLElement).closest?.('a[href*="autorun=1"]') as HTMLAnchorElement | null;
    if (!a) return;
    const url = new URL(a.href);
    if (url.searchParams.get('autorun') !== '1') return;
    if (url.pathname === window.location.pathname && url.search === window.location.search) {
      e.preventDefault();
      const rp = parseRunParams(url.searchParams);
      startAuto(rp, `${current?.id ?? ''}\n${rp.mode}\n${rp.goal}\nrepeat-${Date.now()}`);
    }
  }
  function guidedStart(choice: (typeof GUIDED_CHOICES)[number]) {
    setEditingId(null); setName(''); setSchedule('off'); setEditingPaused(false);
    setMode(choice.mode as SearchMode); setSearchGroup(choice.group);
    setEngine(['grants', 'investors', 'jobs'].includes(choice.group) ? 'server' : 'browser');
    setEditedQueries(null);
    const topic = business?.keywords?.slice(0, 3).join(' ') ?? '';
    setGoal(topic ? `${choice.goal}${topic}` : choice.goal);
    setNotice(`${choice.label}: finish the sentence below — who + problem + place — then press Run search.`);
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    window.setTimeout(() => {
      const el = goalRef.current;
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }, 350);
  }

  // Shown once even when copies differ in name, punctuation, word order
  // or saved type label; duplicates stay saved, just hidden (no deletion).
  const seenSearchKeys = new Set<string>();
  const shownSearches = searches.filter((x) => {
    const keys = [`goal|${searchDedupeKey(x.goal_text)}`];
    const savedName = savedMeta(x).name;
    if (savedName) keys.push(`name|${searchDedupeKey(savedName)}`);
    if (keys.some((k) => seenSearchKeys.has(k))) return false;
    keys.forEach((k) => seenSearchKeys.add(k));
    return true;
  });
  const duplicateSearchesHidden = searches.length - shownSearches.length;
  const nigeriaContext = /nigeria/i.test(`${geography} ${business?.icp?.geographies ?? ''}`);
  const nigeriaSaved = nigeriaContext
    ? splitNigeriaSearches(shownSearches, (x) => `${searchName(x)} ${x.goal_text} ${x.mode}`)
    : { shown: shownSearches, hidden: [] as typeof shownSearches };
  const visibleSavedSearches = nigeriaSaved.shown;
  const suggestedCategory = searchGroup === 'company' ? 'Companies'
    : searchGroup === 'individual' ? 'People'
    : searchGroup === 'grants' || searchGroup === 'investors' ? 'Grants & money'
    : searchGroup === 'competitor' ? 'Competitors'
    : searchGroup === 'news' || searchGroup === 'jobs' ? 'More' : 'Sales';

  return (
    <div className="space-y-6" onClick={onRootClick}>
      <header>
        <h1>Find customers and companies</h1>
        <p className="mt-1 text-sm text-mist-300">
          Start with one plain choice, or tap a ready search. Results show proof; nothing is sent.
        </p>
      </header>

      <section aria-label="Guided start" className="rounded-2xl border border-teal-900 bg-navy-900/60 p-4">
        <h2 className="font-semibold">What do you want to find?</h2>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {GUIDED_CHOICES.map((c) => (
            <button key={c.label} type="button" onClick={() => guidedStart(c)}
              className="min-h-11 rounded-xl border border-navy-600 px-4 py-3 text-left hover:border-teal-400">
              <span className="block font-semibold text-teal-glow">{c.label}</span>
              <span className="mt-0.5 block text-sm text-mist-300">{c.help}</span>
            </button>
          ))}
        </div>
        {queued > 0 ? <p className="mt-2 text-sm text-amber-200">{queued} search{queued === 1 ? '' : 'es'} queued — they run one by one.</p> : null}
      </section>

      <section aria-label="Example searches" className="rounded-2xl border border-navy-700 bg-navy-900/60 p-4">
        <h2 className="font-semibold">Try an example — one tap runs it</h2>
        <p className="mt-1 text-sm text-mist-300">Real phrases people post when they need help. Results land in the right group on Leads.</p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {EXAMPLE_SEARCHES.map((ex) => (
            <li key={ex.phrase}>
              <button type="button"
                onClick={() => startAuto(
                  parseRunParams(new URLSearchParams({ goal: ex.phrase, mode: ex.mode, autorun: '1' })),
                  `${current.id}\n${ex.mode}\n${ex.phrase}\n${Date.now()}`)}
                className="min-h-11 w-full rounded-xl border border-navy-600 px-4 py-3 text-left hover:border-teal-400">
                <span className="block font-semibold text-teal-glow">“{ex.phrase}”</span>
                <span className="mt-0.5 block text-sm text-mist-300">{ex.note} · results under {ex.group === 'individual' ? 'People' : ex.group === 'news' ? 'News' : 'Companies'}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <div aria-live="polite" className="space-y-3">
        <ErrorNote message={error} />
        {notice ? (
          <p className="rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100">{plainText(notice)}</p>
        ) : null}
        {progress.length > 0 ? (
          <div className="rounded-lg border border-navy-700 bg-navy-950/40 p-3">
            <p className="text-sm font-semibold text-teal-glow">{runningId ? 'Searching… please wait' : 'Last search'}</p>
            <ul className="mt-1 space-y-0.5 text-sm text-mist-300">
              {progress.map((step, i) => <li key={i}>• {plainText(step)}</li>)}
            </ul>
          </div>
        ) : null}
        {summary ? (
          <Card className="border-teal-800">
            <h2 className="font-semibold text-teal-glow">
              {summary.kept === 0
                ? `Search finished — nothing kept under ${searchGroup} yet`
                : `Done: ${summary.newLeads} new ${searchGroup} result${summary.newLeads === 1 ? '' : 's'}${summary.updatedLeads ? `, ${summary.updatedLeads} already known (merged)` : ''}`}
            </h2>
            <p className="mt-1 text-sm text-mist-300">
              {summary.kept === 0
                ? plainText(emptyRunMessage(searchGroup, summary.found))
                : `Checked ${summary.found} pages, kept ${summary.kept}. See Leads → ${searchGroup}.`}
              {summary.saveErrors > 0 ? ` ${plural(summary.saveErrors, 'save error')} — first: ${plainSourceError(summary.firstSaveError)}` : ''}
              {summary.droppedOld > 0 ? ` ${summary.droppedOld} older posts hidden.` : ''}
              {summary.oldKept > 0 ? ` ${summary.oldKept} old results shown lower.` : ''}
              {summary.weakLeads > 0 ? ` ${summary.weakLeads} weak matches.` : ''}
            </p>
            <ul className="mt-2 space-y-1 text-xs text-mist-400">
              {[...Object.entries(summary.perSource).reduce((acc, [key, src]) => {
                const label = plainText(SOURCES.find((x) => x.key === key)?.label
                  ?? ({ brave: 'Web search', exa: 'Web search', 'exa-mcp': 'Web search', reddit: 'Reddit' } as Record<string, string>)[key] ?? key);
                const prev = acc.get(label) ?? { found: 0, error: '' };
                acc.set(label, { found: prev.found + src.found, error: prev.error || (src.error ? plainSourceError(src.error) : '') });
                return acc;
              }, new Map<string, { found: number; error: string }>())].map(([label, src]) => (
                <li key={label}>
                  {label}: {plural(src.found, 'result')} found
                  {src.error ? ` — ${src.error}; other sources still ran` : ''}
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-4 text-sm font-semibold">
              <Link to={`/leads?category=${searchGroup}`} className="text-teal-glow hover:underline">See {searchGroup} results on Leads →</Link>
              {searchGroup === 'grants' ? <Link to="/grants" className="text-teal-glow hover:underline">Back to Grants list →</Link> : null}
            </div>
          </Card>
        ) : null}
      </div>

      {searchGroup === 'grants' ? <CheckedGrants query={goal} geography={geography} /> : null}

      <section aria-label="Search groups" className="rounded-2xl border border-navy-700 bg-navy-900/60 p-4">
        <h2 className="font-semibold">What are you looking for today?</h2>
        <p className="mt-1 text-sm text-mist-300">Pick a group. Results appear under the same group on Leads.</p>
        <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Search category">
          {([
            ['sales', 'Customers', 'customers', 'companies and people looking to buy'],
            ['grants', 'Grants', 'grants', 'grants funding scholarships embassy opportunities'],
            ['investors', 'Investors', 'investors', 'investors accelerators funding startups'],
            ['jobs', 'Jobs', 'jobs', 'fresh remote jobs hiring apply'],
            ['company', 'Companies', 'partners', 'companies that could buy or partner'],
            ['individual', 'People', 'users', 'individual people who need this'],
            ['competitor', 'Competitors', 'competitor_reviews', 'users unhappy with competitors switching'],
            ['news', 'News', 'signals', 'companies with fresh news hiring funding launching'],
          ] as const).map(([key, label, m, goalText]) => (
            <button key={key} type="button" role="tab" aria-selected={searchGroup === key}
              onClick={() => { setEditingId(null); setName(''); setSchedule('off'); setEditingPaused(false); setSearchGroup(key); setMode(m as SearchMode); setGoal(plainText(`${goalText}${business?.keywords?.length ? ` ${business.keywords.slice(0, 3).join(' ')}` : ''}`)); setEditedQueries(null); }}
              className={`min-h-11 rounded-full border px-4 py-2 text-sm font-semibold ${searchGroup === key ? 'border-teal-400 bg-teal-950 text-teal-glow' : 'border-navy-600 text-mist-200'}`}>
              {label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-xs text-mist-400" role="status">Showing {plainLabel(searchGroup)} searches below. Picking a group fills the search box further down this page — you can change those words there before you run.</p>
      </section>

      {['grants', 'company'].includes(searchGroup) ? (
      <Card className="border-teal-900">
        <h2 className="font-semibold text-teal-glow">NGOs and charities</h2>
        <p className="mt-1 text-sm text-mist-300">NGOs, grant calls, donors, volunteers and partnerships. You approve messages before sending.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {([
            ['ngos', 'Find NGOs', 'NGOs charities foundations looking for partners and support'],
            ['ngo_grants', 'NGO grants', 'NGO grants call for proposals applications open deadline'],
            ['ngo_donors', 'Donors and funders', 'donors foundations funders supporting NGOs grant programmes'],
            ['ngo_volunteers', 'Volunteers', 'volunteers looking to volunteer with NGOs and charities'],
            ['ngo_partnerships', 'Partnerships', 'companies and agencies partnering with NGOs corporate social responsibility'],
          ] as [SearchMode, string, string][]).map(([m, label, goalText]) => (
            <button key={m} type="button" className="inline-flex min-h-11 items-center rounded-full border border-teal-700 px-4 py-2 text-sm font-semibold text-teal-glow hover:underline"
              onClick={() => {
                const fullGoal = `${goalText}${business?.keywords?.length ? ` ${business.keywords.slice(0, 3).join(' ')}` : ''}${geography ? ` in ${geography}` : ''}`;
                startAuto(parseRunParams(new URLSearchParams({ goal: fullGoal, mode: m, autorun: '1' })),
                  `${current.id}\n${m}\n${fullGoal}\n${Date.now()}`);
              }}>
              {label}
            </button>
          ))}
        </div>
      </Card>
      ) : null}

      {['sales', 'company', 'individual', 'competitor', 'news'].includes(searchGroup) ? (
        <><MiniMercorPanel /><IndustryPacksPanel /><WorldPacksPanel /><DirectoriesPanel /></>
      ) : null}

      <SuggestedSearches
        key={suggestedCategory}
        initialCategory={suggestedCategory}
        business={business}
        busy={busy}
        onUse={useSuggestion}
        onSave={(s) => void saveSuggestion(s, false)}
        onRun={(s) => void saveSuggestion(s, true)}
      />
      {!business?.keywords?.length && ['sales', 'company', 'individual'].includes(searchGroup) ? (
        <section aria-label="Starter searches">
          <h2 className="text-xl font-bold">Recommended for you</h2>
          <p className="mt-1 text-sm text-mist-300">Tap to run. Add your business for personal suggestions.</p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">
            {([
              ['Founders looking for lead generation tools', 'customers'],
              ['HR managers asking for staff wellbeing tools', 'customers'],
              ['Developers asking for AI agent security tools', 'users'],
              ['Small businesses looking for customer support help', 'customers'],
              ['Companies looking for partners and distributors', 'partners'],
              ['Startups looking for grants and funding', 'grants'],
            ] as [string, SearchMode][]).map(([goalText, m]) => (
              <li key={goalText} className="rounded-2xl border border-navy-700 bg-navy-900 p-4">
                <p className="text-base font-semibold leading-snug">{goalText}</p>
                <Button type="button" className="mt-3 px-5" disabled={busy}
                  onClick={() => void saveSuggestion({ goal: goalText, mode: m, group: 'Customers', geography: '', why: '', sources: selectedSources }, true)}>
                  {busy ? 'Running…' : 'Run this search'}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <details className="rounded-2xl border border-navy-700 bg-navy-900/60 px-4 py-2">
        <summary>More ways to search</summary>
        <div className="space-y-4 pb-4">
      {['competitor', 'sales'].includes(searchGroup) ? (
      <Card className="border-teal-900">
        <h2 className="font-semibold text-teal-glow">Competitor reviews — find unhappy users</h2>
        <p className="mt-1 text-sm text-mist-300">
          People unhappy with a competitor or looking to switch. You approve messages before sending.
        </p>
        <fieldset className="mt-3">
          <legend className="text-sm font-medium">Review platforms to search</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {REVIEW_PLATFORMS.map((platform) => (
              <label key={platform.key} className="flex items-center gap-1 rounded-full border border-navy-600 px-2 py-1 text-xs" title={plainText(platform.note)}>
                <input type="checkbox" className="w-auto" checked={reviewPlatforms.includes(platform.key)}
                  onChange={(e) => setReviewPlatforms(e.target.checked ? [...reviewPlatforms, platform.key] : reviewPlatforms.filter((k) => k !== platform.key))} />
                {plainText(platform.label)}
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-mist-400">
            Direct: {REVIEW_PLATFORMS.map((platform) => (
              <span key={platform.key}><a className="text-teal-glow hover:underline" href={platform.url} target="_blank" rel="noreferrer">{plainText(platform.label)}</a>{' · '}</span>
            ))}
          </p>
        </fieldset>
        {business?.competitors?.length ? (
          <ul className="mt-3 space-y-2">
            {business.competitors.map((comp) => (
              <li key={comp} className="flex flex-wrap items-center gap-2 text-sm">
                <strong>{plainText(comp)}</strong>
                <Button type="button" variant="ghost" className="px-2 py-1 text-xs" disabled={busy}
                  onClick={() => useSuggestion({ goal: `users unhappy with ${comp} bad reviews switching`, mode: 'competitor_reviews', group: 'Competitor reviews', geography, why: '', sources: ['hn_algolia', 'github', 'bluesky', 'lemmy', 'mastodon'] })}>
                  Use search
                </Button>
                <Button type="button" className="px-2 py-1 text-xs" disabled={busy}
                  onClick={() => void saveSuggestion({ goal: `users unhappy with ${comp} bad reviews switching`, mode: 'competitor_reviews', group: 'Competitor reviews', geography, why: '', sources: ['hn_algolia', 'github', 'bluesky', 'lemmy', 'mastodon'] }, true)}>
                  Run now
                </Button>
                <Button type="button" variant="ghost" className="px-2 py-1 text-xs" disabled={runningId !== null || reviewPlatforms.length === 0}
                  onClick={() => useAngleSearch(
                    `users unhappy with ${comp} bad reviews on review platforms`,
                    reviewQueries(comp, REVIEW_PLATFORMS.filter((x) => reviewPlatforms.includes(x.key))),
                    'competitor_reviews')}>
                  Search review sites
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-amber-200">
            Add competitors first: <Link to="/settings" className="font-semibold underline">Settings → Add business → Competitors</Link>{' '}
            (comma separated).
          </p>
        )}
      </Card>
      ) : null}
      {['sales', 'company', 'news'].includes(searchGroup) ? (
      <Card className="border-teal-900">
        <h2 className="font-semibold text-teal-glow">Ads, newspapers and campus media</h2>
        <p className="mt-1 text-sm text-mist-300">
          Who is advertising or in the news.
        </p>
        <fieldset className="mt-3">
          <legend className="text-sm font-medium">Ad and news sources</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {AD_AND_NEWS_SOURCES.map((source) => (
              <label key={source.key} className="flex items-center gap-1 rounded-full border border-navy-600 px-2 py-1 text-xs" title={plainText(source.note)}>
                <input type="checkbox" className="w-auto" disabled={source.key === 'craigslist'}
                  checked={adSources.includes(source.key)}
                  onChange={(e) => setAdSources(e.target.checked ? [...adSources, source.key] : adSources.filter((k) => k !== source.key))} />
                {plainText(source.label)}{source.key === 'craigslist' ? ' (blocked)' : ''}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" disabled={adSources.length === 0}
            onClick={() => useAngleSearch(
              `organisations advertising or covered for ${business?.keywords?.slice(0, 2).join(' ') || 'our offer'}${geography ? ` in ${geography}` : ''}`,
              adNewsQueries(business?.keywords?.slice(0, 3).join(' ') || goal || 'our offer', geography, AD_AND_NEWS_SOURCES.filter((x) => adSources.includes(x.key))),
              'customers')}>
            Search ads and newspapers
          </Button>
          <Button type="button" variant="ghost"
            onClick={() => useAngleSearch(
              `universities colleges schools student unions that could use ${business?.keywords?.slice(0, 2).join(' ') || 'our offer'}${geography ? ` in ${geography}` : ''}`,
              [`university college school student union ${business?.keywords?.slice(0, 3).join(' ') || ''} ${geography}`.trim(),
               `campus newspaper student society ${business?.keywords?.slice(0, 3).join(' ') || ''} ${geography}`.trim()],
              'campus_customers')}>
            Search colleges and campus media
          </Button>
        </div>
      </Card>
      ) : null}
      {searchGroup === 'grants' ? (
      <Card className="border-teal-900">
        <h2 className="font-semibold text-teal-glow">Scholarships, partnerships and embassies</h2>
        <p className="mt-1 text-sm text-mist-300">
          More ways to find people and funding.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-mist-400">
          <li>{plainText(ANGLE_GUARDRAILS.scholarships)}</li>
          <li>{plainText(ANGLE_GUARDRAILS.dataMarket)}</li>
          <li>{plainText(ANGLE_GUARDRAILS.studentResearch)}</li>
          <li>{plainText(ANGLE_GUARDRAILS.universityBoards)}</li>
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          {([
            ['scholarships', 'Search scholarships', 'scholarships and fellowships'],
            ['partnerships', 'Search partnerships', 'companies looking for partners distributors resellers'],
            ['data_market', 'Search sell / buy data', 'companies buying or selling legal datasets'],
            ['student_research', 'Search student research help', 'students needing ethical survey questionnaire research help'],
            ['university_boards', 'Search university boards', 'university ad boards notice boards'],
            ['embassy_grants', 'Search embassy grants', 'embassy small grants funding calls'],
          ] as [AngleKind, string, string][]).map(([kind, label, goalText]) => (
            <Button key={kind} type="button" variant="ghost"
              onClick={() => useAngleSearch(
                `${goalText} for ${business?.keywords?.slice(0, 2).join(' ') || 'our offer'}${geography ? ` in ${geography}` : ''}`,
                angleQueries(kind, business?.keywords?.slice(0, 3).join(' ') || goal || 'opportunities', geography),
                kind)}>
              {label}
            </Button>
          ))}
        </div>
      </Card>
      ) : null}
      {!['competitor', 'sales', 'company', 'news', 'grants'].includes(searchGroup) ? (
        <p className="text-sm text-mist-300">No extra search packs for {plainLabel(searchGroup)} — use the search box below, or pick another group above.</p>
      ) : null}
        </div>
      </details>
      <div ref={formRef} className="scroll-mt-24">
      <Card>
        <h2 className="mb-1 text-lg font-bold">{editingId ? 'Edit search' : 'Or describe who you want'}</h2>
        <p className="mb-4 text-sm text-mist-300">Who + problem + place works best.</p>
        <form onSubmit={saveAndRun} className="space-y-4">
          <ErrorNote message={error} />
          <Field
            label="Who are you looking for?"
            hint="Example: HR managers in Nigeria asking for staff wellbeing tools."
          >
            {/site:|public[- ]indexed/i.test(goal) ? (<>
              <p className="rounded-lg border border-navy-700 bg-navy-900 px-3 py-2 text-sm">{plainSearchName(goal)}</p>
              <details className="mt-2 rounded-xl border border-navy-700 px-3 py-1">
                <summary className="cursor-pointer text-sm font-medium">Advanced: exact search words</summary>
                <textarea ref={goalRef} required rows={2} value={goal} maxLength={500}
                  onChange={(e) => { setGoal(e.target.value); setEditedQueries(null); }} />
              </details>
            </>) : (
              <textarea ref={goalRef} required rows={2} value={goal} maxLength={500}
                onChange={(e) => { setGoal(e.target.value); setEditedQueries(null); }}
                placeholder="e.g. founders looking for lead generation tools" />
            )}
          </Field>
          <details className="rounded-xl border border-navy-700 px-4 py-1">
            <summary>Advanced options (optional)</summary>
            <div className="space-y-4 pb-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Saved search name (optional)">
              <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)}
                placeholder="e.g. agent security watch" />
            </Field>
            <Field label="Schedule" hint="We remind you when due.">
              <select value={schedule} onChange={(e) => setSchedule(e.target.value as Schedule)}>
                <option value="off">Only when I press Run</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="How new?" hint="Newest first. Old results are labelled.">
              <select value={recency} onChange={(e) => setRecency(e.target.value as RecencyWindow)}>
                {RECENCY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{plainText(o.label)}</option>)}
              </select>
            </Field>
            <Field label="Type of search">
              <select value={mode} onChange={(e) => setMode(e.target.value as SearchMode)}>
                {SEARCH_MODES.map((m) => <option key={m.value} value={m.value}>{plainText(m.label)}</option>)}
              </select>
            </Field>
            <Field label="Place (optional)">
              <input value={geography} onChange={(e) => setGeography(e.target.value)} placeholder="Any country" />
            </Field>
            <Field label="Business">
              <select value={businessId} onChange={(e) => setBusinessId(e.target.value)}>
                <option value="">{businesses[0] ? `${businesses[0].name} (default)` : 'No business yet'}</option>
                {businesses.map((b) => <option key={b.id} value={b.id}>{plainText(b.name)}</option>)}
              </select>
            </Field>
          </div>

          <ServerSearchPanel
            engine={engine} onEngineChange={setEngine}
            sources={serverSources} onSourcesChange={setServerSources}
          />
          <fieldset>
            <legend className="text-sm font-medium">Free sources</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {SOURCES.map((s) => (
                <label key={s.key} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1 w-auto"
                    checked={selectedSources.includes(s.key)}
                    onChange={(e) =>
                      setSelectedSources((prev) =>
                        e.target.checked ? [...prev, s.key] : prev.filter((k) => k !== s.key),
                      )}
                  />
                  <span>{plainText(s.label)} <span className="text-mist-400">— {plainText(s.note)}</span></span>
                </label>
              ))}
            </div>
            <details className="mt-3">
              <summary className="cursor-pointer text-sm font-medium text-mist-300">
                More sources coming
              </summary>
              <ul className="mt-2 space-y-1 text-xs text-mist-400">
                {PLANNED_SOURCES.map((s) => (
                  <li key={s.label}><strong>{plainText(s.label)}</strong> [{s.status === 'key-needed' ? 'setup needed' : s.status}] — {plainText(s.note)}</li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-mist-400">Setup: Settings → Advanced setup.</p>
            </details>
          </fieldset>

          {plan && plan.warnings.length > 0 ? (
            <div className="rounded-lg border border-amber-900 bg-amber-950/40 px-3 py-2 text-sm text-amber-200" role="alert">
              {plan.warnings.map((w, i) => <p key={i}>{plainText(w)}</p>)}
              {plan.tooVague ? (
                <p className="mt-1">
                  Tip: add your business in{' '}
                  <Link to="/settings" className="font-semibold underline">Settings</Link>{' '}
                  then run again.
                </p>
              ) : null}
            </div>
          ) : null}
          {plan && !plan.tooVague ? (
            <Field
              label="Search words (editable)"
              hint={`Key words: ${plan.keywords.map((k) => plainText(k)).join(', ') || 'none yet'}. One line each. Exact search words are shown here, in Advanced options only.`}
            >
              <textarea
                rows={plan.queries.length}
                value={editedQueries ?? plan.queries.join('\n')}
                onChange={(e) => setEditedQueries(e.target.value)}
              />
            </Field>
          ) : null}

            </div>
          </details>
          {plan?.tooVague ? (
            <p className="rounded-lg border border-amber-900 bg-amber-950/40 px-3 py-2 text-sm text-amber-200" role="alert">
              Add a topic word first, then run.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || !goal.trim()}>
              {busy ? 'Searching…' : editingId ? 'Save and run' : 'Run search'}
            </Button>
            <Button type="button" variant="ghost"
              disabled={busy || !goal.trim()}
              onClick={() => void persist(false)}>
              {editingId ? 'Save changes' : 'Save for later'}
            </Button>
            {editingId ? (
              <Button type="button" variant="ghost" onClick={newSearch}>New search instead</Button>
            ) : null}
          </div>
          {progress.length > 0 ? (
            <div className="rounded-lg border border-navy-700 bg-navy-950/40 p-3" aria-live="polite">
              <p className="text-xs font-semibold text-teal-glow">
                {runningId ? 'Searching…' : 'Last search'}
              </p>
              <ul className="mt-1 space-y-0.5 text-xs text-mist-300">
                {progress.map((step, i) => <li key={i}>• {plainText(step)}</li>)}
              </ul>
            </div>
          ) : null}
        </form>
      </Card>
      </div>

      {loading ? (
        <Spinner label="Loading searches…" />
      ) : searches.length === 0 ? (
        <EmptyState
          title="No saved searches yet"
          body="Run a search above. It saves here."
        />
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">Saved searches ({visibleSavedSearches.length})</h2>
            {duplicateSearchesHidden > 0 ? <span className="text-sm text-mist-400">{plural(duplicateSearchesHidden, 'duplicate')} hidden — same name and search shown once. Nothing was deleted.</span> : null}
            {nigeriaSaved.hidden.length > 0 ? <span className="text-sm text-mist-400">{plural(nigeriaSaved.hidden.length, 'saved search', 'saved searches')} for other regions or crypto hidden in the Nigeria view. Nothing was deleted.</span> : null}
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5"
                checked={visibleSavedSearches.length > 0 && visibleSavedSearches.every((x) => selectedSearches.has(x.id))}
                onChange={(e) => setSelectedSearches(e.target.checked ? new Set(visibleSavedSearches.map((x) => x.id)) : new Set())} />
              Select all
            </label>
            <span className="text-sm text-mist-400">{selectedSearches.size} selected</span>
            <Button variant="danger" disabled={selectedSearches.size === 0} onClick={() => void bulkDeleteSearches(false)}>Delete selected searches</Button>
            <Button variant="danger" disabled={selectedSearches.size === 0} onClick={() => void bulkDeleteSearches(true)}>Delete selected + their leads</Button>
          </div>
          <ul className="space-y-3">
          {visibleSavedSearches.map((s) => {
            const savedPlan = s.plan as unknown as SearchPlan;
            const due = nextDue(s);
            const dueNow = isDue(s);
            return (
            <li key={s.id}>
              <Card className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" aria-label={`Select search ${cleanInline(searchName(s))}`}
                      checked={selectedSearches.has(s.id)}
                      onChange={(e) => setSelectedSearches((prev) => { const next = new Set(prev); if (e.target.checked) next.add(s.id); else next.delete(s.id); return next; })} />
                    <div>
                    <p className="font-medium">{plainText(searchName(s))}</p>
                    {savedMeta(s).name ? <p className="text-sm text-mist-300">{plainText(s.goal_text)}</p> : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1 text-xs">
                    <span className="rounded-full bg-navy-700 px-2 py-0.5">{plainLabel(searchStatusLabel(s.status, { isRunningHere: runningId === s.id, updatedAt: s.updated_at }))}</span>
                    <span className="rounded-full bg-navy-700 px-2 py-0.5">
                      {scheduleOf(s) === 'off' ? 'Manual' : plainLabel(scheduleOf(s))}
                    </span>
                    {isPaused(s) ? <span className="rounded-full bg-amber-900 px-2 py-0.5">Paused</span> : null}
                    {dueNow ? <span className="rounded-full bg-amber-900 px-2 py-0.5">Due now</span> : null}
                  </div>
                </div>
                <p className="mt-1 text-xs text-mist-400">
                  {plainText(SEARCH_MODES.find((m) => m.value === ((s.plan as {mode?:string})?.mode ?? s.mode))?.label ?? plainLabel((s.plan as {mode?:string})?.mode ?? s.mode))}
                  {savedPlan?.geography ? ` · ${plainText(savedPlan.geography)}` : ''}
                  {savedPlan?.sources?.length ? ` · ${plural(savedPlan.sources.length, 'source')}` : ''}
                  {s.last_run_at
                    ? ` · last run ${formatDateTime(s.last_run_at)}`
                    : ' · not run yet'}
                  {due && !dueNow ? ` · next due ${formatDateTime(due)}` : ''}
                  {dueNow ? ' · next due: now' : ''}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button variant="ghost" disabled={busy} onClick={() => void rerun(s)}>
                    {runningId === s.id ? 'Running…' : 'Run now'}
                  </Button>
                  <Button variant="ghost" disabled={busy} onClick={() => editSearch(s)}>Edit</Button>
                  {scheduleOf(s) !== 'off' ? (
                    <Button variant="ghost" disabled={busy} onClick={() => void togglePause(s)}>
                      {isPaused(s) ? 'Resume' : 'Pause'}
                    </Button>
                  ) : null}
                  <Button variant="danger" disabled={busy} onClick={() => void deleteSearch(s)}>Delete search</Button>
                  <Button variant="danger" disabled={busy} onClick={() => void deleteSearch(s, true)}>Delete search + its leads</Button>
                </div>
              </Card>
            </li>
            );
          })}
          </ul>
        </div>
      )}
    </div>
  );
}
