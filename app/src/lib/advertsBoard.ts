/** Adverts Board — paste one business ad, post it free worldwide.
 * Routes checked from public knowledge 25 Dec 2026; free tiers/rules change,
 * so every card says verify on the site. Nothing auto-posts: user approves,
 * copies, opens the official page and posts themselves. No spam/duplicates. */
import { FREE_AD_CHANNELS, utmLink, type FreeAdChannel } from './freeAds';

export type AdvertCategory =
  | 'Universities & students' | 'Job boards' | 'Directories & maps'
  | 'Classifieds & marketplaces' | 'Social & apps' | 'Communities'
  | 'Launch & startup' | 'Local & campus';

export interface AdvertRoute extends FreeAdChannel {
  category: AdvertCategory;
  region: string;      // Worldwide / Nigeria & Africa / UK / US / Europe …
  postUrl: string;     // where you actually post / claim / submit
  limit?: number;      // character limit for the tailored copy, if known
}

const r = (x: Omit<AdvertRoute, 'url'> & { url?: string }): AdvertRoute =>
  ({ url: x.postUrl, ...x });

export const ADVERT_ROUTES: AdvertRoute[] = [
  // ---- Universities & students ----
  r({ key:'handshake', name:'Handshake (employers)', category:'Universities & students', region:'US, UK + growing', audience:'University students & recent graduates', cost:'Free employer account for many schools — verify', rules:'Post real jobs/internships/events only; each university approves employers', bestFor:'Interns, graduate hires, campus events', postUrl:'https://joinhandshake.com/employers/' }),
  r({ key:'jobteaser', name:'JobTeaser (employers)', category:'Universities & students', region:'Europe', audience:'Students & young graduates', cost:'Free basic employer presence — verify', rules:'Student-relevant jobs/company page; school career centres moderate', bestFor:'European student hiring & brand', postUrl:'https://www.jobteaser.com/en/recruiter' }),
  r({ key:'prosple', name:'Prosple / GradConnection', category:'Universities & students', region:'Australia, NZ, Asia, UK, US', audience:'Students & graduates', cost:'Free listings in many markets — verify', rules:'Graduate jobs/internships and employer profiles only', bestFor:'Graduate programmes worldwide', postUrl:'https://prosple.com/employers' }),
  r({ key:'milkround', name:'Milkround / TARGETjobs', category:'Universities & students', region:'UK', audience:'UK students & graduates', cost:'Free basic options may apply — verify', rules:'Graduate roles, internships and employer content only; keep listings current', bestFor:'UK campus hiring', postUrl:'https://www.milkround.com/recruiters' }),
  r({ key:'campus_careers', name:'University career centres (direct)', category:'Universities & students', region:'Worldwide — your city', audience:'Students at one named university', cost:'Usually free with permission', rules:'Email the careers office; ask permission; student-relevant offer; give an expiry date', bestFor:'Local interns, pilots, research participants', postUrl:'https://www.google.com/search?q=university+career+centre+employers+post+job+advertise' }),
  r({ key:'student_union', name:'Student unions & societies', category:'Universities & students', region:'Worldwide — your city', audience:'Students in a society/union', cost:'Often free or cheap — ask first', rules:'Permission from union/society; sponsor value, not spam; follow campus ad rules', bestFor:'Campus customers, ambassadors', postUrl:'https://www.google.com/search?q=student+union+advertise+society+sponsorship' }),
  r({ key:'campus_boards', name:'Campus notice boards', category:'Universities & students', region:'Worldwide — your city', audience:'Students walking past', cost:'Often free with a stamp/permission', rules:'Ask permission, date the poster, remove when expired', bestFor:'Local offers, rooms, tutoring, events', postUrl:'https://www.google.com/search?q=university+notice+board+advertise+permission' }),

  // ---- Job boards (post a job / gig advert) ----
  r({ key:'indeed_employer', name:'Indeed (employers)', category:'Job boards', region:'Worldwide', audience:'Job seekers in your country', cost:'Free posting in many countries; sponsored optional — verify', rules:'Real job, clear pay/location; no fees charged to applicants', bestFor:'Hiring fast, many applicants', postUrl:'https://employers.indeed.com/' }),
  r({ key:'linkedin_jobs', name:'LinkedIn Jobs / Page posts', category:'Job boards', region:'Worldwide', audience:'Professionals', cost:'Free Page posts; job posts may be paid — verify', rules:'Real role; no engagement bait; company page required', bestFor:'Professional hiring + brand', postUrl:'https://www.linkedin.com/company/setup/new/' }),
  r({ key:'wellfound_hire', name:'Wellfound (hire)', category:'Job boards', region:'Worldwide, remote', audience:'Startup talent', cost:'Free company profile & jobs — verify', rules:'Startup roles with salary/equity honesty', bestFor:'Startup hiring', postUrl:'https://wellfound.com/recruit' }),
  r({ key:'jobberman_employer', name:'Jobberman (employers)', category:'Job boards', region:'Nigeria, Ghana, Kenya', audience:'African job seekers', cost:'Free/paid tiers — verify', rules:'Real vacancy, no applicant fees', bestFor:'Nigeria hiring', postUrl:'https://www.jobberman.com/employers' }),
  r({ key:'myjobmag', name:'MyJobMag (employers)', category:'Job boards', region:'Nigeria, Ghana, Kenya, South Africa', audience:'African job seekers', cost:'Free posting options — verify', rules:'Real vacancy with clear requirements', bestFor:'Nigeria/Africa hiring', postUrl:'https://www.myjobmag.com/employers' }),
  r({ key:'hotnigerianjobs', name:'HotNigerianJobs', category:'Job boards', region:'Nigeria', audience:'Nigerian job seekers', cost:'Free posting — verify', rules:'Real vacancy; clear apply route', bestFor:'Nigeria hiring reach', postUrl:'https://www.hotnigerianjobs.com/' }),
  r({ key:'careers24', name:'Careers24 / Pnet', category:'Job boards', region:'South Africa', audience:'South African job seekers', cost:'Paid mostly; free trials — verify', rules:'Real vacancy only, with clear pay, place and apply route', bestFor:'South Africa hiring', postUrl:'https://www.careers24.com/recruiters/' }),
  r({ key:'google_jobs', name:'Google for Jobs (via your site)', category:'Job boards', region:'Worldwide', audience:'People searching jobs on Google', cost:'Free — add job posting markup to your careers page', rules:'Accurate JobPosting structured data; keep dates current', bestFor:'Free Google job visibility', postUrl:'https://developers.google.com/search/docs/appearance/structured-data/job-posting' }),

  // ---- Directories & maps ----
  r({ key:'google_business', name:'Google Business Profile', category:'Directories & maps', region:'Worldwide', audience:'People searching near you / your service', cost:'Free', rules:'Real business, correct category/hours; post offers & photos weekly', bestFor:'Local customers, calls, directions', postUrl:'https://business.google.com/' }),
  r({ key:'bing_places', name:'Bing Places', category:'Directories & maps', region:'Worldwide', audience:'Bing / Copilot searchers', cost:'Free', rules:'Claim/import your Google listing; keep details accurate', bestFor:'Extra map/search visibility', postUrl:'https://www.bingplaces.com/' }),
  r({ key:'apple_business', name:'Apple Business Connect', category:'Directories & maps', region:'Worldwide', audience:'Apple Maps users', cost:'Free', rules:'Claim your place; accurate hours/photos', bestFor:'iPhone customers finding you', postUrl:'https://businessconnect.apple.com/' }),
  r({ key:'yelp_biz', name:'Yelp for Business', category:'Directories & maps', region:'US, Canada, Europe + more', audience:'Local service searchers', cost:'Free listing; ads optional', rules:'Claim listing; never buy or fake reviews', bestFor:'Local services & restaurants', postUrl:'https://biz.yelp.com/' }),
  r({ key:'tripadvisor', name:'Tripadvisor (owners)', category:'Directories & maps', region:'Worldwide', audience:'Travellers', cost:'Free listing', rules:'Hospitality/food/attractions; real photos & replies', bestFor:'Hotels, food, tours', postUrl:'https://www.tripadvisor.com/Owners' }),
  r({ key:'foursquare', name:'Foursquare / Swarm places', category:'Directories & maps', region:'Worldwide', audience:'Location app users', cost:'Free claim — verify', rules:'Accurate place details, hours and photos; update when anything changes', bestFor:'Local discovery', postUrl:'https://foursquare.com/business/' }),
  r({ key:'crunchbase', name:'Crunchbase (company profile)', category:'Directories & maps', region:'Worldwide', audience:'Investors, partners, press', cost:'Free basic profile', rules:'Accurate company facts only', bestFor:'Credibility with investors', postUrl:'https://www.crunchbase.com/' }),
  r({ key:'clutch', name:'Clutch / GoodFirms', category:'Directories & maps', region:'Worldwide', audience:'B2B service buyers', cost:'Free basic profile — verify', rules:'Real client reviews only', bestFor:'Agencies & B2B services', postUrl:'https://clutch.co/get-listed' }),

  // ---- Classifieds & marketplaces ----
  r({ key:'fb_marketplace', name:'Facebook Marketplace', category:'Classifieds & marketplaces', region:'Worldwide', audience:'Local buyers', cost:'Free listings', rules:'Real photos/price; commerce policies; meet safely', bestFor:'Products & local services', postUrl:'https://www.facebook.com/marketplace/create/item' }),
  r({ key:'jiji_post', name:'Jiji', category:'Classifieds & marketplaces', region:'Nigeria & Africa', audience:'Nigerian local buyers', cost:'Free basic ads; boosts optional', rules:'Real photos/prices; no duplicates; meet safely', bestFor:'Nigeria local sales', postUrl:'https://jiji.ng/' }),
  r({ key:'olx', name:'OLX', category:'Classifieds & marketplaces', region:'Africa, Asia, Europe, LatAm', audience:'Local buyers', cost:'Free basic ads in many markets — verify', rules:'Correct category; no duplicate spam', bestFor:'Local products/services', postUrl:'https://www.olx.com/' }),
  r({ key:'gumtree_post', name:'Gumtree', category:'Classifieds & marketplaces', region:'UK, AU, ZA + more', audience:'Local buyers', cost:'Free basic ads in many categories — verify', rules:'Local, accurate category; no duplicates', bestFor:'Local services/products', postUrl:'https://www.gumtree.com/post-ad' }),
  r({ key:'craigslist_post', name:'Craigslist (manual only)', category:'Classifieds & marketplaces', region:'US & cities worldwide', audience:'Local city buyers', cost:'Free in most categories; some paid', rules:'Post manually in your city; automation breaks terms — never automate', bestFor:'Local services & gigs', postUrl:'https://post.craigslist.org/' }),
  r({ key:'kijiji', name:'Kijiji', category:'Classifieds & marketplaces', region:'Canada', audience:'Canadian local buyers', cost:'Free basic ads — verify', rules:'Accurate category; no duplicates', bestFor:'Canada local sales', postUrl:'https://www.kijiji.ca/' }),
  r({ key:'locanto', name:'Locanto', category:'Classifieds & marketplaces', region:'Worldwide, by city', audience:'Local buyers', cost:'Free basic ads — verify', rules:'One ad per city/category; honest details', bestFor:'Extra local reach', postUrl:'https://www.locanto.com/' }),
  r({ key:'nextdoor_biz', name:'Nextdoor (business page)', category:'Classifieds & marketplaces', region:'US, UK, Europe, AU + more', audience:'Neighbours near you', cost:'Free business page & posts — verify', rules:'Neighbourhood value; no spam; claim your business', bestFor:'Local trust & customers', postUrl:'https://business.nextdoor.com/' }),

  // ---- Social & apps ----
  r({ key:'whatsapp_biz', name:'WhatsApp Business (catalogue, status, channels)', category:'Social & apps', region:'Worldwide', audience:'Your contacts & channel followers', cost:'Free app', rules:'Only message people who opted in; catalogue = real products/prices', bestFor:'Repeat customers, quick orders', postUrl:'https://business.whatsapp.com/' }),
  r({ key:'telegram_channel', name:'Telegram channel / groups', category:'Social & apps', region:'Worldwide', audience:'Channel subscribers, niche groups', cost:'Free', rules:'Group rules; value first; no mass DM spam', bestFor:'Community offers & updates', postUrl:'https://telegram.org/' }),
  r({ key:'instagram', name:'Instagram (posts, reels, stories)', category:'Social & apps', region:'Worldwide', audience:'Visual / consumer audience', cost:'Free posts', rules:'Disclose ads where required; real proof', bestFor:'Visual products & services', postUrl:'https://www.instagram.com/', limit:2200 }),
  r({ key:'facebook_page', name:'Facebook Page + Groups', category:'Social & apps', region:'Worldwide', audience:'Local + niche groups', cost:'Free posts', rules:'Group rules/admin approval; value post, not link spam', bestFor:'Local services, SMB, consumer', postUrl:'https://www.facebook.com/pages/create', limit:5000 }),
  r({ key:'x_post', name:'X (Twitter)', category:'Social & apps', region:'Worldwide', audience:'Builders, tech, media, news', cost:'Free posts', rules:'Build in public; no spam replies/DMs', bestFor:'Launch threads, announcements', postUrl:'https://x.com/compose/post', limit:280 }),
  r({ key:'linkedin_post', name:'LinkedIn (profile & company page)', category:'Social & apps', region:'Worldwide', audience:'Professionals, B2B buyers', cost:'Free posts', rules:'Story > ad; no engagement pods', bestFor:'B2B, HR, services', postUrl:'https://www.linkedin.com/feed/', limit:3000 }),
  r({ key:'tiktok_post', name:'TikTok', category:'Social & apps', region:'Worldwide', audience:'Consumer, young SMB', cost:'Free videos', rules:'Show result in 3 seconds; disclose ads', bestFor:'Visual products, local', postUrl:'https://www.tiktok.com/upload', limit:2200 }),
  r({ key:'youtube_post', name:'YouTube (videos & Shorts)', category:'Social & apps', region:'Worldwide', audience:'Search + subscribers', cost:'Free', rules:'Tutorial/demo value; honest titles', bestFor:'Evergreen search traffic', postUrl:'https://studio.youtube.com/', limit:5000 }),
  r({ key:'threads', name:'Threads', category:'Social & apps', region:'Worldwide', audience:'Instagram-linked audience', cost:'Free posts', rules:'Conversation first; no spam', bestFor:'Quick updates & replies', postUrl:'https://www.threads.net/', limit:500 }),
  r({ key:'bluesky', name:'Bluesky', category:'Social & apps', region:'Worldwide', audience:'Tech, media, open-web crowd', cost:'Free posts', rules:'Follow community norms; helpful posts only, no spam or mass replies', bestFor:'Dev/tech announcements', postUrl:'https://bsky.app/', limit:300 }),
  r({ key:'mastodon', name:'Mastodon (your instance)', category:'Social & apps', region:'Worldwide', audience:'Instance community', cost:'Free', rules:'Instance rules; many ban ads — ask/check first', bestFor:'Open-source & niche reach', postUrl:'https://joinmastodon.org/servers', limit:500 }),
  r({ key:'pinterest', name:'Pinterest (business)', category:'Social & apps', region:'Worldwide', audience:'Planners & shoppers', cost:'Free pins', rules:'Useful, searchable pins; link to real pages', bestFor:'Products, food, home, weddings', postUrl:'https://www.pinterest.com/business/create/', limit:500 }),
  r({ key:'quora', name:'Quora (answers & Spaces)', category:'Social & apps', region:'Worldwide', audience:'People asking questions', cost:'Free', rules:'Answer helpfully; disclose affiliation; no link spam', bestFor:'Expert credibility & search traffic', postUrl:'https://www.quora.com/' }),
  r({ key:'medium_substack', name:'Medium / Substack', category:'Social & apps', region:'Worldwide', audience:'Readers & subscribers', cost:'Free publishing', rules:'Real story/teaching; disclose promotion', bestFor:'Thought leadership, waitlist', postUrl:'https://medium.com/new-story' }),

  // ---- Communities ----
  r({ key:'reddit_post', name:'Reddit communities', category:'Communities', region:'Worldwide', audience:'Niche subreddits', cost:'Free', rules:'Read each subreddit rules; many ban self-promo; help first, disclose', bestFor:'Niche pain-point audiences', postUrl:'https://www.reddit.com/submit' }),
  r({ key:'indie_hackers_post', name:'Indie Hackers', category:'Communities', region:'Worldwide', audience:'Bootstrapped founders', cost:'Free', rules:'Real numbers/story; no pure ads', bestFor:'Founder audience & feedback', postUrl:'https://www.indiehackers.com/post' }),
  r({ key:'show_hn_post', name:'Hacker News — Show HN', category:'Communities', region:'Worldwide', audience:'Developers, founders', cost:'Free', rules:'Title starts "Show HN"; tryable link; no vote rings', bestFor:'Dev products, honest feedback', postUrl:'https://news.ycombinator.com/submit' }),
  r({ key:'discord_slack', name:'Discord / Slack communities', category:'Communities', region:'Worldwide', audience:'Niche practitioners', cost:'Free where allowed', rules:'Introduce, help first; promo only in allowed channels', bestFor:'Niche B2B/dev audiences', postUrl:'https://www.google.com/search?q=discord+slack+community+your+niche' }),
  r({ key:'devto', name:'DEV Community', category:'Communities', region:'Worldwide', audience:'Developers', cost:'Free posts', rules:'Teaching post, not an ad; disclose product', bestFor:'Dev tools & tutorials', postUrl:'https://dev.to/new' }),

  // ---- Launch & startup (from Free Ads Finder, kept) ----
  ...FREE_AD_CHANNELS
    .filter((c) => ['Launch', 'Directories'].includes(c.category))
    .map((c): AdvertRoute => ({
      ...c,
      category: c.category === 'Directories' ? 'Directories & maps' : 'Launch & startup',
      region: 'Worldwide', postUrl: c.url,
    })),


  // ---- More job boards & directories worldwide (free options vary — verify) ----
  r({ key:'ziprecruiter', name:'ZipRecruiter (employers)', category:'Job boards', region:'US, Canada, UK', audience:'Job seekers', cost:'Free trial / paid plans — verify before posting', rules:'Real job with clear pay, place and apply route', bestFor:'US hiring reach', postUrl:'https://www.ziprecruiter.com/employers' }),
  r({ key:'glassdoor_employer', name:'Glassdoor (employers)', category:'Job boards', region:'Worldwide', audience:'Job seekers researching employers', cost:'Free company profile; jobs may be paid — verify', rules:'Accurate company facts; never fake reviews', bestFor:'Employer credibility + hiring', postUrl:'https://www.glassdoor.com/employers/' }),
  r({ key:'simplyhired_employer', name:'SimplyHired (employers)', category:'Job boards', region:'US + worldwide', audience:'Job seekers', cost:'Free posting options in some markets — verify', rules:'Real vacancy; no applicant fees', bestFor:'Extra job reach', postUrl:'https://www.simplyhired.com/employers' }),
  r({ key:'jooble', name:'Jooble (employers)', category:'Job boards', region:'Worldwide', audience:'Job seekers in many countries', cost:'Free/paid options by country — verify', rules:'Real vacancy with clear location and apply route', bestFor:'International hiring', postUrl:'https://jooble.org/employers' }),
  r({ key:'adzuna', name:'Adzuna (employers)', category:'Job boards', region:'UK, US, Europe, AU + more', audience:'Job seekers', cost:'Free/paid options by country — verify', rules:'Real vacancy; accurate salary/location', bestFor:'UK/global hiring', postUrl:'https://www.adzuna.com/hire' }),
  r({ key:'careerjet', name:'CareerJet (employers)', category:'Job boards', region:'Worldwide', audience:'Job seekers by country', cost:'Free/paid options by country — verify', rules:'Real vacancy only', bestFor:'Country-by-country hiring', postUrl:'https://www.careerjet.com/partners/' }),
  r({ key:'seek_employer', name:'SEEK (employers)', category:'Job boards', region:'Australia, NZ, Asia', audience:'Job seekers', cost:'Paid mostly; free options may apply — verify', rules:'Real vacancy with clear pay/place', bestFor:'Australia/NZ/Asia hiring', postUrl:'https://www.seek.com.au/employers' }),
  r({ key:'jobstreet_employer', name:'JobStreet (employers)', category:'Job boards', region:'Southeast Asia', audience:'Job seekers', cost:'Free/paid tiers — verify', rules:'Real vacancy; no applicant fees', bestFor:'Southeast Asia hiring', postUrl:'https://www.jobstreet.com/employers' }),
  r({ key:'bayt_employer', name:'Bayt (employers)', category:'Job boards', region:'Middle East & North Africa', audience:'Job seekers', cost:'Free/paid tiers — verify', rules:'Real vacancy with clear requirements', bestFor:'MENA hiring', postUrl:'https://www.bayt.com/en/employers/' }),
  r({ key:'naukri_employer', name:'Naukri (employers)', category:'Job boards', region:'India, Gulf', audience:'Job seekers', cost:'Paid mostly; free options may apply — verify', rules:'Real vacancy only', bestFor:'India hiring', postUrl:'https://www.naukri.com/recruiters' }),
  r({ key:'reed_employer', name:'Reed (employers)', category:'Job boards', region:'UK', audience:'UK job seekers', cost:'Free/paid options — verify', rules:'Real vacancy; clear salary/location', bestFor:'UK hiring', postUrl:'https://www.reed.co.uk/recruiters' }),
  r({ key:'stepstone_employer', name:'StepStone (employers)', category:'Job boards', region:'Europe', audience:'European job seekers', cost:'Paid mostly; verify free options', rules:'Real vacancy only', bestFor:'European hiring', postUrl:'https://www.stepstone.com/recruiters/' }),
  r({ key:'remoteok_post', name:'Remote OK (post a job)', category:'Job boards', region:'Worldwide, remote', audience:'Remote workers', cost:'Paid posting; verify current price', rules:'Fully remote real role; clear pay', bestFor:'Remote hiring', postUrl:'https://remoteok.com/hire-remotely' }),
  r({ key:'weworkremotely_post', name:'We Work Remotely (post a job)', category:'Job boards', region:'Worldwide, remote', audience:'Remote workers', cost:'Paid posting; verify current price', rules:'Remote role; honest requirements', bestFor:'Remote hiring', postUrl:'https://weworkremotely.com/hire' }),
  r({ key:'himalayas_hire', name:'Himalayas (hire)', category:'Job boards', region:'Worldwide, remote', audience:'Remote talent', cost:'Free/paid options — verify', rules:'Remote role with timezone/pay clarity', bestFor:'Remote startup hiring', postUrl:'https://himalayas.app/companies' }),
  r({ key:'yellowpages', name:'Yellow Pages / local directories', category:'Directories & maps', region:'Worldwide, by country', audience:'Local service searchers', cost:'Free basic listing in many countries — verify', rules:'Real business details; correct category', bestFor:'Local trust and calls', postUrl:'https://www.google.com/search?q=yellow+pages+free+business+listing+add+your+business' }),
  r({ key:'hotfrog', name:'Hotfrog', category:'Directories & maps', region:'Worldwide', audience:'Local business searchers', cost:'Free basic listing — verify', rules:'Accurate business profile', bestFor:'Local directory presence', postUrl:'https://www.hotfrog.com/' }),
  r({ key:'cylex', name:'Cylex', category:'Directories & maps', region:'Europe + worldwide', audience:'Local service searchers', cost:'Free basic listing — verify', rules:'Accurate details and opening hours', bestFor:'Local services', postUrl:'https://www.cylex.net/' }),
  r({ key:'brownbook', name:'Brownbook', category:'Directories & maps', region:'Worldwide', audience:'Local business searchers', cost:'Free basic listing — verify', rules:'Claim and keep details accurate', bestFor:'Extra local visibility', postUrl:'https://www.brownbook.net/' }),
  r({ key:'alignable', name:'Alignable', category:'Directories & maps', region:'US, Canada + growing', audience:'Small business owners', cost:'Free profile — verify', rules:'Real local business; helpful networking, no spam', bestFor:'SMB referrals', postUrl:'https://www.alignable.com/' }),
  r({ key:'trustpilot_biz', name:'Trustpilot (business)', category:'Directories & maps', region:'Worldwide', audience:'Customers checking reviews', cost:'Free profile — verify', rules:'Invite real customers only; never fake reviews', bestFor:'Trust for online businesses', postUrl:'https://business.trustpilot.com/' }),

  // ---- Local & campus ----
  r({ key:'newspapers_local', name:'Local newspapers — free classifieds', category:'Local & campus', region:'Your city', audience:'Local readers', cost:'Free/cheap lines — verify per paper', rules:'Short honest ad; category rules', bestFor:'Local services, older audience', postUrl:'https://www.google.com/search?q=local+newspaper+free+classified+ads+post' }),
  r({ key:'radio_community', name:'Community radio / local blogs', category:'Local & campus', region:'Your city', audience:'Local listeners/readers', cost:'Often free community slots — ask', rules:'Community value; ask the station/blog first', bestFor:'Local trust & events', postUrl:'https://www.google.com/search?q=community+radio+advertise+local+business' }),
  r({ key:'church_community', name:'Church / mosque / community boards', category:'Local & campus', region:'Your area', audience:'Congregation & neighbours', cost:'Often free with permission', rules:'Permission first; respectful, relevant offer', bestFor:'Local services & events', postUrl:'https://www.google.com/search?q=community+notice+board+advertise+local' }),
];

