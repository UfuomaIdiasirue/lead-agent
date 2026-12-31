import { sameEntityStory } from './continueBuild';
/** News tracker logic: build news queries from the workspace profile,
 *  classify results, and suggest partnerships. Evidence only — every item
 *  keeps its source link and date; nothing is invented. */

export interface NewsItem {
  id: string; title: string; url: string; source: string;
  date: string | null; snippet: string;
  kind: 'topic' | 'competitor' | 'funding' | 'partnership' | 'product';
  saved?: boolean;
}

export const NEWS_DIRECTORIES = [
  { name: 'Wellfound', url: 'https://wellfound.com', query: 'site:wellfound.com startups hiring funding launch' },
  { name: 'YC Companies', url: 'https://www.ycombinator.com/companies', query: 'site:ycombinator.com/companies startup hiring launch funding' },
  { name: 'Product Hunt', url: 'https://www.producthunt.com', query: 'site:producthunt.com new product launch today' },
  { name: 'Crunchbase News', url: 'https://news.crunchbase.com', query: 'site:news.crunchbase.com funding startup company' },
  { name: 'TechCrunch', url: 'https://techcrunch.com', query: 'site:techcrunch.com startup funding launch company' },
  { name: 'Reuters Business', url: 'https://www.reuters.com/business/', query: 'site:reuters.com/business company funding acquisition launch' },
  { name: 'BBC Business', url: 'https://www.bbc.com/business', query: 'site:bbc.com/business company economy funding' },
  { name: 'African business news', url: 'https://techcabal.com', query: 'site:techcabal.com Nigeria Africa startup funding company' },
];
export function newsQueries(keywords: string[], competitors: string[], now = new Date()): { label: string; query: string; kind: NewsItem['kind'] }[] {
  const topics = keywords.slice(0, 4);
  const y = now.getUTCFullYear();
  const out: { label: string; query: string; kind: NewsItem['kind'] }[] = [
    { label: 'World business news', query: `latest world business company news funding launch acquisition ${y}`, kind: 'topic' },
    { label: 'Wellfound companies', query: `site:wellfound.com startups hiring funding launch ${y}`, kind: 'product' },
    { label: 'YC companies', query: `site:ycombinator.com/companies startup hiring launch funding ${y}`, kind: 'product' },
    { label: 'Africa companies', query: `Nigeria Africa startup company funding launch hiring news ${y}`, kind: 'funding' },
  ];
  for (const t of topics) out.push({ label: `${t} news`, query: `${t} latest news funding launch partnership ${y}`, kind: 'topic' });
  for (const c of competitors.slice(0, 4)) {
    out.push({ label: `${c} news`, query: `${c} funding OR launch OR partnership OR acquisition news`, kind: 'competitor' });
  }
  if (topics.length) out.push({ label: 'Partnership chances', query: `${topics[0]} partnership OR integration OR alliance announcement`, kind: 'partnership' });
  return out;
}

export function classifyNews(title: string, snippet: string, competitors: string[]): NewsItem['kind'] {
  const text = `${title} ${snippet}`.toLowerCase();
  if (competitors.some((c) => c && text.includes(c.toLowerCase()))) return 'competitor';
  if (/(rais|funding|seed|series [a-e]|acquir|bought|investment)/.test(text)) return 'funding';
  if (/(partner|integration|alliance|collaborat)/.test(text)) return 'partnership';
  if (/(launch|new feature|release|introduc|unveil)/.test(text)) return 'product';
  return 'topic';
}

/** Normalised headline for duplicate checks: case, punctuation, spacing
 *  and a trailing " - Source" style suffix do not make a new story. */
