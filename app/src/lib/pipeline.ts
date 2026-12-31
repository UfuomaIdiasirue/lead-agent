/**
 * Sales pipeline — competitor-informed (Apollo/Clay/Instantly/Smartlead/
 * Lemlist/HubSpot/Pipedrive/Outreach/Salesloft/ZoomInfo/Clearbit/Hunter/
 * Lusha/RocketReach, public pages checked 23 Dec 2026), ethical slice only:
 * no guessed emails, no logged-in scraping, no auto-spam. Deals live in
 * leads.metadata.deal (no migration). Sequences are approve-before-send.
 */
import type { Business, Lead, LeadStage } from './types';
import { leadConversion } from './growth';

export interface Deal {
  value: number; currency: string; probability: number; // 0-100, user-set
  closeDate: string; owner: string; nextStep: string; nextStepDate: string;
  bookingLink: string; campaign: string;
}
export const EMPTY_DEAL: Deal = { value: 0, currency: '', probability: 0, closeDate: '', owner: '', nextStep: '', nextStepDate: '', bookingLink: '', campaign: '' };
export function leadDeal(lead: Lead): Deal {
  const d = lead.metadata?.deal as Partial<Deal> | undefined;
  const conv = leadConversion(lead);
  return { ...EMPTY_DEAL, ...(d ?? {}), value: d?.value ?? conv?.value ?? 0, currency: d?.currency ?? conv?.currency ?? '' };
}
export const STAGE_PROBABILITY: Record<LeadStage, number> = {
  new: 10, sent: 20, replied: 40, interested: 60, customer: 100, not_interested: 0,
};
export function effectiveProbability(lead: Lead): number {
  const d = leadDeal(lead);
  return d.probability > 0 ? Math.min(100, d.probability) : STAGE_PROBABILITY[lead.stage];
}
export interface Forecast { openValue: number; weighted: number; wonValue: number; openDeals: number; overdueNextSteps: number; closingThisMonth: number }
export function forecast(leads: Lead[], now = new Date()): Forecast {
  let openValue = 0, weighted = 0, wonValue = 0, openDeals = 0, overdue = 0, closing = 0;
  for (const lead of leads) {
    const d = leadDeal(lead);
    if (lead.stage === 'customer') { wonValue += d.value; continue; }
    if (lead.stage === 'not_interested') continue;
    openDeals += 1; openValue += d.value;
    weighted += (d.value * effectiveProbability(lead)) / 100;
    if (d.nextStepDate && new Date(`${d.nextStepDate}T23:59:59`) < now) overdue += 1;
    if (d.closeDate) {
      const c = new Date(`${d.closeDate}T12:00:00`);
      if (c.getFullYear() === now.getFullYear() && c.getMonth() === now.getMonth()) closing += 1;
    }
  }
  return { openValue, weighted: Math.round(weighted), wonValue, openDeals, overdueNextSteps: overdue, closingThisMonth: closing };
}
export function isOverdue(lead: Lead, now = new Date()): boolean {
  const d = leadDeal(lead);
  return !!d.nextStepDate && lead.stage !== 'customer' && lead.stage !== 'not_interested'
    && new Date(`${d.nextStepDate}T23:59:59`) < now;
}
/** Intent signal from evidence classification — labelled, never invented. */
export function intentSignal(lead: Lead): string {
  const c = (lead.classification ?? '').toLowerCase();
  if (c.includes('active') || c.includes('buyer')) return 'High intent — asking/buying signal in evidence';
  if (c.includes('high_intent') || c.includes('complaint')) return 'Switching intent — unhappy with current tool';
  if (c.includes('grant') || c.includes('investor') || c.includes('accelerator')) return 'Funding opportunity — deadline-driven';
  if ((lead.score ?? 0) >= 70) return 'Strong fit score — prioritise';
  return 'No strong intent signal yet';
}
/** ICP fit from firmographic fields present (country/industry/domain/score). */
export function icpFit(lead: Lead, keywords: string[]): { score: number; reasons: string[] } {
  let score = 0; const reasons: string[] = [];
  if (lead.country) { score += 20; reasons.push(`Country known: ${lead.country}`); }
  if (lead.industry) { score += 20; reasons.push(`Industry: ${lead.industry}`); }
  if (lead.domain || lead.website_url) { score += 20; reasons.push('Has public website/domain'); }
  const text = `${lead.name} ${lead.industry ?? ''}`.toLowerCase();
  const hits = keywords.filter((k) => k && text.includes(k.toLowerCase()));
  if (hits.length) { score += Math.min(40, hits.length * 20); reasons.push(`Matches keywords: ${hits.join(', ')}`); }
  return { score: Math.min(100, score), reasons: reasons.length ? reasons : ['Thin public data — enrich from their public page first'] };
}
export interface SequenceStep { day: number; channel: string; action: string; requiresApproval: true }
export function sequencePlan(leadName: string): SequenceStep[] {
  return [
    { day: 0, channel: 'Email/DM', action: `Send approved personalised draft to ${leadName} referencing their evidence`, requiresApproval: true },
    { day: 3, channel: 'Email/DM', action: 'Short bump: one useful tip, no pressure, opt-out line', requiresApproval: true },
    { day: 7, channel: 'Community', action: 'Engage publicly where they asked (helpful answer, no pitch spam)', requiresApproval: true },
    { day: 14, channel: 'Email/DM', action: 'Value proof: relevant result/case, invite to booking link', requiresApproval: true },
    { day: 30, channel: 'Email/DM', action: 'Breakup message: close the loop politely, leave door open', requiresApproval: true },
  ];
}
export function abVariants(base: string): { a: string; b: string } {
  const clean = base.trim();
  return {
    a: clean,
    b: clean ? `Quick idea — ${clean.charAt(0).toLowerCase()}${clean.slice(1)}` : '',
  };
}
export const DELIVERABILITY_CHECKLIST = [
  'Send from your own domain mailbox, not a free Gmail for volume',
  'SPF, DKIM and DMARC records set on the sending domain',
  'Warm up gradually; keep daily volume low and human',
  'Only contact people with a public, relevant reason; honour opt-outs instantly',
  'Verify addresses you were given (never guess email patterns)',
  'Plain text, one link max, no attachments in first touch',
  'Reply handling: interested replies answered by you same day',
];
export const ENRICHMENT_WATERFALL = [
  '1. Their public website (about/contact/pricing) — page-stated emails only',
  '2. Public profiles they linked themselves (GitHub/Dev.to/Bluesky)',
  '3. Review/launch platforms (G2/Product Hunt/DevHunt) public pages',
  '4. Company registry / university / tender portal public records',
  'Stop at the first verified public contact. Never guess patterns.',
];
export const EMAIL_VERIFICATION_READINESS = [
  'Use an email-checking service when volume justifies it',
  'Check syntax + domain MX before sending; remove role/disposable addresses',
  'Never verify by sending test spam',
];
export interface CampaignStat { campaign: string; leads: number; customers: number; value: number; conversionPct: number }
export function campaignStats(leads: Lead[]): CampaignStat[] {
  const map = new Map<string, CampaignStat>();
  for (const lead of leads) {
    const key = leadDeal(lead).campaign || 'No campaign';
    const row = map.get(key) ?? { campaign: key, leads: 0, customers: 0, value: 0, conversionPct: 0 };
    row.leads += 1;
    if (lead.stage === 'customer') { row.customers += 1; row.value += leadDeal(lead).value; }
    map.set(key, row);
  }
  for (const r of map.values()) r.conversionPct = r.leads ? Math.round((r.customers / r.leads) * 100) : 0;
  return [...map.values()].sort((a, b) => b.value - a.value || b.leads - a.leads);
}
const csvCell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
/** CRM-ready export (HubSpot/Pipedrive import shape). */
export function crmCsv(leads: Lead[]): string {
  const head = ['Name', 'Stage', 'Value', 'Currency', 'Probability %', 'Weighted value', 'Close date', 'Owner', 'Next step', 'Next step date', 'Campaign', 'Website', 'Country', 'Industry', 'Score', 'Sources'];
  const rows = leads.map((l) => {
    const d = leadDeal(l); const p = effectiveProbability(l);
    return [l.name, l.stage, d.value, d.currency, p, Math.round((d.value * p) / 100), d.closeDate, d.owner, d.nextStep, d.nextStepDate, d.campaign, l.website_url ?? '', l.country ?? '', l.industry ?? '', l.score ?? '', l.source_keys.join(';')].map(csvCell).join(',');
  });
  return [head.map(csvCell).join(','), ...rows].join('\n');
}
export interface CompetitorRow { name: string; knownFor: string; leadAgent: string }
export const COMPETITORS: CompetitorRow[] = [
  { name: 'Apollo.io', knownFor: 'Contact database + sequences + dialer', leadAgent: 'Evidence-first public discovery; no bought contact database' },
  { name: 'Clay', knownFor: 'Waterfall enrichment + AI research tables', leadAgent: 'Public enrichment waterfall + evidence quotes' },
  { name: 'Instantly / Smartlead', knownFor: 'Cold-email volume, warmup, inbox rotation', leadAgent: 'Approve-before-send cadence; no auto-spam/warmup pools' },
  { name: 'Lemlist', knownFor: 'Multichannel sequences + personalisation', leadAgent: 'Multichannel step planner, you send' },
  { name: 'HubSpot / Pipedrive', knownFor: 'CRM pipeline, forecast, tasks, booking', leadAgent: 'Pipeline board, weighted forecast, tasks, booking link, CRM export' },
  { name: 'Outreach / Salesloft', knownFor: 'Enterprise cadences + analytics', leadAgent: 'Cadence planner + funnel/campaign analytics for small teams' },
  { name: 'ZoomInfo / Clearbit / Lusha / RocketReach / Hunter', knownFor: 'Firmographic/contact data + email finding/verification', leadAgent: 'Customer fit from public data; never guessed emails' },
];

