import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useWorkspace } from '../context/WorkspaceContext';
import { Button, Card, Field } from './ui';
import { cleanInline } from '../lib/markdown';
import { requireSupabase } from '../lib/supabase';
import { downloadText } from '../lib/s4';
import {
  ycCompaniesUrl, parseYcCompanies, universitiesUrl, parseUniversities, nonprofitsUrl, parseNonprofits,
  detectWidgets, customerMentions, GRANTS_GOV_URL, grantsGovBody, parseGrantsGov, PORTAL_ROUTES,
  inferGrantWindow, parseCsv, seoOpportunities, outcomeLearning, forecastSeries,
  snapshotFromHtml, diffSnapshots, mentionSpike, retentionCohorts, anonymisedAggregate,
  MCP_TOOLS, mcpConfigSnippet, SOCIAL_ROUTES, youtubeOembedUrl, parseYoutubeOembed,
  parseBudget, budgetCheck, appendAudit, parseAudit, auditCsv,
  type DirectoryHit, type PageSnapshot, type AuditEntry,
} from '../lib/partials';

const today = () => new Date().toISOString().slice(0, 10);
function Hits({ hits }: { hits: DirectoryHit[] }) {
  if (!hits.length) return null;
  return (
    <ul className="mt-3 space-y-2 text-sm">
      {hits.map((h, i) => (
        <li key={i} className="rounded-xl border border-navy-700 px-3 py-2">
          <strong>{cleanInline(h.name)}</strong>
          {h.detail ? <span className="block text-mist-300">{cleanInline(h.detail)}</span> : null}
          {h.url ? <a className="font-semibold text-teal-glow hover:underline" href={h.url} target="_blank" rel="noreferrer">Open official page</a> : null}
        </li>
      ))}
    </ul>
  );
}

