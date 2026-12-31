import RichText from '../components/RichText';
import { friendlyError } from '../lib/friendlyError';
import ApproachPlan from '../components/ApproachPlan';
import { cleanInline } from '../lib/markdown';
import { enrichFromPage, predictLead } from '../lib/insights';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, ErrorNote, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { RECENCY_OPTIONS, SOURCES, dateLabel, recencyCutoff, type RecencyWindow } from '../lib/discovery';
import { requireSupabase } from '../lib/supabase';
import { LEAD_STAGES, type Evidence, type Lead, type LeadStage } from '../lib/types';
import { leadConversion } from '../lib/growth';
import { applyApprovedWeights } from '../lib/partials';
import { LEAD_CATEGORIES, categoryCounts, salesView, type LeadCategory } from '../lib/salesFocus';
import { CATEGORY_FORMAT, dedupeLeads, grantCard, investorCard, isFundingOpportunity, jobCard, plainLabel, sortByScoreDesc, stageLabel } from '../lib/cardFormats';
import {
  LEAD_EXPORT_COLUMNS, downloadText, exportFilename, leadExportRows, toCsv, type DncRow,
} from '../lib/s4';

import { ApplyButtons } from '../components/Applied';
import { displayName as libDisplayName } from '../lib/format';
import { useApplications } from '../lib/useApplications';
interface Breakdown { reasons?: string[] }

/** Display casing only — saved names are never renamed. */
const displayName = (v: string | null | undefined): string => libDisplayName(cleanInline(String(v ?? '')));
/** Proof text reads in plain words: no raw | separators, no tech talk. */
const plainProof = (v: string | null | undefined): string => displayName(v)
  .replace(/\s*\|\s*/g, ' · ')
  .replace(/\b(server-side|scraping|scrape[sd]?|403|HTML)\b/gi, 'web page')
  .replace(/\bAPI\b/g, 'search');
const TENDER_TEXT = /\b(tenders?|rfp|request for proposals?|invitation to bid|procurement notice|bid submission)\b/i;
const INTENT_TEXT = /\b(looking for|need|needs|want|wants|seeking|recommend|unhappy|frustrated|switching|alternative|no system|manual|struggling|help with|tool for)\b/i;

