/** Countries and the wider regions grants use, so every user can check their own country. */
const list = (s: string) => s.split(',').map((x) => x.trim());
export const REGIONS: Record<string, string[]> = {
  Africa: list('Algeria, Angola, Benin, Botswana, Burkina Faso, Burundi, Cameroon, Cape Verde, Central African Republic, Chad, Comoros, Congo, Democratic Republic of the Congo, Djibouti, Egypt, Equatorial Guinea, Eritrea, Eswatini, Ethiopia, Gabon, Gambia, Ghana, Guinea, Guinea-Bissau, Ivory Coast, Kenya, Lesotho, Liberia, Libya, Madagascar, Malawi, Mali, Mauritania, Mauritius, Morocco, Mozambique, Namibia, Niger, Nigeria, Rwanda, Sao Tome and Principe, Senegal, Seychelles, Sierra Leone, Somalia, South Africa, South Sudan, Sudan, Tanzania, Togo, Tunisia, Uganda, Zambia, Zimbabwe'),
  Asia: list('Afghanistan, Bangladesh, Bhutan, Brunei, Cambodia, China, Hong Kong, India, Indonesia, Japan, Kazakhstan, Kyrgyzstan, Laos, Malaysia, Maldives, Mongolia, Myanmar, Nepal, Pakistan, Philippines, Singapore, South Korea, Sri Lanka, Taiwan, Tajikistan, Thailand, Timor-Leste, Turkmenistan, Uzbekistan, Vietnam'),
  'Middle East': list('Bahrain, Iran, Iraq, Israel, Jordan, Kuwait, Lebanon, Oman, Palestine, Qatar, Saudi Arabia, Syria, Turkey, United Arab Emirates, Yemen'),
  'Latin America and the Caribbean': list('Antigua and Barbuda, Argentina, Bahamas, Barbados, Belize, Bolivia, Brazil, Chile, Colombia, Costa Rica, Cuba, Dominica, Dominican Republic, Ecuador, El Salvador, Grenada, Guatemala, Guyana, Haiti, Honduras, Jamaica, Mexico, Nicaragua, Panama, Paraguay, Peru, Saint Kitts and Nevis, Saint Lucia, Saint Vincent and the Grenadines, Suriname, Trinidad and Tobago, Uruguay, Venezuela'),
  EU: list('Austria, Belgium, Bulgaria, Croatia, Cyprus, Czechia, Denmark, Estonia, Finland, France, Germany, Greece, Hungary, Ireland, Italy, Latvia, Lithuania, Luxembourg, Malta, Netherlands, Poland, Portugal, Romania, Slovakia, Slovenia, Spain, Sweden'),
  'Other Europe': list('Albania, Armenia, Azerbaijan, Belarus, Bosnia and Herzegovina, Georgia, Iceland, Kosovo, Moldova, Montenegro, North Macedonia, Norway, Russia, Serbia, Switzerland, Ukraine, United Kingdom'),
  'North America': list('Canada, United States'),
  Oceania: list('Australia, Fiji, Kiribati, Marshall Islands, Micronesia, Nauru, New Zealand, Palau, Papua New Guinea, Samoa, Solomon Islands, Tonga, Tuvalu, Vanuatu'),
};
export const COUNTRIES = [...new Set(Object.values(REGIONS).flat())].sort((a, b) => a.localeCompare(b));

