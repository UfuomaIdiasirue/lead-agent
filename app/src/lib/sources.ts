/**
 * S1 free public source connectors — browser-side, no keys, no scraping.
 * Official public APIs only. Each connector is capped (queries/results)
 * and reports its own errors; one failing source never kills a run.
 */
import { recencyCutoff, truncateQuote, type Candidate, type SearchPlan, type SourceKey } from './discovery';
import { errorMessage } from './errors';
import { parseDevHuntSitemap, slugWords } from './growth';

const cache = new Map<string, { at: number; data: unknown }>();
const lastCallByHost = new Map<string, number>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Global per-host pacing: at most ~1 request / 700ms per source host. */
async function pace(url: string) {
  const host = new URL(url).host;
  const wait = 700 - (Date.now() - (lastCallByHost.get(host) ?? 0));
  if (wait > 0) await sleep(wait);
  lastCallByHost.set(host, Date.now());
}

async function fetchRaw(url: string, timeoutMs: number): Promise<Response> {
  await pace(url);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    let res = await fetch(url, { headers: { Accept: 'application/json, application/rss+xml, text/xml' }, signal: ctl.signal });
    if (res.status === 429) {
      await sleep(2500); // one polite retry with backoff
      res = await fetch(url, { headers: { Accept: 'application/json, application/rss+xml, text/xml' }, signal: ctl.signal });
      if (res.status === 429) {
        throw new Error('rate-limited by source (HTTP 429) — wait a minute and run again');
      }
    }
    return res;
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new Error(`timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw e;
  } finally { clearTimeout(timer); }
}

async function getJson(url: string, timeoutMs = 15000): Promise<unknown> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.data;
  const res = await fetchRaw(url, timeoutMs);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  cache.set(url, { at: Date.now(), data });
  return data;
}

async function getText(url: string, timeoutMs = 15000): Promise<string> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.data as string;
  const res = await fetchRaw(url, timeoutMs);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.text();
  cache.set(url, { at: Date.now(), data });
  return data;
}

const stripTags = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ').trim();

export interface RssItem { title: string; link: string; description: string; pubDate: string | null }

/** Minimal RSS/Atom item parser (tested). */
export function parseRss(xml: string): RssItem[] {
  const items = xml.match(/<item[\s>][\s\S]*?<\/item>/g) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/g) ?? [];
  const pick = (block: string, tag: string) => {
    const m = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
    return m ? stripTags(m[1]) : '';
  };
  return items.map((block) => {
    const href = block.match(/<link[^>]*href="([^"]+)"/)?.[1];
    return {
      title: pick(block, 'title'),
      link: pick(block, 'link') || href || '',
      description: pick(block, 'description') || pick(block, 'summary') || pick(block, 'content'),
      pubDate: pick(block, 'pubDate') || pick(block, 'published') || pick(block, 'updated') || null,
    };
  }).filter((i) => i.title && i.link);
}

const enc = encodeURIComponent;
/** Source-level recency: ask each API for newest first; when the user picked
 *  an explicit window, also pass its cutoff where the API supports it.
 *  Default 'any' still sorts newest-first — old posts can appear, ranked lower. */
export function hnSearchUrl(query: string, plan: SearchPlan, now = new Date()): string {
  const cutoff = recencyCutoff(plan.recency, now);
  const filter = cutoff ? `&numericFilters=${enc(`created_at_i>${Math.floor(cutoff.getTime() / 1000)}`)}` : '';
  return `https://hn.algolia.com/api/v1/search_by_date?query=${enc(query)}&hitsPerPage=15${filter}`;
}
export function githubSearchUrl(query: string, plan: SearchPlan, now = new Date()): string {
  const cutoff = recencyCutoff(plan.recency, now);
  const since = cutoff ? `+created:>=${cutoff.toISOString().slice(0, 10)}` : '';
  return `https://api.github.com/search/issues?q=${enc(query)}+is:issue${since}&sort=created&order=desc&per_page=15`;
}
export function stackExchangeUrl(query: string, plan: SearchPlan, now = new Date()): string {
  const cutoff = recencyCutoff(plan.recency, now);
  const from = cutoff ? `&fromdate=${Math.floor(cutoff.getTime() / 1000)}` : '';
  return `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=creation&q=${enc(query)}&site=stackoverflow&pagesize=15&filter=withbody${from}`;
}
export function blueskySearchUrl(query: string, plan: SearchPlan, now = new Date()): string {
  const cutoff = recencyCutoff(plan.recency, now);
  const since = cutoff ? `&since=${enc(cutoff.toISOString())}` : '';
  return `https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${enc(query)}&limit=15&sort=latest${since}`;
}

async function fetchHn(plan: SearchPlan): Promise<Candidate[]> {
  const out: Candidate[] = [];
  for (const q of plan.queries.slice(0, 2)) { // HN: max 2, paced+cached (rate-limit fix)
    const data = (await getJson(
      hnSearchUrl(q, plan),
    )) as { hits?: Record<string, unknown>[] };
    for (const h of data.hits ?? []) {
      const objectId = String(h.objectID ?? '');
      if (!objectId) continue;
      const title = String(h.title ?? h.story_title ?? '').trim();
      const body = String(h.story_text ?? h.comment_text ?? '');
      out.push({
        sourceKey: 'hn_algolia',
        name: String(h.author ?? 'Hacker News user'),
        kind: 'person',
        title: title || 'Hacker News post',
        quote: truncateQuote(body || title),
        url: `https://news.ycombinator.com/item?id=${objectId}`,
        publishedAt: h.created_at ? String(h.created_at) : null,
        author: h.author ? String(h.author) : null,
      });
    }
  }
  return out;
}

async function fetchGithub(plan: SearchPlan): Promise<Candidate[]> {
  const out: Candidate[] = [];
  // Unauthenticated search: 10 req/min — cap at 2 queries per run.
  for (const q of plan.queries.slice(0, 2)) {
    const data = (await getJson(
      githubSearchUrl(q, plan),
    )) as { items?: Record<string, unknown>[] };
    for (const item of data.items ?? []) {
      const repoUrl = String(item.repository_url ?? '');
      const repo = repoUrl.replace('https://api.github.com/repos/', '');
      const user = (item.user ?? {}) as Record<string, unknown>;
      out.push({
        sourceKey: 'github',
        name: repo || String(user.login ?? 'GitHub user'),
        kind: 'organisation',
        title: String(item.title ?? 'GitHub issue'),
        quote: truncateQuote(String(item.body ?? item.title ?? '')),
        url: String(item.html_url ?? ''),
        publishedAt: item.created_at ? String(item.created_at) : null,
        author: user.login ? String(user.login) : null,
      });
    }
  }
  return out;
}

async function fetchDevto(plan: SearchPlan): Promise<Candidate[]> {
  const out: Candidate[] = [];
  const tags = plan.keywords
    .map((k) => k.replace(/[^a-z0-9]/g, ''))
    .filter((t) => t.length >= 2)
    .slice(0, 2);
  for (const tag of tags) {
    const data = (await getJson(
      `https://dev.to/api/articles/latest?tag=${enc(tag)}&per_page=15`,
    )) as Record<string, unknown>[];
    for (const a of Array.isArray(data) ? data : []) {
      const user = (a.user ?? {}) as Record<string, unknown>;
      out.push({
        sourceKey: 'devto',
        name: String(user.name ?? user.username ?? 'Dev.to author'),
        kind: 'person',
        title: String(a.title ?? 'Dev.to article'),
        quote: truncateQuote(String(a.description ?? a.title ?? '')),
        url: String(a.url ?? ''),
        publishedAt: a.published_at ? String(a.published_at) : null,
        author: user.username ? String(user.username) : null,
      });
    }
  }
  return out;
}

async function fetchStackExchange(plan: SearchPlan): Promise<Candidate[]> {
  const out: Candidate[] = [];
  for (const q of plan.queries.slice(0, 2)) {
    const data = (await getJson(
stackExchangeUrl(q, plan),
    )) as { items?: Record<string, unknown>[] };
    for (const item of data.items ?? []) {
      const owner = (item.owner ?? {}) as Record<string, unknown>;
      out.push({
        sourceKey: 'stack_exchange',
        name: String(owner.display_name ?? 'Stack Overflow user'),
        kind: 'person',
        title: String(item.title ?? 'Stack Overflow question'),
        quote: truncateQuote(String(item.body ?? item.title ?? '')),
        url: String(item.link ?? ''),
        publishedAt: item.creation_date
          ? new Date(Number(item.creation_date) * 1000).toISOString()
          : null,
        author: owner.display_name ? String(owner.display_name) : null,
      });
    }
  }
  return out;
}

async function fetchBluesky(plan: SearchPlan): Promise<Candidate[]> {
  const out: Candidate[] = [];
  for (const q of plan.queries.slice(0, 2)) {
    const data = (await getJson(
      blueskySearchUrl(q, plan),
    )) as { posts?: Record<string, unknown>[] };
    for (const post of data.posts ?? []) {
      const author = (post.author ?? {}) as Record<string, unknown>;
      const record = (post.record ?? {}) as Record<string, unknown>;
      const handle = String(author.handle ?? '');
      const rkey = String(post.uri ?? '').split('/').pop() ?? '';
      if (!handle || !rkey) continue;
      out.push({
        sourceKey: 'bluesky',
        name: String(author.displayName ?? handle),
        kind: 'person',
        title: `Bluesky post by @${handle}`,
        quote: truncateQuote(String(record.text ?? '')),
        url: `https://bsky.app/profile/${handle}/post/${rkey}`,
        publishedAt: record.createdAt ? String(record.createdAt) : null,
        author: handle,
      });
    }
  }
  return out;
}

async function fetchRemoteOk(plan: SearchPlan): Promise<Candidate[]> {
  // One feed fetch per run; filter locally. Attribution: source is named in
  // the UI and every lead links back to the Remote OK posting.
  const data = (await getJson('https://remoteok.com/api')) as Record<string, unknown>[];
  const jobs = (Array.isArray(data) ? data.filter((j) => j && j.position) : [])
    .sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? '')));
  const out: Candidate[] = [];
  for (const job of jobs) {
    const haystack =
      `${job.position ?? ''} ${job.company ?? ''} ${(job.tags as string[] | undefined)?.join(' ') ?? ''} ${job.description ?? ''}`.toLowerCase();
    if (!plan.keywords.some((k) => haystack.includes(k.toLowerCase()))) continue;
    out.push({
      sourceKey: 'remote_ok',
      name: String(job.company ?? 'Remote company'),
      kind: 'organisation',
      title: `Hiring: ${String(job.position ?? 'role')}`,
      quote: truncateQuote(String(job.description ?? job.position ?? '')),
      url: String(job.url ?? job.apply_url ?? ''),
      publishedAt: job.date ? String(job.date) : null,
      location: job.location ? String(job.location) : 'Remote',
    });
    if (out.length >= 20) break;
  }
  return out;
}


