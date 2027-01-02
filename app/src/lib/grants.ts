import { grantTimingLabel } from './continueBuild';
/**
 * S3 Grant Radar v1 logic: curated seed data (checked 2026-12-22),
 * deadline parsing, filters, sorting. Pure functions, unit-tested.
 * Honest by design: unknown stays unknown, stale data is labelled.
 */

import { countryStatus, isNigeriaEligible, nigeriaLabel, nigeriaStatus, splitByNigeria, splitCountry, whereLabel } from './grantCountries';

export interface Grant {
  rank: string; tier: string; program: string; funder: string;
  focus: string; amount: string; decision_timeline: string;
  rolling_or_deadline: string; eligibility: string;
  nigeria_eligible: string; individual_eligible: string;
  application_effort: string; fit_for_ufuoma: string;
  fit_notes: string; url: string; date_checked: string;
  status_open_closed_unknown: string;
  /** Hand-checked topics; older entries are sorted by their text instead. */
  topics?: string[];
  /** Countries or regions confirmed as eligible. Missing means not confirmed. */
  where?: string[];
  /** True when nobody outside "where" can apply. */
  only?: boolean;
}

/** Newest check date in the list, so the page can never claim to be fresher than it is. */
export const lastChecked = (grants: Grant[]): string =>
  grants.reduce((max, g) => (g.date_checked > max ? g.date_checked : max), '');

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

/** Parse a concrete deadline date from free text, or null if none/rolling. */
export function parseDeadline(text: string): Date | null {
  const t = (text ?? '').toLowerCase();
  // "window closed Nov 1 2026, next ... Jul 2027": the next round is the deadline.
  const nextIdx = t.search(/\bnext\b/);
  if (nextIdx >= 0 && /closed|passed/.test(t.slice(0, nextIdx))) {
    const rest = parseDeadline(t.slice(nextIdx));
    if (rest) return rest;
  }
  const num = t.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/);
  if (num) return new Date(Date.UTC(+num[3], +num[2] - 1, +num[1]));
  const iso = t.match(/(20\d{2})-(\d{2})-(\d{2})/);
  if (iso) return new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3]));
  const dmy = t.match(/(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(20\d{2})/);
  if (dmy) return new Date(Date.UTC(+dmy[3], MONTHS[dmy[2]], +dmy[1]));
  const mdy = t.match(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2}),?\s+(20\d{2})/);
  if (mdy) return new Date(Date.UTC(+mdy[3], MONTHS[mdy[1]], +mdy[2]));
  return null;
}

export function daysLeft(deadline: Date | null, today = new Date()): number | null {
  if (!deadline) return null;
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((deadline.getTime() - start) / 86_400_000);
}

/** Plain grammar: "1 day left", never "1 days left"; "1 day ago" likewise. */
export function daysLeftLabel(days: number | null): string {
  if (days === null) return '';
  if (days < 0) return `${-days} day${days === -1 ? '' : 's'} ago`;
  if (days === 0) return 'closes today';
  return `${days} day${days === 1 ? '' : 's'} left`;
}

