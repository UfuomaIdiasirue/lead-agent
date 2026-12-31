import { stripMarkdown } from './markdown';

/**
 * Lead Agent S1 discovery core — pure, testable, no network, no AI.
 * Plain-words goal -> template query plan -> candidates -> transparent
 * rubric score (PHASE1_PLAN §3.5) + classification + dedup keys.
 * A lead is only ever created from a candidate with quoted evidence.
 */

export type SourceKey =
  | 'hn_algolia' | 'github' | 'devto' | 'stack_exchange' | 'bluesky' | 'remote_ok'
  | 'lemmy' | 'mastodon' | 'arbeitnow' | 'jobicy' | 'remotive'
  | 'weworkremotely' | 'gitlab' | 'devhunt';

export interface SourceInfo {
  key: SourceKey; label: string; note: string;
  status: 'live'; terms: string;
}

/** Live sources: official public APIs/RSS, no login, CORS-verified 23 Dec 2026. */
export const SOURCES: SourceInfo[] = [
  { key: 'hn_algolia', label: 'Hacker News', note: 'Ask HN, launches, hiring posts', status: 'live', terms: 'Algolia HN API; paced + cached, max 2 queries/run' },
  { key: 'github', label: 'GitHub issues', note: 'Public issues asking for tools/help', status: 'live', terms: 'Unauthenticated API, max 2 queries/run' },
  { key: 'devto', label: 'Dev.to', note: 'Developer articles by tag', status: 'live', terms: 'Public API by tag' },
  { key: 'stack_exchange', label: 'Stack Overflow', note: 'Developers describing problems', status: 'live', terms: 'Public API, attribution via link back' },
  { key: 'bluesky', label: 'Bluesky', note: 'Public posts by keyword', status: 'live', terms: 'Public app-view API, no login' },
  { key: 'remote_ok', label: 'Remote OK', note: 'Companies hiring remotely', status: 'live', terms: 'Public API; source named, leads link back' },
  { key: 'lemmy', label: 'Lemmy', note: 'Public Lemmy posts (lemmy.world)', status: 'live', terms: 'Public instance API, no login' },
  { key: 'mastodon', label: 'Mastodon', note: 'Public hashtag posts (mastodon.social)', status: 'live', terms: 'Public timeline API, no login' },
  { key: 'arbeitnow', label: 'Arbeitnow', note: 'Job board — companies hiring', status: 'live', terms: 'Public job-board API' },
  { key: 'jobicy', label: 'Jobicy', note: 'Remote jobs — companies hiring', status: 'live', terms: 'Public API; attribution via link back' },
  { key: 'remotive', label: 'Remotive', note: 'Remote jobs by search', status: 'live', terms: 'Public API; attribution via link back' },
  { key: 'weworkremotely', label: 'We Work Remotely', note: 'Remote jobs RSS', status: 'live', terms: 'Public RSS feed' },
  { key: 'gitlab', label: 'GitLab projects', note: 'Public projects by keyword', status: 'live', terms: 'Public API, no login' },
  { key: 'devhunt', label: 'DevHunt tools', note: 'Developer tools launching/listed on DevHunt (partners, competitors, launch intel)', status: 'live', terms: 'Public tools sitemap only (CORS-open, robots-allowed); no API/RSS exists and /api/ is disallowed — never scrape tool pages' },
];

