// 7-Day Customer Sprint, freelance-platform search, buying signals,
// follow-up reminders, proof collector, daily top 10 hot leads.
import { cleanInline } from './markdown';
import type { HotLead } from './revenue';
import { salesGate } from './salesFocus';
import type { Lead } from './types';

export interface SprintDay {
  day: number;
  title: string;
  goal: string;
  tasks: string[];
  searchMode: string;
  searchGoal: string;
}

/** A plain daily plan. No sales guarantee — it is a work plan, not a promise. */
export function sprintPlan(businessName: string, keyword: string): SprintDay[] {
  const biz = cleanInline(businessName).replace(/\b[be]stieconnect\b/gi, 'BestieConnect') || 'your business';
  const kw = cleanInline(keyword) || 'your offer';
  return [
    { day: 1, title: 'Pick the offer and the buyer', goal: `One clear offer from ${biz}, one kind of buyer, one price.`,
      tasks: ['Write the offer in one sentence: who it helps, what result, price.', 'Add or check your business profile and keywords.', 'Set your own user/company/money target in Growth targets.'],
      searchMode: 'customers', searchGoal: `companies looking for ${kw}` },
    { day: 2, title: 'Find hot leads', goal: 'Build today\'s top 10 list from fresh proof.',
      tasks: ['Run a recommended search and a competitor bad-review search.', 'Open the top 10 hot leads below and read their proof.', 'Delete weak leads so the list stays clean.'],
      searchMode: 'competitor_reviews', searchGoal: `users unhappy switching alternative ${kw}` },
    { day: 3, title: 'Send first messages', goal: 'Approve and send personal messages to the top 10.',
      tasks: ['Use each lead\'s Approach plan — sales angle first, proof second.', 'Approve every message yourself before sending.', 'Record who you contacted in the follow-up tracker below.'],
      searchMode: 'conversations', searchGoal: `looking for help ${kw}` },
    { day: 4, title: 'Signals and partners', goal: 'Catch companies that just hired, raised money, or launched.',
      tasks: ['Run the buying-signals search (hiring, funding, new website, bad reviews).', 'Pitch 3 partners who already serve your buyer.', 'Post one helpful post from your social calendar.'],
      searchMode: 'signals', searchGoal: `companies hiring funding new website ${kw}` },
    { day: 5, title: 'Freelance platforms and jobs', goal: 'Fresh paid work and clients on public listings.',
      tasks: ['Search Upwork, Fiverr, Contra, Toptal and Freelancer public listings.', 'Apply on the company career page when there is one; paste your profile link.', 'Never pay anyone who promises a guaranteed job.'],
      searchMode: 'freelance', searchGoal: `fresh freelance work ${kw}` },
    { day: 6, title: 'Follow up and collect proof', goal: 'Replies, reminders, testimonials with permission.',
      tasks: ['Send one gentle follow-up to anyone due below. Stop if they say no.', 'Ask happy customers for a quote and tick permission before publishing.', 'Turn one real result into a short case study below.'],
      searchMode: 'customers', searchGoal: `companies looking for ${kw}` },
    { day: 7, title: 'Close and review', goal: 'Quotes out, money counted, next week planned.',
      tasks: ['Send quotes with a payment link to interested leads.', 'Log real revenue and conversions — only true numbers.', 'Keep the best search as a saved daily search; delete the rest.'],
      searchMode: 'customers', searchGoal: `companies looking for ${kw}` },
  ];
}

export const FREELANCE_PLATFORMS = [
  { key: 'upwork', name: 'Upwork', domain: 'upwork.com', note: 'Public job pages only. Apply on the company career page when the same job is there.' },
  { key: 'fiverr', name: 'Fiverr', domain: 'fiverr.com', note: 'Public gig and buyer request pages.' },
  { key: 'contra', name: 'Contra', domain: 'contra.com', note: 'Public freelance opportunities and profiles.' },
  { key: 'toptal', name: 'Toptal', domain: 'toptal.com', note: 'Public roles and talent pages. Screening is strict — verify on their site.' },
  { key: 'freelancer', name: 'Freelancer', domain: 'freelancer.com', note: 'Public project listings. Watch for scams; never pay to get hired.' },
] as const;