export type GrantStatus = 'open' | 'expired' | 'closed' | 'unknown';
/** Live status: a passed deadline is expired even if the last check said open. */
export function grantStatus(g: Grant, today = new Date()): GrantStatus {
  const d = daysLeft(parseDeadline(g.rolling_or_deadline), today);
  if (d !== null && d < 0) return 'expired';
  const raw = g.status_open_closed_unknown.trim().toLowerCase();
  if (raw === 'open') {
    const checked = parseDeadline(g.date_checked);
    if (checked && daysLeft(checked, today) !== null && daysLeft(checked, today)! < -45 && d === null) return 'unknown';
    return 'open';
  }
  return raw === 'closed' ? 'closed' : 'unknown';
}
export const grantStatusLabel = (g: Grant, today = new Date()): string => {
  const status = grantStatus(g, today);
  if (status === 'expired') return 'Expired — deadline passed, verify new round';
  const timing = grantTimingLabel(g.rolling_or_deadline, today);
  if (timing) return timing;
  if (status === 'open') return 'Open';
  if (status === 'closed') return 'Closed';
  return 'Status unknown — verify';
};
export const isOpen = (g: Grant, today = new Date()) => grantStatus(g, today) === 'open' && !grantTimingLabel(g.rolling_or_deadline, today);
const NEGATED = /\b(not eligible|not open to|excluded|excludes|ineligible|no longer eligible)\b/i;
export const nigeriaOk = (g: Grant) => isNigeriaEligible(g)
  && !NEGATED.test(`${g.eligibility} ${g.nigeria_eligible}`)
  && !/nigeria[^.]{0,40}\b(not|excluded|ineligible)\b/i.test(`${g.eligibility} ${g.nigeria_eligible}`);
/** Country status for any country, from confirmed places or explicit
 *  eligibility words only: 'yes' | 'no' | 'check' (not stated). */
export const grantCountryStatus = countryStatus;
export { isNigeriaEligible, nigeriaLabel, nigeriaStatus, splitByNigeria };
/**
 * Country eligibility is for every country, not Nigeria only.
 * 'all' (default) = no country filter at all. 'worldwide' = the research
 * explicitly says worldwide/global/any-country. 'unknown' = country
 * eligibility was not confirmed in the data, so verify first.
 */
/** A country name, or one of the three views below. */
export type CountryFilter = string;
export const isWorldwide = (g: Grant) => {
  // Confirmed places win over loose wording: Tunisia/EU listed means not worldwide.
  const where = (g.where ?? []).filter(Boolean);
  if (where.length) return where.includes('Worldwide');
  return (/\b(worldwide|global|any country|all countries|any nationality|anywhere|most countries)\b/i
    .test(`${g.eligibility} ${g.nigeria_eligible}`) && !/\b(not worldwide|not global|only (us|usa|uk|eu) (residents|citizens|organisations|organizations))\b/i.test(`${g.eligibility} ${g.nigeria_eligible}`)) ||
    /sanctions countries only excluded/i.test(g.nigeria_eligible);
};
export const countryUnknown = (g: Grant) => /^unknown/i.test(g.nigeria_eligible.trim());
export function countryMatches(g: Grant, country: CountryFilter): boolean {
  if (country === 'worldwide') return isWorldwide(g);
  if (country === 'unknown') return countryUnknown(g);
  if (country === 'all') return true;
  return countryStatus(g, country) !== 'no'; // unconfirmed ones stay visible, labelled "check"
}
/** Fast decision: tier A/B or timeline mentions days / 1-2 weeks. */
export const isFast = (g: Grant) =>
  g.tier === 'A' || g.tier === 'B' ||
  /\b(days?|1\s*week|one week|2\s*weeks?)\b/i.test(g.decision_timeline);
/** Public tip. Notes on older entries were written for one person, so they are not shown. */
export const grantTip = (g: Grant): string => (g.topics?.length ? g.fit_notes : '');
export { countryStatus, whereLabel };
/** Plain country label for cards; unstated stays "not stated". */
export const countryLabel = whereLabel;
/** Rough max amount in USD for sorting/filtering; null if unstated. */
export function amountUsd(g: Grant): number | null {
  const m = g.amount.replace(/,/g, '').match(/\$\s?([\d.]+)\s*(k|m)?/i);
  if (!m) return null;
  const mult = m[2]?.toLowerCase() === 'k' ? 1_000 : m[2]?.toLowerCase() === 'm' ? 1_000_000 : 1;
  return parseFloat(m[1]) * mult;
}

