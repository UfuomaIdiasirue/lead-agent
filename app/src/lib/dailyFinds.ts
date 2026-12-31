/** The site's own daily search results, shared with every user. Not checked by a person. */
import { COUNTRIES, REGIONS } from './grantCountries';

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
export interface FindView { query?: string; country?: string | null; checkedUrls: string[]; checkedTitles?: string[]; today?: string }

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const REGION_WORDS = [
  'caribbean', 'latin america', 'south america', 'north america', 'europe', 'european union',
  'eu', 'asia', 'asean', 'middle east', 'oceania', 'pacific', 'mediterranean', 'balkans',
];
const DEMONYMS = [
  'indian', 'european', 'american', 'british', 'canadian', 'australian', 'chinese', 'japanese',
  'korean', 'german', 'french', 'spanish', 'dutch', 'kenyan', 'ghanaian', 'egyptian', 'moroccan',
];
const OTHER_PLACES = [...REGION_WORDS, ...DEMONYMS, ...COUNTRIES.map((c) => c.toLowerCase())];
const placeReCache = new Map<string, { other: RegExp; eligibility: RegExp }>();
const placeRes = (country: string) => {
  let hit = placeReCache.get(country);
  if (!hit) {
    const own = new Set([country.toLowerCase(),
      ...(REGIONS.Africa.includes(country) ? ['africa', 'african'] : [])]);
    const places = OTHER_PLACES.filter((p) => !own.has(p)).sort((a, b) => b.length - a.length);
    const alt = places.map(escapeRe).join('|');
    hit = {
      other: new RegExp(`\\b(${alt})\\b`, 'i'),
      eligibility: new RegExp(
        `\\b(for|in|from|based in|residents? of|citizens? of|eligible countries:?|open to|applicants? (in|from))\\s+(the\\s+)?(${alt})\\b`, 'i'),
    };
    placeReCache.set(country, hit);
  }
  return hit;
};

/**
 * Where a newly found (unchecked) item belongs for the chosen country:
 * - "yes": it names the country, its region (Africa for Nigeria) or worldwide.
 * - "no": it names only other places — a Caribbean or India item must not
 *   sit in the Nigeria view, even without the word "only".
 * - "check": no place stated at all — shown below, labelled not checked.
 * Nothing is deleted; this only decides which view shows it.
 */
export function findCountryStatus(
  f: Pick<DailyFind, 'title' | 'summary' | 'site'>, country: string,
): 'yes' | 'check' | 'no' {
  const all = `${f.title} ${f.summary} ${f.site}`;
  const headline = `${f.title} ${f.site}`;
  const inAfrica = REGIONS.Africa.includes(country);
  const demonym = ({ Nigeria: 'nigerian', Kenya: 'kenyan', Ghana: 'ghanaian', India: 'indian' } as Record<string, string>)[country];
  if (new RegExp(`\\b(${escapeRe(country)}${demonym ? `|${demonym}` : ''}|worldwide|global|any country|all countries|no country restriction${inAfrica ? '|africa|african|west africa|sub-saharan' : ''})\\b`, 'i').test(all)) {
    return 'yes';
  }
  const { other, eligibility: eligibilityContext } = placeRes(country);
  // Another place in the headline, or tied to eligibility in the summary
  // ("for Kenya", "Indian residents", "based in India"), rules it out here.
  if (other.test(headline)) return 'no';
  if (eligibilityContext.test(f.summary) || /\bonly\b/i.test(all) && other.test(all)) return 'no';
  return 'check';
}

export function normalizeFindTitle(title: string): string {
  return String(title ?? '').toLowerCase()
    .replace(/\b(20\d\d|grant|grants|programme|program|funding|opportunity|call|applications?|open|deadline)\b/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 2)
    .map((w) => w.replace(/s$/, '')).sort().join(' ');
}
function baseFinds(finds: DailyFind[], v: FindView): DailyFind[] {
  const today = v.today ?? new Date().toISOString().slice(0, 10);
  const checked = new Set(v.checkedUrls.map(urlKey));
  const checkedTitles = new Set((v.checkedTitles ?? []).map(normalizeFindTitle).filter(Boolean));
  const checkedTokenSets = [...checkedTitles].map((t) => new Set(t.split(' ').filter(Boolean)));
  const matchesChecked = (title: string): boolean => {
    const key = normalizeFindTitle(title);
    if (!key) return false;
    if (checkedTitles.has(key)) return true;
    const tokens = new Set(key.split(' ').filter(Boolean));
    // Mohamed bin Zayed repeats: same distinctive words, different
    // suffix/word order/url — containment either way is one grant.
    return checkedTokenSets.some((checked) => {
      if (checked.size < 3 || tokens.size < 3) return false;
      let inter = 0;
      for (const x of tokens) if (checked.has(x)) inter += 1;
      return inter >= 3 && inter / Math.min(tokens.size, checked.size) >= 0.7;
    });
  };
  const words = (v.query ?? '').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)?.filter((w) => !['grant', 'grants', 'for', 'the', 'and'].includes(w)) ?? [];
  const text = (f: DailyFind) => `${f.title} ${f.summary} ${f.site} ${FIND_LABEL[f.kind]}`.toLowerCase();
  return finds
    .filter((f) => /^https?:\/\//.test(f.url) && !checked.has(urlKey(f.url))
      && !matchesChecked(f.title))
    .filter((f) => !f.deadline || f.deadline >= today)
    .filter((f) => words.every((w) => text(f).includes(w)));
}

/** How many newly found items the chosen-country view hides because they
 *  name only other places. For an honest "X hidden" note; data is kept. */
export function countHiddenFindsForCountry(finds: DailyFind[], v: FindView): number {
  if (!v.country) return 0;
  return baseFinds(finds, v).filter((f) => findCountryStatus(f, v.country!) === 'no').length;
}

/**
 * Open ones not already in the checked list. In a country view, items for
 * that country come first, then place-unstated ones; items naming only
 * other countries or regions are hidden in that view (never deleted).
 */
export function visibleFinds(finds: DailyFind[], v: FindView): DailyFind[] {
  const rank = (f: DailyFind) => (!v.country ? 0
    : findCountryStatus(f, v.country) === 'yes' ? 0 : 1);
  const seen = new Set<string>();
  return baseFinds(finds, v)
    .filter((f) => !v.country || findCountryStatus(f, v.country) !== 'no')
    .sort((a, b) => rank(a) - rank(b) || b.first_seen_at.localeCompare(a.first_seen_at))
    .filter((f) => {
      const titleKey = normalizeFindTitle(f.title);
      const keys = [`url:${urlKey(f.url)}`,
        ...(titleKey.split(' ').filter(Boolean).length >= 2 ? [`title:${titleKey}`] : [])];
      if (keys.some((k) => seen.has(k))) return false;
      keys.forEach((k) => seen.add(k)); return true;
    });
}