export const ADVERT_CATEGORIES: AdvertCategory[] = [
  'Universities & students', 'Job boards', 'Directories & maps',
  'Classifieds & marketplaces', 'Social & apps', 'Communities',
  'Launch & startup', 'Local & campus',
];

/** Find-more search routes: paste city/country, get exact searches to run. */
export function advertSearchRoutes(place: string, niche: string): { label: string; url: string }[] {
  const p = place.trim() || 'your city';
  const n = niche.trim() || 'your business';
  const q = (s: string) => `https://www.google.com/search?q=${encodeURIComponent(s)}`;
  return [
    { label: `Universities in ${p} — advertise / careers office`, url: q(`university ${p} employers advertise career centre post job`) },
    { label: `Student unions & societies in ${p}`, url: q(`student union ${p} advertise sponsorship society`) },
    { label: `Free classifieds in ${p}`, url: q(`free classifieds post ad ${p}`) },
    { label: `Free business directories in ${p}`, url: q(`free business directory list your business ${p}`) },
    { label: `Job boards hiring in ${p}`, url: q(`post a job free ${p} employer`) },
    { label: `${n} communities & groups to post in`, url: q(`${n} community group facebook reddit discord`) },
    { label: `Local newspapers & blogs in ${p}`, url: q(`${p} local newspaper blog advertise classifieds`) },
  ];
}