async function fetchLemmy(plan: SearchPlan): Promise<Candidate[]> {
  const out: Candidate[] = [];
  for (const q of plan.queries.slice(0, 2)) {
    const data = (await getJson(
      `https://lemmy.world/api/v3/search?q=${enc(q)}&type_=Posts&sort=New&limit=15`,
    )) as { posts?: Record<string, unknown>[] };
    for (const row of data.posts ?? []) {
      const post = (row.post ?? {}) as Record<string, unknown>;
      const creator = (row.creator ?? {}) as Record<string, unknown>;
      if (!post.id) continue;
      out.push({
        sourceKey: 'lemmy',
        name: String(creator.display_name ?? creator.name ?? 'Lemmy user'),
        kind: 'person',
        title: String(post.name ?? 'Lemmy post'),
        quote: truncateQuote(String(post.body ?? post.name ?? '')),
        url: String(post.ap_id ?? `https://lemmy.world/post/${post.id}`),
        publishedAt: post.published ? String(post.published) : null,
        author: creator.name ? String(creator.name) : null,
      });
    }
  }
  return out;
}

async function fetchMastodon(plan: SearchPlan): Promise<Candidate[]> {
  const out: Candidate[] = [];
  const tags = plan.keywords.map((k) => k.replace(/[^a-z0-9]/g, '')).filter((x) => x.length >= 2).slice(0, 2);
  for (const tag of tags) {
    const data = (await getJson(
      `https://mastodon.social/api/v1/timelines/tag/${enc(tag)}?limit=15`,
    )) as Record<string, unknown>[];
    for (const s of Array.isArray(data) ? data : []) {
      const acct = (s.account ?? {}) as Record<string, unknown>;
      out.push({
        sourceKey: 'mastodon',
        name: String(acct.display_name ?? acct.username ?? 'Mastodon user'),
        kind: 'person',
        title: `Mastodon post by @${String(acct.username ?? '')}`,
        quote: truncateQuote(stripTags(String(s.content ?? ''))),
        url: String(s.url ?? ''),
        publishedAt: s.created_at ? String(s.created_at) : null,
        author: acct.username ? String(acct.username) : null,
      });
    }
  }
  return out;
}

