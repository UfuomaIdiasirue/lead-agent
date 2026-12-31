/** Pure alert rules shared by the alerts worker and its tests.
 *  No phone push: channels are email, browser and the in-app inbox. */

export const REMINDER_DAYS = [30, 14, 7, 1] as const;

export interface AlertPrefs {
  email: boolean;
  browser: boolean;
  competitor: boolean;
}

export interface SetupCentreAlerts {
  alerts: AlertPrefs;
  deadlines: { name: string; date: string }[];
}

export interface AlertRow {
  workspace_id: string;
  user_id: string;
  kind: 'deadline' | 'competitor';
  dedupe_key: string;
  title: string;
  channel: 'email' | 'browser' | 'inbox';
  status: 'queued';
  due_at: string;
}

/** Read only the alert fields from businesses.icp.sync.setupCentre.
 *  Anything malformed is ignored, never guessed. */
export function readSetupCentreAlerts(icp: unknown): SetupCentreAlerts {
  const empty: SetupCentreAlerts = {
    alerts: { email: false, browser: false, competitor: false },
    deadlines: [],
  };
  if (!icp || typeof icp !== 'object' || Array.isArray(icp)) return empty;
  const sync = (icp as { sync?: unknown }).sync;
  if (!sync || typeof sync !== 'object' || Array.isArray(sync)) return empty;
  const entry = (sync as Record<string, unknown>).setupCentre;
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return empty;
  const value = (entry as { value?: unknown }).value;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return empty;
  const state = value as { alerts?: unknown; deadlines?: unknown };
  const rawAlerts = state.alerts && typeof state.alerts === 'object' && !Array.isArray(state.alerts)
    ? state.alerts as Record<string, unknown> : {};
  const deadlines = Array.isArray(state.deadlines)
    ? state.deadlines.flatMap((d) => {
        if (!d || typeof d !== 'object' || Array.isArray(d)) return [];
        const row = d as Record<string, unknown>;
        const name = typeof row.name === 'string' ? row.name.trim().slice(0, 160) : '';
        const date = typeof row.date === 'string' ? row.date.trim() : '';
        return name && /^\d{4}-\d{2}-\d{2}$/.test(date) ? [{ name, date }] : [];
      }).slice(0, 100)
    : [];
  return {
    alerts: {
      email: rawAlerts.email === true,
      browser: rawAlerts.browser === true,
      competitor: rawAlerts.competitor === true,
    },
    deadlines,
  };
}

/** Whole days from today (UTC) to a YYYY-MM-DD deadline. */
export function daysUntil(date: string, today = new Date()): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const target = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const check = new Date(target);
  if (check.getUTCFullYear() !== Number(match[1])
    || check.getUTCMonth() !== Number(match[2]) - 1
    || check.getUTCDate() !== Number(match[3])) return null;
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((target - start) / 86400000);
}

export function dueReminders(
  deadlines: { name: string; date: string }[],
  today = new Date(),
): { name: string; date: string; days: number }[] {
  const seen = new Set<string>();
  return deadlines.flatMap((d) => {
    const days = daysUntil(d.date, today);
    if (days === null || !(REMINDER_DAYS as readonly number[]).includes(days)) return [];
    const key = `${d.name.toLowerCase()}|${d.date}|${days}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ name: d.name, date: d.date, days }];
  });
}

/** Email only with explicit opt-in AND a verified connected mailbox.
 *  Otherwise browser when chosen, else the in-app inbox. */
export function alertChannel(prefs: AlertPrefs, mailboxConnected: boolean): AlertRow['channel'] {
  if (prefs.email && mailboxConnected) return 'email';
  if (prefs.browser) return 'browser';
  return 'inbox';
}

export function deadlineAlertRows(input: {
  workspaceId: string;
  businessId: string;
  userId: string;
  deadlines: { name: string; date: string }[];
  prefs: AlertPrefs;
  mailboxConnected: boolean;
  today?: Date;
}): AlertRow[] {
  const today = input.today ?? new Date();
  const channel = alertChannel(input.prefs, input.mailboxConnected);
  return dueReminders(input.deadlines, today).map((r) => ({
    workspace_id: input.workspaceId,
    user_id: input.userId,
    kind: 'deadline' as const,
    dedupe_key: `deadline:${input.businessId}:${r.name.toLowerCase()}:${r.date}:${r.days}`,
    title: `${r.name} closes in ${r.days} day${r.days === 1 ? '' : 's'} (${r.date})`,
    channel,
    status: 'queued' as const,
    due_at: today.toISOString(),
  }));
}

export interface CompetitorLead {
  id: string;
  name: string;
  score: number | null;
  classification: string | null;
  first_seen_at: string | null;
}

/** High-priority competitor alerts come only from real saved competitor
 *  leads first seen in the last 48 hours with a strong score. */
export function competitorAlertRows(input: {
  workspaceId: string;
  businessId: string;
  userId: string;
  leads: CompetitorLead[];
  prefs: AlertPrefs;
  mailboxConnected: boolean;
  today?: Date;
}): AlertRow[] {
  if (!input.prefs.competitor) return [];
  const today = input.today ?? new Date();
  const channel = alertChannel(input.prefs, input.mailboxConnected);
  const seen = new Set<string>();
  return input.leads.flatMap((lead) => {
    if (lead.classification !== 'competitor' || (lead.score ?? 0) < 80) return [];
    const firstSeen = lead.first_seen_at ? Date.parse(lead.first_seen_at) : Number.NaN;
    if (Number.isNaN(firstSeen) || today.getTime() - firstSeen > 48 * 3600000 || firstSeen > today.getTime()) return [];
    const name = String(lead.name ?? '').trim().slice(0, 160);
    if (!name || seen.has(lead.id)) return [];
    seen.add(lead.id);
    return [{
      workspace_id: input.workspaceId,
      user_id: input.userId,
      kind: 'competitor' as const,
      dedupe_key: `competitor:${input.businessId}:${lead.id}`,
      title: `Competitor change to check: ${name}`,
      channel,
      status: 'queued' as const,
      due_at: today.toISOString(),
    }];
  }).slice(0, 20);
}

export function dedupeAlertRows(rows: AlertRow[]): AlertRow[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = `${row.workspace_id}|${row.user_id}|${row.dedupe_key}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Constant-time secret comparison (lengths still leak, values do not). */
export function secretMatches(given: string | null, expected: string): boolean {
  if (!given || !expected || given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

export function alertEmailBody(title: string): string {
  return [
    'Hello,',
    '',
    title,
    '',
    'Open Lead Agent and check Finish setup for the full alert list.',
    'You asked for email reminders in Lead Agent. Turn Email reminders off in Finish setup to stop these.',
  ].join('\n');
}
