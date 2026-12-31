/**
 * Revenue engine — honest math toward a USER-stated daily target
 * (Ufuoma stated $500/day on 23 Dec 2026; editable, never guaranteed).
 * State lives in businesses.icp.revenue (existing JSON, no migration).
 * Money counted is only what the user records. Nothing auto-sends,
 * auto-posts or charges anyone; checkout links are user-provided.
 */
import type { Evidence, Lead } from './types';
import { buildLeadDataset } from './leadDataset';
import { leadConversion, sourceRoi } from './growth';
import { effectiveProbability, leadDeal } from './pipeline';
import type { AdPost } from './freeAds';

export interface Offer {
  product: string; price: number; currency: string; guarantee: string;
  bonus: string; urgency: string; // only true urgency, user writes it
  checkoutStripe: string; checkoutPaystack: string;
  checkoutFlutterwave: string; checkoutGumroad: string;
  upsell: string; upsellPrice: number; crossSell: string;
}
export interface Affiliate { id: string; name: string; link: string; commissionPct: number; sales: number; revenue: number; paid: number }
export interface Testimonial { id: string; name: string; quote: string; permission: boolean; at: string }
export interface PricingVariant { label: string; price: number; visitors: number; sales: number }
export interface RevenueEntry { id: string; date: string; amount: number; source: string; note: string }

export interface RevenueState {
  dailyTarget: number; // user-stated (500), user can change
  calc: { price: number; replyRatePct: number; closeRatePct: number };
  offer: Offer;
  affiliates: Affiliate[];
  testimonials: Testimonial[];
  experiment: { name: string; a: PricingVariant; b: PricingVariant };
  log: RevenueEntry[];
  adPosts: AdPost[];
  approvedAds: string[]; // channel keys whose draft user approved (posts themselves)
}

export const EMPTY_REVENUE: RevenueState = {
  dailyTarget: 0, // blank until user sets it
  calc: { price: 0, replyRatePct: 0, closeRatePct: 0 },
  offer: {
    product: '', price: 0, currency: '', guarantee: '', bonus: '', urgency: '',
    checkoutStripe: '', checkoutPaystack: '', checkoutFlutterwave: '', checkoutGumroad: '',
    upsell: '', upsellPrice: 0, crossSell: '',
  },
  affiliates: [], testimonials: [],
  experiment: {
    name: '',
    a: { label: 'A', price: 0, visitors: 0, sales: 0 },
    b: { label: 'B', price: 0, visitors: 0, sales: 0 },
  },
  log: [], adPosts: [], approvedAds: [],
};

export function readRevenue(icp: unknown): RevenueState {
  const r = (icp as { revenue?: Partial<RevenueState> } | null | undefined)?.revenue;
  if (!r) return structuredClone(EMPTY_REVENUE);
  return {
    dailyTarget: r.dailyTarget ?? EMPTY_REVENUE.dailyTarget,
    calc: { ...EMPTY_REVENUE.calc, ...(r.calc ?? {}) },
    offer: { ...EMPTY_REVENUE.offer, ...(r.offer ?? {}) },
    affiliates: Array.isArray(r.affiliates) ? r.affiliates : [],
    testimonials: Array.isArray(r.testimonials) ? r.testimonials : [],
    experiment: {
      name: r.experiment?.name ?? '',
      a: { ...EMPTY_REVENUE.experiment.a, ...(r.experiment?.a ?? {}) },
      b: { ...EMPTY_REVENUE.experiment.b, ...(r.experiment?.b ?? {}) },
    },
    log: Array.isArray(r.log) ? r.log : [],
    adPosts: Array.isArray(r.adPosts) ? r.adPosts : [],
    approvedAds: Array.isArray(r.approvedAds) ? r.approvedAds : [],
  };
}

