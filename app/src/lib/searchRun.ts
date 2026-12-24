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
  // 'partners' is the Guide's "Companies to sell to" mode — it must land
  // under Company, never Sales. Same for the other organisation modes.
  if (['customers', 'partners', 'partnerships', 'universities', 'communities', 'campus_customers', 'ngos', 'ngo_donors', 'ngo_partnerships', 'sellers', 'local', 'podcasts', 'creators', 'events', 'data_market', 'university_boards'].includes(m)) return 'company';
  if (['users', 'ngo_volunteers', 'student_research'].includes(m)) return 'individual';
  return 'sales';
}

/** Some run links carry no mode (world packs: scholarships / embassy
 * grants / news directories). Defaulting those to 'users' filed grant
 * results under Individual — infer the mode from the goal words instead.
 * An explicit mode always wins. */
export function inferMode(goal: string, explicit?: string | null): string {
  const m = (explicit ?? '').trim().toLowerCase();
  if (m) return m;
  const g = ` ${goal.toLowerCase()} `;
  if (/\bscholarships?\b|fellowships?\b/.test(g)) return 'scholarships';
  if (/embassy|ambassador/.test(g) && /grant|fund|call|proposals/.test(g)) return 'embassy_grants';
  if (/\bngos?\b|charit/.test(g)) {
    if (/grant|funding|call for proposals/.test(g)) return 'ngo_grants';
    if (/donor|funder|foundation/.test(g)) return 'ngo_donors';
    if (/volunteer/.test(g)) return 'ngo_volunteers';
    if (/partner|corporate social/.test(g)) return 'ngo_partnerships';
    return 'ngos';
  }
  if (/\bgrants?\b|credits programme|call for proposals|funding call/.test(g)) return 'grants';
  if (/investor|accelerator|angel investor|family office/.test(g)) return 'investors';
  if (/freelance|upwork|fiverr/.test(g)) return 'freelance';
  if (/\bjobs?\b|hiring|vacanc/.test(g)) return 'jobs';
  if (/unhappy with|bad reviews|switching from|competitor/.test(g)) return 'competitor_reviews';
  if (/latest news|news today|trending|ranking|index latest/.test(g)) return 'signals';
  if (/companies|businesses|organisations|organizations|schools|universities/.test(g)) return 'customers';
  return 'users';
}

/** Build a link that actually runs the search on arrival, in its category.
 * Pass a nonce when the same link may be clicked again on the same page:
 * without a changing URL the second click is invisible to the router. */
export function runSearchHref(query: string, mode: string, nonce?: string | number): string {
  const base = `/searches?goal=${encodeURIComponent(query)}&mode=${encodeURIComponent(mode)}&autorun=1`;
  return nonce === undefined || nonce === '' ? base : `${base}&r=${encodeURIComponent(String(nonce))}`;
}

export interface RunParams { goal: string; mode: string; autorun: boolean; group: SearchGroup; engine: 'server' | 'browser' }

export function parseRunParams(params: URLSearchParams): RunParams {
  const goal = params.get('goal') ?? '';
  const mode = inferMode(goal, params.get('mode'));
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
 * just the first mount. A repeat click on the exact same link needs a
 * nonce (r=…) to be a new request; the page adds one itself for its own
 * links and treats a fresh nonce as "run it again". */
export function autoRunKey(params: URLSearchParams): string {
  const r = parseRunParams(params);
  if (!r.autorun) return '';
  const nonce = params.get('r') ?? params.get('run') ?? params.get('nonce') ?? '';
  return `${r.mode}\n${r.goal}${nonce ? `\n${nonce}` : ''}`;
}

/** One queued autorun. Clicks during a run queue up (never silently
 * dropped, never run in parallel); the same request already waiting is
 * not queued twice, but may be queued again once it has run. */
export interface QueuedRun<T> { key: string; value: T }

export function enqueueRun<T>(queue: QueuedRun<T>[], key: string, value: T, max = 5): QueuedRun<T>[] {
  if (!key || queue.some((q) => q.key === key) || queue.length >= max) return queue;
  return [...queue, { key, value }];
}

export function dequeueRun<T>(queue: QueuedRun<T>[]): { next: QueuedRun<T> | null; rest: QueuedRun<T>[] } {
  return { next: queue[0] ?? null, rest: queue.slice(1) };
}

/** A saved search can be left saying "running" forever when a run was
 * interrupted (tab closed, network drop). Never show that stale status
 * as if it were live: a run this page is not actually running, untouched
 * for a while, reads as stopped so the user knows to run it again. */
export function searchStatusLabel(
  status: string | null | undefined,
  opts: { isRunningHere?: boolean; updatedAt?: string | null; now?: Date } = {},
): string {
  const s = (status ?? '').toLowerCase();
  if (opts.isRunningHere) return 'running now';
  if (s === 'running' || s === 'queued') {
    const t = opts.updatedAt ? Date.parse(opts.updatedAt) : NaN;
    const ageMs = Number.isFinite(t) ? (opts.now ?? new Date()).getTime() - t : Infinity;
    return ageMs > 15 * 60_000 ? 'stopped — run again' : s;
  }
  return s || 'draft';
}

/** Guided start in plain words: pick who you want, we fill the search.
 * The goal is a starting sentence the user can edit — never preset
 * targets, never a promise of sales. */
export interface GuidedChoice {
  label: string; help: string; mode: string; group: SearchGroup; goal: string;
}
export const GUIDED_CHOICES: GuidedChoice[] = [
  { label: 'Find customers', help: 'People or businesses who may buy what you sell.', mode: 'customers', group: 'company', goal: 'businesses looking for help with ' },
  { label: 'Find companies', help: 'Companies, schools, churches and NGOs to sell or partner with.', mode: 'partners', group: 'company', goal: 'companies that could use ' },
  { label: 'Find people', help: 'Founders, managers and other decision-makers.', mode: 'users', group: 'individual', goal: 'founders and managers asking for ' },
  { label: 'Find grants', help: 'Grants, scholarships and funding you can apply for.', mode: 'grants', group: 'grants', goal: 'grants and funding applications open for ' },
  { label: 'Find investors', help: 'People and firms that fund businesses.', mode: 'investors', group: 'investors', goal: 'investors funding ' },
  { label: 'Find jobs', help: 'Fresh jobs and companies hiring.', mode: 'jobs', group: 'jobs', goal: 'fresh remote jobs hiring ' },
];

/** Plain example searches shown on Find customers. One tap runs the
 * phrase in its correct mode/category — companies under Company,
 * people under People, hiring signals under News. */
export interface ExampleSearch { phrase: string; mode: string; group: SearchGroup; note: string }
export const EXAMPLE_SEARCHES: ExampleSearch[] = [
  { phrase: 'companies posting about employee burnout', mode: 'customers', group: 'company', note: 'Companies talking about burnout' },
  { phrase: 'HR managers researching staff wellbeing', mode: 'users', group: 'individual', note: 'HR managers looking into wellbeing' },
  { phrase: 'remote teams struggling with burnout', mode: 'customers', group: 'company', note: 'Remote teams that need help' },
  { phrase: 'companies hiring wellbeing or HR staff', mode: 'signals', group: 'news', note: 'Hiring signal — they may buy wellbeing help' },
  { phrase: 'research posts asking for staff wellbeing tools', mode: 'users', group: 'individual', note: 'People asking which tool to use' },
];
