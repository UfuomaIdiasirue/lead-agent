import { useMemo, useRef, useState } from 'react';
import { Button, Card, EmptyState, Field } from '../components/ui';
import { cleanInline } from '../lib/markdown';
import { useSyncedState } from '../lib/useSyncedState';
import {
  ADVERT_CATEGORIES, ADVERT_ROUTES, advertPlan, advertSearchRoutes,
  advertStats, tailorAd, type AdvertPost, type PastedAd,
} from '../lib/advertsBoard';

const EMPTY_AD: PastedAd = { title: '', body: '', link: '', audience: '', price: '', contact: '', place: '' };
/** Saved data in an old/odd shape must never blank this page. */
const str = (v: unknown) => (typeof v === 'string' ? v : '');
function safeAd(v: unknown): PastedAd {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { title: str(o.title), body: str(o.body), link: str(o.link),
    audience: str(o.audience), price: str(o.price), contact: str(o.contact), place: str(o.place) };
}
function safePosts(v: unknown): AdvertPost[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => ({
      id: str(x.id) || Math.random().toString(36).slice(2, 10),
      routeKey: str(x.routeKey), date: str(x.date), url: str(x.url),
      status: (['planned', 'posted', 'live', 'expired'].includes(str(x.status))
        ? str(x.status) : 'planned') as AdvertPost['status'],
      clicks: Math.max(0, Number(x.clicks) || 0),
      sales: Math.max(0, Number(x.sales) || 0),
      revenue: Math.max(0, Number(x.revenue) || 0),
    })).filter((x) => x.routeKey);
}
const uid = () => Math.random().toString(36).slice(2, 10);
const num = (v: string) => Math.max(0, Number(v) || 0);