export interface PastedAd {
  title: string; body: string; link: string; audience: string;
  price: string; contact: string; place: string;
}

/** Tailor the pasted ad for one route: tracked link, category framing,
 *  character limit respected. Only uses words the user pasted. */
export function tailorAd(route: AdvertRoute, ad: PastedAd): { title: string; body: string; trackedLink: string } {
  const trackedLink = utmLink(ad.link, route.key, 'advert-board', ad.title);
  const link = trackedLink || ad.link.trim();
  const title = ad.title.trim() || 'Our offer';
  const parts: string[] = [];
  if (route.category === 'Universities & students')
    parts.push(`For students${ad.place.trim() ? ` in ${ad.place.trim()}` : ''}:`);
  if (route.category === 'Job boards')
    parts.push('We are hiring / offering work:');
  if (ad.body.trim()) parts.push(ad.body.trim());
  if (ad.audience.trim()) parts.push(`Who it is for: ${ad.audience.trim()}.`);
  if (ad.price.trim()) parts.push(`Price: ${ad.price.trim()}.`);
  if (link) parts.push(link);
  if (ad.contact.trim()) parts.push(`Contact: ${ad.contact.trim()}`);
  let body = fixDomainToProfile(parts.join('\n'), ad.link);
  if (route.limit && body.length > route.limit) {
    const tail = link ? `\n${link}` : '';
    body = body.slice(0, Math.max(0, route.limit - tail.length - 1)).trimEnd() + '…' + tail;
  }
  return { title, body, trackedLink };
}