const jobMatch = (plan: SearchPlan, hay: string) =>
  plan.keywords.some((k) => hay.toLowerCase().includes(k.toLowerCase()));

async function fetchArbeitnow(plan: SearchPlan): Promise<Candidate[]> {
  const data = (await getJson('https://www.arbeitnow.com/api/job-board-api')) as
    { data?: Record<string, unknown>[] };
  const out: Candidate[] = [];
  for (const j of data.data ?? []) {
    if (!jobMatch(plan, `${j.title} ${j.company_name} ${(j.tags as string[] ?? []).join(' ')} ${j.description}`)) continue;
    out.push({
      sourceKey: 'arbeitnow', name: String(j.company_name ?? 'Company'), kind: 'organisation',
      title: `Hiring: ${String(j.title ?? 'role')}`,
      quote: truncateQuote(stripTags(String(j.description ?? j.title ?? ''))),
      url: String(j.url ?? ''),
      publishedAt: j.created_at ? new Date(Number(j.created_at) * 1000).toISOString() : null,
      location: j.location ? String(j.location) : null,
    });
    if (out.length >= 20) break;
  }
  return out;
}

async function fetchJobicy(plan: SearchPlan): Promise<Candidate[]> {
  const kw = plan.keywords[0] ?? '';
  const data = (await getJson(
    `https://jobicy.com/api/v2/remote-jobs?count=20${kw ? `&tag=${enc(kw)}` : ''}`,
  )) as { jobs?: Record<string, unknown>[] };
  return (data.jobs ?? []).slice(0, 20).map((j) => ({
    sourceKey: 'jobicy' as const, name: String(j.companyName ?? 'Company'), kind: 'organisation' as const,
    title: `Hiring: ${String(j.jobTitle ?? 'role')}`,
    quote: truncateQuote(stripTags(String(j.jobExcerpt ?? j.jobDescription ?? j.jobTitle ?? ''))),
    url: String(j.url ?? ''),
    publishedAt: j.pubDate ? String(j.pubDate) : null,
    location: j.jobGeo ? String(j.jobGeo) : 'Remote',
  }));
}

