/** News tracker logic: build news queries from the workspace profile,
 *  classify results, and suggest partnerships. Evidence only — every item
 *  keeps its source link and date; nothing is invented. */

export interface NewsItem {
  id: string; title: string; url: string; source: string;
  date: string | null; snippet: string;
  kind: 'topic' | 'competitor' | 'funding' | 'partnership' | 'product';
  saved?: boolean;
}

export const NEWS_DIRECTORIES = [
  { name: 'Wellfound', url: 'https://wellfound.com', query: 'site:wellfound.com startups hiring funding launch' },
  { name: 'YC Companies', url: 'https://www.ycombinator.com/companies', query: 'site:ycombinator.com/companies startup hiring launch funding' },
  { name: 'Product Hunt', url: 'https://www.producthunt.com', query: 'site:producthunt.com new product launch today' },
  { name: 'Crunchbase News', url: 'https://news.crunchbase.com', query: 'site:news.crunchbase.com funding startup company' },
  { name: 'TechCrunch', url: 'https://techcrunch.com', query: 'site:techcrunch.com startup funding launch company' },
  { name: 'Reuters Business', url: 'https://www.reuters.com/business/', query: 'site:reuters.com/business company funding acquisition launch' },
  { name: 'BBC Business', url: 'https://www.bbc.com/business', query: 'site:bbc.com/business company economy funding' },
  { name: 'African business news', url: 'https://techcabal.com', query: 'site:techcabal.com Nigeria Africa startup funding company' },
];
export function newsQueries(keywords: string[], competitors: string[], now = new Date()): { label: string; query: string; kind: NewsItem['kind'] }[] {
  const topics = keywords.slice(0, 4);
  const y = now.getUTCFullYear();
  const out: { label: string; query: string; kind: NewsItem['kind'] }[] = [
    { label: 'World business news', query: `latest world business company news funding launch acquisition ${y}`, kind: 'topic' },
    { label: 'Wellfound companies', query: `site:wellfound.com startups hiring funding launch ${y}`, kind: 'product' },
    { label: 'YC companies', query: `site:ycombinator.com/companies startup hiring launch funding ${y}`, kind: 'product' },
    { label: 'Africa companies', query: `Nigeria Africa startup company funding launch hiring news ${y}`, kind: 'funding' },
  ];
  for (const t of topics) out.push({ label: `${t} news`, query: `${t} latest news funding launch partnership ${y}`, kind: 'topic' });
  for (const c of competitors.slice(0, 4)) {
    out.push({ label: `${c} news`, query: `${c} funding OR launch OR partnership OR acquisition news`, kind: 'competitor' });
  }
  if (topics.length) out.push({ label: 'Partnership chances', query: `${topics[0]} partnership OR integration OR alliance announcement`, kind: 'partnership' });
  return out;
}

export function classifyNews(title: string, snippet: string, competitors: string[]): NewsItem['kind'] {
  const text = `${title} ${snippet}`.toLowerCase();
  if (competitors.some((c) => c && text.includes(c.toLowerCase()))) return 'competitor';
  if (/(rais|funding|seed|series [a-e]|acquir|bought|investment)/.test(text)) return 'funding';
  if (/(partner|integration|alliance|collaborat)/.test(text)) return 'partnership';
  if (/(launch|new feature|release|introduc|unveil)/.test(text)) return 'product';
  return 'topic';
}

export function dedupeSortNews(items: NewsItem[]): NewsItem[] {
  const seen = new Set<string>(); const out: NewsItem[] = [];
  for (const i of items) {
    const key = i.url.replace(/[?#].*$/, '').toLowerCase();
    if (!i.title || seen.has(key)) continue;
    seen.add(key); out.push(i);
  }
  return out.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
}

export function partnershipIdeas(keywords: string[], competitors: string[]): string[] {
  const t = keywords[0] || 'your market';
  const ideas = [
    `Communities and newsletters about ${t}: offer a free useful resource, ask for a mention.`,
    `Tools your customers already use alongside ${t}: propose a simple integration or joint webinar.`,
    `Universities and training providers teaching ${t}: offer a guest session or student pilot.`,
    `Agencies serving your audience: white-label or referral arrangement with clear terms.`,
  ];
  if (competitors.length) ideas.push(`Watch ${competitors.slice(0, 3).join(', ')}: when they launch or raise prices, unhappy users look for alternatives — be ready with a switch guide.`);
  return ideas;
}