export interface RevenueMath {
  salesPerDay: number | null;
  conversationsPerDay: number | null; // replies needed at close rate
  outreachPerDay: number | null; // messages needed at reply rate
  leadsPerDay: number | null; // fresh leads to find (outreach pool)
  pipelineValueNeeded: number | null; // open pipeline so weighted ≈ target*30? see below
  monthlyTarget: number;
  verdict: string;
}
/**
 * Funnel: outreach --replyRate--> conversations --closeRate--> sales.
 * Pipeline needed: to expect `target` tomorrow at closeRate, the value of
 * conversations in play must be target / closeRate (expected-value math,
 * not a promise). Monthly = daily * 30.
 */
export function revenueMath(target: number, price: number, replyRatePct: number, closeRatePct: number): RevenueMath {
  const monthlyTarget = Math.max(0, target) * 30;
  if (!(target > 0) || !(price > 0)) {
    return { salesPerDay: null, conversationsPerDay: null, outreachPerDay: null, leadsPerDay: null, pipelineValueNeeded: null, monthlyTarget, verdict: target > 0 ? 'Enter your price to see the daily math.' : 'Set your daily target first — nothing is preset for you.' };
  }
  const sales = Math.ceil(target / price);
  const conversations = closeRatePct > 0 ? Math.ceil(sales / (closeRatePct / 100)) : null;
  const outreach = conversations !== null && replyRatePct > 0 ? Math.ceil(conversations / (replyRatePct / 100)) : null;
  const pipeline = closeRatePct > 0 ? Math.ceil(target / (closeRatePct / 100)) : null;
  let verdict: string;
  if (sales === 1) verdict = 'One sale a day at this price hits the target — focus on a few high-value, high-intent buyers, not volume.';
  else if (sales <= 5) verdict = 'A handful of sales a day — winnable with hot leads, fast replies and a clear checkout link.';
  else if (sales <= 20) verdict = 'Volume game at this price — you need a working funnel (traffic, partners, affiliates), not just outreach. Consider a higher-price offer or upsell.';
  else verdict = 'Very high volume at this price — outreach alone will not carry this. Raise price, bundle, or add partners/affiliates/traffic first.';
  return { salesPerDay: sales, conversationsPerDay: conversations, outreachPerDay: outreach, leadsPerDay: outreach, pipelineValueNeeded: pipeline, monthlyTarget, verdict };
}

/** Illustrative price ladder for a target — arithmetic examples only. */
export function priceLadder(target: number): { price: number; salesPerDay: number }[] {
  if (!(target > 0)) return [];
  return [25, 50, 100, 250, 500].map((price) => ({ price, salesPerDay: Math.ceil(target / price) }));
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);
export interface DailyRevenue {
  today: number; todayPct: number; gapToday: number;
  last7: number; last7Avg: number; bestDay: { date: string; amount: number } | null;
  bySource: { source: string; amount: number; entries: number }[];
}
export function dailyRevenue(log: RevenueEntry[], target: number, now = new Date()): DailyRevenue {
  const todayKey = dayKey(now);
  const today = log.filter((e) => e.date === todayKey).reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const cutoff = new Date(now); cutoff.setDate(cutoff.getDate() - 6);
  const last7Entries = log.filter((e) => e.date >= dayKey(cutoff) && e.date <= todayKey);
  const last7 = last7Entries.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const perDay = new Map<string, number>();
  for (const e of log) perDay.set(e.date, (perDay.get(e.date) ?? 0) + (Number(e.amount) || 0));
  let bestDay: DailyRevenue['bestDay'] = null;
  for (const [date, amount] of perDay) if (!bestDay || amount > bestDay.amount) bestDay = { date, amount };
  const src = new Map<string, { source: string; amount: number; entries: number }>();
  for (const e of log) {
    const key = e.source || 'Untagged';
    const row = src.get(key) ?? { source: key, amount: 0, entries: 0 };
    row.amount += Number(e.amount) || 0; row.entries += 1; src.set(key, row);
  }
  return {
    today, todayPct: target > 0 ? Math.min(100, Math.round((today / target) * 100)) : 0,
    gapToday: Math.max(0, target - today),
    last7, last7Avg: Math.round(last7 / 7), bestDay,
    bySource: [...src.values()].sort((a, b) => b.amount - a.amount),
  };
}

