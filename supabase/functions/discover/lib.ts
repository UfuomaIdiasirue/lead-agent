/**
 * Lead Agent server-side discovery — pure logic, no Deno/network globals.
 * Shared by the Edge Function (index.ts) and unit tests (node --test via
 * esbuild from app/src/lib/serverDiscovery.test.ts).
 *
 * Connectors: Brave Search API, Exa API, Exa MCP (hosted, key optional), Reddit official OAuth API.
 * Craigslist is deliberately NOT here: its terms restrict automated access
 * and search RSS is blocked — registry note only, never scraped/bypassed.
 * Every candidate must carry a quoted evidence snippet + source URL;
 * dates are taken from the source or left null, never invented.
 */

export type ServerSourceKey = 'brave' | 'exa' | 'exa-mcp' | 'reddit';
export const SERVER_SOURCES: ServerSourceKey[] = ['brave', 'exa', 'exa-mcp', 'reddit'];

export interface ServerCandidate {
  sourceKey: ServerSourceKey;
  name: string;
  kind: 'organisation' | 'person' | 'opportunity';
  title: string;
  quote: string;
  url: string;
  publishedAt: string | null;
  author?: string | null;
  location?: string | null;
}

export interface DiscoverRequest {
  action: 'run';
  workspaceId: string;
  searchId: string;
  businessId: string | null;
  mode: string;
  keywords: string[];
  queries: string[];
  sources: ServerSourceKey[];
  geography: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MODES = ['customers', 'users', 'sellers', 'partners', 'conversations', 'emerging', 'grants', 'grant_givers', 'bids_tenders', 'scholarships', 'embassy_grants', 'credits', 'ngo_grants', 'investors', 'accelerators', 'jobs', 'freelance', 'signals', 'trending', 'competitor_reviews', 'universities', 'communities', 'campus_customers', 'partnerships', 'ngos', 'ngo_donors', 'ngo_volunteers', 'ngo_partnerships', 'podcasts', 'creators', 'local', 'events', 'data_market', 'student_research', 'university_boards'];

export type Validation =
  | { ok: true; value: DiscoverRequest }
  | { ok: false; error: string };

/** Strict request validation — the function never trusts the client body. */
export function validateDiscoverRequest(body: unknown): Validation {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Body must be a JSON object.' };
  const b = body as Record<string, unknown>;
  if (b.action !== 'run') return { ok: false, error: 'action must be "run".' };
  if (typeof b.workspaceId !== 'string' || !UUID_RE.test(b.workspaceId)) {
    return { ok: false, error: 'workspaceId must be a UUID.' };
  }
  if (typeof b.searchId !== 'string' || !UUID_RE.test(b.searchId)) {
    return { ok: false, error: 'searchId must be a UUID.' };
  }
  const businessId = b.businessId ?? null;
  if (businessId !== null && (typeof businessId !== 'string' || !UUID_RE.test(businessId))) {
    return { ok: false, error: 'businessId must be a UUID or null.' };
  }
  const mode = typeof b.mode === 'string' && MODES.includes(b.mode) ? b.mode : 'customers';
  const queries = Array.isArray(b.queries)
    ? b.queries.filter((q): q is string => typeof q === 'string')
      .map((q) => q.trim().slice(0, 200)).filter(Boolean).slice(0, 6)
    : [];
  if (queries.length === 0) return { ok: false, error: 'At least one query is required (max 6).' };
  const keywords = Array.isArray(b.keywords)
    ? b.keywords.filter((k): k is string => typeof k === 'string')
      .map((k) => k.trim().toLowerCase().slice(0, 60)).filter(Boolean).slice(0, 8)
    : [];
  if (keywords.length === 0) return { ok: false, error: 'At least one keyword is required.' };
  const sources = Array.isArray(b.sources)
    ? [...new Set(b.sources.filter(
      (s): s is ServerSourceKey => SERVER_SOURCES.includes(s as ServerSourceKey),
    ))]
    : [];
  if (sources.length === 0) {
    return { ok: false, error: 'Pick at least one server source: brave, exa, exa-mcp or reddit.' };
  }
  const geography = typeof b.geography === 'string' ? b.geography.trim().slice(0, 80) : '';
  return {
    ok: true,
    value: {
      action: 'run', workspaceId: b.workspaceId, searchId: b.searchId,
      businessId, mode, keywords, queries, sources, geography,
    },
  };
}

export function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncateQuote(text: string, max = 300): string {
  const clean = stripHtml(text ?? '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\((?:[^)]*)\)/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(\*|_)([^*_]+?)\1/g, '$2')
    .replace(/`{1,3}([^`]*)`{1,3}/g, '$1')
    .replace(/(^|\s)#{1,6}\s*/g, '$1')
    .replace(/[*`~]/g, '')
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, '')
    .replace(/\s+/g, ' ').trim();
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