/** Registry: not live in browser yet — honest reason + exact next step. */
export const PLANNED_SOURCES: { label: string; status: 'key-needed' | 'planned' | 'blocked'; note: string }[] = [
  { label: 'Reddit', status: 'key-needed', note: 'Needs Reddit approval first. Public posts only.' },
  { label: 'Craigslist', status: 'blocked', note: 'Craigslist blocks automated access, so we do not use it.' },
  { label: 'Brave Search API', status: 'key-needed', note: 'Wider web search. Needs one-time setup in Settings, Advanced setup.' },
  { label: 'Exa API', status: 'key-needed', note: 'Wider web search. Needs one-time setup in Settings, Advanced setup.' },
  { label: 'Exa MCP', status: 'key-needed', note: 'Wider web search, free small limit. Setup in Settings can raise the limit.' },
  { label: 'Tavily', status: 'key-needed', note: 'Needs one-time setup.' },
  { label: 'Product Hunt', status: 'key-needed', note: 'Needs one-time setup.' },
  { label: 'Himalayas', status: 'planned', note: 'Coming soon.' },
  { label: 'YC directory', status: 'planned', note: 'No public API/CORS. Next: server-side fetch respecting robots/terms, or manual import.' },
  { label: 'Indie Hackers', status: 'planned', note: 'Coming soon — manual for now.' },
  { label: 'YouTube', status: 'key-needed', note: 'Needs one-time setup.' },
  { label: 'TED (EU tenders)', status: 'planned', note: 'Coming soon. Deadlines will show proof per notice.' },
  { label: 'UK Contracts Finder', status: 'planned', note: 'Coming soon.' },
  { label: 'SAM.gov (US tenders)', status: 'key-needed', note: 'Needs one-time setup.' },
  { label: 'UNGM (UN tenders)', status: 'planned', note: 'Coming soon.' },
  { label: 'University / school directories', status: 'planned', note: 'Use wider web search today, plus checked entries under Investors and more.' },
  { label: 'G2 reviews', status: 'blocked', note: 'G2 blocks automated access. We search public complaints elsewhere instead.' },
  { label: 'Capterra reviews', status: 'blocked', note: 'Capterra restricts automated access. We search public complaints elsewhere instead.' },
  { label: 'Trustpilot reviews', status: 'key-needed', note: 'Needs Trustpilot permission first.' },
  { label: 'Product Hunt reviews/comments', status: 'key-needed', note: 'Needs one-time setup.' },
  { label: 'Software Advice / GetApp / SourceForge / AlternativeTo / SaaSHub reviews', status: 'planned', note: 'Searched through public pages only.' },
  { label: 'Meta Ad Library / Google Ads Transparency / TikTok Creative Center', status: 'planned', note: 'Website ads via public indexed pages (site: queries in Ads and newspapers). No logged-in scraping.' },
  { label: 'Newspapers, campus newspapers, student unions', status: 'planned', note: 'Searched by place name, with link and date when available.' },
  { label: 'Gumtree / Jiji classifieds', status: 'planned', note: 'Classified ads via public indexed pages only, respecting site terms. Craigslist stays blocked.' },
  { label: 'BetaList', status: 'planned', note: 'Manual launch. Checklist on Growth targets.' },
  { label: 'Uneed', status: 'planned', note: 'Manual launch. Checklist on Growth targets.' },
  { label: 'Fazier', status: 'planned', note: 'Manual launch. Checklist on Growth targets.' },
  { label: 'Scholarship portals (Chevening, Fulbright, DAAD, Campus France, MEXT, Erasmus Mundus)', status: 'planned', note: 'Checked official entries under Investors and more. Always verify on the official page. Never pay an agent to apply.' },
  { label: 'Embassy grant pages (US, UK, EU, Germany, France, Japan)', status: 'planned', note: 'Embassy grants mode + Opportunity Radar Embassy grants tab with checked official entries (small grants, public diplomacy, self-help funds). Calls open/close by cycle — verify on the embassy page.' },
  { label: 'Partner / distributor / reseller programmes', status: 'planned', note: 'Searches public partner pages. Approach only through public contact routes.' },
  { label: 'Data marketplaces (Datarade, AWS Data Exchange, Snowflake, Databricks)', status: 'planned', note: 'Sell/buy data mode for legal, licensed, non-personal datasets only. No personal-data trading, no scraped contact lists. Check marketplace seller rules, licence and privacy law before listing or buying.' },
  { label: 'Student research / survey help', status: 'planned', note: 'Ethical only: tutoring, survey/questionnaire design, finding respondents/participants, data-collection help. Never write assignments, theses or exams for students (academic dishonesty) — label offers accordingly.' },
  { label: 'University ad boards / notice boards', status: 'planned', note: 'University boards mode searches public notice-board, student-union and campus-media pages. Post only with permission and follow campus rules; expiry dates apply.' },
  { label: 'Common Crawl', status: 'planned', note: 'Index is URL lookup, not keyword search; slow. Not a lead source for now.' },
];

export interface Candidate {
  sourceKey: SourceKey;
  /** Display name for the lead (person, repo, company — as publicly shown). */
  name: string;
  kind: 'organisation' | 'person' | 'opportunity';
  title: string;
  /** Short quoted evidence from the source itself (<= ~300 chars). */
  quote: string;
  url: string;
  publishedAt: string | null; // ISO or null = date unknown, never invented
  author?: string | null;
  location?: string | null;
  raw?: Record<string, unknown>;
}

export type RecencyWindow = 'any' | '30d' | '90d' | '12mo';
export const RECENCY_OPTIONS: { value: RecencyWindow; label: string }[] = [
  { value: 'any', label: 'Any date — newer first (old labelled)' },
  { value: '30d', label: 'Last 30 days only' },
  { value: '90d', label: 'Last 90 days only' },
  { value: '12mo', label: 'Last 12 months only' },
];
/** Cutoff for an explicit window; 'any' = no hard exclusion (default). */
export function recencyCutoff(window: RecencyWindow | undefined, now = new Date()): Date | null {
  const days = window === '30d' ? 30 : window === '90d' ? 90 : window === '12mo' ? 365 : null;
  return days === null ? null : new Date(now.getTime() - days * 86_400_000);
}
export function evidenceAgeDays(publishedAt: string | null, now = new Date()): number | null {
  if (!publishedAt) return null;
  const t = new Date(publishedAt).getTime();
  return Number.isNaN(t) ? null : Math.max(0, Math.round((now.getTime() - t) / 86_400_000));
}
/** Prominent date label; old evidence keeps its year, unknown stays unknown. */
export function dateLabel(publishedAt: string | null, now = new Date()): string {
  const days = evidenceAgeDays(publishedAt, now);
  if (days === null || !publishedAt) return 'Date unknown';
  const d = new Date(publishedAt);
  // A date far in the future is a source error, not freshness — say so.
  if (d.getTime() - now.getTime() > 2 * 86_400_000) {
    return `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · future date — check source`;
  }
  const when = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  if (days <= 30) return `${when} · ${days}d ago · recent`;
  if (days <= 365) return `${when} · ${Math.round(days / 30)}mo ago`;
  return `${when} · OLD (${d.getFullYear()}) — lower priority`;
}

