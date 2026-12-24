import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useWorkspace } from '../context/WorkspaceContext';
import { Button, Card, Field } from './ui';
import { cleanInline } from '../lib/markdown';
import { downloadText } from '../lib/s4';
import { parseCsv, seoOpportunities, type PageSnapshot } from '../lib/partials';
import {
  SETUP_WIZARDS, validateSetupField, wizardProgress, setupConfigSnippet, setupChecklistText,
  dohUrl, parseDoh, domainDnsChecks, summariseDns, parseManualListing, parseReplyPaste,
  parseReviewImport, parsePortalImport, seoCompare, seoActionPlanCsv, dueForRecheck,
  mergeAlerts, anonPayloadGuard, consentReceipt, socialRoutePack, extractChannelId,
  parseYoutubeRss, mcpClientConfigs, localPurgeKeys, accountDeletionPlan,
  type AlertItem,
} from '../lib/deepen';
import { youtubeChannelRss } from '../lib/partials';

const today = () => new Date().toISOString().slice(0, 10);
type WizardState = Record<string, { done: boolean[]; value: string }>;

function copyText(text: string, setNote: (s: string) => void) {
  void navigator.clipboard?.writeText(text).then(
    () => setNote('Copied. Secret values are placeholders — fill them only in advanced setup.'),
    () => setNote('Copy did not work in this browser. Select the text and copy it yourself.'),
  );
}

