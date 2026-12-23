import RichText from '../components/RichText';
import ApproachPlan from '../components/ApproachPlan';
import { cleanInline } from '../lib/markdown';
import { enrichFromPage, predictLead } from '../lib/insights';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, EmptyState, ErrorNote, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { RECENCY_OPTIONS, SOURCES, dateLabel, recencyCutoff, type RecencyWindow } from '../lib/discovery';
import { requireSupabase } from '../lib/supabase';
import { LEAD_STAGES, type Evidence, type Lead, type LeadStage } from '../lib/types';
import { leadConversion } from '../lib/growth';
import { applyApprovedWeights } from '../lib/partials';
import {
  LEAD_EXPORT_COLUMNS, downloadText, exportFilename, leadExportRows, toCsv, type DncRow,
} from '../lib/s4';

interface Breakdown { reasons?: string[] }

export default function LeadsPage() {
  const { current, businesses } = useWorkspace();
  const { user } = useAuth();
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
  const [conv, setConv] = useState<Record<string, { type: 'user' | 'company'; value: string; currency: string }>>({});

  const load = useCallback(async () => {
    if (!current) return;
    setLoading(true);
    const db = requireSupabase();
    const { data, error: qErr } = await db
      .from('leads').select('*')
      .eq('workspace_id', current.id)
      .is('deleted_at', null)
      .order('score', { ascending: false, nullsFirst: false })
      .limit(200);
    if (qErr) {
      setError(qErr.message);
      setLoading(false);
      return;
    }
    const list = (data ?? []) as Lead[];
    setLeads(list);
    const { data: dncRows } = await db.from('do_not_contact')
      .select('match_type, value').eq('workspace_id', current.id);
    setDnc((dncRows ?? []) as DncRow[]);
    if (list.length) {
      const { data: ev } = await db
        .from('evidence').select('*')
        .eq('workspace_id', current.id)
        .in('lead_id', list.map((l) => l.id))
        .order('published_at', { ascending: false, nullsFirst: false });
      const grouped: Record<string, Evidence[]> = {};
      for (const row of (ev ?? []) as Evidence[]) {
        (grouped[row.lead_id] ??= []).push(row);
      }
      setEvidence(grouped);
    }
    setLoading(false);
  }, [current]);

  useEffect(() => { void load(); }, [load]);
  if (!current) return null;

  async function moveStage(lead: Lead, stage: LeadStage) {
    setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, stage } : l)));
    const { error: upErr } = await requireSupabase()
      .from('leads').update({ stage }).eq('id', lead.id);
    if (upErr) {
      setError(upErr.message);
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
    if (upErr) { setError(upErr.message); return; }
    setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, metadata, stage: 'customer' } : l)));
    setNotice(`Recorded ${cleanInline(lead.name)} as a ${c.type} worth ${metadata.conversion.value} ${metadata.conversion.currency}. It now counts toward your Growth target and source ROI.`);
  }

  async function enrich(lead: Lead) {
    if (!lead.website_url) { setNotice('No public page URL on this lead to enrich from.'); return; }
    setNotice(`Reading public page for ${cleanInline(lead.name)}…`);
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
      if (!text) throw new Error('page could not be read from the browser');
      const found = enrichFromPage(text);
      const metadata = { ...(lead.metadata ?? {}), enrichment: { ...found, at: new Date().toISOString() } };
      const { error: upErr } = await requireSupabase().from('leads')
        .update({ metadata }).eq('id', lead.id);
      if (upErr) throw upErr;
      setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, metadata } : l)));
      setNotice(`Enriched from its public page: ${found.description || found.title || 'no description stated'}${found.emails.length ? ` · public email(s): ${found.emails.join(', ')}` : ' · no public email stated (none guessed)'}.`);
    } catch (e) {
      setNotice(`Enrichment failed: ${e instanceof Error ? e.message : 'could not read page'}. Nothing was guessed or saved.`);
    }
  }

  async function deleteLead(lead: Lead) {
    if (!window.confirm(`Delete “${cleanInline(lead.name)}” from your leads? This removes it from Leads and Sales pipeline.`)) return;
    const { error: delErr } = await requireSupabase().from('leads')
      .update({ deleted_at: new Date().toISOString() }).eq('id', lead.id);
    if (delErr) { setError('Could not delete that lead. Please try again.'); return; }
    setLeads((prev) => prev.filter((l) => l.id !== lead.id));
    setNotice(`Deleted “${cleanInline(lead.name)}”.`);
  }

  async function feedback(lead: Lead, label: 'interested' | 'not_interested' | 'wrong_audience') {
    if (!current || !user) return;
    const { error: fbErr } = await requireSupabase().from('feedback').insert({
      workspace_id: current.id, lead_id: lead.id, user_id: user.id, label,
    });
    setNotice(fbErr ? fbErr.message : `Marked “${lead.name}” as ${label.replaceAll('_', ' ')}.`);
  }

  async function doNotContact(lead: Lead) {
    if (!current) return;
    const { error: dncErr } = await requireSupabase().from('do_not_contact').upsert(
      { workspace_id: current.id, match_type: 'name', value: lead.name, reason: 'Added from leads board' },
      { onConflict: 'workspace_id,match_type,value', ignoreDuplicates: true },
    );
    setNotice(
      dncErr
        ? dncErr.message
        : `“${lead.name}” added to do-not-contact. Future runs will skip this name.`,
    );
  }

  function exportLeads(format: 'csv' | 'json' | 'xls') {
    const rows = leadExportRows(visible, evidence, dnc);
    if (format === 'csv') {
      downloadText(exportFilename('leads', 'csv'), toCsv(rows, LEAD_EXPORT_COLUMNS), 'text/csv');
    } else if (format === 'xls') {
      downloadText(exportFilename('leads', 'xls'), toCsv(rows, LEAD_EXPORT_COLUMNS), 'application/vnd.ms-excel');
    } else {
      downloadText(exportFilename('leads', 'json'),
        JSON.stringify({ exported_at: new Date().toISOString(), workspace: current?.name, leads: rows }, null, 2),
        'application/json');
    }
    setNotice(`Exported ${rows.length} leads as ${format.toUpperCase()} (includes evidence links and do-not-contact flag).`);
  }

  const newestEvidence = (l: Lead) =>
    (evidence[l.id] ?? []).reduce<string | null>(
      (acc, e) => (e.published_at && (!acc || e.published_at > acc) ? e.published_at : acc),
      (l.metadata?.published_at as string | undefined) ?? null,
    );
  const cutoff = recencyCutoff(dateFilter);
  const visible = leads
    .filter(
      (l) =>
        (!query.trim() || cleanInline(l.name).toLowerCase().includes(query.trim().toLowerCase())) &&
        (l.score ?? 0) >= minScore &&
        (!sourceFilter || l.source_keys.includes(sourceFilter)) &&
        (!cutoff || !newestEvidence(l) || new Date(newestEvidence(l) as string) >= cutoff),
    )
    .sort((a, b) =>
      sortBy === 'newest'
        ? String(newestEvidence(b) ?? '').localeCompare(String(newestEvidence(a) ?? ''))
        : (b.score ?? 0) - (a.score ?? 0) ||
          String(newestEvidence(b) ?? '').localeCompare(String(newestEvidence(a) ?? '')),
    );

  return (
    <div className="space-y-4">
      <header>
        <h1>Leads</h1>
        <p className="mt-1 text-sm text-mist-300">
Real people and companies from your searches. Each one shows proof: what they said, the link, and the date. Nobody is contacted automatically.
        </p>
      </header>
      <ErrorNote message={error} />
      {notice ? (
        <p className="rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100">
          {cleanInline(notice ?? '')}
        </p>
      ) : null}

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
          Evidence date
          <select value={dateFilter} onChange={(e) => setDateFilter(e.target.value as RecencyWindow)} className="block">
            {RECENCY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{cleanInline(String(o.label ?? ''))}</option>)}
          </select>
        </label>
        <label className="text-sm">
          Sort
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'score' | 'newest')} className="block">
            <option value="score">Best score (newer first on ties)</option>
            <option value="newest">Newest evidence first</option>
          </select>
        </label>
        <p className="text-sm text-mist-400">{visible.length} of {leads.length} leads shown</p>
        <div className="flex gap-2">
          <Button variant="ghost" disabled={visible.length === 0} onClick={() => exportLeads('csv')}>Export CSV</Button>
          <Button variant="ghost" disabled={visible.length === 0} onClick={() => exportLeads('json')}>Export JSON</Button>
          <Button variant="ghost" disabled={visible.length === 0} onClick={() => exportLeads('xls')}>Export Excel</Button>
        </div>
      </div>
      <p className="pb-4 text-xs text-mist-400">Export stays on your device — nothing is sent anywhere.</p>
      </details>

      {loading ? (
        <Spinner label="Loading leads…" />
      ) : leads.length === 0 ? (
        <EmptyState
          title="No leads yet"
          body="Run a recommended search and real leads with proof will appear here."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {LEAD_STAGES.map((stage) => {
            const inStage = visible.filter((l) => l.stage === stage.value);
            return (
              <section key={stage.value} className="rounded-2xl border border-navy-700 bg-navy-900/50 p-3">
                <h2 className="mb-3 flex items-center justify-between px-1 text-sm font-semibold uppercase tracking-wide text-mist-300">
                  {cleanInline(String(stage.label ?? ''))}
                  <span className="rounded-full bg-navy-700 px-2 py-0.5 text-xs">{inStage.length}</span>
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
                        <li key={lead.id} className="rounded-xl border border-navy-700 bg-navy-900 p-3">
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-medium">{cleanInline(lead.name)}</p>
                            {lead.score !== null ? (
                              <span className="shrink-0 rounded-full bg-teal-950 px-2 py-0.5 text-xs font-semibold text-teal-glow">
{lead.score}/100{(() => { try { const w = JSON.parse(localStorage.getItem(`lead-agent:approved-weights:${current?.id}`) ?? 'null'); const adj = applyApprovedWeights(lead.score, w, true); return w && adj !== lead.score ? ` · learned ${adj}` : ''; } catch { return ''; } })()}
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-1 text-xs font-semibold text-teal-glow">
                            Proof: {dateLabel(newestEvidence(lead))}
                            {lead.metadata?.competitor_review ? ' · competitor complaint' : ''}
                            {leadConversion(lead) ? ` · converted ${leadConversion(lead)!.type} · ${leadConversion(lead)!.value} ${leadConversion(lead)!.currency}` : ''}
                          </p>
                          <p className="mt-1 text-xs capitalize text-mist-400">
                            {[lead.kind, lead.classification?.replaceAll('_', ' '),
                              lead.source_keys.map((k) => SOURCES.find((s) => s.key === k)?.label ?? ({brave:'Brave Search',exa:'Exa',reddit:'Reddit'} as Record<string,string>)[k] ?? k).join(', ')]
                              .filter(Boolean).join(' · ')}
                          </p>
                          {(() => { const pred = predictLead({ score: lead.score, evidenceCount: ev.length, sourceCount: lead.source_keys.length, lastSeenAt: lead.last_seen_at }); return (
                            <p className="mt-1 text-xs text-mist-400" title={pred.reason}>
                              Prediction: <strong className="text-mist-200">{cleanInline(String(pred.label ?? ''))}</strong> · confidence {pred.confidence} (not a guarantee)
                            </p> ); })()}
                          {ev[0] ? (
                            <blockquote className="mt-2 border-l-2 border-teal-800 pl-2 text-xs text-mist-300">
                              <RichText text={ev[0].quote} />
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
                                <option key={s.value} value={s.value}>{cleanInline(String(s.label ?? ''))}</option>
                              ))}
                            </select>
                            <Button variant="ghost" className="px-2 py-1 text-xs"
                              onClick={() => setOpenId(open ? null : lead.id)}>
                              {open ? 'Hide plan' : 'Approach plan'}
                            </Button>
                          </div>
                          {open ? (
                            <div className="mt-3 space-y-3 text-xs">
                              <ApproachPlan lead={lead} evidence={ev}
                                business={businesses.find((b) => b.id === lead.business_id) ?? businesses[0]}
                                senderName={user?.email?.split('@')[0]} />
                              {reasons.length ? (
                                <div>
                                  <p className="font-semibold text-mist-200">Why this score</p>
                                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-mist-400">
                                    {reasons.map((r) => <li key={r}>{cleanInline(r)}</li>)}
                                  </ul>
                                </div>
                              ) : null}
                              {ev.map((e) => (
                                <div key={e.id} className="rounded-lg bg-navy-950/60 p-2">
                                  <RichText text={e.quote} className="text-mist-300" />
                                  <p className="mt-1 text-mist-500">
                                    {SOURCES.find((s) => s.key === e.source_key)?.label ?? ({brave:'Brave Search',exa:'Exa',reddit:'Reddit'} as Record<string,string>)[e.source_key] ?? e.source_key}
                                    {' · '}
                                    {dateLabel(e.published_at)}
                                    {e.signal_type ? ` · ${e.signal_type}` : ''}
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
                                Links open in a new tab. If a source site (e.g. Hacker News)
                                rate-limits you, wait a minute and reload that page.
                              </p>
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
                              <div className="flex flex-wrap gap-2">
                                <Button variant="ghost" className="px-2 py-1 text-xs"
                                  onClick={() => void feedback(lead, 'interested')}>Relevant</Button>
                                <Button variant="ghost" className="px-2 py-1 text-xs"
                                  onClick={() => void feedback(lead, 'not_interested')}>Not relevant</Button>
                                <Button variant="ghost" className="px-2 py-1 text-xs"
                                  onClick={() => void feedback(lead, 'wrong_audience')}>Wrong audience</Button>
                                <Button variant="danger" className="px-2 py-1 text-xs"
                                  onClick={() => void doNotContact(lead)}>Do not contact</Button>
                                <Button variant="ghost" className="px-2 py-1 text-xs"
                                  onClick={() => void enrich(lead)}>Read their public page</Button>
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
      {leads.length === 0 && !loading ? (
        <Link to="/searches" className="inline-block text-sm font-semibold text-teal-glow hover:underline">
          Find people →
        </Link>
      ) : null}
    </div>
  );
}
