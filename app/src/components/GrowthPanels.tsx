import { useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspace } from '../context/WorkspaceContext';
import { requireSupabase } from '../lib/supabase';
import { friendlyError } from '../lib/friendlyError';
import { formatDate , plainSearchName } from '../lib/format';
import { Link } from 'react-router-dom';
import { Button, Card, Field } from './ui';
import { DIRECTORY_CATEGORIES, directoryMatches } from '../lib/directories';
import { deepGrantQueries, grantAnswerHelp, GRANT_SOURCES } from '../lib/grantHelp';
import { splitNigeriaSearches } from '../lib/grantCountries';
import { plural } from '../lib/format';
import { evolveScore, evolveSuggestions, type EvolveInput } from '../lib/evolve';
import { useSyncedState } from '../lib/useSyncedState';
import { runSearchHref } from '../lib/searchRun';
import { JOURNALIST_GRANT_CARDS, JOURNALIST_GRANT_WARNING } from '../lib/journalistGrants';
import { BESTIECONNECT_OFFER_AREAS, BESTIECONNECT_POSITIONING, BESTIECONNECT_RECRUITMENT_SEARCHES, MINI_MERCOR_CARDS, MINI_MERCOR_SEARCHES, MINI_MERCOR_WARNING, miniMercorDraft, filterMiniMercor, miniMercorSize, miniMercorEmail, MINI_MERCOR_DAILY_SEARCHES, type MiniMercorCard, type MiniMercorFilter } from '../lib/miniMercor';