export function normalizeUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, '');
    for (const p of [...u.searchParams.keys()]) {
      if (p.startsWith('utm_') || p === 'ref' || p === 'source') u.searchParams.delete(p);
    }
    u.hash = '';
    return `${u.protocol}//${u.hostname}${u.pathname.replace(/\/$/, '')}${u.search}`;
  } catch {
    return raw.trim().toLowerCase();
  }
}

export function dedupKeyFor(c: ServerCandidate): string {
  return `url:${normalizeUrl(c.url)}`;
}

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}

function isoOrNull(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/* ---------------- Connector response parsers (fixture-tested) ---------------- */

/** Brave Web Search API: { web: { results: [{title,url,description,age,profile}] } } */
export function parseBrave(json: unknown): ServerCandidate[] {
  const results = (json as { web?: { results?: unknown[] } })?.web?.results ?? [];
  const out: ServerCandidate[] = [];
  for (const r of results as Record<string, unknown>[]) {
    const url = typeof r.url === 'string' ? r.url : '';
    const title = typeof r.title === 'string' ? truncateQuote(r.title, 200) : '';
    const quote = truncateQuote(typeof r.description === 'string' ? r.description : '');
    if (!url || !title || !quote) continue;
    out.push({
      sourceKey: 'brave', name: hostOf(url), kind: 'organisation',
      title, quote, url,
      // Brave `age` is relative text ("2 days ago"), not a date — never invent one.
      publishedAt: isoOrNull(r.page_age),
      author: null, location: null,
    });
  }
  return out;
}

/** Exa search API: { results: [{title,url,text/highlights,publishedDate,author}] } */
export function parseExa(json: unknown): ServerCandidate[] {
  const results = (json as { results?: unknown[] })?.results ?? [];
  const out: ServerCandidate[] = [];
  for (const r of results as Record<string, unknown>[]) {
    const url = typeof r.url === 'string' ? r.url : '';
    const title = typeof r.title === 'string' ? truncateQuote(r.title, 200) : '';
    const highlights = Array.isArray(r.highlights) ? r.highlights.join(' ') : '';
    const quote = truncateQuote(
      highlights || (typeof r.text === 'string' ? r.text : '') ||
      (typeof r.summary === 'string' ? r.summary : ''),
    );
    if (!url || !title || !quote) continue;
    out.push({
      sourceKey: 'exa', name: hostOf(url), kind: 'organisation',
      title, quote, url,
      publishedAt: isoOrNull(r.publishedDate),
      author: typeof r.author === 'string' ? r.author : null,
      location: null,
    });
  }
  return out;
}

/** Exa MCP tools/call result: JSON-RPC (JSON or SSE) with text content.
 * Verified 23 Dec 2026 at exa.ai/docs/get-started/exa-mcp: hosted
 * https://mcp.exa.ai/mcp, web_search_exa/web_fetch_exa default, keyless
 * free rate limit, x-api-key header uses your plan, advanced is opt-in. */
export function parseExaMcp(payload: unknown): ServerCandidate[] {
  let root = payload as Record<string, unknown> | null;
  if (typeof payload === 'string') {
    const dataLines = payload.split(/\r?\n/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim());
    const raw = dataLines.length ? dataLines[dataLines.length - 1] : payload;
    try { root = JSON.parse(raw); } catch { root = null; }
  }
  const result = (root?.result ?? root) as Record<string, unknown> | null;
  const content = Array.isArray(result?.content) ? result.content : [];
  const text = content.map((c) => {
    const item = c as Record<string, unknown>;
    return typeof item.text === 'string' ? item.text : '';
  }).join('\n');
  const out: ServerCandidate[] = []; const seen = new Set<string>();
  const blocks = text.split(/\n(?=Title:\s)/i);
  for (const block of blocks) {
    const title = block.match(/Title:\s*(.+)/i)?.[1]?.trim() ?? '';
    const url = block.match(/URL:\s*(https?:\/\/\S+)/i)?.[1]?.replace(/[),.]+$/, '') ?? '';
    const body = block.replace(/Title:\s*.+/i, '').replace(/URL:\s*\S+/i, '')
      .replace(/^(?:Text|Highlights?|Summary):\s*/im, '');
    const quote = truncateQuote(body);
    if (!url || !title || !quote || seen.has(url)) continue;
    seen.add(url);
    const date = block.match(/(?:Published(?: Date)?|Date):\s*([^\n]+)/i)?.[1] ?? null;
    out.push({ sourceKey: 'exa-mcp', name: hostOf(url), kind: 'organisation',
      title: truncateQuote(title, 200), quote, url, publishedAt: isoOrNull(date), author: null, location: null });
  }
  if (out.length) return out;
  for (const m of text.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)\s*[-—:]?\s*([^\n]*)/g)) {
    const [, title, url, rest] = m;
    const quote = truncateQuote(rest || title);
    if (seen.has(url) || !quote) continue;
    seen.add(url);
    out.push({ sourceKey: 'exa-mcp', name: hostOf(url), kind: 'organisation',
      title: truncateQuote(title, 200), quote, url, publishedAt: null, author: null, location: null });
  }
  return out;
}

