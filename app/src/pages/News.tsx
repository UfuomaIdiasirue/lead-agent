import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useWorkspace } from '../context/WorkspaceContext';
import { Button, Card, EmptyState } from '../components/ui';
import { cleanInline } from '../lib/markdown';
import { NEWS_DIRECTORIES, classifyNews, dedupeSortNews, isJobPostingNews, newsQueries, partnershipIdeas, type NewsItem } from '../lib/news';
import { fetchServerNews } from '../lib/serverDiscovery';
import { runSearchHref } from '../lib/searchRun';
import { formatDate } from '../lib/format';

const KIND_LABEL: Record<NewsItem['kind'], string> = {
  topic: 'Your topics', competitor: 'Competitor', funding: 'Funding',
  partnership: 'Partnership', product: 'New product / feature',
};

async function fetchHn(query: string, competitors: string[]): Promise<NewsItem[]> {
  const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=10`;
  const r = await fetch(url); if (!r.ok) throw new Error('Hacker News unavailable');
  const j = await r.json();
  return (j.hits ?? []).filter((h: { url?: string; title?: string }) => h.url && h.title).map((h: { objectID: string; title: string; url: string; created_at: string }) => ({
    id: `hn-${h.objectID}`, title: h.title, url: h.url, source: 'Hacker News',
    date: h.created_at?.slice(0, 10) ?? null, snippet: '',
    kind: classifyNews(h.title, '', competitors),
  }));
}
async function fetchDevto(tag: string, competitors: string[]): Promise<NewsItem[]> {
  const t = tag.toLowerCase().split(/\s+/)[0].replace(/[^a-z0-9]/g, '');
  if (!t) return [];
  const r = await fetch(`https://dev.to/api/articles?tag=${t}&per_page=8`);
  if (!r.ok) throw new Error('Dev.to unavailable');
  const j = await r.json();
  return (j ?? []).map((a: { id: number; title: string; url: string; published_at: string; description?: string }) => ({
    id: `dev-${a.id}`, title: a.title, url: a.url, source: 'Dev.to',
    date: a.published_at?.slice(0, 10) ?? null, snippet: a.description ?? '',
    kind: classifyNews(a.title, a.description ?? '', competitors),
  }));
}

