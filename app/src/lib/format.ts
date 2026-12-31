const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const numberFmt = new Intl.NumberFormat('en-GB');

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return 'Date unknown';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unknown' : dateFmt.format(date);
}
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return 'Date unknown';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unknown' : dateTimeFmt.format(date);
}
export function formatNumber(value: number): string { return numberFmt.format(value); }

const IRREGULAR_PLURALS: Record<string, string> = {
  person: 'people', search: 'searches', business: 'businesses',
  company: 'companies', opportunity: 'opportunities', category: 'categories',
  class: 'classes', watch: 'watches', day: 'days',
};
/** "1 search", "2 searches", "1 person", "2 people" — never "1 searches". */
export function plural(count: number, singular: string, pluralForm?: string): string {
  const many = pluralForm ?? IRREGULAR_PLURALS[singular.toLowerCase()]
    ?? (/(?:s|x|z|ch|sh)$/i.test(singular) ? `${singular}es`
      : /[^aeiou]y$/i.test(singular) ? `${singular.slice(0, -1)}ies` : `${singular}s`);
  return `${formatNumber(count)} ${count === 1 ? singular : many}`;
}

const ACRONYMS: Record<string, string> = {
  hr: 'HR', ai: 'AI', seo: 'SEO', crm: 'CRM', it: 'IT', uk: 'UK', usa: 'USA',
  ngo: 'NGO', ngos: 'NGOs', ceo: 'CEO', faq: 'FAQ', url: 'web address',
};
/** Fix known acronyms inside plain text: "Hr dashboard" -> "HR dashboard".
 *  Sentence casing is otherwise left exactly as written. */
export function fixAcronyms(value: string): string {
  return String(value ?? '').replace(/\b(hr|ai|seo|crm|ngo|ngos|ceo|faq)\b/gi,
    (w) => ACRONYMS[w.toLowerCase()] ?? w);
}
/** One plain sentence: first letter capital, acronyms fixed, the rest
 *  NOT title-cased word by word. */
export function sentenceCase(value: string | null | undefined): string {
  const text = fixAcronyms(String(value ?? '').replace(/\s+/g, ' ').trim());
  return text ? text[0].toUpperCase() + text.slice(1) : '';
}
/** Keyword chip label: "hr dashboard" -> "HR dashboard", "burnout" stays. */
export function displayKeyword(value: string | null | undefined): string {
  return sentenceCase(value);
}

/** Raw code labels in plain words: embassy_grant -> Embassy grant, nextStep -> Next step. */
export function plainLabel(value: string | null | undefined): string {
  const words = String(value ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim().toLowerCase();
  return words ? sentenceCase(words) : '';
}

/** Source keys in plain words: exa_mcp / Exa-Mcp / brave -> Web search. */
export function plainSourceLabel(value: string | null | undefined): string {
  const key = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const known: Record<string, string> = {
    exa: 'Web search', exa_mcp: 'Web search', brave: 'Web search',
    brave_search: 'Web search', hn: 'Hacker News', hn_algolia: 'Hacker News',
    reddit: 'Reddit', github: 'GitHub', gitlab: 'GitLab', linkedin: 'LinkedIn',
    unknown: 'Source not stated', '': 'Source not stated', n_a: 'Source not stated',
    manual: 'Added by you', import: 'Imported by you',
  };
  if (known[key]) return known[key];
  return plainLabel(key.replace(/_mcp$/, '')) || 'Source not stated';
}

/** "1 day left", "2 days left", "closes today", "1 day ago" — never "day(s)". */
export function daysLeftLabel(days: number | null | undefined): string {
  if (days === null || days === undefined || Number.isNaN(days)) return 'Deadline not stated';
  if (days < 0) return `${plural(-days, 'day')} ago`;
  if (days === 0) return 'closes today';
  return `${plural(days, 'day')} left`;
}

const KNOWN_NAMES: Record<string, string> = {
  bestieconnect: 'BestieConnect', estieconnect: 'BestieConnect',
  leadagent: 'Lead Agent', staycai: 'Staycai',
  preachingnuggets: 'Preaching Nuggets', valuepaddy: 'Value Paddy',
  fundsforngos: 'FundsforNGOs', fundsforcompanies: 'FundsforCompanies',
};

/** Company name from a website address: bestieconnect.com.ng -> BestieConnect,
 *  lead-agent.pages.dev -> Lead Agent. '' when no usable domain is given. */
export function companyNameFromDomain(value: string | null | undefined): string {
  const host = String(value ?? '').trim().toLowerCase()
    .replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0].split('@').pop() ?? '';
  const parts = host.split('.').filter(Boolean);
  if (parts.length < 2) return '';
  const secondLevel = new Set(['com', 'co', 'org', 'net', 'ac', 'gov', 'edu', 'sch']);
  const hosting = ['pages.dev', 'github.io', 'vercel.app', 'netlify.app', 'web.app',
    'firebaseapp.com', 'herokuapp.com', 'onrender.com', 'workers.dev', 'gitlab.io'];
  const hosted = hosting.find((suffix) => host.endsWith(`.${suffix}`));
  const label = hosted
    ? parts[parts.length - hosted.split('.').length - 1]
    : parts.length >= 3 && parts[parts.length - 1].length === 2 && secondLevel.has(parts[parts.length - 2])
      ? parts[parts.length - 3]
      : parts[parts.length - 2];
  if (!label || ['example', 'localhost'].includes(label)) return '';
  return displayName(label.replace(/[-_]+/g, ' '));
}

