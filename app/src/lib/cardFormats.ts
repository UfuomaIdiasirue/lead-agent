/**
 * Different card formats per category — a grant is not a sales lead.
 * Grants show eligible countries/people, amount, deadline, requirements,
 * fit and the apply link. Investors show cheque size, stage, focus,
 * geography and the pitch link. Jobs show pay, location and apply link.
 * Sales keeps the Hot/Warm sales format (lib/salesFocus.ts).
 * Pure functions, unit-tested. Nothing is invented: a field that is not
 * stated in the lead metadata or proof text says so plainly.
 */
import { cleanInline } from './markdown';
import { parseDeadline, daysLeft } from './grants';
import type { Evidence, Lead, LeadStage } from './types';
import type { LeadCategory } from './salesFocus';

export const NOT_STATED = 'Not stated — check the official page';

const meta = (lead: Lead, key: string): string => {
  const v = lead.metadata?.[key];
  return typeof v === 'string' && v.trim() ? cleanInline(v) : '';
};
const proofText = (evidence: Evidence[]) =>
  evidence.map((e) => cleanInline(e.quote)).join(' ');

/** First money amount actually stated in the text, e.g. $5,000 or €50k. */
export function statedAmount(text: string): string {
  const m = text.match(/([$€£]\s?[\d][\d,.]*\s?(?:k|m|million|thousand)?(?:\s?(?:-|–|to)\s?[$€£]?\s?[\d][\d,.]*\s?(?:k|m|million)?)?)/i);
  return m ? m[1].replace(/\s+/g, ' ').trim() : '';
}

/** Deadline actually stated in the text, or '' if none/rolling only. */
export function statedDeadline(text: string): string {
  const m = text.match(/(?:deadline|apply by|closes?|closing date|applications close)[^.;]{0,60}?(\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+20\d{2}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2},?\s+20\d{2}|20\d{2}-\d{2}-\d{2})/i)
    ?? text.match(/(\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+20\d{2})/i);
  return m ? m[1] : '';
}

/** Eligibility sentence actually stated in the text, trimmed. */
export function statedEligibility(text: string): string {
  const m = text.match(/[^.;]*(?:eligible|eligibility|open to|applicants? (?:from|in|must)|based in|residents? of|nationals? of)[^.;]*/i);
  return m ? m[0].trim().slice(0, 220) : '';
}

export function deadlineLabel(deadlineText: string, today = new Date()): string {
  if (!deadlineText) return NOT_STATED;
  const d = daysLeft(parseDeadline(deadlineText), today);
  if (d === null) return /rolling/i.test(deadlineText)
    ? `${deadlineText} (no fixed closing date — verify still open)`
    : deadlineText;
  if (d < 0) return `${deadlineText} — passed ${-d} day${d === -1 ? '' : 's'} ago, verify a new round`;
  if (d === 0) return `${deadlineText} — closes today`;
  return `${deadlineText} — ${d} day${d === 1 ? '' : 's'} left`;
}

export const fitOutOf5 = (lead: Lead): string =>
  lead.score === null || lead.score === undefined
    ? 'Fit not scored yet'
    : `Fit ${Math.max(0, Math.min(5, Math.round(lead.score / 20)))}/5`;

const applyUrl = (lead: Lead, evidence: Evidence[]) =>
  lead.website_url || evidence[0]?.url || '';

/**
 * Applicant types actually stated in the text: person/individual, company,
 * NGO, student, researcher, startup, government. Empty = not stated.
 */
export function applicantTypes(text: string): string[] {
  const t = text.toLowerCase();
  const types: string[] = [];
  if (/\b(individuals?|persons?|people|anyone|independent (?:builder|researcher|creator)s?)\b/.test(t)) types.push('Individual / person');
  if (/\b(compan(?:y|ies)|business(?:es)?|smes?|enterprises?|firms?|organisations?|organizations?)\b/.test(t)) types.push('Company / business');
  if (/\b(ngos?|non-?profits?|charit(?:y|ies)|civil society|community groups?)\b/.test(t)) types.push('NGO / charity');
  if (/\b(startups?|founders?)\b/.test(t)) types.push('Startup / founder');
  if (/\b(students?|undergraduates?|postgraduates?|masters?|doctoral|phd)\b/.test(t)) types.push('Student');
  if (/\b(researchers?|academics?|universit(?:y|ies)|institutions?)\b/.test(t)) types.push('Researcher / institution');
  if (/\b(government|public sector|municipal|ministr(?:y|ies))\b/.test(t)) types.push('Government / public sector');
  if (/\b(church(?:es)?|faith-based|religious)\b/.test(t)) types.push('Church / faith-based');
  return types;
}