function useProfilePrefill(setTopic: (fn: (v: string) => string) => void, setCountry?: (fn: (v: string) => string) => void) {
  const { businesses } = useWorkspace();
  const biz = businesses[0];
  useEffect(() => {
    const topic = biz?.description?.split(/[.!?]/)[0].slice(0, 80) || biz?.keywords?.slice(0, 3).join(' ') || '';
    if (topic) setTopic((v) => v || topic);
    const country = biz?.icp?.geographies?.split(/[,;/]/)[0].trim();
    if (country && setCountry) setCountry((v) => v || country);
  }, [biz?.id]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function DirectoriesPanel() {
  const [topic, setTopic] = useState('');
  useProfilePrefill(setTopic);
  const [cat, setCat] = useState('All');
  const rows = useMemo(() => directoryMatches(topic, cat), [topic, cat]);
  return (
    <Card>
      <h2 className="font-semibold">Search everywhere</h2>
      <p className="mt-1 text-sm text-mist-300">Every normal search already checks all of these: Wellfound, YC, Fortune 500, Reddit, X, Facebook and all social media, universities, all countries and embassies, directories, job and company pages and the whole web. Public pages only. Or pick one place below and search only there.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Who or what are you looking for?"><input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. HR software companies Nigeria" /></Field>
        <Field label="Directory type">
          <select value={cat} onChange={(e) => setCat(e.target.value)}>
            {DIRECTORY_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </Field>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => (
          <div key={r.name} className="rounded-xl border border-navy-700 p-4">
            <p className="font-semibold">{r.name}</p>
            <p className="mt-1 text-xs text-mist-400">{r.category}</p>
            <p className="mt-1 text-sm text-mist-300">{r.bestFor}</p>
            <div className="mt-3 flex flex-wrap gap-3 text-sm font-semibold">
              <Link className="text-teal-glow hover:underline" to={`/searches?goal=${encodeURIComponent(r.query)}&mode=customers&autorun=1`}>Run search</Link>
              <a className="text-teal-glow hover:underline" href={r.url} target="_blank" rel="noreferrer">Open directory</a>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function DeepGrantsPanel() {
  const [topic, setTopic] = useState('');
  const [country, setCountry] = useState('');
  useProfilePrefill(setTopic, setCountry);
  const [cat, setCat] = useState('All categories');
  const [question, setQuestion] = useState('');
  const [facts, setFacts] = useState({ project: '', who: '', evidence: '', budget: '', timeline: '' });
  const [approved, setApproved] = useState(false);
  const [copied, setCopied] = useState(false);
  const allQueries = useMemo(() => deepGrantQueries(topic, country), [topic, country]);
  const nigeriaSplit = useMemo(() => /nigeria/i.test(country)
    ? splitNigeriaSearches(allQueries, (q) => `${q.group} ${q.label} ${q.query}`)
    : { shown: allQueries, hidden: [] as typeof allQueries }, [allQueries, country]);
  const queries = nigeriaSplit.shown;
  const help = useMemo(() => grantAnswerHelp(question, facts), [question, facts]);
  const groups = [...new Set(queries.map((q) => q.group))];
  const shown = cat === 'All categories' ? groups : groups.filter((g) => g === cat);
  return (
    <Card>
      <h2 className="font-semibold">Plenty grants — search everywhere, updated daily</h2>
      <p className="mt-1 text-sm text-mist-300">FundsforNGOs, grants by country, for individuals and organisations, hidden grants, university research grants, all directories, and bidding/tenders. Run one now, then save it as <strong>Daily</strong> on Find customers so fresh grants come every morning. Every result shows amount, deadline, eligible countries and who can apply — or “not stated”, never invented.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Your project / topic"><input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. staff wellbeing, AI safety, education" /></Field>
        <Field label="Country (blank = all countries)"><input value={country} onChange={(e) => setCountry(e.target.value)} placeholder="All countries" /></Field>
      </div>
      {nigeriaSplit.hidden.length ? <p className="mt-2 text-sm text-mist-300">{plural(nigeriaSplit.hidden.length, 'search suggestion')} for other regions or crypto {nigeriaSplit.hidden.length === 1 ? 'is' : 'are'} hidden in the Nigeria view.</p> : null}
      <h3 className="mt-6 font-semibold">Journalist, persecuted and new checked grants</h3>
      <p className="mt-1 text-sm text-mist-300">{JOURNALIST_GRANT_WARNING}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {JOURNALIST_GRANT_CARDS.map((g) => (
          <div key={g.name} className="rounded-xl border border-navy-700 p-4">
            <p className="font-semibold">{g.name}</p>
            <p className="mt-1 text-xs text-mist-400">{g.category} · Checked {g.checked}</p>
            <dl className="mt-2 space-y-1 text-sm text-mist-300">
              <div><dt className="inline font-semibold">Amount: </dt><dd className="inline">{g.amount}</dd></div>
              <div><dt className="inline font-semibold">Deadline: </dt><dd className="inline">{g.deadline}</dd></div>
              <div><dt className="inline font-semibold">Countries: </dt><dd className="inline">{g.countries}</dd></div>
              <div><dt className="inline font-semibold">Who can apply: </dt><dd className="inline">{g.whoCanApply}</dd></div>
              <div><dt className="inline font-semibold">Status: </dt><dd className="inline">{g.status}</dd></div>
              <div><dt className="inline font-semibold">Blocker: </dt><dd className="inline">{g.blocker}</dd></div>
            </dl>
            <a className="mt-2 inline-block text-sm font-semibold text-teal-glow hover:underline" href={g.applyUrl} target="_blank" rel="noreferrer">Open official route ↗</a>
          </div>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Grant categories">
        {['All categories', ...groups].map((g) => (
          <button key={g} type="button" onClick={() => setCat(g)}
            className={`rounded-full border px-3 py-1.5 text-sm ${cat === g ? 'border-teal-glow bg-teal-900 font-semibold' : 'border-navy-600 hover:bg-navy-700'}`}>
            {g}{g === 'All categories' ? ` (${queries.length})` : ` (${queries.filter((q) => q.group === g).length})`}
          </button>
        ))}
      </div>
      <div className="mt-4 space-y-4">
        {shown.map((g) => (
          <div key={g}>
            <h3 className="font-semibold">{g}</h3>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {queries.filter((q) => q.group === g).map((q) => (
                <div key={q.label} className="rounded-xl border border-navy-700 p-4">
                  <p className="font-semibold">{q.label}</p>
                  <p className="mt-1 break-words text-sm text-mist-300">{plainSearchName(q.query)}</p>
                  <Link className="mt-2 inline-block text-sm font-semibold text-teal-glow hover:underline" to={runSearchHref(q.query, q.mode)}>Run search now →</Link>
                  <p className="mt-1 text-xs text-mist-400">Results land under {q.mode === 'investors' ? 'Investors' : 'Grants'} on Leads, with eligibility shown.</p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <h3 className="mt-6 font-semibold">Open grant and bidding directories directly</h3>
      <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {GRANT_SOURCES.map((r) => (
          <div key={r.name} className="rounded-xl border border-navy-700 p-4">
            <p className="font-semibold">{r.name}</p>
            <p className="mt-1 text-xs text-mist-400">{r.category}</p>
            <p className="mt-1 text-sm text-mist-300">{r.bestFor}</p>
            <a className="mt-2 inline-block text-sm font-semibold text-teal-glow hover:underline" href={r.url} target="_blank" rel="noreferrer">Open official site ↗</a>
          </div>
        ))}
      </div>
      <h3 className="mt-6 font-semibold">Help answer a grant question</h3>
      <p className="mt-1 text-sm text-mist-300">Paste the question and your true facts. Nothing is invented.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Grant question"><input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Describe your project and its impact" /></Field>
        <Field label="What your project does"><input value={facts.project} onChange={(e) => setFacts({ ...facts, project: e.target.value })} /></Field>
        <Field label="Who it helps"><input value={facts.who} onChange={(e) => setFacts({ ...facts, who: e.target.value })} /></Field>
        <Field label="Real evidence (users, results, links)"><input value={facts.evidence} onChange={(e) => setFacts({ ...facts, evidence: e.target.value })} /></Field>
        <Field label="How the money will be used"><input value={facts.budget} onChange={(e) => setFacts({ ...facts, budget: e.target.value })} /></Field>
        <Field label="Timeline"><input value={facts.timeline} onChange={(e) => setFacts({ ...facts, timeline: e.target.value })} /></Field>
      </div>
      <pre className="mt-4 whitespace-pre-wrap rounded-xl bg-navy-800 p-4 text-sm text-mist-200">{help.draft}</pre>
      <p className="mt-2 text-sm text-mist-300">{help.note}</p>
      <label className="check-row mt-3"><input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} /> I checked every fact is true and I approve this answer</label>
      <Button className="mt-3" disabled={!approved || !help.ready} onClick={() => { void navigator.clipboard?.writeText(help.draft); setCopied(true); }}>
        {copied ? 'Copied ✓' : 'Copy approved answer'}
      </Button>
    </Card>
  );
}

export function EvolvePanel({ input }: { input: EvolveInput }) {
  const suggestions = useMemo(() => evolveSuggestions(input), [input]);
  const score = evolveScore(input);
  const [approved, setApproved, status] = useSyncedState<string[]>('la-evolve-approved', 'evolveApproved', []);
  const [done, setDone] = useSyncedState<string[]>('la-evolve-done', 'evolveDone', []);
  const toggle = (list: string[], set: (v: string[]) => void, id: string) =>
    set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  return (
    <Card>
      <h2 className="font-semibold">Learning from your results</h2>
      <p className="mt-1 text-sm text-mist-300">Growth score {score.score}/100 — {score.label}. Nothing changes until you approve it. {status}.</p>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {suggestions.map((s) => (
          <div key={s.id} className="rounded-xl border border-navy-700 p-4">
            <p className="font-semibold">{s.title}</p>
            <p className="mt-1 text-sm text-mist-300">{s.why}</p>
            <p className="mt-1 text-sm">{s.action}</p>
            <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" className="w-auto" checked={approved.includes(s.id)} onChange={() => toggle(approved, setApproved, s.id)} /> Approve</label>
              <label className="flex items-center gap-2"><input type="checkbox" className="w-auto" checked={done.includes(s.id)} onChange={() => toggle(done, setDone, s.id)} /> Done</label>
              <Link className="font-semibold text-teal-glow hover:underline" to={s.href}>Open</Link>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

import { INDUSTRIES, NEXT_RANKED, industryPack } from '../lib/industries';
export function IndustryPacksPanel() {
  const [copiedPitch, setCopiedPitch] = useState('');
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const pack = useMemo(() => name ? industryPack(name, topic) : null, [name, topic]);
  const section = (title: string, rows: { label: string; query: string }[], mode = 'customers') => (
    <div>
      <h3 className="font-semibold">{title}</h3>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {rows.map((r) => (
          <div key={r.label} className="rounded-xl border border-navy-700 p-4">
            <p className="font-semibold">{r.label}</p>
            <p className="mt-1 break-words text-sm text-mist-300">{plainSearchName(r.query)}</p>
            <Link className="mt-2 inline-block text-sm font-semibold text-teal-glow hover:underline" to={`/searches?goal=${encodeURIComponent(r.query)}&mode=${mode}&autorun=1`}>Run search</Link>
          </div>
        ))}
      </div>
    </div>
  );
  return (
    <Card>
      <h2 className="font-semibold">Industry packs</h2>
      <p className="mt-1 text-sm text-mist-300">Ready searches, grants, jobs and pitch angles for your industry.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Industry">
          <select value={name} onChange={(e) => setName(e.target.value)}>
            <option value="">Choose your industry…</option>
            {INDUSTRIES.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
          </select>
        </Field>
        <Field label="Your offer / topic (optional)"><input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={pack?.industry.keywords ?? 'Your offer'} /></Field>
      </div>
{!pack ? <p className="mt-3 text-sm text-mist-300">Pick your industry above — searches appear for that industry only, nothing is pre-filled from another industry.</p> : <>
      <p className="mt-3 text-sm text-mist-300"><strong>Buyers:</strong> {pack.industry.buyers}. <strong>Pains:</strong> {pack.industry.pains.join(', ')}.</p>
      <div className="mt-5 space-y-6">
        {section(name === 'NGOs and Charities' ? 'NGO searches — grants, donors, volunteers, partnerships' : 'Sales searches', pack.searches, name === 'NGOs and Charities' ? 'ngos' : 'customers')}
        {section('Prediction signals to watch', pack.predictions, 'signals')}
        {section('Grants and funding sources', pack.grants, name === 'NGOs and Charities' ? 'ngo_grants' : 'grants')}
        {section('Jobs and volunteers', pack.jobs, name === 'NGOs and Charities' ? 'ngo_volunteers' : 'jobs')}
        {section('Directories', pack.directories, 'partners')}
        <div>
          <h3 className="font-semibold">Pitch angles for this industry</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {pack.templates.map((t) => (
              <div key={t.title} className="rounded-xl bg-navy-800 p-4">
                <p className="font-semibold">{t.title}</p>
                <p className="mt-1 text-sm text-mist-200">{t.body}</p>
                <Button className="mt-3" variant="ghost" onClick={() => { void navigator.clipboard?.writeText(t.body); setCopiedPitch(t.title); }}>{copiedPitch === t.title ? 'Copied ✓' : 'Copy'}</Button>
              </div>
            ))}
          </div>
        </div>
        <details className="rounded-xl border border-navy-700 p-4">
          <summary className="font-semibold">What should be added next (ranked)</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-mist-300">
            {NEXT_RANKED.map((n) => <li key={n}>{n}</li>)}
          </ol>
        </details>
      </div></>}
    </Card>
  );
}

import { worldPack } from '../lib/worldPacks';
export function WorldPacksPanel() {
  const [topic, setTopic] = useState('');
  const [country, setCountry] = useState('');
  useProfilePrefill(setTopic, setCountry);
  const rows = useMemo(() => worldPack(topic, country), [topic, country]);
  const groups = [...new Set(rows.map((r) => r.group))];
  return (
    <Card>
      <h2 className="font-semibold">Scholarships and embassy grants</h2>
      <p className="mt-1 text-sm text-mist-300">Official pages only. Never pay for a guaranteed grant.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Topic / course / project"><input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. masters public health" /></Field>
        <Field label="Your country (blank = all countries)"><input value={country} onChange={(e) => setCountry(e.target.value)} placeholder="All countries" /></Field>
      </div>
      <div className="mt-5 space-y-6">
        {groups.map((g) => (
          <div key={g}>
            <h3 className="font-semibold">{g}</h3>
            <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {rows.filter((r) => r.group === g).map((r) => (
                <div key={r.label} className="rounded-xl border border-navy-700 p-4">
                  <p className="font-semibold">{r.label}</p>
                  <p className="mt-1 break-words text-sm text-mist-300">{plainSearchName(r.query)}</p>
                  <div className="mt-2 flex flex-wrap gap-3 text-sm font-semibold">
                    <Link className="text-teal-glow hover:underline" to={`/searches?goal=${encodeURIComponent(r.query)}&autorun=1`}>Run search</Link>
                    {r.url ? <a className="text-teal-glow hover:underline" href={r.url} target="_blank" rel="noreferrer">Official page</a> : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

import { buildDailyUpdate, DAILY_UPDATE_HONESTY } from '../lib/dailyUpdate';
import type { Signal } from '../lib/predictions';
import type { Lead } from '../lib/types';
export function DailyUpdatePanel({ leads, signals, dueSearches, closingSoon, predictionLastRefresh }: {
  leads: Lead[]; signals: Signal[]; dueSearches: number; closingSoon: number; predictionLastRefresh: string;
}) {
  const [lastChecked, setLastChecked, status] = useSyncedState<string>('la-daily-checked', 'dailyChecked', '');
  const update = buildDailyUpdate({ leads, signals, dueSearches, closingSoon, lastChecked, predictionLastRefresh });
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">Daily update — {formatDate(update.today)}</h2>
          <p className="mt-1 text-sm text-mist-300">{update.headline}</p>
          <p className="mt-1 text-xs text-mist-400">Last checked: {lastChecked ? formatDate(lastChecked) : 'not yet'} · {status}</p>
        </div>
        <Button variant="ghost" onClick={() => setLastChecked(update.today)}>
          {lastChecked === update.today ? 'Checked today ✓' : 'Mark checked today'}
        </Button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {update.areas.map((a) => (
          <div key={a.name} className="rounded-xl border border-navy-700 p-4">
            <p className="font-semibold">{a.name}</p>
            <p className="mt-1 text-sm text-mist-300">{a.status}</p>
            <Link className="mt-2 inline-block text-sm font-semibold text-teal-glow hover:underline" to={a.href}>Open</Link>
          </div>
        ))}
      </div>
      <p className="mt-4 text-sm text-amber-300">{DAILY_UPDATE_HONESTY}</p>
    </Card>
  );
}

export function MiniMercorPanel() {
  const { current } = useWorkspace();
  const [kind, setKind] = useState<MiniMercorFilter>('All');
  const [selected, setSelected] = useState<MiniMercorCard>(MINI_MERCOR_CARDS[0]);
  const [to, setTo] = useState(miniMercorEmail(MINI_MERCOR_CARDS[0]));
  const [subject, setSubject] = useState(`African voice data pilot for ${MINI_MERCOR_CARDS[0].name}`);
  const [body, setBody] = useState(miniMercorDraft(MINI_MERCOR_CARDS[0].name).replace(/^Subject:.*\n\n/, ''));
  const [approved, setApproved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState('');
  const draftRef = useRef<HTMLDivElement | null>(null);
  const rows = filterMiniMercor(MINI_MERCOR_CARDS, kind);
  const draft = `Subject: ${subject}\n\n${body}`;
  function openDraft(c: MiniMercorCard) {
    setSelected(c); setTo(miniMercorEmail(c));
    setSubject(`African voice data pilot for ${c.name}`);
    setBody(miniMercorDraft(c.name).replace(/^Subject:.*\n\n/, ''));
    setApproved(false); setCopied(false);
    setResult(miniMercorEmail(c) ? `Draft open for ${c.name}. Check the exact contact and words, tick approve, then Send email.` : `Draft open for ${c.name}. Public email not stated, so Send email is off. Use the contact route shown or copy the draft.`);
    requestAnimationFrame(() => draftRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }
  async function sendEmail() {
    if (!approved || sending) return;
    if (!to) { setResult('Not sent: public email not stated for this company.'); return; }
    if (!current) { setResult('Not sent: open a workspace first.'); return; }
    setSending(true); setResult(`Sending from ufuoma@bestieconnect.com to ${to}…`);
    try {
      const db = requireSupabase();
      const key = `ai-data:${selected.name.toLowerCase()}`;
      const { data: existing } = await db.from('leads').select('id,metadata').eq('workspace_id', current.id).eq('dedup_key', key).is('deleted_at', null).limit(1);
      let leadId = existing?.[0]?.id as string | undefined;
      const metadata = { ...(existing?.[0]?.metadata ?? {}), ai_data: true, contact: selected.contact, enrichment: { emails: [to] } };
      if (!leadId) {
        const { data: lead, error } = await db.from('leads').insert({ workspace_id: current.id, kind: 'organisation', classification: 'partner', name: selected.name, website_url: selected.url || null, dedup_key: key, country: selected.country ?? null, stage: 'new', source_keys: ['ai-data'], contact_routes: [{ kind: 'email', value: to }], metadata }).select('id').single();
        if (error || !lead) throw error ?? new Error('Could not save company.');
        leadId = lead.id;
      } else {
        await db.from('leads').update({ metadata, contact_routes: [{ kind: 'email', value: to }] }).eq('id', leadId).eq('workspace_id', current.id);
      }
      await db.from('evidence').upsert({ workspace_id: current.id, lead_id: leadId, source_key: 'ai-data', url: selected.url || 'https://lead-agent.pages.dev/ai-data', quote: `Published contact for ${selected.name}: ${to}. ${selected.evidence}`.slice(0, 500), signal_type: 'partner' }, { onConflict: 'lead_id,url', ignoreDuplicates: false });
      const { data: draftRow, error: draftErr } = await db.from('outreach_drafts').insert({ workspace_id: current.id, lead_id: leadId, channel: 'email', subject, body: body.trim(), status: 'approved', created_by: 'user' }).select('id').single();
      if (draftErr || !draftRow) throw draftErr ?? new Error('Could not save approved draft.');
      const { data, error } = await db.functions.invoke('send-email', { body: { action: 'send', workspaceId: current.id, draftId: draftRow.id, to } });
      if (error) { const ctx = (error as { context?: Response }).context; const detail = ctx ? await ctx.clone().json().catch(() => null) : null; throw new Error(detail?.error ?? error.message); }
      if (data?.error) throw new Error(String(data.error));
      await db.from('leads').update({ stage: 'sent' }).eq('id', leadId).eq('workspace_id', current.id);
      setApproved(false); setResult(`Sent ✓ from ${data?.fromEmail ?? 'ufuoma@bestieconnect.com'} to ${to}.`);
    } catch (e) { setResult(`Not sent: ${friendlyError(e)}`); }
    finally { setSending(false); }
  }
  return (
    <Card className="border-teal-900">
      <h2 className="font-semibold text-teal-glow">AI data</h2>
      <p className="mt-1 text-sm text-mist-300">Latest small, middle and big companies in Europe and America, plus foreign/global companies needing African data, experts, support, localization or research. Find newly launched or funded voice and AI companies, data partners and contributor routes that may need African voice, speech, annotation or evaluation data. Checked 2 Jan 2027.</p>
      <p className="mt-2 text-sm text-mist-200">{BESTIECONNECT_POSITIONING}</p>
      <div className="mt-3 flex flex-wrap gap-2">{BESTIECONNECT_OFFER_AREAS.map((area) => <span key={area} className="rounded-full border border-teal-800 px-3 py-1 text-xs font-semibold text-teal-glow">{area}</span>)}</div>
      <p className="mt-2 text-sm text-amber-200">{MINI_MERCOR_WARNING}</p>
      <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="AI data company type">
        {(['All', 'Europe', 'America', 'Small', 'Middle', 'Big', 'Newest', 'Voice', 'African', 'Foreign', 'Customer support', 'Localization', 'Research', 'Experts', 'Annotation', 'Evaluation', 'Contact route', 'Buyer', 'Data partner', 'Contributor route'] as const).map((k) => (
          <Button key={k} variant={kind === k ? 'primary' : 'ghost'} onClick={() => setKind(k)}>{k}</Button>
        ))}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((c) => (
          <article key={c.name} className="rounded-xl border border-navy-700 p-4">
            <p className="font-semibold">{c.name}</p>
            <p className="mt-1 text-xs text-teal-glow">{c.kind} · {miniMercorSize(c)} · {c.region ?? 'Region not stated'} · {c.country ?? 'Country not stated'} · {c.dataType ?? 'Data type not stated'} · Checked {c.checked}</p>
            <p className="mt-2 text-sm text-mist-300"><strong>Evidence:</strong> {c.evidence}</p>
            <p className="mt-2 text-sm text-mist-300"><strong>Data needed:</strong> {c.dataNeeded}</p>
            <p className="mt-2 text-sm text-mist-300"><strong>Why fit:</strong> {c.whyFit}</p>
            <p className="mt-2 text-sm text-mist-300"><strong>Contact:</strong> {c.contact}</p>
            <p className="mt-2 text-sm text-mist-300"><strong>Status:</strong> {c.status}</p>
            <div className="mt-3 flex flex-wrap gap-3 text-sm font-semibold">
              <button type="button" className="min-h-11 rounded-full border border-teal-700 px-4 font-semibold text-teal-glow hover:underline" onClick={() => openDraft(c)}>Open draft</button>
              {c.url ? <a className="inline-flex min-h-11 items-center text-teal-glow hover:underline" href={c.url} target="_blank" rel="noreferrer">Open company</a> : null}
            </div>
          </article>
        ))}
      </div>
      <h3 className="mt-6 font-semibold">Ready searches</h3>
      <div className="mt-3 flex flex-wrap gap-2">
        {MINI_MERCOR_SEARCHES.map((q) => (
          <Link key={q.label} className="inline-flex min-h-11 items-center rounded-full border border-teal-700 px-4 py-2 text-sm font-semibold text-teal-glow hover:underline" to={`/searches?goal=${encodeURIComponent(q.query)}&mode=partners&autorun=1`}>{q.label}</Link>
        ))}
      </div>
      <h3 className="mt-6 font-semibold">Daily update searches</h3>
      <p className="mt-1 text-sm text-mist-300">Run these daily, save the good ones as Daily searches, and only pitch when evidence and contact route are clear.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {MINI_MERCOR_DAILY_SEARCHES.map((q) => (
          <Link key={q.label} className="inline-flex min-h-11 items-center rounded-full border border-teal-700 px-4 py-2 text-sm font-semibold text-teal-glow hover:underline" to={`/searches?goal=${encodeURIComponent(q.query)}&mode=partners&autorun=1`}>{q.label}</Link>
        ))}
      </div>
      <h3 className="mt-6 font-semibold">Recruitment and company-buyer searches</h3>
      <div className="mt-3 flex flex-wrap gap-2">
        {BESTIECONNECT_RECRUITMENT_SEARCHES.map((q) => (
          <Link key={q.label} className="inline-flex min-h-11 items-center rounded-full border border-teal-700 px-4 py-2 text-sm font-semibold text-teal-glow hover:underline" to={`/searches?goal=${encodeURIComponent(q.query)}&mode=partners&autorun=1`}>{q.label}</Link>
        ))}
      </div>
      <div ref={draftRef} className="mt-6 scroll-mt-24 rounded-2xl border border-teal-800 bg-navy-950/50 p-4">
      <h3 className="font-semibold">Email draft — {selected.name}</h3>
      <p className="mt-1 text-sm text-mist-300">From: ufuoma@bestieconnect.com (connected Spacemail mailbox). Contact route: {selected.contact}. {to ? 'Public email verified from the card.' : 'Public email not stated — Send email stays off.'}</p>
      <Field label="Send to"><input value={to} placeholder="Public email not stated" onChange={(e) => { setTo(e.target.value.trim()); setApproved(false); }} /></Field>
      <Field label="Subject"><input value={subject} onChange={(e) => { setSubject(e.target.value); setApproved(false); }} /></Field>
      <Field label="Email"><textarea className="min-h-56 w-full" value={body} onChange={(e) => { setBody(e.target.value); setApproved(false); }} aria-label="AI data outreach draft" /></Field>
      <label className="mt-3 flex min-h-11 items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} /> I approve this exact email to {to || 'the contact shown'}. Nothing sends itself.</label>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button disabled={!approved || !to || sending} onClick={() => void sendEmail()}>{sending ? 'Sending…' : 'Send email'}</Button>
        <Button variant="ghost" disabled={!approved} onClick={() => { void navigator.clipboard.writeText(draft).then(() => setCopied(true)).catch(() => setResult('Copy failed. Select the draft text and copy it.')); }}>Copy approved draft</Button>
      </div>
      {result ? <p className="mt-2 text-sm text-teal-glow" role="status">{result}</p> : null}
      {copied ? <p className="mt-2 text-sm text-teal-glow" role="status">Draft copied.</p> : null}
      </div>
    </Card>
  );
}