export default function PartialsPanel() {
  const { current, workspaces } = useWorkspace();
  const wsId = current?.id ?? 'none';
  const [audit, setAudit] = useState<AuditEntry[]>(() => parseAudit(localStorage.getItem('lead-agent:audit')));
  function log(action: string, detail: string) {
    setAudit((prev) => {
      const next = appendAudit(prev, { at: new Date().toISOString(), action, detail });
      localStorage.setItem('lead-agent:audit', JSON.stringify(next));
      return next;
    });
  }

  /* directories + portals */
  const [dirQ, setDirQ] = useState('');
  const [dirHits, setDirHits] = useState<DirectoryHit[]>([]);
  const [dirNote, setDirNote] = useState('');
  async function runDirectory(kind: 'yc' | 'uni' | 'charity' | 'grantsgov') {
    const q = dirQ.trim();
    setDirNote('Checking the public source…'); setDirHits([]);
    try {
      let hits: DirectoryHit[] = [];
      if (kind === 'yc') hits = parseYcCompanies(await (await fetch(ycCompaniesUrl())).json(), q);
      else if (kind === 'uni') hits = parseUniversities(await (await fetch(universitiesUrl(q))).json());
      else if (kind === 'charity') hits = parseNonprofits(await (await fetch(nonprofitsUrl(q || 'education'))).json());
      else {
        const r = await fetch(GRANTS_GOV_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(grantsGovBody(q)) });
        hits = parseGrantsGov(await r.json());
      }
      setDirHits(hits);
      setDirNote(hits.length ? `${hits.length} result(s) from the public source.` : 'No results from that source for this search. Try different words.');
      log('Directory search', `${kind}: ${q || '(all)'}`);
    } catch {
      setDirNote('That public source did not answer from the browser. Use the official search links below — nothing was scraped.');
    }
  }

  /* widget detection + snapshots (website & rival alerts) */
  const [siteUrl, setSiteUrl] = useState('');
  const [siteOut, setSiteOut] = useState<string[]>([]);
  const snapKey = `lead-agent:snapshots:${wsId}`;
  const [snaps, setSnaps] = useState<Record<string, PageSnapshot>>(() => {
    try { return JSON.parse(localStorage.getItem(snapKey) ?? '{}'); } catch { return {}; }
  });
  const [alerts, setAlerts] = useState<string[]>([]);
  async function checkSite() {
    const raw = siteUrl.trim(); if (!raw) return;
    const url = raw.startsWith('http') ? raw : `https://${raw}`;
    setSiteOut(['Reading the public page…']);
    try {
      const res = await fetch(url, { cache: 'no-store' });
      const html = await res.text();
      const widgets = detectWidgets(html);
      const mentions = customerMentions(html);
      const snap = snapshotFromHtml(url, html, today());
      const before = snaps[url];
      const changes = before ? diffSnapshots(before, snap) : [];
      const next = { ...snaps, [url]: snap };
      setSnaps(next); localStorage.setItem(snapKey, JSON.stringify(next));
      if (changes.length) setAlerts((a) => [`${url}: ${changes.map((c) => `${c.field} changed`).join(', ')}`, ...a]);
      setSiteOut([
        widgets.length ? `Tools detected on this page: ${widgets.map((w) => `${w.name} (${w.category})`).join(', ')}.` : 'No known support/analytics/payment widgets detected in the page code.',
        ...mentions.map((m) => `Customer claim on page: ${cleanInline(m)}`),
        before ? (changes.length ? `Change alert: ${changes.map((c) => `${c.field}: “${c.before}” → “${c.after}”`).join(' · ')}` : `No change since ${before.takenAt}.`) : 'First snapshot saved. Check again later and Lead Agent will flag title, heading or description changes.',
      ]);
      log('Website check', url);
    } catch {
      setSiteOut(['That site would not let the browser read it directly. Use Website check or wider web search for its public pages — blocked pages are never scraped.']);
    }
  }

  /* grant window inference */
  const [pastDates, setPastDates] = useState('');
  const [windowNote, setWindowNote] = useState('');
  function checkWindow() {
    const past = pastDates.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
    const w = inferGrantWindow({ pastDeadlines: past, todayISO: today() });
    setWindowNote(`${w.label === 'inferred' && w.nextExpected ? `Next window expected around ${w.nextExpected}. ` : ''}${w.note}`);
  }

  /* SEO csv import */
  const [csvText, setCsvText] = useState('');
  const [seoOut, setSeoOut] = useState<string[]>([]);
  function importSeo() {
    const opps = seoOpportunities(parseCsv(csvText));
    setSeoOut(opps.length
      ? opps.map((o) => `${o.term} — ${o.impressions.toLocaleString()} impressions, ${o.clicks} clicks (${o.ctrPct}% CTR)${o.position !== null ? `, position ${o.position}` : ''}. ${o.action}.`)
      : ['No rows recognised. Export Queries or Keywords as CSV from Search Console, Analytics, Semrush or Ahrefs and paste it here.']);
    if (opps.length) log('SEO import', `${opps.length} opportunities`);
  }

  /* learning from real feedback */
  const [learnNote, setLearnNote] = useState('');
  const [pendingWeights, setPendingWeights] = useState<{ relevanceBoost: number; audienceBoost: number } | null>(null);
  async function loadLearning() {
    if (!current) return;
    setLearnNote('Reading your feedback marks…');
    try {
      const sb = requireSupabase();
      const [{ data: fb }, { data: leads }] = await Promise.all([
        sb.from('feedback').select('label').eq('workspace_id', current.id),
        sb.from('leads').select('stage').eq('workspace_id', current.id).is('deleted_at', null),
      ]);
      const rows = (fb ?? []) as { label: string }[];
      const stages = (leads ?? []) as { stage: string }[];
      const counts = {
        relevant: rows.filter((r) => r.label === 'interested').length,
        notRelevant: rows.filter((r) => r.label === 'not_interested').length,
        wrongAudience: rows.filter((r) => r.label === 'wrong_audience').length,
        customers: stages.filter((s) => s.stage === 'customer').length,
        replied: stages.filter((s) => s.stage === 'replied').length,
      };
      const l = outcomeLearning(counts);
      setLearnNote(l.note);
      setPendingWeights(l.ready ? { relevanceBoost: l.relevanceBoost, audienceBoost: l.audienceBoost } : null);
      const anon = anonymisedAggregate({
        optedIn: (() => { try { return JSON.parse(localStorage.getItem('lead-agent:learning-control') ?? '{}').anonymisedLearning === true; } catch { return false; } })(),
        workspaceCount: workspaces.length, counts,
      });
      setLearnNote(`${l.note} Anonymised learning: ${anon.note}${anon.payload ? ` Preview: ${JSON.stringify(anon.payload)}` : ''}`);
    } catch {
      setLearnNote('Could not read feedback right now. Mark leads on the Leads page, then try again.');
    }
  }
  function approveWeights() {
    if (!pendingWeights) return;
    localStorage.setItem(`lead-agent:approved-weights:${wsId}`, JSON.stringify(pendingWeights));
    log('Score learning approved', JSON.stringify(pendingWeights));
    setLearnNote('Approved and saved for this workspace. Lead scores now show the learned adjustment; delete it any time below.');
    setPendingWeights(null);
  }

  /* forecast + retention cohorts */
  const [series, setSeries] = useState('');
  const [forecastNote, setForecastNote] = useState('');
  function runForecast() {
    const values = series.split(/[,\s]+/).map(Number).filter((n) => Number.isFinite(n));
    const f = forecastSeries(values);
    setForecastNote(f ? `Next 3 months: about ${f.next.join(', ')} (trend ${f.trendPerMonth >= 0 ? '+' : ''}${f.trendPerMonth}/month). ${f.note}` : 'Enter at least 3 monthly numbers, oldest first — e.g. leads or customers per month.');
  }
  const [cohortText, setCohortText] = useState('');
  const [arpu, setArpu] = useState('');
  const [cohortNote, setCohortNote] = useState('');
  function runCohorts() {
    const rows = cohortText.split('\n').map((line) => {
      const [month, customers, retained] = line.split(/[,\t]/).map((s) => s.trim());
      return { month: month ?? '', customers: Number(customers) || 0, retained: Number(retained) || 0 };
    }).filter((r) => r.customers > 0);
    const r = retentionCohorts(rows, Number(arpu) || 0);
    setCohortNote(r
      ? `Average retention ${r.avgRetentionPct}% (churn ${r.monthlyChurnPct}%/month, expected stay about ${r.expectedMonths ?? '—'} months)${r.ltv ? `, lifetime value about ${r.ltv.toLocaleString()} per customer` : ''}. ${r.note}`
      : 'One cohort per line: month, customers, still-with-you-next-month. Example: 2026-10, 100, 90');
  }

  /* mention spike */
  const [mentionText, setMentionText] = useState('');
  const [mentionNote, setMentionNote] = useState('');

  /* youtube check */
  const [ytUrl, setYtUrl] = useState('');
  const [ytNote, setYtNote] = useState('');
  async function checkYoutube() {
    const url = youtubeOembedUrl(ytUrl);
    if (!url) { setYtNote('Paste a YouTube video link to check it publicly, or use the search angles below.'); return; }
    try {
      const info = parseYoutubeOembed(await (await fetch(url)).json());
      setYtNote(info ? `Video: “${info.title}” by ${info.author}. Approach the creator with a real, specific message — approve before sending.` : 'YouTube did not return details for that link.');
    } catch { setYtNote('YouTube did not answer. The public search angle below still works.'); }
  }

  /* search budget */
  const budgetKey = `lead-agent:search-budget:${wsId}`;
  const [budget, setBudget] = useState(() => parseBudget(localStorage.getItem(budgetKey), today()));
  const [capInput, setCapInput] = useState('');
  useEffect(() => { setBudget(parseBudget(localStorage.getItem(budgetKey), today())); }, [budgetKey]);
  function saveCap() {
    const cap = Number(capInput);
    const next = { ...budget, monthlyCap: cap > 0 ? Math.floor(cap) : null };
    setBudget(next); localStorage.setItem(budgetKey, JSON.stringify(next));
    log('Search budget', cap > 0 ? `cap ${Math.floor(cap)}/month` : 'cap removed');
  }

  /* data export / delete */
  const [dataNote, setDataNote] = useState('');
  const [confirmDelete, setConfirmDelete] = useState('');
  async function exportMyData() {
    if (!current) return;
    setDataNote('Preparing your data…');
    try {
      const sb = requireSupabase();
      const [leads, searches, feedback] = await Promise.all([
        sb.from('leads').select('*').eq('workspace_id', current.id),
        sb.from('searches').select('*').eq('workspace_id', current.id),
        sb.from('feedback').select('*').eq('workspace_id', current.id),
      ]);
      downloadText(`lead-agent-my-data-${today()}.json`, JSON.stringify({
        workspace: current.name, exportedAt: new Date().toISOString(),
        leads: leads.data ?? [], searches: searches.data ?? [], feedback: feedback.data ?? [],
        activityRecord: audit,
      }, null, 2), 'application/json');
      log('Data export', current.name);
      setDataNote('Downloaded. It contains this workspace’s leads, searches, feedback and your activity record.');
    } catch { setDataNote('Export failed. Please try again.'); }
  }
  async function deleteWorkspaceData() {
    if (!current || confirmDelete !== 'DELETE') { setDataNote('Type DELETE to confirm. This removes this workspace’s leads and saved searches.'); return; }
    setDataNote('Deleting…');
    try {
      const sb = requireSupabase();
      const now = new Date().toISOString();
      const a = await sb.from('leads').update({ deleted_at: now }).eq('workspace_id', current.id).is('deleted_at', null);
      const b = await sb.from('searches').delete().eq('workspace_id', current.id);
      if (a.error || b.error) throw new Error('delete failed');
      log('Workspace data deleted', current.name);
      setConfirmDelete('');
      setDataNote('Done: leads removed and saved searches deleted for this workspace. Your account and other workspaces are untouched. Full account deletion still needs support confirmation so nobody can delete your account by accident.');
    } catch { setDataNote('Delete did not finish. Nothing was half-claimed — try again or export first.'); }
  }

  return (
    <>
      <Card>
        <h2 className="font-semibold">Directories and grant portals — live public sources</h2>
        <p className="mt-1 text-sm text-mist-300">YC companies, universities, charities/nonprofits and Grants.gov are checked live from their public data. F6S, EU, Devex and similar have no public API, so you get their official search page — never scraped.</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <div className="min-w-56 flex-1"><Field label="Search words (or country for universities)"><input value={dirQ} onChange={(e) => setDirQ(e.target.value)} placeholder="e.g. customer support, Nigeria, education" /></Field></div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => void runDirectory('yc')}>YC companies</Button>
          <Button variant="ghost" onClick={() => void runDirectory('uni')}>Universities</Button>
          <Button variant="ghost" onClick={() => void runDirectory('charity')}>Charities</Button>
          <Button variant="ghost" onClick={() => void runDirectory('grantsgov')}>Grants.gov live</Button>
        </div>
        {dirNote ? <p className="mt-2 text-sm text-mist-300" role="status">{cleanInline(dirNote)}</p> : null}
        <Hits hits={dirHits} />
        <div className="mt-4 flex flex-wrap gap-2">
          {PORTAL_ROUTES.map((p) => (
            <a key={p.name} className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-4 py-2 text-sm hover:border-teal-glow/60"
              href={p.searchUrl(dirQ || 'startup grant')} target="_blank" rel="noreferrer" title={p.note}>{p.name}</a>
          ))}
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
          <Field label="Past deadlines for a recurring grant (comma separated)"><input value={pastDates} onChange={(e) => setPastDates(e.target.value)} placeholder="2025-01-15, 2026-01-15" /></Field>
          <div className="self-end"><Button variant="ghost" onClick={checkWindow}>Infer next window</Button></div>
        </div>
        {windowNote ? <p className="mt-2 text-sm text-mist-300">{cleanInline(windowNote)}</p> : null}
      </Card>

      <Card>
        <h2 className="font-semibold">Who uses a competitor + website and rival change alerts</h2>
        <p className="mt-1 text-sm text-mist-300">Reads a public page you name: support/analytics/payment widgets in its code, customer claims stated on the page, and a snapshot. Check again later — title, heading or description changes become alerts here.</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <div className="min-w-56 flex-1"><Field label="Website"><input value={siteUrl} onChange={(e) => setSiteUrl(e.target.value)} placeholder="competitor.com" /></Field></div>
          <div className="self-end"><Button onClick={() => void checkSite()}>Check page</Button></div>
        </div>
        {siteOut.length ? <ul className="mt-3 space-y-1 text-sm text-mist-300">{siteOut.map((l, i) => <li key={i}>{cleanInline(l)}</li>)}</ul> : null}
        {alerts.length ? <ul className="mt-3 space-y-1 text-sm"><li className="font-semibold">Change alerts</li>{alerts.map((a, i) => <li key={i}>{cleanInline(a)}</li>)}</ul> : null}
        {Object.keys(snaps).length ? <p className="mt-2 text-sm text-mist-400">Watching {Object.keys(snaps).length} page snapshot(s) in this workspace. Alerts show when you re-check; daily saved searches already auto-run at 7am.</p> : null}
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
          <Field label="Rival mentions per check (oldest first)"><input value={mentionText} onChange={(e) => setMentionText(e.target.value)} placeholder="2, 3, 2, 20" /></Field>
          <div className="self-end"><Button variant="ghost" onClick={() => setMentionNote(mentionSpike(mentionText.split(/[,\s]+/).map(Number).filter(Number.isFinite)).note)}>Spot a spike</Button></div>
        </div>
        {mentionNote ? <p className="mt-2 text-sm text-mist-300">{cleanInline(mentionNote)}</p> : null}
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Search Console / Analytics / Semrush / Ahrefs — import</h2>
          <p className="mt-1 text-sm text-mist-300">No account connection needed: export Queries/Keywords as CSV from your own account and paste it. Lead Agent finds almost-ranking and low-click opportunities. PageSpeed above stays live.</p>
          <div className="mt-3"><Field label="Paste CSV export"><textarea rows={5} value={csvText} onChange={(e) => setCsvText(e.target.value)} placeholder={'Query,Clicks,Impressions,Position'} /></Field></div>
          <div className="mt-3"><Button onClick={importSeo}>Find opportunities</Button></div>
          {seoOut.length ? <ul className="mt-3 space-y-1 text-sm text-mist-300">{seoOut.map((l, i) => <li key={i}>{cleanInline(l)}</li>)}</ul> : null}
        </Card>
        <Card>
          <h2 className="font-semibold">Score learning from your real outcomes</h2>
          <p className="mt-1 text-sm text-mist-300">Reads your Relevant / Not relevant / Wrong audience marks plus Replied and Customer leads. Suggestions only — scores change only if you approve.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => void loadLearning()}>Learn from my outcomes</Button>
            {pendingWeights ? <Button onClick={approveWeights}>Approve score change</Button> : null}
            <Button variant="ghost" onClick={() => { localStorage.removeItem(`lead-agent:approved-weights:${wsId}`); log('Score learning removed', wsId); setLearnNote('Learned adjustment removed. Scores are back to the standard rubric.'); }}>Remove learned adjustment</Button>
          </div>
          {learnNote ? <p className="mt-3 text-sm text-mist-300">{cleanInline(learnNote)}</p> : null}
        </Card>
        <Card>
          <h2 className="font-semibold">Forecast from your monthly numbers</h2>
          <p className="mt-1 text-sm text-mist-300">Leads, customers or revenue per month, oldest first. Trend scenario with confidence — never a guarantee.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
            <Field label="Monthly numbers"><input value={series} onChange={(e) => setSeries(e.target.value)} placeholder="10, 14, 19, 25, 31" /></Field>
            <div className="self-end"><Button onClick={runForecast}>Forecast</Button></div>
          </div>
          {forecastNote ? <p className="mt-3 text-sm text-mist-300">{cleanInline(forecastNote)}</p> : null}
        </Card>
        <Card>
          <h2 className="font-semibold">Retention cohorts and lifetime value</h2>
          <p className="mt-1 text-sm text-mist-300">One line per month: month, customers, still with you next month.</p>
          <div className="mt-3 grid gap-3">
            <Field label="Cohorts"><textarea rows={3} value={cohortText} onChange={(e) => setCohortText(e.target.value)} placeholder={'2026-10, 100, 90\n2026-11, 120, 102'} /></Field>
            <Field label="Monthly revenue per customer (optional)"><input inputMode="decimal" value={arpu} onChange={(e) => setArpu(e.target.value)} /></Field>
          </div>
          <div className="mt-3"><Button onClick={runCohorts}>Calculate retention</Button></div>
          {cohortNote ? <p className="mt-3 text-sm text-mist-300">{cleanInline(cohortNote)}</p> : null}
        </Card>
      </div>

      <Card>
        <h2 className="font-semibold">YouTube, Quora, Indie Hackers, Discord, OLX</h2>
        <p className="mt-1 text-sm text-mist-300">Public indexed search angles — private Discord servers and logged-in pages are never scraped. Paste a YouTube link to verify a video publicly.</p>
        <div className="mt-3 flex flex-wrap gap-3">
          <div className="min-w-56 flex-1"><Field label="YouTube video link"><input value={ytUrl} onChange={(e) => setYtUrl(e.target.value)} placeholder="https://youtu.be/…" /></Field></div>
          <div className="self-end"><Button variant="ghost" onClick={() => void checkYoutube()}>Check video</Button></div>
        </div>
        {ytNote ? <p className="mt-2 text-sm text-mist-300">{cleanInline(ytNote)}</p> : null}
        <ul className="mt-3 space-y-2 text-sm">
          {SOCIAL_ROUTES.map((r) => (
            <li key={r.name} className="flex flex-wrap items-center gap-2">
              <strong>{r.name}</strong><span className="text-mist-400">{r.note}</span>
              <Link className="ml-auto font-semibold text-teal-glow hover:underline"
                to={`/searches?goal=${encodeURIComponent(r.query('looking for help alternative'))}&autorun=1`}>Search public posts</Link>
            </li>
          ))}
        </ul>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Search budget for this workspace</h2>
          <p className="mt-1 text-sm text-mist-300">{cleanInline(budgetCheck(budget).note)} Used this month: {budget.used}. Runs stop at your cap; daily auto-runs still follow your saved searches.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
            <Field label="Monthly search cap (blank = no cap)"><input inputMode="numeric" value={capInput} onChange={(e) => setCapInput(e.target.value)} placeholder={budget.monthlyCap ? String(budget.monthlyCap) : 'You set it'} /></Field>
            <div className="self-end"><Button onClick={saveCap}>Save cap</Button></div>
          </div>
        </Card>
        <Card>
          <h2 className="font-semibold">Lead Agent for other AI tools (MCP)</h2>
          <p className="mt-1 text-sm text-mist-300">Tools ready: {MCP_TOOLS.map((t) => t.name).join(', ')}. Agency mode already works (one workspace per client). Copy this config into your AI tool and run the connector with your own key — hosted deployment still needs your server and key, so it is not faked as live.</p>
          <div className="mt-3"><Button variant="ghost" onClick={() => { void navigator.clipboard?.writeText(mcpConfigSnippet()); log('MCP config copied', ''); }}>Copy connector config</Button></div>
        </Card>
      </div>

      <Card>
        <h2 className="font-semibold">Your data and activity record</h2>
        <p className="mt-1 text-sm text-mist-300">Export everything in this workspace, see your activity record, or delete this workspace’s leads and saved searches. The activity record lives in this browser and records actions taken here.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button onClick={() => void exportMyData()}>Export my data</Button>
          <Button variant="ghost" onClick={() => downloadText(`lead-agent-activity-${today()}.csv`, auditCsv(audit), 'text/csv')}>Download activity record</Button>
        </div>
        {audit.length ? (
          <ul className="mt-3 space-y-1 text-sm text-mist-300">
            {audit.slice(0, 8).map((e, i) => <li key={i}>{e.at.slice(0, 10)} — <strong>{cleanInline(e.action)}</strong> {cleanInline(e.detail)}</li>)}
          </ul>
        ) : <p className="mt-2 text-sm text-mist-400">No activity recorded yet in this browser.</p>}
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
          <Field label="Type DELETE to remove this workspace’s leads and saved searches"><input value={confirmDelete} onChange={(e) => setConfirmDelete(e.target.value)} placeholder="DELETE" /></Field>
          <div className="self-end"><Button variant="danger" onClick={() => void deleteWorkspaceData()}>Delete workspace data</Button></div>
        </div>
        {dataNote ? <p className="mt-2 text-sm text-mist-300" role="status">{cleanInline(dataNote)}</p> : null}
      </Card>
    </>
  );
}