export interface GrantCard {
  status: string; amount: string; deadline: string; eligibleCountries: string;
  whoCanApply: string; applicantTypes: string; requirements: string; fit: string;
  applyUrl: string; nextStep: string;
}

export function grantCard(lead: Lead, evidence: Evidence[] = [], today = new Date()): GrantCard {
  const text = proofText(evidence);
  const eligibility = meta(lead, 'eligibility') || statedEligibility(text);
  const nigeria = meta(lead, 'nigeria_eligible');
  const country = meta(lead, 'country') || (lead.country ? cleanInline(lead.country) : '');
  const eligibleCountries =
    [country, nigeria ? `Nigeria: ${nigeria}` : ''].filter(Boolean).join(' · ')
    || (/\b(worldwide|global|any country|all countries)\b/i.test(eligibility)
      ? 'Worldwide / global (as stated)'
      : eligibility || NOT_STATED);
  const individual = meta(lead, 'individual_eligible');
  const whoCanApply = [eligibility, individual ? `Individuals: ${individual}` : '']
    .filter(Boolean).join(' · ') || NOT_STATED;
  const types = applicantTypes(`${eligibility} ${individual === 'yes' ? 'individuals' : ''} ${meta(lead, 'focus')}`);
  const applicantTypeLabel = types.length
    ? types.join(' · ')
    : 'Applicant type not stated (person / company / NGO unclear) — check the official page';
  const requirements = [meta(lead, 'focus'), meta(lead, 'application_effort')
    ? `Effort: ${meta(lead, 'application_effort')}` : '', meta(lead, 'fit_notes')]
    .filter(Boolean).join(' · ') || NOT_STATED;
  const deadline = meta(lead, 'deadline') || statedDeadline(text);
  const d = daysLeft(parseDeadline(deadline), today);
  const expired = d !== null && d < 0;
  return {
    status: expired ? 'Expired — deadline passed, verify a new round'
      : meta(lead, 'status') === 'open' ? 'Open'
      : meta(lead, 'status') === 'closed' ? 'Closed'
      : 'Status unknown — verify on the official page',
    amount: meta(lead, 'amount') || statedAmount(text) || NOT_STATED,
    deadline: deadlineLabel(deadline, today),
    eligibleCountries,
    whoCanApply,
    applicantTypes: applicantTypeLabel,
    requirements,
    fit: fitOutOf5(lead),
    applyUrl: applyUrl(lead, evidence),
    nextStep: expired
      ? 'Expired: do not apply to this round. Check the official page for a new round first.'
      : meta(lead, 'next_action')
      || (d !== null && d >= 0 && d <= 14
        ? 'Closing soon: confirm you are eligible today, then apply on the official page.'
        : 'Check eligibility and deadline on the official page, then apply there. We never apply for you.'),
  };
}

export interface InvestorCard {
  cheque: string; stage: string; focus: string; geography: string;
  deadline: string; requirements: string; fit: string;
  pitchUrl: string; nextStep: string;
}

export function investorCard(lead: Lead, evidence: Evidence[] = [], today = new Date()): InvestorCard {
  const text = proofText(evidence);
  const stageMatch = text.match(/\b(pre-seed|seed|series [a-c]|angel|early stage|growth stage)\b/i);
  const deadline = meta(lead, 'deadline') || statedDeadline(text);
  return {
    cheque: meta(lead, 'amount') || statedAmount(text) || NOT_STATED,
    stage: meta(lead, 'stage') || (stageMatch ? stageMatch[1] : NOT_STATED),
    focus: meta(lead, 'focus') || (lead.industry ? cleanInline(lead.industry) : '') || NOT_STATED,
    geography: meta(lead, 'country') || meta(lead, 'eligibility') || statedEligibility(text)
      || (lead.country ? cleanInline(lead.country) : '') || NOT_STATED,
    deadline: deadline ? deadlineLabel(deadline, today) : 'Rolling / no cohort date stated — verify on the official page',
    requirements: meta(lead, 'fit_notes') || meta(lead, 'eligibility') || NOT_STATED,
    fit: fitOutOf5(lead),
    pitchUrl: applyUrl(lead, evidence),
    nextStep: meta(lead, 'next_action')
      || 'Check stage and focus fit, then pitch through the official page. We never pitch for you.',
  };
}