export interface AdvertPost {
  id: string; routeKey: string; date: string; url: string;
  status: 'planned' | 'posted' | 'live' | 'expired';
  clicks: number; sales: number; revenue: number;
}

export function advertStats(posts: AdvertPost[]) {
  const best = [...posts].sort((a, b) => b.revenue - a.revenue || b.sales - a.sales)[0];
  return {
    posted: posts.filter((p) => p.status === 'posted' || p.status === 'live').length,
    planned: posts.filter((p) => p.status === 'planned').length,
    clicks: posts.reduce((s, p) => s + (p.clicks || 0), 0),
    sales: posts.reduce((s, p) => s + (p.sales || 0), 0),
    revenue: posts.reduce((s, p) => s + (p.revenue || 0), 0),
    best: best && (best.revenue > 0 || best.sales > 0) ? best : null,
  };
}

/** Suggested order: directories first (keep working), then campus/jobs,
 *  classifieds, social, communities — stagger, never blast. */
export function advertPlan(routes: AdvertRoute[]): { day: string; names: string[]; note: string }[] {
  const by = (cat: AdvertCategory) => routes.filter((x) => x.category === cat).map((x) => x.name);
  return [
    { day: 'Day 1', names: by('Directories & maps').slice(0, 4), note: 'Claim map/directory listings first — they keep working while you sleep.' },
    { day: 'Day 2', names: [...by('Universities & students').slice(0, 2), ...by('Job boards').slice(0, 2)], note: 'Campus + job boards: ask permission, post real offers only.' },
    { day: 'Day 3', names: by('Classifieds & marketplaces').slice(0, 4), note: 'Classifieds: one honest ad per site, real photos and price.' },
    { day: 'Day 4', names: by('Social & apps').slice(0, 4), note: 'Social/apps: story first, reply to every comment.' },
    { day: 'Weekly', names: [...by('Communities').slice(0, 2), ...by('Local & campus').slice(0, 2)], note: 'Communities + local boards: help first, record clicks/sales here.' },
  ].filter((x) => x.names.length > 0);
}


