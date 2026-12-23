/** Freshness engine (in-app): latest-first, new-since-last-run, stale
 *  warnings, source health, feedback-adjusted scoring, daily digest.
 *  Automatic background updates need the scheduled job deployed — the UI
 *  must never claim they are live until then. Refresh happens on open and
 *  via Run latest buttons. */

export function isNewSince(dateISO: string | null, lastRunISO: string | null): boolean {
  if (!dateISO) return false;
  if (!lastRunISO) return true;
  return dateISO > lastRunISO.slice(0, 10);
}
export function sortLatestFirst<T extends { date?: string | null; published_at?: string | null; created_at?: string }>(items: T[]): T[] {
  const d = (i: T) => i.date ?? i.published_at ?? i.created_at ?? '';
  return [...items].sort((a, b) => d(b).localeCompare(d(a)));
}
export function staleWarning(checkedISO: string, todayISO: string, maxDays = 30): string | null {
  const days = Math.floor((Date.parse(todayISO) - Date.parse(checkedISO)) / 864e5);
  if (Number.isNaN(days)) return 'Checked date unknown — verify on the official page.';
  return days > maxDays ? `Checked ${days} days ago — verify on the official page before acting.` : null;
}
export function dedupeByUrl<T extends { url: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((i) => {
    const k = i.url.replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });
}
/** Feedback adjusts a lead score suggestion; user approves, never silent. */
export function adjustedScore(base: number, feedback: { relevant: number; notRelevant: number; wrongAudience: number }, leadRelevant: boolean): number {
  const total = feedback.relevant + feedback.notRelevant + feedback.wrongAudience;
  if (total < 5) return base;
  const trust = feedback.relevant / total;
  const delta = leadRelevant ? Math.round((trust - 0.5) * 10) : -Math.round((feedback.notRelevant / total) * 10);
  return Math.max(0, Math.min(100, base + delta));
}
export interface DigestInput { newLeads: number; dueSearches: number; closingSoon: number; savedNews: number; watchlist: number }
export function dailyDigest(d: DigestInput): string[] {
  const out: string[] = [];
  if (d.dueSearches) out.push(`${d.dueSearches} saved search${d.dueSearches > 1 ? 'es are' : ' is'} due — run latest to refresh leads.`);
  if (d.newLeads) out.push(`${d.newLeads} new lead${d.newLeads > 1 ? 's' : ''} since your last visit.`);
  if (d.closingSoon) out.push(`${d.closingSoon} grant/opportunity deadline${d.closingSoon > 1 ? 's' : ''} closing soon.`);
  if (d.savedNews) out.push(`${d.savedNews} saved news item${d.savedNews > 1 ? 's' : ''} to review.`);
  if (d.watchlist) out.push(`${d.watchlist} watchlist item${d.watchlist > 1 ? 's' : ''} to re-check.`);
  return out.length ? out : ['All caught up. Run a recommended search to find fresh leads.'];
}
export const CRON_STEPS = [
  'In advanced setup, add a cron secret (a long random value you create — never share it in chat).',
  'Deploy the latest server search function.',
  'Turn on the scheduled job (daily) pointing at that function with the secret.',
  'Keep Verify JWT on for user calls; the scheduled path uses the cron secret instead.',
  'Test: save a daily search, wait for the next run, check new leads appear with a New badge.',
  'Until these steps are done, updates happen when you open Lead Agent or press Run latest — not in the background.',
];
