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
  // Looking for investors/customers/talent/applicants is not buying.
  const notBuying = /\b(looking for|seeking|need|want|hiring)\b[^.]{0,40}\b(investors?|funding|customers?|clients?|partners?|employees?(?!\s+(wellbeing|engagement|experience|benefits|health|support|tool|platform|survey|feedback))|talent|applicants?|candidates?|users to join)\b/i.test(text);
  if (!negated && !jobSeeking && !notBuying && !isTenderText(text)
    && /\b(looking for|recommendations for|can anyone recommend|any recommendations|we need|i need|seeking|request a quote|vendor selection|looking to buy|what do you use)\b/i.test(text)) kinds.push('wants_now');
  if (/\b(unhappy|frustrated|bad experience|terrible|switching from|alternative to)\b/i.test(text)
    && /\b(better|alternative|recommend|looking for|switching|instead|replace)\b/i.test(text)) kinds.push('unhappy_switch');
  if (/\b(no system|don't have|do not have|nothing in place|doing it manually|manual process|spreadsheet|starting from scratch|no tool|no process)\b/i.test(text)) kinds.push('no_system');
  if (/\b(burnout|struggling|overload|turnover|churn|complaint|manual|stress|backlog|overwhelmed|absenteeism)\b/i.test(text)
    && /\b(hiring|funding|raised|expanding|new head|new director|return to office|growing team|new office|merger)\b/i.test(text)) kinds.push('pain_trigger');
  return { hasIntent: kinds.length > 0, kinds };
}

function textOf(lead: Lead, evidence: Evidence[]): string {
  const meta = lead.metadata ?? {};
  const metaText = ['title', 'description', 'summary', 'snippet', 'quote']
    .map((k) => String(meta[k] ?? '')).join(' ');
  const enrichment = meta.enrichment as { description?: string; title?: string } | undefined;
  return [
    lead.name, lead.classification ?? '', lead.industry ?? '',
    lead.domain ?? '', lead.website_url ?? '', metaText,
    enrichment?.description ?? '', enrichment?.title ?? '',
    ...evidence.map((e) => `${e.quote} ${e.signal_type ?? ''} ${e.url ?? ''}`),
  ].join(' ');
}

/** Display-time sales gate for stale saved rows. A stored score of 100,
 *  an "active buyer" label or a sales search mode must never keep a
 *  vendor, tender/RFP, crypto/coin/exchange, article or review page in
 *  Sales, Hot or outreach. Only the words on the lead/proof decide. */
export type SalesBlocker = 'tender' | 'crypto' | 'vendor' | 'already_has' | 'article' | 'off_topic' | 'not_sales';

const CRYPTO_RE = /(crypto\w*|bitcoin|ethereum|blockchain|stablecoins?|nfts?|token sale|coins?|coin exchange|crypto exchange|bitget|binance|coinbase|kraken|fireblocks|web3|defi|pi network|pi coin|opensea|nft marketplace|\w+coin)\b/i;
const EXCHANGE_RE = /\b(bitget|binance|coinbase|kraken|crypto exchange|coin exchange|trading exchange)\b/i;
const VENDOR_STRONG_RE = /\b(book a demo|start (your )?free trial|our (platform|software|solution|tool|service|product)|we help (companies|teams|businesses)|trusted by|pricing plans|sign up for (our|the)|get started with (our|the)|leading (provider|platform|software)|bidscope|tender (platform|software|portal)|procurement (platform|software)|bid (platform|software|management (platform|software)))\b/i;
const VENDOR_WEAK_RE = /\b((software|platform|solution|tool) for (teams|companies|businesses|hr|managers)|helps (companies|teams|businesses)|designed for (teams|companies|businesses)|all-in-one (platform|software|solution))\b/i;
const ALREADY_HAS_RE = /\b(we (use|built|created|launched|introduced|offer|provide|run|have)|our (platform|software|system|programme|program|solution|tool|service))\b/i;
const ARTICLE_RE = /\b(top \d+|best \d+|ultimate guide|complete guide|how to|checklist|tutorial)\b/i;
const REVIEW_RE = /g2\.com|capterra\.com|trustpilot\.com|softwareadvice\.com|getapp\.com|alternativeto\.net|saashub\.com/i;
const RECIPE_RE = /\b(recipes?|cooking|chef|meal planner|food blog|food recipes?|recipe finder|restaurant menu|entertainment|celebrity|movies?|music video|gaming|esports|foodie|cuisine|kitchen tips|dinner ideas)\b/i;
/** Generic page headings / categories are not a person or company. */
export function isJunkLeadName(name: string | null | undefined): boolean {
  const n = String(name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!n || n.length < 3) return true;
  if (/^(january|february|march|april|may|june|july|august|september|october|november|december|linkedin(\.com)?|subjects? of interest|overalls?|aprons?|select ?software ?reviews?|software reviews?|home|homepage|welcome|untitled|not found|page not found|company not found|overview|about us|contact us|pricing|features|solutions|products|services|blog|news|resources|careers|jobs|sign in|log in|get started|book a demo)$/.test(n)) return true;
  if (/\b(subjects? of interest|software reviews?|review site|directory listing)\b/.test(n)) return true;
  // Clothing/product category headings, e.g. "Overalls Aprons".
  if (/^(overalls?|aprons?|uniforms?|workwear|clothing|shoes|boots|gloves|hats|caps)(\s+(overalls?|aprons?|uniforms?|workwear|clothing|shoes|boots|gloves|hats|caps))*$/.test(n)) return true;
  return false;
}

export function salesBlockers(
  lead: Lead, evidence: Evidence[] = [], offer = '',
): { blockers: SalesBlocker[]; reasons: string[] } {
  const text = textOf(lead, evidence);
  const urls = evidence.map((e) => e.url).join(' ').toLowerCase();
  const intent = salesIntent(text);
  const unhappySwitch = intent.kinds.includes('unhappy_switch');
  const replied = lead.stage === 'replied' || lead.stage === 'interested' || lead.stage === 'customer';
  const offerIsCrypto = CRYPTO_RE.test(offer) || /\b(exchange|trading)\b/i.test(offer);
  const offerIsFood = /\b(recipe|cooking|food|meal)\b/i.test(offer);
  const blockers: SalesBlocker[] = [];
  const reasons: string[] = [];
  const add = (b: SalesBlocker, reason: string) => { blockers.push(b); reasons.push(reason); };

  // A tender notice/RFP belongs in Grants. A tender *platform vendor*
  // (Bidscope-style) is a vendor, not a tender to bid on.
  const tenderNotice = lead.classification === 'tender'
    || /\b(invitation to bid|request for proposals?|rfp|bid deadline|submit (a |your )?bid|procurement (notice|process|opportunit\w+|deadline)|public procurement|call for tenders?|tenders? (notice|opportunit\w+|deadline|closing))\b/i.test(text)
    || (isTenderText(text) && !VENDOR_STRONG_RE.test(text));
  if (tenderNotice) {
    add('tender', 'Tender or RFP — belongs in Grants, not Sales');
  }
  if (!offerIsCrypto && (CRYPTO_RE.test(text) || EXCHANGE_RE.test(text)
    || /\bexchange\b/i.test(lead.name) && /\b(coin|crypto|trading|bitcoin)\b/i.test(text))) {
    add('crypto', 'Crypto, coin or exchange find — not a sales lead for this offer');
  }
  // A vendor selling its own offer is not a buyer, however it was scored.
  // An unhappy user seeking a switch, or someone who already replied,
  // is a real prospect and is not blocked by vendor words alone.
  if (!unhappySwitch && !replied
    && (VENDOR_STRONG_RE.test(text) || (VENDOR_WEAK_RE.test(text) && !intent.hasIntent))) {
    add('vendor', 'Vendor selling a similar offer — not a buyer');
  } else if (!unhappySwitch && !replied && !intent.hasIntent && ALREADY_HAS_RE.test(text)) {
    add('already_has', 'Already has / built a system — skip, not a buyer');
  }
  if (!unhappySwitch && !replied
    && (ARTICLE_RE.test(text) || /\/(blog|guide|resources|learn)\//.test(urls) || REVIEW_RE.test(urls))) {
    add('article', 'Article, guide or review page — not the customer');
  }
  if (!offerIsFood && RECIPE_RE.test(text)) {
    add('off_topic', 'Recipe, food or entertainment find — off-topic for this offer, kept out of Sales');
  }
  if (isJunkLeadName(lead.name)) {
    add('not_sales', 'Page heading or category, not a real person or company — kept out of Sales');
  }
  return { blockers, reasons };
}

/** True when this lead may sit in Sales / Hot / outreach at display time. */
export function isSalesEligible(
  lead: Lead, evidence: Evidence[] = [], offer = '', searchMode?: string | null,
): boolean {
  return salesGate(lead, evidence, offer, new Date(), searchMode).eligible;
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

export function leadCategory(
  lead: Lead, evidence: Evidence[] = [], searchMode?: string | null, offer = '',
): LeadCategory {
  // Display gate first: tender/crypto/vendor/article rows leave Sales
  // whatever their stored score, classification or search mode says.
  // Recipe/food/entertainment and junk-heading rows leave Sales too.
  const { blockers } = salesBlockers(lead, evidence, offer);
  if (blockers.includes('tender')) return 'grants';
  if (blockers.some((b) => ['crypto', 'vendor', 'already_has', 'article', 'off_topic', 'not_sales'].includes(b))) return 'news';
  const cls0 = lead.classification ?? '';
  if (['grant','scholarship','embassy_grant','tender'].includes(cls0)) return 'grants';
  if (['investor','accelerator'].includes(cls0)) return 'investors';
  if (['job','freelance'].includes(cls0)) return 'jobs';
  if (cls0 === 'news') return 'news';
  // A grants/investors/jobs search mode (passed in or stored on the row)
  // wins over a sales mode from the other source.
  const routedModes = [categoryForMode(searchMode),
    categoryForMode(String(lead.metadata?.search_mode ?? '')),
    categoryForMode(String(lead.metadata?.mode ?? ''))];
  const nonSales = routedModes.find((c) => c === 'grants' || c === 'investors' || c === 'jobs');
  if (nonSales) return nonSales;
  const routed = routedModes.find(Boolean);
  if (routed) return routed;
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
  const category = leadCategory(lead, evidence, searchMode, offer);
  const text = textOf(lead, evidence);
  const tender = category === 'grants' && isTenderText(text);
  const intent = salesIntent(text);
  const gate = salesBlockers(lead, evidence, offer);
  const blocked = gate.blockers.length > 0;
  const reasons: string[] = [...gate.reasons];
  // Stored score is only a weak hint (45%): a stale 100 cannot by itself
  // make a gated score near 100, and classification alone is not intent.
  let score = Math.round((lead.score ?? 40) * 0.45);
  if (!blocked && intent.hasIntent && lead.classification === 'active_buyer') { score += 25; reasons.push('Actively looking to buy'); }
  else if (!blocked && intent.hasIntent && lead.classification === 'high_intent') { score += 18; reasons.push('Strong buying intent'); }
  else if (!blocked && intent.hasIntent) { score += 14; reasons.push('Words show a need or buying intent'); }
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
  const repliedEarly = lead.stage === 'replied' || lead.stage === 'interested' || lead.stage === 'customer';
  const urls = evidence.map((e) => e.url).join(' ').toLowerCase();
  if (!repliedEarly && /g2\.com|capterra\.com|trustpilot\.com|softwareadvice\.com|getapp\.com|alternativeto\.net|saashub\.com/.test(urls)) {
    score -= 30; reasons.push('Review/directory page — not the customer; find the unhappy user instead');
  }
  if (!repliedEarly && (/\b(top \d+|best \d+|ultimate guide|complete guide|how to|checklist|tutorial)\b/i.test(text) || /\/(blog|guide|resources|learn)\//.test(urls))) {
    score -= 22; reasons.push('Article/guide about the topic — not a buyer');
  }
  if (!repliedEarly && /\b(book a demo|start (your )?free trial|our platform|our software|our solution|we help companies|we help teams|trusted by|pricing plans)\b/i.test(text)) {
    score -= 34; reasons.push('Vendor selling a similar offer — not a buyer');
  }
  const wantsNow = intent.kinds.includes('wants_now');
  const unhappyBetter = intent.kinds.includes('unhappy_switch');
  const noSystem = intent.kinds.includes('no_system');
  const alreadyHas = /\b(we (use|built|created|launched|introduced|offer|provide|run|have)|our (platform|software|system|programme|program|solution|tool|service))\b/i.test(text);
  if (unhappyBetter) { score += 22; reasons.push('Unhappy with current option, seeking better — switch chance'); }
  else if (wantsNow) { score += 22; reasons.push('Wants this now — they said they are looking'); }
  else if (noSystem) { score += 18; reasons.push('No system yet / manual work — needs a first solution'); }
  if (!repliedEarly && alreadyHas && !unhappyBetter && !wantsNow) { score -= 34; reasons.push('Already has / built a system — skip, not a buyer'); }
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
  if (lead.stage === 'replied' || lead.stage === 'interested') {
    score += 12; reasons.push('Already replied / interested');
    // A reply is real intent: Hot everywhere (Leads badge, Home brief,
    // Revenue), one hot rule — unless the row is blocked as not a buyer.
    if (!blocked) score = Math.max(score, 70);
  }
  if (lead.stage === 'customer' && !blocked) { score = Math.max(score, 90); reasons.push('Already a customer — upsell / referral'); }
  if (lead.stage === 'not_interested') score = Math.min(score, 20);
  // Display gate caps, whatever the stored score/classification/mode:
  // every blocked row is Cold and out of Sales, one gated score everywhere.
  if (blocked) score = Math.min(score, 25);
  // Hot (and any score near 100) needs real intent evidence in the words,
  // or a reply/interested stage. A high stored score alone is not intent.
  const repliedIntent = lead.stage === 'replied' || lead.stage === 'interested';
  if (blocked) score = Math.min(score, 25);
  else if (!intent.hasIntent && !repliedIntent && lead.stage !== 'customer') {
    if (score >= 70) reasons.push('No clear buying intent in the proof yet — not Hot');
    score = Math.min(score, 69);
  }
  if (lead.stage === 'not_interested') score = Math.min(score, 20);
  // 100/100 is reserved for replied/interested or multiple intent kinds;
  // a single fresh intent signal caps below 100.
  if (!repliedIntent && lead.stage !== 'customer' && intent.kinds.length < 2) {
    score = Math.min(score, 95);
  }
  score = Math.max(0, Math.min(100, score));
  const heat: SalesView['heat'] = !blocked && score >= 70 && (intent.hasIntent || repliedIntent || lead.stage === 'customer')
    ? 'Hot' : score >= 45 && !blocked ? 'Warm' : 'Cold';
  const offerText = offer.trim() ? `your ${offer.trim()}` : 'what you sell';
  const moneyAngle =
    blocked && !tender ? 'Not a sales lead for this offer — kept out of Sales, Hot and outreach.'
    : tender ? 'Tender opportunity — check the deadline and bid rules, then bid on the official page. Not a sales lead.'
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
    tender ? 'Open the tender notice, check the deadline and eligibility, then prepare a bid if it fits.'
    : blocked ? 'Do not approach as a sales lead. Keep it in its own group, or delete it if it does not fit.'
    : lead.stage === 'customer' ? 'Ask for a referral or a bigger plan.'
    : lead.stage === 'replied' || lead.stage === 'interested' ? 'Reply today with price and a simple next step.'
    : lead.stage === 'sent' ? 'Follow up once, short and helpful.'
    : category === 'competitor' ? 'Open proof, find the unhappy person/company (not the review site), then send a switch-help draft.'
    : heat === 'Hot' ? 'Open Approach plan and send the draft today (you approve first).'
    : heat === 'Warm' ? 'Read the proof, then send the approach draft this week.'
    : 'Keep for later, or delete if it does not fit.';
  return { category, salesScore: score, heat, moneyAngle, nextAction, reasons: [...new Set(reasons)] };
}

export interface SalesGate {
  /** May sit in Sales/Hot/outreach at display time. */
  eligible: boolean;
  /** Hot means eligible + real intent (or replied/interested) + score 70+. */
  hot: boolean;
  category: LeadCategory;
  view: SalesView;
  blockers: SalesBlocker[];
  reasons: string[];
  hasIntent: boolean;
}
/** The one display-time gate Leads, Revenue, Outreach (and Pipeline)
 *  share. Stored score/classification/search mode never override it. */
export function salesGate(
  lead: Lead, evidence: Evidence[] = [], offer = '', now = new Date(), searchMode?: string | null,
): SalesGate {
  const view = salesView(lead, evidence, offer, now, searchMode);
  const { blockers, reasons } = salesBlockers(lead, evidence, offer);
  const intent = salesIntent(textOf(lead, evidence));
  const replied = lead.stage === 'replied' || lead.stage === 'interested';
  const eligible = blockers.length === 0
    && ['sales', 'company', 'individual', 'competitor'].includes(view.category)
    && lead.stage !== 'not_interested'
    && !lead.metadata?.do_not_contact;
  return {
    eligible,
    hot: eligible && view.heat === 'Hot' && (intent.hasIntent || replied),
    category: view.category, view, blockers,
    reasons: reasons.length ? reasons : view.reasons,
    hasIntent: intent.hasIntent,
  };
}
/** Gated 0-100 sales score for badges/sort/filters — never the stored score. */
export function gatedSalesScore(
  lead: Lead, evidence: Evidence[] = [], offer = '', now = new Date(), searchMode?: string | null,
): number {
  return salesView(lead, evidence, offer, now, searchMode).salesScore;
}

/** The one gated Sales dataset: category Sales + eligible, with proof.
 *  Home, Leads, Pipeline, Outreach and Growth counts must agree, so a
 *  blocked recipe/crypto/vendor row is out everywhere, not just Cold. */
export function gatedSalesLeads(
  leads: Lead[], evidence: Record<string, Evidence[]> = {}, offer = '',
  searchModes: Record<string, string | null | undefined> = {},
): Lead[] {
  return leads.filter((l) => {
    const gate = salesGate(l, evidence[l.id] ?? [], offer, new Date(), searchModes[l.id]);
    return gate.eligible && gate.category === 'sales';
  });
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
