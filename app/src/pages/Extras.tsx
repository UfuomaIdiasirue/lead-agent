import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useWorkspace } from '../context/WorkspaceContext';
import { Button, Card, Field } from '../components/ui';
import { cleanInline } from '../lib/markdown';
import {
  READINESS, learningWeights, pageSpeedUrl, parsePageSpeed,
  retentionEstimate, watchSearchGoal, type WatchItem,
} from '../lib/remaining';
import { dailyDigest, staleWarning } from '../lib/freshness';
import PartialsPanel from '../components/PartialsPanel';
import DeepenPanel from '../components/DeepenPanel';
import Partials2Panel from '../components/Partials2Panel';
import SalesBoostPanel from '../components/SalesBoostPanel';
import { parseDeadline } from '../lib/grants';
import {
  REMINDER_CHOICES, deadlineReminders, appStoreSearchUrl, appStoreReviewsUrl,
  parseAppStoreSearch, parseAppStoreReviews, wpPluginUrl, parseWpPlugin,
  wikipediaViewsUrl, parseWikipediaViews, githubRepoApiUrl, parseLearningControl,
  type DeadlineReminder,
} from '../lib/specExtras';

export default function ExtrasPage() {
  const { current } = useWorkspace();
  const key = `lead-agent:watchlist:${current?.id ?? 'none'}`;
  const [watch, setWatch] = useState<WatchItem[]>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? '[]'); } catch { return []; }
  });
  const [kind, setKind] = useState<WatchItem['kind']>('competitor');
  const [value, setValue] = useState('');
  const [site, setSite] = useState('');
  const [speed, setSpeed] = useState('');
  const [busy, setBusy] = useState(false);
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
  useEffect(() => { localStorage.setItem(key, JSON.stringify(watch)); }, [watch, key]);
  useEffect(() => {
    localStorage.setItem('lead-agent:reminder-days', JSON.stringify(reminderDays));
    let live = true;
    void Promise.all([import('../lib/grantsData'), import('../lib/opportunitiesData')]).then(([g, o]) => {
      if (!live) return;
      const iso = (d: Date | null) => d ? d.toISOString().slice(0, 10) : null;
      const items = [
        ...g.GRANTS.map((x) => ({ name: x.program, deadline: iso(parseDeadline(x.rolling_or_deadline)), url: x.url })),
        ...o.OPPORTUNITIES.map((x) => ({ name: x.name, deadline: iso(parseDeadline(x.deadline)), url: x.url })),
      ];
      setReminders(deadlineReminders(items, reminderDays, new Date().toISOString()).slice(0, 12));
    }).catch(() => { /* reminders simply stay empty */ });
    return () => { live = false; };
  }, [reminderDays]);

  async function checkReviews() {
    const term = reviewTerm.trim(); if (!term) return;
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
    lines.push('Product Hunt reviews need its own setup; unhappy-review search in Find people covers G2 and similar public pages.');
    setReviewOut(lines);
  }

  async function checkInterest() {
    const term = interestTerm.trim(); if (!term) return;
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
    if (!site.trim()) return;
    setBusy(true); setSpeed('Checking with Google PageSpeed… this can take up to a minute.');
    try {
      const r = await fetch(pageSpeedUrl(site.trim()));
      if (!r.ok) throw new Error(String(r.status));
      const s = parsePageSpeed(await r.json());
      setSpeed(`Mobile scores — Performance ${s.performance ?? 'unknown'}/100 · SEO ${s.seo ?? 'unknown'}/100 · Accessibility ${s.accessibility ?? 'unknown'}/100. Full detail in Website check.`);
    } catch {
      setSpeed('PageSpeed did not answer (it limits free checks). Try again later, or use Website check.');
    }
    setBusy(false);
  }

  return (
    <div className="space-y-6">
      <header>
        <h1>Setup and extras</h1>
        <p className="mt-1 max-w-2xl text-sm text-mist-300">Everything else in one calm place: what works now, and the exact setup for the rest. Nothing here invents data.</p>
      </header>

      <Card>
        <h2 className="font-semibold">Website speed check (PageSpeed)</h2>
        <div className="mt-3 flex flex-wrap gap-3">
          <div className="min-w-56 flex-1"><Field label="Website"><input value={site} onChange={(e) => setSite(e.target.value)} placeholder="staycai.lifestyle" /></Field></div>
          <div className="self-end"><Button onClick={checkSpeed} disabled={busy}>Check speed</Button></div>
        </div>
        {speed ? <p className="mt-2 text-sm text-mist-300" role="status">{cleanInline(speed)}</p> : null}
      </Card>

      <Card>
        <h2 className="font-semibold">Watchlist — keep an eye on competitors, topics, websites</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <Field label="Watch what?">
            <select value={kind} onChange={(e) => setKind(e.target.value as WatchItem['kind'])}>
              <option value="competitor">Competitor</option><option value="topic">Topic</option><option value="website">Website</option>
            </select>
          </Field>
          <Field label="Name or topic"><input value={value} onChange={(e) => setValue(e.target.value)} /></Field>
          <div className="self-end">
            <Button onClick={() => { if (value.trim()) { setWatch([{ id: String(Date.now()), kind, value: value.trim(), lastChecked: null }, ...watch]); setValue(''); } }}>Add to watchlist</Button>
          </div>
        </div>
        <ul className="mt-3 space-y-2">
          {watch.map((w) => (
            <li key={w.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-navy-700 px-3 py-2 text-sm">
              <strong>{cleanInline(w.value)}</strong><span className="text-mist-400 capitalize">{w.kind}</span>
              <span className="text-xs text-mist-400">{w.lastChecked ? `Last checked ${w.lastChecked}` : 'Not checked yet'}</span>
              <Link className="ml-auto font-semibold text-teal-glow hover:underline"
                to={`/searches?goal=${encodeURIComponent(watchSearchGoal(w))}&mode=emerging&autorun=1`}
                onClick={() => setWatch(watch.map((x) => x.id === w.id ? { ...x, lastChecked: new Date().toISOString().slice(0, 10) } : x))}>
                Check now
              </Link>
              <Button variant="danger" onClick={() => setWatch(watch.filter((x) => x.id !== w.id))}>Delete</Button>
            </li>
          ))}
        </ul>
        {watch.length === 0 ? <p className="mt-2 text-sm text-mist-400">Nothing watched yet. Add a competitor and check it in one tap whenever you like.</p> : null}
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Customer retention estimate</h2>
          <p className="mt-1 text-sm text-mist-300">From numbers you recorded. Blank until you enter them.</p>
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
          <h2 className="font-semibold">Score learning from your feedback</h2>
          <p className="mt-1 text-sm text-mist-300">Count your Relevant / Not relevant / Wrong audience marks on Leads.</p>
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
        <p className="mt-1 text-sm text-mist-300">Choose when to be reminded before grant and opportunity deadlines. Reminders show here and on your dashboard alerts.</p>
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
                <span className="text-mist-300">deadline {r.deadline} — {r.daysLeft === 0 ? 'today' : `${r.daysLeft} day${r.daysLeft > 1 ? 's' : ''} left`}</span>
                {r.url ? <a className="font-semibold text-teal-glow hover:underline" href={r.url} target="_blank" rel="noreferrer">Official page</a> : null}
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-mist-400">No deadlines inside your chosen reminder windows right now.</p>}
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Competitor review feeds</h2>
          <p className="mt-1 text-sm text-mist-300">Public App Store and WordPress.org reviews — unhappy users are potential switchers. Enter an app name or plugin slug.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <div className="min-w-48 flex-1"><Field label="App name or plugin slug"><input value={reviewTerm} onChange={(e) => setReviewTerm(e.target.value)} placeholder="e.g. contact-form-7" /></Field></div>
            <div className="self-end"><Button onClick={checkReviews}>Check reviews</Button></div>
          </div>
          {reviewOut.length ? <ul className="mt-3 space-y-1 text-sm text-mist-300">{reviewOut.map((l, i) => <li key={i}>{cleanInline(l)}</li>)}</ul> : null}
        </Card>
        <Card>
          <h2 className="font-semibold">Competitor interest over time</h2>
          <p className="mt-1 text-sm text-mist-300">Wikipedia page views (last 30 days), plus GitHub stars if you enter owner/repo. A trend indicator, not exact search volume.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <div className="min-w-48 flex-1"><Field label="Competitor name or owner/repo"><input value={interestTerm} onChange={(e) => setInterestTerm(e.target.value)} placeholder="e.g. Notion" /></Field></div>
            <div className="self-end"><Button onClick={checkInterest}>Check interest</Button></div>
          </div>
          {interestOut ? <p className="mt-3 text-sm text-mist-300" role="status">{cleanInline(interestOut)}</p> : null}
          <label className="mt-4 flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={learnCtl.anonymisedLearning}
              onChange={(e) => { const next = { anonymisedLearning: e.target.checked }; setLearnCtl(next); localStorage.setItem('lead-agent:learning-control', JSON.stringify(next)); }} />
            Allow anonymised learning across workspaces (off by default; your feedback otherwise stays in its own workspace)
          </label>
        </Card>
      </div>

      <Card>
        <h2 className="font-semibold">Staying up to date</h2>
        <p className="mt-1 text-sm text-mist-300">
          Daily auto-run is live: saved searches set to Daily run by themselves every
          morning at 7am Lagos time, even while you sleep, and only new leads are added.
          Lead Agent also refreshes when you open it and whenever you press Run latest.
          Newest results come first and duplicates are merged.
        </p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-mist-300">
          {dailyDigest({ newLeads: 0, dueSearches: 0, closingSoon: 0, savedNews: 0, watchlist: watch.length }).map((l) => <li key={l}>{cleanInline(l)}</li>)}
        </ul>
        <p className="mt-2 text-sm text-mist-400">{cleanInline(staleWarning('2026-12-22', new Date().toISOString().slice(0, 10)) ?? 'Grant and investor lists were checked recently — still confirm on the official page.')}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link className="inline-flex min-h-11 items-center rounded-xl bg-teal-500 px-5 py-2.5 text-sm font-semibold text-navy-950" to="/searches">Run latest search</Link>
          <Link className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-5 py-2.5 text-sm" to="/news">Check latest news</Link>
          <Link className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-5 py-2.5 text-sm" to="/grants">Grants closing soon</Link>
        </div>
      </Card>

      <SalesBoostPanel />

      <details className="rounded-2xl border border-navy-700 p-4">
        <summary className="min-h-11 cursor-pointer font-semibold">More deep tools (open when you need them)</summary>
        <div className="mt-4 space-y-6">
          <PartialsPanel />
          <DeepenPanel />
          <Partials2Panel />
        </div>
      </details>

      <details className="rounded-2xl border border-navy-700 p-4">
        <summary className="min-h-11 cursor-pointer font-semibold">What needs setup — exact steps (parked until you resume setup)</summary>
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