/** Reddit OAuth search: { data: { children: [{ data: {...post} }] } } */
export function parseReddit(json: unknown): ServerCandidate[] {
  const children = (json as { data?: { children?: unknown[] } })?.data?.children ?? [];
  const out: ServerCandidate[] = [];
  for (const child of children as { data?: Record<string, unknown> }[]) {
    const d = child?.data ?? {};
    const permalink = typeof d.permalink === 'string' ? d.permalink : '';
    const url = permalink ? `https://www.reddit.com${permalink}` : '';
    const title = typeof d.title === 'string' ? truncateQuote(d.title, 200) : '';
    const selftext = typeof d.selftext === 'string' ? d.selftext : '';
    const quote = truncateQuote(selftext || title);
    if (!url || !title || !quote) continue;
    const created = typeof d.created_utc === 'number'
      ? new Date(d.created_utc * 1000).toISOString() : null;
    const author = typeof d.author === 'string' && d.author !== '[deleted]' ? d.author : null;
    out.push({
      sourceKey: 'reddit',
      name: author ? `u/${author}` : (typeof d.subreddit === 'string' ? `r/${d.subreddit}` : 'Reddit post'),
      kind: 'person', title, quote, url, publishedAt: created, author, location: null,
    });
  }
  return out;
}

/* ---------------- Scoring / filtering (same rubric family as browser) ---------------- */

