import RichText from '../components/RichText';
import { displayKeyword, displayName, formatDate, plural } from '../lib/format';
import { dedupeSavedReports, isWeakerReport, pickStrongestSavedReport, priorityKeywords, rewriteHostIdempotent, shouldSaveReport, sortSavedReports, strongKeywords } from '../lib/continueBuild';
import { cleanInline } from '../lib/markdown';
import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Card, EmptyState, ErrorNote, Field, Spinner } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import {
  ANALYSER_EXPORT_COLUMNS, analyseGithub, analyseWebsite, analyserExportRows,
  scoreHeadline, type Check, type SiteReport,
} from '../lib/analyser';
import { cleanCompanyName, profileMatchesWebsite, sameDomain } from '../lib/icpExtract';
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

/** Plain words for people: no page-code, error-code or server talk,
 *  and no raw timestamps, in anything shown on this page. */
function plainTech(text: unknown): string {
  return cleanInline(String(text ?? ''))
    .replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z?/g, '')
    .replace(/\b403\b/g, 'blocked')
    .replace(/\bHTML-only\b/gi, 'page-detail')
    .replace(/\bHTML\b/g, 'page')
    .replace(/page source/gi, 'page text')
    .replace(/server-side/gi, 'on our side')
    .replace(/\bscrap\w*/gi, 'read')
    .replace(/\bAPI\b/g, 'connection')
    .replace(/meta description/gi, 'search description')
    .replace(/\bmeta\b/gi, 'search')
    .replace(/canonical URL/gi, 'main web address')
    .replace(/Open Graph/gi, 'social sharing')
    .replace(/SEO basics/gi, 'Being found on Google')
    .replace(/\bCORS\b/gi, 'website rules')
    .replace(/\bfetched\b/gi, 'read')
    .replace(/we read the page text at\s*\./gi, 'we read the page text.')
    .replace(/\bat\s*\./g, '.')
    .replace(/\bN\/A\b/gi, 'not stated')
    .replace(/(\d[\d,]*)\s*([A-Za-z]+)\(s\)/g, (_m, n: string, w: string) => plural(Number(n.replace(/,/g, '')), w))
    .replace(/closes in 0 days?\b/gi, 'closes today')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
const JUNK_TERMS = /^(count|counts|towards|toward|daily|load|loads|loading|busy|connect|connects|connected|google)$/i;
const cleanKeywords = (keywords: string[]) => strongKeywords(keywords.map((k) => cleanInline(k)))
  .filter((k) => !k.split(' ').some((w) => JUNK_TERMS.test(w)));
/** Plain category basis: never "100/100" when some checks could not be read. */
function categoryBasis(report: SiteReport, category: string): { label: string; pct: number } {
  const checks = report.checks.filter((c) => c.category === category);
  const head = scoreHeadline(checks);
  const cat = report.categories.find((c) => c.category === category);
  return {
    label: head.notChecked > 0
      ? `${head.passed} of ${plural(head.readable, 'readable check')} passed · ${head.notChecked} could not be read`
      : `${cat?.score ?? head.score ?? '—'}/100`,
    pct: cat?.score ?? 0,
  };
}

function CheckList({ checks }: { checks: Check[] }) {
  return (
    <ul className="space-y-2">
      {checks.map((c) => (
        <li key={c.id} className="rounded-lg border border-navy-700 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded px-2 py-0.5 text-xs font-semibold uppercase ${badge(c.status)}`}>{cleanInline(String(c.status ?? ''))}</span>
            <span className="font-semibold">{plainTech(c.label)}</span>
            <span className="text-xs text-mist-400">{plainTech(c.category)} · effort: {c.effort}</span>
          </div>
          <div className="mt-1 text-mist-300">Evidence: <RichText text={plainTech(c.evidence)} className="inline-block align-top" /></div>
          {c.status !== 'pass' && c.status !== 'unknown' ? <p className="mt-1">Fix: {plainTech(c.fix)}</p> : null}
        </li>
      ))}
    </ul>
  );
}


