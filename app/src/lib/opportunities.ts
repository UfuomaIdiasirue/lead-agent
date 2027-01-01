/**
 * Phase 2 slice 1: Opportunity Radar — Investor Finder + Accelerator
 * Finder + opportunities calendar. Curated seed checked 2026-12-23.
 * All countries by default; unknown amounts/deadlines stay unknown.
 */
import { parseDeadline, daysLeft, grantKey, isOpen as grantOpen, type Grant } from './grants';
import { formatDate, plainLabel, plural } from './format';
import { plainDatesInText } from './grantCountries';

export type OppKind = 'investor' | 'accelerator' | 'grant_giver' | 'tender_portal' | 'scholarship' | 'embassy_grant';
export interface Opportunity {
  kind: OppKind; name: string; org: string; focus: string; stage: string;
  amount: string; deadline: string; eligibility: string; country: string;
  status: string; fit: number; fit_notes: string; url: string; date_checked: string;
}
export const OPP_CHECKED = '2026-12-23';

/** Plain label for a kind: embassy_grant -> "Embassy grant", never raw code. */
export function oppKindLabel(kind: string | null | undefined): string {
  const known: Record<string, string> = {
    investor: 'Investor', accelerator: 'Accelerator', grant_giver: 'Grant giver',
    tender_portal: 'Tender', tender: 'Tender', scholarship: 'Scholarship',
    embassy_grant: 'Embassy grant', grant: 'Grant',
  };
  return known[String(kind ?? '')] ?? plainLabel(kind);
}
/** Focus/stage label with correct casing: AI and SaaS, never Ai / Saa s. */
export function oppFocusLabel(value: string | null | undefined): string {
  const raw = String(value ?? '').trim();
  if (/^ai$/i.test(raw)) return 'AI';
  if (/^saas$/i.test(raw)) return 'SaaS';
  return plainLabel(raw).replace(/\bAi\b/g, 'AI').replace(/\bSaa s\b/gi, 'SaaS');
}
/**
 * Plain display text for an opportunity card: correct AI/SaaS casing,
 * plain dates instead of ISO dates, proper plurals ("closes today", never
 * "0 day(s)"), no tech talk, and fit wording for the current business —
 * a note written for another product (Staycai, BestieConnect...) is shown
 * for this workspace, or neutrally as "your business".
 */
export function oppPlainText(value: string | null | undefined, businessName?: string | null): string {
  const business = String(businessName ?? '').trim() || 'your business';
  return plainDatesInText(String(value ?? ''))
    .replace(/\s*\|\s*/g, ' · ')
    .replace(/(\d[\d,]*)\s*([A-Za-z]+)\(s\)/g, (_m, n: string, w: string) =>
      plural(Number(n.replace(/,/g, '')), w))
    .replace(/\bcloses in 0 days?\b/gi, 'closes today')
    .replace(/\b0 days? (left|remaining)\b/gi, 'closes today')
    .replace(/\b1 days\b/g, '1 day')
    .replace(/\bAi\b/g, 'AI')
    .replace(/\bSaa s\b/gi, 'SaaS')
    .replace(/\bSaas\b/g, 'SaaS')
    .replace(/\b(server-side|scraping|scrape[sd]?|403|HTML|backend|frontend)\b/gi, 'web page')
    .replace(/\bAPI\b/g, 'connection')
    .replace(/\bSupabase\b/g, 'our system')
    .replace(/\bembassy_grant\b/gi, 'Embassy grant')
    .replace(/\bbestieconnect\b/gi, 'BestieConnect')
    .replace(/\bfit for (staycai|bestieconnect|lead agent|preaching nuggets|value paddy)\b/gi,
      (m, name: string) => (business.toLowerCase() === name.toLowerCase() ? m : `Fit for ${business}`))
    .replace(/\s+/g, ' ').trim();
}
/** Checked date in plain words; unstated stays unstated. */
export const oppCheckedLabel = (o: Pick<Opportunity, 'date_checked'>): string =>
  o.date_checked ? formatDate(o.date_checked) : 'not stated';
