import type { Grant } from './grants';

/** One row of the Supabase table checked_grants. */
export interface CheckedGrantRow {
  id: string; program: string; funder: string; focus: string; amount: string; deadline: string;
  status: string; who_can_apply: string; countries: string[] | null; only_these_countries: boolean;
  individuals: string; nigeria: string; decision_time: string; effort: string; topics: string[] | null;
  tip: string; url: string; tier: string; date_checked: string; hidden: boolean;
}
export const CHECKED_COLUMNS =
  'id, program, funder, focus, amount, deadline, status, who_can_apply, countries, only_these_countries, individuals, nigeria, decision_time, effort, topics, tip, url, tier, date_checked, hidden';

/** Country entries that mean "not stated" must not become a place list —
 *  they stay check-first, never labelled Nigeria or anywhere else. */
export function cleanCountries(countries: string[] | null | undefined): string[] {
  const seen = new Set<string>(); const out: string[] = [];
  for (const raw of countries ?? []) {
    const c = String(raw ?? '').trim();
    // "Check first", "Unknown — verify" and friends state no place at all:
    // they must not become a country list (that would label the grant as
    // for somewhere it never claimed, or rule Nigeria out by accident).
    if (!c || /^(unknown|not stated|check( first)?|n\/a|none|tbc|to confirm|verify)\b/i.test(c)) continue;
    const key = c.toLowerCase();
    if (!seen.has(key)) { seen.add(key); out.push(c); }
  }
  return out;
}

const toGrant = (r: CheckedGrantRow): Grant => ({
  rank: r.id, tier: r.tier, program: r.program, funder: r.funder, focus: r.focus, amount: r.amount,
  decision_timeline: r.decision_time, rolling_or_deadline: r.deadline, eligibility: r.who_can_apply,
  nigeria_eligible: r.nigeria, individual_eligible: r.individuals, application_effort: r.effort,
  fit_for_ufuoma: '', fit_notes: r.tip, url: r.url, date_checked: r.date_checked,
  status_open_closed_unknown: r.status,
  ...(r.topics?.length ? { topics: r.topics } : {}),
  ...(cleanCountries(r.countries).length ? { where: cleanCountries(r.countries) } : {}),
  ...(r.only_these_countries ? { only: true } : {}),
});

export const checkedGrantToGrant = toGrant;

/**
 * Supabase decides, and the list built into the site fills any gap. A built-in
 * entry wins only when it was checked on a later day than the Supabase row.
 */
export function mergeCheckedGrants(builtIn: Grant[], rows: CheckedGrantRow[]): Grant[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const known = new Set(builtIn.map((g) => g.rank));
  const merged = builtIn.flatMap((g) => {
    const r = byId.get(g.rank);
    if (!r) return [g];
    if (r.hidden) return [];
    return [g.date_checked > r.date_checked ? g : toGrant(r)];
  });
  const added = rows.filter((r) => !known.has(r.id) && !r.hidden && /^https?:\/\//.test(r.url)).map(toGrant);
  return [...merged, ...added];
}