export type AdvertGoal = 'customers' | 'hiring' | 'students' | 'local' | 'launch';
export const ADVERT_GOALS: { value: AdvertGoal; label: string; hint: string }[] = [
  { value: 'customers', label: 'Get customers', hint: 'Directories, social, communities and classifieds first.' },
  { value: 'hiring', label: 'Hire people', hint: 'Indeed and other job boards first. Post a real job only.' },
  { value: 'students', label: 'Reach students', hint: 'Universities, student unions and campus boards first.' },
  { value: 'local', label: 'Local customers', hint: 'Maps, local directories, classifieds and community boards first.' },
  { value: 'launch', label: 'Launch a product', hint: 'Launch sites, startup directories and founder communities first.' },
];

export interface BusinessForAdvert {
  name: string; description?: string | null; website?: string | null;
  keywords?: string[]; whoUses?: string; whoPays?: string; pains?: string;
  geographies?: string;
}

const cleanSentence = (v: string) => v.replace(/\s+/g, ' ').trim().replace(/\.+$/, '');

/** Domain in advert words always matches the profile website:
 *  bestieconnect.com in the text becomes bestieconnect.com.ng when that
 *  is the saved website. Other domains are left alone. */
export function fixDomainToProfile(text: string, profileWebsite: string | null | undefined): string {
  const host = String(profileWebsite ?? '').trim()
    .replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[/?#]/)[0];
  if (!host || !host.includes('.')) return text;
  const first = host.split('.')[0].toLowerCase();
  return text.replace(/\b(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+\.[a-z]{2,}(?:\.[a-z]{2})?)\b/gi,
    (m, found: string) => (found.split('.')[0].toLowerCase() === first ? m.replace(found, host) : m));
}

/** Create an advert ONLY from analysed/saved business facts. No invented
 *  proof, price, results or guarantees — user checks/edits before approving. */
export function advertFromBusiness(biz: BusinessForAdvert, goal: AdvertGoal = 'customers'): PastedAd {
  const name = cleanSentence(biz.name || 'Our business').replace(/bestieconnect/gi, 'BestieConnect');
  const desc = fixDomainToProfile(cleanSentence(biz.description || ''), biz.website);
  const keywords = (biz.keywords ?? []).map(cleanSentence)
    .filter((k) => k && k.length <= 40 && k.split(/\s+/).length <= 4 && !/lead[- ]agent/i.test(k)).slice(0, 3);
  const audience = cleanSentence(biz.whoUses || biz.whoPays || '');
  const place = cleanSentence(biz.geographies || '');
  // BestieConnect: specific advert from its true facts only.
  if (/^bestieconnect$/i.test(name) && goal !== 'hiring') {
    return {
      title: 'BestieConnect — spot heavy workload before burnout',
      body: [
        `${desc ? `${desc}. ` : ''}BestieConnect helps remote and hybrid teams see workload clearly and get burnout warnings early, so managers can rebalance work before people burn out.`,
        audience ? `Who it is for: ${audience}.` : 'Who it is for: team leads, HR and people managers with remote or hybrid teams.',
        'Free for individuals. Team plans start from $1 per user per month.',
        'About 100 individuals and 3 companies use BestieConnect so far.',
        'See the link to learn more. Questions welcome — we reply ourselves.',
      ].join('\n'),
      link: (biz.website || '').trim(), audience: fixDomainToProfile(audience || 'Team leads, HR and people managers', biz.website),
      price: 'Free for individuals; Team from $1/user/month', contact: '', place,
    };
  }
  const what = desc || (keywords.length ? `${name} helps with ${keywords.join(', ')}` : name);
  const opening =
    goal === 'hiring' ? `We are hiring at ${name}. ${what}.`
    : goal === 'students' ? `For students: ${what}.`
    : goal === 'local' ? `${what}${place ? ` in ${place}` : ''}.`
    : goal === 'launch' ? `We built ${name}. ${what}.`
    : `${what}.`;
  const lines = [opening];
  if (audience) lines.push(`Who it is for: ${audience}.`);
  if (biz.pains?.trim()) lines.push(`Problem it helps with: ${cleanSentence(biz.pains)}.`);
  if (keywords.length && desc) lines.push(`Helps with: ${keywords.join(' and ')}.`);
  lines.push(goal === 'hiring'
    ? 'Apply through the link. Please add the exact role, pay, place and requirements before you approve this advert.'
    : 'See the link to learn more. Questions welcome — we reply ourselves.');
  const title =
    goal === 'hiring' ? `${name} is hiring`
    : goal === 'students' ? `${name} for students`
    : desc ? `${name} — ${desc.slice(0, 70)}`
    : name;
  return {
    title: title.slice(0, 110), body: lines.join('\n'),
    link: (biz.website || '').trim(), audience, price: '', contact: '', place,
  };
}

export interface AdvertRecommendation {
  route: AdvertRoute; score: number; reasons: string[];
}

const GOAL_CATEGORIES: Record<AdvertGoal, AdvertCategory[]> = {
  customers: ['Directories & maps', 'Social & apps', 'Communities', 'Classifieds & marketplaces', 'Launch & startup'],
  hiring: ['Job boards', 'Universities & students', 'Social & apps'],
  students: ['Universities & students', 'Social & apps', 'Communities', 'Local & campus'],
  local: ['Directories & maps', 'Classifieds & marketplaces', 'Local & campus', 'Social & apps'],
  launch: ['Launch & startup', 'Communities', 'Directories & maps', 'Social & apps'],
};

/** Rank free boards for this advert/goal. Explains why in plain words.
 *  Region/audience/keyword matches boost; paid-mostly boards sink but stay
 *  visible and labelled — never presented as free when they are not. */
export function recommendAdvertRoutes(
  routes: AdvertRoute[], ad: PastedAd, goal: AdvertGoal,
): AdvertRecommendation[] {
  const hay = `${ad.title} ${ad.body} ${ad.audience} ${ad.place}`.toLowerCase();
  const placeWords = ad.place.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3);
  const audienceWords = ad.audience.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3);
  return routes.map((route) => {
    let score = 0; const reasons: string[] = [];
    const catIndex = GOAL_CATEGORIES[goal].indexOf(route.category);
    if (catIndex >= 0) { score += 50 - catIndex * 8; reasons.push(`Good for ${ADVERT_GOALS.find((g) => g.value === goal)?.label.toLowerCase()}`); }
    const routeText = `${route.name} ${route.audience} ${route.bestFor} ${route.region}`.toLowerCase();
    if (/^free\b|free basic|free listing|free posts|free profile|usually free|often free/i.test(route.cost)) {
      score += 18; reasons.push('Free option');
    } else if (/paid/i.test(route.cost)) { score -= 14; reasons.push('May cost money — check first'); }
    if (/worldwide/i.test(route.region)) { score += 8; reasons.push('Worldwide'); }
    if (placeWords.some((w) => routeText.includes(w))) { score += 24; reasons.push(`Matches your place: ${ad.place}`); }
    if (audienceWords.some((w) => routeText.includes(w))) { score += 16; reasons.push('Matches who it is for'); }
    if (goal === 'hiring' && route.key === 'indeed_employer') { score += 20; reasons.push('Big job board — start here for hiring'); }
    if ((hay.includes('student') || goal === 'students') && route.category === 'Universities & students') score += 10;
    if ((hay.includes('software') || hay.includes('saas') || hay.includes('app')) &&
      ['g2', 'capterra', 'product_hunt', 'devhunt'].includes(route.key)) { score += 12; reasons.push('Software buyers look here'); }
    return { route, score, reasons: [...new Set(reasons)].slice(0, 3) };
  }).sort((a, b) => b.score - a.score || a.route.name.localeCompare(b.route.name));
}
