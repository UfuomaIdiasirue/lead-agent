/**
 * Free Ads Finder — where to post for free, researched from public pages
 * (checked 23 Dec 2026; rules/prices change — verify on each site).
 * Honest: free posting is distribution, not a sales guarantee. Every post
 * is drafted here, approved by the user, and posted manually by them.
 * No spam, no vote-buying, no rule-breaking: read each community's rules.
 */
export interface FreeAdChannel {
  key: string; name: string; url: string; audience: string; cost: string;
  rules: string; bestFor: string; category: string;
}
export const FREE_AD_CHANNELS: FreeAdChannel[] = [
  { key: 'product_hunt', name: 'Product Hunt', url: 'https://www.producthunt.com', audience: 'Makers, early adopters', cost: 'Free launch', rules: 'Real product people can try; no bought votes/upvote rings; reply to comments all day', bestFor: 'Launch-day spike, credibility', category: 'Launch' },
  { key: 'devhunt', name: 'DevHunt', url: 'https://devhunt.org', audience: 'Developers', cost: 'Free listing (long queue); paid week optional — verify price', rules: 'Developer tools only; Tuesday launch weeks; maker comment', bestFor: 'Dev tools, MCP/AI products', category: 'Launch' },
  { key: 'betalist', name: 'BetaList', url: 'https://betalist.com', audience: 'Early adopters', cost: 'Free queue; paid fast-track optional', rules: 'Pre-launch/beta with landing page + email capture', bestFor: 'Waitlist signups', category: 'Launch' },
  { key: 'uneed', name: 'Uneed', url: 'https://www.uneed.best', audience: 'Makers, tool hunters', cost: 'Free queue; paid optional', rules: 'Daily launch queue; tagline/logo/screenshots ready', bestFor: 'SaaS/tools launch', category: 'Launch' },
  { key: 'fazier', name: 'Fazier', url: 'https://fazier.com', audience: 'SaaS hunters', cost: 'Free; paid optional', rules: 'Product listing with clear value prop', bestFor: 'SaaS discovery', category: 'Launch' },
  { key: 'indie_hackers', name: 'Indie Hackers', url: 'https://www.indiehackers.com', audience: 'Bootstrapped founders', cost: 'Free', rules: 'Share real numbers/story; no pure ads; engage first', bestFor: 'Founder audience, feedback', category: 'Community' },
  { key: 'show_hn', name: 'Hacker News — Show HN', url: 'https://news.ycombinator.com/show', audience: 'Developers, founders', cost: 'Free', rules: 'Title starts "Show HN"; link must be tryable; no vote rings; answer technical questions', bestFor: 'Dev products, honest feedback', category: 'Community' },
  { key: 'reddit', name: 'Reddit communities', url: 'https://www.reddit.com', audience: 'Niche subreddits', cost: 'Free', rules: 'Read each subreddit rules; many ban self-promo; be a member, help first, disclose you built it', bestFor: 'Niche pain-point audiences', category: 'Community' },
  { key: 'facebook_groups', name: 'Facebook Groups', url: 'https://www.facebook.com/groups', audience: 'Local + niche groups', cost: 'Free', rules: 'Group rules/admin approval; value post, not link spam', bestFor: 'Local services, SMB, consumer', category: 'Social' },
  { key: 'linkedin', name: 'LinkedIn', url: 'https://www.linkedin.com', audience: 'Professionals, B2B buyers', cost: 'Free posts', rules: 'Personal story > ad; no engagement pods; comment genuinely', bestFor: 'B2B, HR, services, hiring', category: 'Social' },
  { key: 'x', name: 'X (Twitter)', url: 'https://x.com', audience: 'Builders, tech, media', cost: 'Free posts', rules: 'Build in public; threads with proof; no spam replies/DMs', bestFor: 'Dev/AI audience, launch threads', category: 'Social' },
  { key: 'tiktok', name: 'TikTok', url: 'https://www.tiktok.com', audience: 'Consumer, young SMB', cost: 'Free videos', rules: 'Show the result in 3 seconds; disclose ads where required', bestFor: 'Visual products, local, consumer', category: 'Social' },
  { key: 'youtube', name: 'YouTube', url: 'https://www.youtube.com', audience: 'Search + subscribers', cost: 'Free videos/Shorts', rules: 'Tutorial/demo value; honest titles; link in description', bestFor: 'Evergreen search traffic', category: 'Social' },
  { key: 'gumtree', name: 'Gumtree', url: 'https://www.gumtree.com', audience: 'Local buyers (UK/AU/ZA etc.)', cost: 'Free basic ads in many categories — verify', rules: 'Local, accurate category; no duplicate spam ads', bestFor: 'Local services/products', category: 'Classifieds' },
  { key: 'jiji', name: 'Jiji', url: 'https://jiji.ng', audience: 'Nigeria/Africa local buyers', cost: 'Free basic ads; boosts optional', rules: 'Real photos/prices; meet safely; no duplicates', bestFor: 'Nigeria local sales/services', category: 'Classifieds' },
  { key: 'craigslist', name: 'Craigslist (manual)', url: 'https://www.craigslist.org', audience: 'Local US/city buyers', cost: 'Free in most categories; some paid', rules: 'Post manually in your city/category; automation is against terms — never scrape/automate', bestFor: 'Local services, gigs', category: 'Classifieds' },
  { key: 'classifieds', name: 'Local classifieds sites', url: 'https://www.google.com/search?q=free+classifieds+post+ad', audience: 'Local buyers', cost: 'Usually free basic listing', rules: 'One ad per site; real details; watch for scams', bestFor: 'Local reach', category: 'Classifieds' },
  { key: 'startup_dirs', name: 'Startup directories', url: 'https://www.google.com/search?q=submit+startup+directory+free', audience: 'Founders, investors, early users', cost: 'Free listing on many', rules: 'Accurate profile, logo, link; update quarterly', bestFor: 'Backlinks, discovery, credibility', category: 'Directories' },
  { key: 'g2', name: 'G2 free listing', url: 'https://www.g2.com', audience: 'Software buyers comparing tools', cost: 'Free basic profile; paid tiers optional', rules: 'Claim profile; only real customer reviews; never buy reviews', bestFor: 'B2B SaaS credibility', category: 'Directories' },
  { key: 'capterra', name: 'Capterra / GetApp / Software Advice', url: 'https://www.capterra.com', audience: 'SMB software buyers', cost: 'Free basic listing; PPC optional', rules: 'Accurate category/pricing; real reviews only', bestFor: 'SMB SaaS buyers', category: 'Directories' },
  { key: 'alternativeto', name: 'AlternativeTo', url: 'https://alternativeto.net', audience: 'People switching tools', cost: 'Free listing', rules: 'List as alternative honestly; no fake likes', bestFor: 'Competitor-switching traffic', category: 'Directories' },
  { key: 'saashub', name: 'SaaSHub', url: 'https://www.saashub.com', audience: 'SaaS buyers', cost: 'Free listing; featured optional', rules: 'Accurate alternatives/pricing', bestFor: 'SaaS discovery', category: 'Directories' },
  { key: 'appsumo', name: 'AppSumo marketplace', url: 'https://appsumo.com', audience: 'Deal-seeking SMB buyers', cost: 'Revenue share on deals — verify current terms', rules: 'Application/review; lifetime-deal economics must work for you', bestFor: 'SaaS cash + users spike', category: 'Marketplace' },
  { key: 'slack_discord', name: 'Slack / Discord communities', url: 'https://www.google.com/search?q=slack+discord+community+your+niche', audience: 'Niche practitioners', cost: 'Free to join/post where allowed', rules: 'Introduce, help first; promo only in allowed channels', bestFor: 'Niche B2B/dev audiences', category: 'Community' },
  { key: 'university_boards', name: 'University / campus boards', url: 'https://www.google.com/search?q=university+notice+board+post+ad', audience: 'Students, campus staff', cost: 'Often free with permission', rules: 'Ask permission; student-relevant offer; expiry dates', bestFor: 'Campus customers, interns, pilots', category: 'Campus' },
  { key: 'newspapers', name: 'Local newspapers — free classifieds', url: 'https://www.google.com/search?q=local+newspaper+free+classified+ads', audience: 'Local readers', cost: 'Free/cheap classified lines — verify per paper', rules: 'Short honest ad, phone/link, category rules', bestFor: 'Local services, older audience', category: 'Classifieds' },
];

