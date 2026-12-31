/**
 * Growth / user-acquisition engine — pure, testable, no network.
 * State lives in businesses.icp.growth (existing JSON column, no migration)
 * and lead conversions in leads.metadata.conversion. Honest rules:
 * manual counts are labelled manual, money is only what the user recorded,
 * no auto-post/send anywhere — drafts need approval, user posts themselves.
 */
import type { Lead, LeadStage } from './types';
import { plainSourceLabel, plural } from './format';

export interface GrowthTarget {
  users: number; companies: number; revenue: number; currency: string;
  deadline: string; // yyyy-mm-dd or ''
  manualUsers: number; manualCompanies: number; manualRevenue: number;
}
export interface Campaign {
  id: string; name: string; audience: string; channel: string; goal: string;
  createdAt: string; done: string[]; // checklist item ids done
  approvedDrafts: string[]; // draft ids user approved (still posts themselves)
}
export interface GrowthState { target: GrowthTarget; campaigns: Campaign[] }

export const EMPTY_GROWTH: GrowthState = {
  target: { users: 0, companies: 0, revenue: 0, currency: '', deadline: '', manualUsers: 0, manualCompanies: 0, manualRevenue: 0 },
  campaigns: [],
};

export function readGrowth(icp: unknown): GrowthState {
  const g = (icp as { growth?: Partial<GrowthState> } | null | undefined)?.growth;
  if (!g) return structuredClone(EMPTY_GROWTH);
  return {
    target: { ...EMPTY_GROWTH.target, ...(g.target ?? {}) },
    campaigns: Array.isArray(g.campaigns) ? g.campaigns : [],
  };
}

export interface Conversion { type: 'user' | 'company'; value: number; currency: string; at: string }
export function leadConversion(lead: Lead): Conversion | null {
  const c = lead.metadata?.conversion as Conversion | undefined;
  return c && (c.type === 'user' || c.type === 'company') ? c : null;
}

export interface Progress {
  users: number; companies: number; revenue: number;
  userGap: number; companyGap: number; revenueGap: number;
  daysLeft: number | null; overdue: boolean;
  usersPerDay: number | null; companiesPerWeek: number | null; revenuePerWeek: number | null;
  pctUsers: number; pctCompanies: number; pctRevenue: number;
}
const pct = (have: number, target: number) => (target > 0 ? Math.min(100, Math.round((have / target) * 100)) : 0);

export function growthProgress(state: GrowthState, leads: Lead[], now = new Date()): Progress {
  const t = state.target;
  const conv = leads.map(leadConversion).filter(Boolean) as Conversion[];
  const users = t.manualUsers + conv.filter((c) => c.type === 'user').length;
  const companies = t.manualCompanies + conv.filter((c) => c.type === 'company').length;
  const revenue = t.manualRevenue + conv.reduce((s, c) => s + (Number(c.value) || 0), 0);
  const userGap = Math.max(0, t.users - users);
  const companyGap = Math.max(0, t.companies - companies);
  const revenueGap = Math.max(0, t.revenue - revenue);
  let daysLeft: number | null = null;
  if (t.deadline) {
    const d = new Date(`${t.deadline}T23:59:59`);
    if (!Number.isNaN(d.getTime())) daysLeft = Math.ceil((d.getTime() - now.getTime()) / 86_400_000);
  }
  const paceDays = daysLeft !== null && daysLeft > 0 ? daysLeft : null;
  return {
    users, companies, revenue, userGap, companyGap, revenueGap,
    daysLeft, overdue: daysLeft !== null && daysLeft < 0,
    // Pace/gap only exist after the USER sets that target — never preset.
    usersPerDay: paceDays && t.users > 0 ? Math.ceil((userGap / paceDays) * 10) / 10 : null,
    companiesPerWeek: paceDays && t.companies > 0 ? Math.ceil((companyGap / paceDays) * 7 * 10) / 10 : null,
    revenuePerWeek: paceDays && t.revenue > 0 ? Math.ceil((revenueGap / paceDays) * 7) : null,
    pctUsers: pct(users, t.users), pctCompanies: pct(companies, t.companies), pctRevenue: pct(revenue, t.revenue),
  };
}

export function funnelCounts(leads: Lead[]): { stage: LeadStage; count: number }[] {
  const stages: LeadStage[] = ['new', 'sent', 'replied', 'interested', 'customer', 'not_interested'];
  return stages.map((stage) => ({ stage, count: leads.filter((l) => l.stage === stage).length }));
}