export const isTenderOpp = (o: Pick<Opportunity, 'kind' | 'name' | 'focus' | 'eligibility'>): boolean =>
  o.kind === 'tender_portal'
  || /\b(tenders?|request for proposals?|rfp|invitation to bid|procurement (notice|process|opportunit\w+|portal|deadline))\b/i
    .test(`${o.name} ${o.focus} ${o.eligibility}`);
/** Where an opportunity belongs: tenders/grants/scholarships/embassy grants
 *  go to Grants, investors to Investors — none of them are sales leads. */
export function oppRoute(o: Opportunity): { category: 'grants' | 'investors'; label: string; isTender: boolean } {
  const tender = isTenderOpp(o);
  if (tender) return { category: 'grants', label: 'Tender', isTender: true };
  if (o.kind === 'investor' || o.kind === 'accelerator') {
    return { category: 'investors', label: oppKindLabel(o.kind), isTender: false };
  }
  return { category: 'grants', label: oppKindLabel(o.kind), isTender: false };
}
/** Nigeria eligibility from stated places only: Nigeria/Africa/worldwide
 *  stated = yes; EU-only and similar = no; unstated = check first. */
export function oppNigeriaStatus(o: Pick<Opportunity, 'country' | 'eligibility'>): 'yes' | 'no' | 'check' {
  const t = `${o.country} ${o.eligibility}`.toLowerCase();
  if (/\b(nigeria|nigerian|africa|african|worldwide|global|any country|all countries)\b/.test(t)
    && !/\bnigeria\b[^.]{0,30}\b(not|excluded|ineligible)\b/.test(t)) return 'yes';
  if (/\b(eu|european union|southern mediterranean|asean|caribbean|latin america|united states|united kingdom|canada|australia|india|brazil|kenya|ghana|south africa)\b/.test(t)) return 'no';
  return 'check';
}
export { parseDeadline, daysLeft };

