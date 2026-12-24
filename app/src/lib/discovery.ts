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
  for (const w of [...businessKeywords.map((k) => k.toLowerCase().trim()), ...fromGoal]) {
    if (w && !seen.has(w)) {
      seen.add(w);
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

/** Template query planner (plan §3.2). Visible + editable in the UI. */
export function planQueries(input: {
  goal: string;
  mode: string;
  businessKeywords?: string[];
  geography?: string;
  sources?: SourceKey[];
  recency?: RecencyWindow;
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
  const grantFamily = ['grants', 'grant_givers', 'credits', 'ngo_grants'].includes(input.mode);
  const exactGoal = /site:|\bOR\b|"/.test(input.goal) ? input.goal.trim().slice(0, 200) : '';
  const everywhere = grantFamily ? [
    `${core} ${input.mode === 'credits' ? 'credits' : 'grant'} applications open eligibility deadline${geo ? ` ${geo}` : ''}`,
    `site:x.com ${core} grant OR credits OR funding apply`,
    `"for startups" OR "for open source" ${core} credits grant apply eligibility`,
    `(site:f6s.com OR site:vc4a.com OR site:openvc.app OR site:wellfound.com OR site:github.com OR site:stripe.com) ${core} grant credits funding`,
    `(site:startupscredits.com OR site:creditforstartups.com OR site:grabaicredits.com OR site:fundsforngos.org) ${core} credits grant`,
    `${core} grant eligibility countries individual company NGO apply official page`,
  ] : [];
  const queries = tooVague ? [] : [
    ...(exactGoal ? [exactGoal] : []),
    ...(grantFamily ? everywhere : [
      core,
      ...intents.map((i) => `${i} ${core}`),
      ...(geo ? [`${core} ${geo}`] : []),
      ...(keywords.length > 3 ? [keywords.slice(0, 4).join(' ')] : []),
    ]),
  ]
    .map((q) => q.trim())
    .filter((q, i, arr) => q.length > 0 && arr.indexOf(q) === i)
    .slice(0, 6);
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

const INTENT_STRONG = ['looking for', 'in search of', 'need a', 'need an', 'we need', 'i need', 'seeking', 'recommend', 'any recommendations', 'alternative to', 'switching from', 'budget for', 'willing to pay'];
const INTENT_MEDIUM = ['how do you', 'how to', 'struggling', 'frustrated', 'problem with', 'issue with', 'help with', 'advice'];
const PAIN_WORDS = ['pain', 'struggle', 'frustrat', 'manual', 'spreadsheet', 'burnout', 'overload', 'churn', 'retention', 'compliance', 'security', 'leak', 'risk', 'slow', 'expensive', 'broken'];
const AUTHORITY_WORDS = ['founder', 'ceo', 'cto', 'head of', 'hr manager', 'people ops', 'operations manager', 'director', 'owner', 'lead'];
const PURCHASE_WORDS = ['hiring', 'budget', 'procurement', 'paid', 'pricing', 'contract', 'vendor', 'rfp'];

export interface ScoreBreakdown {
  relevance: number; intent: number; problem: number; recency: number;
  geography: number; authority: number; purchasing: number;
  total: number; reasons: string[];
  /** Surfaced only because strong matches were scarce; labelled in UI. */
  weak?: boolean;
}

/** Transparent rubric (plan §3.5): 25/25/15/15/10/5/5 = 100. Rules only. */
export function scoreCandidate(
  candidate: Candidate,
  plan: SearchPlan,
  now: Date = new Date(),
): ScoreBreakdown {
  const text = `${candidate.title} ${candidate.quote}`.toLowerCase();
  const reasons: string[] = [];

  const matched = plan.keywords.filter((k) => text.includes(k.toLowerCase()));
  const relevance = plan.keywords.length
    ? Math.round((matched.length / Math.min(plan.keywords.length, 4)) * 25)
    : 0;
  const relevanceCapped = Math.min(25, relevance);
  if (matched.length) reasons.push(`Relevance +${relevanceCapped}: matches ${matched.join(', ')}`);

  let intent = 0;
  if (INTENT_STRONG.some((p) => text.includes(p))) intent = 25;
  else if (INTENT_MEDIUM.some((p) => text.includes(p))) intent = 14;
  else if (candidate.sourceKey === 'remote_ok') intent = 8; // hiring = potential, labelled
  if (intent) reasons.push(`Intent +${intent}: ${intent === 25 ? 'explicit request language' : intent === 14 ? 'problem/help language' : 'hiring signal'}`);

  const pains = PAIN_WORDS.filter((p) => text.includes(p));
  const problem = Math.min(15, pains.length * 5);
  if (problem) reasons.push(`Problem +${problem}: ${pains.slice(0, 3).join(', ')}`);

  let recency = 7; // unknown date = about half, labelled in UI
  if (candidate.publishedAt) {
    const days = (now.getTime() - new Date(candidate.publishedAt).getTime()) / 86_400_000;
    recency = days <= 7 ? 15 : days <= 30 ? 13 : days <= 90 ? 10 : days <= 180 ? 6 : days <= 365 ? 3 : 0;
    reasons.push(`Recency +${recency}: published ${dateLabel(candidate.publishedAt, now)}${days > 365 ? ' — old results rank below newer ones' : ''}`);
  } else {
    reasons.push('Recency +7: date unknown');
  }

  let geography = 5; // unknown = neutral
  if (plan.geography) {
    const loc = `${candidate.location ?? ''} ${text}`.toLowerCase();
    geography = loc.includes(plan.geography.toLowerCase()) ? 10 : 2;
    reasons.push(`Geography +${geography}: target ${plan.geography}`);
  }

  const authority = AUTHORITY_WORDS.some((w) => text.includes(w)) ? 5 : 0;
  if (authority) reasons.push('Authority +5: decision-role words in public text');
  const purchasing = PURCHASE_WORDS.some((w) => text.includes(w)) ? 5 : 0;
  if (purchasing) reasons.push('Purchasing +5: budget/hiring/vendor signal');

  const total = Math.min(100, relevanceCapped + intent + problem + recency + geography + authority + purchasing);
  return {
    relevance: relevanceCapped, intent, problem, recency, geography,
    authority, purchasing, total, reasons,
  };
}

export type Classification =
  | 'active_buyer' | 'high_intent' | 'potential' | 'future' | 'user'
  | 'decision_maker' | 'influencer' | 'seller' | 'partner'
  | 'grant' | 'investor' | 'job' | 'news';

export function classify(candidate: Candidate, score: ScoreBreakdown, mode: string): Classification {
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
): { kept: { candidate: Candidate; score: ScoreBreakdown }[]; droppedOld: number; oldKept: number } {
  const cutoff = recencyCutoff(plan.recency, now);
  let droppedOld = 0;
  const inWindow = candidates.filter((c) => {
    if (!cutoff || !c.publishedAt) return true; // unknown date: kept, labelled
    if (new Date(c.publishedAt).getTime() >= cutoff.getTime()) return true;
    droppedOld += 1;
    return false;
  });
  const byRank = (
    a: { candidate: Candidate; score: ScoreBreakdown },
    b: { candidate: Candidate; score: ScoreBreakdown },
  ) => {
    // Recency-weighted: score first, then newest evidence, old sinks.
    if (b.score.total !== a.score.total) return b.score.total - a.score.total;
    const ta = a.candidate.publishedAt ? new Date(a.candidate.publishedAt).getTime() : 0;
    const tb = b.candidate.publishedAt ? new Date(b.candidate.publishedAt).getTime() : 0;
    return tb - ta;
  };
  const seen = new Map<string, { candidate: Candidate; score: ScoreBreakdown }>();
  for (const candidate of inWindow) {
    if (!candidate.url || !candidate.quote.trim() || !candidate.name.trim()) continue;
    const score = scoreCandidate(candidate, plan, now);
    if (score.relevance === 0) continue;
    const text = `${candidate.title} ${candidate.quote}`.toLowerCase();
    const matched = plan.keywords.filter((k) => text.includes(k.toLowerCase())).length;
    // A real grant/credits page often never repeats the topic words
    // (e.g. Exa for Open Source) — one topic match + grant words is enough.
    const grantKeep = isGrantMode(plan.mode) && matched >= 1 && GRANT_SIGNAL.test(text);
    if (plan.keywords.length >= 3 && matched < 2 && !grantKeep) continue;
    const key = dedupKeyFor(candidate);
    const prev = seen.get(key);
    if (!prev || score.total > prev.score.total) seen.set(key, { candidate, score });
  }
  const strong = [...seen.values()].sort(byRank);
  const finish = (kept: { candidate: Candidate; score: ScoreBreakdown }[]) => ({
    kept,
    droppedOld,
    oldKept: kept.filter((k) => (evidenceAgeDays(k.candidate.publishedAt, now) ?? 0) > 365).length,
  });
  if (strong.length >= 10) return finish(strong);
  const weakSeen = new Map<string, { candidate: Candidate; score: ScoreBreakdown }>();
  for (const candidate of inWindow) {
    if (!candidate.url || !candidate.quote.trim() || !candidate.name.trim()) continue;
    const key = dedupKeyFor(candidate);
    if (seen.has(key)) continue;
    const score = scoreCandidate(candidate, plan, now);
    if (score.relevance === 0) continue;
    score.weak = true;
    score.reasons.push('Weak match: only part of your goal appears in this post — check before acting');
    const prev = weakSeen.get(key);
    if (!prev || score.total > prev.score.total) weakSeen.set(key, { candidate, score });
  }
  const weak = [...weakSeen.values()].sort(byRank);
  return finish([...strong, ...weak.slice(0, Math.max(0, 20 - strong.length))]);
}

export function filterCandidates(
  candidates: Candidate[],
  plan: SearchPlan,
  now: Date = new Date(),
): { candidate: Candidate; score: ScoreBreakdown }[] {
  return filterCandidatesWithStats(candidates, plan, now).kept;
}