/** Internal source keys in plain words for people. One canonical label
 *  per source: exa, exa_mcp and brave are all "Web search", hn and
 *  hn_algolia are both "Hacker News" — never two rows with one name. */
export function plainSourceName(source: string): string {
  const extra: Record<string, string> = {
    devhunt: 'DevHunt', devto: 'Dev.to', bluesky: 'Bluesky', lemmy: 'Lemmy',
    mastodon: 'Mastodon', remote_ok: 'Remote OK', remotive: 'Remotive',
    arbeitnow: 'Arbeitnow', jobicy: 'Jobicy', stack_exchange: 'Stack Exchange',
    weworkremotely: 'We Work Remotely',
  };
  const key = source.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return extra[key] ?? plainSourceLabel(source);
}

export interface SourceRoi { source: string; leads: number; customers: number; revenue: number }
export function sourceRoi(leads: Lead[]): SourceRoi[] {
  const map = new Map<string, SourceRoi>();
  for (const lead of leads) {
    const conv = leadConversion(lead);
    // Merge aliases first, then count this lead once per merged source:
    // a lead found by both exa and brave is one Web search lead, and its
    // recorded revenue is counted once under Web search.
    const sources = [...new Set((lead.source_keys.length ? lead.source_keys : ['unknown'])
      .map((key) => plainSourceName(key)))];
    for (const source of sources) {
      const row = map.get(source) ?? { source, leads: 0, customers: 0, revenue: 0 };
      row.leads += 1;
      if (lead.stage === 'customer' || conv) row.customers += 1;
      if (conv) row.revenue += Number(conv.value) || 0;
      map.set(source, row);
    }
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue || b.customers - a.customers || b.leads - a.leads);
}

export interface LaunchChannel {
  key: string; label: string; url: string; audience: string; cost: string;
  status: 'live-search' | 'manual-launch' | 'key-needed' | 'planned';
  note: string; searchGoal: string;
}
/** Checked 23 Dec 2026: DevHunt has no public API/RSS, robots disallows
 *  /api/, but its public tools sitemap sends CORS * — that powers search.
 *  Submission is manual (GitHub/Google sign-in); free listing queues long,
 *  paid launch week was $49 per its guide — verify before paying. */
export const LAUNCH_CHANNELS: LaunchChannel[] = [
  { key: 'devhunt', label: 'DevHunt', url: 'https://devhunt.org', audience: 'Developers / dev tools', cost: 'Free listing (long queue); paid launch week — verify current price', status: 'live-search',
    note: 'Search live here from its public list. Launching is manual: sign in with GitHub/Google, Submit, paste website, pick a Tuesday launch week, maker comment pinned.',
    searchGoal: 'developer tools launching on DevHunt in my category' },
  { key: 'product_hunt', label: 'Product Hunt', url: 'https://www.producthunt.com', audience: 'Makers, early adopters', cost: 'Free launch', status: 'key-needed',
    note: 'Launching is manual: schedule, tagline, gallery, maker comment, reply all day. Never buy votes.',
    searchGoal: 'products launching for my audience this week' },
  { key: 'show_hn', label: 'Hacker News — Show HN', url: 'https://news.ycombinator.com/show', audience: 'Developers, founders', cost: 'Free', status: 'live-search',
    note: 'Search live via Hacker News source. Posting is manual and must be a real thing people can try; no vote rings.',
    searchGoal: 'Show HN launches asking for feedback' },
  { key: 'devto_launch', label: 'Dev.to launch post', url: 'https://dev.to', audience: 'Developers', cost: 'Free', status: 'live-search',
    note: 'Search live via Dev.to source. Post a useful build story, not an ad; reply to comments.',
    searchGoal: 'developers launching tools and asking for feedback' },
  { key: 'indie_hackers', label: 'Indie Hackers', url: 'https://www.indiehackers.com', audience: 'Bootstrapped founders', cost: 'Free', status: 'planned',
    note: 'Manual: product page and milestone posts with real numbers.',
    searchGoal: 'indie founders looking for first users' },
  { key: 'betalist', label: 'BetaList', url: 'https://betalist.com', audience: 'Early adopters', cost: 'Free queue / paid fast-track — verify', status: 'manual-launch',
    note: 'Manual submission for pre-launch/beta. Good for waitlist signups before public launch.',
    searchGoal: 'beta products collecting early users' },
  { key: 'uneed', label: 'Uneed', url: 'https://www.uneed.best', audience: 'Makers, tool hunters', cost: 'Free queue / paid — verify', status: 'manual-launch',
    note: 'Manual daily launch queue. Prepare tagline, logo, screenshots.',
    searchGoal: 'new tools launching today for my audience' },
  { key: 'fazier', label: 'Fazier', url: 'https://fazier.com', audience: 'Makers, SaaS hunters', cost: 'Free / paid — verify', status: 'manual-launch',
    note: 'Manual launch listing. Reuse Product Hunt assets.',
    searchGoal: 'SaaS products launching this week' },
  { key: 'reddit_communities', label: 'Reddit communities', url: 'https://www.reddit.com', audience: 'Niche communities', cost: 'Free', status: 'key-needed',
    note: 'Search needs Reddit approval. Posting: read each community rules, be a member first, no spam.',
    searchGoal: 'community members asking for tools like mine' },
];

