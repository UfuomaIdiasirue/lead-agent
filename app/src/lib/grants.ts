/**
 * S3 Grant Radar v1 logic: curated seed data (checked 2026-12-22),
 * deadline parsing, filters, sorting. Pure functions, unit-tested.
 * Honest by design: unknown stays unknown, stale data is labelled.
 */

export interface Grant {
  rank: string; tier: string; program: string; funder: string;
  focus: string; amount: string; decision_timeline: string;
  rolling_or_deadline: string; eligibility: string;
  nigeria_eligible: string; individual_eligible: string;
  application_effort: string; fit_for_ufuoma: string;
  fit_notes: string; url: string; date_checked: string;
  status_open_closed_unknown: string;
}

export const GRANTS_CHECKED = '22–24 Dec 2026';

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
  if (status === 'open') return 'Open';
  if (status === 'closed') return 'Closed';
  return 'Status unknown — verify';
};
export const isOpen = (g: Grant, today = new Date()) => grantStatus(g, today) === 'open';
const NEGATED = /\b(not eligible|not open to|excluded|excludes|ineligible|no longer eligible)\b/i;
export const nigeriaOk = (g: Grant) => /^yes/i.test(g.nigeria_eligible.trim()) && !NEGATED.test(`${g.eligibility} ${g.nigeria_eligible}`) && !/nigeria[^.]{0,40}\b(not|excluded|ineligible)\b/i.test(`${g.eligibility} ${g.nigeria_eligible}`);
/**
 * Country eligibility is for every country, not Nigeria only.
 * 'all' (default) = no country filter at all. 'worldwide' = the research
 * explicitly says worldwide/global/any-country. 'unknown' = country
 * eligibility was not confirmed in the data, so verify first.
 */
export type CountryFilter = 'all' | 'nigeria' | 'worldwide' | 'unknown';
export const isWorldwide = (g: Grant) =>
  (/\b(worldwide|global|any country|all countries|any nationality|anywhere|most countries)\b/i
    .test(`${g.eligibility} ${g.nigeria_eligible}`) && !/\b(not worldwide|not global|only (us|usa|uk|eu) (residents|citizens|organisations|organizations))\b/i.test(`${g.eligibility} ${g.nigeria_eligible}`)) ||
  /sanctions countries only excluded/i.test(g.nigeria_eligible);
export const countryUnknown = (g: Grant) => /^unknown/i.test(g.nigeria_eligible.trim());
export function countryMatches(g: Grant, country: CountryFilter): boolean {
  if (country === 'nigeria') return nigeriaOk(g);
  if (country === 'worldwide') return isWorldwide(g);
  if (country === 'unknown') return countryUnknown(g);
  return true; // 'all' — every country eligible to view
}
/** Fast decision: tier A/B or timeline mentions days / 1-2 weeks. */
export const isFast = (g: Grant) =>
  g.tier === 'A' || g.tier === 'B' ||
  /\b(days?|1\s*week|one week|2\s*weeks?)\b/i.test(g.decision_timeline);
export const fitScore = (g: Grant) => {
  const n = parseInt(g.fit_for_ufuoma, 10);
  return Number.isFinite(n) ? n : 0;
};
/** Rough max amount in USD for sorting/filtering; null if unstated. */
export function amountUsd(g: Grant): number | null {
  const m = g.amount.replace(/,/g, '').match(/\$\s?([\d.]+)\s*(k|m)?/i);
  if (!m) return null;
  const mult = m[2]?.toLowerCase() === 'k' ? 1_000 : m[2]?.toLowerCase() === 'm' ? 1_000_000 : 1;
  return parseFloat(m[1]) * mult;
}

export interface GrantFilters {
  query: string; openOnly: boolean; country: CountryFilter;
  fastOnly: boolean; minAmount: number; trackedOnly: boolean;
}

export function filterGrants(
  grants: Grant[], f: GrantFilters, trackedKeys: Set<string>, today = new Date(),
): Grant[] {
  const q = f.query.trim().toLowerCase();
  return grants.filter((g) => {
    if (f.openOnly && !isOpen(g, today)) return false;
    if (!countryMatches(g, f.country)) return false;
    if (f.fastOnly && !isFast(g)) return false;
    if (f.minAmount > 0) {
      const a = amountUsd(g);
      if (a === null || a < f.minAmount) return false;
    }
    if (f.trackedOnly && !trackedKeys.has(grantKey(g))) return false;
    if (q && !`${g.program} ${g.funder} ${g.focus} ${g.fit_notes}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

export type GrantSort = 'deadline' | 'fit' | 'amount';
export function sortGrants(grants: Grant[], sort: GrantSort, today = new Date()): Grant[] {
  const arr = [...grants];
  if (sort === 'fit') return arr.sort((a, b) => fitScore(b) - fitScore(a) || a.program.localeCompare(b.program));
  if (sort === 'amount') return arr.sort((a, b) => (amountUsd(b) ?? -1) - (amountUsd(a) ?? -1));
  // deadline: soonest known future deadline first, then rolling/open, then rest
  return arr.sort((a, b) => {
    const da = daysLeft(parseDeadline(a.rolling_or_deadline), today);
    const db = daysLeft(parseDeadline(b.rolling_or_deadline), today);
    const ka = da === null ? 9999 : da < 0 ? 9000 - da : da;
    const kb = db === null ? 9999 : db < 0 ? 9000 - db : db;
    return ka - kb || fitScore(b) - fitScore(a);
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
