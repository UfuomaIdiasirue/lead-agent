import { useEffect, useMemo, useState } from 'react';
import { friendlyError } from '../lib/friendlyError';
import { cleanInline } from '../lib/markdown';
import { Link } from 'react-router-dom';
import { Button, Card, Field } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { downloadText, exportFilename } from '../lib/s4';
import { requireSupabase } from '../lib/supabase';
import { SPEC_AUDIT, audienceEstimate, buyerKeywords, geoDemand, lookalikeQueries, specSummary, visibilityCsv, type SpecStatus, type VisibilityCheck } from '../lib/specAudit';
import { displayName, formatDate, plural } from '../lib/format';

const LABEL: Record<SpecStatus, string> = { done: 'Done', partial: 'Partial', missing: 'Missing', setup: 'Setup needed' };
const COLOR: Record<SpecStatus, string> = { done: 'bg-teal-900 text-teal-200', partial: 'bg-amber-900 text-amber-200', missing: 'bg-red-950 text-red-200', setup: 'bg-navy-700 text-mist-200' };

function PdfAudit() {
  const { current } = useWorkspace();
  const [filter, setFilter] = useState<'all' | SpecStatus>('all');
  const [seed, setSeed] = useState(''); const [customer, setCustomer] = useState(''); const [trait, setTrait] = useState('');
  const [reach, setReach] = useState(''); const [matchPct, setMatchPct] = useState(''); const [intentPct, setIntentPct] = useState('');
  const [geo, setGeo] = useState<{ country: string; count: number }[]>([]);
  const key = `lead-agent-visibility-${current?.id ?? 'none'}`;
  const [checks, setChecks] = useState<VisibilityCheck[]>(() => { try { return JSON.parse(localStorage.getItem(key) ?? '[]'); } catch { return []; } });
  const [vq, setVq] = useState(''); const [vNote,setVNote]=useState(''); const [vp, setVp] = useState('ChatGPT search'); const [vm, setVm] = useState(false);
  useEffect(() => { try { setChecks(JSON.parse(localStorage.getItem(key) ?? '[]')); } catch { setChecks([]); } }, [key]);
  useEffect(() => {
    if (!current) return;
    requireSupabase().from('leads').select('country').eq('workspace_id', current.id).is('deleted_at', null).limit(1000)
      .then(({ data }) => setGeo(geoDemand((data ?? []) as { country?: string | null }[])));
  }, [current]);
  const s = specSummary();
  const items = useMemo(() => SPEC_AUDIT.filter(i => filter === 'all' || i.status === filter), [filter]);
  const est = audienceEstimate(Number(reach) || 0, Number(matchPct) || 0, Number(intentPct) || 0);
  function addCheck() {
    if (!vq.trim()) { setVNote('Type the search question first.'); return; } setVNote('Check recorded.');
    const next = [{ query: vq.trim(), platform: vp, mentioned: vm, date: new Date().toISOString().slice(0, 10), note: 'Sampled manual check' }, ...checks];
    setChecks(next); localStorage.setItem(key, JSON.stringify(next)); setVq('');
  }
  return (
    <div className="space-y-5">
      <div><h2 className="text-lg font-bold">Lead Agent build check</h2>
      <p className="text-sm text-mist-300">How much of Lead Agent is built.</p></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {([['Total features', s.total], ['Done', s.done], ['Partial', s.partial], ['Setup needed', s.setup], ['Missing', s.missing]] as const).map(([k, v]) => (
          <Card key={k}><p className="text-xs uppercase tracking-wide text-mist-400">{k}</p><p className="text-2xl font-bold">{v}</p></Card>))}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
        {(['all', 'done', 'partial', 'setup', 'missing'] as const).map(f => (
          <Button key={f} variant={filter === f ? 'primary' : 'ghost'} onClick={() => setFilter(f)}>{f === 'all' ? 'All' : LABEL[f]}</Button>))}
      </div>
      <Card><div className="overflow-x-auto"><table className="w-full min-w-[36rem] text-left text-sm">
        <caption className="sr-only">Features and status</caption>
        <thead><tr><th scope="col" className="py-2 pr-3">Area</th><th scope="col" className="py-2 pr-3">Feature</th><th scope="col" className="py-2 pr-3">Status</th><th scope="col" className="py-2">Note</th></tr></thead>
        <tbody>{items.map(i => (<tr key={i.area + i.feature} className="border-t border-navy-700 align-top">
          <td className="py-2 pr-3 font-medium">{cleanInline(i.area)}</td><td className="py-2 pr-3">{cleanInline(i.feature)}</td>
          <td className="py-2 pr-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${COLOR[i.status]}`}>{LABEL[i.status]}</span></td>
          <td className="py-2 text-mist-300">{cleanInline(String(i.note ?? ''))}</td></tr>))}</tbody></table></div></Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card><h2 className="font-semibold">Buyer keywords</h2>
          <Field label="Your product or competitor"><input value={seed} onChange={e => setSeed(e.target.value)} placeholder="e.g. staff wellbeing tool" /></Field>
          <ul className="mt-3 space-y-1 text-sm">{buyerKeywords(seed).map(k => <li key={k}><Link className="text-teal-glow hover:underline" to={`/searches?goal=${encodeURIComponent(k)}&mode=customers&autorun=1`}>{k}</Link></li>)}</ul>
          <h2 className="mt-5 font-semibold">Lookalike finder</h2>
          <div className="grid gap-3 sm:grid-cols-2"><Field label="Existing customer"><input value={customer} onChange={e => setCustomer(e.target.value)} /></Field>
          <Field label="Trait (industry/country)"><input value={trait} onChange={e => setTrait(e.target.value)} /></Field></div>
          <ul className="mt-3 space-y-1 text-sm">{lookalikeQueries(customer, trait).map(k => <li key={k}><Link className="text-teal-glow hover:underline" to={`/searches?goal=${encodeURIComponent(k)}&mode=customers&autorun=1`}>{k}</Link></li>)}</ul></Card>

        <Card><h2 className="font-semibold">Demand by country</h2>
          {geo.length ? <ul className="mt-2 space-y-1 text-sm">{geo.slice(0, 12).map(g => <li key={g.country} className="flex justify-between gap-3"><span>{cleanInline(String(g.country ?? ''))}</span><strong>{g.count}</strong></li>)}</ul>
          : <p className="mt-2 text-sm text-mist-300">No leads yet in this workspace.</p>}
          <h2 className="mt-5 font-semibold">Audience size estimator</h2>
          <p className="text-xs text-mist-400">Estimate from your inputs only.</p>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            <Field label="Reachable people"><input inputMode="numeric" value={reach} onChange={e => setReach(e.target.value)} /></Field>
            <Field label="Match %"><input inputMode="numeric" value={matchPct} onChange={e => setMatchPct(e.target.value)} /></Field>
            <Field label="In-market %"><input inputMode="numeric" value={intentPct} onChange={e => setIntentPct(e.target.value)} /></Field></div>
          <p className="mt-3 text-sm">Matched: <strong>{est.matched.toLocaleString()}</strong> · In-market now: <strong>{est.inMarket.toLocaleString()}</strong></p></Card>
      </div>

      <Card><h2 className="font-semibold">AI search visibility</h2>
        <p className="text-sm text-mist-300">Record results per platform. A sample only, not a ranking guarantee.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Query"><input value={vq} onChange={e => setVq(e.target.value)} placeholder="best tool for…" /></Field>
          <Field label="Platform"><select value={vp} onChange={e => setVp(e.target.value)}>{['ChatGPT search','Claude','Perplexity','Google AI','Bing/Copilot','GitHub search'].map(p => <option key={p}>{p}</option>)}</select></Field>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={vm} onChange={e => setVm(e.target.checked)} /> We were mentioned</label>
          <Button onClick={addCheck}>Record check</Button></div>{vNote?<p className="mt-2 text-sm" role="status">{vNote}</p>:null}
        {checks.length ? <><ul className="mt-3 space-y-1 text-sm">{checks.slice(0, 20).map((c, i) => <li key={i}>{formatDate(c.date)} · {c.platform} · “{c.query}” — {c.mentioned ? 'mentioned' : 'not mentioned'}</li>)}</ul>
        <Button variant="ghost" className="mt-3" onClick={() => downloadText(exportFilename('visibility-checks', 'csv'), visibilityCsv(checks), 'text/csv')}>Export CSV</Button></> : null}
      </Card>
    </div>
  );
}