export default function DeepenPanel() {
  const { current } = useWorkspace();
  const wsId = current?.id ?? 'none';
  const wizardKey = `lead-agent:setup-wizards:${wsId}`;
  const [wizards, setWizards] = useState<WizardState>(() => {
    try { return JSON.parse(localStorage.getItem(wizardKey) ?? '{}'); } catch { return {}; }
  });
  useEffect(() => {
    try { setWizards(JSON.parse(localStorage.getItem(wizardKey) ?? '{}')); } catch { setWizards({}); }
  }, [wizardKey]);
  const [wizardNote, setWizardNote] = useState('');
  const [openWizard, setOpenWizard] = useState<string | null>(null);
  const nextWizard = SETUP_WIZARDS.find((w) => (wizards[w.id]?.done.filter(Boolean).length ?? 0) < w.steps.length);
  function updateWizard(id: string, patch: Partial<{ done: boolean[]; value: string }>) {
    setWizards((prev) => {
      const next = { ...prev, [id]: { done: prev[id]?.done ?? [], value: prev[id]?.value ?? '', ...patch } };
      localStorage.setItem(wizardKey, JSON.stringify(next));
      return next;
    });
  }
  const totalSteps = SETUP_WIZARDS.reduce((a, w) => a + w.steps.length, 0);
  const doneSteps = SETUP_WIZARDS.reduce((a, w) => a + (wizards[w.id]?.done.filter(Boolean).length ?? 0), 0);

  /* DNS checker */
  const [domain, setDomain] = useState('');
  const [selector, setSelector] = useState('');
  const [dnsOut, setDnsOut] = useState<string[]>([]);
  const [dnsBusy, setDnsBusy] = useState(false);
  async function checkDns() {
    const checks = domainDnsChecks(domain, selector);
    if (!checks.length) { setDnsOut(['Enter your domain first, like yourdomain.com.']); return; }
    setDnsBusy(true); setDnsOut(['Checking public DNS records…']);
    const lines: string[] = [];
    for (const check of checks) {
      try {
        const res = await fetch(dohUrl(check.name, check.type));
        lines.push(summariseDns(check, parseDoh(await res.json())));
      } catch {
        lines.push(`${check.label}: the public DNS checker did not answer. Try again later.`);
      }
    }
    setDnsOut(lines); setDnsBusy(false);
  }

  /* Paste-imports */
  const [importKind, setImportKind] = useState<'listing' | 'reply' | 'reviews' | 'portal'>('listing');
  const [importText, setImportText] = useState('');
  const [importOut, setImportOut] = useState<string[]>([]);
  function runImport() {
    if (importKind === 'listing') {
      const hit = parseManualListing(importText, 'Pasted by you');
      setImportOut(hit ? [
        `Title: ${hit.title}`,
        hit.price ? `Price in text: ${hit.price}` : 'No price stated in the text.',
        hit.urls.length ? `Links: ${hit.urls.join(' · ')}` : 'No link in the text.',
        hit.contactInText ? `Contact stated in the text you pasted: ${hit.contactInText}. Only contact them if the listing invites it.` : 'No contact stated — apply through the listing page itself.',
        hit.summary ? `Summary: ${hit.summary}` : '',
        'You opened and pasted this yourself, so nothing was scraped. Save it as a lead from Find people with an approach plan.',
      ].filter(Boolean) : ['Paste the full listing text (title first line) from Craigslist, Telegram or Reddit.']);
    } else if (importKind === 'reply') {
      const r = parseReplyPaste(importText);
      setImportOut([
        r.from ? `From: ${r.from}` : 'No sender found in the pasted text.',
        r.subject ? `Subject: ${r.subject}` : '',
        `Mood: ${r.mood}. Suggested stage: ${r.suggestedStage}.`,
        r.note,
      ].filter(Boolean));
    } else if (importKind === 'reviews') {
      const r = parseReviewImport(importText);
      setImportOut([r.note, ...r.unhappy.slice(0, 5).map((u) => `${u.rating ? `${u.rating} stars — ` : ''}${u.text}${u.themes.length ? ` (themes: ${u.themes.join(', ')})` : ''}`)]);
    } else {
      const hits = parsePortalImport(importText);
      setImportOut(hits.length
        ? [`${hits.length} opportunit${hits.length === 1 ? 'y' : 'ies'} read, duplicates removed.`, ...hits.slice(0, 10).map((h) => `${h.name}${h.deadline ? ` — deadline ${h.deadline}` : ''}${h.url ? ` — ${h.url}` : ''}`)]
        : ['Paste portal results, one per line (name, link, deadline) or a CSV with name,url,deadline columns.']);
    }
  }

  /* SEO compare */
  const [seoNow, setSeoNow] = useState('');
  const [seoBefore, setSeoBefore] = useState('');
  const [seoCompareOut, setSeoCompareOut] = useState<string[]>([]);
  function runSeoCompare() {
    const changes = seoCompare(parseCsv(seoNow), parseCsv(seoBefore));
    setSeoCompareOut(changes.length
      ? changes.map((c) => `${c.term} — clicks ${c.clicksBefore} → ${c.clicksNow}${c.changePct !== null ? ` (${c.changePct >= 0 ? '+' : ''}${c.changePct}%)` : ''}. ${c.note}.`)
      : ['Paste this period and last period CSV exports (Query,Clicks columns) to compare.']);
  }
  function downloadSeoPlan() {
    const opps = seoOpportunities(parseCsv(seoNow));
    if (!opps.length) { setSeoCompareOut(['Paste the current-period CSV first, then download the action plan.']); return; }
    downloadText(`lead-agent-seo-action-plan-${today()}.csv`, seoActionPlanCsv(opps), 'text/csv');
  }

  /* Monitoring inbox */
  const [everyDays, setEveryDays] = useState(7);
  const alertsKey = `lead-agent:alerts:${wsId}`;
  const [alerts, setAlerts] = useState<AlertItem[]>(() => {
    try { return JSON.parse(localStorage.getItem(alertsKey) ?? '[]'); } catch { return []; }
  });
  const watched = useMemo(() => {
    try {
      const snaps = JSON.parse(localStorage.getItem(`lead-agent:snapshots:${wsId}`) ?? '{}') as Record<string, PageSnapshot>;
      return Object.values(snaps);
    } catch { return []; }
  }, [wsId, alerts]);
  function refreshDue() {
    const due = watched.filter((s) => dueForRecheck(s.takenAt, everyDays, today()));
    const fresh = due.map((s) => `Due to re-check: ${s.url} (last checked ${s.takenAt}). Use the website check above to spot title, heading or description changes.`);
    const next = mergeAlerts(alerts, fresh, today());
    setAlerts(next); localStorage.setItem(alertsKey, JSON.stringify(next));
    if (!fresh.length) {
      const calm = mergeAlerts(alerts, [`All ${watched.length} watched page(s) checked within ${everyDays} days. Nothing due today.`], today());
      setAlerts(calm); localStorage.setItem(alertsKey, JSON.stringify(calm));
    }
  }
  const [notifyNote, setNotifyNote] = useState('');
  async function enableNotifications() {
    if (!('Notification' in window)) { setNotifyNote('This browser does not support notifications. Alerts still show in this inbox.'); return; }
    const permission = await Notification.requestPermission();
    setNotifyNote(permission === 'granted'
      ? 'Browser notifications allowed. Alerts still live in this inbox; email or push alerts need the email setup above.'
      : 'Notifications not allowed. Alerts still show in this inbox whenever you open Lead Agent.');
  }

  /* Social pack + YouTube RSS */
  const [topic, setTopic] = useState('');
  const [channelText, setChannelText] = useState('');
  const [rssOut, setRssOut] = useState<string[]>([]);
  async function checkChannel() {
    const id = extractChannelId(channelText);
    const url = id ? youtubeChannelRss(id) : null;
    if (!url) { setRssOut(['Paste a YouTube channel ID (starts with UC) to read its public video feed — no key needed.']); return; }
    setRssOut(['Reading the public channel feed…']);
    try {
      const xml = await (await fetch(url)).text();
      const videos = parseYoutubeRss(xml);
      setRssOut(videos.length ? videos.map((v) => `${v.published} — ${v.title} (${v.url})`) : ['No videos found in that channel feed.']);
    } catch {
      setRssOut(['YouTube would not let the browser read the feed directly. The public search angles below still work.']);
    }
  }

  /* Consent + deletion */
  const [consentNote, setConsentNote] = useState('');
  function withdrawConsent() {
    localStorage.setItem('lead-agent:learning-control', JSON.stringify({ anonymisedLearning: false }));
    setConsentNote(`${consentReceipt(false, today())} ${anonPayloadGuard({ relevantPct: 0 }).note}`);
  }
  const [purgeNote, setPurgeNote] = useState('');
  function purgeBrowserData() {
    for (const key of localPurgeKeys(wsId)) localStorage.removeItem(key);
    setWizards({}); setAlerts([]);
    setPurgeNote('This browser\u2019s Lead Agent data for this workspace is cleared (snapshots, watchlist, budget, alerts, setup checklists). Your account, leads and other workspaces are untouched.');
  }

  const [mcpNote, setMcpNote] = useState('');

  return (
    <>
      <Card>
        <h2 className="font-semibold">Setup wizards — exact steps, tick as you go</h2>
        <p className="mt-1 text-sm text-mist-300">
          Every setup item, prepared as far as possible without accounts, secrets or money. Tap Start next setup and it opens the first unfinished one. Checklists save in this browser per workspace
          ({doneSteps} of {totalSteps} steps ticked). Secret values are never typed here — only their names, to save in advanced setup.
        </p>
        {nextWizard ? <div className="mt-4"><Button onClick={() => setOpenWizard(nextWizard.id)}>Start next setup: {cleanInline(nextWizard.title)}</Button></div> : <p className="mt-4 text-sm font-semibold text-teal-glow">All setup checklists ticked. Run each test step, then it is live.</p>}
        <div className="mt-4 space-y-3">
          {SETUP_WIZARDS.map((w) => {
            const state = wizards[w.id] ?? { done: [], value: '' };
            const progress = wizardProgress(state.done, w.steps.length);
            const fieldCheck = validateSetupField(w.fieldKind, state.value);
            return (
              <details key={w.id} open={openWizard === w.id} onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) setOpenWizard(w.id); }} className="rounded-2xl border border-navy-700 bg-navy-900/60 px-5 py-3">
                <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2 font-medium">
                  {cleanInline(w.title)}
                  <span className="ml-auto text-sm font-semibold text-teal-glow">{progress.pct}%</span>
                </summary>
                <div className="pb-3">
                  <p className="text-sm text-mist-300">{cleanInline(w.why)} {cleanInline(progress.note)}</p>
                  <div className="mt-3 space-y-1">
                    {w.steps.map((step, i) => (
                      <label key={i} className="flex min-h-11 items-center gap-3 rounded-xl px-2 text-sm hover:bg-navy-800/60">
                        <input type="checkbox" className="h-5 w-5 shrink-0" checked={Boolean(state.done[i])}
                          onChange={(e) => {
                            const done = [...state.done]; done[i] = e.target.checked;
                            updateWizard(w.id, { done });
                          }} />
                        <span className={state.done[i] ? 'text-mist-400 line-through' : ''}>{cleanInline(step)}</span>
                      </label>
                    ))}
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Field label={w.fieldLabel} hint={fieldCheck.note || undefined}>
                      <input value={state.value} onChange={(e) => updateWizard(w.id, { value: e.target.value })} placeholder={w.fieldPlaceholder} />
                    </Field>
                    <div className="self-end text-sm text-mist-300">
                      {w.secretNames.length
                        ? <>Secret names for advanced setup: <strong>{w.secretNames.join(', ')}</strong></>
                        : 'No secrets needed for this one.'}
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {w.officialUrl.startsWith('/')
                      ? <Link className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-4 py-2 text-sm font-semibold hover:border-teal-glow/60" to={w.officialUrl}>{w.officialLabel}</Link>
                      : <a className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-4 py-2 text-sm font-semibold hover:border-teal-glow/60" href={w.officialUrl} target="_blank" rel="noreferrer">{w.officialLabel}</a>}
                    <Button variant="ghost" onClick={() => copyText(setupConfigSnippet(w, state.value), setWizardNote)}>Copy setup names</Button>
                    <Button variant="ghost" onClick={() => copyText(setupChecklistText(w, state.done), setWizardNote)}>Copy checklist</Button>
                  </div>
                </div>
              </details>
            );
          })}
        </div>
        {wizardNote ? <p className="mt-3 text-sm text-mist-300" role="status">{cleanInline(wizardNote)}</p> : null}
      </Card>

      <Card>
        <h2 className="font-semibold">Domain and email records checker (public DNS)</h2>
        <p className="mt-1 text-sm text-mist-300">See what the world sees for your domain: website address, SPF, DMARC, mail servers, and DKIM if you know the selector from your email provider. No account or key needed.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="Domain"><input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="yourdomain.com" /></Field>
          <Field label="DKIM selector (optional)"><input value={selector} onChange={(e) => setSelector(e.target.value)} placeholder="selector from your email provider" /></Field>
          <div className="self-end"><Button onClick={() => void checkDns()} disabled={dnsBusy}>Check records</Button></div>
        </div>
        {dnsOut.length ? <ul className="mt-3 space-y-1 text-sm text-mist-300">{dnsOut.map((l, i) => <li key={i}>{cleanInline(l)}</li>)}</ul> : null}
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Paste-import — blocked sources, done honestly</h2>
          <p className="mt-1 text-sm text-mist-300">Craigslist, private groups and logged-in pages are never scraped. Open the page yourself, copy the text, paste it here — Lead Agent reads only what you pasted.</p>
          <div className="mt-3 grid gap-3">
            <Field label="What are you pasting?">
              <select value={importKind} onChange={(e) => setImportKind(e.target.value as typeof importKind)}>
                <option value="listing">A listing (Craigslist / Telegram / Reddit)</option>
                <option value="reply">An email reply</option>
                <option value="reviews">Reviews (Product Hunt / Yelp / Places)</option>
                <option value="portal">Portal results (F6S / EU / Devex…)</option>
              </select>
            </Field>
            <Field label="Paste text"><textarea rows={6} value={importText} onChange={(e) => setImportText(e.target.value)} placeholder="Paste here…" /></Field>
          </div>
          <div className="mt-3"><Button onClick={runImport}>Read pasted text</Button></div>
          {importOut.length ? <ul className="mt-3 space-y-1 text-sm text-mist-300">{importOut.map((l, i) => <li key={i}>{cleanInline(l)}</li>)}</ul> : null}
        </Card>

        <Card>
          <h2 className="font-semibold">SEO compare — this period vs last period</h2>
          <p className="mt-1 text-sm text-mist-300">Export Queries as CSV from your own Search Console, Analytics, Semrush or Ahrefs for two periods. Spot falling pages before they cost you customers.</p>
          <div className="mt-3 grid gap-3">
            <Field label="This period CSV"><textarea rows={4} value={seoNow} onChange={(e) => setSeoNow(e.target.value)} placeholder={'Query,Clicks,Impressions,Position'} /></Field>
            <Field label="Last period CSV"><textarea rows={4} value={seoBefore} onChange={(e) => setSeoBefore(e.target.value)} placeholder={'Query,Clicks,Impressions,Position'} /></Field>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={runSeoCompare}>Compare periods</Button>
            <Button variant="ghost" onClick={downloadSeoPlan}>Download action plan</Button>
          </div>
          {seoCompareOut.length ? <ul className="mt-3 space-y-1 text-sm text-mist-300">{seoCompareOut.map((l, i) => <li key={i}>{cleanInline(l)}</li>)}</ul> : null}
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Monitoring inbox — website and rival alerts</h2>
          <p className="mt-1 text-sm text-mist-300">
            Watching {watched.length} page snapshot(s) in this workspace. Choose how often to re-check;
            due pages land in this inbox. Daily saved searches already auto-run at 7am; email or push alerts need the email setup above.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Re-check every">
              <select value={everyDays} onChange={(e) => setEveryDays(Number(e.target.value))}>
                <option value={1}>Every day</option><option value={3}>Every 3 days</option>
                <option value={7}>Every week</option><option value={14}>Every 2 weeks</option>
              </select>
            </Field>
            <div className="self-end flex flex-wrap gap-2">
              <Button onClick={refreshDue}>Check what is due</Button>
              <Button variant="ghost" onClick={() => void enableNotifications()}>Allow browser notifications</Button>
            </div>
          </div>
          {notifyNote ? <p className="mt-2 text-sm text-mist-300">{cleanInline(notifyNote)}</p> : null}
          {alerts.length ? (
            <ul className="mt-3 space-y-2 text-sm">
              {alerts.slice(0, 8).map((a) => (
                <li key={a.id} className="rounded-xl border border-navy-700 px-3 py-2">
                  <span className="text-mist-400">{a.at} — </span>{cleanInline(a.text)}
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-mist-400">No alerts yet. Snapshot a competitor page above, then check what is due.</p>}
          {alerts.length ? (
            <div className="mt-3"><Button variant="ghost" onClick={() => { setAlerts([]); localStorage.removeItem(alertsKey); }}>Clear inbox</Button></div>
          ) : null}
        </Card>

        <Card>
          <h2 className="font-semibold">YouTube, Quora, Indie Hackers, Discord, OLX — search pack</h2>
          <p className="mt-1 text-sm text-mist-300">One topic, five public search angles with the right approach for each. Private Discord servers and logged-in pages are never scraped.</p>
          <div className="mt-3 grid gap-3">
            <Field label="Topic or competitor"><input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. staff wellbeing tool" /></Field>
          </div>
          <ul className="mt-3 space-y-2 text-sm">
            {socialRoutePack(topic).map((r) => (
              <li key={r.name} className="flex flex-wrap items-center gap-2">
                <strong>{r.name}</strong><span className="text-mist-400">{cleanInline(r.angle)}</span>
                <Link className="ml-auto font-semibold text-teal-glow hover:underline" to={`/searches?goal=${encodeURIComponent(r.query)}&autorun=1`}>Search public posts</Link>
              </li>
            ))}
          </ul>
          <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
            <Field label="YouTube channel ID (starts with UC)"><input value={channelText} onChange={(e) => setChannelText(e.target.value)} placeholder="UC…" /></Field>
            <div className="self-end"><Button variant="ghost" onClick={() => void checkChannel()}>Read channel feed</Button></div>
          </div>
          {rssOut.length ? <ul className="mt-3 space-y-1 text-sm text-mist-300">{rssOut.map((l, i) => <li key={i}>{cleanInline(l)}</li>)}</ul> : null}
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Lead Agent in other AI tools — copy-paste configs</h2>
          <p className="mt-1 text-sm text-mist-300">The connector runs on your own computer with your own key. Score, draft and search-plan tools work locally; live workspace calls need your key. Hosted deployment still needs your server — not faked as live.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {mcpClientConfigs().map((c) => (
              <Button key={c.client} variant="ghost" onClick={() => copyText(c.config, setMcpNote)}>Copy {c.client} config</Button>
            ))}
          </div>
          {mcpNote ? <p className="mt-3 text-sm text-mist-300" role="status">{cleanInline(mcpNote)}</p> : null}
        </Card>

        <Card>
          <h2 className="font-semibold">Consent and deletion — your controls</h2>
          <p className="mt-1 text-sm text-mist-300">Anonymised learning is opt-in, aggregate percentages only, held back under 5 workspaces. Withdraw any time; the payload guard blocks anything that could identify someone.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="ghost" onClick={withdrawConsent}>Withdraw anonymised-learning consent</Button>
            <Button variant="danger" onClick={purgeBrowserData}>Clear this browser\u2019s workspace data</Button>
          </div>
          {consentNote ? <p className="mt-3 text-sm text-mist-300">{cleanInline(consentNote)}</p> : null}
          {purgeNote ? <p className="mt-2 text-sm text-mist-300">{cleanInline(purgeNote)}</p> : null}
          <h3 className="mt-4 font-semibold">Full account deletion, step by step</h3>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-mist-300">
            {accountDeletionPlan(current?.name ?? 'this workspace').map((s, i) => <li key={i}>{cleanInline(s)}</li>)}
          </ol>
        </Card>
      </div>
    </>
  );
}