export interface GrantPlace {
  where?: string[]; only?: boolean;
  eligibility?: string; nigeria_eligible?: string;
}
/** Region names funders use that are not in REGIONS above. */
export const REGION_ALIASES: Record<string, string[]> = {
  'european union': REGIONS.EU,
  europe: [...REGIONS.EU, ...REGIONS['Other Europe']],
  'southern mediterranean': list('Algeria, Egypt, Israel, Jordan, Lebanon, Libya, Morocco, Palestine, Syria, Tunisia'),
  mediterranean: list('Algeria, Croatia, Cyprus, Egypt, France, Greece, Israel, Italy, Jordan, Lebanon, Libya, Malta, Morocco, Palestine, Slovenia, Spain, Syria, Tunisia, Turkey'),
  asean: list('Brunei, Cambodia, Indonesia, Laos, Malaysia, Myanmar, Philippines, Singapore, Thailand, Timor-Leste, Vietnam'),
  caribbean: list('Antigua and Barbuda, Bahamas, Barbados, Belize, Cuba, Dominica, Dominican Republic, Grenada, Haiti, Jamaica, Saint Kitts and Nevis, Saint Lucia, Saint Vincent and the Grenadines, Suriname, Trinidad and Tobago'),
  'west africa': list('Benin, Burkina Faso, Cape Verde, Gambia, Ghana, Guinea, Guinea-Bissau, Ivory Coast, Liberia, Mali, Niger, Nigeria, Senegal, Sierra Leone, Togo'),
  'east africa': list('Burundi, Comoros, Djibouti, Eritrea, Ethiopia, Kenya, Madagascar, Mauritius, Rwanda, Seychelles, Somalia, South Sudan, Sudan, Tanzania, Uganda'),
  'sub-saharan africa': REGIONS.Africa.filter((c) => !['Algeria','Egypt','Libya','Morocco','Tunisia'].includes(c)),
  'latin america': REGIONS['Latin America and the Caribbean'],
  'north africa': list('Algeria, Egypt, Libya, Morocco, Sudan, Tunisia'),
  'southern africa': list('Angola, Botswana, Eswatini, Lesotho, Malawi, Mozambique, Namibia, South Africa, Zambia, Zimbabwe'),
};
const WORLDWIDE_WORDS = /\b(worldwide|global|any country|all countries|any nationality|anywhere in the world)\b/i;
const RESTRICTED_REGIONS: [RegExp, string][] = [
  [/\b(eu|european union)\b[^.]{0,40}\bonly\b|\bonly\b[^.]{0,40}\b(eu|european union)\b|\b(eu|european union)[- ]based\b|\bbased in the (eu|european union)\b/i, 'EU'],
  [/southern mediterranean/i, 'Southern Mediterranean'],
  [/\basean\b/i, 'ASEAN'],
  [/\bcaribbean\b/i, 'Caribbean'],
  [/\blatin america\b/i, 'Latin America'],
];
function regionCountries(name: string): string[] | null {
  const key = name.trim().toLowerCase().replace(/\s+only$/, '');
  if (key === 'eu') return REGIONS.EU;
  const direct = Object.entries(REGIONS).find(([k]) => k.toLowerCase() === key);
  if (direct) return direct[1];
  return REGION_ALIASES[key] ?? null;
}
function placeIncludes(place: string, country: string): boolean {
  const clean = place.trim().replace(/\s+only$/i, '');
  if (WORLDWIDE_WORDS.test(clean) || /^worldwide$/i.test(clean)) return true;
  if (clean.toLowerCase() === country.toLowerCase()) return true;
  return regionCountries(clean)?.includes(country) ?? false;
}
export type CountryStatus = 'yes' | 'no' | 'check';
/**
 * "yes" when the confirmed places include the country (or Worldwide).
 * When confirmed places are listed and the country is not among them, that
 * is a "no" — a Tunisia-only or EU-only grant must never surface under a
 * Nigeria filter as "check first", even if the older `only` flag is missing.
 * "check" is reserved for grants whose country rules are truly not stated.
 */
export function countryStatus(g: GrantPlace, country: string): CountryStatus {
  const where = (g.where ?? []).filter(Boolean);
  if (where.length) {
    return where.some((w) => placeIncludes(w, country)) ? 'yes' : 'no';
  }
  // No confirmed country list: only explicit words in the eligibility text
  // count. Nigeria/Africa/worldwide stated = yes; a restricted region
  // stated (EU-only, Southern Mediterranean, ASEAN, Caribbean) = no;
  // truly unstated = check first, never labelled as the country.
  const text = `${g.eligibility ?? ''} ${g.nigeria_eligible ?? ''}`;
  if (!text.trim()) return 'check';
  const negated = new RegExp(`\\b${country}\\b[^.]{0,40}\\b(not|excluded|ineligible)\\b`, 'i').test(text)
    || /\b(not eligible|ineligible|excluded)\b/i.test(g.nigeria_eligible ?? '');
  if (negated) return 'no';
  if (country === 'Nigeria' && /^yes\b/i.test((g.nigeria_eligible ?? '').trim())) return 'yes';
  const regionHit = RESTRICTED_REGIONS.find(([re]) => re.test(text));
  const stated = WORLDWIDE_WORDS.test(text)
    || new RegExp(`\\b${country}\\b`, 'i').test(text)
    || (REGIONS.Africa.includes(country) && /\b(africa|african|west africa|sub-saharan)\b/i.test(text));
  if (stated && !regionHit) return 'yes';
  if (regionHit && !stated) return 'no';
  if (regionHit) {
    const countries = regionCountries(regionHit[1]);
    return countries?.includes(country) ? 'yes' : 'no';
  }
  return 'check';
}