export type GrantTopic = 'credits' | 'journalism' | 'arts' | 'women' | 'youth' | 'research' | 'ngo' | 'climate' | 'health' | 'education' | 'startup' | 'ai' | 'persecuted';
export const GRANT_TOPICS: { id: GrantTopic; label: string; match: RegExp }[] = [
  { id: 'credits', label: 'Free compute and credits', match: /\bcredits?\b|\bcompute\b|\bfree gpu\b/i },
  { id: 'journalism', label: 'Journalists and media', match: /\b(journalis\w*|newsrooms?|reporters?|reporting grants?|press freedom|media grants?)\b/i },
  { id: 'persecuted', label: 'Persecuted journalists and defenders', match: /\b(persecuted|persecution|defenders? at risk|human rights defenders?|journalists? at risk|emergency assistance|temporary relocation|protection grants?)\b/i },
  { id: 'arts', label: 'Film, arts and writing', match: /\b(filmmakers?|documentar\w+|artists?|playwrit\w+|writers?|creators?)\b/i },
  { id: 'women', label: 'Women', match: /\b(women|female|girls)\b/i },
  { id: 'youth', label: 'Young people and students', match: /\b(youth|young|students?)\b/i },
  { id: 'research', label: 'Researchers', match: /\b(research\w*|phd|postdoc\w*|academics?)\b/i },
  { id: 'ngo', label: 'NGOs and communities', match: /\b(ngos?|non-?profits?|charit\w+|civil society|grassroots|social entrepreneurs?)\b/i },
  { id: 'climate', label: 'Climate and nature', match: /\b(climate|conservation|environment\w*|wildlife|animal welfare)\b/i },
  { id: 'health', label: 'Health', match: /\b(health\w*|medical|biosecurity)\b/i },
  { id: 'education', label: 'Education', match: /\b(education\w*|edtech|teachers?|literacy|schools?)\b/i },
  { id: 'startup', label: 'Startups and businesses', match: /\b(startups?|founders?|business\w*|companies|entrepreneur\w*|enterprises?)\b/i },
  { id: 'ai', label: 'AI and technology', match: /\b(ai|agi|open[- ]source|software|developers?|blockchain|ethereum|solana|cloud)\b/i },
];
export function grantTopics(g: Grant): GrantTopic[] {
  if (g.topics?.length) return g.topics as GrantTopic[];
  const text = `${g.program} ${g.focus} ${g.eligibility}`;
  return GRANT_TOPICS.filter((t) => t.match.test(text)).map((t) => t.id);
}

/** Typing slips allowed: none in short words, 1 from 5 letters, 2 from 8. */
function withinTypos(a: string, b: string): boolean {
  const max = a.length >= 8 ? 2 : a.length >= 5 ? 1 : 0;
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length] <= max;
}
const FILLER = new Set(['grant', 'grants', 'for', 'the', 'and', 'a', 'of', 'in', 'to', 'funding', 'foundation']);
const wordsOf = (s: string) => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];
/** Every meaningful word must appear, with small spelling slips forgiven ("MacAuthor" finds MacArthur). */
export function grantMatchesQuery(g: Grant, query: string): boolean {
  const all = wordsOf(query);
  if (!all.length) return true;
  const labels = grantTopics(g).map((id) => GRANT_TOPICS.find((t) => t.id === id)?.label ?? '').join(' ');
  const text = `${g.program} ${g.funder} ${g.focus} ${g.eligibility} ${grantTip(g)} ${labels}`.toLowerCase();
  const words = [...new Set(wordsOf(text))];
  const hit = (w: string) => text.includes(w) || words.some((x) => withinTypos(w, x));
  const meaningful = all.filter((w) => !FILLER.has(w));
  if ((meaningful.length ? meaningful : all).every(hit)) return true;
  // "Mac Arthur" typed as two words.
  return meaningful.length > 1 && hit(meaningful.join(''));
}

export interface GrantFilters {
  topic?: GrantTopic | 'all';
  query: string; openOnly: boolean; country: CountryFilter;
  fastOnly: boolean; minAmount: number; trackedOnly: boolean;
}