export function utmLink(base: string, source: string, medium = 'free-ad', campaign = ''): string {
  const clean = base.trim();
  if (!/^https:\/\//.test(clean)) return '';
  const sep = clean.includes('?') ? '&' : '?';
  const params = new URLSearchParams({ utm_source: source, utm_medium: medium });
  if (campaign.trim()) params.set('utm_campaign', campaign.trim().toLowerCase().replace(/\s+/g, '-'));
  return `${clean}${sep}${params.toString()}`;
}

export interface AdDraftInput {
  bizName: string; product: string; audience: string; priceLine: string;
  link: string; proof: string; // only true proof, user supplies
}
export function adDraft(channel: FreeAdChannel, input: AdDraftInput): { title: string; body: string } {
  const name = input.bizName || 'Our product';
  const product = input.product || 'what we built';
  const who = input.audience || 'people with this problem';
  const link = input.link || '[your UTM link]';
  const proof = input.proof.trim() ? ` ${input.proof.trim()}` : '';
  const price = input.priceLine.trim() ? ` ${input.priceLine.trim()}` : '';
  switch (channel.key) {
    case 'show_hn':
      return { title: `Show HN: ${name} — ${product}`, body: `I built ${name}: ${product}. It is for ${who}.${proof} Happy to answer technical questions and hear where it breaks. Try it: ${link}` };
    case 'reddit':
    case 'facebook_groups':
    case 'slack_discord':
      return { title: `I built ${name} for ${who} — feedback wanted`, body: `Disclosure: I built this. ${product}.${proof} Not here to spam — I want to know if it actually helps ${who}. What is missing? ${link}` };
    case 'linkedin':
      return { title: `${name} — building in public`, body: `We kept seeing ${who} struggle, so we built ${name}: ${product}.${proof}${price} If that is you, I would value your honest feedback: ${link}` };
    case 'x':
      return { title: `${name} launch thread`, body: `Built ${name}: ${product} for ${who}.${proof} Feedback wanted — what would make it a must-have? ${link}` };
    case 'tiktok':
    case 'youtube':
      return { title: `${product} in 30 seconds`, body: `Hook (0-3s): show the painful before. Then the result with ${name}. Then who it is for (${who}) and link in bio/description: ${link}.${proof}` };
    case 'gumtree':
    case 'jiji':
    case 'craigslist':
    case 'classifieds':
    case 'newspapers':
      return { title: `${name} — ${product}`, body: `${product}. For ${who}.${price}${proof} Contact via the ad / ${link}. Serious enquiries only, please.` };
    case 'appsumo':
      return { title: `${name} — AppSumo application pitch`, body: `${name}: ${product} for ${who}.${proof}${price} Deal idea: [you set the lifetime price and limits so the economics work]. Audience fit: SMB buyers who want this outcome without monthly fees.` };
    default:
      return { title: `${name} — ${product}`, body: `${name}: ${product}. Built for ${who}.${proof}${price} Try it / join: ${link}. Maker here — honest feedback welcome, I reply to every comment.` };
  }
}

export interface AdPost {
  id: string; channelKey: string; date: string; url: string;
  status: 'planned' | 'posted' | 'live'; clicks: number; sales: number; revenue: number;
}
export function adStats(posts: AdPost[]): { posted: number; clicks: number; sales: number; revenue: number; best: AdPost | null } {
  const best = posts.length ? [...posts].sort((a, b) => b.revenue - a.revenue || b.sales - a.sales)[0] : null;
  return {
    posted: posts.filter((p) => p.status !== 'planned').length,
    clicks: posts.reduce((s, p) => s + (p.clicks || 0), 0),
    sales: posts.reduce((s, p) => s + (p.sales || 0), 0),
    revenue: posts.reduce((s, p) => s + (p.revenue || 0), 0),
    best: best && (best.revenue > 0 || best.sales > 0) ? best : null,
  };
}
/** Simple posting calendar suggestion: stagger, never blast all at once. */
export function postingPlan(channels: FreeAdChannel[]): { day: string; channels: string[]; note: string }[] {
  const names = channels.map((c) => c.name);
  return [
    { day: 'Day 1', channels: names.slice(0, 3), note: 'Directories/listings first — they keep working while you sleep.' },
    { day: 'Day 2', channels: names.slice(3, 6), note: 'Communities: help first, post only where rules allow.' },
    { day: 'Day 3', channels: names.slice(6, 9), note: 'Social posts with proof/story; reply to every comment.' },
    { day: 'Launch day', channels: names.slice(9, 12), note: 'One launch platform at a time; block the day to reply.' },
    { day: 'Weekly', channels: names.slice(12), note: 'Rotate classifieds/campus/local; record clicks/sales per post here.' },
  ].filter((r) => r.channels.length > 0);
}
