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

export interface GrantPlace { where?: string[]; only?: boolean }
export type CountryStatus = 'yes' | 'no' | 'check';
/** "yes" and "no" only when the data says so. Anything else is "check". */
export function countryStatus(g: GrantPlace, country: string): CountryStatus {
  const where = g.where ?? [];
  if (where.includes('Worldwide') || where.includes(country)) return 'yes';
  if (where.some((w) => REGIONS[w]?.includes(country))) return 'yes';
  return g.only && where.length ? 'no' : 'check';
}
export function whereLabel(g: GrantPlace): string {
  const where = g.where ?? [];
  if (!where.length) return 'Country rules not confirmed. Check the official page';
  if (where.includes('Worldwide')) return 'Worldwide';
  return `${where.join(', ')}${g.only ? ' only' : '. Other countries: check the official page'}`;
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