async function fetchRemotive(plan: SearchPlan): Promise<Candidate[]> {
  const kw = plan.keywords.slice(0, 2).join(' ');
  const data = (await getJson(
    `https://remotive.com/api/remote-jobs?limit=20${kw ? `&search=${enc(kw)}` : ''}`,
  )) as { jobs?: Record<string, unknown>[] };
  return (data.jobs ?? []).slice(0, 20).map((j) => ({
    sourceKey: 'remotive' as const, name: String(j.company_name ?? 'Company'), kind: 'organisation' as const,
    title: `Hiring: ${String(j.title ?? 'role')}`,
    quote: truncateQuote(stripTags(String(j.description ?? j.title ?? ''))),
    url: String(j.url ?? ''),
    publishedAt: j.publication_date ? String(j.publication_date) : null,
    location: j.candidate_required_location ? String(j.candidate_required_location) : 'Remote',
  }));
}

async function fetchWwr(plan: SearchPlan): Promise<Candidate[]> {
  const xml = await getText('https://weworkremotely.com/remote-jobs.rss');
  const out: Candidate[] = [];
  for (const item of parseRss(xml)) {
    if (!jobMatch(plan, `${item.title} ${item.description}`)) continue;
    const company = item.title.split(':')[0]?.trim() || 'Company';
    out.push({
      sourceKey: 'weworkremotely', name: company, kind: 'organisation',
      title: `Hiring: ${item.title}`,
      quote: truncateQuote(item.description || item.title),
      url: item.link,
      publishedAt: item.pubDate ? new Date(item.pubDate).toISOString() : null,
      location: 'Remote',
    });
    if (out.length >= 20) break;
  }
  return out;
}