/** Hot leads today, through the same display-time sales gate as Leads
 *  and Outreach: vendor/tender/crypto/coin/exchange/article rows are
 *  out whatever their stored score says, and Hot needs real intent in
 *  the proof or a replied/interested stage. hotScore is the gated
 *  sales score, never the stored score. */
export interface HotLead { lead: Lead; hotScore: number; reasons: string[] }
export function hotLeads(
  leads: Lead[], now = new Date(), limit = 10, offer = '',
  evidenceByLead: Record<string, Evidence[]> = {},
  searchModes: Record<string, string | null | undefined> = {},
): HotLead[] {
  // Canonical hot from the one deduped dataset — the same count Home,
  // Leads and the daily brief show. Replied/interested hot leads first.
  const dataset = buildLeadDataset(leads, evidenceByLead, offer, searchModes, now);
  return dataset.hotLeads
    .map((lead) => {
      const gate = dataset.gates.get(lead.id)!;
      const replied = lead.stage === 'replied' || lead.stage === 'interested';
      const reasons: string[] = [];
      if (lead.stage === 'interested') reasons.push('Already interested — close today');
      else if (lead.stage === 'replied') reasons.push('Replied — answer today');
      reasons.push(...gate.view.reasons.filter((r) => !/already replied/i.test(r)));
      const deal = leadDeal(lead);
      if (deal.value > 0) reasons.push(`Deal value set: ${deal.currency} ${deal.value} at ${effectiveProbability(lead)}%`);
      return { lead, hotScore: gate.view.salesScore, reasons: [...new Set(reasons)], replied };
    })
    .sort((a, b) => Number(b.replied) - Number(a.replied) || b.hotScore - a.hotScore)
    .slice(0, limit)
    .map(({ lead, hotScore, reasons }) => ({ lead, hotScore, reasons }));
}

export const HOT_LEADS_TODAY_SHOWN = 10;
export interface HotLeadsPage { total: number; shown: HotLead[]; showingLabel: string }
/** Revenue list page: heading uses the full hot count, while the
 *  visible list stays capped. The label says so plainly. */
export function hotLeadsPage(
  leads: Lead[], now = new Date(), limit = HOT_LEADS_TODAY_SHOWN, offer = '',
  evidenceByLead: Record<string, Evidence[]> = {},
  searchModes: Record<string, string | null | undefined> = {},
): HotLeadsPage {
  const all = hotLeads(leads, now, Number.MAX_SAFE_INTEGER, offer, evidenceByLead, searchModes);
  const shown = all.slice(0, Math.max(0, limit));
  return {
    total: all.length,
    shown,
    showingLabel: all.length > shown.length ? `Showing first ${shown.length} of ${all.length}.` : '',
  };
}

export function variantStats(v: PricingVariant): { conversionPct: number; revenuePerVisitor: number; revenue: number } {
  const revenue = v.price * v.sales;
  return {
    conversionPct: v.visitors > 0 ? Math.round((v.sales / v.visitors) * 1000) / 10 : 0,
    revenuePerVisitor: v.visitors > 0 ? Math.round((revenue / v.visitors) * 100) / 100 : 0,
    revenue,
  };
}
export function experimentWinner(a: PricingVariant, b: PricingVariant): string {
  const sa = variantStats(a); const sb = variantStats(b);
  if (a.visitors < 30 || b.visitors < 30) return 'Too early — get at least 30 visitors per variant before calling a winner.';
  if (sa.revenuePerVisitor === sb.revenuePerVisitor) return 'Tie on revenue per visitor — run longer or test a bigger price gap.';
  const w = sa.revenuePerVisitor > sb.revenuePerVisitor ? a : b;
  return `Variant ${w.label} is winning on revenue per visitor. Keep it, then test the next lever (bonus, guarantee, headline).`;
}

