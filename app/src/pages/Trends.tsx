import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Card, Field } from '../components/ui';
import { cleanInline } from '../lib/markdown';
import { CREDITS, TREND_PLATFORMS, creditCategories, trendContentIdeas, trendQueries } from '../lib/trendsCredits';
import { useSyncedState } from '../lib/useSyncedState';

export function TrendsPage() {
  const navigate = useNavigate();
  const [topic, setTopic] = useState('');
  const [plats, setPlats] = useState<string[]>(['tiktok', 'instagram', 'youtube']);
  const [topicError, setTopicError] = useState('');
  const [copyMsg, setCopyMsg] = useState('');
  const topicRef = useRef<HTMLInputElement | null>(null);

  const [trend, setTrend] = useState('');
  const [offer, setOffer] = useState('');
  const [trendError, setTrendError] = useState('');
  const [trendMsg, setTrendMsg] = useState('');
  const trendRef = useRef<HTMLInputElement | null>(null);
  const [saved, setSaved] = useSyncedState<string[]>('la-trends', 'trends', []);

  const hasTopic = topic.trim().length > 0;
  const queries = hasTopic && plats.length > 0 ? trendQueries(topic, plats) : [];

  function validateTopic(): boolean {
    if (!hasTopic) {
      setTopicError('Type a topic first, for example burnout, AI agents, or productivity — then press Search trending now.');
      topicRef.current?.focus();
      return false;
    }
    if (plats.length === 0) {
      setTopicError('Tick at least one platform (TikTok, Instagram, YouTube…) so we know where to look.');
      return false;
    }
    setTopicError('');
    return true;
  }

  function searchTrending() {
    if (!validateTopic()) return;
    navigate(`/searches?mode=trending&goal=${encodeURIComponent(`${topic.trim()} trending viral`)}&autorun=1`);
  }

  async function copyQueries() {
    if (!validateTopic()) { setCopyMsg(''); return; }
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(queries.join('\n'));
      setCopyMsg(`Copied ${queries.length} searches. Paste them into Google or your notes.`);
    } catch {
      setCopyMsg('Copy did not work in this browser. Select the search list above and copy it by hand.');
    }
  }

  function trackTrend() {
    const value = trend.trim();
    if (!value) {
      setTrendError('Type the trend or topic first, for example “AI agents” — then press Track this trend.');
      setTrendMsg('');
      trendRef.current?.focus();
      return;
    }
    setTrendError('');
    if (saved.some((s) => s.toLowerCase() === value.toLowerCase())) {
      setTrendMsg(`“${value}” is already in your tracked list below.`);
      return;
    }
    setSaved([value, ...saved]);
    setTrendMsg(`Tracking “${value}”. It is saved in the list below.`);
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Trending tracker</h1>
        <p className="mt-1 text-sm text-mist-300">
          See what people are posting about your topic. Public pages only, with source and date where available.
        </p>
      </header>

      <Card>
        <h2 className="font-semibold">What is trending?</h2>
        <p className="mt-1 text-sm text-mist-300">Step 1: type a topic. Step 2: tick where to look. Step 3: press Search trending now.</p>
        <div className="mt-4">
          <Field label="Your topic" hint="Example: burnout, AI agents, productivity">
            <input
              ref={topicRef}
              value={topic}
              onChange={(e) => { setTopic(e.target.value); if (e.target.value.trim()) setTopicError(''); }}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); searchTrending(); } }}
              placeholder="e.g. burnout, AI agents, productivity"
              aria-invalid={Boolean(topicError)}
              aria-describedby={topicError ? 'trending-topic-error' : undefined}
            />
          </Field>
        </div>
        <fieldset className="mt-3">
          <legend className="text-sm font-semibold">Where should we look?</legend>
          <div className="mt-2 flex flex-wrap gap-3">
            {TREND_PLATFORMS.map((p) => (
              <label key={p.id} className="check-row">
                <input
                  type="checkbox"
                  checked={plats.includes(p.id)}
                  onChange={(e) => {
                    setPlats(e.target.checked ? [...plats, p.id] : plats.filter((x) => x !== p.id));
                    setTopicError('');
                  }}
                />{' '}
                {p.label}
              </label>
            ))}
          </div>
        </fieldset>

        {topicError ? (
          <p id="trending-topic-error" role="alert" className="mt-3 rounded-xl border border-amber-900 bg-amber-950/40 p-3 text-sm text-amber-100">
            {topicError}
          </p>
        ) : null}

        {queries.length > 0 ? (
          <>
            <p className="mt-4 text-sm font-semibold">Searches we will run ({queries.length}):</p>
            <ul className="mt-1 space-y-1 text-sm text-mist-200">
              {queries.map((q) => <li key={q}>{q}</li>)}
            </ul>
          </>
        ) : (
          <p className="mt-4 text-sm text-mist-400" role="status">
            {hasTopic
              ? 'Tick at least one platform above and the exact searches will appear here.'
              : 'Type a topic above and the exact searches will appear here before you run them.'}
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={searchTrending}>Search trending now</Button>
          <Button variant="ghost" onClick={() => void copyQueries()}>Copy search list</Button>
        </div>
        {copyMsg ? <p role="status" className="mt-2 text-sm text-mist-300">{copyMsg}</p> : null}
      </Card>

      <Card>
        <h2 className="font-semibold">Turn a trend into content</h2>
        <p className="mt-1 text-sm text-mist-300">Type a trend you found and what you sell. You get simple post ideas you can edit.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Trend or topic" hint="Example: AI agents">
            <input
              ref={trendRef}
              value={trend}
              onChange={(e) => { setTrend(e.target.value); if (e.target.value.trim()) setTrendError(''); }}
              placeholder="e.g. AI agents"
              aria-invalid={Boolean(trendError)}
              aria-describedby={trendError ? 'trending-trend-error' : undefined}
            />
          </Field>
          <Field label="Your offer (what you sell)" hint="Example: burnout prevention for remote teams">
            <input value={offer} onChange={(e) => setOffer(e.target.value)} placeholder="e.g. burnout prevention for remote teams" />
          </Field>
        </div>
        {trendError ? (
          <p id="trending-trend-error" role="alert" className="mt-3 rounded-xl border border-amber-900 bg-amber-950/40 p-3 text-sm text-amber-100">
            {trendError}
          </p>
        ) : null}
        {trend.trim() ? (
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">
            {trendContentIdeas(trend, offer).map((idea) => <li key={idea}>{idea}</li>)}
          </ol>
        ) : (
          <p className="mt-3 text-sm text-mist-400" role="status">Type a trend above and post ideas will appear here.</p>
        )}
        <Button className="mt-3" onClick={trackTrend}>Track this trend</Button>
        {trendMsg ? <p role="status" className="mt-2 text-sm text-mist-300">{cleanInline(trendMsg)}</p> : null}

        <h3 className="mt-5 font-semibold">Trends you are tracking ({saved.length})</h3>
        {saved.length === 0 ? (
          <p className="mt-1 text-sm text-mist-400">None yet. Type a trend above and press Track this trend.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {saved.map((s, i) => (
              <li key={`${s}-${i}`} className="flex flex-wrap items-center gap-2 text-sm">
                <span>{cleanInline(s)}</span>
                <Button
                  variant="ghost"
                  onClick={() => {
                    if (!window.confirm(`Stop tracking “${cleanInline(s)}”?`)) return;
                    setSaved(saved.filter((_, j) => j !== i));
                    setTrendMsg(`Stopped tracking “${cleanInline(s)}”.`);
                  }}
                >
                  Delete
                </Button>
              </li>
            ))}
          </ul>
        )}
        <Link className="mt-3 inline-block text-sm font-semibold text-teal-glow hover:underline" to="/social">
          Add to social calendar
        </Link>
      </Card>
    </div>
  );
}