async function fetchGitlab(plan: SearchPlan): Promise<Candidate[]> {
  const out: Candidate[] = [];
  for (const kw of plan.keywords.slice(0, 2)) {
    const data = (await getJson(
      `https://gitlab.com/api/v4/projects?search=${enc(kw)}&per_page=15&order_by=last_activity_at`,
    )) as Record<string, unknown>[];
    for (const proj of Array.isArray(data) ? data : []) {
      const ns = (proj.namespace ?? {}) as Record<string, unknown>;
      out.push({
        sourceKey: 'gitlab',
        name: String(ns.name ?? proj.name ?? 'GitLab project'),
        kind: 'organisation',
        title: String(proj.name_with_namespace ?? proj.name ?? 'GitLab project'),
        quote: truncateQuote(String(proj.description ?? proj.name ?? '')),
        url: String(proj.web_url ?? ''),
        publishedAt: proj.last_activity_at ? String(proj.last_activity_at) : null,
      });
    }
  }
  return out;
}

async function fetchDevHunt(plan: SearchPlan): Promise<Candidate[]> {
  // DevHunt has no public API/RSS and robots.txt disallows /api/. Its
  // public tools sitemap is CORS-open and allowed — slug + lastmod only,
  // never scraped tool pages. Opt-in source (large sitemap, cached 5 min).
  const xml = await getText('https://devhunt.org/sitemaps/tools.xml', 20000);
  const tools = parseDevHuntSitemap(xml)
    .sort((a, b) => String(b.lastmod ?? '').localeCompare(String(a.lastmod ?? '')));
  const out: Candidate[] = [];
  for (const tool of tools) {
    const words = slugWords(tool.slug);
    if (!plan.keywords.some((k) => words.toLowerCase().includes(k.toLowerCase()))) continue;
    out.push({
      sourceKey: 'devhunt',
      name: words.replace(/\b\w/g, (c) => c.toUpperCase()),
      kind: 'organisation',
      title: `DevHunt tool: ${words}`,
      quote: truncateQuote(`Listed on DevHunt as a developer tool: ${words}. Launch/partner/competitor intel — open the DevHunt page to see what it does and who made it.`),
      url: tool.url,
      publishedAt: tool.lastmod,
    });
    if (out.length >= 20) break;
  }
  return out;
}

const FETCHERS: Record<SourceKey, (plan: SearchPlan) => Promise<Candidate[]>> = {
  hn_algolia: fetchHn,
  github: fetchGithub,
  devto: fetchDevto,
  stack_exchange: fetchStackExchange,
  bluesky: fetchBluesky,
  remote_ok: fetchRemoteOk,
  lemmy: fetchLemmy,
  mastodon: fetchMastodon,
  arbeitnow: fetchArbeitnow,
  jobicy: fetchJobicy,
  remotive: fetchRemotive,
  weworkremotely: fetchWwr,
  gitlab: fetchGitlab,
  devhunt: fetchDevHunt,
};

export interface SourceResult {
  sourceKey: SourceKey;
  candidates: Candidate[];
  error: string | null;
}

/** Run selected sources in parallel; failures are per-source, never fatal. */
export async function fetchAllSources(
  plan: SearchPlan,
  onSourceDone?: (r: SourceResult) => void,
): Promise<SourceResult[]> {
  return Promise.all(
    plan.sources.map(async (sourceKey) => {
      let result: SourceResult;
      try {
        const candidates = await FETCHERS[sourceKey](plan);
        result = { sourceKey, candidates, error: null };
      } catch (e) {
        result = { sourceKey, candidates: [], error: errorMessage(e, 'Source failed') };
      }
      onSourceDone?.(result);
      return result;
    }),
  );
}
