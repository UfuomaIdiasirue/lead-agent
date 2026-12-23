import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useWorkspace } from '../context/WorkspaceContext';
import { Button, Card, Field } from '../components/ui';
import { cleanInline } from '../lib/markdown';
import {
  READINESS, learningWeights, pageSpeedUrl, parsePageSpeed,
  retentionEstimate, watchSearchGoal, type WatchItem,
} from '../lib/remaining';
import { CRON_STEPS, dailyDigest, staleWarning } from '../lib/freshness';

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
  useEffect(() => { localStorage.setItem(key, JSON.stringify(watch)); }, [watch, key]);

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
                to={`/searches?goal=${encodeURIComponent(watchSearchGoal(w))}&mode=emerging`}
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
        <h2 className="font-semibold">Staying up to date</h2>
        <p className="mt-1 text-sm text-mist-300">
          Lead Agent refreshes when you open it and whenever you press Run latest.
          Saved searches show when they are due, newest results come first, duplicates are merged,
          and items found since your last run get a New badge. Background auto-updates start only
          after the scheduled job setup below — we will not pretend otherwise.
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
        <details className="mt-4">
          <summary>Turn on background auto-updates (exact steps)</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-mist-300">
            {CRON_STEPS.map((step) => <li key={step}>{cleanInline(step)}</li>)}
          </ol>
        </details>
      </Card>

      <Card>
        <h2 className="font-semibold">What needs setup — exact steps</h2>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {READINESS.map((r) => (
            <div key={r.id} className="rounded-xl border border-navy-700 p-4">
              <p className="font-medium">{cleanInline(r.name)}</p>
              <p className="text-sm font-semibold text-teal-glow">{cleanInline(r.status)}</p>
              <p className="mt-1 text-sm text-mist-300">{cleanInline(r.steps)}</p>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