/** Display casing only (stored data is never changed):
 *  Bestieconnect / bestieconnect / estieConnect -> BestieConnect. */
export function displayName(value: string | null | undefined): string {
  let name = String(value ?? '')
    .replace(/^\s*(title|url|source|website|company)\s*:\s*/i, '')
    .replace(/\s+/g, ' ').trim();
  if (!name) return '';
  if (!name.includes(' ') && name.includes('.')) {
    const fromDomain = companyNameFromDomain(name);
    if (fromDomain) return fromDomain;
  }
  const squashed = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (KNOWN_NAMES[squashed]) return KNOWN_NAMES[squashed];
  return name.split(' ').map((word) => {
    const known = KNOWN_NAMES[word.toLowerCase().replace(/[^a-z0-9]/g, '')];
    if (known) return known;
    const acronym = ACRONYMS[word.toLowerCase().replace(/[^a-z0-9]/g, '')];
    if (acronym && word.length <= 4) return acronym;
    // Only fix words typed all-lower or all-upper; mixed case was chosen.
    if (word === word.toLowerCase() || (word === word.toUpperCase() && word.length > 4)) {
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    }
    return word;
  }).join(' ');
}

/** Plain search name for normal UI: query syntax (site:..., OR, quotes,
 *  public indexed) never shows outside Advanced/details. */