/**
 * Plain-words stage guide. The `value`s are the exact values stored in the
 * database and must never change; only the words shown to the user are plain.
 */
export interface PlainStage {
  value: LeadStage;
  /** Short name shown in headings and the move menu. */
  label: string;
  /** What this stage means, in everyday words. */
  meaning: string;
  /** The one thing to do while someone is in this stage. */
  action: string;
  /** A ready-made next action the user can accept or edit. */
  suggestedNextStep: string;
}
export const PLAIN_STAGES: PlainStage[] = [
  {
    value: 'new',
    label: 'New — not contacted yet',
    meaning: 'You found this person or company. You have not sent them anything yet.',
    action: 'Open their plan, read why they may need you, check the message, then send it or apply on their page.',
    suggestedNextStep: 'Read the plan, approve the message, then send or apply',
  },
  {
    value: 'sent',
    label: 'Message sent — waiting for a reply',
    meaning: 'You already sent a message or applied. They have not replied yet.',
    action: 'Wait a few days, then send one short, polite follow-up. Do not send many messages at once.',
    suggestedNextStep: 'Send one short polite follow-up if there is still no reply',
  },
  {
    value: 'replied',
    label: 'They replied',
    meaning: 'They answered you. They have not agreed to buy or start yet.',
    action: 'Reply to what they asked. Offer a short call, a demo, or clear price and start details.',
    suggestedNextStep: 'Answer their reply and offer a short call or clear next details',
  },
  {
    value: 'interested',
    label: 'Interested — talking about buying',
    meaning: 'They like the idea and you are talking about price, timing, or starting.',
    action: 'Agree the price, what they get, and the start or payment date. Put it in writing.',
    suggestedNextStep: 'Agree price, what they get, and the start or payment date',
  },
  {
    value: 'customer',
    label: 'Customer — they bought or started',
    meaning: 'They paid, signed up, or started using what you sell. You won this one.',
    action: 'Deliver well, thank them, check they are happy, and later ask for a review or referral.',
    suggestedNextStep: 'Thank them, deliver well, and check they are happy',
  },
  {
    value: 'not_interested',
    label: 'Not interested — stop here',
    meaning: 'They said no, or asked you to stop. This is closed unless they come back themselves.',
    action: 'Do not keep chasing them. Leave it politely and spend your time on other people.',
    suggestedNextStep: 'Stop contacting them unless they come back themselves',
  },
];
export function plainStage(stage: LeadStage): PlainStage {
  return PLAIN_STAGES.find((s) => s.value === stage) ?? PLAIN_STAGES[0];
}
export function stageCounts(leads: Lead[]): Record<LeadStage, number> {
  const counts = Object.fromEntries(PLAIN_STAGES.map((s) => [s.value, 0])) as Record<LeadStage, number>;
  for (const lead of leads) if (lead.stage in counts) counts[lead.stage] += 1;
  return counts;
}
/**
 * The business a lead belongs to. Never guess: if the lead names a business
 * that is not in the list, return undefined; if it names none and there are
 * several businesses, return undefined instead of silently using the first.
 */