function CopyBlock({ title, text }: { title: string; text: string }) {
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  return (
    <div className="rounded-xl border border-navy-700 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">{title}</h4>
        <Button variant="ghost" onClick={() => {
          if (!navigator.clipboard?.writeText) { setCopied(false); setCopyFailed(true); return; }
          void navigator.clipboard.writeText(text)
            .then(() => { setCopied(true); setCopyFailed(false); })
            .catch(() => { setCopied(false); setCopyFailed(true); });
        }}>
          {copied ? 'Copied ✓' : 'Copy'}
        </Button>
      </div>
      {copyFailed ? <p className="mt-1 text-sm text-amber-200" role="alert">Copy failed — your browser blocked it. Tap the box below, select all, and copy by hand.</p> : null}
      <textarea readOnly value={text} rows={Math.min(10, Math.max(3, text.split('\n').length))}
        aria-label={title} className="mt-2 font-mono text-xs" onFocus={(e) => e.target.select()} />
    </div>
  );
}
function AiPlan({ report, displayUrl }: { report: SiteReport; displayUrl?: string }) {
  const rawPlan = buildAiVisibilityPlan(displayUrl ? { ...report, url: displayUrl } : report);
  // Internal links follow the saved profile address (.ng), never the
  // older .com copy a saved report was checked from.
  const fixLinks = (text: string): string => {
    if (!displayUrl) return text;
    try {
      const from = new URL(report.url); const to = new URL(displayUrl);
      if (from.hostname === to.hostname) return text;
      return rewriteHostIdempotent(text, from.hostname, to.hostname);
    } catch { return text; }
  };
  const plan = {
    ...rawPlan,
    titleSuggestions: rawPlan.titleSuggestions.map(fixLinks),
    metaSuggestions: rawPlan.metaSuggestions.map(fixLinks),
    entityChecklist: rawPlan.entityChecklist.map(fixLinks),
    contentBriefs: rawPlan.contentBriefs.map(fixLinks),
    comparisonOutline: rawPlan.comparisonOutline.map(fixLinks),
    profileChecklist: rawPlan.profileChecklist.map(fixLinks),
    llmsTxt: fixLinks(rawPlan.llmsTxt), faqSchema: fixLinks(rawPlan.faqSchema),
    jsonLd: fixLinks(rawPlan.jsonLd), robotsTxt: fixLinks(rawPlan.robotsTxt),
  };
  const list = (title: string, items: string[]) => (
    <div className="rounded-xl border border-navy-700 p-3">
      <h4 className="text-sm font-semibold">{title}</h4>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-mist-300">{items.map((x) => <li key={x}>{plainTech(x)}</li>)}</ul>
    </div>
  );
  return (
    <Card>
      <h3 className="font-semibold">Improve your AI standings</h3>
      <p className="mt-1 text-sm text-mist-300">
        Steps to help AI answers cite you correctly. Use true facts only. No ranking is guaranteed. Warning: copy blocks may contain [bracket] placeholders and example page links — replace brackets and check every link exists before publishing.
      </p>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {list('Title suggestions', plan.titleSuggestions)}
        {list('Search description suggestions', plan.metaSuggestions)}
        {list('About, contact, one name everywhere', plan.entityChecklist)}
        {list('Content ideas worth citing', plan.contentBriefs)}
        {list('Comparison page outline', plan.comparisonOutline)}
        {list('Review and profile presence', plan.profileChecklist)}
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <CopyBlock title="AI guide file for your website" text={plan.llmsTxt} />
        <CopyBlock title="Questions code — only with visible questions" text={plan.faqSchema} />
        <CopyBlock title="Business details code" text={plan.jsonLd} />
        <CopyBlock title="AI reader check file" text={plan.robotsTxt} />
      </div>
    </Card>
  );
}