export function plainSearchName(value: string | null | undefined): string {
  const cleaned = String(value ?? '')
    .replace(/\(\s*-?site:[^)]*\)/gi, ' ')
    .replace(/-?\bsite:\S+/gi, ' ')
    .replace(/\bpublic[- ]indexed( pages| posts)?\b/gi, 'public pages')
    .replace(/\bno logged-in (scraping|search|access)\b/gi, 'public pages only')
    .replace(/\blogged-in\b/gi, 'private')
    .replace(/\b(scraping|scraped|scrape[sd]?|server-side|403|CORS)\b/gi, 'web search')
    .replace(/\b(Exa|Brave)(\s+(MCP|API))?\b/gi, 'web search')
    .replace(/\b(API|MCP)\b/g, 'search')
    .replace(/["()]/g, ' ')
    .replace(/\bOR\b/g, 'or')
    .replace(/\busers\b/gi, 'people').replace(/\bcommunities\b/gi, 'groups')
    .replace(/\b[be]stieconnect\b/gi, 'BestieConnect')
    .replace(/\s+/g, ' ').trim();
  const out: string[] = [];
  for (const w of cleaned.split(/\s+/).filter(Boolean)) {
    const stem = w.toLowerCase().replace(/[^a-z]/g, '').replace(/s$/, '');
    const prev = out[out.length - 1]?.toLowerCase().replace(/[^a-z]/g, '').replace(/s$/, '');
    if (stem.length > 2 && stem === prev) continue;
    out.push(w);
  }
  return sentenceCase(out.join(' ')) || 'Saved search';
}
/** Normalised search identity: name/query copies differing only by year,
 *  users/user, query syntax, punctuation or word order are one search. */
export function searchDedupeKey(value: string | null | undefined): string {
  return [...new Set(plainSearchName(value).toLowerCase()
    .replace(/\b(20\d\d|users?|customers?|people|looking|for|in|the|and|managers?|recommendations?|advice|solutions?|tools?)\b/g, ' ')
    .replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
    .map((w) => w.replace(/s$/, '')))].sort().join(' ');
}

export interface CountryFormat { locale: string; currency: string; timeZone: string }

/** Country name or ISO code -> locale, currency and timezone. Unknown
 *  countries keep plain international formatting, never a guessed symbol. */
const COUNTRIES: Record<string, CountryFormat> = {
  nigeria: { locale: 'en-NG', currency: 'NGN', timeZone: 'Africa/Lagos' },
  ng: { locale: 'en-NG', currency: 'NGN', timeZone: 'Africa/Lagos' },
  ghana: { locale: 'en-GH', currency: 'GHS', timeZone: 'Africa/Accra' },
  gh: { locale: 'en-GH', currency: 'GHS', timeZone: 'Africa/Accra' },
  kenya: { locale: 'en-KE', currency: 'KES', timeZone: 'Africa/Nairobi' },
  ke: { locale: 'en-KE', currency: 'KES', timeZone: 'Africa/Nairobi' },
  'south africa': { locale: 'en-ZA', currency: 'ZAR', timeZone: 'Africa/Johannesburg' },
  za: { locale: 'en-ZA', currency: 'ZAR', timeZone: 'Africa/Johannesburg' },
  'united kingdom': { locale: 'en-GB', currency: 'GBP', timeZone: 'Europe/London' },
  uk: { locale: 'en-GB', currency: 'GBP', timeZone: 'Europe/London' },
  gb: { locale: 'en-GB', currency: 'GBP', timeZone: 'Europe/London' },
  'united states': { locale: 'en-US', currency: 'USD', timeZone: 'America/New_York' },
  usa: { locale: 'en-US', currency: 'USD', timeZone: 'America/New_York' },
  us: { locale: 'en-US', currency: 'USD', timeZone: 'America/New_York' },
  canada: { locale: 'en-CA', currency: 'CAD', timeZone: 'America/Toronto' },
  ca: { locale: 'en-CA', currency: 'CAD', timeZone: 'America/Toronto' },
  australia: { locale: 'en-AU', currency: 'AUD', timeZone: 'Australia/Sydney' },
  au: { locale: 'en-AU', currency: 'AUD', timeZone: 'Australia/Sydney' },
  india: { locale: 'en-IN', currency: 'INR', timeZone: 'Asia/Kolkata' },
  in: { locale: 'en-IN', currency: 'INR', timeZone: 'Asia/Kolkata' },
};

export function countryFormat(country: string | null | undefined): CountryFormat {
  // Geographies can list several places ("Nigeria, Ghana"): the first is home.
  const first = String(country ?? '').split(/[,;/]/)[0].trim().toLowerCase();
  return COUNTRIES[first] ?? { locale: 'en-GB', currency: '', timeZone: '' };
}

export function currencyForCountry(country: string | null | undefined): string {
  return countryFormat(country).currency;
}

/** Money in the workspace country's currency: Nigeria -> ₦5,000, not $5,000. */
export function formatMoney(amount: number, country: string | null | undefined): string {
  const { locale, currency } = countryFormat(country);
  if (!currency) return formatNumber(amount);
  return new Intl.NumberFormat(locale, {
    style: 'currency', currency, maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
}

/** Date in the workspace country's style: Nigeria -> 31 Dec 2026. */
export function formatDateForCountry(
  value: string | Date | null | undefined, country: string | null | undefined,
): string {
  if (!value) return 'Date unknown';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unknown';
  const { locale } = countryFormat(country);
  // Date-only values are calendar dates: read them in UTC so the day never shifts.
  const dateOnly = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric', month: 'short', year: 'numeric', ...(dateOnly ? { timeZone: 'UTC' } : {}),
  }).format(date);
}
