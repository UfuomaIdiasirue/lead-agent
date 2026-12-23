/** PDF-spec extras that work from public sources, no account or key:
 *  deadline reminders, App Store / WordPress.org review feeds,
 *  competitor interest (Wikipedia views + GitHub stars), master totals,
 *  and the anonymised-learning control. Nothing here invents data. */

export const REMINDER_CHOICES = [30, 14, 7, 1] as const;

export interface DeadlineItem { name: string; deadline: string | null; url?: string }
export interface DeadlineReminder { name: string; deadline: string; daysLeft: number; remindAt: number; url?: string }

/** Reminders due today: deadline within the largest chosen window, and the
 *  tightest chosen window that covers it is reported. Past deadlines excluded. */
export function deadlineReminders(items: DeadlineItem[], choices: number[], todayISO: string): DeadlineReminder[] {
  const chosen = [...new Set(choices.filter((d) => (REMINDER_CHOICES as readonly number[]).includes(d)))].sort((a, b) => a - b);
  if (!chosen.length) return [];
  const today = Date.parse(todayISO.slice(0, 10));
  const out: DeadlineReminder[] = [];
  for (const item of items) {
    if (!item.deadline) continue;
    const daysLeft = Math.round((Date.parse(item.deadline.slice(0, 10)) - today) / 86_400_000);
    if (Number.isNaN(daysLeft) || daysLeft < 0) continue;
    const remindAt = chosen.find((d) => daysLeft <= d);
    if (remindAt !== undefined) out.push({ name: item.name, deadline: item.deadline.slice(0, 10), daysLeft, remindAt, url: item.url });
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}

/* ---- App Store reviews (public iTunes feeds, no key) ---- */
export function appStoreSearchUrl(term: string): string {
  return `https://itunes.apple.com/search?term=${encodeURIComponent(term.trim())}&entity=software&limit=5`;
}
export function appStoreReviewsUrl(appId: number): string {
  return `https://itunes.apple.com/us/rss/customerreviews/id=${appId}/sortBy=mostRecent/json`;
}
export interface AppReview { title: string; rating: number | null; text: string; author: string }
export function parseAppStoreReviews(json: unknown): AppReview[] {
  const entries = (json as { feed?: { entry?: unknown[] } })?.feed?.entry;
  if (!Array.isArray(entries)) return [];
  const label = (v: unknown) => String((v as { label?: unknown })?.label ?? '');
  return entries
    .map((e) => {
      const entry = e as Record<string, unknown>;
      const rating = Number(label(entry['im:rating']));
      return {
        title: label(entry.title),
        rating: Number.isFinite(rating) && rating > 0 ? rating : null,
        text: label(entry.content).slice(0, 400),
        author: label((entry.author as Record<string, unknown>)?.name),
      };
    })
    .filter((r) => r.title || r.text);
}
export function parseAppStoreSearch(json: unknown): { id: number; name: string }[] {
  const results = (json as { results?: { trackId?: number; trackName?: string }[] })?.results;
  if (!Array.isArray(results)) return [];
  return results.filter((r) => r.trackId && r.trackName).map((r) => ({ id: r.trackId as number, name: r.trackName as string }));
}

/* ---- WordPress.org plugin reviews (public plugin API, no key) ---- */
export function wpPluginUrl(slug: string): string {
  const clean = slug.trim().toLowerCase().replace(/^https?:\/\/(www\.)?wordpress\.org\/plugins\//, '').replace(/\/.*$/, '');
  return `https://api.wordpress.org/plugins/info/1.2/?action=plugin_information&request[slug]=${encodeURIComponent(clean)}&request[fields][ratings]=1&request[fields][sections]=0`;
}
export interface WpPluginInfo { name: string; ratingPct: number | null; numRatings: number; activeInstalls: number | null; ratings: Record<string, number> }
export function parseWpPlugin(json: unknown): WpPluginInfo | null {
  const p = json as { name?: string; rating?: number; num_ratings?: number; active_installs?: number; ratings?: Record<string, number> };
  if (!p || typeof p.name !== 'string' || !p.name) return null;
  return {
    name: p.name,
    ratingPct: typeof p.rating === 'number' ? p.rating : null,
    numRatings: p.num_ratings ?? 0,
    activeInstalls: typeof p.active_installs === 'number' ? p.active_installs : null,
    ratings: p.ratings ?? {},
  };
}

/* ---- Competitor interest over time (public, no key) ---- */
export function wikipediaViewsUrl(title: string, startISO: string, endISO: string): string {
  const t = encodeURIComponent(title.trim().replace(/\s+/g, '_'));
  const d = (iso: string) => iso.replace(/-/g, '');
  return `https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/all-agents/${t}/daily/${d(startISO)}/${d(endISO)}`;
}
export function parseWikipediaViews(json: unknown): { total: number; days: number; latest: number | null } {
  const items = (json as { items?: { views?: number }[] })?.items;
  if (!Array.isArray(items) || !items.length) return { total: 0, days: 0, latest: null };
  const views = items.map((i) => i.views ?? 0);
  return { total: views.reduce((a, b) => a + b, 0), days: views.length, latest: views[views.length - 1] };
}
export function githubRepoApiUrl(repo: string): string | null {
  const m = repo.trim().match(/(?:github\.com[/:])?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i);
  return m ? `https://api.github.com/repos/${m[1]}/${m[2]}` : null;
}

/* ---- Master dashboard totals across the user's own workspaces ---- */
export interface WorkspaceTotals { workspaceId: string; name: string; leads: number; searches: number }
export function masterTotals(rows: WorkspaceTotals[]) {
  return {
    workspaces: rows.length,
    leads: rows.reduce((a, r) => a + r.leads, 0),
    searches: rows.reduce((a, r) => a + r.searches, 0),
    rows: [...rows].sort((a, b) => b.leads - a.leads),
  };
}

/* ---- Learning control: anonymised learning is OFF unless user turns it on ---- */
export interface LearningControl { anonymisedLearning: boolean }
export const DEFAULT_LEARNING_CONTROL: LearningControl = { anonymisedLearning: false };
export function parseLearningControl(raw: string | null): LearningControl {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<LearningControl> | null;
    return { anonymisedLearning: v?.anonymisedLearning === true };
  } catch { return { ...DEFAULT_LEARNING_CONTROL }; }
}