export function businessForLead(
  lead: Pick<Lead, 'business_id'>,
  businesses: Business[],
): Business | undefined {
  if (lead.business_id) return businesses.find((b) => b.id === lead.business_id);
  return businesses.length === 1 ? businesses[0] : undefined;
}
/** Plain checks before saving. Returns problems to show the user (empty = fine). */
export function validateDeal(deal: Deal): string[] {
  const problems: string[] = [];
  if (!Number.isFinite(deal.value) || deal.value < 0) {
    problems.push('Possible money amount cannot be below 0. Type 0 if you do not know it yet.');
  }
  if (!Number.isFinite(deal.probability) || deal.probability < 0 || deal.probability > 100) {
    problems.push('Chance of buying must be between 0 and 100. Leave it empty if you are not sure.');
  }
  if (deal.nextStepDate && !deal.nextStep.trim()) {
    problems.push('You picked a date but did not write the next action. Write one thing you will do, or clear the date.');
  }
  if (deal.nextStep.trim().length > 300) {
    problems.push('Next action is too long. Keep it to one short sentence (300 characters or less).');
  }
  const badDate = (d: string) => d !== '' && Number.isNaN(new Date(`${d}T12:00:00`).getTime());
  if (badDate(deal.nextStepDate)) problems.push('The “do it by” date does not look like a real date. Pick it again.');
  if (badDate(deal.closeDate)) problems.push('The expected decision date does not look like a real date. Pick it again.');
  if (deal.bookingLink.trim() && !/^https?:\/\/[^\s]+\.[^\s]+$/i.test(deal.bookingLink.trim())) {
    problems.push('Booking link should start with https:// and be a full web address, or leave it empty.');
  }
  if (deal.currency.trim().length > 8) {
    problems.push('Currency should be short, like USD, NGN, or GBP.');
  }
  return problems;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$', NGN: '₦', GBP: '£', EUR: '€', GHS: 'GH₵', KES: 'KSh ', ZAR: 'R', CAD: 'CA$', AUD: 'A$',
};
/** Money always shows its currency; unstated currency is said plainly. */
export function formatMoney(amount: number, currency?: string | null): string {
  const code = (currency ?? '').trim().toUpperCase();
  const value = Number.isFinite(amount) ? amount : 0;
  const shown = value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (!code) return `${shown} (currency not stated)`;
  const symbol = CURRENCY_SYMBOLS[code];
  return symbol ? `${symbol}${shown} ${code}` : `${code} ${shown}`;
}