const NEWS_SOURCES = 'dow jones|reuters|bloomberg|associated press|ap news|bbc|cnbc|cnn|techcrunch|forbes|business insider|the verge|wired|guardian|financial times|wall street journal|wsj|marketwatch|yahoo finance|google news|hacker news|dev\.to|pr newswire|business wire|globe newswire|accesswire|ein presswire';
export function normalizeNewsTitle(title: string): string {
  let t = String(title ?? '').toLowerCase().trim()
    .replace(/^\[[^\]]+\]\s*/, '')
    // "Dow Jones: SK Hynix ..." / "Reuters - ..." source prefixes.
    .replace(new RegExp(`^(${NEWS_SOURCES})( newswires?| news)?\\s*[:|–—-]\\s*`), '')
    .replace(/^(breaking|exclusive|update|watch|live)[:\s]+/, '');
  // Trailing " - Source" / " | Source" suffixes, possibly stacked.
  for (let i = 0; i < 3; i += 1) {
    const next = t.replace(/\s+[-–—|:]\s+[^-–—|:]{2,40}$/, '');
    if (next === t) break;
    t = next;
  }
  return t
    // $10m / 10 million / $10,000,000 read as the same amount.
    .replace(/\$\s?(\d+(?:\.\d+)?)\s*(m|mn|million)\b/g, '$1m')
    .replace(/\b(\d+(?:\.\d+)?)\s*(m|mn|million)\b/g, '$1m')
    .replace(/\$\s?(\d+(?:\.\d+)?)\s*(b|bn|billion)\b/g, '$1b')
    .replace(/\b(\d+(?:\.\d+)?)\s*(b|bn|billion)\b/g, '$1b')
    .replace(/,/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim().replace(/\s+/g, ' ');
}

/** Normalised link for duplicate checks: scheme, "www.", trailing slash,
 *  fragments and tracking parameters do not make a new story. Meaningful
 *  query parameters are kept (sorted), so different articles stay apart. */