const INTENT_STRONG = ['looking for', 'in search of', 'need a', 'need an', 'we need', 'i need', 'seeking', 'recommend', 'alternative to', 'switching from', 'budget for', 'willing to pay'];
const INTENT_MEDIUM = ['how do you', 'how to', 'struggling', 'frustrated', 'problem with', 'issue with', 'help with', 'advice'];
const PAIN_WORDS = ['pain', 'struggle', 'frustrat', 'manual', 'spreadsheet', 'burnout', 'overload', 'churn', 'retention', 'compliance', 'security', 'leak', 'risk', 'slow', 'expensive', 'broken'];
const AUTHORITY_WORDS = ['founder', 'ceo', 'cto', 'head of', 'hr manager', 'people ops', 'operations manager', 'director', 'owner', 'lead'];
const PURCHASE_WORDS = ['hiring', 'budget', 'procurement', 'paid', 'pricing', 'contract', 'vendor', 'rfp'];

export interface ServerScore {
  relevance: number; intent: number; problem: number; recency: number;
  geography: number; authority: number; purchasing: number;
  total: number; reasons: string[]; weak?: boolean;
}

export function scoreCandidate(
  c: ServerCandidate, keywords: string[], geography: string, now: Date = new Date(),
): ServerScore {
  const text = `${c.title} ${c.quote}`.toLowerCase();
  const reasons: string[] = ['Found via server search'];
  const matched = keywords.filter((k) => text.includes(k.toLowerCase()));
  const relevance = keywords.length
    ? Math.min(25, Math.round((matched.length / Math.min(keywords.length, 4)) * 25)) : 0;
  if (matched.length) reasons.push(`Relevance +${relevance}: matches ${matched.join(', ')}`);
  let intent = 0;
  if (INTENT_STRONG.some((p) => text.includes(p))) intent = 25;
  else if (INTENT_MEDIUM.some((p) => text.includes(p))) intent = 14;
  if (intent) reasons.push(`Intent +${intent}: ${intent === 25 ? 'explicit request language' : 'problem/help language'}`);
  const pains = PAIN_WORDS.filter((p) => text.includes(p));
  const problem = Math.min(15, pains.length * 5);
  if (problem) reasons.push(`Problem +${problem}: ${pains.slice(0, 3).join(', ')}`);
  let recency = 7;
  if (c.publishedAt) {
    const days = (now.getTime() - new Date(c.publishedAt).getTime()) / 86_400_000;
    recency = days <= 7 ? 15 : days <= 30 ? 12 : days <= 90 ? 8 : days <= 180 ? 4 : 0;
    reasons.push(`Recency +${recency}: published ${Math.max(0, Math.round(days))}d ago`);
  } else reasons.push('Recency +7: date unknown');
  let geo = 5;
  if (geography) {
    geo = text.includes(geography.toLowerCase()) ? 10 : 2;
    reasons.push(`Geography +${geo}: target ${geography}`);
  }
  const authority = AUTHORITY_WORDS.some((w) => text.includes(w)) ? 5 : 0;
  if (authority) reasons.push('Authority +5: decision-role words in public text');
  const purchasing = PURCHASE_WORDS.some((w) => text.includes(w)) ? 5 : 0;
  if (purchasing) reasons.push('Purchasing +5: budget/hiring/vendor signal');
  const total = Math.min(100, relevance + intent + problem + recency + geo + authority + purchasing);
  return { relevance, intent, problem, recency, geography: geo, authority, purchasing, total, reasons };
}

export function classify(c: ServerCandidate, s: ServerScore, mode: string): string {
  if (['grants','grant_givers','bids_tenders','scholarships','embassy_grants','credits','ngo_grants'].includes(mode)) return 'grant';
  if (['investors','accelerators'].includes(mode)) return 'investor';
  if (['jobs','freelance'].includes(mode)) return 'job';
  if (['signals','emerging','trending'].includes(mode)) return 'news';
  if (['partners','partnerships','universities','communities'].includes(mode)) return 'partner';
  if (mode === 'sellers') return 'seller';
  if (s.intent >= 25) return 'active_buyer';
  if (s.intent >= 14) return 'high_intent';
  if (s.authority > 0) return 'decision_maker';
  if (s.total >= 45) return 'potential';
  return 'future';
}

export function signalType(s: ServerScore): string {
  if (s.intent >= 25) return 'request';
  if (s.intent >= 14) return 'complaint';
  return 'mention';
}