export function filterGrants(
  grants: Grant[], f: GrantFilters, trackedKeys: Set<string>, today = new Date(),
): Grant[] {
  // A country typed in the search box works like the country filter.
  const typed = splitCountry(f.query.trim());
  const q = (typed.country ? typed.rest : f.query).trim().toLowerCase();
  return grants.filter((g) => {
    if (f.openOnly && !isOpen(g, today)) return false;
    if (!countryMatches(g, f.country)) return false;
    if (f.fastOnly && !isFast(g)) return false;
    if (f.minAmount > 0) {
      const a = amountUsd(g);
      if (a === null || a < f.minAmount) return false;
    }
    if (f.trackedOnly && !trackedKeys.has(grantKey(g))) return false;
    if (f.topic && f.topic !== 'all' && !grantTopics(g).includes(f.topic)) return false;
    if (typed.country && countryStatus(g, typed.country) === 'no') return false;
    if (q && !grantMatchesQuery(g, q)) return false;
    return true;
  });
}

export type GrantSort = 'deadline' | 'amount' | 'name';
export function sortGrants(grants: Grant[], sort: GrantSort, today = new Date()): Grant[] {
  const arr = [...grants];
  if (sort === 'name') return arr.sort((a, b) => a.program.localeCompare(b.program));
  if (sort === 'amount') return arr.sort((a, b) => (amountUsd(b) ?? -1) - (amountUsd(a) ?? -1));
  // deadline: soonest known future deadline first, then rolling/open, then rest
  return arr.sort((a, b) => {
    const da = daysLeft(parseDeadline(a.rolling_or_deadline), today);
    const db = daysLeft(parseDeadline(b.rolling_or_deadline), today);
    const ka = da === null ? 9999 : da < 0 ? 9000 - da : da;
    const kb = db === null ? 9999 : db < 0 ? 9000 - db : db;
    return ka - kb || a.program.localeCompare(b.program);
  });
}

export function grantKey(g: Grant): string {
  return 'grant:' + `${g.funder}-${g.program}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 120);
}

export function nextAction(g: Grant, today = new Date()): string {
  const d = daysLeft(parseDeadline(g.rolling_or_deadline), today);
  if (d !== null && d < 0) return 'Expired: the deadline date has passed — verify if a new round opened before spending time.';
  if (!isOpen(g, today)) return 'Not open at last check — verify on the programme page before spending time.';
  if (d !== null && d <= 14) return `Urgent: about ${d} day${d === 1 ? '' : 's'} left. Verify eligibility today, then draft.`;
  if (/rolling/i.test(g.rolling_or_deadline)) return 'Rolling — apply when your evidence pack is ready; verify still open first.';
  return 'Verify deadline and eligibility on the programme page, then draft.';
}

const GOAL_WORDS = /\b(applications?|apply|open|opportunit(?:y|ies)|deadlines?|scholarships?|embassy|find|search|programmes?|programs?|calls?|proposals?|with|that|who|give|gives|giving|free|people|everyone|site:\S+)\b|["()]|\bOR\b/gi;
/** Open grants from the checked list that fit a typed search goal. */
export function matchCheckedGrants(grants: Grant[], goal: string, geography = '', today = new Date()): { found: Grant[]; terms: string } {
  const terms = `${goal.replace(GOAL_WORDS, ' ')} ${splitCountry(geography).country ?? ''}`.replace(/\s+/g, ' ').trim();
  const base = { country: 'all', fastOnly: false, minAmount: 0, trackedOnly: false };
  const open = filterGrants(grants, { ...base, query: terms, openOnly: true }, new Set(), today);
  // Few matches usually means a named funder: list its closed or invitation-only programmes too, after the open ones.
  const rest = open.length < 5
    ? filterGrants(grants, { ...base, query: terms, openOnly: false }, new Set(), today).filter((g) => !open.includes(g))
    : [];
  return { found: [...sortGrants(open, 'deadline', today), ...sortGrants(rest, 'name', today)], terms };
}