function ReportView({ report, heading, businesses = [] }: { report: SiteReport; heading: string; businesses?: Business[] }) {
  const head = scoreHeadline(report.checks);
  const matchedBiz = businesses.find((b) => profileMatchesWebsite({ name: b.name, website: b.website_url }, report.url)
    || cleanCompanyName(report.title, report.url).toLowerCase() === displayName(b.name).toLowerCase());
  const keywords = cleanKeywords(priorityKeywords(report.keywords, matchedBiz?.keywords ?? []));
  const companyName = matchedBiz ? displayName(matchedBiz.name) : cleanCompanyName(report.title, report.url);
  const displayUrl = matchedBiz?.website_url || report.url;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{heading}</h2>
          <p className="text-sm text-mist-300 break-all">{companyName ? `${companyName} · ` : ''}{displayUrl} · checked {formatDate(report.analysedAt)}</p>
          {plainTech(report.sourceNote) ? <p className="mt-1 text-xs text-mist-400">{plainTech(report.sourceNote)}</p> : null}
          {report.title ? <p className="mt-1 text-sm">Title ({report.title.length} characters): “{cleanInline(report.title)}”</p> : null}
          {report.metaDescription ? <p className="mt-1 text-sm text-mist-300">Search description ({report.metaDescription.length} characters): “{cleanInline(report.metaDescription)}”</p> : null}
          {keywords.length ? <p className="text-sm text-mist-300">Top terms: {keywords.map(displayKeyword).join(', ')}</p> : null}
        </div>
        <div className="max-w-xs text-center">
          <p className="text-2xl font-bold text-teal-glow">{head.label}</p>
          <p className="text-xs text-mist-400">
            {head.notChecked > 0
              ? 'Checks that could not be read are not counted as passed or failed. Paste the page text for a full check.'
              : 'Every check could be read.'}
          </p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {report.categories.map((c) => { const basis = categoryBasis(report, c.category); return (
          <Card key={c.category} className="p-4">
            <p className="text-sm font-semibold">{plainTech(c.category)}</p>
            <p className="mt-1 text-lg font-bold">{basis.label}</p>
            <div className="mt-2 h-2 rounded bg-navy-700">
              <div className="h-2 rounded bg-teal-500" style={{ width: `${basis.pct}%` }} />
            </div>
          </Card>
        ); })}
      </div>
      {report.actions.length ? (
        <Card className="border-amber-800">
          <h3 className="font-semibold text-amber-300">Do these first (prioritised)</h3>
          {report.actions.length > 10 ? <p className="mt-1 text-xs text-mist-400">Showing the top 10 of {report.actions.length} fixes. Every check is listed below.</p> : null}
          <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">
            {report.actions.slice(0, 10).map((a) => (
              <li key={a.id}><strong>{plainTech(a.label)}</strong> ({a.effort}) — {plainTech(a.fix)}<br />
                <span className="text-mist-400">Evidence: {plainTech(a.evidence)}</span></li>
            ))}
          </ol>
        </Card>
      ) : <Card className="border-teal-800"><p className="text-sm">{report.checks.some(c=>c.status==='unknown')?'No problems found in the checks that could be read — some checks could not be read. Paste the page text for a full check.':'No problems found. Re-check after changes.'}</p></Card>}
      <AiPlan report={report} displayUrl={displayUrl} />
      <details>
        <summary className="cursor-pointer text-sm font-semibold text-teal-glow">All checks ({report.checks.length})</summary>
        <div className="mt-3"><CheckList checks={report.checks} /></div>
      </details>
      {report.github ? (
        <Card>
          <h3 className="font-semibold">GitHub page — {report.github.repo} · {scoreHeadline(report.github.checks).label}</h3>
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
  const [searchParams] = useSearchParams();
  const prefillUrl = searchParams.get('url')?.trim() ?? '';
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

  // A saved report belongs to a website when its address, or the
  // address inside the report, matches that site or its saved profile
  // (bestieconnect.com reports count for bestieconnect.com.ng).
  const rowMatches = useCallback((row: Saved, website: string, list: Business[]) => {
    if (!website) return false;
    if (sameDomain(row.url, website) || sameDomain(row.report?.url, website)) return true;
    return list.some((b) => profileMatchesWebsite({ name: b.name, website: b.website_url }, website)
      && (profileMatchesWebsite({ name: b.name, website: b.website_url }, row.url)
        || profileMatchesWebsite({ name: b.name, website: b.website_url }, row.report?.url ?? '')));
  }, []);
  const loadSeq = useState(() => ({ n: 0 }))[0];
  const load = useCallback(async () => {
    if (!current) { setLoading(false); return; }
    const seq = ++loadSeq.n;
    setLoading(true);
    const db = requireSupabase();
    const [biz, analyses] = await Promise.all([
      db.from('businesses').select('*').eq('workspace_id', current.id).order('created_at'),
      db.from('site_analyses').select('id,url,score,report,created_at').eq('workspace_id', current.id)
        .order('created_at', { ascending: false }).limit(30),
    ]);
    if (seq !== loadSeq.n) return;
    if (biz.error || analyses.error) setError(errorMessage(biz.error ?? analyses.error, 'Could not load your businesses and saved reports.'));
    const list = (biz.data ?? []) as Business[];
    setBusinesses(list); setBusinessId((prev) => prev || list[0]?.id || '');
    setUrl((prev) => prev || list[0]?.website_url || '');
    const savedRows = dedupeSavedReports(((analyses.data ?? []) as Saved[]).filter((a) => a.report?.checks));
    setSaved(savedRows);
    // Default: strongest report for this workspace's own website,
    // never a stronger-reading report for a different website.
    const ownWebsite = list[0]?.website_url || '';
    setReport((prev) => prev ?? pickStrongestSavedReport(savedRows,
      (row) => rowMatches(row, ownWebsite, list))?.report ?? null);
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  const currentId = current?.id ?? null;
  useEffect(() => {
    // Workspace switch: clear the old workspace's report and fields.
    setReport(null); setCompetitor(null); setSaved([]); setBusinesses([]);
    setUrl(prefillUrl); setCompetitorUrl(''); setGithubUrl(''); setPasted('');
    setBusinessId(''); setError(null); setShowPaste(false);
    setNotice(prefillUrl
      ? 'Your website address is filled in below. Press Check my website to run the check.'
      : null);
    try { setWatch(JSON.parse(localStorage.getItem(currentId ? `lead-agent:competitor-watch:${currentId}` : '') || '[]')); }
    catch { setWatch([]); }
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);

  async function run() {
    if (!current) return;
    setBusy(true); setError(null); setNotice(null); setCompetitor(null);
    try {
      const main = await analyseWebsite(url, pasted);
      if (githubUrl.trim()) { try { main.github = await analyseGithub(githubUrl); } catch (e) { setNotice(`Website report ready. GitHub could not be read: ${errorMessage(e, 'blocked')}`); } }
      const strongest = pickStrongestSavedReport(saved, (row) => rowMatches(row, main.url, businesses))?.report ?? null;
      if (isWeakerReport(main, strongest)) { setReport(strongest); setNotice('Strongest saved report kept. This check could read less, so it did not replace your saved report. Paste fresh website text for a fuller check.'); setShowPaste(true); return; }
      setReport(main);
      if (competitorUrl.trim()) {
        try { setCompetitor(await analyseWebsite(competitorUrl)); }
        catch (e) { setNotice(`Your report is ready. Competitor could not be read: ${errorMessage(e, 'blocked')}`); }
      }
      const readable = main.checks.filter((c) => c.status !== 'unknown').length;
      const saveGate = shouldSaveReport({ readableChecks: readable, totalChecks: main.checks.length,
        existingSameUrl: saved.some((x) => rowMatches(x, main.url, businesses)), fromSavedSetupText: Boolean(pasted.trim()), existingReadableChecks: strongest?.checks.filter((c) => c.status !== 'unknown').length ?? 0 });
      if (!saveGate.save) { setNotice(saveGate.note); return; }
      const db = requireSupabase();
      const { error: saveErr } = await db.from('site_analyses').insert({
        workspace_id: current.id, business_id: businessId || null,
        url: main.url, status: 'done', report: main, score: main.score,
      });
      if (saveErr) setNotice(`Report ready, but saving failed: ${errorMessage(saveErr, 'save error')}`);
      else { setNotice('Report saved. Re-run after fixes to compare.'); void load(); }
    } catch (e) {
      const savedBiz = businesses.find((b) => profileMatchesWebsite(
        { name: b.name, website: b.website_url }, url));
      const savedReport = pickStrongestSavedReport(saved, (row) => rowMatches(row, url, businesses))?.report;
      if (savedReport) setReport(savedReport);
      if (savedBiz && !pasted.trim()) {
        setPasted([savedBiz.name, savedBiz.description ?? '',
          (savedBiz.keywords ?? []).join(', '), savedBiz.icp?.who_uses ?? '']
          .filter(Boolean).join('\n'));
        setError('Could not read that website just now. Your saved report and saved setup are shown — no duplicate report was saved. Press Check my website again to check the saved text, or paste fresh website text.');
      } else {
        setError(errorMessage(e, 'Could not read that website just now. Paste its main text below and try again.'));
      }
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
    try {
      localStorage.setItem(watchKey, JSON.stringify(next));
      setNotice(`Competitor added to your watch list${watch.length >= 10 ? ' (only the newest 10 are kept)' : ''}. Re-check later to compare scores.`);
    } catch {
      setNotice('Competitor is shown for now, but this browser would not save it (private mode?). It will be gone after reload.');
    }
  }
  const ownBiz = businesses.find((b) => b.id === businessId) ?? businesses[0];
  const ownWebsite = ownBiz?.website_url || url;
  const sortedSaved = sortSavedReports(saved, (row) => rowMatches(row, ownWebsite, businesses));
  const reportBiz = report ? businesses.find((b) => profileMatchesWebsite(
    { name: b.name, website: b.website_url }, report.url)) ?? ownBiz : ownBiz;
  const priority = report ? cleanKeywords(priorityKeywords(report.keywords, reportBiz?.keywords ?? [])) : [];
  const priorityTopic = priority.slice(0, 3).join(' ')
    || displayName(reportBiz?.name ?? '') || cleanCompanyName(report?.title, report?.url ?? '');
  if (!current) return (
    <div role="status" aria-live="polite"><h1>Website check</h1>
      <p className="mt-1 text-sm text-mist-300">Loading your workspace...</p></div>
  );
  if (loading) return (
    <div className="space-y-3" role="status" aria-live="polite">
      <Spinner label="Loading Website check..." />
      <div className="h-40 animate-pulse rounded-2xl bg-navy-800" aria-hidden="true" />
    </div>
  );
  return (
    <div className="space-y-6">
      <div>
        <h1>Website check</h1>
        <p className="mt-1 text-sm text-mist-300">
          1. Paste your website address. 2. Press Check my website. 3. Do the top fixes first.
          This checks how clear your site is to Google and AI search. No ranking is guaranteed.
        </p>
        {busy ? <p className="mt-2 text-sm font-semibold text-teal-glow" role="status" aria-live="polite">Reading your website now... this can take a few seconds. Please wait.</p> : null}
      </div>
      <ErrorNote message={error} />
      {notice ? <Card className="border-teal-800"><p className="text-sm">{cleanInline(notice ?? '')}</p></Card> : null}
      <Card>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your website address">
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://your-company.com" inputMode="url" />
          </Field>
          <Field label="A competitor's website (optional — compare side by side)">
            <input value={competitorUrl} onChange={(e) => setCompetitorUrl(e.target.value)} placeholder="Add a competitor website" inputMode="url" />
          </Field>
          <Field label="GitHub page link (optional — only if your product is on GitHub)">
            <input value={githubUrl} onChange={(e) => setGithubUrl(e.target.value)} placeholder="https://github.com/owner/repo" inputMode="url" />
          </Field>
          <Field label="Which business is this for? (optional)">
            <select value={businessId} onChange={(e) => {
              setBusinessId(e.target.value);
              const biz = businesses.find((b) => b.id === e.target.value);
              if (biz?.website_url) {
                setUrl(biz.website_url);
                setReport(pickStrongestSavedReport(saved,
                  (row) => rowMatches(row, biz.website_url!, businesses))?.report ?? null);
              }
            }}>
              <option value="">Not linked to a business</option>
              {businesses.map((b) => <option key={b.id} value={b.id}>{displayName(cleanInline(String(b.name ?? '')))}</option>)}
            </select>
          </Field>
        </div>
        <button type="button" className="mt-3 text-sm font-semibold text-teal-glow hover:underline"
          onClick={() => setShowPaste((v) => !v)}>
          {showPaste ? 'Hide paste box' : 'Site will not open? Paste its text instead'}
        </button>
        {showPaste ? (
          <textarea className="mt-2 min-h-32" value={pasted} onChange={(e) => setPasted(e.target.value)}
            placeholder="Paste the main text from the page." />
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => void run()} disabled={busy || !url.trim()}>
            {busy ? 'Checking your website...' : 'Check my website'}
          </Button>
          {report ? <>
            <Button variant="ghost" onClick={exportCsv}>Export CSV</Button>
            <Button variant="ghost" onClick={() => window.print()}>Print / save PDF</Button>
            <Button variant="ghost" onClick={() => {
              if (!navigator.clipboard?.writeText) { setNotice('Copy is not available in this browser. Use Download shareable report instead.'); return; }
              void navigator.clipboard.writeText(analyserShareSummary(report))
                .then(() => setNotice('Share summary copied. It contains the public report only.'))
                .catch(() => setNotice('Copy failed — your browser blocked it. Use Download shareable report instead.'));
            }}>Copy share summary</Button>
            <Button variant="ghost" onClick={() => downloadText(exportFilename('website-report', 'html'), shareHtml('Lead Agent website report', analyserShareSummary(report)), 'text/html')}>Download shareable report</Button>
          </> : null}
        </div>
      </Card>

      {report ? <>
        <Card className="border-teal-500/50">
          <h2 className="text-xl font-bold">Priority: keywords, sales and marketing searches</h2>
          <p className="mt-1 text-sm text-mist-300">Use these keywords to find buyers now. One tap runs the search.</p>
          <div className="mt-3 flex flex-wrap gap-2">{priority.length?priority.map(k=><span key={k} className="rounded-full bg-teal-500/15 px-3 py-1 text-sm font-semibold text-teal-glow">{displayKeyword(k)}</span>):<span className="text-sm">No clear keywords found yet. Add keywords in your saved setup, or plain offer words to your homepage title and first heading.</span>}</div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {([
              ['Sales — buyers now',`companies and people looking for ${priorityTopic} solutions`,'customers'],
              ['Marketing — people researching',`people researching ${priorityTopic} asking recommendations`,'users'],
              ['Companies to sell to',`companies that need ${priorityTopic}`,'partners'],
              ['Students & research',`students researchers universities studying ${priorityTopic}`,'student_research'],
              ['Grants & money',`grants funding ${priorityTopic} projects`,'grants'],
              ['Competitor switchers',`users unhappy switching alternatives ${priority.slice(0,2).join(' ')||priorityTopic}`,'competitor_reviews'],
            ] as const).map(([label,goal,mode])=><div key={label} className="rounded-2xl border border-navy-700 p-4"><p className="font-bold">{label}</p><p className="mt-1 text-sm text-mist-300">{goal}</p><Link className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950" to={`/searches?goal=${encodeURIComponent(goal)}&mode=${mode}&autorun=1`}>Run this search</Link></div>)}
          </div>
        </Card>
        <ReportView report={report} heading="Your report" businesses={businesses} />
      </> : (
        <EmptyState title="No report yet" body="Paste your website address above and press Check my website." />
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
                    <td className="py-1 pr-3">Overall</td><td className="py-1 pr-3">{scoreHeadline(report.checks).label}</td><td className="py-1">{scoreHeadline(competitor.checks).label}</td>
                  </tr>
                  {report.categories.map((c) => (
                    <tr key={c.category} className="border-t border-navy-700">
                      <td className="py-1 pr-3">{plainTech(c.category)}</td>
                      <td className="py-1 pr-3">{categoryBasis(report, c.category).label}</td>
                      <td className="py-1">{categoryBasis(competitor, c.category).label}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-mist-400">Checklist comparison only.</p>
          </Card>
          <ReportView report={competitor} heading="Competitor report" businesses={businesses} />
          <Button variant="ghost" onClick={saveWatch}>Watch this competitor</Button>
        </div>
      ) : null}

      {saved.length ? (
        <Card>
          <h2 className="font-semibold">Competitor watch</h2>
          {watch.length ? (
            <ul className="mt-2 space-y-1 text-sm text-mist-300">
              {watch.map((w) => (
                <li key={w.url}>{w.url} — last checked {formatDate(w.at)}.
                  Re-check to compare on the same basis.</li>
              ))}
            </ul>
          ) : <p className="mt-1 text-sm text-mist-400">None watched yet. Add a competitor above, then press Watch.</p>}
          <h2 className="mt-4 font-semibold">Score history</h2>
          {new Set(saved.map((x) => x.url)).size > 5 ? <p className="mt-1 text-xs text-mist-400">Showing score history for your 5 most recent websites. All saved reports are below.</p> : null}
          <ul className="mt-2 space-y-1 text-sm text-mist-300">
            {[...new Set(saved.map((x) => businesses.find((b) => profileMatchesWebsite({ name: b.name, website: b.website_url }, x.url))?.website_url || x.url))].slice(0, 5).map((u) => {
              const rows = saved.filter((x) => (businesses.find((b) => profileMatchesWebsite({ name: b.name, website: b.website_url }, x.url))?.website_url || x.url) === u).slice().sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
              return <li key={u} className="break-all">{u}: {rows.map((x) => `${formatDate(x.created_at)} — ${x.report?.checks ? scoreHeadline(x.report.checks).label : 'basis not saved'}`).join(' → ')}</li>;
            })}
          </ul>
          <h2 className="mt-4 font-semibold">Saved reports</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {sortedSaved.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-navy-700 p-3">
                <span className="break-all">{businesses.find((b) => profileMatchesWebsite({ name: b.name, website: b.website_url }, s.url))?.website_url || s.url} · {s.report?.checks ? scoreHeadline(s.report.checks).label : 'basis not saved'} · {formatDate(s.created_at)}</span>
                <Button variant="ghost" onClick={() => { setReport(s.report); setCompetitor(null); }}>Open</Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