export default function AdvertsPage() {
  const [rawAd, setAd, adStatus] = useSyncedState<PastedAd>('la-advert-ad', 'advertAd', EMPTY_AD);
  const ad = safeAd(rawAd);
  const [rawPosts, setPosts, postStatus] = useSyncedState<AdvertPost[]>('la-advert-posts', 'advertPosts', []);
  const posts = safePosts(rawPosts);
  const [cat, setCat] = useState('');
  const [region, setRegion] = useState('');
  const [query, setQuery] = useState('');
  const [openKey, setOpenKey] = useState('');
  const [approved, setApproved] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const titleRef = useRef<HTMLInputElement | null>(null);

  const regions = useMemo(() => [...new Set(ADVERT_ROUTES.map((x) => x.region))].sort(), []);
  const routes = ADVERT_ROUTES.filter((x) =>
    (!cat || x.category === cat) && (!region || x.region === region) &&
    (!query.trim() || `${x.name} ${x.audience} ${x.bestFor} ${x.region}`.toLowerCase().includes(query.trim().toLowerCase())));
  const stats = advertStats(posts);
  const hasAd = ad.title.trim().length > 0 && ad.body.trim().length > 0;

  function requireAd(): boolean {
    if (hasAd) { setError(''); return true; }
    setError('Paste your advert first: give it a title and the advert words in Step 1, then copy it to any board below.');
    titleRef.current?.focus();
    titleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return false;
  }

  async function copyAd(key: string) {
    if (!requireAd()) return;
    const route = ADVERT_ROUTES.find((x) => x.key === key)!;
    const t = tailorAd(route, ad);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('no clipboard');
      await navigator.clipboard.writeText(`${t.title}\n\n${t.body}`);
      setNotice(`Copied your advert for ${route.name}. Now open ${route.name}, paste it there, and follow its rules.`);
      setError('');
    } catch {
      setOpenKey(key);
      setError('Copy did not work in this browser. Your advert is shown under the board — select it and copy by hand.');
    }
  }

  function track(key: string) {
    if (posts.some((p) => p.routeKey === key)) { setNotice('Already in your tracker below that board.'); return; }
    setPosts([{ id: uid(), routeKey: key, date: new Date().toISOString().slice(0, 10), url: '', status: 'planned', clicks: 0, sales: 0, revenue: 0 }, ...posts]);
    setNotice('Added to your tracker. After you post, set it to Posted and paste the post link.');
  }

  const set = (patch: Partial<PastedAd>) => setAd({ ...ad, ...patch });

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Adverts Board</h1>
        <p className="mt-1 max-w-3xl text-sm text-mist-300">
          Paste one business advert. Lead Agent shows free places worldwide to post it —
          universities, job boards, directories, classifieds, apps and social media —
          with each place&apos;s rules. You copy, open the site, and post it yourself.
          Nothing posts by itself, and free posting never guarantees sales.
        </p>
        <p className="mt-1 text-xs text-mist-400">{cleanInline(adStatus)} · {cleanInline(postStatus)}</p>
      </header>

      {notice ? <p role="status" className="rounded-xl border border-teal-800 bg-teal-950/40 px-4 py-3 text-sm text-teal-100">{cleanInline(notice)}</p> : null}
      {error ? <p role="alert" className="rounded-xl border border-red-800/70 bg-red-950/50 px-4 py-3 text-sm text-red-200">{cleanInline(error)}</p> : null}

      <Card>
        <h2 className="font-semibold">Step 1 — Paste your advert</h2>
        <p className="mt-1 text-sm text-mist-300">
          Example title: “BestieConnect — staff wellbeing for remote teams”.
          Example words: what you sell, who it helps, and one true proof. Only true claims.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Advert title">
            <input ref={titleRef} className="w-full" value={ad.title} placeholder="What are you advertising?"
              onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field label="Your link (https)" hint="We add a tracking tag per board so you can see which board brought people.">
            <input className="w-full" value={ad.link} placeholder="https://your-website.com" inputMode="url"
              onChange={(e) => set({ link: e.target.value })} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Advert words">
              <textarea className="min-h-28 w-full" value={ad.body}
                placeholder="Paste your advert here. Say what it is, who it helps, and why it is good — only true things."
                onChange={(e) => set({ body: e.target.value })} />
            </Field>
          </div>
          <Field label="Who is it for?">
            <input className="w-full" value={ad.audience} placeholder="e.g. HR managers, students, local shops"
              onChange={(e) => set({ audience: e.target.value })} />
          </Field>
          <Field label="Price (optional)">
            <input className="w-full" value={ad.price} placeholder="e.g. Free to start, or ₦5,000/month"
              onChange={(e) => set({ price: e.target.value })} />
          </Field>
          <Field label="Contact (optional)">
            <input className="w-full" value={ad.contact} placeholder="Email or WhatsApp people can reach"
              onChange={(e) => set({ contact: e.target.value })} />
          </Field>
          <Field label="Your city / country">
            <input className="w-full" value={ad.place} placeholder="e.g. Port Harcourt, Nigeria"
              onChange={(e) => set({ place: e.target.value })} />
          </Field>
        </div>
        <p className="mt-3 text-sm text-mist-300" role="status">
          {hasAd
            ? 'Advert ready. Pick a board in Step 2, approve it, copy it, then open the board and paste.'
            : 'Add a title and the advert words above — then every board below can copy your advert.'}
        </p>
      </Card>

      <Card>
        <h2 className="font-semibold">Find more boards near you</h2>
        <p className="mt-1 text-sm text-mist-300">
          Universities, student unions, classifieds and directories in your own city are often the best free boards.
          These searches find them:
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {advertSearchRoutes(ad.place, ad.audience || ad.title).map((s) => (
            <a key={s.label} href={s.url} target="_blank" rel="noreferrer"
              className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 bg-navy-800/50 px-4 py-2 text-sm font-semibold text-mist-200 hover:border-teal-glow/60">
              {cleanInline(s.label)} ↗
            </a>
          ))}
        </div>
      </Card>

      <Card>
        <h2 className="font-semibold">Step 2 — Choose where to post (free boards worldwide)</h2>
        <p className="mt-1 text-sm text-mist-300">
          {ADVERT_ROUTES.length} boards. Free tiers and rules change — always verify on the site.
          Tracker: {stats.posted} posted · {stats.planned} planned · {stats.clicks} clicks · {stats.sales} sales
          {stats.best ? ` · best so far: ${ADVERT_ROUTES.find((x) => x.key === stats.best!.routeKey)?.name ?? stats.best.routeKey}` : ''}.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Field label="Type of board">
            <select className="w-full" value={cat} onChange={(e) => setCat(e.target.value)}>
              <option value="">All types</option>
              {ADVERT_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c} ({ADVERT_ROUTES.filter((x) => x.category === c).length})</option>
              ))}
            </select>
          </Field>
          <Field label="Place">
            <select className="w-full" value={region} onChange={(e) => setRegion(e.target.value)}>
              <option value="">Worldwide + everywhere</option>
              {regions.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </Field>
          <Field label="Search boards">
            <input className="w-full" value={query} placeholder="e.g. university, WhatsApp, Nigeria"
              onChange={(e) => setQuery(e.target.value)} />
          </Field>
        </div>

        {routes.length === 0 ? (
          <div className="mt-4"><EmptyState title="No board matches that" body="Clear the search or pick All types — every board is still here." /></div>
        ) : (
          <div className="mt-4 grid gap-3 lg:grid-cols-2">
            {routes.map((route) => {
              const t = tailorAd(route, ad);
              const isApproved = approved.includes(route.key);
              const post = posts.find((p) => p.routeKey === route.key);
              return (
                <article key={route.key} className="rounded-xl border border-navy-700 p-4 text-sm">
                  <h3 className="font-semibold text-mist-100">{cleanInline(route.name)}</h3>
                  <p className="mt-0.5 text-mist-400">{cleanInline(route.category)} · {cleanInline(route.region)} · {cleanInline(route.cost)}</p>
                  <p className="mt-1 text-mist-300">Who sees it: {cleanInline(route.audience)}. Best for: {cleanInline(route.bestFor)}.</p>
                  <p className="mt-1 text-mist-400">Rules: {cleanInline(route.rules)}</p>

                  {openKey === route.key ? (
                    <div className="mt-3 rounded-lg bg-navy-800 p-3">
                      <p className="font-semibold">{cleanInline(t.title)}</p>
                      <p className="mt-1 whitespace-pre-line">{cleanInline(t.body) || 'Paste your advert in Step 1 first.'}</p>
                      {route.limit ? <p className="mt-1 text-xs text-mist-400">Fitted to this board&apos;s {route.limit}-character limit.</p> : null}
                    </div>
                  ) : null}

                  <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3">
                    <input type="checkbox" className="h-5 w-5 shrink-0" checked={isApproved}
                      onChange={(e) => setApproved(e.target.checked ? [...approved, route.key] : approved.filter((k) => k !== route.key))} />
                    <span>I approve this advert for {cleanInline(route.name)} and I will follow its rules.</span>
                  </label>

                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button variant="ghost" onClick={() => { if (requireAd()) setOpenKey(openKey === route.key ? '' : route.key); }}>
                      {openKey === route.key ? 'Hide my advert' : 'See my advert for this board'}
                    </Button>
                    <Button variant="ghost" disabled={!isApproved} title={isApproved ? '' : 'Tick approve first'}
                      onClick={() => void copyAd(route.key)}>
                      {isApproved ? 'Copy advert' : 'Copy (approve first)'}
                    </Button>
                    <a href={route.postUrl} target="_blank" rel="noreferrer"
                      aria-label={`Open ${route.name} posting page in a new tab`}
                      className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 bg-navy-800/50 px-5 py-2.5 text-sm font-semibold text-mist-200 hover:border-teal-glow/60">
                      Open posting page ↗
                    </a>
                    {!post ? <Button variant="ghost" onClick={() => track(route.key)}>Track this posting</Button> : null}
                  </div>

                  {post ? (
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
                      <label>Status
                        <select className="w-full rounded-lg bg-navy-900 p-2" value={post.status}
                          onChange={(e) => setPosts(posts.map((p) => p.id === post.id ? { ...p, status: e.target.value as AdvertPost['status'] } : p))}>
                          <option value="planned">Planned</option>
                          <option value="posted">Posted</option>
                          <option value="live">Live</option>
                          <option value="expired">Expired</option>
                        </select>
                      </label>
                      <label>Date posted
                        <input type="date" className="w-full rounded-lg bg-navy-900 p-2" value={post.date}
                          onChange={(e) => setPosts(posts.map((p) => p.id === post.id ? { ...p, date: e.target.value } : p))} />
                      </label>
                      {(['clicks', 'sales', 'revenue'] as const).map((k) => (
                        <label key={k} className="capitalize">{k}
                          <input type="number" min="0" className="w-full rounded-lg bg-navy-900 p-2" value={post[k] || ''}
                            onChange={(e) => setPosts(posts.map((p) => p.id === post.id ? { ...p, [k]: num(e.target.value) } : p))} />
                        </label>
                      ))}
                      <label className="col-span-2 sm:col-span-5">Link to your post
                        <input className="w-full rounded-lg bg-navy-900 p-2" value={post.url} placeholder="https://… paste after posting"
                          onChange={(e) => setPosts(posts.map((p) => p.id === post.id ? { ...p, url: e.target.value } : p))} />
                      </label>
                      <div className="col-span-2 flex flex-wrap gap-2 sm:col-span-5">
                        {post.url.trim() ? (
                          <a href={post.url.trim()} target="_blank" rel="noreferrer"
                            className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-4 py-2 text-sm font-semibold text-teal-glow">
                            Open my post ↗
                          </a>
                        ) : null}
                        <Button variant="danger" onClick={() => { setPosts(posts.filter((p) => p.id !== post.id)); setNotice(`Removed ${route.name} from your tracker.`); }}>
                          Remove from tracker
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </Card>

      <Card>
        <h2 className="font-semibold">Step 3 — Post in this order (do not blast everything at once)</h2>
        <ul className="mt-2 space-y-2 text-sm text-mist-300">
          {advertPlan(ADVERT_ROUTES).map((row) => (
            <li key={row.day}><strong className="text-mist-100">{row.day}:</strong> {cleanInline(row.names.join(', '))} — {cleanInline(row.note)}</li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-mist-400">
          One honest advert per board. Answer every reply. Record clicks and sales in the tracker so you learn which boards pay.
        </p>
      </Card>
    </div>
  );
}