/** Nigeria view helpers for pages: eligible / check-first / not eligible
 *  are three separate groups — unstated is never labelled Nigeria. */
export const nigeriaStatus = (g: GrantPlace): CountryStatus => countryStatus(g, 'Nigeria');
export const isNigeriaEligible = (g: GrantPlace): boolean => nigeriaStatus(g) === 'yes';
export function nigeriaLabel(g: GrantPlace): string {
  const status = nigeriaStatus(g);
  if (status === 'yes') return 'Nigeria eligible';
  if (status === 'no') return 'Nigeria not listed as eligible';
  return 'Country rules not stated — check first';
}
export function splitByNigeria<T extends GrantPlace>(grants: T[]):
  { eligible: T[]; checkFirst: T[]; notEligible: T[] } {
  const out = { eligible: [] as T[], checkFirst: [] as T[], notEligible: [] as T[] };
  for (const g of grants) {
    const status = nigeriaStatus(g);
    if (status === 'yes') out.eligible.push(g);
    else if (status === 'check') out.checkFirst.push(g);
    else out.notEligible.push(g);
  }
  return out;
}

export function whereLabel(g: GrantPlace): string {
  const where = (g.where ?? []).filter(Boolean);
  if (where.some((w) => /^worldwide$/i.test(w.trim()) || WORLDWIDE_WORDS.test(w))) return 'Worldwide';
  if (where.length) {
    // "only" only when the data actually says only-these-countries.
    // BlueDot/SPAR/SVRI/CEGA listing Nigeria must not read "Nigeria only".
    return g.only ? `${where.join(', ')} only` : `${where.join(', ')} listed as eligible`;
  }
  const text = `${g.eligibility ?? ''} ${g.nigeria_eligible ?? ''}`;
  if (WORLDWIDE_WORDS.test(text)) return 'Worldwide';
  const regionHit = RESTRICTED_REGIONS.find(([re]) => re.test(text));
  if (regionHit && !/\bnigeria\b/i.test(text)) return `${regionHit[1]} only`;
  if (/\bnigeria\b/i.test(text) || /^yes\b/i.test((g.nigeria_eligible ?? '').trim())) {
    return 'Nigeria listed as eligible';
  }
  if (/\bafrica\b/i.test(text)) return 'Africa listed as eligible';
  return 'Country rules not stated — check the official page';
}

const ALIASES: Record<string, string> = {
  usa: 'United States', america: 'United States', american: 'United States', uk: 'United Kingdom', britain: 'United Kingdom',
  british: 'United Kingdom', england: 'United Kingdom', scotland: 'United Kingdom', wales: 'United Kingdom', uae: 'United Arab Emirates',
  drc: 'Democratic Republic of the Congo', "cote d'ivoire": 'Ivory Coast', dutch: 'Netherlands', french: 'France', spanish: 'Spain',
  filipino: 'Philippines', swiss: 'Switzerland', turkiye: 'Turkey', korea: 'South Korea', korean: 'South Korea', german: 'Germany',
};
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NAMES: [RegExp, string][] = [
  ...Object.entries(ALIASES).map(([a, c]) => [a, c] as const),
  ...COUNTRIES.map((c) => [c.toLowerCase(), c] as const),
].sort((a, b) => b[0].length - a[0].length)
  .map(([n, c]) => [new RegExp(`(?:\\b(?:in|for|from)\\s+)?\\b${escape(n)}(?:n|an|ian|ns|ans|ians)?\\b`, 'i'), c]);
/** "grants for Kenyan women" gives Kenya plus "grants women". */
export function splitCountry(query: string): { country: string | null; rest: string } {
  for (const [re, country] of NAMES) {
    if (re.test(query)) return { country, rest: query.replace(re, ' ').replace(/\s+/g, ' ').trim() };
  }
  return { country: null, rest: query };
}
