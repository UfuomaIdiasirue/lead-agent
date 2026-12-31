/**
 * Sales-focused organisation of leads and searches.
 * Categories Ufuoma asked for: Sales, News update, Individual, Company,
 * Competitor. Pure functions so they are unit-tested; no data is invented —
 * every signal comes from the lead/evidence already stored.
 */
import type { Evidence, Lead } from './types';
import { signalStack } from './gtm';

export type LeadCategory = 'sales' | 'grants' | 'investors' | 'jobs' | 'news' | 'individual' | 'company' | 'competitor';

export const LEAD_CATEGORIES: { value: LeadCategory | 'all'; label: string; hint: string }[] = [
  { value: 'all', label: 'All, sales first', hint: 'Everything, hottest sales chances at the top' },
  { value: 'sales', label: 'Sales', hint: 'People showing buying intent — approach these first' },
  { value: 'grants', label: 'Grants', hint: 'Grant, scholarship, embassy and funding opportunities — not sales leads' },
  { value: 'investors', label: 'Investors', hint: 'Investors and accelerators — not sales leads' },
  { value: 'jobs', label: 'Jobs', hint: 'Job openings and hiring opportunities — not sales leads' },
  { value: 'company', label: 'Company', hint: 'Organisations that could buy or partner' },
  { value: 'individual', label: 'Individual', hint: 'Single people: users, buyers, creators' },
  { value: 'competitor', label: 'Competitor', hint: 'Unhappy competitor users and rival signals' },
  { value: 'news', label: 'News update', hint: 'Launches, funding, hiring and other fresh updates' },
];

const BUYING = /\b(looking for|need|needs|want|wants|buy|buying|purchase|price|pricing|cost|quote|budget|hire|hiring|switching|alternative|recommend|tool for|help with|struggling|frustrated|unhappy|no system|manual)\b/i;
const NEWSY = /\b(launch|launched|announc|funding|raised|acqui|partnership|partner with|new feature|released|expanding|opening|hiring|appointed|award|wins?|growth|revenue|customers?)\b/i;
const COMPETITOR = /\b(unhappy|switching from|alternative to|bad review|complaint|frustrated with|cancel|refund|downtime|outage)\b/i;

/** Tender / RFP / procurement wording. A lone "procurement manager" role
 *  is not a tender; a procurement notice/process/deadline is. */
export const TENDER_RE = /\b(tenders?|request for proposals?|rfp|invitation to bid|bid deadline|submit (a |your )?bid|procurement (notice|process|opportunit\w+|portal|deadline|tender)|public procurement)\b/i;
export function isTenderText(text: string): boolean { return TENDER_RE.test(text); }

export interface SalesIntent { hasIntent: boolean; kinds: string[] }
/** Real buying intent only: wants now, unhappy seeking better, no system
 *  yet, or pain plus a change trigger. Tender/RFP wording is not sales
 *  intent, and neither is job seeking or a negated need. */