export function launchChecklist(channelKey: string): { id: string; label: string }[] {
  const common = [
    { id: 'landing', label: 'Landing page says who it is for, the problem, and one clear signup button' },
    { id: 'demo', label: 'Working demo or free trial people can try in under 2 minutes' },
    { id: 'assets', label: 'Logo, 3 screenshots, short tagline (under 60 characters)' },
    { id: 'maker-comment', label: 'Maker comment drafted: who you are, why you built it, what feedback you want' },
    { id: 'supporters', label: 'List of real supporters to notify on launch day (no bought votes, ever)' },
    { id: 'reply-plan', label: 'Block launch day to reply to every comment within the hour' },
    { id: 'track', label: 'Track signups by source (ask new users where they found you; record conversions on leads)' },
  ];
  const extra: Record<string, { id: string; label: string }[]> = {
    devhunt: [
      { id: 'devhunt-signin', label: 'Sign in on DevHunt with GitHub/Google and open Submit' },
      { id: 'devhunt-week', label: 'Pick a Tuesday launch week (free queue is long; paid week price verified before paying)' },
      { id: 'devhunt-devtool', label: 'Confirm it counts as a developer tool (software, AI agent, open source…)' },
    ],
    product_hunt: [
      { id: 'ph-schedule', label: 'Schedule launch (12:01am PT), hunter/maker roles set' },
      { id: 'ph-gallery', label: 'Gallery images + first comment ready' },
    ],
    show_hn: [
      { id: 'hn-title', label: 'Title starts with Show HN and says plainly what it does' },
      { id: 'hn-try', label: 'Link goes to something people can try without signup if possible' },
    ],
  };
  return [...(extra[channelKey] ?? []), ...common];
}

export function dailyActions(p: Progress, funnel: { stage: LeadStage; count: number }[]): string[] {
  const get = (s: LeadStage) => funnel.find((f) => f.stage === s)?.count ?? 0;
  const actions: string[] = [];
  if (p.usersPerDay !== null && p.userGap > 0) {
    actions.push(`Pace check: you need about ${p.usersPerDay} new users per day to hit your target by the deadline.`);
  }
  actions.push('Approve and send outreach drafts to your highest-score new leads (you send them yourself; you choose how many).');
  if (get('replied') > 0) actions.push(`Reply to ${plural(get('replied'), 'lead')} who already replied — warmest path to users.`);
  if (get('interested') > 0) actions.push(`Close ${plural(get('interested'), 'interested lead')}: offer a trial, pilot or call today.`);
  actions.push('Post once where your users gather (community, Dev.to, or launch site) — draft below, approve before posting.');
  actions.push('Ask partners/communities for a share, integration or pilot.');
  actions.push('Run one competitor-reviews search and approach unhappy competitor users.');
  actions.push('Record every new user/company/revenue on the leads board so source ROI stays true.');
  return actions;
}

export function postDrafts(biz: { name: string; description?: string | null; website_url?: string | null; keywords?: string[] }): { id: string; channel: string; title: string; body: string }[] {
  const name = (biz.name || 'Our product').replace(/bestieconnect/gi, 'BestieConnect');
  const desc = ((biz.description ?? '').trim() || 'a tool we built for a problem we kept hitting').replace(/\.+$/, '');
  const link = biz.website_url?.trim() ? ` ${biz.website_url.trim()}` : '';
  const usable = (biz.keywords ?? []).map((k) => k.trim()).filter((k) => k && k.length <= 40 && k.split(/\s+/).length <= 4 && !/lead[- ]agent/i.test(k));
  const kw = usable.slice(0, 2).join(' and ');
  return [
    { id: 'launch-post', channel: 'DevHunt / Product Hunt maker comment', title: `${name} — maker comment`,
      body: `Hi, I built ${name}: ${desc}. It is for people who deal with ${kw || 'this problem'} every week. I would love honest feedback: what is confusing, what is missing, and would you use it again next week? Try it here:${link || ' add your link before posting.'}` },
    { id: 'show-hn', channel: 'Hacker News — Show HN', title: `Show HN: ${name}`,
      body: `${name}: ${desc}. Built it because existing options did not fit. Happy to answer technical questions and hear where it breaks.${link}` },
    { id: 'community', channel: 'Community post (Reddit / forum / Discord)', title: `I built ${name} for ${kw || 'this problem'} — feedback wanted`,
      body: `I kept struggling with this, so I built ${name}: ${desc}. Not selling anything here — I want to know if it actually helps. What would make it useful for you?${link}` },
    { id: 'devto', channel: 'Dev.to build story', title: `How I built ${name} and what I learned`,
      body: `The problem, the first version, what users said, and what changed. ${desc}. Full story and demo:${link || ' add your link before posting.'}` },
  ];
}

