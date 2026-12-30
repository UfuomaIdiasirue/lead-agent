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
      .map((q) => q.trim().slice(0, 400)).filter(Boolean).slice(0, 12)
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

export function leadIdentity(url: string, title: string, author?: string | null): { name: string; kind: 'organisation' | 'person' } {
  if (/linkedin\.com\/in\//i.test(url)) {
    const name = title.split(/\s[-|–—]\s/)[0]?.trim();
    return { name: name && name.length <= 80 ? name : (author || hostOf(url)), kind: 'person' };
  }
  if (author && author.trim().length >= 3 && author.trim().length <= 60 && !/\d{4}|admin|editor/i.test(author)) {
    return { name: author.trim(), kind: 'person' };
  }
  const parts = title.split(/\s[-|–—:]\s/).map((x) => x.trim()).filter(Boolean);
  const last = parts[parts.length - 1] ?? '';
  const name = parts.length > 1 && last && last.length >= 2 && last.length <= 60 && !/^(home|blog|news|guide|reviews?)$/i.test(last)
    ? last : hostOf(url);
  return { name, kind: 'organisation' };
}

function isoOrNull(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/* ---------------- Connector response parsers (fixture-tested) ---------------- */

/** Brave Web Search API: { web: { results: [{title,url,description,age,profile}] } } */
export function parseBrave(json: unknown, max = 300): ServerCandidate[] {
  const results = (json as { web?: { results?: unknown[] } })?.web?.results ?? [];
  const out: ServerCandidate[] = [];
  for (const r of results as Record<string, unknown>[]) {
    const url = typeof r.url === 'string' ? r.url : '';
    const title = typeof r.title === 'string' ? truncateQuote(r.title, 200) : '';
    const quote = truncateQuote(typeof r.description === 'string' ? r.description : '', max);
    if (!url || !title || !quote) continue;
    out.push({
      sourceKey: 'brave', ...leadIdentity(url, title),
      title, quote, url,
      // Brave `age` is relative text ("2 days ago"), not a date — never invent one.
      publishedAt: isoOrNull(r.page_age),
      author: null, location: null,
    });
  }
  return out;
}

/** Exa search API: { results: [{title,url,text/highlights,publishedDate,author}] } */
export function parseExa(json: unknown, max = 300): ServerCandidate[] {
  const results = (json as { results?: unknown[] })?.results ?? [];
  const out: ServerCandidate[] = [];
  for (const r of results as Record<string, unknown>[]) {
    const url = typeof r.url === 'string' ? r.url : '';
    const title = typeof r.title === 'string' ? truncateQuote(r.title, 200) : '';
    const highlights = Array.isArray(r.highlights) ? r.highlights.join(' ') : '';
    const quote = truncateQuote(
      highlights || (typeof r.text === 'string' ? r.text : '') ||
      (typeof r.summary === 'string' ? r.summary : ''),
      max,
    );
    if (!url || !title || !quote) continue;
    out.push({
      sourceKey: 'exa', ...leadIdentity(url, title, typeof r.author === 'string' ? r.author : null),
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
export function parseExaMcp(payload: unknown, max = 300): ServerCandidate[] {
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
    const quote = truncateQuote(body, max);
    if (!url || !title || !quote || seen.has(url)) continue;
    seen.add(url);
    const date = block.match(/(?:Published(?: Date)?|Date):\s*([^\n]+)/i)?.[1] ?? null;
    out.push({ sourceKey: 'exa-mcp', ...leadIdentity(url, truncateQuote(title, 200)),
      title: truncateQuote(title, 200), quote, url, publishedAt: isoOrNull(date), author: null, location: null });
  }
  if (out.length) return out;
  for (const m of text.matchAll(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)\s*[-—:]?\s*([^\n]*)/g)) {
    const [, title, url, rest] = m;
    const quote = truncateQuote(rest || title);
    if (seen.has(url) || !quote) continue;
    seen.add(url);
    out.push({ sourceKey: 'exa-mcp', ...leadIdentity(url, truncateQuote(title, 200)),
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

/* ---- Search quality helpers ------------------------------------------------
 * MIRRORED in app/src/lib/discovery.ts and supabase/functions/discover/lib.ts.
 * Keep both copies in sync so browser and server rank results the same way.
 * --------------------------------------------------------------------------- */

/** Light stemmer: managers/managing, hiring/hired/hire, companies/company
 *  match each other; customers/custom and career/car deliberately do not. */
const STEM_ER_EXCEPTIONS = new Set(['customer', 'founder', 'partner', 'server', 'leader', 'member', 'number', 'career']);
export function stemWord(word: string): string {
  let w = word.toLowerCase().replace(/[^a-z0-9+#]/g, '');
  if (w.length <= 3) return w;
  if (w.endsWith('ies') && w.length > 4) w = `${w.slice(0, -3)}y`;
  else if (/(sses|xes|zes|ches|shes)$/.test(w)) w = w.slice(0, -2);
  else if (w.endsWith('s') && !/(ss|us|is)$/.test(w) && w !== 'news') w = w.slice(0, -1);
  let stripped = false;
  if (w.endsWith('ing') && w.length > 5) { w = w.slice(0, -3); stripped = true; }
  else if (w.endsWith('ed') && w.length > 4) { w = w.slice(0, -2); stripped = true; }
  else if (w.endsWith('ly') && w.length > 5) w = w.slice(0, -2);
  // running -> runn -> run, stopped -> stopp -> stop (not staffing -> staff)
  if (stripped && /(bb|dd|gg|mm|nn|pp|rr|tt)$/.test(w)) w = w.slice(0, -1);
  if (w.endsWith('er') && w.length >= 6 && !STEM_ER_EXCEPTIONS.has(w)) w = w.slice(0, -2);
  if (w.endsWith('e') && w.length >= 4 && !w.endsWith('ee')) w = w.slice(0, -1);
  return w;
}

/** Word tokens; hyphenated words yield parts + joined form, so both
 *  "open source" and "wellbeing" match "open-source" / "well-being". */
export function tokenize(text: string): string[] {
  const out: string[] = [];
  for (const chunk of text.toLowerCase().split(/[^a-z0-9+#-]+/)) {
    if (!chunk) continue;
    const parts = chunk.split('-').filter(Boolean);
    out.push(...parts);
    if (parts.length > 1) out.push(parts.join(''));
  }
  return out;
}

export function stemSet(text: string): Set<string> {
  return new Set(tokenize(text).map(stemWord));
}

function keywordInStems(keyword: string, stems: Set<string>, rawLower: string): boolean {
  const words = tokenize(keyword);
  if (!words.length) return false;
  if (words.every((w) => stems.has(stemWord(w)))) return true;
  // Symbols/dots (c++, node.js, .net) cannot tokenize — substring fallback.
  return /[^a-z0-9\s-]/.test(keyword) && rawLower.includes(keyword.toLowerCase());
}

/** Keywords present (stemmed) in title or quote. Multi-word keywords count
 *  when all their words appear; exact-phrase adjacency earns bonus points. */
export function matchedKeywords(title: string, quote: string, keywords: string[]): string[] {
  const stems = stemSet(`${title} ${quote}`);
  const raw = `${title} ${quote}`.toLowerCase();
  return keywords.filter((k) => keywordInStems(k, stems, raw));
}

/** Relevance 0-25: title matches weigh 1.0, quote-only 0.65, plus an
 *  exact-phrase bonus (full phrase in title +4, in quote +2.5; adjacent
 *  first pair +2/+1). All topic words in the title = 25. */
export function relevancePoints(
  title: string, quote: string, keywords: string[],
): { points: number; matched: string[]; titleMatched: string[] } {
  if (!keywords.length) return { points: 0, matched: [], titleMatched: [] };
  const titleStems = stemSet(title);
  const quoteStems = stemSet(quote);
  const titleRaw = title.toLowerCase();
  const quoteRaw = quote.toLowerCase();
  let weight = 0;
  const matched: string[] = [];
  const titleMatched: string[] = [];
  for (const k of keywords) {
    if (keywordInStems(k, titleStems, titleRaw)) {
      weight += 1; matched.push(k); titleMatched.push(k);
    } else if (keywordInStems(k, quoteStems, quoteRaw)) {
      weight += 0.65; matched.push(k);
    }
  }
  const denom = Math.min(keywords.length, 4);
  let points = (Math.min(weight, denom) / denom) * 21;
  const norm = (s: string) => s.toLowerCase().replace(/-/g, ' ').replace(/\s+/g, ' ');
  const nt = norm(title);
  const nq = norm(quote);
  const phrase = keywords.slice(0, 3).join(' ').toLowerCase();
  const pair = keywords.slice(0, 2).join(' ').toLowerCase();
  const multiWord = keywords.filter((k) => k.includes(' ')).map((k) => k.toLowerCase());
  if (keywords.length >= 2 && nt.includes(phrase)) points += 4;
  else if (keywords.length >= 2 && nq.includes(phrase)) points += 2.5;
  else if (keywords.length >= 2 && nt.includes(pair)) points += 2;
  else if (keywords.length >= 2 && nq.includes(pair)) points += 1;
  else if (multiWord.some((k) => nt.includes(k))) points += 2;
  else if (multiWord.some((k) => nq.includes(k))) points += 1;
  return { points: Math.min(25, Math.round(points)), matched, titleMatched };
}

/** True when the source date is implausibly in the future (>2 days), which
 *  is a source error — treated like an unknown date, never as freshest. */
export function isFutureDate(publishedAt: string | null, now: Date = new Date()): boolean {
  if (!publishedAt) return false;
  const t = new Date(publishedAt).getTime();
  return !Number.isNaN(t) && t - now.getTime() > 2 * 86_400_000;
}

/** Recency 0-15, finer buckets. Unknown/future dates get 4: below any
 *  dated-fresh result (<=180d scores 6+), above old results. Old results
 *  are kept and labelled, never silently dropped (default 'any' window). */
export function recencyPoints(publishedAt: string | null, now: Date = new Date()): number {
  if (!publishedAt || isFutureDate(publishedAt, now)) return 4;
  const t = new Date(publishedAt).getTime();
  if (Number.isNaN(t)) return 4;
  const d = Math.max(0, (now.getTime() - t) / 86_400_000);
  return d <= 1 ? 15 : d <= 3 ? 14 : d <= 7 ? 13 : d <= 14 ? 12 : d <= 30 ? 11
    : d <= 60 ? 9 : d <= 90 ? 8 : d <= 180 ? 6 : d <= 270 ? 4 : d <= 365 ? 3
    : d <= 730 ? 1 : 0;
}

const JUNK_PATTERNS: [RegExp, string][] = [
  [/\b(double your (bitcoin|btc|crypto)|crypto giveaway|send \d+ ?(btc|eth) (get|receive)|free bitcoin generator)\b/i, 'crypto giveaway scam'],
  [/\b(online casino|free spins|betting bonus|casino bonus|slots bonus)\b/i, 'casino/betting spam'],
  [/\b(buy (instagram |tiktok |youtube )?(followers|likes|views|subscribers)|cheap followers)\b/i, 'fake followers spam'],
  [/\b(make|earn) \$?\d[\d,]* (a|per) (day|week) (from home|online) (no experience|guaranteed|easy)/i, 'get-rich-quick spam'],
  [/\b(buy (an? )?essay|essay writing service|write my (essay|assignment|thesis) for (money|me))\b/i, 'essay-mill spam'],
  [/\b(lorem ipsum|placeholder text|test test test)\b/i, 'placeholder junk'],
  [/\b(wire (transfer )?(fee|money) to (claim|release) (your )?(grant|prize|funds)|pay .* processing fee to claim your grant)\b/i, 'grant-fee scam'],
  [/\b(viagra|cialis|adult dating|hot singles in your area)\b/i, 'adult/pharma spam'],
];

/** Spam/junk detector. Scam-phrase specific (not topic words), so a legit
 *  post about casino software or crypto tools is not dropped. Returns the
 *  reason, or null when the result looks genuine. */
export function junkReason(title: string, quote: string, url = ''): string | null {
  const text = `${title} ${quote}`;
  for (const [re, why] of JUNK_PATTERNS) if (re.test(text)) return why;
  const hashtags = (text.match(/#/g) ?? []).length;
  const urls = (text.match(/https?:\/\//g) ?? []).length;
  if (hashtags >= 8 || urls >= 4) return 'hashtag/link spam';
  const words = tokenize(quote);
  if (words.length >= 12) {
    const counts = new Map<string, number>();
    for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
    if (Math.max(...counts.values()) / words.length > 0.45) return 'keyword-stuffed junk';
  }
  if (title.length > 20 && title === title.toUpperCase() && (title.match(/!/g) ?? []).length >= 3) {
    return 'shouting spam title';
  }
  try {
    const host = new URL(url).hostname;
    if (/\.(xyz|top|click|loan|win)$/.test(host) && /\b(free|win|prize|bonus|loan)\b/i.test(text)) {
      return 'spammy domain';
    }
  } catch { /* unparseable URL is handled by evidence checks elsewhere */ }
  return null;
}

export function isJunkCandidate(title: string, quote: string, url = ''): boolean {
  return junkReason(title, quote, url) !== null;
}

const TITLE_STOPWORDS = new Set('a an the and or of to in for on with at by from is are was were be been this that it its as'.split(' '));

export function titleFingerprint(title: string): Set<string> {
  return new Set(tokenize(title).map(stemWord).filter((w) => w.length > 2 && !TITLE_STOPWORDS.has(w)));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter += 1;
  return inter / (a.size + b.size - inter);
}

/** 0-1 similarity of two titles' meaningful stemmed words. */
export function titleSimilarity(a: string, b: string): number {
  return jaccard(titleFingerprint(a), titleFingerprint(b));
}

function hostOfUrl(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
}

/** Near-duplicate = same story reposted/syndicated: titles >=90% alike and
 *  (same site or quotes >=50% alike). Short generic titles ("HR Manager")
 *  only collapse when the quotes also match, so distinct job posts with
 *  the same title but different descriptions are both kept. */
export function isNearDuplicate(
  a: { title: string; quote: string; url: string; publishedAt?: string | null },
  b: { title: string; quote: string; url: string; publishedAt?: string | null },
): boolean {
  // Same title a year+ apart = a new edition, not a repost: keep both,
  // old one labelled and ranked below (never silently dropped).
  if (a.publishedAt && b.publishedAt) {
    const gap = Math.abs(new Date(a.publishedAt).getTime() - new Date(b.publishedAt).getTime());
    if (!Number.isNaN(gap) && gap > 365 * 86_400_000) return false;
  }
  const fa = titleFingerprint(a.title);
  const fb = titleFingerprint(b.title);
  const sim = jaccard(fa, fb);
  const hostA = hostOfUrl(a.url);
  const sameHost = hostA !== '' && hostA === hostOfUrl(b.url);
  const quoteSim = jaccard(stemSet(a.quote), stemSet(b.quote));
  if (Math.min(fa.size, fb.size) <= 4) return sim === 1 && sameHost && quoteSim >= 0.5;
  return sim >= 0.9 && (sameHost || quoteSim >= 0.5);
}

/** Drop near-duplicates from a best-first list, keeping the best copy. */
export function dedupeNearDuplicates<
  T extends { candidate: { title: string; quote: string; url: string } },
>(items: T[]): T[] {
  const kept: T[] = [];
  for (const item of items) {
    if (kept.some((k) => isNearDuplicate(k.candidate, item.candidate))) continue;
    kept.push(item);
  }
  return kept;
}

const GEO_SCORE_ALIASES: Record<string, string[]> = {
  'united states': ['united states', 'usa', 'u.s.a.', 'u.s.', 'america'],
  'united kingdom': ['united kingdom', 'uk', 'u.k.', 'britain', 'england', 'scotland', 'wales'],
  nigeria: ['nigeria', 'nigerian', 'lagos', 'abuja'],
  ghana: ['ghana', 'accra'],
  kenya: ['kenya', 'nairobi'],
  canada: ['canada', 'toronto'],
  india: ['india', 'bangalore', 'bengaluru', 'mumbai', 'delhi'],
  europe: ['europe', 'european'],
  africa: ['africa', 'african'],
  remote: ['remote', 'worldwide', 'global'],
};

/** Geography match with aliases (USA, Lagos, UK...). Short aliases need
 *  word boundaries so "uk" does not match inside "bulk". */
export function geographyMatches(geography: string, text: string): boolean {
  const aliases = GEO_SCORE_ALIASES[geography.toLowerCase()] ?? [geography.toLowerCase()];
  const t = text.toLowerCase();
  return aliases.some((a) => {
    const esc = a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z])${esc}([^a-z]|$)`).test(t) || (a.length > 4 && t.includes(a));
  });
}

/** Signal-word hits: phrases need boundaries, single words match by stem
 *  (so "paid" does not fire on "unpaid", "hiring" fires on "hired"). */
export function signalHits(text: string, stems: Set<string>, words: string[]): string[] {
  return words.filter((w) => {
    if (!w.includes(' ')) return stems.has(stemWord(w));
    const esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^a-z])${esc}([^a-z]|$)`).test(text);
  });
}

const INTENT_STRONG = ['looking for', 'in search of', 'need a', 'need an', 'we need', 'i need', 'in need of', 'seeking', 'recommend', 'any recommendations', 'anyone know', 'what do you use', 'alternative to', 'switching from', 'budget for', 'willing to pay', 'looking to buy', 'looking to hire', 'we are hiring', 'now hiring', 'applications open', 'call for proposals', 'request for proposals', 'apply now'];
const INTENT_MEDIUM = ['how do you', 'how to', 'struggling', 'frustrated', 'problem with', 'issue with', 'help with', 'advice', 'any advice', 'thoughts on', 'deadline', 'eligibility'];
const PAIN_WORDS = ['pain', 'struggle', 'frustrat', 'manual', 'spreadsheet', 'burnout', 'overload', 'overwhelmed', 'churn', 'retention', 'compliance', 'security', 'leak', 'risk', 'slow', 'expensive', 'broken', 'backlog', 'waitlist', 'time-consuming', 'error-prone', 'short-staffed'];
const AUTHORITY_WORDS = ['founder', 'ceo', 'cto', 'chief', 'head of', 'hr manager', 'hr director', 'people ops', 'operations manager', 'managing director', 'director', 'owner', 'leadership', 'lead'];
const PURCHASE_WORDS = ['hiring', 'budget', 'procurement', 'paid', 'pricing', 'contract', 'vendor', 'rfp', 'tender', 'sponsor'];


/* ---- Buyer quality (Apollo-style, public evidence only) -------------------
 * A sales lead must look like a potential customer, not content about the
 * topic. Vendor pages, listicles/guides and review aggregators are rejected
 * in buyer modes unless a real person/company states a need or switch.
 * Contacts are never guessed; a public email/contact route only boosts. */
export interface BuyerQuality {
  adjustment: number; buyerSignal: boolean; reject: boolean;
  label: string; reasons: string[];
  /** Concrete why: wants_now | unhappy_switch | no_system | pain_trigger | already_has | vendor | content | aggregator | none */
  signal: string;
}
export const BUYER_MODES = ['customers', 'conversations', 'competitor_reviews', 'campus_customers', 'local', 'users', 'sellers', 'data_market'];
const AGGREGATOR_HOSTS = ['g2.com','capterra.com','trustpilot.com','softwareadvice.com','getapp.com','alternativeto.net','saashub.com','producthunt.com','sourceforge.net','slashdot.org','crozdesk.com','financesonline.com','clutch.co','goodfirms.co'];
export function buyerQuality(
  c: { title: string; quote: string; url: string; name?: string; kind?: string; author?: string | null },
  mode: string,
): BuyerQuality {
  const text = `${c.title} ${c.quote}`.toLowerCase();
  let host = ''; let path = '';
  try { const u = new URL(c.url); host = u.hostname.replace(/^www\./, '').toLowerCase(); path = u.pathname.toLowerCase(); } catch { /* ignore */ }
  // 1) Wants this now: a real person/company asking, seeking, buying.
  const wantsNow = /\b(i|we|our team|our company|my team|my company|our school|our organisation|our organization)\b[^.]{0,90}\b(looking for|need|want|seeking|searching for|recommend|buy|hire|vendor|provider|help with)\b/.test(text)
    || /\b(any recommendations|can anyone recommend|what do you use|who can help|request for proposals|rfp|vendor selection|request a quote|looking to buy|need a vendor|need a provider|recommendations please)\b/.test(text);
  // 2) Unhappy with current/competitor and seeking better.
  const reportedNeed = /\b(says|said|told us|according to|managers say|directors say)\b/.test(text);
  const unhappy = /\b(unhappy|frustrated|disappointed|terrible|awful|bad experience|is bad|was bad|so bad|poor service|not working|keeps failing|downtime|outage|cancel(led|ling)?|refund)\b/.test(text);
  const seekingBetter = /\b(switching|alternative|better|replace|replacement|instead|recommend|looking for|anyone else|other options|move away|leaving)\b/.test(text);
  const unhappySwitch = (unhappy && seekingBetter)
    || /\b(switching from|alternative to|unhappy with|frustrated with)\b/.test(text);
  // 3) No system yet: manual work, nothing in place, starting from zero.
  const noSystem = /\b(no|don'?t have|do not have|haven'?t got|without|lack(ing)?|nothing in place|no system|no process|no tool|no programme|no program)\b[^.]{0,60}\b(system|process|tool|programme|program|solution|provider|vendor|support|way)\b/.test(text)
    || /\b(we|i|our team|my team)\b[^.]{0,60}\b(doing (it |this )?manually|manual process|spreadsheets?|excel sheets?|whatsapp and email|starting from scratch|need to set up|want to set up)\b/.test(text);
  // 4) Behaviour trigger + pain together (hiring/funding alone is NOT a buyer).
  const pain = /\b(burnout|overwhelmed|overload|struggling|frustrat|churn|retention|turnover|complaint|backlog|short-staffed|manual|expensive|slow|broken|risk|leak|compliance|absenteeism|sick leave|stress|anxiety|waiting list|waitlist)\b/.test(text);
  const trigger = /\b(hiring|expanding|new office|raised|funding|new (ceo|head|director|manager|leader)|joined as|return to office|growing team|headcount|merger|acquisition|new contract|won a)\b/.test(text);
  const ownPain = /\b(we|i|our|my)\b[^.]{0,80}\b(burnout|overwhelmed|overload|struggling|frustrat|churn|turnover|complaint|backlog|short-staffed|absenteeism|sick leave|stress|anxiety)\b/.test(text) || /\b(burnout|turnover|absenteeism)\b[^.]{0,80}\b(we|our|my team|our team)\b/.test(text);
  const painTrigger = pain && trigger && ownPain;
  const procurement = /\b(request for proposals|rfp|procurement|vendor selection|tender|invitation to bid)\b/.test(text);
  // Already has a system / is the vendor: skip unless explicitly switching.
  const alreadyHas = /\b(we (use|used|built|created|launched|introduced|offer|provide|run|have)|our (platform|software|system|programme|program|solution|tool|service|eap|wellbeing programme|wellness program)|i (built|created|launched) (a|our|my)|we'?re happy with|happy with our|current provider is great|our team uses|currently using|currently with|contract runs|contract until)\b/.test(text);
  const vendor = /\b(book a demo|request a demo|start (your )?free trial|start free|get started|free trial|our platform|our software|our solution|our customers|case study|testimonial|we help companies|we help teams|pricing plans|get started free|sign up free|trusted by|customers include|platform for|software for|leading provider|best-in-class|all-in-one)\b/.test(text)
    || /\/(pricing|features|solutions|product|demo|signup|sign-up|customers|case-studies|insights|stories|press)(\/|$)/.test(path);
  const content = /\b(top \d+|best \d+|ultimate guide|complete guide|how to|what is|checklist|tutorial|listicle|blog|resources|learn more|everything you need to know)\b/.test(`${c.title} ${path}`)
    || /\/(blog|guide|guides|resources|learn|articles?|news|insights|stories|press)(\/|$)/.test(path);
  const aggregator = AGGREGATOR_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  const decision = /\b(founder|ceo|cto|chief|head of|hr manager|hr director|people ops|operations manager|managing director|director|owner|procurement)\b/.test(text);
  const publicContact = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(c.quote);
  const reasons: string[] = [];
  let adjustment = 0;
  let signal = 'none';
  if (unhappySwitch) { signal = 'unhappy_switch'; adjustment += 26; reasons.push('Potential customer: unhappy with current option and seeking better — offer a simple switch'); }
  else if (wantsNow || procurement) { signal = 'wants_now'; adjustment += 26; reasons.push('Potential customer: they say they want / are looking for this now'); }
  else if (noSystem) { signal = 'no_system'; adjustment += 22; reasons.push('Potential customer: no system yet / doing it manually — they need a first solution'); }
  else if (painTrigger) { signal = 'pain_trigger'; adjustment += 16; reasons.push('Potential customer: pain plus a change trigger (hiring/growth/new leader) — why now'); }
  if (decision && signal !== 'none') { adjustment += 6; reasons.push('Decision-maker role in public text'); }
  if (publicContact && signal !== 'none') { adjustment += 6; reasons.push('Public contact email stated in proof'); }
  if (alreadyHas && !unhappySwitch) { signal = 'already_has'; adjustment -= 34; reasons.push('Skip: they already have / built a system — not a buyer for this'); }
  if (vendor) { signal = 'vendor'; adjustment -= 34; reasons.push('Skip: vendor selling a similar offer — not a customer'); }
  if (content && signal !== 'unhappy_switch') { signal = 'content'; adjustment -= 30; reasons.push('Skip: article/guide about the topic — not a customer'); }
  if (aggregator) { signal = 'aggregator'; adjustment -= 36; reasons.push('Skip: review/directory page — find the unhappy person, not this page'); }
  if (trigger && !pain && signal === 'none') reasons.push('Not enough: hiring/funding news alone does not mean they want to buy');
  const negated = /\b(do not|don't|does not|not|never|no longer)\b[^.]{0,30}\b(need|want|looking|seeking|interested)\b/.test(text);
  const jobSeeker = /\b(looking for|seeking|need|want)\b[^.]{0,40}\b(a job|work|a role|a position|remote (job|role|work)|employment)\b/.test(text) || /\bopen to work\b/.test(text);
  const jobPosting = /^hiring\b/.test(c.title.toLowerCase()) || (/\bapply now\b/.test(text) && /\b(salary|responsibilities|requirements|job description|full-time|part-time)\b/.test(text));
  if (negated || jobSeeker || jobPosting) { signal = 'none'; reasons.push('Skip: not a buyer — negated need, job seeker, or job posting'); }
  const buyerSignal = ['wants_now', 'unhappy_switch', 'no_system', 'pain_trigger'].includes(signal);
  const gated = BUYER_MODES.includes(mode);
  const oppMode = ['grants','grant_givers','ngo_grants','embassy_grants','scholarships','credits','bids_tenders','jobs','freelance','signals','trending'].includes(mode);
  const hardSkip = !oppMode && (['vendor','content','aggregator','already_has'].includes(signal) || reportedNeed && signal==='wants_now');
  const reject = hardSkip || (gated && !buyerSignal);
  const label = signal === 'wants_now' ? 'Wants this now'
    : signal === 'unhappy_switch' ? 'Unhappy — wants better'
    : signal === 'no_system' ? 'No system yet'
    : signal === 'pain_trigger' ? 'Pain + change trigger'
    : signal === 'already_has' ? 'Already has a system — skip'
    : signal === 'vendor' ? 'Vendor — skip'
    : signal === 'aggregator' ? 'Review page — skip'
    : signal === 'content' ? 'Article — skip'
    : 'No buying signal';
  return { adjustment, buyerSignal, reject, label, reasons, signal };
}

/** Grants / credits / jobs quality: a real open opportunity with an
 *  apply route, not news/articles about the topic or closed rounds. */
export function opportunityQuality(
  c: { title: string; quote: string; url: string },
  mode: string,
): { reject: boolean; label: string; reasons: string[] } {
  const text = `${c.title} ${c.quote}`.toLowerCase();
  let path = '';
  try { path = new URL(c.url).pathname.toLowerCase(); } catch { /* ignore */ }
  const article = /\b(blog|guide|how to|top \d+|best \d+|list of|news|announces?|launches?)\b/.test(`${c.title.toLowerCase()} ${path}`)
    || /\/(blog|guide|guides|resources|learn|articles?|news|insights|stories|press)(\/|$)/.test(path);
  if (['grants','grant_givers','ngo_grants','embassy_grants','scholarships','credits'].includes(mode)) {
    const pastDeadline = (() => { const m = text.match(/deadline[^0-9a-z]{0,12}(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(20\d\d)/) || text.match(/deadline[^0-9]{0,12}(20\d\d)-(\d{2})-(\d{2})/) || (()=>{const x=text.match(/deadline[^a-z]{0,12}(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2}),?\s+(20\d\d)/); return x?[x[0],x[2],x[1],x[3]]:null;})(); if (!m) return false; const months: Record<string, number> = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11 }; const d = m[2] && months[m[2]] !== undefined ? new Date(Number(m[3]), months[m[2]], Number(m[1])) : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])); return d.getTime() < Date.now() - 86400000; })();
    const closed = pastDeadline || /\b(applications closed|applications are now closed|call closed|closed for applications|deadline passed|deadline has passed|expired|no longer accepting|no longer open|round ended|paused|waitlist only)\b/.test(text);
    const applyRoute = /\b(apply|applications? open|call for proposals|eligibility|eligible|deadline|submit|register|sign up|credits|grant programme|funding call)\b/.test(text);
    if (closed) return { reject: true, label: 'Closed / expired — skip', reasons: ['Skip: closed, paused or deadline passed'] };
    if (article && !applyRoute) return { reject: true, label: 'Article about grants — skip', reasons: ['Skip: article/news, no apply route stated'] };
    if (!applyRoute) return { reject: true, label: 'No apply route — skip', reasons: ['Skip: no apply/eligibility/deadline words in proof'] };
    return { reject: false, label: mode === 'credits' ? 'Credits you can apply for' : 'Grant you can apply for', reasons: ['Open opportunity: apply/eligibility/deadline words in proof'] };
  }
  if (mode === 'bids_tenders') {
    const bid = /\b(tender|request for proposals|rfp|invitation to bid|procurement|bid deadline|submit (a )?bid|vendor)\b/.test(text);
    if (/\b(deadline passed|closed|expired|awarded to|no longer accepting)\b/.test(text)) return { reject: true, label: 'Tender closed — skip', reasons: ['Skip: tender closed / deadline passed'] };
    return bid
      ? { reject: false, label: 'Bid / tender open', reasons: ['Tender/RFP words in proof'] }
      : { reject: true, label: 'Not a tender — skip', reasons: ['Skip: no tender/RFP/bid words in proof'] };
  }
  if (['jobs','freelance'].includes(mode)) {
    const scam = /\b(pay (a )?fee to apply|registration fee|send money|whatsapp only|guaranteed income|earn \$\d+ per day no experience)\b/.test(text);
    const job = /\b(hiring|job opening|vacancy|apply now|apply for|careers|role|position|remote|salary|contract|freelance|project)\b/.test(text);
    if (/\b(applications closed|position filled|no longer accepting|deadline passed|expired)\b/.test(text)) return { reject: true, label: 'Job closed — skip', reasons: ['Skip: applications closed / position filled'] };
    if (scam) return { reject: true, label: 'Possible scam — skip', reasons: ['Skip: asks for fee / guaranteed income wording'] };
    if (article && !/\b(apply|hiring|vacancy)\b/.test(text)) return { reject: true, label: 'Article about jobs — skip', reasons: ['Skip: article/course, not a job opening'] };
    if (!job) return { reject: true, label: 'Not a job opening — skip', reasons: ['Skip: no hiring/apply/role words in proof'] };
    return { reject: false, label: 'Job you can apply for', reasons: ['Hiring/apply words in proof'] };
  }
  return { reject: false, label: '', reasons: [] };
}

export interface ServerScore {
  relevance: number; intent: number; problem: number; recency: number;
  geography: number; authority: number; purchasing: number;
  total: number; reasons: string[]; weak?: boolean;
}

export function scoreCandidate(
  c: ServerCandidate, keywords: string[], geography: string, now: Date = new Date(), mode = '',
): ServerScore {
  const text = `${c.title} ${c.quote}`.toLowerCase();
  const stems = stemSet(text);
  const reasons: string[] = ['Found via server search'];
  const rel = relevancePoints(c.title, c.quote, keywords);
  if (rel.matched.length) {
    reasons.push(
      `Relevance +${rel.points}: matches ${rel.matched.join(', ')}` +
      (rel.titleMatched.length ? ` (in title: ${rel.titleMatched.join(', ')})` : ' (in text only)'),
    );
  }
  let intent = 0;
  if (signalHits(text, stems, INTENT_STRONG).length) intent = 25;
  else if (signalHits(text, stems, INTENT_MEDIUM).length) intent = 14;
  if (intent) reasons.push(`Intent +${intent}: ${intent === 25 ? 'explicit request language' : 'problem/help language'}`);
  const pains = signalHits(text, stems, PAIN_WORDS);
  const problem = Math.min(15, pains.length * 5);
  if (problem) reasons.push(`Problem +${problem}: ${pains.slice(0, 3).join(', ')}`);
  const recency = recencyPoints(c.publishedAt, now);
  if (isFutureDate(c.publishedAt, now)) {
    reasons.push(`Recency +${recency}: future date — treated as unknown, check the source`);
  } else if (c.publishedAt) {
    const days = Math.max(0, Math.round((now.getTime() - new Date(c.publishedAt).getTime()) / 86_400_000));
    reasons.push(`Recency +${recency}: published ${days}d ago${days > 365 ? ' — old results rank below newer ones' : ''}`);
  } else {
    reasons.push(`Recency +${recency}: date unknown — ranks below dated fresh results`);
  }
  let geo = 5;
  if (geography) {
    geo = geographyMatches(geography, `${c.location ?? ''} ${text}`) ? 10 : 2;
    reasons.push(`Geography +${geo}: target ${geography}`);
  }
  const authority = signalHits(text, stems, AUTHORITY_WORDS).length ? 5 : 0;
  if (authority) reasons.push('Authority +5: decision-role words in public text');
  const purchasing = signalHits(text, stems, PURCHASE_WORDS).length ? 5 : 0;
  if (purchasing) reasons.push('Purchasing +5: budget/hiring/vendor signal');
  const buyer = buyerQuality(c, mode);
  reasons.push(...buyer.reasons);
  const total = Math.max(0, Math.min(100,
    rel.points + intent + problem + recency + geo + authority + purchasing + buyer.adjustment));
  return { relevance: rel.points, intent, problem, recency, geography: geo, authority, purchasing, total, reasons };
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
  const byRank = (
    a: { candidate: ServerCandidate; score: ServerScore },
    b: { candidate: ServerCandidate; score: ServerScore },
  ) => {
    // Latest + most relevant first; unknown date sinks below dated results.
    if (b.score.total !== a.score.total) return b.score.total - a.score.total;
    if (b.score.recency !== a.score.recency) return b.score.recency - a.score.recency;
    const ta = a.candidate.publishedAt && !isFutureDate(a.candidate.publishedAt, now)
      ? new Date(a.candidate.publishedAt).getTime() : 0;
    const tb = b.candidate.publishedAt && !isFutureDate(b.candidate.publishedAt, now)
      ? new Date(b.candidate.publishedAt).getTime() : 0;
    if (tb !== ta) return tb - ta;
    return b.score.relevance - a.score.relevance;
  };
  const seen = new Map<string, { candidate: ServerCandidate; score: ServerScore }>();
  for (const candidate of candidates) {
    if (!candidate.url || !candidate.quote.trim() || !candidate.name.trim()) continue;
    if (isJunkCandidate(candidate.title, candidate.quote, candidate.url)) continue;
    if (buyerQuality(candidate, mode).reject) continue;
    if (opportunityQuality(candidate, mode).reject) continue;
    const score = scoreCandidate(candidate, keywords, geography, now, mode);
    if (score.relevance === 0) continue;
    const text = `${candidate.title} ${candidate.quote}`.toLowerCase();
    const matched = matchedKeywords(candidate.title, candidate.quote, keywords).length;
    const grantKeep = isGrantMode(mode) && matched >= 1 && GRANT_SIGNAL.test(text);
    if (keywords.length >= 3 && matched < 2 && !grantKeep) continue;
    const key = dedupKeyFor(candidate);
    const prev = seen.get(key);
    if (!prev || score.total > prev.score.total) seen.set(key, { candidate, score });
  }
  const strong = dedupeNearDuplicates([...seen.values()].sort(byRank));
  if (strong.length >= 10) return strong;
  const weakSeen = new Map<string, { candidate: ServerCandidate; score: ServerScore }>();
  for (const candidate of candidates) {
    if (!candidate.url || !candidate.quote.trim() || !candidate.name.trim()) continue;
    const key = dedupKeyFor(candidate);
    if (seen.has(key)) continue;
    if (isJunkCandidate(candidate.title, candidate.quote, candidate.url)) continue;
    if (buyerQuality(candidate, mode).reject) continue;
    if (opportunityQuality(candidate, mode).reject) continue;
    const score = scoreCandidate(candidate, keywords, geography, now, mode);
    if (score.relevance === 0) continue;
    score.weak = true;
    score.reasons.push('Weak match: only part of your goal appears in this result — check before acting');
    const prev = weakSeen.get(key);
    if (!prev || score.total > prev.score.total) weakSeen.set(key, { candidate, score });
  }
  const weak = dedupeNearDuplicates(
    [...weakSeen.values()].sort(byRank)
      .filter((w) => !strong.some((s) => isNearDuplicate(s.candidate, w.candidate))),
  );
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
  query: string, apiKey: string, fetchFn: FetchFn, max = 300,
): Promise<ServerCandidate[]> {
  const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=20`;
  const json = await fetchJson(fetchFn, url, {
    headers: { Accept: 'application/json', 'X-Subscription-Token': apiKey },
  }, 'Brave');
  return parseBrave(json, max);
}

export async function fetchExa(
  query: string, apiKey: string, fetchFn: FetchFn, max = 300,
): Promise<ServerCandidate[]> {
  const json = await fetchJson(fetchFn, 'https://api.exa.ai/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': apiKey },
    body: JSON.stringify({
      query, numResults: 20, type: 'auto',
      contents: { highlights: true },
    }),
  }, 'Exa');
  return parseExa(json, max);
}

/** Exa MCP JSON-RPC tools/call. Key optional: keyless uses Exa's free
 * rate limit (429 possible; keyless also needs direct IPv4 per docs).
 * With EXA_API_KEY set, x-api-key lifts it to your plan. Advanced tool is
 * opt-in only and deliberately not enabled here. */
export async function fetchExaMcp(
  query: string, apiKey: string, fetchFn: FetchFn, max = 300,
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
  const parsed = parseExaMcp(payload, max);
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

/* ---------------- Daily finds: the site's own search, shared with everyone ----------------
 * Runs from a timer with no AI and no person. Results are "newly found, not
 * checked": amounts and deadlines are copied from the page text or left empty. */

export type FindKind = 'grant' | 'credits' | 'investor' | 'accelerator' | 'scholarship' | 'embassy_grant' | 'tender';
export interface FindQuery { kind: FindKind; q: string }

/** Every kind and region. One run does a slice, the next run carries on, so a full lap takes about a day. */
export function dailyFindQueries(now: Date = new Date(), sources: FindQuery[] = []): FindQuery[] {
  // From November, look for next year's rounds.
  const year = now.getUTCMonth() >= 10 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
  const grants = [
    'grants for African organisations and entrepreneurs', 'grants for Nigeria, Ghana and Kenya',
    'grants for Middle East and North Africa', 'grants for India, Pakistan and Bangladesh',
    'grants for Southeast Asia and the Pacific', 'grants for Latin America and the Caribbean',
    'grants for Europe and the United Kingdom', 'small business grants United States and Canada',
    'grants Australia and New Zealand', 'grants open to applicants worldwide, any country',
    'reporting grants for journalists', 'grants for artists, filmmakers and writers',
    'grants for women founders and women-led organisations', 'grants for young people and youth-led projects',
    'research grants for early career researchers', 'NGO and community small grants',
    'climate and conservation grants', 'health and education grants call for proposals',
    'open source software and AI grants', 'equity-free startup grants',
  ].map((t): FindQuery => ({ kind: 'grant', q: `${t} applications open ${year} deadline apply` }));
  const rest: [FindKind, string][] = [
    ['credits', 'free cloud credits for startups apply'],
    ['credits', 'free AI API credits programme for developers and startups apply'],
    ['credits', 'free GPU compute grant for researchers apply'],
    ['credits', 'free software credits for nonprofits and students apply'],
    ['investor', 'pre-seed and seed venture fund we invest in Africa submit your pitch'],
    ['investor', 'pre-seed venture fund we invest worldwide submit your pitch deck'],
    ['investor', 'angel investor network pitch to us application early-stage startups'],
    ['investor', 'venture fund Asia, Latin America or Middle East early-stage submit your startup'],
    ['investor', 'impact investor or family office invests in early-stage companies contact us with your pitch'],
    ['accelerator', `startup accelerator applications open ${year} funding worldwide`],
    ['accelerator', `accelerator programme Africa applications open ${year}`],
    ['accelerator', `accelerator programme Asia, Middle East or Latin America applications open ${year}`],
    ['scholarship', `fully funded masters scholarship international students ${year} applications open deadline`],
    ['scholarship', `fully funded PhD scholarship or fellowship ${year} applications open deadline`],
    ['scholarship', `scholarship for African students ${year} applications open deadline`],
    ['embassy_grant', `embassy small grants programme call for proposals ${year} deadline`],
    ['embassy_grant', `embassy grassroots or cultural projects grant ${year} apply deadline`],
    ['tender', `request for proposals services open tender ${year} submission deadline`],
    ['tender', `UN and NGO tender invitation to bid ${year} deadline`],
  ];
  // Mix the kinds so every run brings a bit of everything.
  const others = rest.map(([kind, q]): FindQuery => ({ kind, q }));
  const step = [4, 9, 12, 15, 17];
  const mixed: FindQuery[] = [];
  const lanes = [others.slice(0, step[0]), others.slice(step[0], step[1]), others.slice(step[1], step[2]),
    others.slice(step[2], step[3]), others.slice(step[3], step[4]), others.slice(step[4])];
  for (let i = 0; i < 5; i += 1) for (const lane of lanes) if (lane[i]) mixed.push(lane[i]);
  const out: FindQuery[] = [];
  for (let i = 0; i < Math.max(grants.length, mixed.length); i += 1) {
    if (grants[i]) out.push(grants[i]);
    if (mixed[i]) out.push(mixed[i]);
  }
  // Saved sources (table daily_find_sources) are spread through the lap, not left to the end.
  const gap = sources.length ? Math.max(1, Math.floor(out.length / sources.length)) : 0;
  sources.forEach((s, i) => out.splice(Math.min(i * (gap + 1), out.length), 0, { kind: s.kind, q: s.q.replaceAll('{year}', String(year)) }));
  return out;
}

const FIND_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_RE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const DATE_RE = new RegExp(
  `(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE},?\\s+(20\\d{2})|${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(20\\d{2})|(20\\d{2})-(\\d{2})-(\\d{2})`, 'i');

/** Spanish and Portuguese pages put into the English words the checks below look for. Only used for checking, never shown. */
export function checkWords(raw: string): string {
  const t = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!/\b(edital|editais|inscricoes|prazo|convocatorias?|postulacion(es)?|postular|plazo|subvencion(es)?|bases del concurso|concurso|chamada publica|chamamento)\b/i.test(t)) return raw;
  const month: Record<string, string> = {
    janeiro: 'jan', enero: 'jan', fevereiro: 'feb', febrero: 'feb', marco: 'mar', marzo: 'mar', abril: 'apr', maio: 'may', mayo: 'may',
    junho: 'jun', junio: 'jun', julho: 'jul', julio: 'jul', agosto: 'aug', setembro: 'sep', septiembre: 'sep', setiembre: 'sep',
    outubro: 'oct', octubre: 'oct', novembro: 'nov', noviembre: 'nov', dezembro: 'dec', diciembre: 'dec',
  };
  const two = (n: string) => n.padStart(2, '0');
  return t
    .replace(new RegExp(`(\\d{1,2})(?:\u00ba|o)?\\s+(?:de\\s+)?(${Object.keys(month).join('|')}),?\\s+(?:de[l]?\\s+)?(20\\d{2})`, 'gi'),
      (_, d, m, y) => `${d} ${month[m.toLowerCase()]} ${y}`)
    // These languages always write day/month/year.
    .replace(/\b(\d{1,2})[/.-](\d{1,2})[/.-](20\d{2})\b/g, (_, d, m, y) => `${y}-${two(m)}-${two(d)}`)
    .replace(/\b(inscricoes|inscripciones|postulaciones|candidaturas|propostas|propuestas)( \w+)? (ate|hasta)\b/gi, 'applications deadline')
    .replace(/\b(prazo( final)?|data limite|fecha limite|(fecha de )?cierre|encerramento|plazo)\b/gi, 'deadline')
    .replace(/\b(inscricoes|inscripciones|postulaciones|edital|convocatoria|concurso|chamada|chamamento)( \w+)? (encerrad[oa]s?|cerrad[oa]s?|finalizad[oa]s?)\b/gi, 'applications closed')
    .replace(/\b(inscricoes|inscripciones|postulaciones|postular|inscreva-se|candidaturas)\b/gi, 'apply')
    .replace(/\b(edital|editais|convocatorias?|subvencion(es)?|concurso|fundo|fondos?|premios?|chamada publica|chamamento)\b/gi, 'grant');
}

/** Dates written right after a deadline word, as YYYY-MM-DD. A date without a year is not guessed. */
export function deadlinesIn(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\b(deadlines?|clos(?:es?|ing)|apply by|applications? (?:are )?due|due (?:by|on|date)|submit(?:ted)? by|open until|no later than)\b/gi)) {
    const near = text.slice(m.index ?? 0, (m.index ?? 0) + m[0].length + 60);
    const d = near.match(DATE_RE);
    if (!d) continue;
    const [y, mo, day] = d[7] ? [+d[7], +d[8], +d[9]]
      : d[3] ? [+d[3], FIND_MONTHS.indexOf(d[2].toLowerCase()) + 1, +d[1]]
        : [+d[6], FIND_MONTHS.indexOf(d[4].toLowerCase()) + 1, +d[5]];
    const date = new Date(Date.UTC(y, mo - 1, day));
    if (date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== day) continue;
    out.push(date.toISOString().slice(0, 10));
  }
  return [...new Set(out)].sort();
}

/** First sum of money on the page, word for word, or null. */
export function amountIn(text: string): string | null {
  const m = text.match(/(?:up to\s+)?(?:\b[A-Z]{1,3}\$|\$|€|£|₦|₹|\b(?:USD|EUR|GBP|NGN|KES|ZAR|INR|AED|CAD|AUD|CLP|BRL|MXN|COP)\b)\s?(?:\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d[\d,]*(?:\.\d+)?)(?:\s?(?:k|m|bn|million|billion|thousand|mil|milh(?:ão|ões)|mill(?:ón|ones))(?![\p{L}]))?/iu);
  return m ? m[0].replace(/\s+/g, ' ').trim() : null;
}

export interface DailyFind {
  kind: FindKind; title: string; url: string; url_key: string; site: string;
  summary: string; amount: string | null; deadline: string | null; rolling: boolean;
}

const NOT_A_SOURCE = /(^|\.)(reddit|facebook|instagram|tiktok|youtube|x|twitter|quora|pinterest|wikipedia|medium|linkedin|scribd|slideshare)\.(com|org)$/;
const ROUNDUP = /\b(top|best)\s+\d+\b|^\s*\d{1,3}\+?\s|\blist of\b|\bhow to\b|\bguide to\b|\bwhat (is|are)\b|\btips\b|\breviews?\b/i;

/** Keep only a page that looks like one real, open opportunity. Null means leave it out. */
export function toDailyFind(c: ServerCandidate, kind: FindKind, now: Date = new Date()): DailyFind | null {
  let site = '';
  try {
    const u = new URL(c.url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    site = u.hostname.toLowerCase().replace(/^www\./, '');
  } catch { return null; }
  const original = `${c.title}. ${c.quote}`;
  const text = checkWords(original);
  if (NOT_A_SOURCE.test(site) || ROUNDUP.test(c.title) || isJunkCandidate(c.title, c.quote, c.url)) return null;
  if (/\b(by invitation only|invitation[- ]only|not accept(ing)? unsolicited|do not accept unsolicited|nomination only)\b/i.test(text)) return null;
  if (/\b(applications?|submissions?|call|programme|program|round) (is|are|has|have)?\s*(now |currently |been )?closed\b/i.test(text)) return null;
  const years = [...c.title.matchAll(/\b(20\d{2})\b/g)].map((m) => +m[1]);
  if (years.length && Math.max(...years) < now.getUTCFullYear()) return null;

  const today = now.toISOString().slice(0, 10);
  const dates = deadlinesIn(text);
  const deadline = dates.find((d) => d >= today) ?? null;
  if (dates.length && !deadline) return null; // every stated deadline has passed

  if (kind === 'investor') {
    if (!/\b(we (invest|back|fund)|invests? in|venture (capital|fund)|angel (investors?|network)|family office|cheque size|check size)\b/i.test(text)) return null;
    if (!/\b(pitch|apply|submit|contact|get in touch|send us)\b/i.test(text)) return null;
    if (/\/(news|blog|articles?|press|stories)\//i.test(c.url)) return null;
  } else if (kind === 'accelerator') {
    if (!/\b(accelerator|incubator)\b/i.test(text) || !/\b(apply|applications?|deadline)\b/i.test(text)) return null;
  } else {
    const mode = { grant: 'grants', credits: 'credits', scholarship: 'scholarships', embassy_grant: 'embassy_grants', tender: 'bids_tenders' }[kind];
    if (opportunityQuality({ title: c.title, quote: text, url: c.url }, mode).reject) return null;
    const about = {
      grant: /\b(grants?|funding|fund|fellowships?|awards?|prizes?)\b/i, credits: /\b(credits?|free (gpu|compute|tier|plan)|compute)\b/i,
      scholarship: /\b(scholarships?|fellowships?|fully funded)\b/i, embassy_grant: /\b(embassy|embassies|consulate|high commission)\b/i,
      tender: /\b(tender|proposals?|bids?|rfp)\b/i,
    }[kind];
    if (!about.test(text)) return null;
  }
  // An old page with no future deadline is most likely a past round.
  const age = c.publishedAt ? (now.getTime() - new Date(c.publishedAt).getTime()) / 86_400_000 : 0;
  if (!deadline && age > 365 && !['investor', 'credits'].includes(kind)) return null;

  return {
    kind, title: truncateQuote(c.title, 180), url: c.url, url_key: normalizeUrl(c.url).replace(/^https?:\/\//, ''), site,
    summary: truncateQuote(c.quote, 500), amount: amountIn(original), deadline,
    rolling: !deadline && /\b(rolling basis|rolling applications?|year[- ]round|no deadline|apply (at )?any ?time)\b/i.test(text),
  };
}

const plain = (html: string): string => html
  .replace(/<[^>]*>/g, ' ')
  .replace(/&#(\d{1,6});/g, (_, n) => String.fromCodePoint(Math.min(+n, 0x10ffff))).replace(/&#x([0-9a-f]{1,5});/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').trim();
const noAccents = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const ES_MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** First "4 de enero de 2027" in the text. Without a year, the first such day on or after the issue date. */
function spanishDate(text: string, issued: string): string | null {
  const m = noAccents(text).match(new RegExp(`(\\d{1,2}) de (${ES_MONTHS.join('|')}|setiembre)(?:,? del? (20\\d{2}))?`));
  if (!m) return null;
  const month = m[2] === 'setiembre' ? 9 : ES_MONTHS.indexOf(m[2]) + 1;
  const on = (y: number) => `${y}-${String(month).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const y = m[3] ? +m[3] : +issued.slice(0, 4) + (on(+issued.slice(0, 4)) < issued ? 1 : 0);
  const d = new Date(`${on(y)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== on(y) ? null : on(y);
}

/**
 * Grants Radar newsletter (RSS). Every issue lists many grants, each under its
 * own heading with fixed labels, so each one becomes its own find that links to
 * the official page. Entries without an official link or a future date are left out.
 */
export function parseGrantsRadar(xml: string, now: Date = new Date()): DailyFind[] {
  const today = now.toISOString().slice(0, 10);
  const out: DailyFind[] = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const title = plain((item.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '').replace(/<!\[CDATA\[|\]\]>/g, ''));
    const at = new Date(item.match(/<pubDate>([^<]+)<\/pubDate>/)?.[1] ?? '');
    if (!/^grants radar/i.test(title) || Number.isNaN(at.getTime()) || now.getTime() - at.getTime() > 35 * 86_400_000) continue;
    const issued = at.toISOString().slice(0, 10);
    const html = item.match(/<content:encoded>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/content:encoded>/)?.[1] ?? '';
    for (const part of html.split(/<h3[^>]*>/i).slice(1)) {
      const [head, rest = ''] = part.split(/<\/h3>/i);
      const body = rest.split(/<h[1-3][\s>]/i)[0];
      const fields = new Map<string, string>();
      for (const [, block] of body.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)) {
        const label = plain(block).match(/^([^:]{3,30}):/);
        if (label && !fields.has(noAccents(label[1]))) fields.set(noAccents(label[1]), block);
      }
      const value = (k: string) => plain(fields.get(k) ?? '').replace(/^[^:]{3,30}:\s*/, '');
      const url = plain(fields.get('link para aplicar')?.match(/<a[^>]*\shref="(https?:\/\/[^"]+)"/i)?.[1] ?? '');
      const name = plain(head).replace(/\s*\([^()]*\)\s*$/, '');
      const deadline = spanishDate(value('cierre'), issued) ?? spanishDate(plain(head), issued);
      let site = '';
      try { site = new URL(url).hostname.toLowerCase().replace(/^www\./, ''); } catch { continue; }
      if (!name || !deadline || deadline < today || /substack\.com$/.test(site)) continue;
      const url_key = normalizeUrl(url).replace(/^https?:\/\//, '');
      if (out.some((f) => f.url_key === url_key)) continue; // newest issue comes first
      const about = [['', value('para')], ['By', value('organiza')], ['Where:', value('donde')]]
        .filter(([, v]) => v).map(([l, v]) => `${l} ${truncateQuote(v, 160)}`.trim()).join(' · ');
      out.push({
        kind: 'grant', title: truncateQuote(name, 180), url, url_key, site,
        summary: truncateQuote(`${about} · Found through Grants Radar LATAM`, 600),
        amount: amountIn(value('monto')), deadline, rolling: false,
      });
    }
  }
  return out;
}

export interface FindRun { finds: DailyFind[]; searched: number; seen: number; nextIndex: number; errors: string[] }

/** One slice of the lap. A rate limit stops the run and the next run retries that same search. */
export async function collectDailyFinds(opts: {
  startIndex: number; maxQueries: number; maxMs: number;
  search: (q: string) => Promise<ServerCandidate[]>;
  now?: Date; clock?: () => number; sleepFn?: (ms: number) => Promise<void>; sources?: FindQuery[];
}): Promise<FindRun> {
  const { maxQueries, maxMs, search, now = new Date(), clock = Date.now, sleepFn = sleep as (ms: number) => Promise<void> } = opts;
  const queries = dailyFindQueries(now, opts.sources);
  const started = clock();
  let index = ((Math.trunc(opts.startIndex) || 0) % queries.length + queries.length) % queries.length;
  const kept: { candidate: ServerCandidate; find: DailyFind }[] = [];
  const run: FindRun = { finds: [], searched: 0, seen: 0, nextIndex: index, errors: [] };
  let failedInARow = 0;
  for (let i = 0; i < Math.min(maxQueries, queries.length); i += 1) {
    if (clock() - started > maxMs) break;
    if (i > 0) await sleepFn(1200);
    const { kind, q } = queries[index];
    try {
      const found = await search(q);
      run.searched += 1; run.seen += found.length; failedInARow = 0;
      for (const candidate of found) {
        const find = toDailyFind(candidate, kind, now);
        if (!find || kept.some((k) => k.find.url_key === find.url_key || isNearDuplicate(k.candidate, candidate))) continue;
        kept.push({ candidate, find });
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'search failed';
      run.errors.push(message.slice(0, 200));
      failedInARow += 1;
      if (/429/.test(message)) break;
    }
    index = (index + 1) % queries.length;
    if (failedInARow >= 3) break;
  }
  run.nextIndex = index;
  run.finds = kept.map((k) => k.find);
  return run;
}