/** Evidence required; relevance floor; weak pass labelled, never silent zero. */
export const GRANT_SIGNAL = /\b(grants?|credits?|funding|fellowships?|scholarships?|eligibility|eligible|applications? open|apply now|call for proposals)\b/i;
export const isGrantMode = (mode: string) =>
  ['grants', 'grant_givers', 'bids_tenders', 'scholarships', 'embassy_grants', 'credits', 'ngo_grants'].includes(mode);

export function filterCandidates(
  candidates: ServerCandidate[], keywords: string[], geography: string,
  now: Date = new Date(), mode = '',
): { candidate: ServerCandidate; score: ServerScore }[] {
  const seen = new Map<string, { candidate: ServerCandidate; score: ServerScore }>();
  for (const candidate of candidates) {
    if (!candidate.url || !candidate.quote.trim() || !candidate.name.trim()) continue;
    const score = scoreCandidate(candidate, keywords, geography, now);
    if (score.relevance === 0) continue;
    const text = `${candidate.title} ${candidate.quote}`.toLowerCase();
    const matched = keywords.filter((k) => text.includes(k.toLowerCase())).length;
    const grantKeep = isGrantMode(mode) && matched >= 1 && GRANT_SIGNAL.test(text);
    if (keywords.length >= 3 && matched < 2 && !grantKeep) continue;
    const key = dedupKeyFor(candidate);
    const prev = seen.get(key);
    if (!prev || score.total > prev.score.total) seen.set(key, { candidate, score });
  }
  const strong = [...seen.values()].sort((a, b) => b.score.total - a.score.total);
  if (strong.length >= 10) return strong;
  const weakSeen = new Map<string, { candidate: ServerCandidate; score: ServerScore }>();
  for (const candidate of candidates) {
    if (!candidate.url || !candidate.quote.trim() || !candidate.name.trim()) continue;
    const key = dedupKeyFor(candidate);
    if (seen.has(key)) continue;
    const score = scoreCandidate(candidate, keywords, geography, now);
    if (score.relevance === 0) continue;
    score.weak = true;
    score.reasons.push('Weak match: only part of your goal appears in this result — check before acting');
    const prev = weakSeen.get(key);
    if (!prev || score.total > prev.score.total) weakSeen.set(key, { candidate, score });
  }
  const weak = [...weakSeen.values()].sort((a, b) => b.score.total - a.score.total);
  return [...strong, ...weak.slice(0, Math.max(0, 20 - strong.length))];
}

/* ---------------- Connectors (fetch injected for tests) ---------------- */

export type FetchFn = (url: string, init?: {
  method?: string; headers?: Record<string, string>; body?: string;
}) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown>; text?: () => Promise<string> }>;

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Per-source pacing: sequential queries with a gap; one 429 backoff retry. */
export async function pacedQueries<T>(
  queries: string[], gapMs: number, fn: (q: string) => Promise<T>,
  sleepFn: (ms: number) => Promise<void> = sleep,
): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < queries.length; i++) {
    if (i > 0) await sleepFn(gapMs);
    out.push(await fn(queries[i]));
  }
  return out;
}

async function fetchJson(
  fetchFn: FetchFn, url: string, init: Parameters<FetchFn>[1], label: string,
  sleepFn: (ms: number) => Promise<void> = sleep,
): Promise<unknown> {
  let res = await fetchFn(url, init);
  if (res.status === 429) {
    await sleepFn(2500);
    res = await fetchFn(url, init);
  }
  if (!res.ok) throw new Error(`${label} HTTP ${res.status}`);
  return res.json();
}

