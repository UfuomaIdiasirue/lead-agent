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

/** "1 search", "2 searches", "1 person", "2 people" — never "1 searches". */
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${formatNumber(count)} ${count === 1 ? singular : pluralForm}`;
}

/** Raw code labels in plain words: embassy_grant -> Embassy grant, nextStep -> Next step. */
export function plainLabel(value: string | null | undefined): string {
  const words = String(value ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim().toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : '';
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
