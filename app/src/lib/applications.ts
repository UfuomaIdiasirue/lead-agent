/** What was started or applied for, so nothing is applied for twice. The database refuses repeats too. */
export type ApplicationStatus = 'started' | 'applied';
export type ApplicationKind = 'grant' | 'job' | 'investor';
export interface Application {
  id: string; kind: ApplicationKind; item_key: string; link_key: string | null; title: string; funder: string; url: string;
  status: ApplicationStatus; started_at: string; applied_at: string | null;
}
export interface Applyable { kind: ApplicationKind; itemKey: string; title: string; funder: string; url: string }

/** One page, however it was linked: no www, no tracking words, no trailing slash. Null when it is a general page. */
export function linkKey(raw: string): string | null {
  try {
    const u = new URL(raw);
    const kept = [...u.searchParams].filter(([k]) => !/^(utm_.*|ref|fbclid|gclid|source)$/i.test(k)).sort(([a], [b]) => a.localeCompare(b));
    const path = u.pathname.replace(/\/+$/, '');
    // A home page or a general careers page is not one job or one grant.
    if (!kept.length && (!path || /\/(careers?|jobs?|vacancies|openings|join-?us|work-with-us)$/i.test(path))) return null;
    return `${u.hostname.toLowerCase().replace(/^www\./, '')}${path}${kept.length ? `?${kept.map(([k, v]) => `${k}=${v}`).join('&')}` : ''}`;
  } catch { return null; }
}

/** Links used by more than one programme, such as a listing page. These cannot tell programmes apart. */
export function sharedLinks(urls: string[]): Set<string> {
  const seen = new Set<string>(); const shared = new Set<string>();
  for (const url of urls) { const k = linkKey(url); if (!k) continue; if (seen.has(k)) shared.add(k); seen.add(k); }
  return shared;
}
export const matchLink = (url: string, shared: Set<string>): string | null => {
  const k = linkKey(url);
  return k && !shared.has(k) ? k : null;
};

/** The saved record for this programme, matched by its own key or its official link. Applied beats started. */
export function findApplication(list: Application[], item: Pick<Applyable, 'itemKey' | 'url'>, shared: Set<string>): Application | null {
  const link = matchLink(item.url, shared);
  const hits = list.filter((a) => a.item_key === item.itemKey || (link !== null && a.link_key === link));
  return hits.find((a) => a.status === 'applied') ?? hits[0] ?? null;
}

/** A job is the same job when the role and company match, however it was found. */
export const jobKey = (name: string): string => `job:${name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 200)}`;
export const jobName = (role: string, company: string): string => [role.trim(), company.trim()].filter(Boolean).join(' at ');

/** Plain words for the one setup state. No file names, no tech talk. */
export const APPLIED_NOT_ON_MESSAGE =
  'The Applied list is not switched on yet. Ask the site owner to switch it on, then reload this page.';
export const APPLIED_EMPTY_MESSAGE =
  'Nothing here yet. When you apply for a grant, job or investor, press "I applied" and it will show here, so you never apply twice.';

/** True only when the applications table really is missing. When the
 *  table exists (even empty), this is false and no setup message shows. */
export function isMissingApplicationsTable(error: unknown): boolean {
  const e = (error ?? {}) as { code?: unknown; message?: unknown };
  const code = String(e.code ?? '');
  if (code === '42P01' || code === 'PGRST205') return true;
  const message = String(e.message ?? '').toLowerCase();
  return message.includes('applications')
    && (message.includes('does not exist') || message.includes('schema cache')
      || message.includes('could not find the table'));
}

/** How a load result maps to what the page shows. */
export function applicationsLoadState(
  list: Application[] | null, error?: unknown,
): 'ready' | 'off' | 'error' {
  if (error) return isMissingApplicationsTable(error) ? 'off' : 'error';
  return list ? 'ready' : 'off';
}