export async function fetchBrave(
  query: string, apiKey: string, fetchFn: FetchFn,
): Promise<ServerCandidate[]> {
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=20`;
  const json = await fetchJson(fetchFn, url, {
    headers: { Accept: 'application/json', 'X-Subscription-Token': apiKey },
  }, 'Brave');
  return parseBrave(json);
}

export async function fetchExa(
  query: string, apiKey: string, fetchFn: FetchFn,
): Promise<ServerCandidate[]> {
  const json = await fetchJson(fetchFn, 'https://api.exa.ai/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey },
    body: JSON.stringify({
      query, numResults: 20, type: 'auto',
      contents: { highlights: true },
    }),
  }, 'Exa');
  return parseExa(json);
}

/** Exa MCP JSON-RPC tools/call. Key optional: keyless uses Exa's free
 * rate limit (429 possible; keyless also needs direct IPv4 per docs).
 * With EXA_API_KEY set, x-api-key lifts it to your plan. Advanced tool is
 * opt-in only and deliberately not enabled here. */
export async function fetchExaMcp(
  query: string, apiKey: string, fetchFn: FetchFn,
): Promise<ServerCandidate[]> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
  };
  if (apiKey) headers['x-api-key'] = apiKey;
  const init = {
    method: 'POST', headers,
    body: JSON.stringify({
      jsonrpc: '2.0', id: 1, method: 'tools/call',
      params: { name: 'web_search_exa', arguments: { query } },
    }),
  };
  let res = await fetchFn('https://mcp.exa.ai/mcp', init);
  if (res.status === 429) { await sleep(2500); res = await fetchFn('https://mcp.exa.ai/mcp', init); }
  if (!res.ok) {
    throw new Error(res.status === 429
      ? 'Exa MCP free rate limit reached (429) — add EXA_API_KEY in Supabase secrets to use your plan'
      : `Exa MCP HTTP ${res.status}${apiKey ? '' : ' (keyless access can be blocked on some networks — add EXA_API_KEY)'}`);
  }
  const payload = res.text ? await res.text() : await res.json();
  const parsed = parseExaMcp(payload);
  if (!parsed.length) throw new Error('Exa MCP returned no readable results');
  return parsed;
}

export interface RedditCreds {
  clientId: string; clientSecret: string;
  username?: string; password?: string; userAgent: string;
}

/**
 * Reddit official OAuth only (oauth.reddit.com). Script-app password grant
 * when username/password are set, else app-only client_credentials.
 * Requires a Reddit app + API approval; unauthenticated search is 403.
 */
export async function redditAccessToken(
  creds: RedditCreds, fetchFn: FetchFn,
): Promise<string> {
  const basic = btoa(`${creds.clientId}:${creds.clientSecret}`);
  const body = creds.username && creds.password
    ? `grant_type=password&username=${encodeURIComponent(creds.username)}&password=${encodeURIComponent(creds.password)}`
    : 'grant_type=client_credentials';
  const json = await fetchJson(fetchFn, 'https://www.reddit.com/api/v1/access_token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'User-Agent': creds.userAgent,
    },
    body,
  }, 'Reddit OAuth') as { access_token?: string };
  if (!json.access_token) throw new Error('Reddit OAuth: no access token returned');
  return json.access_token;
}

export async function fetchReddit(
  query: string, token: string, userAgent: string, fetchFn: FetchFn,
): Promise<ServerCandidate[]> {
  const url = `https://oauth.reddit.com/search?q=${encodeURIComponent(query)}&sort=new&t=month&limit=25&raw_json=1`;
  const json = await fetchJson(fetchFn, url, {
    headers: { Authorization: `Bearer ${token}`, 'User-Agent': userAgent },
  }, 'Reddit');
  return parseReddit(json);
}

/** Daily/weekly due check for scheduled runs (mirrors app s4 logic). */
export function isSearchDue(
  schedule: string | null, lastRunAt: string | null, paused: boolean, now: Date = new Date(),
): boolean {
  if (!schedule || paused) return false;
  if (!lastRunAt) return true;
  const ms = now.getTime() - new Date(lastRunAt).getTime();
  return schedule === 'daily' ? ms >= 24 * 3600_000 : ms >= 7 * 24 * 3600_000;
}