export const oppKey = (o: Opportunity) =>
  `opp:${o.kind}:` + `${o.org}-${o.name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 110);
export const oppOpen = (o: Opportunity, today = new Date()) => o.status === 'open' && !(daysLeft(parseDeadline(o.deadline), today) !== null && daysLeft(parseDeadline(o.deadline), today)! < 0);
export const oppExpired = (o: Opportunity, today = new Date()) => { const d = daysLeft(parseDeadline(o.deadline), today); return d !== null && d < 0; };
export type OppCountry = 'all' | 'worldwide' | 'africa' | 'nigeria' | 'unknown';
export function oppCountryMatches(o: Opportunity, c: OppCountry): boolean {
  const t = `${o.country} ${o.eligibility}`.toLowerCase();
  if (c === 'all') return true;
  if (c === 'worldwide') return /worldwide|global|any country|all countries|remote/.test(t);
  if (c === 'africa') return /africa|nigeria/.test(t);
  if (c === 'nigeria') return /nigeria/.test(t);
  return /unknown/.test(o.country.toLowerCase());
}
export interface OppFilters {
  tab: 'all' | OppKind; query: string; country: OppCountry;
  stage: string; focus: string; openOnly: boolean; trackedOnly: boolean;
}
export function filterOpps(list: Opportunity[], f: OppFilters, tracked: Set<string>): Opportunity[] {
  const q = f.query.trim().toLowerCase();
  return list.filter((o) => {
    if (f.tab !== 'all' && o.kind !== f.tab) return false;
    if (f.openOnly && !oppOpen(o)) return false;
    if (!oppCountryMatches(o, f.country)) return false;
    if (f.stage && !o.stage.toLowerCase().includes(f.stage.toLowerCase())) return false;
    if (f.focus && !`${o.focus} ${o.fit_notes}`.toLowerCase().includes(f.focus.toLowerCase())) return false;
    if (f.trackedOnly && !tracked.has(oppKey(o))) return false;
    if (q && !`${o.name} ${o.org} ${o.focus} ${o.fit_notes} ${o.eligibility}`.toLowerCase().includes(q)) return false;
    return true;
  });
}
export type OppSort = 'deadline' | 'fit';
export function sortOpps(list: Opportunity[], sort: OppSort, today = new Date()): Opportunity[] {
  const arr = [...list];
  if (sort === 'fit') return arr.sort((a, b) => b.fit - a.fit || a.name.localeCompare(b.name));
  return arr.sort((a, b) => {
    const da = daysLeft(parseDeadline(a.deadline), today);
    const db = daysLeft(parseDeadline(b.deadline), today);
    const ka = da === null ? 9999 : da < 0 ? 9000 - da : da;
    const kb = db === null ? 9999 : db < 0 ? 9000 - db : db;
    return ka - kb || b.fit - a.fit;
  });
}
export function closingSoonOpps(list: Opportunity[], within = 30, today = new Date()): Opportunity[] {
  return sortOpps(list.filter((o) => {
    const d = daysLeft(parseDeadline(o.deadline), today);
    return oppOpen(o) && d !== null && d >= 0 && d <= within;
  }), 'deadline', today);
}
export function oppNextAction(o: Opportunity, today = new Date()): string {
  const d = daysLeft(parseDeadline(o.deadline), today);
  if (!oppOpen(o)) return 'Status not confirmed open at last check — verify on the official page first.';
  if (d !== null && d < 0) return 'Deadline passed since last check — verify if a new cohort/round opened.';
  if (d === 0) return 'Urgent: closes today. Verify eligibility now, then prepare application/pitch.';
  if (d !== null && d <= 14) return `Urgent: about ${plural(d, 'day')} left. Verify eligibility today, then prepare application/pitch.`;
  if (/rolling/i.test(o.deadline)) return 'Rolling — prepare pitch when ready; verify still accepting first.';
  return 'Verify deadline, stage and eligibility on the official page, then prepare.';
}

// ---- calendar: opportunities + grants (tracked flagged) grouped by month
export interface CalendarItem {
  key: string; title: string; org: string; kind: string; date: Date;
  days: number; amount: string; url: string; tracked: boolean; href: string;
}
export function buildCalendar(
  opps: Opportunity[], trackedOppKeys: Set<string>,
  grants: Grant[] = [], trackedGrantKeys: Set<string> = new Set(),
  today = new Date(),
): { month: string; items: CalendarItem[] }[] {
  const items: CalendarItem[] = [];
  for (const o of opps) {
    const date = parseDeadline(o.deadline); const d = daysLeft(date, today);
    if (!date || d === null || d < 0) continue;
    items.push({ key: oppKey(o), title: o.name, org: o.org, kind: o.kind, date, days: d,
      amount: o.amount, url: o.url, tracked: trackedOppKeys.has(oppKey(o)), href: '/opportunities' });
  }
  for (const g of grants) {
    if (!grantOpen(g, today)) continue;
    const date = parseDeadline(g.rolling_or_deadline); const d = daysLeft(date, today);
    if (!date || d === null || d < -30) continue;
    items.push({ key: grantKey(g), title: g.program, org: g.funder, kind: 'grant', date, days: d,
      amount: g.amount, url: g.url, tracked: trackedGrantKeys.has(grantKey(g)), href: '/grants' });
  }
  items.sort((a, b) => a.date.getTime() - b.date.getTime());
  const groups = new Map<string, CalendarItem[]>();
  for (const it of items) {
    const month = it.date.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    (groups.get(month) ?? groups.set(month, []).get(month)!).push(it);
  }
  return [...groups.entries()].map(([month, list]) => ({ month, items: list }));
}

export const OPP_EXPORT_COLUMNS = ['kind', 'name', 'org', 'focus', 'stage', 'amount',
  'deadline', 'eligibility', 'country', 'status', 'fit', 'fit_notes', 'url', 'date_checked', 'tracked'];
export function oppExportRows(list: Opportunity[], tracked: Set<string>) {
  return list.map((o) => ({ ...o, kind_label: oppRoute(o).label, route: oppRoute(o).category, tracked: tracked.has(oppKey(o)) ? 'yes' : 'no' }));
}