export function normalizeNewsUrl(url: string): string {
  const raw = (url ?? '').trim();
  if (!raw) return '';
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    const path = u.pathname.replace(/\/+$/, '') || '/';
    const keep = [...u.searchParams.entries()]
      .filter(([k]) => !/^(utm(_|$)|fbclid$|gclid$|mc_|ref$|source$)/i.test(k))
      .sort(([a], [b]) => a.localeCompare(b));
    const query = keep.length ? `?${keep.map(([k, v]) => `${k}=${v}`).join('&')}` : '';
    return `${host}${path.toLowerCase()}${query}`;
  } catch {
    return raw.toLowerCase().replace(/[?#].*$/, '').replace(/\/+$/, '');
  }
}

const JOB_BOARD = /(^|\.)(indeed|glassdoor|ziprecruiter|simplyhired|monster|jobberman|myjobmag|hotnigerianjobs|careerbuilder|dice|wellfound|angel|greenhouse|lever|workable|ashbyhq|smartrecruiters|breezy|recruitee|jobvite|icims|taleo|workdayjobs|linkedin)\.[a-z.]+$/i;
const JOB_PATH = /\/(jobs?|careers?|vacanc(y|ies)|openings?|positions?)(\/|$)/i;
/** True when an item looks like a job listing (a vacancy to apply for),
 *  not news. "Company hires 500 people" is news and stays; "Senior
 *  Engineer at Acme — apply now" on a job board does not. Job listings
 *  belong in Job Finder, never in News. */
export function isJobPostingNews(item: Pick<NewsItem, 'title' | 'url' | 'snippet'> & { source?: string }): boolean {
  const title = (item.title ?? '').trim();
  const text = `${title} ${item.snippet ?? ''}`.toLowerCase();
  // Job-board roundups and listing pages are not news, whatever the source.
  // Real hiring news ("Acme hires 500 people in Lagos") has none of these.
  if (/\b(remote jobs|audited job postings?|viktor jobs|job board|jobs board|latest jobs|job listings?|job postings?|open (roles|positions)|career opportunities|current vacancies|jobs in \w+)\b/i.test(`${title} ${item.source ?? ''}`)) return true;
  // Hiring roundups and recruitment notices are job listings, not news:
  // "Who Is Actually Hiring", "Acme Opens Recruitment", "Mass recruitment".
  // Real expansion news ("hires 500 people", "new plant creates 300 jobs")
  // is kept by the guard below.
  const expansionNews = /\b(hires?|hiring|recruit\w*|creates?|adding|adds?)\s+(\d[\d,]*\s+)?(people|workers|staff|employees|jobs|roles)\b/i.test(title)
    || /\b(\d[\d,]*\s+(new\s+)?(jobs|roles|positions))\b/i.test(title)
    || /\b(opens? (a |its |the )?new (office|plant|factory|headquarters|hub|facility)|expands?|expansion|new (office|plant|factory|headquarters|hub|facility))\b[^.]{0,60}\b(hir\w+|recruit\w*|jobs|roles|staff|workers)\b/i.test(title);
  if (!expansionNews && /\b(who('s| is)( actually| really| still)? hiring|who is hiring|hiring now|now hiring|opens? recruitment|recruitment (drive|exercise|opens?|open|announcement|for|202\d)|mass recruitment|graduate (trainee|recruitment)|join our team|apply for (this|the|a) (job|role|position)|vacanc(y|ies) (at|in|for)|jobs at|employment opportunities|hiring for|we are recruiting|now recruiting)\b/i.test(title)) return true;
  if (!expansionNews && /^\S+( \S+){0,4} recruitment\b/i.test(title)) return true;
  if (!expansionNews && /\b(hires|hiring|recruiting|recruitment)\b/i.test(title)
    && !/\b(funding|raised|launch\w*|acquir\w*|partnership|revenue|growth|expansion|opens?|new office|new plant|product|feature)\b/i.test(title)) return true;
  let host = ''; let path = '';
  try { const u = new URL(item.url); host = u.hostname; path = u.pathname; } catch { /* relative/invalid link: judge by words */ }
  if (JOB_BOARD.test(host) && (JOB_PATH.test(path) || /job|career|vacanc|hiring|apply/i.test(`${path} ${title}`))) return true;
  if (/(greenhouse\.io|lever\.co|workable\.com|ashbyhq\.com|smartrecruiters\.com|breezy\.hr|recruitee\.com|jobvite\.com)/i.test(host)) return true;
  if (JOB_PATH.test(path) && /\b(apply|vacanc|opening|position|role|hiring|job)\b/i.test(text)) return true;
  if (/\b(apply now|apply here|job description|job opening|job vacancy|vacancy:|we are hiring|we're hiring|now hiring|hiring:|position at|role at|job at|careers? at)\b/i.test(text)) return true;
  // Role-title listings: "Senior Product Manager at Acme", "Backend
  // Developer - Remote", with pay/type/location listing markers.
  const roleTitle = /^(senior|junior|lead|principal|staff|head of|chief|associate|entry[- ]level)?\s*[\w&/ -]{2,50}\b(engineer|developer|manager|designer|analyst|executive|representative|specialist|consultant|writer|marketer|recruiter|administrator|assistant|officer|lead|director)\b\s*(at|@|[-–—|])/i.test(title);
  if (roleTitle && /\b(remote|hybrid|on[- ]site|full[- ]time|part[- ]time|contract|salary|\$\s?\d|£\s?\d|₦\s?\d|apply|hiring|job|vacanc|location)\b/i.test(text)) return true;
  if (/\b(full[- ]time|part[- ]time)\b/i.test(text) && /\b(apply|salary|vacanc|job description)\b/i.test(text)) return true;
  return false;
}

/** News list with job listings removed and duplicates dropped (same
 *  normalised link OR same normalised headline), newest first. When two
 *  copies collide the newer, fuller one (with a snippet) is kept. */
const NEWS_STOP = new Set(('a an the and or of to in for on with at by from is are was were be been this that it its as '
  + 'news latest update updates says say said report reports newswire newswires dow jones reuters bloomberg').split(' '));
const stemNews = (w: string): string => {
  if (w === 'women') return 'woman';
  if (w === 'men') return 'man';
  const stemmed = w.replace(/(ing|edly|ed|es|s)$/, (m) => (w.length - m.length >= 4 ? '' : m));
  return stemmed.length > 4 ? stemmed.replace(/e$/, '') : stemmed;
};
function newsTokens(title: string): Set<string> {
  return new Set(normalizeNewsTitle(title).split(' ')
    .map(stemNews)
    .filter((w) => w.length > 2 && !NEWS_STOP.has(w) && !/^20\d\d$/.test(w)));
}
/**
 * 0-1 headline similarity by meaningful words. Containment-aware, so a
 * syndicated copy carrying extra source/section words ("Dow Jones: SK
 * Hynix ...") still matches the original, and a shorter copy of the same
 * story ("Gigged.AI raises $2m") matches the fuller one.
 */
export function newsTitleSimilarity(a: string, b: string): number {
  const ta = newsTokens(a); const tb = newsTokens(b);
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const x of ta) if (tb.has(x)) inter += 1;
  if (!inter) return 0;
  const jaccard = inter / (ta.size + tb.size - inter);
  const containment = inter / Math.min(ta.size, tb.size);
  // A short headline mostly contained in a longer one is the same story;
  // discount slightly when very few words carry the match.
  const contained = containment >= 0.75 && inter >= 3 ? containment
    : containment >= 0.6 && inter >= 5 ? containment * 0.95 : 0;
  return Math.max(jaccard, contained);
}
function sameNewsStory(a: NewsItem, b: NewsItem): boolean {
  const urlA = normalizeNewsUrl(a.url); const urlB = normalizeNewsUrl(b.url);
  if (urlA && urlA === urlB) return true;
  const titleA = normalizeNewsTitle(a.title); const titleB = normalizeNewsTitle(b.title);
  if (titleA && titleA === titleB) return true;
  const ta = newsTokens(a.title); const tb = newsTokens(b.title);
  let inter = 0;
  for (const x of ta) if (tb.has(x)) inter += 1;
  const containment = inter / Math.max(1, Math.min(ta.size, tb.size));
  const jaccard = inter / Math.max(1, ta.size + tb.size - inter);
  if (newsTitleSimilarity(a.title, b.title) >= 0.8) return true;
  // Near-duplicates with reworded edges: most meaningful words shared.
  if (inter >= 4 && (containment >= 0.65 || jaccard >= 0.5)) return true;
  // Same lead company/name plus several shared story words.
  const leadA = [...ta][0]; const leadB = [...tb][0];
  if (leadA && leadA === leadB && inter >= 4 && containment >= 0.55) return true;
  // Same source + same named entity + several shared story words:
  // syndicated pairs (Dow Jones, MeetYu, Gigged.AI, Callosum) collapse.
  const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const entity = (t: string) => (t.match(/\b[A-Z][A-Za-z0-9.]{2,}(?:\.[A-Z]{2,})?\b/g) ?? [])
    .map((x) => x.toLowerCase()).filter((x) => !NEWS_STOP.has(x));
  const sharedEntity = entity(a.title).some((x) => entity(b.title).includes(x));
  if (sharedEntity && inter >= 3 && containment >= 0.5) return true;
  const sourceKey = (x: NewsItem) => (x.source ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const sameSource = Boolean((host(a.url) && host(a.url) === host(b.url))
    || (sourceKey(a) && sourceKey(a) === sourceKey(b)));
  if (sameSource && sharedEntity && inter >= 2) return true;
  if (sharedEntity && inter >= 2 && containment >= 0.6) return true;
  if (sameEntityStory(a.title, b.title)) return true;
  return false;
}

export function dedupeSortNews(items: NewsItem[]): NewsItem[] {
  const ranked = [...items]
    .filter((i) => i.title?.trim() && !isJobPostingNews(i))
    .sort((a, b) =>
      (b.date ?? '').localeCompare(a.date ?? '')
      || Number(Boolean(b.snippet?.trim())) - Number(Boolean(a.snippet?.trim())));
  const seenUrls = new Set<string>(); const seenTitles = new Set<string>();
  const out: NewsItem[] = [];
  for (const i of ranked) {
    const urlKey = normalizeNewsUrl(i.url);
    const titleKey = normalizeNewsTitle(i.title);
    const duplicate = (urlKey && seenUrls.has(urlKey)) || (titleKey && seenTitles.has(titleKey))
      || out.some((kept) => sameNewsStory(kept, i));
    // Register dropped copies too: A=B by title and B=C by link means
    // all three are one story, even though A and C share neither key.
    if (urlKey) seenUrls.add(urlKey);
    if (titleKey) seenTitles.add(titleKey);
    if (duplicate) continue;
    out.push(i);
  }
  return out;
}

export function partnershipIdeas(keywords: string[], competitors: string[]): string[] {
  const t = keywords[0] || 'your market';
  const ideas = [
    `Communities and newsletters about ${t}: offer a free useful resource, ask for a mention.`,
    `Tools your customers already use alongside ${t}: propose a simple integration or joint webinar.`,
    `Universities and training providers teaching ${t}: offer a guest session or student pilot.`,
    `Agencies serving your audience: white-label or referral arrangement with clear terms.`,
  ];
  if (competitors.length) ideas.push(`Watch ${competitors.slice(0, 3).join(', ')}: when they launch or raise prices, unhappy users look for alternatives — be ready with a switch guide.`);
  return ideas;
}

/** How many items dedupeSortNews hides (duplicates + job listings). */
export function hiddenNewsCount(items: NewsItem[]): number {
  return Math.max(0, items.length - dedupeSortNews(items).length);
}
