import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useWorkspace } from '../context/WorkspaceContext';
import { fetchWebsiteDraft, draftFromPastedText, type IcpDraft } from '../lib/icpExtract';
import { requireSupabase } from '../lib/supabase';
import { errorMessage } from '../lib/errors';
import { Button, Card, EmptyState, Field } from '../components/ui';
import { cleanInline } from '../lib/markdown';
import { plural } from '../lib/format';
import { useSyncedState } from '../lib/useSyncedState';
import {
  ADVERT_CATEGORIES, ADVERT_GOALS, ADVERT_ROUTES, advertFromBusiness, advertPlan,
  advertSearchRoutes, advertStats, fixDomainToProfile, recommendAdvertRoutes, tailorAd,
  type AdvertGoal, type AdvertPost, type PastedAd,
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
/** Plain labels: AI, SaaS, HR casing; never "(s)" or "closes in 0 days". */
const plainText = (v: string | null | undefined): string => cleanInline(String(v ?? ''))
  .replace(/\bAi\b/g, 'AI').replace(/\bSaa s\b/g, 'SaaS').replace(/\bHr\b/g, 'HR')
  .replace(/(\d+)\s+(\w+)\(s\)/g, (_m, n: string, w: string) => plural(Number(n), w))
  .replace(/\bcloses in 0 days\b/gi, 'closes today')
  .replace(/\b[be]stieconnect\b/gi, 'BestieConnect');

export default function AdvertsPage() {
  const { current, businesses, businessesLoading, addBusiness, refresh } = useWorkspace();
  const biz = businesses[0];
  const [rawAd, setAd, adStatus] = useSyncedState<PastedAd>('la-advert-ad', 'advertAd', EMPTY_AD);
  const savedAd = safeAd(rawAd);
  // Shown/copied advert uses the profile website domain (.com.ng, not a
  // stale .com in saved words). Saved data itself is not deleted.
  const profileWebsite = (biz?.website_url ?? '').trim();
  const ad: PastedAd = profileWebsite ? {
    ...savedAd,
    title: fixDomainToProfile(savedAd.title, profileWebsite),
    body: fixDomainToProfile(savedAd.body, profileWebsite),
    link: fixDomainToProfile(savedAd.link || profileWebsite, profileWebsite),
  } : savedAd;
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
  const [goal, setGoal] = useState<AdvertGoal>('customers');
  const [website, setWebsite] = useState('');
  const [analysing, setAnalysing] = useState(false);
  const [draft, setDraft] = useState<IcpDraft | null>(null);
  const [pasteText, setPasteText] = useState('');
  const [copied, setCopied] = useState<string[]>([]);
  const [savingBiz, setSavingBiz] = useState(false);

  const regions = useMemo(() => [...new Set(ADVERT_ROUTES.map((x) => x.region))].sort(), []);
  const recommendations = useMemo(
    () => recommendAdvertRoutes(ADVERT_ROUTES, ad, goal), [ad.title, ad.body, ad.audience, ad.place, goal]); // eslint-disable-line
  const recByKey = useMemo(() => new Map(recommendations.map((x, i) => [x.route.key, { ...x, rank: i + 1 }])), [recommendations]);
  const routes = recommendations.map((x) => x.route).filter((x) =>
    (!cat || x.category === cat) && (!region || x.region === region) &&
    (!query.trim() || `${x.name} ${x.audience} ${x.bestFor} ${x.region}`.toLowerCase().includes(query.trim().toLowerCase())));
  const stats = advertStats(posts);
  // One save line only: the most useful status wins, never two lines
  // that repeat or contradict each other.
  const saveStatus = [adStatus, postStatus].filter(Boolean)
    .sort((a, b) => Number(/failed|retry|only/.test(b)) - Number(/failed|retry|only/.test(a)))[0] ?? '';
  useEffect(() => { if (!website && biz?.website_url) setWebsite(biz.website_url); }, [biz?.website_url]); // eslint-disable-line
  const hasAd = ad.title.trim().length > 0 && ad.body.trim().length > 0;

  function requireAd(): boolean {
    if (hasAd) { setError(''); return true; }
    setError('Create your advert first in Step 1 — analyse your business or paste title + advert words — then approve a board below.');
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
      setCopied((c) => [...new Set([...c, route.key])]);
      setNotice(`Copied for ${route.name}. Next: press Open posting page, paste it there, submit on that site, then press I posted it here.`);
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

  function markPosted(key: string) {
    const route = ADVERT_ROUTES.find((x) => x.key === key)!;
    const today = new Date().toISOString().slice(0, 10);
    if (posts.some((p) => p.routeKey === key))
      setPosts(posts.map((p) => p.routeKey === key ? { ...p, status: 'posted', date: today } : p));
    else setPosts([{ id: uid(), routeKey: key, date: today, url: '', status: 'posted', clicks: 0, sales: 0, revenue: 0 }, ...posts]);
    setNotice(`Marked posted on ${route.name}. Paste the post link in its tracker when you have it, and record clicks/sales later.`);
  }
  function useAdvert(next: PastedAd, source: string) {
    setAd(next); setApproved([]); setCopied([]); setError('');
    setNotice(`${source} Check every word is true, edit anything wrong, then approve a suggested board in Step 2. Nothing is posted yet.`);
  }
  function createFromSaved() {
    if (!biz) { setError('No saved business yet. Type your website above and press Analyse, or set it up on Homepage first.'); return; }
    useAdvert(advertFromBusiness({
      name: biz.name, description: biz.description, website: biz.website_url,
      keywords: biz.keywords, whoUses: biz.icp?.who_uses, whoPays: biz.icp?.who_pays,
      pains: biz.icp?.pains, geographies: biz.icp?.geographies,
    }, goal), `Advert created from your saved ${plainText(biz.name)} setup.`);
  }
  async function analyseWebsite() {
    const input = website.trim() || biz?.website_url || '';
    if (!input) { setError('Type your company website first.'); return; }
    setAnalysing(true); setError(''); setNotice('Analysing your website… finding what you do, who it is for, and keywords.');
    try {
      const d = await fetchWebsiteDraft(input); setDraft(d);
      useAdvert(advertFromBusiness({
        name: d.name || biz?.name || current?.name || 'Our business', description: d.description,
        website: fixDomainToProfile(d.website, profileWebsite) || profileWebsite, keywords: d.keywords, whoUses: d.whoUses, whoPays: d.whoPays,
        pains: d.pains, geographies: d.geographies,
      }, goal), 'Website analysed and advert created.');
    } catch (e) {
      setError(`${errorMessage(e, 'Could not read that website.')} Paste the main website text in the box below instead.`);
    } finally { setAnalysing(false); }
  }
  function analysePasted() {
    if (pasteText.trim().length < 80) { setError('Paste more website text first — at least a few sentences about what you sell and who it helps.'); return; }
    const d = draftFromPastedText(pasteText, website.trim()); setDraft(d);
    useAdvert(advertFromBusiness({
      name: d.name || biz?.name || current?.name || 'Our business', description: d.description,
      website: fixDomainToProfile(d.website, profileWebsite) || profileWebsite, keywords: d.keywords, whoUses: d.whoUses, pains: d.pains, geographies: d.geographies,
    }, goal), 'Advert created from the text you pasted.');
  }
  async function saveDraftBusiness() {
    if (!current || !draft) return;
    setSavingBiz(true);
    const payload = { workspace_id: current.id, name: draft.name || biz?.name || current.name,
      website_url: fixDomainToProfile(draft.website || website, profileWebsite), description: draft.description || null,
      keywords: draft.keywords, competitors: draft.competitors,
      icp: { ...(biz?.icp ?? {}), who_uses: draft.whoUses || undefined, who_pays: draft.whoPays || undefined,
        who_decides: draft.whoDecides || undefined, pains: draft.pains || undefined,
        geographies: draft.geographies || undefined, notes: `Website analysed by user. ${draft.sourceNote}` } };
    try {
      const q = biz ? requireSupabase().from('businesses').update(payload).eq('id', biz.id)
        : requireSupabase().from('businesses').insert(payload);
      const { data, error } = await q.select('*').single();
      if (error || !data) throw error ?? new Error('Save returned nothing');
      addBusiness(data); await refresh(current.id);
      setNotice('Business setup saved. Next time, press Create advert from my business.');
    } catch (e) { setError(errorMessage(e, 'Could not save business setup.')); }
    finally { setSavingBiz(false); }
  }
  const set = (patch: Partial<PastedAd>) => { setAd({ ...ad, ...patch }); setApproved([]); setCopied([]); };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Adverts Board</h1>
        <p className="mt-1 max-w-3xl text-sm text-mist-300">
          1. Analyse your business. 2. Lead Agent creates your advert. 3. It suggests free
          boards worldwide — Indeed and other job boards, directories, universities,
          classifieds, apps and social media. 4. You approve one board, copy, open it,
          paste and submit there. Nothing posts by itself, and free posting never guarantees sales.
        </p>
        <p className="mt-1 text-xs text-mist-400">{cleanInline(saveStatus)}</p>
      </header>

      {notice ? <p role="status" className="rounded-xl border border-teal-800 bg-teal-950/40 px-4 py-3 text-sm text-teal-100">{cleanInline(notice)}</p> : null}
      {error ? <p role="alert" className="rounded-xl border border-red-800/70 bg-red-950/50 px-4 py-3 text-sm text-red-200">{cleanInline(error)}</p> : null}

      <Card>
        <h2 className="font-semibold">Step 1 — Analyse your business, get your advert</h2>
        <p className="mt-1 text-sm text-mist-300">
          Pick what you want, then create the advert from your saved setup or your website.
          You can also paste/edit your own advert below. Only true claims.
        </p>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Advert goal">
          {ADVERT_GOALS.map((g) => (
            <button key={g.value} type="button" aria-pressed={goal === g.value}
              onClick={() => { setGoal(g.value); setApproved([]); setNotice(`${g.label}: ${g.hint} Press Create advert again so the words and suggested boards match.`); }}
              className={`min-h-11 rounded-xl border px-4 py-2 text-sm font-semibold ${goal === g.value ? 'border-teal-glow bg-teal-500/15 text-teal-glow' : 'border-navy-600 text-mist-200'}`}>
              {g.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-sm text-mist-400">{ADVERT_GOALS.find((g) => g.value === goal)?.hint}</p>
        <div className="mt-4 rounded-2xl border border-navy-700 p-4">
          {businessesLoading ? <p className="text-sm text-mist-300" role="status">Loading your saved business…</p>
          : biz ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="min-w-56 flex-1 text-sm"><strong>Saved business:</strong> {plainText(biz.name)}
                {biz.description ? ` — ${plainText(fixDomainToProfile(biz.description, profileWebsite))}` : ' — add what you sell on Homepage for a stronger advert.'}</p>
              <Button onClick={createFromSaved}>Create advert from my business</Button>
            </div>
          ) : (
            <p className="text-sm text-mist-300">No saved business in this workspace yet. Analyse your website here,
              or <Link className="font-semibold text-teal-glow underline" to="/">set it up on Homepage</Link> first.</p>
          )}
          <form className="mt-4 flex flex-wrap gap-3" onSubmit={(e) => { e.preventDefault(); void analyseWebsite(); }}>
            <div className="min-w-64 flex-1">
              <Field label="Or type your company website">
                <input className="w-full" value={website} placeholder="Your company website" inputMode="url"
                  onChange={(e) => setWebsite(e.target.value)} />
              </Field>
            </div>
            <div className="self-end"><Button type="submit" disabled={analysing}>
              {analysing ? 'Analysing website…' : 'Analyse website + create advert'}</Button></div>
          </form>
          <details className="mt-3">
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-mist-200">Website will not read? Paste its main text</summary>
            <textarea className="min-h-24 w-full" value={pasteText} aria-label="Paste website text"
              placeholder="Paste what your website says: what you sell, who it helps, where you serve…"
              onChange={(e) => setPasteText(e.target.value)} />
            <Button variant="ghost" className="mt-2" onClick={analysePasted}>Create advert from pasted text</Button>
          </details>
          {draft ? (
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
              <span>Found: <strong>{plainText(draft.name || 'your business')}</strong>
                {draft.keywords.length ? ` · keywords: ${plainText(draft.keywords.slice(0, 6).join(', '))}` : ''}</span>
              <Button variant="ghost" disabled={savingBiz} onClick={() => void saveDraftBusiness()}>
                {savingBiz ? 'Saving setup…' : 'Save this business setup'}</Button>
            </div>
          ) : null}
        </div>
        <h3 className="mt-5 font-semibold">Check / edit your advert</h3>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Advert title">
            <input ref={titleRef} className="w-full" value={ad.title} placeholder="What are you advertising?"
              onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field label="Your website link" hint="From your business profile. We add a small tag per board so you can see which board brought people.">
            <input className="w-full" value={ad.link} placeholder="Your website link" inputMode="url"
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
            <input className="w-full" value={ad.audience} placeholder="Who should see this advert?"
              onChange={(e) => set({ audience: e.target.value })} />
          </Field>
          <Field label="Price (optional)">
            <input className="w-full" value={ad.price} placeholder="Free to start, or your price"
              onChange={(e) => set({ price: e.target.value })} />
          </Field>
          <Field label="Contact (optional)">
            <input className="w-full" value={ad.contact} placeholder="Email or WhatsApp people can reach"
              onChange={(e) => set({ contact: e.target.value })} />
          </Field>
          <Field label="Your city / country">
            <input className="w-full" value={ad.place} placeholder="Your city and country"
              onChange={(e) => set({ place: e.target.value })} />
          </Field>
        </div>
        <p className="mt-3 text-sm text-mist-300" role="status">
          {hasAd
            ? 'Advert ready. Step 2 boards are ranked for you — approve one, copy, open it, paste there, then mark posted.'
            : 'Create the advert above, or add a title and advert words — then suggested boards below can copy it.'}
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
              {plainText(s.label)} ↗
            </a>
          ))}
        </div>
      </Card>

      <Card>
        <h2 className="font-semibold">Step 2 — Suggested free boards for you (worldwide)</h2>
        <p className="mt-1 text-sm text-mist-300">
          {plural(ADVERT_ROUTES.length, 'board')}, ranked for “{ADVERT_GOALS.find((g) => g.value === goal)?.label}”.
          Start with the top suggestions. Free tiers and rules change — always verify on the site;
          boards that may cost money say so and rank lower.
          Tracker: {plural(stats.posted, 'posted advert')} · {plural(stats.planned, 'planned advert')} · {plural(stats.clicks, 'click')} · {plural(stats.sales, 'sale')}
          {stats.best ? ` · best so far: ${ADVERT_ROUTES.find((x) => x.key === stats.best!.routeKey)?.name ?? stats.best.routeKey}` : ''}.
        </p>
        <div className="mt-3 rounded-xl bg-navy-800/60 p-3 text-sm">
          <strong>Start here:</strong>{' '}
          {recommendations.slice(0, 6).map((x, i) => `${i + 1}. ${x.route.name}`).join(' · ')}
        </div>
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
            <input className="w-full" value={query} placeholder="Search by place or board type"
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
                  <h3 className="font-semibold text-mist-100">{plainText(route.name)}
                    {(recByKey.get(route.key)?.rank ?? 99) <= 6
                      ? <span className="ml-2 rounded-full bg-teal-500/15 px-2 py-0.5 text-xs text-teal-glow">Suggested #{recByKey.get(route.key)?.rank}</span> : null}
                  </h3>
                  <p className="mt-1 text-teal-100">Why suggested: {plainText((recByKey.get(route.key)?.reasons ?? []).join(' · '))}.</p>
                  <p className="mt-0.5 text-mist-400">{plainText(route.category)} · {plainText(route.region)} · {plainText(route.cost)}</p>
                  <p className="mt-1 text-mist-300">Who sees it: {plainText(route.audience)}. Best for: {plainText(route.bestFor)}.</p>
                  <p className="mt-1 text-mist-400">Rules: {plainText(route.rules)}</p>

                  {openKey === route.key ? (
                    <div className="mt-3 rounded-lg bg-navy-800 p-3">
                      <p className="font-semibold">{plainText(t.title)}</p>
                      <p className="mt-1 whitespace-pre-line">{plainText(t.body) || 'Paste your advert in Step 1 first.'}</p>
                      {route.limit ? <p className="mt-1 text-xs text-mist-400">Fitted to this board&apos;s {route.limit}-character limit.</p> : null}
                    </div>
                  ) : null}

                  <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3">
                    <input type="checkbox" className="h-5 w-5 shrink-0" checked={isApproved}
                      onChange={(e) => setApproved(e.target.checked ? [...approved, route.key] : approved.filter((k) => k !== route.key))} />
                    <span>I approve this advert for {plainText(route.name)} and I will follow its rules.</span>
                  </label>

                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button variant="ghost" onClick={() => { if (requireAd()) setOpenKey(openKey === route.key ? '' : route.key); }}>
                      {openKey === route.key ? 'Hide my advert' : 'See my advert for this board'}
                    </Button>
                    <Button variant="ghost" disabled={!isApproved} title={isApproved ? '' : 'Tick approve first'}
                      onClick={() => void copyAd(route.key)}>
                      {isApproved ? 'Copy advert' : 'Copy (approve first)'}
                    </Button>
                    {isApproved && hasAd ? (
                      <a href={route.postUrl} target="_blank" rel="noreferrer"
                        aria-label={`Open ${route.name} posting page in a new tab`}
                        onClick={() => setNotice(`Opened ${route.name}. Paste your copied advert there, submit on that site, then come back and press I posted it.`)}
                        className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 bg-navy-800/50 px-5 py-2.5 text-sm font-semibold text-mist-200 hover:border-teal-glow/60">
                        Open posting page ↗
                      </a>
                    ) : (
                      <Button variant="ghost" disabled title="Approve this board and create your advert first">
                        Open posting page (approve first)
                      </Button>
                    )}
                    <Button variant="ghost" disabled={!isApproved || !hasAd}
                      title={isApproved ? 'Use after you submit on the board site' : 'Approve first'}
                      onClick={() => markPosted(route.key)}>
                      {copied.includes(route.key) ? 'I posted it ✓' : 'I posted it'}
                    </Button>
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
            <li key={row.day}><strong className="text-mist-100">{row.day}:</strong> {plainText(row.names.join(', '))} — {plainText(row.note)}</li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-mist-400">
          One honest advert per board. Answer every reply. Record clicks and sales in the tracker so you learn which boards pay.
        </p>
      </Card>
    </div>
  );
}
