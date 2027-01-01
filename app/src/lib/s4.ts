/**
 * S4: saved searches, in-app alerts, export. Pure logic, unit-tested.
 *
 * Storage (no migration): searches.schedule ('daily'|'weekly'|null=off),
 * searches.is_saved, searches.last_run_at already exist; the search name
 * and paused flag live in plan.saved JSON so the plan stays one document.
 *
 * Honest limits: schedules are computed in-app. There is no server cron,
 * email or push yet — a due search is flagged here and runs when the user
 * presses Run now (or opens the app). Alerts are in-app only.
 */
import { daysLeft, grantKey, isOpen, parseDeadline, type Grant } from './grants';
import type { Evidence, Lead, Search } from './types';

export type Schedule = 'off' | 'daily' | 'weekly';

export interface SavedMeta { name?: string; paused?: boolean }

export function savedMeta(search: Pick<Search, 'plan'>): SavedMeta {
  const s = (search.plan as { saved?: unknown } | null)?.saved;
  if (!s || typeof s !== 'object') return {};
  const o = s as Record<string, unknown>;
  return {
    name: typeof o.name === 'string' && o.name.trim() ? o.name.trim() : undefined,
    paused: o.paused === true,
  };
}

export function searchName(search: Pick<Search, 'plan' | 'goal_text'>): string {
  return savedMeta(search).name ?? search.goal_text;
}

export const scheduleOf = (s: Pick<Search, 'schedule'>): Schedule => s.schedule ?? 'off';
export const isPaused = (s: Pick<Search, 'plan'>) => savedMeta(s).paused === true;

const DAY = 86_400_000;

/**
 * Next due time, or null when off/paused. Never-run saved searches are
 * due immediately (at creation time) so the first run is not skipped.
 */
export function nextDue(
  search: Pick<Search, 'schedule' | 'last_run_at' | 'created_at' | 'plan'>,
): Date | null {
  const schedule = scheduleOf(search);
  if (schedule === 'off' || isPaused(search)) return null;
  if (!search.last_run_at) return new Date(search.created_at);
  const interval = schedule === 'daily' ? DAY : 7 * DAY;
  return new Date(new Date(search.last_run_at).getTime() + interval);
}

export function isDue(
  search: Pick<Search, 'schedule' | 'last_run_at' | 'created_at' | 'plan'>,
  now = new Date(),
): boolean {
  const due = nextDue(search);
  return due !== null && now.getTime() >= due.getTime();
}

/** Merge saved meta into a plan object without losing queries/sources. */
export function withSavedMeta<T extends Record<string, unknown>>(
  plan: T, meta: SavedMeta,
): T & { saved: SavedMeta } {
  return { ...plan, saved: { name: meta.name?.trim() || undefined, paused: meta.paused === true } };
}

// ---------------------------------------------------------------- alerts

export interface SearchRunRow {
  id: string; search_id: string; status: string;
  stats: Record<string, unknown> | null;
  started_at: string | null; finished_at: string | null; created_at: string;
}

export interface AlertItem {
  id: string;
  kind: 'search_due' | 'run_done' | 'run_failed' | 'new_leads' | 'grant_closing';
  severity: 'info' | 'warn' | 'urgent';
  title: string;
  detail: string;
  href: string;
}

export interface AlertInput {
  searches: Search[];
  runs: SearchRunRow[];
  leads: Pick<Lead, 'id' | 'name' | 'classification' | 'first_seen_at'>[];
  grants: Grant[];
  trackedGrantKeys: Set<string>;
  now?: Date;
  /** How far back run/new-lead alerts look. Default 7 days. */
  windowDays?: number;
  grantWindowDays?: number;
}

