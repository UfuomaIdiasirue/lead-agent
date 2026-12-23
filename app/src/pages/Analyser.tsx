import RichText from '../components/RichText';
import { formatDate, formatDateTime } from '../lib/format';
import { cleanInline } from '../lib/markdown';
import { useCallback, useEffect, useState } from 'react';
import { Button, Card, EmptyState, ErrorNote, Field, Spinner } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  ANALYSER_EXPORT_COLUMNS, analyseGithub, analyseWebsite, analyserExportRows,
  type Check, type SiteReport,
} from '../lib/analyser';
import { errorMessage } from '../lib/errors';
import { buildAiVisibilityPlan } from '../lib/aiVisibility';
import { analyserShareSummary, shareHtml } from '../lib/shareReport';
import { downloadText, exportFilename, toCsv } from '../lib/s4';
import { requireSupabase } from '../lib/supabase';
import type { Business } from '../lib/types';

interface Saved { id: string; url: string; score: number | null; report: SiteReport; created_at: string }

const badge = (s: Check['status']) =>
  s === 'pass' ? 'bg-teal-900 text-teal-glow' : s === 'warn' ? 'bg-amber-950 text-amber-300'
  : s === 'fail' ? 'bg-red-950 text-red-300' : 'bg-navy-700 text-mist-300';

function CheckList({ checks }: { checks: Check[] }) {
  return (
    <ul className="space-y-2">
      {checks.map((c) => (
        <li key={c.id} className="rounded-lg border border-navy-700 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded px-2 py-0.5 text-xs font-semibold uppercase ${badge(c.status)}`}>{c.status}</span>
            <span className="font-semibold">{c.label}</span>
            <span className="text-xs text-mist-400">{c.category} · effort: {c.effort}</span>
          </div>
          <div className="mt-1 text-mist-300">Evidence: <RichText text={c.evidence} className="inline-block align-top" /></div>
          {c.status !== 'pass' && c.status !== 'unknown' ? <p className="mt-1">Fix: {cleanInline(c.fix)}</p> : null}
        </li>
      ))}
    </ul>
  );
}


