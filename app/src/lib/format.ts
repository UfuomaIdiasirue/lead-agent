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
export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${formatNumber(count)} ${count === 1 ? singular : pluralForm}`;
}
