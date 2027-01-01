export type SpecStatus = 'done' | 'partial' | 'missing' | 'setup';
export interface SpecItem { area: string; feature: string; status: SpecStatus; note: string }
export const SPEC_AUDIT: SpecItem[] = [
  // §1-3 foundation
  {area:'Foundation',feature:'Sign up, workspaces, website draft, edit before save',status:'done',note:'Onboarding + Settings, evidence quotes, nothing auto-saved'},
  {area:'Foundation',feature:'Plain-words goal → query plan → multi-source search',status:'done',note:'Searches, editable plan, suggested searches'},
  {area:'Foundation',feature:'Read & score 0–100 with evidence quote, link, date, reasons',status:'done',note:'Transparent rubric, unknown dates labelled'},
  {area:'Foundation',feature:'Lead stages, no duplicates, do-not-contact, feedback',status:'done',note:'New/Sent/Replied/Interested/Customer/Not interested'},
  {area:'Foundation',feature:'Export tables + print/PDF reports',status:'done',note:'Leads, grants, pipeline CRM, analyser print'},
  {area:'Foundation',feature:'Saved searches daily/weekly, alerts, only-new leads',status:'done',note:'Daily auto-run live: Daily searches run alone every 7am Lagos, tested; only new leads added'},
  {area:'Sources',feature:'HN, GitHub, Dev.to, Stack Exchange, Bluesky, Remote OK + 7 more free sources',status:'done',note:'13+ live sources incl Lemmy/Mastodon/job feeds/DevHunt'},
  {area:'Sources',feature:'Wider web search',status:'done',note:'Wider web search live (tested, 40 leads); Brave is an optional extra'},
  {area:'Sources',feature:'Company websites, enrichment, page-stated contacts only',status:'done',note:'No guessed emails'},
  {area:'Sources',feature:'YC directory, university list, charity registers, industry directories',status:'done',note:'Live public lists in Setup and extras: YC companies, universities by country, charities/nonprofits'},
  {area:'Sources',feature:'Reddit, Craigslist, Telegram public channels',status:'setup',note:'Setup wizard with checklist in Setup and extras; Reddit needs approval, Craigslist paste-import works today, Telegram needs an approved bot'},
  {area:'Competitors',feature:'Unhappy competitor users, switching, review mining (G2 etc)',status:'done',note:'Review-platform search on the wider web, blocked sites are never read'},
  {area:'Competitors',feature:'Who uses a competitor (logos, jobs and reviews), interest over time',status:'done',note:'Tool detection + customer claims on public pages, Wikipedia views/GitHub stars, review feeds — Setup and extras'},
  {area:'Competitors',feature:'App Store + WordPress.org review feeds',status:'done',note:'Live in Setup and extras, public feeds, unhappy reviews highlighted'},
  {area:'Competitors',feature:'Product Hunt / Google Places / Yelp review feeds',status:'setup',note:'Setup wizard in Setup and extras; each needs its own account/approval/paid access; review paste-import + App Store/WordPress feeds work today'},
  {area:'Outreach',feature:'Drafts in user voice, approve each, opt-out, daily cap',status:'done',note:'Copy/send locked until approved; cap user-set'},
  {area:'Outreach',feature:'Send from connected email (Spacemail/Gmail/Outlook), follow-up after 5 days',status:'done',note:'Any user connects own custom mailbox (encrypted); approved lead + own-list queue up to 5,000 send from it; follow-up planner live'},
  {area:'Outreach',feature:'Reply detection',status:'done',note:'Connected accounts → Check replies reads recent inbox headers, classifies interested/opt-out/bounce, moves matched leads to Replied and adds opt-outs to do-not-contact'},
  // §4 opportunities
  {area:'Opportunities',feature:'Grant Radar (amount, eligibility, deadline, fit, official link)',status:'done',note:'101 programmes, all-countries default, checked date shown'},
  {area:'Opportunities',feature:'Investor Radar + Accelerator Finder',status:'done',note:'62 curated entries, filters, track in workspace'},
  {area:'Opportunities',feature:'Opportunities calendar + reminders 30/14/7/1 days',status:'done',note:'Calendar + closing-soon + your choice of 30/14/7/1-day reminders in Setup and extras (in-app)'},
  {area:'Opportunities',feature:'F6S, Grants.gov, EU portal, FundsforNGOs, Devex, VC4A, Crunchbase, OpenVC, Wellfound',status:'partial',note:'Grants.gov live; F6S/EU/FundsforNGOs/Devex/VC4A/Crunchbase/OpenVC/Wellfound official search routes for all 8 + portal paste-import and Sales boost deadline plan with urgency order + .ics calendar in Setup and extras (no public list — never read automatically)'},
  {area:'Opportunities',feature:'Upcoming/recurring grant windows, confirmed vs inferred separation',status:'done',note:'Cycle inference from past deadlines in Setup and extras, always labelled inferred vs confirmed'},
  // §5 demand
  {area:'Demand',feature:'Demand Finder: classifieds, forums, communities, buying intent',status:'done',note:'Modes + ads/newspaper/campus card; Gumtree/Jiji via wider web search'},
  {area:'Demand',feature:'Telegram Lead Finder with alerts',status:'setup',note:'Setup wizard + bot ready; approved bot only, no private groups, channel paste-import works today'},
  // §6 SEO/SEM
  {area:'SEO/SEM',feature:'Search and ad-library prospecting',status:'done',note:'Analyser + Meta/Google/TikTok ad-library angles'},
  {area:'SEO/SEM',feature:'Search Console / Analytics / Semrush / Ahrefs / PageSpeed integrations',status:'partial',note:'PageSpeed live + table import with Sales boost striking-distance/CTR-gap/protect quick wins, period compare and downloadable action plan; direct account connection still setup'},
  // §7 predictions
  {area:'Predictions',feature:'Confidence-labelled predictions, revenue scenarios, assumptions',status:'done',note:'Predictions page: daily auto-refresh from public news signals saved to account, confidence + scenarios, no guarantees'},
  {area:'Predictions',feature:'Learning lead score from customer outcomes',status:'done',note:'Learns from your real feedback + replied/customer leads; you approve before learned score shows on Leads'},
  {area:'Predictions',feature:'Funding/market/competitor trend forecasts with evidence',status:'done',note:'Trend forecast from your monthly series with confidence label + signals/watch; scenarios, never guarantees'},
  // §8 website
  {area:'Website',feature:'AI Website Analyst: clarity, being found on Google, sales and competitor compare',status:'done',note:'Dated report, evidence, fixes, shareable report'},
  {area:'Website',feature:'Continuous monitoring + change alerts',status:'partial',note:'Page copies, Sales boost change check with price-change detection, alerts inbox, re-check schedule, browser notifications, page-list changes, test alerts + daily auto-run; email reminders run daily after owner setup; browser/inbox fallback, no phone push'},
  // §9-10 workspaces
  {area:'Workspaces',feature:'Multi-business workspaces, separate data, roles/invites',status:'done',note:'Workspaces stay separate; test with a second email before inviting'},
  {area:'Workspaces',feature:'Master dashboard across workspaces',status:'done',note:'All-your-workspaces totals on the dashboard; data stays separate, summary only'},
  {area:'Safeguards',feature:'No reading logged-in pages, no private groups, no guessed contacts, no auto bulk',status:'done',note:'Enforced in sources, outreach and registry labels'},
  // §13-22 universal
  {area:'Universal',feature:'All business models B2B…G2C, marketplace, SaaS',status:'done',note:'Modes + plain-words, no forced category'},
  {area:'Universal',feature:'Prospect types: active/high-intent/potential/future, users, deciders, partners',status:'done',note:'Classification on every lead'},
  {area:'Universal',feature:'Six search modes + campus/community/bids/grant-giver modes',status:'done',note:'Searches mode picker'},
  {area:'Universal',feature:'Explainable multi-dimension scoring',status:'done',note:'7-dimension rubric with reasons'},
  {area:'Universal',feature:'Lookalike, switching, buyer keywords, geo demand, audience size, referral/community/demand-gap finders',status:'done',note:'On this page, plus recommended searches'},
  {area:'Universal',feature:'Customer retention predictor from usage data',status:'done',note:'Cohort retention, churn, expected stay and lifetime value from recorded cohorts in Setup and extras'},
  {area:'Universal',feature:'Workspace-aware learning + anonymised-learning control',status:'partial',note:'Opt-in switch (off by default), aggregate-only preview, safety check, consent record, one-tap withdraw, Sales boost anonymised-learning safety check held back under 5 workspaces; shared pool not live yet'},
  // §23-26 BestieConnect
  {area:'BestieConnect',feature:'Team/task/project integration, secure linking, safe repeat sync',status:'setup',note:'Lead Agent side live (/bestieconnect linking, consent, safe repeat sync design) + setup wizard; BestieConnect connection + first privacy fixes need approval'},
  // v2.3 AI search
  {area:'AI visibility',feature:'AI standings improver: AI guide file, questions, title and search description',status:'done',note:'Analyser action plan, copy-paste snippets'},
  {area:'AI visibility',feature:'Repeatable AI-search query tracking over time',status:'done',note:'Spec audit visibility tracker (sampled, manual checks, download)'},
  {area:'AI visibility',feature:'GitHub page check',status:'done',note:'Description, topics, homepage, licence, README and stars checked in Website check; repo monitoring over time not built'},
  {area:'AI visibility',feature:'Visibility action centre + dated PDF/CSV reporting',status:'done',note:'Website check + shareable reports + tracker download'},
  {area:'Platform',feature:'Connection for other AI tools + agency mode',status:'partial',note:'Agency mode live; tools run on this computer, copy-paste setup, live AI-tools tester + Sales boost readiness check; use by other people needs setup'},
  {area:'Platform',feature:'Billing / paid plans',status:'setup',note:'Pricing page honest early access + billing setup wizard with checkout-link checker; payment provider + prices user-set later'},
  {area:'Platform',feature:'Your own domain',status:'setup',note:'Domain setup wizard + live public DNS checker in Setup and extras; ready when you buy a domain'},
  {area:'Social',feature:'Social media calendar 1/2/6 months with UN/holiday awareness',status:'done',note:'Goal, platforms, daily idea/caption/picture brief, approve/copy, CSV/print; you post yourself'},
  {area:'News',feature:'Workspace news tracker: topics, competitors, funding, partnerships',status:'done',note:'Public sources with source and date, save to track, partnership ideas'},
  {area:'Demand',feature:'Job Finder mode for individuals',status:'done',note:'Job Finder: PDF/Word profile resume reading, job-description tailored ATS resume with true matched keywords and gaps, PDF/Word/text download, saved selected version per job, boards + data annotation, applications sync across devices; approve before submit'},
  {area:'Sell',feature:'Proposal deck, quotes/payment tracker, referral portal, webinar plan, tender alerts, win-back, leaderboard',status:'done',note:'Sell page; delete items; you send and charge yourself'},
  {area:'Demand',feature:'Podcast, creator, local business, webinar/event finder modes',status:'done',note:'Modes in Find people with approach plans on leads'},
  {area:'Social',feature:'Trending tracker: TikTok/social topics, videos, sounds',status:'done',note:'Public indexed site: queries, content ideas, track trends; logged-in pages are never read'},
  {area:'Money',feature:'Free Credits finder: cloud/AI/music/software startup credits',status:'done',note:'Curated checked Dec 2026 with eligibility/deadline/apply link, track, search mode'},
  {area:'Growth',feature:'7-Day Customer Sprint daily plan',status:'done',note:'Day-by-day tasks, tick-off, daily search angle, no sales guarantee'},
  {area:'Demand',feature:'Freelance platforms fresh public search (Upwork/Fiverr/Contra/Toptal/Freelancer)',status:'done',note:'Public indexed site search only, logged-in pages are never read'},
  {area:'Demand',feature:'Buying signals: hiring, funding, new website, bad reviews',status:'done',note:'Signals search mode with approach plans'},
  {area:'Outreach',feature:'Follow-up reminders and reply tracker',status:'done',note:'Due reminders, reply rate, in Sprint page'},
  {area:'Growth',feature:'Proof, testimonial and case study collector',status:'done',note:'Permission required before publishing, never invented'},
  {area:'Growth',feature:'Daily top 10 hot leads',status:'done',note:'Explainable ranking in Sprint page'},
  {area:'Platform',feature:'Clean professional design on phone, tablet and desktop',status:'done',note:'One design system, tidy boxes/tick boxes/search boxes, same features everywhere'},
  {area:'Sources',feature:'YouTube, Quora, Indie Hackers, Discord, OLX/Locanto classifieds',status:'partial',note:'Sales boost public source pack (YouTube/Quora/Indie Hackers/Discord/OLX) + generic news-feed reader and video check; private or logged-in pages are never read'},
  {area:'Outreach',feature:'Tracked links for posts and partners',status:'done',note:'Tracked links built in Revenue/Free Ads; record sales against them yourself'},
  {area:'Predictions',feature:'Rival Watch, News Impact, Trend Spotting',status:'partial',note:'Rival page copies + Sales boost change score, page-list changes, mention-spike calculator, alerts inbox, alerts, news + trending + Predictions area outlook/brief; email reminders run daily after owner setup; browser/inbox fallback, no phone push'},
  {area:'AI visibility',feature:'Search provider layer with fallback',status:'done',note:'Wider web search live with free-source fallback + per-workspace monthly search budget you set, enforced on runs'},
  {area:'Safeguards',feature:'Delete your data + activity record',status:'partial',note:'Export all workspace data, delete workspace leads/searches, clear browser workspace data, activity record CSV, export list with a safety code, Sales boost deletion plan; full account deletion needs support confirmation'},

  {area:'Demand',feature:'Job application portals directory + fresh career-page search',status:'done',note:'/jobs: 22 portals, Nigeria/worldwide labels, fresh site: search pack, small-company preference, applications tracker, scam checker; no auto-apply'},
  {area:'Demand',feature:'Data annotation / AI-training sites access directory',status:'done',note:'/jobs: 23 sites checked 23 Dec 2026 incl new/growing (OpenTrain, Welo, Handshake AI) and watch list; advertised pay, payout, entry, Nigeria fit; Remotasks closed in Nigeria labelled'},
];
export function specSummary(items: SpecItem[] = SPEC_AUDIT) {
  const c = { done: 0, partial: 0, missing: 0, setup: 0, total: items.length };
  for (const i of items) c[i.status]++;
  return c;
}
/** Buyer-keyword intelligence: phrases buyers use, from a seed term. */
export function buyerKeywords(seed: string): string[] {
  const s = seed.trim().toLowerCase(); if (!s) return [];
  return [`looking for ${s}`, `need ${s}`, `${s} alternative`, `best ${s} for`, `${s} pricing`, `switching from ${s}`, `${s} reviews`, `recommend ${s}`, `${s} for small teams`, `hire ${s} expert`];
}
export function lookalikeQueries(customer: string, trait: string): string[] {
  const c = customer.trim(), t = trait.trim(); if (!c) return [];
  return [`companies like ${c}${t ? ' ' + t : ''}`, `${c} competitors${t ? ' ' + t : ''}`, `alternatives to ${c}`, `${t || c} companies hiring`, `${t || c} startups funding`];
}
/** Transparent audience estimate: only from user inputs, labelled estimate. */
export function audienceEstimate(reachable: number, matchPct: number, intentPct: number) {
  const r = Math.max(0, reachable), m = Math.min(100, Math.max(0, matchPct)) / 100, i = Math.min(100, Math.max(0, intentPct)) / 100;
  return { matched: Math.round(r * m), inMarket: Math.round(r * m * i) };
}
export interface VisibilityCheck { query: string; platform: string; mentioned: boolean; date: string; note: string }
export function visibilityCsv(checks: VisibilityCheck[]): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  return ['query,platform,mentioned,date,note', ...checks.map(c => [esc(c.query), esc(c.platform), c.mentioned ? 'yes' : 'no', c.date, esc(c.note)].join(','))].join('\n');
}
export function geoDemand<T extends { country?: string | null }>(leads: T[]): { country: string; count: number }[] {
  const m = new Map<string, number>();
  for (const l of leads) { const k = (l.country || 'Unknown').trim() || 'Unknown'; m.set(k, (m.get(k) ?? 0) + 1); }
  return [...m.entries()].map(([country, count]) => ({ country, count })).sort((a, b) => b.count - a.count);
}
