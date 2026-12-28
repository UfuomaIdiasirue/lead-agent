/** The site's own daily search results, shared with every user. Not checked by a person. */
export type FindKind = 'grant' | 'credits' | 'investor' | 'accelerator' | 'scholarship' | 'embassy_grant' | 'tender';
export interface DailyFind {
  id: string; kind: FindKind; title: string; url: string; site: string; summary: string;
  amount: string | null; deadline: string | null; rolling: boolean; first_seen_at: string;
}
export const FIND_LABEL: Record<FindKind, string> = {
  grant: 'Grant', credits: 'Free credits', investor: 'Investor', accelerator: 'Accelerator',
  scholarship: 'Scholarship', embassy_grant: 'Embassy grant', tender: 'Bid or tender',
};

const urlKey = (raw: string): string => {
  try { const u = new URL(raw); return `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/$/, '')}`; } catch { return raw; }
};
export interface FindView { query?: string; country?: string | null; checkedUrls: string[]; today?: string }

/** Open ones not already in the checked list. Those naming the chosen country come first, then the newest. */
export function visibleFinds(finds: DailyFind[], v: FindView): DailyFind[] {
  const today = v.today ?? new Date().toISOString().slice(0, 10);
  const checked = new Set(v.checkedUrls.map(urlKey));
  const words = (v.query ?? '').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)?.filter((w) => !['grant', 'grants', 'for', 'the', 'and'].includes(w)) ?? [];
  const text = (f: DailyFind) => `${f.title} ${f.summary} ${f.site} ${FIND_LABEL[f.kind]}`.toLowerCase();
  const names = (f: DailyFind) => (v.country && text(f).includes(v.country.toLowerCase()) ? 1 : 0);
  return finds
    .filter((f) => /^https?:\/\//.test(f.url) && !checked.has(urlKey(f.url)))
    .filter((f) => !f.deadline || f.deadline >= today)
    .filter((f) => words.every((w) => text(f).includes(w)))
    .sort((a, b) => names(b) - names(a) || b.first_seen_at.localeCompare(a.first_seen_at));
}
