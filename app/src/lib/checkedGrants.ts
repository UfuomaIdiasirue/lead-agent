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

const toGrant = (r: CheckedGrantRow): Grant => ({
  rank: r.id, tier: r.tier, program: r.program, funder: r.funder, focus: r.focus, amount: r.amount,
  decision_timeline: r.decision_time, rolling_or_deadline: r.deadline, eligibility: r.who_can_apply,
  nigeria_eligible: r.nigeria, individual_eligible: r.individuals, application_effort: r.effort,
  fit_for_ufuoma: '', fit_notes: r.tip, url: r.url, date_checked: r.date_checked,
  status_open_closed_unknown: r.status,
  ...(r.topics?.length ? { topics: r.topics } : {}),
  ...(r.countries?.length ? { where: r.countries } : {}),
  ...(r.only_these_countries ? { only: true } : {}),
});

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
