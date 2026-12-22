/**
 * Lead Agent S1 discovery core — pure, testable, no network, no AI.
 * Plain-words goal -> template query plan -> candidates -> transparent
 * rubric score (PHASE1_PLAN §3.5) + classification + dedup keys.
 * A lead is only ever created from a candidate with quoted evidence.
 */

export type SourceKey =
  | 'hn_algolia' | 'github' | 'devto' | 'stack_exchange' | 'bluesky' | 'remote_ok';

export const SOURCES: { key: SourceKey; label: string; note: string }[] = [
  { key: 'hn_algolia', label: 'Hacker News', note: 'Ask HN, launches, hiring posts' },
  { key: 'github', label: 'GitHub issues', note: 'Public issues asking for tools/help' },
  { key: 'devto', label: 'Dev.to', note: 'Developer articles by tag' },
  { key: 'stack_exchange', label: 'Stack Overflow', note: 'Developers describing problems' },
  { key: 'bluesky', label: 'Bluesky', note: 'Public posts by keyword' },
  { key: 'remote_ok', label: 'Remote OK', note: 'Companies hiring remotely (via Remote OK)' },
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

export interface SearchPlan {
  keywords: string[];
  queries: string[];
  sources: SourceKey[];
  geography: string;
  mode: string;
  generatedAt: string;
}

const STOPWORDS = new Set(
  ('a an the and or of to in for on with who whom that this these those i we you they he she it ' +
    'looking look find finding search searching want wants need needs needed help asking ask ' +
    'companies company people businesses business startups startup teams team users customers ' +
    'clients partners sellers suppliers using use used get getting make making build building ' +
    'tool tools software platform service services solution solutions app apps product products ' +
    'remote online digital new best good great small large developers developer managers manager founders founder owners owner').split(' '),
);

/** Extract meaningful keywords from the goal + business keywords. */
export function extractKeywords(goal: string, businessKeywords: string[] = []): string[] {
  const fromGoal = goal
    .toLowerCase()
    .replace(/[^a-z0-9+#.\-\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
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
};

/** Template query planner (plan §3.2). Visible + editable in the UI. */
export function planQueries(input: {
  goal: string;
  mode: string;
  businessKeywords?: string[];
  geography?: string;
  sources?: SourceKey[];
}): SearchPlan {
  const keywords = extractKeywords(input.goal, input.businessKeywords ?? []);
  const core = keywords.slice(0, 3).join(' ') || input.goal.trim().slice(0, 60);
  const intents = INTENT_BY_MODE[input.mode] ?? INTENT_BY_MODE.customers;
  const geo = (input.geography ?? '').trim();
  const queries = [
    core,
    ...intents.map((i) => `${i} ${core}`),
    ...(geo ? [`${core} ${geo}`] : []),
    ...(keywords.length > 3 ? [keywords.slice(0, 4).join(' ')] : []),
  ]
    .map((q) => q.trim())
    .filter((q, i, arr) => q.length > 0 && arr.indexOf(q) === i)
    .slice(0, 6);
  return {
    keywords,
    queries,
    sources: input.sources?.length ? input.sources : SOURCES.map((s) => s.key),
    geography: geo,
    mode: input.mode,
    generatedAt: new Date().toISOString(),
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
  const clean = stripHtml(text);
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
    recency = days <= 7 ? 15 : days <= 30 ? 12 : days <= 90 ? 8 : days <= 180 ? 4 : 0;
    reasons.push(`Recency +${recency}: published ${Math.max(0, Math.round(days))}d ago`);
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
  | 'decision_maker' | 'influencer' | 'seller' | 'partner';

export function classify(candidate: Candidate, score: ScoreBreakdown, mode: string): Classification {
  if (mode === 'partners') return 'partner';
  if (mode === 'sellers') return 'seller';
  if (candidate.sourceKey === 'remote_ok') return 'potential';
  if (score.intent >= 25) return 'active_buyer';
  if (score.intent >= 14) return 'high_intent';
  if (score.authority > 0) return 'decision_maker';
  if (score.total >= 45) return 'potential';
  return 'future';
}

export function signalType(candidate: Candidate, score: ScoreBreakdown): string {
  if (candidate.sourceKey === 'remote_ok') return 'hiring';
  if (score.intent >= 25) return 'request';
  if (score.intent >= 14) return 'complaint';
  return 'mention';
}

/** In-memory dedup + relevance floor. No evidence quote = discarded. */
export function filterCandidates(
  candidates: Candidate[],
  plan: SearchPlan,
  now: Date = new Date(),
): { candidate: Candidate; score: ScoreBreakdown }[] {
  const seen = new Map<string, { candidate: Candidate; score: ScoreBreakdown }>();
  for (const candidate of candidates) {
    if (!candidate.url || !candidate.quote.trim() || !candidate.name.trim()) continue;
    const score = scoreCandidate(candidate, plan, now);
    if (score.relevance === 0) continue; // must actually match the goal
    // With 3+ keywords, one generic match (e.g. "security") is noise:
    // require at least two keyword matches in the evidence text.
    const text = `${candidate.title} ${candidate.quote}`.toLowerCase();
    const matched = plan.keywords.filter((k) => text.includes(k.toLowerCase())).length;
    if (plan.keywords.length >= 3 && matched < 2) continue;
    const key = dedupKeyFor(candidate);
    const prev = seen.get(key);
    if (!prev || score.total > prev.score.total) seen.set(key, { candidate, score });
  }
  return [...seen.values()].sort((a, b) => b.score.total - a.score.total);
}