/**
 * Currency already in the user's data: a business growth currency first,
 * then the currency they typed on their deals. Never a preset target.
 */
export function preferredCurrency(businesses: Business[], leads: Lead[]): string {
  for (const b of businesses) {
    const growth = (b.icp as { growth?: { target?: { currency?: string } } } | undefined)?.growth;
    const code = growth?.target?.currency?.trim();
    if (code) return code.toUpperCase();
  }
  const counts = new Map<string, number>();
  for (const lead of leads) {
    const code = leadDeal(lead).currency.trim().toUpperCase();
    if (code) counts.set(code, (counts.get(code) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

/** Currencies actually used on valued deals, so totals never mix silently. */
export function dealCurrencies(leads: Lead[]): string[] {
  const codes = new Set<string>();
  for (const lead of leads) {
    const d = leadDeal(lead);
    if (d.value > 0 && d.currency.trim()) codes.add(d.currency.trim().toUpperCase());
  }
  return [...codes];
}

/**
 * Card score: the lead's own score when there is one. The rough fit guess
 * (which lands on 20 for almost everybody) is only a fallback, labelled so.
 */
export function pipelineScore(lead: Lead, keywords: string[]): { score: number; label: string; reasons: string[] } {
  if (lead.score !== null && lead.score !== undefined && Number.isFinite(lead.score)) {
    return { score: Math.max(0, Math.min(100, Math.round(lead.score))), label: 'Lead score', reasons: [] };
  }
  const fit = icpFit(lead, keywords);
  return { score: fit.score, label: 'Rough fit guess (no lead score yet)', reasons: fit.reasons };
}

/** Honest cap wording, e.g. "Showing first 300 of 412 people." */
export function showingFirstLabel(shown: number, total: number, noun = 'people'): string {
  return total > shown
    ? `Showing first ${shown} of ${total} ${noun}. Search by name to find someone outside this list.`
    : `Showing all ${total} ${noun}.`;
}