/** Exact search words per platform — shown under Advanced details only. */
export function freelanceQueries(keyword: string): { platform: string; query: string }[] {
  const kw = cleanInline(keyword) || 'customer support';
  return FREELANCE_PLATFORMS.map((p) => ({
    platform: p.name,
    query: `site:${p.domain} ${kw} hiring OR job OR project`,
  }));
}

export const BUYING_SIGNALS = [
  { key: 'hiring', label: 'Hiring now', query: 'company hiring new team growth' },
  { key: 'funding', label: 'Just raised funding', query: 'startup raised funding seed round announced' },
  { key: 'new_website', label: 'New website / launch', query: 'company launches new website product launch' },
  { key: 'bad_reviews', label: 'Bad reviews of competitors', query: 'unhappy switching alternative bad review' },
] as const;

export function signalQueries(keyword: string): { signal: string; query: string }[] {
  const kw = cleanInline(keyword);
  return BUYING_SIGNALS.map((s) => ({ signal: s.label, query: `${s.query} ${kw}`.trim() }));
}

export interface FollowUp {
  id: string;
  name: string;
  channel: string;
  contactedAt: string; // yyyy-mm-dd
  dueAt: string;
  status: 'waiting' | 'replied' | 'closed' | 'no_reply';
  note: string;
}

export function followUpDue(f: FollowUp, today = new Date()): boolean {
  if (f.status !== 'waiting') return false;
  return f.dueAt <= today.toISOString().slice(0, 10);
}

export function sortFollowUps(list: FollowUp[], today = new Date()): (FollowUp & { due: boolean })[] {
  return list
    .map((f) => ({ ...f, due: followUpDue(f, today) }))
    .sort((a, b) => Number(b.due) - Number(a.due) || a.dueAt.localeCompare(b.dueAt));
}

export function replyRate(list: FollowUp[]): { contacted: number; replied: number; pct: number } {
  const contacted = list.length;
  const replied = list.filter((f) => f.status === 'replied' || f.status === 'closed').length;
  return { contacted, replied, pct: contacted ? Math.round((replied / contacted) * 100) : 0 };
}

export interface ProofItem {
  id: string;
  kind: 'testimonial' | 'case_study' | 'result';
  name: string;
  quote: string;
  result: string;
  permission: boolean;
  at: string;
}

/** Only proof with permission may be published. Never invent quotes. */
export function publishableProof(list: ProofItem[]): ProofItem[] {
  return list.filter((p) => p.permission && p.quote.trim().length > 0);
}

export function caseStudyText(p: ProofItem, businessName: string): string {
  const biz = cleanInline(businessName).replace(/\b[be]stieconnect\b/gi, 'BestieConnect') || 'We';
  return [
    `${cleanInline(p.name)} — case study`,
    p.result ? `Result: ${cleanInline(p.result)}` : '',
    p.quote ? `"${cleanInline(p.quote)}"` : '',
    p.permission ? `Shared with permission. ${biz} can help you next — reply to start.` : 'Not for publishing yet — get permission first.',
  ].filter(Boolean).join('\n');
}

/** Daily top 10 to work: gated sales-eligible leads only (vendor, tender,
 *  crypto/exchange and article rows never appear), Hot first then Warm.
 *  Revenue "best hot leads" is stricter: Hot with real intent only. */
export function dailyTop10(leads: Lead[], now = new Date()): HotLead[] {
  return leads
    .filter((l) => l.stage !== 'customer' && l.stage !== 'not_interested' && !l.metadata?.do_not_contact)
    .map((lead) => {
      const gate = salesGate(lead, [], '', now);
      return { lead, hotScore: gate.view.salesScore, gate,
        reasons: [`${gate.view.heat} · sales score ${gate.view.salesScore}/100`, ...gate.view.reasons.slice(0, 2)] };
    })
    .filter((r) => r.gate.eligible)
    .sort((a, b) => b.hotScore - a.hotScore)
    .slice(0, 10)
    .map(({ lead, hotScore, reasons }) => ({ lead, hotScore, reasons }));
}
