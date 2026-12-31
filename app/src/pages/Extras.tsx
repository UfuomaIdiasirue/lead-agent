import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useWorkspace } from '../context/WorkspaceContext';
import { Button, Card, Field } from '../components/ui';
import { cleanInline } from '../lib/markdown';
import {
  READINESS, learningWeights, normalizeWebsiteUrl, pageSpeedReportUrl, pageSpeedUrl,
  parsePageSpeed, retentionEstimate, speedScoreLabel, watchSearchGoal, type WatchItem,
} from '../lib/remaining';
import { dailyDigest, staleWarning } from '../lib/freshness';
import PartialsPanel from '../components/PartialsPanel';
import DeepenPanel from '../components/DeepenPanel';
import Partials2Panel from '../components/Partials2Panel';
import SalesBoostPanel from '../components/SalesBoostPanel';
import { parseDeadline } from '../lib/grants';
import { formatDate } from '../lib/format';
import {
  REMINDER_CHOICES, deadlineReminders, appStoreSearchUrl, appStoreReviewsUrl,
  parseAppStoreSearch, parseAppStoreReviews, wpPluginUrl, parseWpPlugin,
  wikipediaViewsUrl, parseWikipediaViews, githubRepoApiUrl, parseLearningControl,
  type DeadlineReminder,
} from '../lib/specExtras';