export interface NextAction { title: string; detail: string; href: string; priority: number }
export function nextBestActions(input: {
  progress: Progress | null; funnel: { stage: LeadStage; count: number }[];
  roi: SourceRoi[]; closingSoon: { label: string; days: number }[]; dueSearches: number;
  hasTarget: boolean; hasBusiness: boolean;
}): NextAction[] {
  const out: NextAction[] = [];
  const get = (s: LeadStage) => input.funnel.find((f) => f.stage === s)?.count ?? 0;
  if (!input.hasBusiness) out.push({ title: 'Add your business profile', detail: 'Growth targets, suggested searches and launch drafts all come from it.', href: '/settings', priority: 100 });
  if (input.hasBusiness && !input.hasTarget) out.push({ title: 'Set a user, company and money target', detail: 'A number with a deadline turns searching into a daily pace you can hit.', href: '/growth', priority: 95 });
  if (get('interested') > 0) out.push({ title: `Close ${plural(get('interested'), 'interested lead')}`, detail: 'Interested leads are the shortest path to users and revenue. Offer a trial or call today.', href: '/leads', priority: 90 });
  if (get('replied') > 0) out.push({ title: `Reply to ${plural(get('replied'), 'lead')} who replied`, detail: 'Warm conversations beat cold outreach. Reply today.', href: '/leads', priority: 85 });
  for (const c of input.closingSoon.slice(0, 2)) {
    out.push({ title: `${c.label} closes in ${plural(c.days, 'day')}`, detail: 'Deadline money/opportunity — check eligibility and decide now, not later.', href: '/opportunities', priority: 80 - c.days });
  }
  if (input.progress && input.progress.userGap > 0 && input.progress.usersPerDay !== null) {
    out.push({ title: `You need about ${input.progress.usersPerDay} users/day`, detail: `${input.progress.userGap} users to go${input.progress.daysLeft !== null ? ` in ${input.progress.daysLeft} days` : ''}. Launch channels + daily outreach close the gap.`, href: '/growth', priority: 75 });
  }
  const best = input.roi.find((r) => r.customers > 0);
  if (best) out.push({ title: `Double down on ${plainSourceName(best.source)}`, detail: `It brought ${plural(best.customers, 'customer')}${best.revenue ? ` and ${best.revenue} recorded revenue` : ''}. Run more searches there.`, href: '/searches', priority: 70 });
  if (get('new') >= 10) out.push({ title: `Work your ${get('new')} new leads`, detail: 'Approve outreach drafts for the highest scores first.', href: '/outreach', priority: 65 });
  if (input.dueSearches > 0) out.push({ title: `Run ${plural(input.dueSearches, 'due saved search', 'due saved searches')}`, detail: 'Fresh leads keep the funnel full.', href: '/searches', priority: 60 });
  out.push({ title: 'Launch where your users already are', detail: 'DevHunt, Product Hunt, Show HN, Dev.to — checklist and drafts are ready on Growth.', href: '/growth', priority: 50 });
  return out.sort((a, b) => b.priority - a.priority).slice(0, 6);
}

/** Parse DevHunt's public tools sitemap (CORS *, robots-allowed). */
export function parseDevHuntSitemap(xml: string): { slug: string; url: string; lastmod: string | null }[] {
  const out: { slug: string; url: string; lastmod: string | null }[] = [];
  const re = /<url><loc>(https:\/\/devhunt\.org\/tool\/([^<]+))<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?<\/url>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) out.push({ slug: m[2], url: m[1], lastmod: m[3] ?? null });
  return out;
}
export const slugWords = (slug: string) => slug.replace(/[-_]+/g, ' ').trim();