import { diffSnapshots, extractFeatures, fetchPageText, normaliseUrl, suggestFeatures, type FeatureChange, type SiteFeatures } from '../lib/featureIdeas';

const isExampleSite = (v: string) => /example\.(com|org|net)/i.test(v);
const isLeadAgentSite = (v: string) => /lead-agent\.pages\.dev|github\.io\/lead-agent/i.test(v);

export default function SpecPage() {
  const { current, businesses } = useWorkspace();
  const business = businesses[0] ?? null;
  const storeKey = `lead-agent:feature-watch:${current?.id ?? 'none'}`;
  const [ownUrl, setOwnUrl] = useState(business?.website_url ?? '');
  const [competitorText, setCompetitorText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [own, setOwn] = useState<SiteFeatures | null>(null);
  const [rivals, setRivals] = useState<SiteFeatures[]>([]);
  const [changes, setChanges] = useState<FeatureChange[]>([]);
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const [namedOnly, setNamedOnly] = useState<string[]>([]);

  const businessIsLeadAgent = /lead ?agent/i.test(business?.name ?? '');
  useEffect(() => {
    // Your company website comes from your workspace profile — an old
    // Lead Agent address left in the box is replaced, never kept as
    // "your site" for another company.
    if (business?.website_url && !isLeadAgentSite(business.website_url)
      && (!ownUrl || isLeadAgentSite(ownUrl)))
      setOwnUrl(business.website_url);
    else if (!businessIsLeadAgent && isLeadAgentSite(ownUrl)
      && (!business?.website_url || isLeadAgentSite(business.website_url)))
      setOwnUrl('');
  }, [business?.website_url, businessIsLeadAgent]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storeKey) ?? 'null') as { at?: string; rivals?: SiteFeatures[]; own?: SiteFeatures; competitorText?: string } | null;
      if (saved?.at) setLastChecked(saved.at);
      // Display guards for stale saved data: example.com is never a
      // competitor, and Lead Agent is not your company site.
      if (saved?.rivals?.length) setRivals(saved.rivals.filter((r) => !isExampleSite(r.url)));
      if (saved?.own && !isExampleSite(saved.own.url)
        && !(isLeadAgentSite(saved.own.url) && !/lead ?agent/i.test(saved.own.name)))
        setOwn(saved.own);
      if (saved?.competitorText)
        setCompetitorText(saved.competitorText.split(/[\n,]/).map((x) => x.trim())
          .filter((x) => x && !isExampleSite(x)).join('\n'));
    } catch { /* fresh start */ }
  }, [storeKey]);

  const suggestions = own && rivals.length ? suggestFeatures(own, rivals).filter((x) => !x.sourceUrl || !isExampleSite(x.sourceUrl)) : [];
  const today = new Date().toISOString().slice(0, 10);
  const checkedToday = lastChecked?.slice(0, 10) === today;

  async function checkNow() {
    const ownClean = normaliseUrl(ownUrl);
    if (!ownClean) { setError('Add your company website first, for example your-company.com'); return; }
    const typed = competitorText.split(/[\n,]/).map((x) => x.trim())
      .filter((x) => x && !isExampleSite(x));
    const fromBusiness = (business?.competitors ?? []).map((x) => x.trim())
      .filter((x) => x && !isExampleSite(x));
    const all = [...new Set([...typed, ...fromBusiness])];
    const rivalUrls: { name: string; url: string }[] = [];
    const names: string[] = [];
    for (const entry of all) {
      const url = normaliseUrl(entry);
      if (url && /\./.test(entry)) rivalUrls.push({ name: entry.replace(/^https?:\/\//, '').replace(/\/.*$/, ''), url });
      else names.push(entry);
    }
    setNamedOnly(names);
    if (!rivalUrls.length) {
      setError(names.length
        ? `Add websites for ${names.join(', ')}, one per line.`
        : 'Add at least one competitor website above, one per line.');
      return;
    }
    setBusy(true); setError(null);
    try {
      const previous = (() => {
        try { return (JSON.parse(localStorage.getItem(storeKey) ?? 'null') as { rivals?: SiteFeatures[] } | null)?.rivals ?? []; }
        catch { return []; }
      })();
      const ownText = await fetchPageText(ownClean);
      const ownSite = extractFeatures(business?.name || 'Your company', ownClean, ownText);
      const rivalSites: SiteFeatures[] = [];
      const failed: string[] = [];
      for (const r of rivalUrls.slice(0, 6)) {
        try { rivalSites.push(extractFeatures(r.name, r.url, await fetchPageText(r.url))); }
        catch { failed.push(r.name); }
      }
      if (!rivalSites.length) throw new Error('Competitor websites could not be read. Check the addresses and try again.');
      setOwn(ownSite); setRivals(rivalSites);
      setChanges(diffSnapshots(previous, rivalSites));
      const at = new Date().toISOString();
      setLastChecked(at);
      localStorage.setItem(storeKey, JSON.stringify({ at, own: ownSite, rivals: rivalSites, competitorText }));
      if (failed.length) setError(`Could not read: ${failed.join(', ')}. The rest are shown below.`);
    } catch (e) {
      setError(friendlyError(e));
    } finally { setBusy(false); }
  }

  const groups = [
    ['add', 'Add these features', 'Competitors mention these. You do not.'],
    ['improve', 'Improve / shout about these', 'Make these clearer.'],
    ['remove', 'Remove these', 'Things that may stop people buying.'],
  ] as const;

  return (
    <div className="space-y-5">
      <div>
        <h1>Feature ideas from competitors</h1>
        <p className="mt-1 text-sm text-mist-300">
          Compare your site with competitors. Get features to add, improve or remove, with sources.
        </p>
        {lastChecked ? (
          <p className="mt-1 text-xs text-mist-400">
            Last checked {formatDate(lastChecked)}{checkedToday ? ' (today)' : ' — check again today.'}
          </p>
        ) : null}
      </div>

      <Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="Your company website" hint={business?.website_url && !isLeadAgentSite(business.website_url) ? `From your business profile: ${displayName(business.name)}` : business ? 'Your profile website is not stated — type your company website.' : 'Paste your website address.'}>
            <input value={ownUrl} onChange={(e) => setOwnUrl(e.target.value)} placeholder="e.g. your-company.com" />
          </Field>
          <Field label="Competitor websites (one per line)" hint="One website per line.">
            <textarea rows={3} value={competitorText} onChange={(e) => setCompetitorText(e.target.value)}
              placeholder={'Add a competitor website, one per line'} />
          </Field>
        </div>
        {(business?.competitors ?? []).filter((x) => !isExampleSite(x)).length ? (
          <p className="mt-2 text-xs text-mist-400">Competitors on your profile: {(business?.competitors ?? []).filter((x) => !isExampleSite(x)).join(', ')}</p>
        ) : (
          <p className="mt-2 text-xs text-mist-400">Add a competitor website above to compare.</p>
        )}
        {namedOnly.length ? <p className="mt-2 text-xs text-amber-200">Add websites for: {namedOnly.join(', ')}</p> : null}
        {error ? <p className="mt-3 rounded-lg border border-amber-900 bg-amber-950/40 px-3 py-2 text-sm text-amber-200" role="alert">{error}</p> : null}
        <Button className="mt-4" disabled={busy} onClick={() => void checkNow()}>
          {busy ? 'Reading websites…' : checkedToday ? 'Check again now' : 'Check today — what changed?'}
        </Button>
      </Card>

      {changes.length ? (
        <Card className="border-teal-800">
          <h2 className="font-semibold text-teal-glow">Competitor changes since last check</h2>
          <ul className="mt-2 space-y-2 text-sm">
            {changes.map((c) => (
              <li key={c.url}>
                <strong>{c.competitor}</strong> ({formatDate(c.fromDate)} to {formatDate(c.toDate)}):{' '}
                {c.added.length ? <>added <strong>{c.added.join(', ')}</strong>. </> : null}
                {c.removed.length ? <>removed <strong>{c.removed.join(', ')}</strong>. </> : null}
                <a className="text-teal-glow hover:underline" href={c.url} target="_blank" rel="noreferrer">Source</a>
              </li>
            ))}
          </ul>
        </Card>
      ) : rivals.length ? (
        <p className="rounded-lg border border-navy-700 bg-navy-900/60 px-3 py-2 text-sm text-mist-300">
          No changes since the last check.
        </p>
      ) : null}

      {own && rivals.length ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[own, ...rivals].map((site) => (
              <Card key={site.url}>
                <p className="font-semibold">{displayName(site.name)}</p>
                <a className="break-all text-xs text-teal-glow hover:underline" href={site.url} target="_blank" rel="noreferrer">{site.url}</a>
                <p className="mt-1 text-xs text-mist-400">Checked {formatDate(site.checkedAt)} · {plural(site.features.length, 'feature')} mentioned</p>
              </Card>
            ))}
          </div>
          {groups.map(([action, title, hint]) => {
            const items = suggestions.filter((x) => x.action === action);
            if (!items.length) return null;
            return (
              <section key={action} aria-label={title}>
                <h2 className="text-lg font-bold">{title} ({items.length})</h2>
                <p className="text-sm text-mist-400">{hint}</p>
                <ul className="mt-3 grid gap-3 md:grid-cols-2">
                  {items.map((item, i) => (
                    <li key={`${item.feature}-${i}`} className="rounded-2xl border border-navy-700 bg-navy-900 p-4">
                      <p className="font-semibold">{item.label}</p>
                      <p className="mt-1 text-sm text-mist-300">{item.why}</p>
                      {item.evidence ? <blockquote className="mt-2 border-l-2 border-teal-800 pl-2 text-xs text-mist-400">“{item.evidence}”</blockquote> : null}
                      {item.sourceUrl ? (
                        <a className="mt-2 inline-block text-xs font-semibold text-teal-glow hover:underline" href={item.sourceUrl} target="_blank" rel="noreferrer">
                          See source website
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </>
      ) : (
        <Card>
          <h2 className="font-semibold">How it works</h2>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-mist-300">
            <li>Your site and competitors' public pages are read.</li>
            <li>Mentioned features are compared.</li>
            <li>You get Add, Improve and Remove ideas with sources.</li>
            <li>Check daily for competitor changes.</li>
          </ol>
        </Card>
      )}

      <details className="rounded-2xl border border-navy-700 bg-navy-900/60 px-4 py-2">
        <summary>Lead Agent build check (owner only)</summary>
        <div className="pb-4 pt-2"><PdfAudit /></div>
      </details>
    </div>
  );
}