export interface SearchPlan {
  keywords: string[];
  queries: string[];
  sources: SourceKey[];
  geography: string;
  mode: string;
  generatedAt: string;
  /** Plain-language problems with the goal, shown before running. */
  warnings: string[];
  /** True when there is no topic to search for (e.g. "get users in usa"). */
  tooVague: boolean;
  /** S4 saved-search meta stored inside plan JSON (name + paused). */
  saved?: { name?: string; paused?: boolean };
  /** Date window; default 'any' = newer ranked first, old kept + labelled. */
  recency?: RecencyWindow;
}

const GEO_ALIASES: [RegExp, string][] = [
  [/\b(usa|u\.s\.a\.|united states|america)\b/i, 'United States'],
  [/\b(uk|u\.k\.|united kingdom|britain|england)\b/i, 'United Kingdom'],
  [/\bnigeria(n)?\b/i, 'Nigeria'],
  [/\bghana\b/i, 'Ghana'],
  [/\bkenya\b/i, 'Kenya'],
  [/\bcanada\b/i, 'Canada'],
  [/\baustralia\b/i, 'Australia'],
  [/\bindia\b/i, 'India'],
  [/\beurope(an)?\b/i, 'Europe'],
  [/\bafrica(n)?\b/i, 'Africa'],
  [/\bremote\b/i, 'Remote'],
];

export function extractGeography(goal: string): string {
  for (const [re, name] of GEO_ALIASES) if (re.test(goal)) return name;
  return '';
}

const STOPWORDS = new Set(
  ('a an the and or of to in for on with who whom that this these those i we you they he she it ' +
    'looking look find finding search searching want wants need needs needed help asking ask ' +
    'companies company people businesses business startups startup teams team users customers ' +
    'clients partners sellers suppliers using use used get getting make making build building ' +
    'tool tools software platform service services solution solutions app apps product products ' +
    'remote online digital new best good great small large developers developer managers manager founders founder owners owner iin pls please usa america nigeria ghana kenya canada australia india europe africa').split(' '),
);

/** Extract meaningful keywords from the goal + business keywords. */
export function extractKeywords(goal: string, businessKeywords: string[] = []): string[] {
  const fromGoal = goal
    .replace(/site:\S+/gi, ' ')
    .replace(/\b(OR|AND)\b/g, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9+#.\-\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => (w.length >= 3 || ['ai', 'ml', 'hr', 'ux', 'ui', 'ngo', 'oss'].includes(w)) && !STOPWORDS.has(w));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of [...fromGoal.slice(0, 3), ...businessKeywords.map((k) => k.toLowerCase().trim()), ...fromGoal.slice(3)]) { // goal first: explicit topic beats business keywords
    // Dedupe by stem so "managers managing management" spends one slot.
    const key = w.split(/\s+/).map(stemWord).join(' ');
    if (w && !seen.has(key)) {
      seen.add(key);
      out.push(w);
    }
    if (out.length >= 6) break;
  }
  return out;
}

const INTENT_BY_MODE: Record<string, string[]> = {
  customers: ['looking for', 'recommend', 'alternative to'],
  users: ['looking for', 'how do you', 'recommend'],
  sellers: ['hiring', 'looking for supplier', 'partner'],
  partners: ['partner', 'integration', 'looking for'],
  conversations: ['looking for', 'need help', 'recommend'],
  emerging: ['launching', 'new', 'announcing'],
  grants: ['grant', 'funding', 'deadline'],
  universities: ['university grant', 'campus pilot', 'student wellbeing programme'],
  communities: ['community', 'forum', 'looking for'],
  grant_givers: ['grant programme', 'funding call', 'applications open'],
  bids_tenders: ['tender', 'request for proposals', 'bid deadline'],
  campus_customers: ['students looking for', 'campus', 'university pilot'],
  competitor_reviews: ['unhappy with', 'switching from', 'alternative to', 'bad review', 'frustrated with'],
  scholarships: ['scholarship applications open', 'fellowship deadline', 'fully funded scholarship'],
  partnerships: ['looking for partners', 'distributor wanted', 'reseller programme', 'channel partner'],
  data_market: ['looking to buy dataset', 'data marketplace', 'license data', 'sell dataset'],
  student_research: ['need help with survey', 'questionnaire respondents', 'research participants wanted', 'tutoring help'],
  university_boards: ['university notice board', 'student union notice', 'campus advertisement'],
  embassy_grants: ['embassy small grants', 'embassy call for proposals', 'public diplomacy grants'],
  jobs: ['hiring remote', 'job opening apply', 'careers apply now', 'vacancy remote'],
  podcasts: ['podcast looking for guests', 'podcast interview guest', 'be a guest podcast'],
  creators: ['creator brand partnership', 'influencer sponsorship', 'UGC creator wanted'],
  local: ['local business', 'near me', 'small business owner'],
  events: ['webinar speakers wanted', 'conference call for speakers', 'event sponsor'],
  trending: ['site:tiktok.com trending', 'viral video sound', 'trending topic today'],
  credits: ['startup credits apply', 'free credits program', 'cloud credits eligibility'],
  freelance: ['site:upwork.com hiring', 'site:fiverr.com', 'site:contra.com opportunity', 'site:toptal.com job', 'site:freelancer.com project'],
  investors: ['investor funding startups', 'venture capital accelerator applications', 'angel investor pitch'],
  ngos: ['NGO charity foundation', 'nonprofit organisation partner', 'community organisation'],
  ngo_grants: ['NGO grant call for proposals', 'funding applications open deadline', 'small grants civil society'],
  ngo_donors: ['foundation donor funding NGOs', 'grant programme funders', 'corporate giving programme'],
  ngo_volunteers: ['looking to volunteer', 'volunteer wanted charity', 'volunteering opportunities'],
  ngo_partnerships: ['partnering with NGOs', 'corporate social responsibility partner', 'NGO partnership programme'],
  signals: ['company hiring new team', 'startup raised funding announced', 'launches new website', 'unhappy switching alternative bad review'],
};