export default function ExtrasPage() {
  const { current, businesses } = useWorkspace();
  const biz = businesses[0];
  const key = `lead-agent:watchlist:${current?.id ?? 'none'}`;
  const [watch, setWatch] = useState<WatchItem[]>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? '[]'); } catch { return []; }
  });
  const [kind, setKind] = useState<WatchItem['kind']>('competitor');
  const [value, setValue] = useState('');
  const [site, setSite] = useState('');
  const [speed, setSpeed] = useState('');
  const [speedState, setSpeedState] = useState<'idle' | 'checking' | 'done' | 'error'>('idle');
  const [speedUrlChecked, setSpeedUrlChecked] = useState('');
  const [speedElapsed, setSpeedElapsed] = useState(0);
  const [busy, setBusy] = useState(false);
  const speedAbort = useRef<AbortController | null>(null);
  const [watchMsg, setWatchMsg] = useState('');
  const [reviewMsg, setReviewMsg] = useState('');
  const [interestMsg, setInterestMsg] = useState('');
  const [ret, setRet] = useState({ start: '', now: '', months: '' });
  const [fb, setFb] = useState({ relevant: '', notRelevant: '', wrongAudience: '' });
  const [reminderDays, setReminderDays] = useState<number[]>(() => {
    try { return JSON.parse(localStorage.getItem('lead-agent:reminder-days') ?? '[30,14,7,1]'); } catch { return [30, 14, 7, 1]; }
  });
  const [reminders, setReminders] = useState<DeadlineReminder[]>([]);
  const [reviewTerm, setReviewTerm] = useState('');
  const [reviewOut, setReviewOut] = useState<string[]>([]);
  const [interestTerm, setInterestTerm] = useState('');
  const [interestOut, setInterestOut] = useState('');
  const [learnCtl, setLearnCtl] = useState(() => parseLearningControl(localStorage.getItem('lead-agent:learning-control')));
  // Speed-check website prefilled from your business profile.
  useEffect(() => { if (biz?.website_url) setSite((v) => v || biz.website_url!); }, [biz?.website_url]);
  useEffect(() => { localStorage.setItem(key, JSON.stringify(watch)); }, [watch, key]);
  useEffect(() => () => { speedAbort.current?.abort(); }, []);
  useEffect(() => {
    if (speedState !== 'checking') return;
    const started = Date.now();
    setSpeedElapsed(0);
    const timer = window.setInterval(() => setSpeedElapsed(Math.floor((Date.now() - started) / 1000)), 500);
    return () => window.clearInterval(timer);
  }, [speedState]);
  useEffect(() => {
    localStorage.setItem('lead-agent:reminder-days', JSON.stringify(reminderDays));
    let live = true;
    void Promise.all([import('../lib/loadCheckedGrants').then((m) => m.loadCheckedGrants()), import('../lib/opportunitiesData')]).then(([g, o]) => {
      if (!live) return;
      const iso = (d: Date | null) => d ? d.toISOString().slice(0, 10) : null;
      const items = [
        ...g.map((x) => ({ name: x.program, deadline: iso(parseDeadline(x.rolling_or_deadline)), url: x.url })),
        ...o.OPPORTUNITIES.map((x) => ({ name: x.name, deadline: iso(parseDeadline(x.deadline)), url: x.url })),
      ];
      setReminders(deadlineReminders(items, reminderDays, new Date().toISOString()).slice(0, 12));
    }).catch(() => { /* reminders simply stay empty */ });
    return () => { live = false; };
  }, [reminderDays]);

  async function checkReviews() {
    const term = reviewTerm.trim();
    if (!term) { setReviewMsg('Type an app name or plugin slug first, for example contact-form-7 — then press Check reviews.'); setReviewOut([]); return; }
    setReviewMsg('');
    setReviewOut(['Checking public review feeds…']);
    const lines: string[] = [];
    try {
      const found = parseAppStoreSearch(await (await fetch(appStoreSearchUrl(term))).json());
      if (found[0]) {
        const reviews = parseAppStoreReviews(await (await fetch(appStoreReviewsUrl(found[0].id))).json());
        const low = reviews.filter((r) => (r.rating ?? 5) <= 3);
        lines.push(`App Store — ${found[0].name}: ${reviews.length} recent reviews, ${low.length} unhappy (3 stars or less).`);
        for (const r of low.slice(0, 3)) lines.push(`${r.rating} stars: ${r.title} — ${r.text.slice(0, 160)}`);
      } else lines.push('App Store: no app found with that name.');
    } catch { lines.push('App Store feed did not answer. Try again later.'); }
    try {
      const wp = parseWpPlugin(await (await fetch(wpPluginUrl(term))).json());
      if (wp) lines.push(`WordPress.org — ${wp.name}: ${wp.ratingPct ?? 'unknown'}% rating from ${wp.numRatings} ratings, ${wp.activeInstalls?.toLocaleString() ?? 'unknown'} active installs. 1-star: ${wp.ratings['1'] ?? 0}, 2-star: ${wp.ratings['2'] ?? 0}.`);
      else lines.push('WordPress.org: no plugin with that exact slug (try the plugin slug, e.g. contact-form-7).');
    } catch { lines.push('WordPress.org feed did not answer. Try again later.'); }
    lines.push('For more reviews, use Find people.');
    setReviewOut(lines);
  }

  async function checkInterest() {
    const term = interestTerm.trim();
    if (!term) { setInterestMsg('Type a competitor name first, for example Notion — then press Check interest.'); setInterestOut(''); return; }
    setInterestMsg('');
    setInterestOut('Checking public interest signals…');
    const lines: string[] = [];
    const end = new Date(); const start = new Date(Date.now() - 30 * 86_400_000);
    try {
      const v = parseWikipediaViews(await (await fetch(wikipediaViewsUrl(term, start.toISOString().slice(0, 10), end.toISOString().slice(0, 10)))).json());
      lines.push(v.days ? `Wikipedia page views for “${term}”: ${v.total.toLocaleString()} in the last ${v.days} days (latest day ${v.latest?.toLocaleString()}). Trend indicator, not search volume.` : `No Wikipedia article found for “${term}”.`);
    } catch { lines.push('Wikipedia views did not answer. Try again later.'); }
    const repoUrl = githubRepoApiUrl(term);
    if (repoUrl && term.includes('/')) {
      try {
        const r = await (await fetch(repoUrl)).json() as { stargazers_count?: number; forks_count?: number; pushed_at?: string };
        if (typeof r.stargazers_count === 'number') lines.push(`GitHub: ${r.stargazers_count.toLocaleString()} stars, ${r.forks_count?.toLocaleString() ?? 'unknown'} forks, last push ${r.pushed_at?.slice(0, 10) ?? 'unknown'}.`);
      } catch { lines.push('GitHub did not answer. Try again later.'); }
    }
    setInterestOut(lines.join(' '));
  }

  const retention = retentionEstimate({ customersStart: +ret.start || 0, customersNow: +ret.now || 0, months: +ret.months || 0 });
  const learning = learningWeights({ relevant: +fb.relevant || 0, notRelevant: +fb.notRelevant || 0, wrongAudience: +fb.wrongAudience || 0 });

  async function checkSpeed() {
    const normalized = normalizeWebsiteUrl(site);
    if (!normalized.ok) {
      setSpeedState('error');
      setSpeedUrlChecked('');
      setSpeed(normalized.error);
      return;
    }
    const target = normalized.url;
    setSite(target);
    setSpeedUrlChecked(target);
    setBusy(true);
    setSpeedState('checking');
    setSpeed(`Checking ${target} on a phone-sized test. Google opens the page and measures it — this often takes 20 to 60 seconds. Please keep this page open.`);
    const started = performance.now();
    const controller = new AbortController();
    speedAbort.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 75_000);
    try {
      const r = await fetch(pageSpeedUrl(target), { signal: controller.signal });
      const json: unknown = await r.json().catch(() => null);
      if (!r.ok) {
        const detail = (json as { error?: { message?: string } } | null)?.error?.message;
        throw new Error(detail ? `Google said: ${detail}` : 'Google could not check that page. Check the address and try again.');
      }
      const scores = parsePageSpeed(json);
      if (scores.performance === null && scores.seo === null && scores.accessibility === null) {
        throw new Error('Google answered but gave no scores for this page.');
      }
      const seconds = Math.max(1, Math.round((performance.now() - started) / 1000));
      setSpeedState('done');
      setSpeed(
        `Done in about ${seconds} seconds for ${target}. Phone scores out of 100 — ` +
        `Speed ${scores.performance ?? 'not measured'} (${speedScoreLabel(scores.performance)}) · ` +
        `Being found on Google ${scores.seo ?? 'not measured'} (${speedScoreLabel(scores.seo)}) · ` +
        `Easy for everybody to use ${scores.accessibility ?? 'not measured'} (${speedScoreLabel(scores.accessibility)}). ` +
        '90 or more is good, 50 to 89 needs work, under 50 is poor. Open the official Google report below for what to fix first.',
      );
    } catch (e) {
      const timedOut = controller.signal.aborted;
      const reason = timedOut
        ? 'Google took longer than 75 seconds, so this check stopped waiting.'
        : e instanceof Error && e.message
          ? e.message
          : 'The speed service did not answer.';
      // Honest fallback: can this browser reach the site at all? A no-cors
      // request cannot read the page or its status, so this is reachability
      // and rough response time only — never presented as a speed score.
      setSpeed(`Google speed check did not finish. ${reason} Now doing a basic “can we reach the site?” check…`);
      let fallback: string;
      const reachStarted = performance.now();
      const reachController = new AbortController();
      const reachTimeout = window.setTimeout(() => reachController.abort(), 15_000);
      try {
        await fetch(target, { mode: 'no-cors', cache: 'no-store', signal: reachController.signal });
        const ms = Math.round(performance.now() - reachStarted);
        fallback = `Basic reach check: your browser reached ${normalized.host} and got a response in about ${ms} ms. That only proves the site answered from here — browsers are not allowed to read the page this way, so it is not a speed score and does not prove every visitor sees it fine.`;
      } catch {
        fallback = reachController.signal.aborted
          ? `Basic reach check: ${normalized.host} did not answer within 15 seconds from your browser. The site may be down, very slow, blocking this check, or the address may be wrong — this check alone cannot tell which.`
          : `Basic reach check: your browser could not reach ${normalized.host}. The site may be down, blocking this check, your connection may be off, or the address may be wrong — this check alone cannot tell which.`;
      } finally {
        window.clearTimeout(reachTimeout);
      }
      setSpeedState('error');
      setSpeed(`Google speed check did not finish. ${reason} ${fallback} Press Check speed again to retry, or open the official Google report below — it runs the same test on Google's own page.`);
    } finally {
      window.clearTimeout(timeout);
      setBusy(false);
    }
  }

  const speedStep = speedElapsed < 3
    ? 'Step 1 of 3: sending the address to Google…'
    : speedElapsed < 20
      ? 'Step 2 of 3: Google is opening your page like a phone…'
      : 'Step 3 of 3: still measuring. Slow pages and busy Google servers take longer — up to 75 seconds before we stop and show the fallback.';

  return (
    <div className="space-y-6">
      <header>
        <h1>Setup and extras</h1>
        <p className="mt-1 max-w-2xl text-sm text-mist-300">Extra tools, plus setup for the rest.</p>
      </header>

      <Card>
        <h2 className="font-semibold">Website speed check</h2>
        <p className="mt-1 text-sm text-mist-300">
          Type any website. Google opens it like a phone and scores speed, being found on Google,
          and ease of use. It often takes 20 to 60 seconds — you will see progress here, never a blank wait.
        </p>
        <form className="mt-3 flex flex-wrap gap-3" onSubmit={(e) => { e.preventDefault(); void checkSpeed(); }}>
          <div className="min-w-56 flex-1">
            <Field label="Website" hint="Filled in from your business profile. You can leave out https://">
              <input value={site} onChange={(e) => setSite(e.target.value)} placeholder="Your website"
                inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                aria-invalid={speedState === 'error' && !speedUrlChecked} />
            </Field>
          </div>
          <div className="self-end">
            <Button type="submit" disabled={busy}>{busy ? `Checking… ${speedElapsed}s` : speedState === 'idle' ? 'Check speed' : 'Check again'}</Button>
          </div>
        </form>
        {speedState === 'checking' ? (
          <div className="mt-3" role="status" aria-live="polite">
            <p className="text-sm font-semibold text-teal-glow">{speedStep}</p>
            <p className="mt-1 text-sm text-mist-300">Waiting {speedElapsed} second{speedElapsed === 1 ? '' : 's'} so far. Keep this page open.</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-navy-800" role="progressbar"
              aria-label="Speed check progress" aria-valuemin={0} aria-valuemax={75} aria-valuenow={Math.min(speedElapsed, 75)}>
              <div className="h-full rounded-full bg-teal-400 transition-all" style={{ width: `${Math.min(95, 8 + speedElapsed)}%` }} />
            </div>
          </div>
        ) : null}
        {speed ? (
          <p className={`mt-3 rounded-xl border p-3 text-sm ${speedState === 'error' ? 'border-red-800/70 bg-red-950/40 text-red-100' : speedState === 'done' ? 'border-teal-900 bg-navy-800 text-mist-100' : 'border-navy-700 text-mist-300'}`}
            role={speedState === 'error' ? 'alert' : 'status'} aria-live="polite">
            {cleanInline(speed)}
          </p>
        ) : (
          <p className="mt-3 text-sm text-mist-400" role="status">No check run yet. Type a website above and press Check speed.</p>
        )}
        {speedUrlChecked ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <a className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-4 py-2 text-sm font-semibold hover:border-teal-glow/60"
              href={pageSpeedReportUrl(speedUrlChecked)} target="_blank" rel="noreferrer">
              Open official Google PageSpeed report
            </a>
            <Link className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-4 py-2 text-sm font-semibold hover:border-teal-glow/60" to="/analyser">
              Full Website check
            </Link>
          </div>
        ) : null}
      </Card>

      <Card>
        <h2 className="font-semibold">Watchlist</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="Watch what?">
            <select value={kind} onChange={(e) => setKind(e.target.value as WatchItem['kind'])}>
              <option value="competitor">Competitor</option><option value="topic">Topic</option><option value="website">Website</option>
            </select>
          </Field>
          <Field label="Name or topic"><input value={value} onChange={(e) => setValue(e.target.value)} /></Field>
          <div className="self-end">
            <Button onClick={() => {
              if (!value.trim()) { setWatchMsg('Type a name or topic first — then press Add to watchlist.'); return; }
              setWatchMsg(`Added “${value.trim()}” to your watchlist.`);
              setWatch([{ id: String(Date.now()), kind, value: value.trim(), lastChecked: null }, ...watch]);
              setValue('');
            }}>Add to watchlist</Button>
          </div>
        </div>
        {watchMsg ? <p role="status" className="mt-2 text-sm text-mist-300">{cleanInline(watchMsg)}</p> : null}
        <ul className="mt-3 space-y-2">
          {watch.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-navy-700 px-3 py-2 text-sm">
              <strong>{cleanInline(w.value)}</strong><span className="text-mist-400 capitalize">{w.kind}</span>
              <span className="text-xs text-mist-400">{w.lastChecked ? `Last checked ${formatDate(w.lastChecked)}` : 'Not checked yet'}</span>
              <Link className="ml-auto font-semibold text-teal-glow hover:underline"
                to={`/searches?goal=${encodeURIComponent(watchSearchGoal(w))}&mode=emerging&autorun=1`}
                onClick={() => setWatch(watch.map((x) => x.id === w.id ? { ...x, lastChecked: new Date().toISOString().slice(0, 10) } : x))}>
                Check now
              </Link>
              <Button variant="danger" onClick={() => setWatch(watch.filter((x) => x.id !== w.id))}>Delete</Button>
            </li>
          ))}
        </ul>
        {watch.length === 0 ? <p className="mt-2 text-sm text-mist-400">Nothing watched yet.</p> : null}
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Customer retention</h2>
          <p className="mt-1 text-sm text-mist-300">Uses numbers you enter.</p>
          <div className="mt-3 grid gap-3">
            <Field label="Customers at start"><input inputMode="numeric" value={ret.start} onChange={(e) => setRet({ ...ret, start: e.target.value })} /></Field>
            <Field label="Customers now"><input inputMode="numeric" value={ret.now} onChange={(e) => setRet({ ...ret, now: e.target.value })} /></Field>
            <Field label="Months between"><input inputMode="numeric" value={ret.months} onChange={(e) => setRet({ ...ret, months: e.target.value })} /></Field>
          </div>
          {retention ? (
            <p className="mt-3 text-sm">Keeping about <strong>{retention.monthlyRetentionPct}%</strong> of customers each month
              (losing {retention.monthlyChurnPct}%). At this rate: about <strong>{retention.projectedIn6Months}</strong> in 6 months.
              <span className="block text-mist-400">{retention.note}</span></p>
          ) : null}
        </Card>
        <Card>
          <h2 className="font-semibold">Score learning</h2>
          <p className="mt-1 text-sm text-mist-300">Count your marks on Leads.</p>
          <div className="mt-3 grid gap-3">
            <Field label="Relevant"><input inputMode="numeric" value={fb.relevant} onChange={(e) => setFb({ ...fb, relevant: e.target.value })} /></Field>
            <Field label="Not relevant"><input inputMode="numeric" value={fb.notRelevant} onChange={(e) => setFb({ ...fb, notRelevant: e.target.value })} /></Field>
            <Field label="Wrong audience"><input inputMode="numeric" value={fb.wrongAudience} onChange={(e) => setFb({ ...fb, wrongAudience: e.target.value })} /></Field>
          </div>
          <p className="mt-3 text-sm text-mist-300">{cleanInline(learning.note)}</p>
        </Card>
      </div>


      <Card>
        <h2 className="font-semibold">Deadline reminders</h2>
        <p className="mt-1 text-sm text-mist-300">Choose when to be reminded before deadlines.</p>
        <div className="mt-3 flex flex-wrap gap-4">
          {REMINDER_CHOICES.map((d) => (
            <label key={d} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={reminderDays.includes(d)}
                onChange={(e) => setReminderDays(e.target.checked ? [...reminderDays, d] : reminderDays.filter((x) => x !== d))} />
              {d} day{d > 1 ? 's' : ''} before
            </label>
          ))}
        </div>
        {reminders.length ? (
          <ul className="mt-3 space-y-1 text-sm">
            {reminders.map((r) => (
              <li key={r.name + r.deadline} className="flex flex-wrap gap-2">
                <strong>{cleanInline(r.name)}</strong>
                <span className="text-mist-300">deadline {formatDate(r.deadline)} — {r.daysLeft === 0 ? 'today' : `${r.daysLeft} day${r.daysLeft > 1 ? 's' : ''} left`}</span>
                {r.url ? <a className="font-semibold text-teal-glow hover:underline" href={r.url} target="_blank" rel="noreferrer">Official page</a> : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-mist-400">No deadlines in your reminder window.</p>}
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Competitor reviews</h2>
          <p className="mt-1 text-sm text-mist-300">Public reviews. Unhappy users may switch to you.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <div className="min-w-48 flex-1"><Field label="App name or plugin slug"><input value={reviewTerm} onChange={(e) => setReviewTerm(e.target.value)} placeholder="e.g. contact-form-7" /></Field></div>
            <div className="self-end"><Button onClick={checkReviews}>Check reviews</Button></div>
          </div>
          {reviewMsg ? <p role="alert" className="mt-3 rounded-xl border border-amber-900 bg-amber-950/40 p-3 text-sm text-amber-100">{cleanInline(reviewMsg)}</p> : null}
          {reviewOut.length ? <ul className="mt-3 space-y-1 text-sm text-mist-300">{reviewOut.map((l, i) => <li key={i}>{cleanInline(l)}</li>)}</ul> : null}
        </Card>
        <Card>
          <h2 className="font-semibold">Competitor interest</h2>
          <p className="mt-1 text-sm text-mist-300">Wikipedia views (30 days), plus GitHub stars for owner/repo. A trend guide only.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <div className="min-w-48 flex-1"><Field label="Competitor name or owner/repo"><input value={interestTerm} onChange={(e) => setInterestTerm(e.target.value)} placeholder="e.g. Notion" /></Field></div>
            <div className="self-end"><Button onClick={checkInterest}>Check interest</Button></div>
          </div>
          {interestMsg ? <p role="alert" className="mt-3 rounded-xl border border-amber-900 bg-amber-950/40 p-3 text-sm text-amber-100">{cleanInline(interestMsg)}</p> : null}
          {interestOut ? <p className="mt-3 text-sm text-mist-300" role="status">{cleanInline(interestOut)}</p> : null}
          <label className="mt-4 flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={learnCtl.anonymisedLearning}
              onChange={(e) => { const next = { anonymisedLearning: e.target.checked }; setLearnCtl(next); localStorage.setItem('lead-agent:learning-control', JSON.stringify(next)); }} />
            Allow anonymised learning across workspaces (off by default)
          </label>
        </Card>
      </div>

      <Card>
        <h2 className="font-semibold">Staying up to date</h2>
        <p className="mt-1 text-sm text-mist-300">
          Daily searches run at 7am Lagos time. Only new leads are added, newest first.
        </p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-mist-300">
          {dailyDigest({ newLeads: 0, dueSearches: 0, closingSoon: 0, savedNews: 0, watchlist: watch.length }).map((l) => <li key={l}>{cleanInline(l)}</li>)}
        </ul>
        <p className="mt-2 text-sm text-mist-400">{cleanInline(staleWarning('2026-12-22', new Date().toISOString().slice(0, 10)) ?? 'Confirm details on the official page.')}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link className="inline-flex min-h-11 items-center rounded-xl bg-teal-500 px-5 py-2.5 text-sm font-semibold text-navy-950" to="/searches">Run latest search</Link>
          <Link className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-5 py-2.5 text-sm" to="/news">Check latest news</Link>
          <Link className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-5 py-2.5 text-sm" to="/grants">Grants closing soon</Link>
        </div>
      </Card>

      <SalesBoostPanel />

      <details className="rounded-2xl border border-navy-700 p-4">
        <summary className="min-h-11 cursor-pointer font-semibold">More tools</summary>
        <div className="mt-4 space-y-6">
          <PartialsPanel />
          <DeepenPanel />
          <Partials2Panel />
        </div>
      </details>

      <details className="rounded-2xl border border-navy-700 p-4">
        <summary className="min-h-11 cursor-pointer font-semibold">What needs setup</summary>
        <div className="mt-4">
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {READINESS.map((r) => (
            <div key={r.id} className="rounded-xl border border-navy-700 p-4">
              <p className="font-medium">{cleanInline(r.name)}</p>
              <p className="text-sm font-semibold text-teal-glow">{cleanInline(r.status)}</p>
              <p className="mt-1 text-sm text-mist-300">{cleanInline(r.steps)}</p>
            </div>
          ))}
        </div>
        </div>
      </details>
    </div>
  );
}