export function CreditsPage() {
  const [cat, setCat] = useState('All');
  const [tracked, setTracked] = useSyncedState<string[]>('la-credits', 'credits', []);
  const list = CREDITS.filter((c) => cat === 'All' || c.category === cat)
    .slice().sort((a,b)=>Number(/^open/i.test(b.status))-Number(/^open/i.test(a.status)));
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Free credits</h1>
        <p className="mt-1 text-sm text-mist-300">Checked Dec 2026. Verify on the official page. Credits are not cash.</p>
      </header>
      <div className="flex flex-wrap gap-2">
        {['All', ...creditCategories()].map((c) => (
          <Button key={c} variant={cat === c ? 'primary' : 'ghost'} onClick={() => setCat(c)}>{c}</Button>
        ))}
        <Link
          className="inline-flex min-h-11 items-center rounded-lg border border-navy-600 px-4 py-2 text-sm font-semibold"
          to="/searches?mode=credits&goal=startup%20credits%20grant%20apply%20eligibility&autorun=1"
        >
          Search more credits
        </Link>
      </div>
      <p role="status" className="text-sm text-mist-400">Showing {list.length} credit offers{cat === 'All' ? '' : ` in ${cat}`}.</p>
      <div className="grid gap-4 md:grid-cols-2">
        {list.map((c) => (
          <Card key={c.name}>
            <h2 className="font-semibold">{c.name}</h2>
            <p className="mt-1 font-semibold text-teal-glow">{c.value}</p>
            <p className="mt-1 text-sm text-mist-300">{c.category} · {c.status}</p>
            <p className="mt-1 text-sm">Who: {c.eligibility}</p>
            <p className="text-sm">Deadline: {c.deadline}</p>
            <div className="mt-3 flex gap-2">
              <a className="inline-flex min-h-11 items-center rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950" href={c.link} target="_blank" rel="noreferrer">
                Apply / verify
              </a>
              <Button
                variant="ghost"
                onClick={() => setTracked(tracked.includes(c.name) ? tracked.filter((x) => x !== c.name) : [...tracked, c.name])}
              >
                {tracked.includes(c.name) ? 'Tracked — remove' : 'Track'}
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
