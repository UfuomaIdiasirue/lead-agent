/** Pure helpers for the "Run search" deep-link flow (e.g. Grants page).
 * A run link must carry its mode + autorun flag, otherwise the user lands
 * on Find people with nothing happening — the silent-failure bug. */

export type SearchGroup = 'sales' | 'grants' | 'investors' | 'jobs' | 'company' | 'individual' | 'competitor' | 'news';

export function groupForMode(mode?: string | null): SearchGroup {
  const m = (mode ?? '').toLowerCase();
  if (['grants', 'grant_givers', 'bids_tenders', 'scholarships', 'embassy_grants', 'credits', 'ngo_grants'].includes(m)) return 'grants';
  if (['investors', 'accelerators'].includes(m)) return 'investors';
  if (['jobs', 'freelance'].includes(m)) return 'jobs';
  if (['signals', 'emerging', 'trending'].includes(m)) return 'news';
  if (m === 'competitor_reviews') return 'competitor';
  if (['customers', 'partners', 'partnerships', 'universities', 'communities', 'campus_customers', 'ngos', 'ngo_donors', 'ngo_partnerships'].includes(m)) return 'company';
  if (['users', 'ngo_volunteers'].includes(m)) return 'individual';
  return 'sales';
}

/** Build a link that actually runs the search on arrival, in its category. */
export function runSearchHref(query: string, mode: string): string {
  return `/searches?goal=${encodeURIComponent(query)}&mode=${encodeURIComponent(mode)}&autorun=1`;
}

export interface RunParams { goal: string; mode: string; autorun: boolean; group: SearchGroup; engine: 'server' | 'browser' }

export function parseRunParams(params: URLSearchParams): RunParams {
  const goal = params.get('goal') ?? '';
  const mode = params.get('mode') || 'users';
  const autorun = params.get('autorun') === '1' && goal.trim().length > 0;
  return {
    goal, mode, autorun,
    group: groupForMode(mode),
    // Exact site: queries (grants/investors/jobs) only work on wider-web search.
    engine: autorun || ['grants', 'investors', 'jobs'].includes(groupForMode(mode)) ? 'server' : 'browser',
  };
}

/** Plain reason + next step when a run keeps nothing — never silent. */
export function emptyRunMessage(group: SearchGroup, found: number): string {
  if (found === 0) {
    return group === 'grants'
      ? 'No grant pages came back this time. Try broader words (remove the topic or country), or check the checked grant list on the Grants page — new calls appear there too.'
      : 'Nothing came back this time. Try broader words: who + problem, without the place.';
  }
  return group === 'grants'
    ? `Checked ${found} public pages but none matched closely enough to keep as grants. Try broader words, or open the Grants page for the checked list.`
    : `Checked ${found} public posts but none matched closely enough. Try sharper words: who + problem + place.`;
}

/** Identity of one autorun request. Same-page Run-search links (industry
 * packs, directories, world packs, NGO card) only change the URL — the
 * page does not remount — so the page must react to every new key, not
 * just the first mount. */
export function autoRunKey(params: URLSearchParams): string {
  const r = parseRunParams(params);
  return r.autorun ? `${r.mode}\n${r.goal}` : '';
}