export function salesIntent(text: string): SalesIntent {
  const kinds: string[] = [];
  const negated = /\b(do not|don't|does not|not|never|no longer)\b[^.]{0,30}\b(need|want|looking|seeking|interested)\b/i.test(text);
  const jobSeeking = /\b(looking for|seeking|need|want)\b[^.]{0,40}\b(a job|work|a role|a position|remote (job|role|work)|employment)\b/i.test(text);
  if (!negated && !jobSeeking
    && /\b(looking for|recommendations for|can anyone recommend|any recommendations|we need|i need|seeking|request a quote|vendor selection|looking to buy|what do you use)\b/i.test(text)) kinds.push('wants_now');
  if (/\b(unhappy|frustrated|bad experience|terrible|switching from|alternative to)\b/i.test(text)
    && /\b(better|alternative|recommend|looking for|switching|instead|replace)\b/i.test(text)) kinds.push('unhappy_switch');
  if (/\b(no system|don't have|do not have|nothing in place|doing it manually|manual process|spreadsheet|starting from scratch|no tool|no process)\b/i.test(text)) kinds.push('no_system');
  if (/\b(burnout|struggling|overload|turnover|churn|complaint|manual|stress|backlog|overwhelmed|absenteeism)\b/i.test(text)
    && /\b(hiring|funding|raised|expanding|new head|new director|return to office|growing team|new office|merger)\b/i.test(text)) kinds.push('pain_trigger');
  return { hasIntent: kinds.length > 0, kinds };
}

function textOf(lead: Lead, evidence: Evidence[]): string {
  return [
    lead.name, lead.classification ?? '', lead.industry ?? '',
    String(lead.metadata?.title ?? ''),
    ...evidence.map((e) => `${e.quote} ${e.signal_type ?? ''}`),
  ].join(' ');
}

export function categoryForMode(mode?: string | null): LeadCategory | null {
  if (!mode) return null;
  if (['grants','grant_givers','bids_tenders','scholarships','embassy_grants','credits','ngo_grants'].includes(mode)) return 'grants';
  if (['investors','accelerators'].includes(mode)) return 'investors';
  if (['jobs','freelance'].includes(mode)) return 'jobs';
  if (mode === 'competitor_reviews') return 'competitor';
  if (['signals','emerging','trending'].includes(mode)) return 'news';
  if (['customers','conversations','campus_customers','local','sellers','data_market'].includes(mode)) return 'sales';
  if (['users','communities','student_research','creators','ngo_volunteers'].includes(mode)) return 'individual';
  if (['partners','partnerships','universities','podcasts','events','university_boards','ngos','ngo_donors','ngo_partnerships'].includes(mode)) return 'company';
  return null;
}

export function leadCategory(lead: Lead, evidence: Evidence[] = [], searchMode?: string | null): LeadCategory {
  // Tenders/RFPs/procurement always belong in Grants, never Sales — even
  // when a sales search found them.
  if (lead.classification === 'tender' || isTenderText(textOf(lead, evidence))) return 'grants';
  const routed = categoryForMode(searchMode) ?? categoryForMode(String(lead.metadata?.search_mode ?? ''));
  if (routed) return routed;
  const cls0 = lead.classification ?? '';
  if (['grant','scholarship','embassy_grant','tender'].includes(cls0)) return 'grants';
  if (['investor','accelerator'].includes(cls0)) return 'investors';
  if (['job','freelance'].includes(cls0)) return 'jobs';
  if (cls0 === 'news') return 'news';
  const text = textOf(lead, evidence);
  // Existing misrouted rows: strong opportunity wording wins over buying words.
  if (/\b(grant|scholarship|fellowship|call for proposals|embassy funding|applications open.*funding)\b/i.test(text)) return 'grants';
  if (/\b(investor|venture capital|accelerator programme|pitch deck.*funding)\b/i.test(text) && lead.kind === 'opportunity') return 'investors';
  if (/\b(job opening|vacancy|apply now.*role|hiring.*remote role)\b/i.test(text) && lead.kind === 'opportunity') return 'jobs';
  if (lead.metadata?.competitor_review || lead.classification === 'competitor' || COMPETITOR.test(text) && /competitor|switching|alternative/i.test(text)) {
    return 'competitor';
  }
  const cls = lead.classification ?? '';
  if (cls === 'active_buyer' || cls === 'high_intent' || BUYING.test(text)) return 'sales';
  if (evidence.some((e) => /news|funding|launch|hiring/i.test(e.signal_type ?? '')) || NEWSY.test(text)) return 'news';
  if (lead.kind === 'organisation') return 'company';
  if (lead.kind === 'person') return 'individual';
  return 'news';
}

export interface SalesView {
  category: LeadCategory;
  /** 0-100 sales priority: intent + company + contact route + freshness. */
  salesScore: number;
  heat: 'Hot' | 'Warm' | 'Cold';
  moneyAngle: string;
  nextAction: string;
  reasons: string[];
}

export function salesView(lead: Lead, evidence: Evidence[] = [], offer = '', now = new Date(), searchMode?: string | null): SalesView {
  const category = leadCategory(lead, evidence, searchMode);
  const text = textOf(lead, evidence);
  const tender = category === 'grants' && isTenderText(text);
  const intent = salesIntent(text);
  const reasons: string[] = [];
  let score = Math.round((lead.score ?? 40) * 0.45);
  if (lead.classification === 'active_buyer') { score += 25; reasons.push('Actively looking to buy'); }
  else if (lead.classification === 'high_intent') { score += 18; reasons.push('Strong buying intent'); }
  else if (BUYING.test(text)) { score += 14; reasons.push('Words show a need or buying intent'); }
  if (lead.kind === 'organisation') { score += 10; reasons.push('Company — can pay for a team'); }
  if (lead.website_url || lead.domain) { score += 8; reasons.push('Has a public website to approach through'); }
  const enrichment = lead.metadata?.enrichment as { emails?: string[] } | undefined;
  if (enrichment?.emails?.length) { score += 8; reasons.push('Public contact email stated on their page'); }
  if (evidence.length >= 2) { score += 5; reasons.push(`${evidence.length} pieces of proof`); }
  const newest = evidence.reduce<string | null>(
    (acc, e) => (e.published_at && (!acc || e.published_at > acc) ? e.published_at : acc), null);
  if (newest) {
    const days = (now.getTime() - new Date(newest).getTime()) / 86_400_000;
    if (days <= 7) { score += 10; reasons.push('Fresh this week'); }
    else if (days <= 30) { score += 5; reasons.push('Fresh this month'); }
    else if (days > 365) { score -= 10; reasons.push('Old proof — check before approaching'); }
  }
  const urls = evidence.map((e) => e.url).join(' ').toLowerCase();
  if (/g2\.com|capterra\.com|trustpilot\.com|softwareadvice\.com|getapp\.com|alternativeto\.net|saashub\.com/.test(urls)) {
    score -= 30; reasons.push('Review/directory page — not the customer; find the unhappy user instead');
  }
  if (/\b(top \d+|best \d+|ultimate guide|complete guide|how to|checklist|tutorial)\b/i.test(text) || /\/(blog|guide|resources|learn)\//.test(urls)) {
    score -= 22; reasons.push('Article/guide about the topic — not a buyer');
  }
  if (/\b(book a demo|start (your )?free trial|our platform|our software|our solution|we help companies|we help teams|trusted by|pricing plans)\b/i.test(text)) {
    score -= 34; reasons.push('Vendor selling a similar offer — not a buyer');
  }
  const wantsNow = /\b(looking for|recommendations for|can anyone recommend|we need|i need|seeking|request for proposals|vendor selection)\b/i.test(text);
  const unhappyBetter = /\b(unhappy|frustrated|bad experience|terrible|switching|alternative to)\b/i.test(text)
    && /\b(better|alternative|recommend|looking for|switching|instead)\b/i.test(text);
  const noSystem = /\b(no system|don't have|do not have|nothing in place|doing it manually|manual process|spreadsheet|starting from scratch)\b/i.test(text);
  const alreadyHas = /\b(we (use|built|created|launched|introduced|offer|provide|run|have)|our (platform|software|system|programme|program|solution|tool|service))\b/i.test(text);
  if (unhappyBetter) { score += 22; reasons.push('Unhappy with current option, seeking better — switch chance'); }
  else if (wantsNow) { score += 22; reasons.push('Wants this now — they said they are looking'); }
  else if (noSystem) { score += 18; reasons.push('No system yet / manual work — needs a first solution'); }
  if (alreadyHas && !unhappyBetter && !wantsNow) { score -= 34; reasons.push('Already has / built a system — skip, not a buyer'); }
  if (/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(text)) { score += 10; reasons.push('Public email stated in proof'); }
  if (/\b(founder|ceo|head of|hr manager|hr director|people ops|operations manager|director|owner)\b/i.test(text)) {
    score += 8; reasons.push('Decision-maker role in proof');
  }
  if (/\b(vendor selection|request a quote)\b/i.test(text)) {
    score += 12; reasons.push('Why now: they are choosing a vendor now');
  } else if (/\b(hiring|funding|raised|expanding|new head|return to office)\b/i.test(text)
      && /\b(burnout|struggling|overload|turnover|churn|complaint|manual|stress|backlog)\b/i.test(text)) {
    score += 10; reasons.push('Why now: pain plus a change trigger');
  }
  const stack = signalStack(text);
  if (stack.layers.length) { score += Math.round(stack.stackScore * 0.6); reasons.push(stack.whyNow); }
  if (lead.stage === 'replied' || lead.stage === 'interested') { score += 12; reasons.push('Already replied / interested'); }
  if (lead.stage === 'customer') { score = Math.max(score, 90); reasons.push('Already a customer — upsell / referral'); }
  if (lead.stage === 'not_interested') score = Math.min(score, 20);
  const vendorLike = /\b(book a demo|start (your )?free trial|our platform|our software|our solution|we help companies|we help teams|trusted by|pricing plans)\b/i.test(text);
  if ((vendorLike || alreadyHas) && !unhappyBetter && !wantsNow && lead.stage !== 'customer') score = Math.min(score, 25);
  // Tender/RFP/procurement: routed to Grants, never a hot sales lead.
  if (tender) { score = Math.min(score, 30); reasons.push('Tender or RFP — belongs in Grants, not Sales'); }
  // Off-topic finds (crypto, recipe apps) stay low unless that is the offer.
  const offTopic = /\b(crypto|bitcoin|ethereum|nft|token sale|recipe app|cooking app|meal planner|food recipes?)\b/i.test(text)
    && !/\b(crypto|bitcoin|recipe|cooking|food|meal)\b/i.test(offer);
  if (offTopic && category !== 'grants') { score = Math.min(score, 35); reasons.push('Looks off-topic for this offer — kept low'); }
  // Hot (and any score near 100) needs real intent evidence in the words,
  // or a reply/interested stage. A high stored score alone is not intent.
  const repliedIntent = lead.stage === 'replied' || lead.stage === 'interested';
  if (!intent.hasIntent && !repliedIntent) {
    if (score >= 70) reasons.push('No clear buying intent in the proof yet — not Hot');
    score = Math.min(score, 69);
  }
  if (lead.stage === 'not_interested') score = Math.min(score, 20);
  score = Math.max(0, Math.min(100, score));
  const heat: SalesView['heat'] = score >= 70 ? 'Hot' : score >= 45 ? 'Warm' : 'Cold';
  const offerText = offer.trim() ? `your ${offer.trim()}` : 'what you sell';
  const moneyAngle =
    tender ? 'Tender opportunity — check the deadline and bid rules, then bid on the official page. Not a sales lead.'
    : category === 'grants' ? 'Funding opportunity — check eligibility and deadline, then apply on the official page.'
    : category === 'investors' ? 'Investor or accelerator — check fit and stage before pitching.'
    : category === 'jobs' ? 'Job opportunity — check the role and apply on the official page.'
    : category === 'competitor'
      ? `They are unhappy with a rival — offer a simple switch to ${offerText}.`
      : category === 'company'
        ? `A company that could pay for ${offerText} for their team.`
        : category === 'sales'
          ? `Showing buying intent now — ${offerText} could solve the problem they stated.`
          : category === 'news'
            ? `Fresh update (launch, funding or hiring) — a good moment to pitch ${offerText}.`
            : `One person who could start using ${offerText} and tell others.`;
  const nextAction =
    lead.stage === 'customer' ? 'Ask for a referral or a bigger plan.'
    : lead.stage === 'replied' || lead.stage === 'interested' ? 'Reply today with price and a simple next step.'
    : lead.stage === 'sent' ? 'Follow up once, short and helpful.'
    : tender ? 'Open the tender notice, check the deadline and eligibility, then prepare a bid if it fits.'
    : category === 'competitor' ? 'Open proof, find the unhappy person/company (not the review site), then send a switch-help draft.'
    : heat === 'Hot' ? 'Open Approach plan and send the draft today (you approve first).'
    : heat === 'Warm' ? 'Read the proof, then send the approach draft this week.'
    : 'Keep for later, or delete if it does not fit.';
  return { category, salesScore: score, heat, moneyAngle, nextAction, reasons };
}

/** Sales-first ordering: heat/score, then newest proof. */
export function sortSalesFirst<T extends { lead: Lead; view: SalesView; newest: string | null }>(rows: T[]): T[] {
  return [...rows].sort((a, b) =>
    b.view.salesScore - a.view.salesScore ||
    String(b.newest ?? '').localeCompare(String(a.newest ?? '')));
}

export function categoryCounts(views: SalesView[]): Record<LeadCategory, number> {
  const counts: Record<LeadCategory, number> = { sales: 0, grants: 0, investors: 0, jobs: 0, news: 0, individual: 0, company: 0, competitor: 0 };
  for (const v of views) counts[v.category] += 1;
  return counts;
}
