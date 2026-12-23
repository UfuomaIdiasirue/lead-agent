// Review platforms, ad libraries, newspapers/classifieds and campus media.
// Searched via public indexed pages (Exa MCP / web search site: queries),
// linking back with evidence quote + date when the source gives one.
// Blocked sites are never scraped; direct APIs stay honest in the registry.
export interface AngleSource { key: string; label: string; domain: string; url: string; note: string }

export const REVIEW_PLATFORMS: AngleSource[] = [
  { key: 'g2', label: 'G2', domain: 'g2.com', url: 'https://www.g2.com/search', note: 'Direct scraping blocked; public indexed pages only, official API/partner access for more.' },
  { key: 'capterra', label: 'Capterra', domain: 'capterra.com', url: 'https://www.capterra.com/search/', note: 'No public review API; indexed pages only.' },
  { key: 'trustpilot', label: 'Trustpilot', domain: 'trustpilot.com', url: 'https://www.trustpilot.com/search', note: 'API needs a key/licence; indexed pages only today.' },
  { key: 'producthunt', label: 'Product Hunt', domain: 'producthunt.com', url: 'https://www.producthunt.com/search', note: 'API needs a token; indexed pages only today.' },
  { key: 'softwareadvice', label: 'Software Advice', domain: 'softwareadvice.com', url: 'https://www.softwareadvice.com/search/', note: 'Indexed pages only.' },
  { key: 'getapp', label: 'GetApp', domain: 'getapp.com', url: 'https://www.getapp.com/search/', note: 'Indexed pages only.' },
  { key: 'sourceforge', label: 'SourceForge', domain: 'sourceforge.net', url: 'https://sourceforge.net/directory/', note: 'Indexed pages only.' },
  { key: 'alternativeto', label: 'AlternativeTo', domain: 'alternativeto.net', url: 'https://alternativeto.net/search/', note: 'Indexed pages only.' },
  { key: 'saashub', label: 'SaaSHub', domain: 'saashub.com', url: 'https://www.saashub.com/search', note: 'Indexed pages only.' },
];

export const AD_AND_NEWS_SOURCES: AngleSource[] = [
  { key: 'meta-ads', label: 'Meta Ad Library', domain: 'facebook.com/ads/library', url: 'https://www.facebook.com/ads/library/', note: 'Public ad library; search indexed pages, no logged-in scraping.' },
  { key: 'google-ads', label: 'Google Ads Transparency', domain: 'adstransparency.google.com', url: 'https://adstransparency.google.com/', note: 'Public transparency centre; indexed pages only.' },
  { key: 'tiktok-ads', label: 'TikTok Creative Center', domain: 'ads.tiktok.com', url: 'https://ads.tiktok.com/business/creativecenter/', note: 'Public creative centre; indexed pages only.' },
  { key: 'newspapers', label: 'Newspapers and local news', domain: '', url: '', note: 'Local and national newspaper sites via web search with your place name.' },
  { key: 'campus-news', label: 'Campus newspapers and student unions', domain: '', url: '', note: 'University newspapers, student union and society pages via web search.' },
  { key: 'gumtree', label: 'Gumtree classifieds', domain: 'gumtree.com', url: 'https://www.gumtree.com/', note: 'Classified ads; indexed pages only, respect site terms.' },
  { key: 'jiji', label: 'Jiji classifieds', domain: 'jiji.ng', url: 'https://jiji.ng/', note: 'Nigeria classified ads; indexed pages only, respect site terms.' },
  { key: 'craigslist', label: 'Craigslist', domain: 'craigslist.org', url: 'https://www.craigslist.org/', note: 'Blocked: terms restrict automation and RSS is blocked. Registry only — never scraped or bypassed.' },
];

export function reviewQueries(competitor: string, platforms: AngleSource[]): string[] {
  return platforms.slice(0, 6).map((p) =>
    `site:${p.domain} "${competitor}" reviews cons OR complaints OR "switching from" OR alternative`);
}
export function adNewsQueries(topic: string, place: string, sources: AngleSource[]): string[] {
  const where = place.trim() ? ` ${place.trim()}` : '';
  return sources.filter((s) => s.key !== 'craigslist').slice(0, 6).map((s) => {
    if (s.key === 'newspapers') return `${topic}${where} newspaper advertisement OR classified ad OR advertorial`;
    if (s.key === 'campus-news') return `${topic}${where} university student union OR campus newspaper OR student society`;
    return `site:${s.domain} ${topic}${where}`;
  });
}