/** Search everywhere: one public-indexed query per place people actually
 *  are — companies/startups, social, universities, countries/embassies,
 *  directories, job/company pages. Public pages only; never logged-in
 *  scraping. These run through the wider web search (Exa/Brave/Google
 *  index), so Facebook/Reddit/X results are public indexed posts. */
export function everywhereQueries(core: string, mode: string, geo = '', year = new Date().getFullYear()): string[] {
  const where = geo ? ` ${geo}` : '';
  const grantish = ['grants', 'grant_givers', 'credits', 'ngo_grants', 'embassy_grants', 'scholarships', 'bids_tenders'].includes(mode);
  const ask = grantish ? 'grant OR funding OR scholarship OR tender OR credits apply deadline eligibility'
    : '"looking for" OR recommend OR "we need" OR "no system" OR unhappy OR switching OR "alternative to"';
  return [
    `(site:wellfound.com OR site:ycombinator.com/companies OR site:fortune.com OR site:crunchbase.com OR site:f6s.com OR site:openvc.app OR site:vc4a.com) ${core} ${ask}${where}`,
    `(site:reddit.com OR site:x.com OR site:facebook.com OR site:linkedin.com/posts OR site:quora.com) ${core} ${ask}${where}`,
    `(site:instagram.com OR site:tiktok.com OR site:youtube.com OR site:threads.net OR site:bsky.app OR site:mastodon.social) ${core} ${ask}`,
    `(site:.edu OR site:.ac.uk OR site:.edu.ng OR site:.ac.za OR site:.edu.au) university ${core} research OR programme OR students${where}`,
    `embassy OR consulate ${core} ${grantish ? 'small grants call for proposals' : 'programme partnership'}${where} ${year}`,
    `(site:.gov OR site:.gov.ng OR site:europa.eu OR site:un.org OR site:worldbank.org OR site:afdb.org) ${core} ${grantish ? 'grant funding call deadline' : 'programme tender partnership'}${where}`,
    `(site:clutch.co OR site:producthunt.com OR site:indiehackers.com OR site:opencorporates.com OR site:linkedin.com/company) ${core} ${ask}${where}`,
    `(site:boards.greenhouse.io OR site:jobs.lever.co OR site:jobs.ashbyhq.com OR site:apply.workable.com OR site:indeed.com OR site:linkedin.com/jobs) ${core} hiring${where}`,
    `${core} ${ask}${where} ${year} -blog -guide -"top 10"`,
  ];
}

/** Template query planner (plan §3.2). Visible + editable in the UI.
 *  Queries are ordered best-first — exact phrase, intent, geography,
 *  current year, then broader recall — because every source only runs
 *  the first few (browser sources 2, server sources 3). */