function CopyBlock({ title, text }: { title: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-xl border border-navy-700 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">{title}</h4>
        <Button variant="ghost" onClick={() => { void navigator.clipboard?.writeText(text).then(() => setCopied(true)).catch(() => setCopied(false)); }}>
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <textarea readOnly value={text} rows={Math.min(10, Math.max(3, text.split('\n').length))}
        aria-label={title} className="mt-2 font-mono text-xs" onFocus={(e) => e.target.select()} />
    </div>
  );
}
function AiPlan({ report }: { report: SiteReport }) {
  const plan = buildAiVisibilityPlan(report);
  const list = (title: string, items: string[]) => (
    <div className="rounded-xl border border-navy-700 p-3">
      <h4 className="text-sm font-semibold">{title}</h4>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-mist-300">{items.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
  return (
    <Card>
      <h3 className="font-semibold">Improve your AI standings — action plan</h3>
      <p className="mt-1 text-sm text-mist-300">
        Plain steps to help AI answers understand and cite you correctly (GEO/AEO).
        Fill in every bracket with true facts before publishing. No ranking or citation is guaranteed.
      </p>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {list('Title suggestions (aligned to this page)', plan.titleSuggestions)}
        {list('Meta description suggestions', plan.metaSuggestions)}
        {list('Entity clarity: about, contact, one name everywhere', plan.entityChecklist)}
        {list('Citation-worthy content briefs', plan.contentBriefs)}
        {list('Comparison / alternative page outline', plan.comparisonOutline)}
        {list('Review and profile presence', plan.profileChecklist)}
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <CopyBlock title="llms.txt generator — save as /llms.txt" text={plan.llmsTxt} />
        <CopyBlock title="FAQ schema — only with visible FAQ" text={plan.faqSchema} />
        <CopyBlock title="Structured data (JSON-LD) snippet" text={plan.jsonLd} />
        <CopyBlock title="robots.txt — AI crawler check" text={plan.robotsTxt} />
      </div>
    </Card>
  );
}

function ReportView({ report, heading }: { report: SiteReport; heading: string }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{heading}</h2>
          <p className="text-sm text-mist-300 break-all">{report.url} · analysed {formatDateTime(report.analysedAt)}</p>
          <p className="mt-1 text-xs text-mist-400">{report.sourceNote}</p>
          {report.title ? <p className="mt-1 text-sm">Title ({report.title.length} chars): “{cleanInline(report.title)}”</p> : null}
          {report.metaDescription ? <p className="mt-1 text-sm text-mist-300">Meta description ({report.metaDescription.length} chars): “{cleanInline(report.metaDescription)}”</p> : null}
          {report.keywords.length ? <p className="text-sm text-mist-300">Top terms: {report.keywords.join(', ')}</p> : null}
        </div>
        <div className="text-center">
          <p className="text-4xl font-bold text-teal-glow">{report.score ?? '—'}</p>
          <p className="text-xs text-mist-400">checklist score /100<br />(unknowns excluded)</p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {report.categories.map((c) => (
          <Card key={c.category} className="p-4">
            <p className="text-sm font-semibold">{c.category}</p>
            <p className="mt-1 text-2xl font-bold">{c.score ?? '—'}<span className="text-sm text-mist-400">/100</span></p>
            <div className="mt-2 h-2 rounded bg-navy-700">
              <div className="h-2 rounded bg-teal-500" style={{ width: `${c.score ?? 0}%` }} />
            </div>
          </Card>
        ))}
      </div>
      {report.actions.length ? (
        <Card className="border-amber-800">
          <h3 className="font-semibold text-amber-300">Do these first (prioritised)</h3>
          <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">
            {report.actions.slice(0, 10).map((a) => (
              <li key={a.id}><strong>{a.label}</strong> ({a.effort}) — {a.fix}<br />
                <span className="text-mist-400">Evidence: {cleanInline(a.evidence)}</span></li>
            ))}
          </ol>
        </Card>
      ) : <Card className="border-teal-800"><p className="text-sm">No failed/warning checks. Keep content fresh and re-run after changes.</p></Card>}
      <AiPlan report={report} />
      <details>
        <summary className="cursor-pointer text-sm font-semibold text-teal-glow">All checks with evidence ({report.checks.length})</summary>
        <div className="mt-3"><CheckList checks={report.checks} /></div>
      </details>
      {report.github ? (
        <Card>
          <h3 className="font-semibold">GitHub discoverability — {report.github.repo} · {report.github.score ?? '—'}/100</h3>
          <p className="mt-1 text-sm text-mist-300">
            {cleanInline(report.github.description ?? '') || 'No description'} · {report.github.stars} stars · {report.github.forks} forks
            {report.github.topics.length ? ` · topics: ${report.github.topics.join(', ')}` : ''}
          </p>
          <div className="mt-3"><CheckList checks={report.github.checks} /></div>
        </Card>
      ) : null}
    </div>
  );
}