export const isHttpsUrl = (v: string) => /^https:\/\/[^\s]+\.[^\s]+/.test(v.trim());
export function checkoutLinks(offer: Offer): { provider: string; url: string; valid: boolean }[] {
  return [
    { provider: 'Stripe', url: offer.checkoutStripe },
    { provider: 'Paystack', url: offer.checkoutPaystack },
    { provider: 'Flutterwave', url: offer.checkoutFlutterwave },
    { provider: 'Gumroad', url: offer.checkoutGumroad },
  ].filter((l) => l.url.trim()).map((l) => ({ ...l, valid: isHttpsUrl(l.url) }));
}

export function offerSummary(offer: Offer, bizName: string): string {
  const name = (bizName || 'Our offer').replace(/bestieconnect/gi, 'BestieConnect');
  const parts = [
    offer.product ? `${name}: ${offer.product.replace(/\.+$/, '')}` : name,
    offer.price > 0 ? `Price: ${offer.currency ? `${offer.currency} ` : ''}${offer.price}` : 'Price: you set this',
    offer.bonus ? `Bonus: ${offer.bonus}` : '',
    offer.guarantee ? `Guarantee: ${offer.guarantee}` : '',
    offer.urgency ? `Timing: ${offer.urgency}` : '',
    offer.upsell ? `Optional add-on: ${offer.upsell}${offer.upsellPrice > 0 ? ` (${offer.currency} ${offer.upsellPrice})` : ''}` : '',
    ...checkoutLinks(offer).filter((l) => l.valid).map((l) => `Pay via ${l.provider}: ${l.url}`),
  ].filter(Boolean);
  return parts.join('\n');
}

export const ABANDONED_CADENCE = [
  { when: '1 hour', action: 'Friendly nudge: "Saw you started checkout — any question I can answer?" Approve before sending.' },
  { when: 'Day 1', action: 'Handle the top objection (price, trust, fit) with one proof point or testimonial you have permission to use.' },
  { when: 'Day 3', action: 'Remind of guarantee/bonus exactly as written in your offer — no fake deadlines.' },
  { when: 'Day 7', action: 'Last call only if truly closing/limited; otherwise offer a smaller starter option or a call.' },
  { when: 'Day 30', action: 'Win-back: what changed since, new result/feature, fresh checkout link.' },
];
export const REFERRAL_ASK = 'Quick favour: who else do you know dealing with this problem? One intro helps me more than any ad — and I will look after them properly.';
export const TESTIMONIAL_ASK = 'Would you be happy for me to quote you? Two lines is plenty: what changed for you, and may I use your name/company? I will not publish anything without your yes.';
export const AFFILIATE_PLAYBOOK = [
  'Recruit where buyers already trust someone: communities, creators, complementary tools, past customers.',
  'Give each partner their own tracked link from your checkout provider and record sales here.',
  'Pay commission on time, every time — partners who get paid promote again.',
  'Give partners ready copy + your offer summary; they approve/post themselves.',
  'Start with 5 partners who can each bring a few buyers, not 500 who bring none.',
];
export const REVENUE_LEVERS = [
  'Price: one large sale beats twenty small sales. Bundle an outcome, not features.',
  'Hot leads first: interested/replied leads close fastest — work them before cold search.',
  'Checkout friction: one working payment link in every approved message.',
  'Partners/affiliates: other people’s audiences multiply you beyond your own outreach hours.',
  'Upsell + referral + testimonial: every buyer is the cheapest next buyer.',
  'Double down on the source that already produced recorded revenue (see Best sources below).',
];

export function affiliateTotals(affiliates: Affiliate[]): { sales: number; revenue: number; owed: number } {
  return {
    sales: affiliates.reduce((s, a) => s + (a.sales || 0), 0),
    revenue: affiliates.reduce((s, a) => s + (a.revenue || 0), 0),
    owed: affiliates.reduce((s, a) => s + Math.max(0, Math.round(((a.revenue || 0) * (a.commissionPct || 0)) / 100) - (a.paid || 0)), 0),
  };
}

/** Recorded conversion revenue from leads (for cross-check with log). */
export function conversionRevenue(leads: Lead[]): number {
  return leads.map(leadConversion).filter(Boolean).reduce((s, c) => s + (Number(c!.value) || 0), 0);
}
export { sourceRoi };