export function planQueries(input: {
  goal: string;
  mode: string;
  businessKeywords?: string[];
  geography?: string;
  sources?: SourceKey[];
  recency?: RecencyWindow;
  now?: Date;
}): SearchPlan {
  const keywords = extractKeywords(input.goal, input.businessKeywords ?? []);
  const core = keywords.slice(0, 3).join(' ');
  const intents = INTENT_BY_MODE[input.mode] ?? INTENT_BY_MODE.customers;
  const geo = (input.geography ?? '').trim() || extractGeography(input.goal);
  const warnings: string[] = [];
  const tooVague = keywords.length === 0;
  if (tooVague) {
    warnings.push(
      'This goal has a place but no topic — Lead Agent does not know what you sell or who should care. ' +
      'Add your product/problem, e.g. "HR managers in USA asking for staff wellbeing tools" or ' +
      '"developers in USA asking for MCP agent security tools". Or add business keywords first ' +
      '(Settings → Add business → Draft from website).',
    );
  } else if (keywords.length === 1 && !(input.businessKeywords?.length)) {
    warnings.push(
      `Only one topic word found ("${keywords[0]}") — results may be broad. ` +
      'Adding the problem/audience or business keywords will sharpen them.',
    );
  }
  if (geo && !(input.geography ?? '').trim()) {
    warnings.push(`Geography read from your goal: ${geo}.`);
  }
  const grantFamily = ['grants', 'grant_givers', 'credits', 'ngo_grants', 'bids_tenders', 'embassy_grants', 'scholarships'].includes(input.mode);
  const exactGoal = /site:|\bOR\b|"/.test(input.goal) ? input.goal.trim().slice(0, 200) : '';
  const year = (input.now ?? new Date()).getFullYear();
  const everywhere = !grantFamily ? [] : input.mode === 'bids_tenders' ? [
    `${core} tender OR "request for proposals" OR "invitation to bid" deadline ${year}${geo ? ` ${geo}` : ''}`,
    `(site:ungm.org OR site:worldbank.org OR site:afdb.org OR site:ted.europa.eu OR site:sam.gov) tender ${core} bid deadline`,
    `(site:reliefweb.int OR site:devex.com OR site:developmentaid.org) tender procurement ${core} deadline`,
    `${core} government procurement bid services official notice eligible countries`,
    `company "request for proposals" ${core} services vendor deadline`,
  ] : [
    `${core} ${input.mode === 'credits' ? 'credits apply eligibility official programme' : 'grant applications open eligibility deadline official'} ${year}${geo ? ` ${geo}` : ''} -expired -closed -blog`,
    `(site:fundsforngos.org OR site:devex.com OR site:reliefweb.int OR site:grantwatch.com OR site:f6s.com) ${core} grant deadline eligible countries`,
    `${core} grant eligibility countries individual company NGO organisations apply official page`,
    `university research grant fellowship ${core} call for proposals deadline`,
    `(site:x.com OR site:facebook.com OR site:reddit.com OR site:linkedin.com/posts) ${core} grant OR credits OR funding apply`,
    `embassy small grants ${core} call for proposals eligible countries ${year}`,
    `(site:startupscredits.com OR site:creditforstartups.com) "for startups" OR "for open source" ${core} credits grant apply eligibility`,
  ];
  // Exact phrase first: quote the first two topic words (a multi-word
  // business keyword is already a phrase), keep the third as a loose term.
  const phraseQuery = keywords.length >= 3
    ? `"${keywords.slice(0, 2).join(' ')}" ${keywords[2]}`
    : keywords.length === 2
      ? `"${keywords.join(' ')}"`
      : core;
  const salesQueries = ['customers', 'conversations', 'campus_customers', 'local', 'users'].includes(input.mode) ? [
    `"looking for" OR "recommendations for" OR "can anyone recommend" ${core}${geo ? ` ${geo}` : ''} -blog -guide -"top 10" -"our platform"`,
    `"we need" OR "i need" OR "our team needs" ${core} help OR provider OR vendor OR tool${geo ? ` ${geo}` : ''}`,
    `${core} "no system" OR "don't have" OR "doing it manually" OR spreadsheet OR "nothing in place"`,
    `${core} unhappy OR frustrated OR "bad experience" "looking for" OR alternative OR better OR switching`,
    `(site:reddit.com OR site:x.com OR site:facebook.com OR site:quora.com OR site:linkedin.com/posts) ${core} "looking for" OR recommend OR "any advice" OR unhappy`,
    `${core} "request for proposals" OR procurement OR "vendor selection" OR "request a quote"${geo ? ` ${geo}` : ''}`,
    `${core} struggling OR burnout OR overload OR turnover hiring OR expanding OR "new head" OR "return to office"${geo ? ` ${geo}` : ''}`,
  ] : input.mode === 'competitor_reviews' ? [
    `${core} unhappy OR frustrated OR "bad experience" "looking for" OR alternative OR better -site:g2.com -site:capterra.com -site:trustpilot.com`,
    `(site:reddit.com OR site:news.ycombinator.com OR site:linkedin.com/posts OR site:x.com) ${core} unhappy OR switching OR alternative recommend`,
    `"unhappy with" OR "frustrated with" OR "cancelled" ${core} recommendations OR better`,
    `${core} complaint cancel switching "what do you use"`,
  ] : null;
  const baseQueries = grantFamily ? everywhere : salesQueries ?? (['jobs','freelance'].includes(input.mode) ? [
    `${core} hiring remote apply now salary${geo ? ` ${geo}` : ' Nigeria OR worldwide OR remote'} ${year} -course -blog`,
    `(site:boards.greenhouse.io OR site:jobs.lever.co OR site:jobs.ashbyhq.com OR site:apply.workable.com OR site:wellfound.com/jobs OR site:ycombinator.com/jobs) ${core} apply`,
    `${core} vacancy OR "job opening" remote contract apply deadline${geo ? ` ${geo}` : ''}`,
    `(site:linkedin.com/jobs OR site:indeed.com OR site:remoteok.com OR site:weworkremotely.com) ${core} hiring apply`,
  ] : [
    phraseQuery,
    `${intents[0]} ${core}`,
    ...(geo ? [`${core} ${geo}`] : [`${intents[1] ?? intents[0]} ${core}`]),
    `${core} ${year}`,
    ...intents.slice(1).map((i) => `${i} ${core}`),
    core,
    ...(keywords.length > 3 ? [keywords.slice(0, 4).join(' ')] : []),
  ]);
  // Every search also searches everywhere: Wellfound/YC/Fortune 500,
  // Reddit/X/Facebook/all social, universities, countries/embassies,
  // directories and company/job pages (public indexed pages only).
  const everywhereAll = everywhereQueries(core, input.mode, geo, year);
  const salesMode = ['customers','conversations','competitor_reviews','campus_customers','local','users','sellers','data_market'].includes(input.mode);
  const queries = tooVague ? [] : salesMode ? [
    ...(exactGoal ? [exactGoal] : []),
    ...baseQueries,
    ...everywhereAll,
  ] : [
    ...(exactGoal ? [exactGoal] : []),
    ...baseQueries.slice(0, grantFamily ? 7 : 4),
    ...everywhereAll,
    ...baseQueries.slice(grantFamily ? 7 : 4),
  ]
    .map((q) => q.trim())
    .filter((q, i, arr) => q.length > 0 && arr.indexOf(q) === i)
    .slice(0, 16);
  return {
    keywords,
    queries,
    sources: input.sources?.length ? input.sources : SOURCES.filter((s) => s.key !== 'devhunt').map((s) => s.key),
    geography: geo,
    mode: input.mode,
    generatedAt: new Date().toISOString(),
    warnings,
    tooVague,
    recency: input.recency ?? 'any',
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
  const clean = stripMarkdown(stripHtml(text)).replace(/\s*\n\s*/g, ' ');
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`;
}

/** Normalise a URL for dedup: strip tracking params, www, trailing slash. */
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

/** One lead per evidence URL per workspace (re-runs merge, never duplicate). */
export function dedupKeyFor(candidate: Candidate): string {
  return `url:${normalizeUrl(candidate.url)}`;
}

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

const TITLE_STOPWORDS = new Set(('a an the and or of to in for on with at by from is are was were be been this that it its as '
  // Source/boilerplate words: the same call listed by FundsforNGOs and by
  // UNDP is one opportunity, not two.
  + 'fundsforngos fundsforcompanies undp unicef unesco unwomen grant grants funding opportunity opportunities '
  + 'call applications application apply deadline programme program project projects initiative support').split(' '));
const TITLE_ALIASES: Record<string, string> = { women: 'woman', men: 'man', children: 'child', girls: 'girl', boys: 'boy', african: 'africa', nigerian: 'nigeria', kenyan: 'kenya', ghanaian: 'ghana', european: 'europe', american: 'america' };

export function titleFingerprint(title: string): Set<string> {
  return new Set(tokenize(title)
    .map((w) => TITLE_ALIASES[w] ?? w)
    .map(stemWord)
    .filter((w) => w.length > 2 && !TITLE_STOPWORDS.has(w) && !/^20\d\d$/.test(w)));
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
  if (Math.min(fa.size, fb.size) <= 3) return sim === 1 && sameHost && quoteSim >= 0.5;
  if (sim >= 0.9 && (sameHost || quoteSim >= 0.5)) return true;
  // Syndicated variants: one title's meaningful words almost all appear in
  // the other (extra source/org words aside), e.g. Women in STEM calls
  // listed by both FundsforNGOs and UNDP.
  let inter = 0;
  for (const x of fa) if (fb.has(x)) inter += 1;
  const containment = inter / Math.min(fa.size, fb.size);
  return containment >= 0.85 && sim >= 0.55 && (quoteSim >= 0.25 || containment >= 0.95);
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
/** Tender/RFP/procurement wording (a lone "procurement manager" is a role, not a tender). */
export const TENDER_RE = /\b(tenders?|request for proposals?|rfp|invitation to bid|bid deadline|submit (a |your )?bid|procurement (notice|process|opportunit\w+|portal|deadline|tender)|public procurement)\b/i;
export function isTenderText(text: string): boolean { return TENDER_RE.test(text); }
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
    || /\b(any recommendations|can anyone recommend|what do you use|who can help|vendor selection|request a quote|looking to buy|need a vendor|need a provider|recommendations please)\b/.test(text);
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
  const tender = isTenderText(text);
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
  else if (wantsNow && !tender) { signal = 'wants_now'; adjustment += 26; reasons.push('Potential customer: they say they want / are looking for this now'); }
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
  if (tender && mode !== 'bids_tenders') {
    // Kept so it can be routed to Grants as a tender — never a sales lead.
    signal = 'tender'; adjustment = Math.min(adjustment, -10);
    reasons.push('Tender or RFP — belongs in Grants, not Sales');
  }
  const buyerSignal = ['wants_now', 'unhappy_switch', 'no_system', 'pain_trigger'].includes(signal);
  const gated = BUYER_MODES.includes(mode);
  const oppMode = ['grants','grant_givers','ngo_grants','embassy_grants','scholarships','credits','bids_tenders','jobs','freelance','signals','trending'].includes(mode);
  const hardSkip = !oppMode && (['vendor','content','aggregator','already_has'].includes(signal) || reportedNeed && signal==='wants_now');
  const reject = signal === 'tender' ? false : hardSkip || (gated && !buyerSignal);
  const label = signal === 'tender' ? 'Tender — goes to Grants, not Sales'
    : signal === 'wants_now' ? 'Wants this now'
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
  if (isTenderText(text) && mode !== 'bids_tenders'
    && ['grants','grant_givers','ngo_grants','embassy_grants','scholarships','credits'].includes(mode)) {
    if (/\b(deadline passed|closed|expired|awarded to|no longer accepting)\b/.test(text))
      return { reject: true, label: 'Tender closed — skip', reasons: ['Skip: tender closed / deadline passed'] };
    return { reject: false, label: 'Tender you can bid for', reasons: ['Tender/RFP words in proof — routed to Grants'] };
  }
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

export interface ScoreBreakdown {
  relevance: number; intent: number; problem: number; recency: number;
  geography: number; authority: number; purchasing: number;
  total: number; reasons: string[];
  /** Surfaced only because strong matches were scarce; labelled in UI. */
  weak?: boolean;
}

/** Transparent rubric (plan §3.5): 25/25/15/15/10/5/5 = 100. Rules only.
 *  Relevance is title-weighted with exact-phrase bonus + stemmed matching;
 *  recency uses finer buckets and unknown/future dates rank below
 *  dated-fresh results (mirrored on the server — keep in sync). */
export function scoreCandidate(
  candidate: Candidate,
  plan: SearchPlan,
  now: Date = new Date(),
): ScoreBreakdown {
  const text = `${candidate.title} ${candidate.quote}`.toLowerCase();
  const stems = stemSet(text);
  const reasons: string[] = [];

  const rel = relevancePoints(candidate.title, candidate.quote, plan.keywords);
  if (rel.matched.length) {
    reasons.push(
      `Relevance +${rel.points}: matches ${rel.matched.join(', ')}` +
      (rel.titleMatched.length ? ` (in title: ${rel.titleMatched.join(', ')})` : ' (in text only)'),
    );
  }

  let intent = 0;
  if (signalHits(text, stems, INTENT_STRONG).length) intent = 25;
  else if (signalHits(text, stems, INTENT_MEDIUM).length) intent = 14;
  else if (candidate.sourceKey === 'remote_ok') intent = 8; // hiring = potential, labelled
  if (intent) reasons.push(`Intent +${intent}: ${intent === 25 ? 'explicit request language' : intent === 14 ? 'problem/help language' : 'hiring signal'}`);

  const pains = signalHits(text, stems, PAIN_WORDS);
  const problem = Math.min(15, pains.length * 5);
  if (problem) reasons.push(`Problem +${problem}: ${pains.slice(0, 3).join(', ')}`);

  const recency = recencyPoints(candidate.publishedAt, now);
  if (isFutureDate(candidate.publishedAt, now)) {
    reasons.push(`Recency +${recency}: future date — treated as unknown, check the source`);
  } else if (candidate.publishedAt) {
    const days = (now.getTime() - new Date(candidate.publishedAt).getTime()) / 86_400_000;
    reasons.push(`Recency +${recency}: published ${dateLabel(candidate.publishedAt, now)}${days > 365 ? ' — old results rank below newer ones' : ''}`);
  } else {
    reasons.push(`Recency +${recency}: date unknown — ranks below dated fresh results`);
  }

  let geography = 5; // unknown = neutral
  if (plan.geography) {
    geography = geographyMatches(plan.geography, `${candidate.location ?? ''} ${text}`) ? 10 : 2;
    reasons.push(`Geography +${geography}: target ${plan.geography}`);
  }

  const authority = signalHits(text, stems, AUTHORITY_WORDS).length ? 5 : 0;
  if (authority) reasons.push('Authority +5: decision-role words in public text');
  const purchasing = signalHits(text, stems, PURCHASE_WORDS).length ? 5 : 0;
  if (purchasing) reasons.push('Purchasing +5: budget/hiring/vendor signal');

  const buyer = buyerQuality(candidate, plan.mode);
  reasons.push(...buyer.reasons);
  let total = Math.max(0, Math.min(100,
    rel.points + intent + problem + recency + geography + authority + purchasing + buyer.adjustment));
  // Sales gate: Hot-range scores need real intent evidence. Tenders and
  // off-topic finds (crypto/recipe apps for a wellbeing search) stay low.
  if (buyer.signal === 'tender') total = Math.min(total, 35);
  const topicWords = plan.keywords.join(' ').toLowerCase();
  if (/\b(crypto|bitcoin|ethereum|nft|token sale|recipe app|cooking app|meal planner|food recipes?)\b/.test(text)
    && !/\b(crypto|bitcoin|recipe|cooking|food|meal)\b/.test(topicWords)) {
    total = Math.min(total, 35);
    reasons.push('Looks off-topic for this search — kept low');
  }
  if (BUYER_MODES.includes(plan.mode) && !buyer.buyerSignal) total = Math.min(total, 69);
  return {
    relevance: rel.points, intent, problem, recency, geography,
    authority, purchasing, total, reasons,
  };
}

export type Classification =
  | 'active_buyer' | 'high_intent' | 'potential' | 'future' | 'user'
  | 'decision_maker' | 'influencer' | 'seller' | 'partner'
  | 'grant' | 'investor' | 'job' | 'news';

export function classify(candidate: Candidate, score: ScoreBreakdown, mode: string): Classification {
  if (isTenderText(`${candidate.title} ${candidate.quote}`)) return 'grant';
  if (['grants','grant_givers','bids_tenders','scholarships','embassy_grants','credits','ngo_grants'].includes(mode)) return 'grant';
  if (['investors','accelerators'].includes(mode)) return 'investor';
  if (['jobs','freelance'].includes(mode)) return 'job';
  if (['signals','emerging','trending'].includes(mode)) return 'news';
  if (['partners','partnerships','universities','communities','ngos','ngo_donors','ngo_partnerships'].includes(mode)) return 'partner';
  if (mode === 'sellers' || mode === 'data_market') return 'seller';
  if (candidate.sourceKey === 'remote_ok') return 'potential';
  if (mode === 'competitor_reviews') return score.intent >= 14 ? 'active_buyer' : 'high_intent';
  if (score.intent >= 25) return 'active_buyer';
  if (score.intent >= 14) return 'high_intent';
  if (score.authority > 0) return 'decision_maker';
  if (score.total >= 45) return 'potential';
  return 'future';
}

export function signalType(candidate: Candidate, score: ScoreBreakdown): string {
  if (candidate.sourceKey === 'remote_ok') return 'hiring';
  if (/unhappy|switching from|alternative to|frustrated|bad review|hate|terrible|awful/i.test(`${candidate.title} ${candidate.quote}`)) return 'competitor_complaint';
  if (score.intent >= 25) return 'request';
  if (score.intent >= 14) return 'complaint';
  return 'mention';
}

/** In-memory dedup + relevance floor. No evidence quote = discarded.
 *  Default ('any'): old evidence is KEPT but ranks below newer evidence
 *  (recency-weighted sort) and is labelled with its year. A hard date
 *  cutoff applies only when the user explicitly picks 30d/90d/12mo. */
export const GRANT_SIGNAL = /\b(grants?|credits?|funding|fellowships?|scholarships?|eligibility|eligible|applications? open|apply now|call for proposals)\b/i;
export const isGrantMode = (mode: string) =>
  ['grants', 'grant_givers', 'bids_tenders', 'scholarships', 'embassy_grants', 'credits', 'ngo_grants'].includes(mode);

export function filterCandidatesWithStats(
  candidates: Candidate[],
  plan: SearchPlan,
  now: Date = new Date(),
): { kept: { candidate: Candidate; score: ScoreBreakdown }[]; droppedOld: number; oldKept: number; droppedJunk: number } {
  const cutoff = recencyCutoff(plan.recency, now);
  let droppedOld = 0;
  let droppedJunk = 0;
  const inWindow = candidates.filter((c) => {
    // Unknown and future dates are kept + labelled, like unknown dates.
    if (!cutoff || !c.publishedAt || isFutureDate(c.publishedAt, now)) return true;
    if (new Date(c.publishedAt).getTime() >= cutoff.getTime()) return true;
    droppedOld += 1;
    return false;
  });
  const byRank = (
    a: { candidate: Candidate; score: ScoreBreakdown },
    b: { candidate: Candidate; score: ScoreBreakdown },
  ) => {
    // Latest + most relevant first: total, then recency points, then
    // newest evidence (unknown date sinks below any dated result).
    if (b.score.total !== a.score.total) return b.score.total - a.score.total;
    if (b.score.recency !== a.score.recency) return b.score.recency - a.score.recency;
    const ta = a.candidate.publishedAt && !isFutureDate(a.candidate.publishedAt, now)
      ? new Date(a.candidate.publishedAt).getTime() : 0;
    const tb = b.candidate.publishedAt && !isFutureDate(b.candidate.publishedAt, now)
      ? new Date(b.candidate.publishedAt).getTime() : 0;
    if (tb !== ta) return tb - ta;
    return b.score.relevance - a.score.relevance;
  };
  const seen = new Map<string, { candidate: Candidate; score: ScoreBreakdown }>();
  for (const candidate of inWindow) {
    if (!candidate.url || !candidate.quote.trim() || !candidate.name.trim()) continue;
    if (isJunkCandidate(candidate.title, candidate.quote, candidate.url)) { droppedJunk += 1; continue; }
    if (buyerQuality(candidate, plan.mode).reject) continue;
    if (opportunityQuality(candidate, plan.mode).reject) continue;
    const score = scoreCandidate(candidate, plan, now);
    if (score.relevance === 0) continue;
    const text = `${candidate.title} ${candidate.quote}`.toLowerCase();
    const matched = matchedKeywords(candidate.title, candidate.quote, plan.keywords).length;
    // A real grant/credits page often never repeats the topic words
    // (e.g. Exa for Open Source) — one topic match + grant words is enough.
    const grantKeep = isGrantMode(plan.mode) && matched >= 1 && GRANT_SIGNAL.test(text);
    if (plan.keywords.length >= 3 && matched < 2 && !grantKeep) continue;
    const key = dedupKeyFor(candidate);
    const prev = seen.get(key);
    if (!prev || score.total > prev.score.total) seen.set(key, { candidate, score });
  }
  const strong = dedupeNearDuplicates([...seen.values()].sort(byRank));
  const finish = (kept: { candidate: Candidate; score: ScoreBreakdown }[]) => ({
    kept,
    droppedOld,
    droppedJunk,
    oldKept: kept.filter((k) => (evidenceAgeDays(k.candidate.publishedAt, now) ?? 0) > 365).length,
  });
  if (strong.length >= 10) return finish(strong);
  const weakSeen = new Map<string, { candidate: Candidate; score: ScoreBreakdown }>();
  for (const candidate of inWindow) {
    if (!candidate.url || !candidate.quote.trim() || !candidate.name.trim()) continue;
    const key = dedupKeyFor(candidate);
    if (seen.has(key)) continue;
    if (isJunkCandidate(candidate.title, candidate.quote, candidate.url)) continue; // already counted above if it was strong-eligible; never surface junk as weak
    if (buyerQuality(candidate, plan.mode).reject) continue;
    if (opportunityQuality(candidate, plan.mode).reject) continue; // never pad buyer searches with articles/vendors
    const score = scoreCandidate(candidate, plan, now);
    if (score.relevance === 0) continue;
    score.weak = true;
    score.reasons.push('Weak match: only part of your goal appears in this post — check before acting');
    const prev = weakSeen.get(key);
    if (!prev || score.total > prev.score.total) weakSeen.set(key, { candidate, score });
  }
  const weak = dedupeNearDuplicates(
    [...weakSeen.values()].sort(byRank)
      .filter((w) => !strong.some((s) => isNearDuplicate(s.candidate, w.candidate))),
  );
  return finish([...strong, ...weak.slice(0, Math.max(0, 20 - strong.length))]);
}

export function filterCandidates(
  candidates: Candidate[],
  plan: SearchPlan,
  now: Date = new Date(),
): { candidate: Candidate; score: ScoreBreakdown }[] {
  return filterCandidatesWithStats(candidates, plan, now).kept;
}