export interface JobCard {
  pay: string; location: string; requirements: string; fit: string;
  applyUrl: string; nextStep: string;
}

export function jobCard(lead: Lead, evidence: Evidence[] = []): JobCard {
  const text = proofText(evidence);
  const payMatch = text.match(/([$€£]\s?[\d][\d,.]*\s?(?:\/\s?(?:hr|hour|month|year)|per\s+(?:hour|month|year)|k\s?(?:\/|per)\s?(?:year|annum))?)/i);
  const locMatch = text.match(/\b(remote(?:\s*[-–]\s*[A-Za-z ]{2,30})?|worldwide|nigeria|africa|emea|hybrid|on-?site)\b/i);
  return {
    pay: meta(lead, 'amount') || (payMatch ? payMatch[1].replace(/\s+/g, ' ').trim() : '') || NOT_STATED,
    location: meta(lead, 'country') || (locMatch ? locMatch[1] : '')
      || (lead.country ? cleanInline(lead.country) : '') || NOT_STATED,
    requirements: meta(lead, 'fit_notes') || meta(lead, 'eligibility') || statedEligibility(text) || NOT_STATED,
    fit: fitOutOf5(lead),
    applyUrl: applyUrl(lead, evidence),
    nextStep: 'Apply on the official page with your true resume. We never auto-apply.',
  };
}

/** Stage words per category — same saved stages, honest labels per format. */
export const STAGE_LABELS: Record<string, Record<LeadStage, string>> = {
  grants: {
    new: 'New grant', sent: 'Applying', replied: 'Applied',
    interested: 'Shortlisted', customer: 'Awarded', not_interested: 'Not eligible / skip',
  },
  investors: {
    new: 'New investor', sent: 'Pitched', replied: 'Replied',
    interested: 'In talks', customer: 'Funded', not_interested: 'Passed / skip',
  },
  jobs: {
    new: 'New job', sent: 'Applied', replied: 'Replied',
    interested: 'Interview', customer: 'Got the job', not_interested: 'Skip',
  },
};

export const stageLabel = (category: LeadCategory, stage: LeadStage): string =>
  STAGE_LABELS[category]?.[stage]
  ?? { new: 'New', sent: 'Sent', replied: 'Replied', interested: 'Interested', customer: 'Customer', not_interested: 'Not interested' }[stage];

/** Plain heading + accent per category so formats look different at a glance. */
export const CATEGORY_FORMAT: Record<LeadCategory, { title: string; accent: string; badge: string }> = {
  grants: { title: 'Grant — check eligibility, then apply', accent: 'border-l-4 border-l-emerald-400', badge: 'bg-emerald-950 text-emerald-200' },
  investors: { title: 'Investor — check fit, then pitch', accent: 'border-l-4 border-l-violet-400', badge: 'bg-violet-950 text-violet-200' },
  jobs: { title: 'Job — check pay and location, then apply', accent: 'border-l-4 border-l-sky-400', badge: 'bg-sky-950 text-sky-200' },
  sales: { title: 'Sales lead — approach while intent is fresh', accent: 'border-l-4 border-l-teal-400', badge: 'bg-teal-950 text-teal-glow' },
  company: { title: 'Company — could buy or partner', accent: 'border-l-4 border-l-teal-400', badge: 'bg-teal-950 text-teal-glow' },
  individual: { title: 'Individual — one person to win over', accent: 'border-l-4 border-l-teal-400', badge: 'bg-teal-950 text-teal-glow' },
  competitor: { title: 'Competitor signal — unhappy rival user', accent: 'border-l-4 border-l-amber-400', badge: 'bg-amber-950 text-amber-200' },
  news: { title: 'News update — fresh moment to act', accent: 'border-l-4 border-l-navy-500', badge: 'bg-navy-700 text-mist-200' },
};