export default function AnalyserPage() {
  const { current } = useWorkspace();
  const [url, setUrl] = useState('');
  const [competitorUrl, setCompetitorUrl] = useState('');
  const [githubUrl, setGithubUrl] = useState('');
  const [pasted, setPasted] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const [businessId, setBusinessId] = useState('');
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [report, setReport] = useState<SiteReport | null>(null);
  const [competitor, setCompetitor] = useState<SiteReport | null>(null);
  const [saved, setSaved] = useState<Saved[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!current) return;
    setLoading(true);
    const db = requireSupabase();
    const [biz, analyses] = await Promise.all([
      db.from('businesses').select('*').eq('workspace_id', current.id).order('created_at'),
      db.from('site_analyses').select('id,url,score,report,created_at').eq('workspace_id', current.id)
        .order('created_at', { ascending: false }).limit(30),
    ]);
    if (biz.error || analyses.error) setError(errorMessage(biz.error ?? analyses.error, 'Could not load.'));
    const list = (biz.data ?? []) as Business[];
    setBusinesses(list);
    if (list[0]?.website_url && !url) setUrl(list[0].website_url);
    setSaved(((analyses.data ?? []) as Saved[]).filter((a) => a.report?.checks));
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  useEffect(() => { void load(); }, [load]);

  async function run() {
    if (!current) return;
    setBusy(true); setError(null); setNotice(null); setCompetitor(null);
    try {
      const main = await analyseWebsite(url, pasted);
      if (githubUrl.trim()) main.github = await analyseGithub(githubUrl);
      setReport(main);
      if (competitorUrl.trim()) {
        try { setCompetitor(await analyseWebsite(competitorUrl)); }
        catch (e) { setNotice(`Your report is ready. Competitor could not be read: ${errorMessage(e, 'blocked')}`); }
      }
      const db = requireSupabase();
      const { error: saveErr } = await db.from('site_analyses').insert({
        workspace_id: current.id, business_id: businessId || null,
        url: main.url, status: 'done', report: main, score: main.score,
      });
      if (saveErr) setNotice(`Report ready, but saving failed: ${errorMessage(saveErr, 'save error')}`);
      else { setNotice('Report saved to this workspace (dated — re-run after fixes to compare).'); void load(); }
    } catch (e) {
      setError(errorMessage(e, 'Analysis failed.'));
      setShowPaste(true);
    } finally { setBusy(false); }
  }

  function exportCsv() {
    if (!report) return;
    downloadText(exportFilename('site-analysis', 'csv'),
      toCsv(analyserExportRows(report), ANALYSER_EXPORT_COLUMNS), 'text/csv');
  }

  const watchKey = current ? `lead-agent:competitor-watch:${current.id}` : '';
  const [watch, setWatch] = useState<{ url: string; score: number | null; at: string }[]>(() => {
    try { return JSON.parse(localStorage.getItem(watchKey) || '[]'); } catch { return []; }
  });
  function saveWatch() {
    if (!competitorUrl.trim() || !competitor) return;
    const next = [{ url: competitor.url, score: competitor.score, at: competitor.analysedAt },
      ...watch.filter((w) => w.url !== competitor.url)].slice(0, 10);
    setWatch(next);
    try { localStorage.setItem(watchKey, JSON.stringify(next)); } catch { /* private mode */ }
    setNotice('Competitor added to watch list — re-analyse later to see score change.');
  }
  if (loading) return <Spinner label="Loading analyser…" />;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Website analyser</h1>
        <p className="mt-1 text-sm text-mist-300">
          SEO + AI-search visibility checklist with evidence: title/meta, Open Graph, structured data,
          llms.txt, robots, sitemap, clarity — plus optional GitHub repo audit and competitor comparison.
          Honest limits: this checks what is on the page. It does <strong>not</strong> guarantee rankings,
          traffic or AI citations, and never invents endorsements.
        </p>
      </div>
      <ErrorNote message={error} />
      {notice ? <Card className="border-teal-800"><p className="text-sm">{notice}</p></Card> : null}
      <Card>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your website URL">
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://staycai.lifestyle" />
          </Field>
          <Field label="Competitor URL (optional, side-by-side)">
            <input value={competitorUrl} onChange={(e) => setCompetitorUrl(e.target.value)} placeholder="https://competitor.example" />
          </Field>
          <Field label="GitHub repo URL (optional)">
            <input value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} placeholder="https://github.com/owner/repo" />
          </Field>
          <Field label="Link report to business (optional)">
            <select value={businessId} onChange={(e) => setBusinessId(e.target.value)}>
              <option value="">No business</option>
              {businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </Field>
        </div>
        <button type="button" className="mt-3 text-sm font-semibold text-teal-glow hover:underline"
          onClick={() => setShowPaste((v) => !v)}>
          {showPaste ? 'Hide paste box' : 'Site blocks reading? Paste page HTML/text instead'}
        </button>
        {showPaste ? (
          <textarea className="mt-2 min-h-32" value={pasted} onChange={(e) => setPasted(e.target.value)}
            placeholder="Paste the page HTML (best — checks title/meta/OG/schema) or its main text." />
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => void run()} disabled={busy || !url.trim()}>
            {busy ? 'Analysing…' : 'Analyse website'}
          </Button>
          {report ? <>
            <Button variant="ghost" onClick={exportCsv}>Export CSV</Button>
            <Button variant="ghost" onClick={() => window.print()}>Print / save PDF</Button>
            <Button variant="ghost" onClick={() => { void navigator.clipboard?.writeText(analyserShareSummary(report)); setNotice('Share summary copied. It contains only this public report — no workspace or lead data.'); }}>Copy share summary</Button>
            <Button variant="ghost" onClick={() => downloadText(exportFilename('website-report', 'html'), shareHtml('Lead Agent website report', analyserShareSummary(report)), 'text/html')}>Download shareable report</Button>
          </> : null}
        </div>
      </Card>

      {report ? <ReportView report={report} heading="Your report" /> : (
        <EmptyState title="No report yet" body="Paste your website URL and press Analyse. Try staycai.lifestyle or your Lead Agent site." />
      )}
      {report && competitor ? (
        <div className="space-y-4">
          <Card>
            <h2 className="font-semibold">Side-by-side</h2>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[28rem] text-left text-sm">
                <caption className="sr-only">Website score comparison by category</caption>
                <thead><tr><th scope="col" className="py-1 pr-3">Category</th><th scope="col" className="py-1 pr-3">You</th><th scope="col" className="py-1">Competitor</th></tr></thead>
                <tbody>
                  <tr className="border-t border-navy-700 font-semibold">
                    <td className="py-1 pr-3">Overall</td><td className="py-1 pr-3">{report.score ?? '—'}</td><td className="py-1">{competitor.score ?? '—'}</td>
                  </tr>
                  {report.categories.map((c) => (
                    <tr key={c.category} className="border-t border-navy-700">
                      <td className="py-1 pr-3">{c.category}</td>
                      <td className="py-1 pr-3">{c.score ?? '—'}</td>
                      <td className="py-1">{competitor.categories.find((x) => x.category === c.category)?.score ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-mist-400">Checklist comparison only — not a ranking or traffic claim.</p>
          </Card>
          <ReportView report={competitor} heading="Competitor report" />
          <Button variant="ghost" onClick={saveWatch}>Watch this competitor</Button>
        </div>
      ) : null}

      {saved.length ? (
        <Card>
          <h2 className="font-semibold">Competitor watch</h2>
          {watch.length ? (
            <ul className="mt-2 space-y-1 text-sm text-mist-300">
              {watch.map((w) => (
                <li key={w.url}>{w.url} — score {w.score ?? '—'}/100 on {formatDate(w.at)}.
                  Re-analyse to compare; changes are checklist changes, not ranking promises.</li>
              ))}
            </ul>
          ) : <p className="mt-1 text-sm text-mist-400">No competitors watched yet. Analyse with a competitor URL, then press Watch.</p>}
          <h2 className="mt-4 font-semibold">Score tracking over time</h2>
          <ul className="mt-2 space-y-1 text-sm text-mist-300">
            {[...new Set(saved.map((x) => x.url))].slice(0, 5).map((u) => {
              const rows = saved.filter((x) => x.url === u).slice().reverse();
              return <li key={u} className="break-all">{u}: {rows.map((x) => `${formatDate(x.created_at)} — ${x.score ?? '—'}/100`).join(' → ')}</li>;
            })}
          </ul>
          <h2 className="mt-4 font-semibold">Saved reports in this workspace</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {saved.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-navy-700 p-3">
                <span className="break-all">{s.url} · score {s.score ?? '—'} · {formatDateTime(s.created_at)}</span>
                <Button variant="ghost" onClick={() => { setReport(s.report); setCompetitor(null); }}>Open</Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
