/**
 * S1 free public source connectors — browser-side, no keys, no scraping.
 * Official public APIs only. Each connector is capped (queries/results)
 * and reports its own errors; one failing source never kills a run.
 */
import { truncateQuote, type Candidate, type SearchPlan, type SourceKey } from './discovery';
import { errorMessage } from './errors';

async function getJson(url: string, timeoutMs = 15000): Promise<unknown> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' }, signal: ctl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') {
      throw new Error(`timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw e;
  } finally { clearTimeout(timer); }
}

const enc = encodeURIComponent;

async function fetchHn(plan: SearchPlan): Promise<Candidate[]> {
  const out: Candidate[] = [];
  for (const q of plan.queries.slice(0, 3)) {
    const data = (await getJson(
      `https://hn.algolia.com/api/v1/search?query=${enc(q)}&hitsPerPage=15`,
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
      `https://api.github.com/search/issues?q=${enc(q)}+is:issue&sort=updated&order=desc&per_page=15`,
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
      `https://dev.to/api/articles?tag=${enc(tag)}&per_page=15&top=30`,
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
      `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=activity` +
        `&q=${enc(q)}&site=stackoverflow&pagesize=15&filter=withbody`,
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
      `https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${enc(q)}&limit=15&sort=latest`,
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
  const jobs = Array.isArray(data) ? data.filter((j) => j && j.position) : [];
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

const FETCHERS: Record<SourceKey, (plan: SearchPlan) => Promise<Candidate[]>> = {
  hn_algolia: fetchHn,
  github: fetchGithub,
  devto: fetchDevto,
  stack_exchange: fetchStackExchange,
  bluesky: fetchBluesky,
  remote_ok: fetchRemoteOk,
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