export function buildAlerts(input: AlertInput): AlertItem[] {
  const now = input.now ?? new Date();
  const windowMs = (input.windowDays ?? 7) * DAY;
  const grantWindow = input.grantWindowDays ?? 21;
  const alerts: AlertItem[] = [];
  const byId = new Map(input.searches.map((s) => [s.id, s]));

  for (const s of input.searches) {
    if (isDue(s, now)) {
      alerts.push({
        id: `due:${s.id}`, kind: 'search_due', severity: 'warn',
        title: `Saved search due: ${searchName(s)}`,
        detail: `${scheduleOf(s)} schedule — press Run now on Searches. Schedules flag in-app only; nothing runs or emails while you are away.`,
        href: '/searches',
      });
    }
  }

  // Latest finished run per search, inside the window.
  const latest = new Map<string, SearchRunRow>();
  for (const r of input.runs) {
    if (!['done', 'partial', 'failed'].includes(r.status)) continue;
    const at = new Date(r.finished_at ?? r.created_at).getTime();
    if (now.getTime() - at > windowMs || at > now.getTime() + DAY) continue;
    const prev = latest.get(r.search_id);
    if (!prev || at > new Date(prev.finished_at ?? prev.created_at).getTime()) latest.set(r.search_id, r);
  }
  for (const r of latest.values()) {
    const name = byId.get(r.search_id) ? searchName(byId.get(r.search_id)!) : 'a saved search';
    if (r.status === 'failed') {
      alerts.push({
        id: `run:${r.id}`, kind: 'run_failed', severity: 'urgent',
        title: `Run failed: ${name}`,
        detail: String((r.stats as { error?: unknown })?.error ?? 'Open Searches and run it again; per-source errors are shown there.'),
        href: '/searches',
      });
    } else {
      const fresh = Number((r.stats as { new_leads?: unknown })?.new_leads ?? 0);
      alerts.push({
        id: `run:${r.id}`, kind: 'run_done', severity: 'info',
        title: `Run ${r.status}: ${name}`,
        detail: `${fresh} new lead${fresh === 1 ? '' : 's'} since the previous run.`,
        href: '/leads',
      });
    }
  }

  const freshLeads = input.leads.filter((l) =>
    l.classification !== 'grant' &&
    now.getTime() - new Date(l.first_seen_at).getTime() <= windowMs &&
    new Date(l.first_seen_at).getTime() <= now.getTime() + DAY);
  if (freshLeads.length) {
    alerts.push({
      id: 'new-leads', kind: 'new_leads', severity: 'info',
      title: `${freshLeads.length} new lead${freshLeads.length === 1 ? '' : 's'} in the last ${input.windowDays ?? 7} days`,
      detail: freshLeads.slice(0, 3).map((l) => l.name).join(' · '),
      href: '/leads',
    });
  }

  const closing = input.grants
    .map((g) => ({ g, d: daysLeft(parseDeadline(g.rolling_or_deadline), now) }))
    .filter(({ g, d }) => isOpen(g, now) && d !== null && d >= 0 && d <= grantWindow)
    .sort((a, b) => (a.d ?? 999) - (b.d ?? 999) ||
      Number(input.trackedGrantKeys.has(grantKey(b.g))) - Number(input.trackedGrantKeys.has(grantKey(a.g))));
  for (const { g, d } of closing) {
    const tracked = input.trackedGrantKeys.has(grantKey(g));
    alerts.push({
      id: `grant:${grantKey(g)}`, kind: 'grant_closing',
      severity: (d ?? 99) <= 7 ? 'urgent' : 'warn',
      title: `Grant closing in ${d} day${d === 1 ? '' : 's'}: ${g.program}`,
      detail: `${g.funder} · ${g.amount} · ${tracked ? 'tracked in this workspace' : 'not tracked yet'} — verify deadline on the programme page.`,
      href: '/grants',
    });
  }

  const rank = { urgent: 0, warn: 1, info: 2 } as const;
  return alerts.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

// ---------------------------------------------------------------- export

export type ExportRow = Record<string, string | number | boolean | null | undefined>;

/** CSV cell: quote when needed, double quotes, neutralise formula injection. */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // spreadsheet formula guard
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export function toCsv(rows: ExportRow[], columns: string[]): string {
  const lines = [columns.map(csvCell).join(',')];
  for (const r of rows) lines.push(columns.map((c) => csvCell(r[c])).join(','));
  return lines.join('\r\n') + '\r\n';
}

export interface DncRow { match_type: string; value: string }

export function isDoNotContact(
  lead: Pick<Lead, 'name' | 'website_url' | 'domain'>, dnc: DncRow[],
): boolean {
  return dnc.some((d) => {
    const v = d.value.trim().toLowerCase();
    if (!v) return false;
    if (d.match_type === 'name') return lead.name.trim().toLowerCase() === v;
    const url = (lead.website_url ?? '').toLowerCase();
    const domain = (lead.domain ?? '').toLowerCase();
    return url.includes(v) || domain === v.replace(/^www\./, '');
  });
}

export const LEAD_EXPORT_COLUMNS = [
  'name', 'kind', 'classification', 'stage', 'score', 'country', 'website_url',
  'sources', 'do_not_contact', 'first_seen_at', 'last_seen_at',
  'evidence_urls', 'evidence_quotes', 'evidence_published_at',
];

export function leadExportRows(
  leads: Lead[], evidence: Record<string, Evidence[]>, dnc: DncRow[],
): ExportRow[] {
  return leads.map((l) => {
    const ev = evidence[l.id] ?? [];
    return {
      name: l.name, kind: l.kind, classification: l.classification ?? '',
      stage: l.stage, score: l.score ?? '', country: l.country ?? '',
      website_url: l.website_url ?? '', sources: (l.source_keys ?? []).join('; '),
      do_not_contact: isDoNotContact(l, dnc) ? 'yes' : 'no',
      first_seen_at: l.first_seen_at, last_seen_at: l.last_seen_at,
      evidence_urls: ev.map((e) => e.url).join(' ; '),
      evidence_quotes: ev.map((e) => e.quote).join(' ; '),
      evidence_published_at: ev.map((e) => e.published_at ?? 'date unknown').join(' ; '),
    };
  });
}

export const GRANT_EXPORT_COLUMNS = [
  'name', 'stage', 'score', 'amount', 'deadline', 'decision_timeline',
  'programme_url', 'eligible_countries', 'do_not_contact', 'next_action',
  'first_seen_at', 'evidence_urls',
];

export function grantExportRows(
  tracked: Lead[], evidence: Record<string, Evidence[]>, dnc: DncRow[],
): ExportRow[] {
  return tracked
    .filter((l) => l.classification === 'grant')
    .map((l) => {
      const m = (l.metadata ?? {}) as Record<string, unknown>;
      const ev = evidence[l.id] ?? [];
      return {
        name: l.name, stage: l.stage, score: l.score ?? '',
        amount: String(m.amount ?? ''), deadline: String(m.deadline ?? ''),
        decision_timeline: String(m.decision_timeline ?? ''),
        programme_url: l.website_url ?? '',
        eligible_countries: String(m.country ?? m.nigeria_eligible ?? ''),
        do_not_contact: isDoNotContact(l, dnc) ? 'yes' : 'no',
        next_action: String(m.next_action ?? ''),
        first_seen_at: l.first_seen_at,
        evidence_urls: ev.map((e) => e.url).join(' ; ') || (l.website_url ?? ''),
      };
    });
}

/** Browser download helper (client-side only; data never leaves the device). */
export function downloadText(filename: string, text: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const exportFilename = (kind: string, ext: string, now = new Date()) =>
  `lead-agent-${kind}-${now.toISOString().slice(0, 10)}.${ext}`;