export default function NewsPage() {
  const { businesses, businessesLoading, current } = useWorkspace();
  const biz = businesses[0];
  const keywords = biz?.keywords ?? [];
  const competitors = biz?.competitors ?? [];
  const storageKey = `lead-agent:news-saved:${current?.id ?? 'none'}`;
  const [items, setItems] = useState<NewsItem[]>([]);
  const [saved, setSaved] = useState<NewsItem[]>([]); const savedLoaded=useRef('');
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(storageKey) ?? '[]'); setSaved(Array.isArray(v) ? dedupeSortNews(v as NewsItem[]) : []); }
    catch { setSaved([]); } savedLoaded.current=storageKey;
  }, [storageKey]);
  const [busy, setBusy] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [note, setNote] = useState('');
  const [filter, setFilter] = useState('all');
  const [hiddenCount, setHiddenCount] = useState(0);

  useEffect(() => { if(savedLoaded.current===storageKey) localStorage.setItem(storageKey, JSON.stringify(saved)); }, [saved, storageKey]);

  const genRef = useRef(0);
  const refresh = useCallback(async () => {
    if (!current) return;
    const gen = ++genRef.current;
    setBusy(true); setNote('Loading latest dated news…');
    try {
    const queries = newsQueries(keywords, competitors);
    const errors: string[] = [];
    const jobs: Promise<NewsItem[]>[] = [
      fetchServerNews(current.id, queries.map(q => q.query)).then(rows => rows.map((r, i) => ({
        id: `exa-${r.url}-${i}`, title: r.title, url: r.url, source: r.source || 'Web search',
        date: r.date, snippet: r.snippet ?? '', kind: classifyNews(r.title, r.snippet ?? '', competitors),
      }))).catch(() => { errors.push('wider web search'); return []; }),
      ...queries.slice(0, 6).map(q => fetchHn(q.query.replace(/site:[^ ]+/g, '').replace(/ OR /g, ' '), competitors)
        .catch(() => { errors.push('Hacker News'); return [] as NewsItem[]; })),
      ...(keywords.length ? keywords.slice(0, 3) : ['startup', 'business']).map(k =>
        fetchDevto(k, competitors).catch(() => { errors.push('Dev.to'); return [] as NewsItem[]; })),
    ];
    const results = (await Promise.all(jobs)).flat();
    if (gen !== genRef.current) return;
    // Job listings and duplicate stories are hidden, and counted openly.
    const deduped = dedupeSortNews(results);
    setHiddenCount(Math.max(0, results.length - deduped.length));
    const fresh = deduped.slice(0, 80);
    setItems(fresh);
    const dates = fresh.map((i) => i.date).filter(Boolean).sort() as string[];
    setNote(fresh.length
      ? `Loaded just now — ${fresh.length} ${fresh.length === 1 ? 'story' : 'stories'}${dates.length ? `, ${formatDate(dates[0])} to ${formatDate(dates[dates.length-1])}, newest first` : ' (dates unknown)'}. Older than 30 days is labelled old.${errors.length ? ` Some sources did not answer (${[...new Set(errors)].join(', ')}).` : ''}`
      : 'No news came back this time. Tap Check latest news again, or open a news directory below.');
    } catch { if (gen === genRef.current) setNote('News could not load. Tap Check latest news to retry.'); }
    finally { if (gen === genRef.current) { setBusy(false); setLoaded(true); } }
  }, [current, keywords.join('|'), competitors.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  const autoKey = useRef('');
  useEffect(() => { setItems([]); setNote(''); setLoaded(false); setBusy(true); genRef.current++; }, [current?.id]);
  useEffect(() => {
    const key = `${current?.id ?? ''}|${keywords.join(',')}|${competitors.join(',')}`;
    if (!current || autoKey.current === key) return;
    autoKey.current = key; void refresh();
  }, [current, keywords, competitors, refresh]);

  // Display-side guard too: a job listing never shows as news, even if it
  // was saved before this filter existed.
  const newsOnly = items.filter((i) => !isJobPostingNews(i));
  const savedNews = saved.filter((i) => !isJobPostingNews(i));
  const shown = dedupeSortNews(newsOnly).filter((i) => filter === 'all' || i.kind === filter);
  const isSaved = (id: string) => saved.some((s) => s.id === id);

  return (
    <div className="space-y-6">
      <header>
        <h1>Latest news</h1>
        <p className="mt-1 max-w-2xl text-sm text-mist-300">
          World, company, Wellfound, YC and your topics{keywords.length ? <> (<strong>{keywords.slice(0, 4).join(', ')}</strong>)</> : null}
          {competitors.length ? <> and competitors (<strong>{competitors.slice(0, 4).join(', ')}</strong>)</> : null} —
          funding, features and partnerships, with source and date.
        </p>
      </header>

      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={refresh} disabled={busy}>{busy ? 'Checking news…' : 'Check latest news'}</Button>
          <select className="w-auto" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter news">
            <option value="all">All news</option>
            {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <Link className="text-sm font-semibold text-teal-glow hover:underline" to={runSearchHref("latest world company news funding launch hiring", "signals")}>Run wider news search</Link>
        </div>
        {businessesLoading ? <p className="mt-2 text-sm text-mist-400" role="status">Loading your business topics...</p> : !biz ? <p className="mt-2 text-sm text-mist-400">Add your business and competitors in Settings for matching news.</p> : null}
        {note ? <p className="mt-2 text-sm text-mist-300" role="status">{cleanInline(note)}</p> : null}
        {hiddenCount > 0 ? <p className="mt-1 text-sm text-mist-400">{hiddenCount} {hiddenCount === 1 ? 'duplicate or job listing' : 'duplicates or job listings'} hidden — job listings belong in Job Finder, not News.</p> : null}
      </Card>

      {busy && items.length === 0 ? (
        <Card><h2 className="font-semibold">News</h2>
          <p className="mt-2 text-sm text-mist-300" role="status" aria-live="polite">Loading latest news...</p></Card>
      ) : !loaded && items.length === 0 ? (
        <Card><h2 className="font-semibold">News</h2>
          <p className="mt-2 text-sm text-mist-300" role="status" aria-live="polite">Loading latest news...</p></Card>
      ) : items.length === 0 ? (
        <EmptyState title="No news came back" body="Tap Check latest news to try again, or open a directory below." />
      ) : (
        <Card>
          <h2 className="font-semibold">News ({busy ? 'Loading…' : `${shown.length} shown`})</h2>
          {busy ? <p className="mt-2 text-sm text-mist-400" role="status">Checking for newer stories...</p> : null}
          {shown.length === 0 ? <p className="mt-2 text-sm text-mist-400">No stories in this filter. Choose All news to see everything loaded.</p> : null}
          <ul className="mt-3 divide-y divide-navy-700">
            {shown.map((i) => (
              <li key={i.id} className="py-3">
                <p className="text-sm">
                  <span className="rounded-full bg-teal-500/15 px-2 py-0.5 text-xs font-semibold text-teal-glow">{KIND_LABEL[i.kind]}</span>{' '}
                  <a className="font-medium hover:underline" href={i.url} target="_blank" rel="noreferrer">{cleanInline(i.title).replace(/\s*\|\s*/g, ' · ').replace(/\bbestieconnect\b/gi, 'BestieConnect')}</a>
                </p>
                <p className="mt-1 text-xs text-mist-400">{cleanInline(i.source).replace(/\bExa\b/gi, 'Web search')}{i.date ? ` · ${formatDate(i.date)}${Date.now()-new Date(i.date).getTime()>30*86400000?' · old':''}` : ' · date unknown'}</p>
                {i.snippet ? <p className="mt-1 text-sm text-mist-300">{cleanInline(i.snippet).replace(/\s*\|\s*/g, ' · ')}</p> : null}
                <Button variant="ghost" className="mt-2"
                  onClick={() => setSaved(isSaved(i.id) ? saved.filter((s) => s.id !== i.id) : [i, ...saved])}>
                  {isSaved(i.id) ? 'Saved — tap to remove' : 'Save to track'}
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {savedNews.length ? (
        <Card>
          <h2 className="font-semibold">Saved to track ({savedNews.length})</h2>
          <ul className="mt-3 space-y-2">
            {savedNews.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-2 text-sm">
                <a className="font-medium hover:underline" href={i.url} target="_blank" rel="noreferrer">{cleanInline(i.title).replace(/\s*\|\s*/g, ' · ').replace(/\bbestieconnect\b/gi, 'BestieConnect')}</a>
                <span className="text-xs text-mist-400">{cleanInline(i.source).replace(/\bExa\b/gi, 'Web search')}{i.date ? ` · ${formatDate(i.date)}` : ''}</span>
                <Button variant="danger" onClick={() => setSaved(saved.filter((s) => s.id !== i.id))}>Delete</Button>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card>
        <h2 className="font-semibold">News and company directories</h2>
        <p className="mt-1 text-sm text-mist-300">Open the official directory, or run a fresh public search inside it.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {NEWS_DIRECTORIES.map(d => <div key={d.name} className="rounded-xl border border-navy-700 p-3">
            <p className="font-semibold">{d.name}</p>
            <div className="mt-2 flex flex-wrap gap-3 text-sm font-semibold">
              <a className="text-teal-glow hover:underline" href={d.url} target="_blank" rel="noreferrer">Open directory</a>
              <Link className="text-teal-glow hover:underline" to={runSearchHref(d.query, 'signals')}>Latest from {d.name}</Link>
            </div>
          </div>)}
        </div>
      </Card>

      <Card>
        <h2 className="font-semibold">Partnership ideas from this news</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-mist-300">
          {partnershipIdeas(keywords, competitors).map((idea) => <li key={idea}>{cleanInline(idea)}</li>)}
        </ul>
        <p className="mt-3 text-sm text-mist-400">
          Found a partner? <Link className="font-semibold text-teal-glow hover:underline" to="/searches">Search partnerships in Find people</Link>.
        </p>
      </Card>
    </div>
  );
}