export default function LeadsPage() {
  const { current, businesses } = useWorkspace();
  const { user } = useAuth();
  const apps = useApplications(current?.id ?? null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [evidence, setEvidence] = useState<Record<string, Evidence[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [minScore, setMinScore] = useState(0);
  const [sourceFilter, setSourceFilter] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dnc, setDnc] = useState<DncRow[]>([]);
  const [dateFilter, setDateFilter] = useState<RecencyWindow>('any');
  const [sortBy, setSortBy] = useState<'score' | 'newest'>('score');
  const [query, setQuery] = useState('');
  const [params] = useSearchParams();
  const [category, setCategory] = useState<LeadCategory | 'all'>((params.get('category') as LeadCategory) || 'all');
  const categoryParam = params.get('category');
  useEffect(() => { if (categoryParam) setCategory(categoryParam as LeadCategory); }, [categoryParam]);
  const leadParam = params.get('lead');
  useEffect(() => {
    // Links from BestieConnect open the lead they came from.
    if (!leadParam) return;
    const hit = leads.find((l) => l.id === leadParam);
    if (hit) { setQuery(cleanInline(hit.name)); setOpenId(hit.id); }
  }, [leadParam, leads]); // eslint-disable-line
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [undoIds, setUndoIds] = useState<string[]>([]);
  const [searchNames, setSearchNames] = useState<Record<string, string>>({});
  const [searchModes, setSearchModes] = useState<Record<string, string>>({});
  const [leadSearch, setLeadSearch] = useState<Record<string, string>>({});
  const [conv, setConv] = useState<Record<string, { type: 'user' | 'company'; value: string; currency: string }>>({});
  const [showCount, setShowCount] = useState(30);

  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    if (!current) return;
    const seq = ++loadSeq.current;
    const wsId = current.id;
    setLoading(true);
    setError(null);
    const db = requireSupabase();
    const { data, error: qErr } = await db
      .from('leads').select('*')
      .eq('workspace_id', wsId)
      .is('deleted_at', null)
      .order('score', { ascending: false, nullsFirst: false })
      .limit(200);
    if (seq !== loadSeq.current) return;
    if (qErr) {
      setError(`Could not load leads: ${friendlyError(qErr)}`);
      setLoading(false);
      return;
    }
    const list = (data ?? []) as Lead[];
    setLeads(list);
    const problems: string[] = [];
    const { data: dncRows, error: dncErr } = await db.from('do_not_contact')
      .select('match_type, value').eq('workspace_id', wsId);
    if (dncErr) problems.push('do-not-contact list');
    setDnc((dncRows ?? []) as DncRow[]);
    const { data: searchRows, error: searchErr } = await db.from('searches').select('id, goal_text, mode, plan').eq('workspace_id', wsId);
    if (searchErr) problems.push('search names');
    const names: Record<string, string> = {};
    const modes: Record<string,string> = {};
    for (const r of (searchRows ?? []) as { id: string; goal_text: string; mode: string; plan: { saved?: { name?: string }; mode?: string } }[]) {
      names[r.id] = r.plan?.saved?.name || r.goal_text; modes[r.id] = r.plan?.mode || r.mode;
    }
    setSearchNames(names); setSearchModes(modes);
    const { data: lsRows, error: lsErr } = await db.from('lead_searches').select('lead_id, search_id').eq('workspace_id', wsId).limit(1000);
    if (lsErr) problems.push('which search found each lead');
    if ((lsRows ?? []).length >= 1000) problems.push('search links beyond the first 1,000');
    const mapping: Record<string, string> = {};
    for (const r of (lsRows ?? []) as { lead_id: string; search_id: string }[]) mapping[r.lead_id] = r.search_id;
    setLeadSearch(mapping);
    if (list.length) {
      const { data: ev, error: evErr } = await db
        .from('evidence').select('*')
        .eq('workspace_id', wsId)
        .in('lead_id', list.map((l) => l.id))
        .order('published_at', { ascending: false, nullsFirst: false });
      if (evErr) problems.push('proof for these leads');
      const grouped: Record<string, Evidence[]> = {};
      for (const row of (ev ?? []) as Evidence[]) {
        (grouped[row.lead_id] ??= []).push(row);
      }
      setEvidence(grouped);
    } else {
      setEvidence({});
    }
    if (seq !== loadSeq.current) return;
    if (problems.length) {
      setNotice(`Leads loaded, but these parts could not load: ${problems.join(', ')}. Reload to try again.`);
    }
    setLoading(false);
  }, [current]);

  const currentId = current?.id ?? null;
  useEffect(() => {
    // Workspace switch: clear the old workspace's leads and selections.
    setLeads([]); setEvidence({}); setSelected(new Set()); setOpenId(null);
    setUndoIds([]); setNotice(null); setError(null); setQuery(''); setConv({});
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);
  if (!current) return (
    <div role="status" aria-live="polite"><h1>Leads</h1>
      <p className="mt-1 text-sm text-mist-300">Loading your workspace...</p></div>
  );

  async function moveStage(lead: Lead, stage: LeadStage) {
    setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, stage } : l)));
    const { error: upErr } = await requireSupabase()
      .from('leads').update({ stage }).eq('id', lead.id);
    if (upErr) {
      setError(friendlyError(upErr));
      await load();
    }
  }

  async function recordConversion(lead: Lead) {
    const c = conv[lead.id] ?? { type: 'user' as const, value: '0', currency: 'USD' };
    const metadata = { ...(lead.metadata ?? {}), conversion: {
      type: c.type, value: Math.max(0, Number(c.value) || 0),
      currency: c.currency.toUpperCase().slice(0, 3) || 'USD', at: new Date().toISOString(),
    } };
    const { error: upErr } = await requireSupabase().from('leads')
      .update({ metadata, stage: 'customer' }).eq('id', lead.id);
    if (upErr) { setError(friendlyError(upErr)); return; }
    setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, metadata, stage: 'customer' } : l)));
    setNotice(`Recorded ${displayName(lead.name)} as a ${c.type} worth ${metadata.conversion.value} ${metadata.conversion.currency}.`);
  }

  async function enrich(lead: Lead) {
    if (!lead.website_url) { setNotice('No public page listed for this lead.'); return; }
    setNotice(`Reading public page for ${displayName(lead.name)}…`);
    try {
      let text = '';
      try {
        const res = await fetch(lead.website_url, { cache: 'no-store' });
        if (res.ok) text = await res.text();
      } catch { /* fall through to readable service */ }
      if (!text) {
        const res = await fetch(`https://r.jina.ai/${lead.website_url}`, { cache: 'no-store' });
        if (res.ok) text = await res.text();
      }
      if (!text) throw new Error('page could not be read');
      const found = enrichFromPage(text);
      const metadata = { ...(lead.metadata ?? {}), enrichment: { ...found, at: new Date().toISOString() } };
      const { error: upErr } = await requireSupabase().from('leads')
        .update({ metadata }).eq('id', lead.id);
      if (upErr) throw upErr;
      setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, metadata } : l)));
      setNotice(`From its public page: ${found.description || found.title || 'no description stated'}${found.emails.length ? ` · public ${found.emails.length === 1 ? 'email' : 'emails'}: ${found.emails.join(', ')}` : ' · no public email listed'}.`);
    } catch (e) {
      setNotice(`Could not read that page: ${friendlyError(e)}.`);
    }
  }

  async function deleteLeads(ids: string[], label: string) {
    if (!ids.length) return;
    const { error: delErr } = await requireSupabase().from('leads')
      .update({ deleted_at: new Date().toISOString() }).in('id', ids);
    if (delErr) { setError('Could not delete. Please try again.'); return; }
    setLeads((prev) => prev.filter((l) => !ids.includes(l.id)));
    setSelected(new Set());
    setUndoIds(ids);
    setNotice(`Deleted ${label}. Tap Undo if that was a mistake.`);
  }

  async function deleteLead(lead: Lead) {
    if (!window.confirm(`Delete “${displayName(lead.name)}” from your leads? You can undo right after.`)) return;
    await deleteLeads([lead.id], `“${displayName(lead.name)}”`);
  }

  async function bulkDelete() {
    const ids = [...selected];
    if (!ids.length) return;
    if (!window.confirm(`Delete ${ids.length} selected lead${ids.length === 1 ? '' : 's'}? You can undo right after.`)) return;
    await deleteLeads(ids, `${ids.length} leads`);
  }

  async function deleteSearchAndLeads(searchId: string) {
    const ids = leads.filter((l) => leadSearch[l.id] === searchId).map((l) => l.id);
    const name = searchNames[searchId] ?? 'this search';
    if (!window.confirm(`Delete search “${cleanInline(name)}” and its ${ids.length} lead${ids.length === 1 ? '' : 's'} on this board? Leads can be undone; the search itself cannot.`)) return;
    if (ids.length) await deleteLeads(ids, `${ids.length} leads from “${cleanInline(name)}”`);
    const { error: delErr } = await requireSupabase().from('searches').delete().eq('id', searchId);
    if (delErr) { setError('Leads deleted, but the search could not be deleted. Try again from Find people.'); return; }
    setSearchNames((prev) => { const next = { ...prev }; delete next[searchId]; return next; });
    setNotice(`Deleted search “${cleanInline(name)}”${ids.length ? ` and its ${ids.length} leads. Tap Undo to bring the leads back.` : '.'}`);
  }

  async function undoDelete() {
    if (!undoIds.length) return;
    const { error: upErr } = await requireSupabase().from('leads')
      .update({ deleted_at: null }).in('id', undoIds);
    if (upErr) { setError('Undo failed. Reload the page and check your leads.'); return; }
    setUndoIds([]);
    setNotice('Brought back. Your leads are restored.');
    await load();
  }

  async function feedback(lead: Lead, label: 'interested' | 'not_interested' | 'wrong_audience') {
    if (!current || !user) return;
    const { error: fbErr } = await requireSupabase().from('feedback').insert({
      workspace_id: current.id, lead_id: lead.id, user_id: user.id, label,
    });
    setNotice(fbErr ? `Could not save that: ${friendlyError(fbErr)}` : `Marked “${displayName(lead.name)}” as ${label.replaceAll('_', ' ')}.`);
  }

  async function doNotContact(lead: Lead) {
    if (!current) return;
    const { error: dncErr } = await requireSupabase().from('do_not_contact').upsert(
      { workspace_id: current.id, match_type: 'name', value: lead.name, reason: 'Added from leads board' },
      { onConflict: 'workspace_id,match_type,value', ignoreDuplicates: true },
    );
    setNotice(
      dncErr
        ? `Could not add to do-not-contact: ${friendlyError(dncErr)}`
        : `“${displayName(lead.name)}” added to do-not-contact. Future runs will skip this name.`,
    );
  }

  function exportLeads(format: 'csv' | 'json' | 'xls') {
   try {
    const rows = leadExportRows(visibleSorted, evidence, dnc);
    if (format === 'csv') {
      downloadText(exportFilename('leads', 'csv'), toCsv(rows, LEAD_EXPORT_COLUMNS), 'text/csv');
    } else if (format === 'xls') {
      downloadText(exportFilename('leads', 'xls'), toCsv(rows, LEAD_EXPORT_COLUMNS), 'application/vnd.ms-excel');
    } else {
      downloadText(exportFilename('leads', 'json'),
        JSON.stringify({ exported_at: new Date().toISOString(), workspace: current?.name, leads: rows }, null, 2),
        'application/json');
    }
    setNotice(`Exported ${rows.length} leads as ${format.toUpperCase()}. Check your downloads.`);
   } catch {
    setError('Export failed. Nothing was downloaded. Try again, or export fewer leads.');
   }
  }

  useEffect(() => { setShowCount(30); }, [category, query, minScore, sourceFilter, dateFilter, sortBy, currentId]);
  const newestEvidence = (l: Lead) =>
    (evidence[l.id] ?? []).reduce<string | null>(
      (acc, e) => (e.published_at && (!acc || e.published_at > acc) ? e.published_at : acc),
      (l.metadata?.published_at as string | undefined) ?? null,
    );
  const cutoff = recencyCutoff(dateFilter);
  const offer = businesses[0]?.keywords?.slice(0, 3).join(' ') ?? '';
  const deduped = dedupeLeads(leads, evidence);
  const duplicatesHidden = leads.length - deduped.length;
  const views = new Map(deduped.map((l) => {
    const ev = evidence[l.id] ?? [];
    let view = salesView(l, ev, offer, new Date(), searchModes[leadSearch[l.id]]);
    const text = `${l.name} ${l.classification ?? ''} ${String(l.metadata?.title ?? '')} ${ev.map((e) => e.quote).join(' ')}`;
    // Grants, credits, tenders/RFPs and scholarships never sit in Sales.
    if (isFundingOpportunity(l, ev) || TENDER_TEXT.test(text)
      || ['tender', 'bids_tenders'].includes(String(l.metadata?.search_mode ?? ''))) {
      view = { ...view, category: 'grants' as LeadCategory };
    }
    if (view.category === 'sales') {
      const irrelevant = view.reasons.some((r) => /not a buyer|not the customer|already has|vendor selling|article\/guide|review\/directory/i.test(r));
      const hasIntent = ['active_buyer', 'high_intent'].includes(l.classification ?? '')
        || INTENT_TEXT.test(text)
        || view.reasons.some((r) => /looking to buy|buying intent|wants this now|unhappy|no system|seeking better/i.test(r));
      if (irrelevant && !hasIntent) {
        // An article, vendor or review page is news, not a Hot sales lead.
        view = { ...view, category: 'news' as LeadCategory, heat: 'Cold',
          reasons: [...view.reasons, 'Not shown as a sales lead: no buying-intent proof'] };
      } else if (view.heat === 'Hot' && !hasIntent) {
        view = { ...view, heat: view.salesScore >= 45 ? 'Warm' : 'Cold',
          reasons: [...view.reasons, 'Not Hot yet: no buying-intent proof shown'] };
      }
    }
    return [l.id, view];
  }));
  const counts = categoryCounts([...views.values()]);
  const visible = deduped
    .filter(
      (l) =>
        (!query.trim() || cleanInline(l.name).toLowerCase().includes(query.trim().toLowerCase())) &&
        (l.score ?? 0) >= minScore &&
        (!sourceFilter || l.source_keys.includes(sourceFilter)) &&
        (!cutoff || !newestEvidence(l) || new Date(newestEvidence(l) as string) >= cutoff) &&
        (category === 'all' || views.get(l.id)?.category === category),
    );
  const categoryRank: Record<LeadCategory, number> = {
    sales: 0, company: 1, individual: 2, competitor: 3, news: 4, investors: 5, jobs: 6, grants: 7,
  };
  const visibleSorted = sortBy === 'newest'
    ? [...visible].sort((a, b) => String(newestEvidence(b) ?? '').localeCompare(String(newestEvidence(a) ?? '')))
    : category === 'all'
      // "All, sales first" means exactly that, whatever the raw scores say.
      ? [...visible].sort((a, b) =>
          categoryRank[views.get(a.id)!.category] - categoryRank[views.get(b.id)!.category]
          || views.get(b.id)!.salesScore - views.get(a.id)!.salesScore
          || (b.score ?? -1) - (a.score ?? -1)
          || String(newestEvidence(b) ?? '').localeCompare(String(newestEvidence(a) ?? '')))
      : sortByScoreDesc(visible.map((lead) => ({ lead, newest: newestEvidence(lead) }))).map((r) => r.lead);
  // An expired grant is never presented as a fresh "New" lead.
  const effectiveStage = (l: Lead): LeadStage =>
    l.stage === 'new' && views.get(l.id)?.category === 'grants'
      && grantCard(l, evidence[l.id] ?? []).status.startsWith('Expired')
      ? 'not_interested' : l.stage;
  const rendered = visibleSorted.slice(0, showCount);

  return (
    <div className="space-y-4">
      <header>
        <h1>Leads — people and chances to follow up</h1>
        <p className="mt-1 text-sm text-mist-300">
          1. Pick a group below. 2. Open a Hot lead and read why it fits. 3. Approve a message before anything sends.
          Grants, investors and jobs stay in their own groups, with eligibility and the official apply link. Nobody is contacted automatically.
        </p>
        {leads.length >= 200 ? (
          <p className="mt-2 rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-sm text-amber-100">
            Showing your top 200 leads by score. Use the group tabs, search and filters to narrow them down.
          </p>
        ) : null}
        {duplicatesHidden > 0 ? (
          <p className="mt-2 text-sm text-mist-300">{duplicatesHidden} duplicate card{duplicatesHidden === 1 ? '' : 's'} hidden — the same chance listed more than once is shown once, keeping the highest score.</p>
        ) : null}
        {loading && leads.length > 0 ? (
          <p className="mt-2 text-sm text-mist-400" role="status" aria-live="polite">Refreshing leads for {displayName(current.name)}...</p>
        ) : null}
      </header>
      <ErrorNote message={error} />
      {notice ? (
        <p className="rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100">
          {cleanInline(notice ?? '')}
        </p>
      ) : null}

      {undoIds.length ? (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-sm text-amber-100">
          <span>{undoIds.length} lead{undoIds.length === 1 ? '' : 's'} deleted.</span>
          <Button variant="ghost" className="px-3 py-1 text-xs" onClick={() => void undoDelete()}>Undo delete</Button>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Lead groups">
        {LEAD_CATEGORIES.map((c) => (
          <button key={c.value} type="button" role="tab" aria-selected={category === c.value} title={c.hint}
            onClick={() => setCategory(c.value)}
            className={`min-h-11 rounded-full border px-4 py-2 text-sm font-semibold ${category === c.value ? 'border-teal-400 bg-teal-950 text-teal-glow' : 'border-navy-600 text-mist-200'}`}>
            {c.label}{c.value !== 'all' ? ` (${counts[c.value]})` : ` (${deduped.length})`}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-navy-700 bg-navy-900/60 px-4 py-3">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="h-5 w-5" checked={rendered.length > 0 && rendered.every((l) => selected.has(l.id))}
            onChange={(e) => setSelected(e.target.checked ? new Set(rendered.map((l) => l.id)) : new Set())} />
          Select all shown
        </label>
        <span className="text-sm text-mist-400">{selected.size} selected</span>
        <Button variant="danger" disabled={selected.size === 0} onClick={() => void bulkDelete()}>
          Delete selected
        </Button>
        {Object.keys(searchNames).length ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-mist-400">Delete a whole search:</span>
            {Object.entries(searchNames).slice(0, 6).map(([id, name]) => (
              <Button key={id} variant="ghost" className="px-2 py-1 text-xs" title={cleanInline(name)} onClick={() => void deleteSearchAndLeads(id)}>
                Delete “{cleanInline(name).length > 40 ? `${cleanInline(name).slice(0, 40)}...` : cleanInline(name)}” + its leads
              </Button>
            ))}
            {Object.keys(searchNames).length > 6 ? (
              <span className="text-xs text-mist-400">+{Object.keys(searchNames).length - 6} more searches — delete those from Find customers.</span>
            ) : null}
          </span>
        ) : null}
      </div>
      <div>
        <label className="sr-only" htmlFor="lead-search">Search leads</label>
        <input id="lead-search" value={query} onChange={(e) => setQuery(e.target.value)}
          placeholder="Search leads by name…" className="max-w-md" />
      </div>
      <details className="rounded-2xl border border-navy-700 bg-navy-900/60 px-4 py-1">
        <summary>Filter and export</summary>
      <div className="flex flex-wrap items-end gap-4 pb-4">
        <label className="text-sm">
          Minimum score: {minScore}
          <input
            type="range" min={0} max={90} step={10} value={minScore}
            onChange={(e) => setMinScore(Number(e.target.value))}
            className="block w-44"
          />
        </label>
        <label className="text-sm">
          Source
          <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="block">
            <option value="">All sources</option>
            {SOURCES.map((s) => <option key={s.key} value={s.key}>{cleanInline(String(s.label ?? ''))}</option>)}
          </select>
        </label>
        <label className="text-sm">
          Proof date
          <select value={dateFilter} onChange={(e) => setDateFilter(e.target.value as RecencyWindow)} className="block">
            {RECENCY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{cleanInline(String(o.label ?? ''))}</option>)}
          </select>
        </label>
        <label className="text-sm">
          Sort
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'score' | 'newest')} className="block">
            <option value="score">Top score first (highest score at the top)</option>
            <option value="newest">Newest proof first</option>
          </select>
        </label>
        <p className="text-sm text-mist-400">Showing {rendered.length} of {visibleSorted.length} matching leads ({deduped.length} after duplicates hidden)</p>
        <div className="flex gap-2">
          <Button variant="ghost" disabled={visibleSorted.length === 0} onClick={() => exportLeads('csv')}>Export CSV</Button>
          <Button variant="ghost" disabled={visibleSorted.length === 0} onClick={() => exportLeads('json')}>Export JSON</Button>
          <Button variant="ghost" disabled={visibleSorted.length === 0} onClick={() => exportLeads('xls')}>Export Excel</Button>
        </div>
      </div>
      <p className="pb-4 text-xs text-mist-400">Export downloads to your device.</p>
      </details>

      {loading && leads.length === 0 ? (
        <div className="space-y-3" role="status" aria-live="polite">
          <Spinner label={`Loading leads for ${displayName(current.name)}...`} />
          <div className="grid gap-3 md:grid-cols-3" aria-hidden="true">
            {[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-2xl bg-navy-800" />)}
          </div>
        </div>
      ) : leads.length === 0 ? (
        <EmptyState
          title="No leads yet"
          body="Run a search to find leads with proof."
        />
      ) : visibleSorted.length === 0 ? (
        <div className="space-y-3">
          <EmptyState title="No leads match these filters"
            body="Your leads are still saved. Clear the search and filters to see them again." />
          <Button variant="ghost" onClick={() => { setQuery(''); setMinScore(0); setSourceFilter(''); setDateFilter('any'); setCategory('all'); }}>
            Clear search and filters
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {LEAD_STAGES.map((stage) => {
            const inStage = rendered.filter((l) => effectiveStage(l) === stage.value);
            const inStageTotal = visibleSorted.filter((l) => effectiveStage(l) === stage.value).length;
            return (
              <section key={stage.value} className="rounded-2xl border border-navy-700 bg-navy-900/50 p-3">
                <h2 className="mb-3 flex items-center justify-between px-1 text-sm font-semibold uppercase tracking-wide text-mist-300">
                  {category === 'all' ? cleanInline(String(stage.label ?? '')) : stageLabel(category, stage.value)}
                  <span className="rounded-full bg-navy-700 px-2 py-0.5 text-xs">{inStage.length} of {inStageTotal}</span>
                </h2>
                {inStage.length === 0 ? (
                  <p className="px-1 py-4 text-center text-xs text-mist-500">Empty</p>
                ) : (
                  <ul className="space-y-2">
                    {inStage.map((lead) => {
                      const ev = evidence[lead.id] ?? [];
                      const reasons = (lead.score_breakdown as Breakdown)?.reasons ?? [];
                      const open = openId === lead.id;
                      return (
                        <li key={lead.id} className={`rounded-xl border border-navy-700 bg-navy-900 p-3 ${CATEGORY_FORMAT[views.get(lead.id)!.category].accent}`}>
                          <div className="flex items-start justify-between gap-2">
                            <label className="flex items-start gap-2">
                              <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" aria-label={`Select ${displayName(lead.name)}`}
                                checked={selected.has(lead.id)}
                                onChange={(e) => setSelected((prev) => { const next = new Set(prev); if (e.target.checked) next.add(lead.id); else next.delete(lead.id); return next; })} />
                              <span className="font-medium">{displayName(lead.name)}</span>
                            </label>
                            {lead.score !== null ? (
                              <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${CATEGORY_FORMAT[views.get(lead.id)!.category].badge}`}>
{['grants', 'investors', 'jobs'].includes(views.get(lead.id)!.category)
  ? `Fit ${Math.max(0, Math.min(5, Math.round(lead.score / 20)))}/5`
  : `${lead.score}/100${(() => { try { const w = JSON.parse(localStorage.getItem(`lead-agent:approved-weights:${current?.id}`) ?? 'null'); const adj = applyApprovedWeights(lead.score!, w, true); return w && adj !== lead.score ? ` · learned ${adj}` : ''; } catch { return ''; } })()}`}
                              </span>
                            ) : null}
                          </div>
                          {(() => { const v = views.get(lead.id)!; const fmt = CATEGORY_FORMAT[v.category];
                            const rows: [string, string][] = v.category === 'grants'
                              ? (() => { const g = grantCard(lead, ev); return [
                                  ['Status', g.status],
                                  ['Amount', g.amount], ['Deadline', g.deadline],
                                  ['Eligible countries', g.eligibleCountries],
                                  ['Who can apply', g.whoCanApply],
                                  ['Applicant type', g.applicantTypes],
                                  ['Requirements', g.requirements], ['Fit', g.fit],
                                  ['Next step', g.nextStep]] as [string, string][]; })()
                              : v.category === 'investors'
                              ? (() => { const i = investorCard(lead, ev); return [
                                  ['Cheque size', i.cheque], ['Stage', i.stage],
                                  ['Focus', i.focus], ['Geography / eligible', i.geography],
                                  ['Deadline / cohort', i.deadline],
                                  ['What they want', i.requirements], ['Fit', i.fit],
                                  ['Next step', i.nextStep]] as [string, string][]; })()
                              : v.category === 'jobs'
                              ? (() => { const j = jobCard(lead, ev); return [
                                  ['Pay', j.pay], ['Location', j.location],
                                  ['Requirements', j.requirements], ['Fit', j.fit],
                                  ['Next step', j.nextStep]] as [string, string][]; })()
                              : [];
                            const actionUrl = v.category === 'grants' ? grantCard(lead, ev).applyUrl
                              : v.category === 'investors' ? investorCard(lead, ev).pitchUrl
                              : v.category === 'jobs' ? jobCard(lead, ev).applyUrl : '';
                            const actionLabel = v.category === 'grants' ? (grantCard(lead, ev).status.startsWith('Expired') ? 'Check official page for a new round' : 'Apply on official page')
                              : v.category === 'investors' ? 'Pitch on official page'
                              : 'Apply on official page';
                            return (
                            <div className="mt-2 rounded-lg bg-navy-950/60 p-2 text-xs">
                              <p className="font-semibold text-mist-200">{fmt.title}</p>
                              {rows.length ? (
                                <>
                                  <dl className="mt-1 space-y-1">
                                    {rows.map(([k, val]) => (
                                      <div key={k} className="flex gap-2">
                                        <dt className="w-32 shrink-0 font-semibold text-mist-400">{k}</dt>
                                        <dd className="text-mist-200">{plainProof(val)}</dd>
                                      </div>
                                    ))}
                                  </dl>
                                  {actionUrl ? (
                                    <div className="mt-2 flex flex-wrap gap-2">
                                      <ApplyButtons apps={apps} label={actionLabel}
                                        item={{ kind: v.category === 'jobs' ? 'job' : v.category === 'investors' ? 'investor' : 'grant',
                                          itemKey: lead.dedup_key ?? `lead:${lead.id}`, title: lead.name, funder: '', url: actionUrl }}
                                        onApplied={() => setLeads((prev) => prev.map((l) => (l.id === lead.id && l.stage === 'new' ? { ...l, stage: 'sent' } : l)))} />
                                    </div>
                                  ) : <p className="mt-2 text-amber-200">No official link yet. See Details.</p>}
                                </>
                              ) : (
                                <>
                                  <p className="mt-1 font-semibold">
                                    <span className={v.heat === 'Hot' ? 'text-red-300' : v.heat === 'Warm' ? 'text-amber-200' : 'text-mist-300'}>
                                      {v.heat} · sales score {v.salesScore}/100
                                    </span>
                                    <span className="text-mist-400"> · {plainLabel(v.category)}</span>
                                  </p>
                                  {v.heat === 'Hot' ? <p className="mt-1 text-mist-300"><strong>Why Hot:</strong> {plainProof(v.reasons.find((r) => /looking|intent|wants|unhappy|no system|seeking/i.test(r)) ?? 'buying-intent proof in the quote below')}</p> : null}
                                  <p className="mt-1 text-mist-300"><strong>Money angle:</strong> {plainProof(v.moneyAngle)}</p>
                                  <p className="mt-1 text-mist-300"><strong>Next action:</strong> {plainProof(v.nextAction)}</p>
                                  {v.reasons.length ? <p className="mt-1 text-mist-500">{plainProof(v.reasons.join(' · '))}</p> : null}
                                </>
                              )}
                            </div> ); })()}
                          <p className="mt-1 text-xs font-semibold text-teal-glow">
                            Proof: {dateLabel(newestEvidence(lead))}
                            {lead.metadata?.competitor_review ? ' · competitor complaint' : ''}
                            {leadConversion(lead) && !['grants', 'investors', 'jobs'].includes(views.get(lead.id)!.category) ? ` · converted ${leadConversion(lead)!.type} · ${leadConversion(lead)!.value} ${leadConversion(lead)!.currency}` : ''}
                          </p>
                          <p className="mt-1 text-xs capitalize text-mist-400">
                            {[plainLabel(lead.kind), plainLabel(lead.classification),
                              lead.source_keys.map((k) => SOURCES.find((s) => s.key === k)?.label ?? ({brave:'Brave Search',exa:'Exa',reddit:'Reddit'} as Record<string,string>)[k] ?? k).join(', ')]
                              .filter(Boolean).join(' · ')}
                          </p>
                          {!['grants', 'investors', 'jobs'].includes(views.get(lead.id)!.category) ? (() => { const pred = predictLead({ score: lead.score, evidenceCount: ev.length, sourceCount: lead.source_keys.length, lastSeenAt: lead.last_seen_at }); return (
                            <p className="mt-1 text-xs text-mist-400" title={pred.reason}>
                              Prediction: <strong className="text-mist-200">{cleanInline(String(pred.label ?? ''))}</strong> · confidence {pred.confidence} (not a guarantee)
                            </p> ); })() : null}
                          {ev[0] ? (
                            <blockquote className="mt-2 border-l-2 border-teal-800 pl-2 text-xs text-mist-300">
                              <RichText text={plainProof(ev[0].quote)} />
                            </blockquote>
                          ) : null}
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <select
                              aria-label="Move stage"
                              value={lead.stage}
                              onChange={(e) => void moveStage(lead, e.target.value as LeadStage)}
                              className="w-auto px-2 py-1 text-xs"
                            >
                              {LEAD_STAGES.map((s) => (
                                <option key={s.value} value={s.value}>{stageLabel(views.get(lead.id)!.category, s.value)}</option>
                              ))}
                            </select>
                            <Button variant="ghost" className="px-2 py-1 text-xs"
                              onClick={() => setOpenId(open ? null : lead.id)}>
                              {open ? 'Hide details' : ['grants', 'investors', 'jobs'].includes(views.get(lead.id)!.category) ? 'Details and proof' : 'Approach plan'}
                            </Button>
                          </div>
                          {open ? (
                            <div className="mt-3 space-y-3 text-xs">
                              {!['grants', 'investors', 'jobs'].includes(views.get(lead.id)!.category) ? (
                                <ApproachPlan lead={lead} evidence={ev}
                                  business={businesses.find((b) => b.id === lead.business_id) ?? businesses[0]}
                                  senderName={user?.email?.split('@')[0]} />
                              ) : (
                                <p className="rounded-lg bg-navy-950/60 p-2 text-mist-300">
                                  Use the apply or pitch button on the card.
                                </p>
                              )}
                              {reasons.length ? (
                                <div>
                                  <p className="font-semibold text-mist-200">Why this score</p>
                                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-mist-400">
                                    {reasons.map((r) => <li key={r}>{plainProof(r)}</li>)}
                                  </ul>
                                </div>
                              ) : null}
                              {ev.map((e) => (
                                <div key={e.id} className="rounded-lg bg-navy-950/60 p-2">
                                  <RichText text={plainProof(e.quote)} className="text-mist-300" />
                                  <p className="mt-1 text-mist-500">
                                    {SOURCES.find((s) => s.key === e.source_key)?.label ?? ({brave:'Brave Search',exa:'Exa',reddit:'Reddit'} as Record<string,string>)[e.source_key] ?? e.source_key}
                                    {' · '}
                                    {dateLabel(e.published_at)}
                                    {e.signal_type ? ` · ${plainLabel(e.signal_type)}` : ''}
                                  </p>
                                  <a href={e.url} target="_blank" rel="noreferrer"
                                    className="mt-1 block break-all text-teal-glow hover:underline">
                                    {e.url}
                                  </a>
                                </div>
                              ))}
                              {lead.metadata?.enrichment ? (
                                <p className="text-mist-400">
                                  From their public page: {cleanInline(String((lead.metadata.enrichment as {description?: string}).description ?? '')) || 'no description stated'}
                                </p>
                              ) : null}
                              <p className="text-mist-500">
                                Links open in a new tab.
                              </p>
                              {!['grants', 'investors', 'jobs'].includes(views.get(lead.id)!.category) ? (
                              <div className="rounded-lg border border-teal-900 p-2">
                                <p className="font-semibold text-mist-200">Record a sale or new user</p>
                                <div className="mt-2 flex flex-wrap items-end gap-2">
                                  <label>Type
                                    <select className="block w-auto px-2 py-1"
                                      value={(conv[lead.id]?.type) ?? leadConversion(lead)?.type ?? 'user'}
                                      onChange={(e) => setConv({ ...conv, [lead.id]: { type: e.target.value as 'user' | 'company', value: conv[lead.id]?.value ?? String(leadConversion(lead)?.value ?? 0), currency: conv[lead.id]?.currency ?? leadConversion(lead)?.currency ?? 'USD' } })}>
                                      <option value="user">Individual user</option>
                                      <option value="company">Company</option>
                                    </select></label>
                                  <label>Value
                                    <input type="number" min={0} className="block w-24 px-2 py-1"
                                      value={conv[lead.id]?.value ?? String(leadConversion(lead)?.value ?? 0)}
                                      onChange={(e) => setConv({ ...conv, [lead.id]: { type: conv[lead.id]?.type ?? leadConversion(lead)?.type ?? 'user', value: e.target.value, currency: conv[lead.id]?.currency ?? leadConversion(lead)?.currency ?? 'USD' } })} /></label>
                                  <label>Currency
                                    <input className="block w-16 px-2 py-1"
                                      value={conv[lead.id]?.currency ?? leadConversion(lead)?.currency ?? 'USD'}
                                      onChange={(e) => setConv({ ...conv, [lead.id]: { type: conv[lead.id]?.type ?? leadConversion(lead)?.type ?? 'user', value: conv[lead.id]?.value ?? String(leadConversion(lead)?.value ?? 0), currency: e.target.value } })} /></label>
                                  <Button className="px-2 py-1 text-xs" onClick={() => void recordConversion(lead)}>
                                    Save
                                  </Button>
                                </div>
                              </div>
                              ) : null}
                              <div className="flex flex-wrap gap-2">
                                <Button variant="ghost" className="px-2 py-1 text-xs"
                                  onClick={() => void feedback(lead, 'interested')}>Relevant</Button>
                                <Button variant="ghost" className="px-2 py-1 text-xs"
                                  onClick={() => void feedback(lead, 'not_interested')}>Not relevant</Button>
                                <Button variant="ghost" className="px-2 py-1 text-xs"
                                  onClick={() => void feedback(lead, 'wrong_audience')}>Wrong audience</Button>
                                {!['grants', 'investors', 'jobs'].includes(views.get(lead.id)!.category) ? (<>
                                <Button variant="danger" className="px-2 py-1 text-xs"
                                  onClick={() => void doNotContact(lead)}>Do not contact</Button>
                                <Button variant="ghost" className="px-2 py-1 text-xs"
                                  onClick={() => void enrich(lead)}>Read their public page</Button>
                                </>) : null}
                                <Button variant="danger" className="px-2 py-1 text-xs"
                                  onClick={() => void deleteLead(lead)}>Delete lead</Button>
                              </div>
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
      {visibleSorted.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-mist-300" role="status">Showing {rendered.length} of {visibleSorted.length} matching leads.</p>
          {rendered.length < visibleSorted.length ? (
            <Button variant="ghost" onClick={() => setShowCount((n) => n + 30)}>
              Show more ({visibleSorted.length - rendered.length} more)
            </Button>
          ) : null}
          {showCount > 30 ? (
            <Button variant="ghost" onClick={() => setShowCount(30)}>Show fewer</Button>
          ) : null}
        </div>
      ) : null}
      {leads.length === 0 && !loading ? (
        <Link to="/searches" className="inline-block text-sm font-semibold text-teal-glow hover:underline">
          Find people →
        </Link>
      ) : null}
    </div>
  );
}
