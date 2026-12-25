import { cleanInline } from './markdown';
export interface Directory { name: string; category: string; url: string; domain: string; bestFor: string }
const d = (name: string, category: string, url: string, domain: string, bestFor: string): Directory => ({ name, category, url, domain, bestFor });
export const DIRECTORIES: Directory[] = [
  d('YC Companies', 'Startups', 'https://www.ycombinator.com/companies', 'ycombinator.com/companies', 'YC startups by industry, batch and hiring'),
  d('Wellfound', 'Startups', 'https://wellfound.com', 'wellfound.com', 'Startups, founders and hiring companies'),
  d('Fortune 500', 'Big companies', 'https://fortune.com/ranking/fortune500/', 'fortune.com', 'Largest US companies and executives'),
  d('Crunchbase (public pages)', 'Companies and funding', 'https://www.crunchbase.com', 'crunchbase.com', 'Companies, funding and people — public pages only'),
  d('LinkedIn Companies (public indexed)', 'Companies', 'https://www.linkedin.com/company', 'linkedin.com/company', 'Company pages found via public search — never logged-in scraping'),
  d('Product Hunt', 'Products', 'https://www.producthunt.com', 'producthunt.com', 'New products and makers'),
  d('G2', 'Software reviews', 'https://www.g2.com', 'g2.com', 'Software categories and unhappy reviewers'),
  d('Capterra', 'Software reviews', 'https://www.capterra.com', 'capterra.com', 'Software buyers and alternatives'),
  d('Clutch', 'Agencies', 'https://clutch.co', 'clutch.co', 'Agencies and service firms by city'),
  d('GoodFirms', 'Agencies and software', 'https://www.goodfirms.co', 'goodfirms.co', 'Agencies, software and reviews'),
  d('DesignRush', 'Agencies', 'https://www.designrush.com', 'designrush.com', 'Agencies by service and location'),
  d('Sortlist', 'Agencies', 'https://www.sortlist.com', 'sortlist.com', 'Marketing and creative agencies'),
  d('F6S', 'Startups and grants', 'https://www.f6s.com', 'f6s.com', 'Startups, deals, grants and accelerators'),
  d('OpenVC', 'Investors', 'https://www.openvc.app', 'openvc.app', 'VC and angel investor directory'),
  d('VC4A', 'Investors — Africa', 'https://vc4a.com', 'vc4a.com', 'African startups, investors and programmes'),
  d('Dealroom (public pages)', 'Companies and funding', 'https://dealroom.co', 'dealroom.co', 'Startups, funding and ecosystems'),
  d('StartupBlink', 'Ecosystems', 'https://www.startupblink.com', 'startupblink.com', 'Cities, countries and startup ecosystems'),
  d('Tracxn (public pages)', 'Companies', 'https://tracxn.com', 'tracxn.com', 'Company profiles by sector'),
  d('OpenCorporates', 'Company registers', 'https://opencorporates.com', 'opencorporates.com', 'Official company registrations worldwide'),
  d('SEC EDGAR', 'Public companies', 'https://www.sec.gov/edgar/search/', 'sec.gov', 'US public company filings'),
  d('Companies House (UK)', 'Company registers', 'https://find-and-update.company-information.service.gov.uk', 'company-information.service.gov.uk', 'UK registered companies'),
  d('GitHub Organisations', 'Tech companies', 'https://github.com/search?type=organizations', 'github.com', 'Tech teams and open-source companies'),
  d('Indie Hackers', 'Founders', 'https://www.indiehackers.com', 'indiehackers.com', 'Bootstrapped founders and revenue stories'),
  d('BetaList', 'Startups', 'https://betalist.com', 'betalist.com', 'Early startups looking for users'),
  d('AppSumo', 'Products', 'https://appsumo.com', 'appsumo.com', 'Software deals and makers'),
  d('AlternativeTo', 'Software', 'https://alternativeto.net', 'alternativeto.net', 'Alternatives people switch to'),
  d('SaaSHub', 'Software', 'https://www.saashub.com', 'saashub.com', 'SaaS products and alternatives'),
  d('SourceForge', 'Software', 'https://sourceforge.net/directory/', 'sourceforge.net', 'Software directory and reviews'),
  d('FundsforNGOs', 'Grants', 'https://www.fundsforngos.org', 'fundsforngos.org', 'NGO grants and calls worldwide'),
  d('ReliefWeb', 'Grants and jobs', 'https://reliefweb.int', 'reliefweb.int', 'Humanitarian jobs, funding and reports'),
  d('Idealist', 'NGOs and jobs', 'https://www.idealist.org', 'idealist.org', 'Nonprofit jobs, volunteering and organisations'),
  d('GlobalGiving', 'NGOs and donors', 'https://www.globalgiving.org', 'globalgiving.org', 'NGO projects and donors'),
  d('Devex', 'Grants and jobs', 'https://www.devex.com', 'devex.com', 'Development funding, tenders and jobs'),
  d('Startup Credits directory', 'Credits', 'https://startupscredits.com', 'startupscredits.com', 'Company credit programmes for startups'),
  d('Credit for Startups', 'Credits', 'https://creditforstartups.com', 'creditforstartups.com', 'Startup credits by company'),
  d('X (public posts)', 'Social — public indexed', 'https://x.com', 'x.com', 'Public posts announcing grants, credits and launches — indexed pages only, never logged-in scraping'),
  d('Reddit (public posts)', 'Social — public indexed', 'https://www.reddit.com', 'reddit.com', 'People asking for help and recommendations — public indexed posts'),
  d('Facebook (public pages/posts)', 'Social — public indexed', 'https://www.facebook.com', 'facebook.com', 'Public pages, groups and posts — indexed only, never logged-in scraping'),
  d('LinkedIn posts (public indexed)', 'Social — public indexed', 'https://www.linkedin.com', 'linkedin.com/posts', 'People asking for recommendations — public indexed posts'),
  d('Instagram (public)', 'Social — public indexed', 'https://www.instagram.com', 'instagram.com', 'Public business/creator posts — indexed only'),
  d('TikTok (public)', 'Social — public indexed', 'https://www.tiktok.com', 'tiktok.com', 'Public videos and trends — indexed only'),
  d('YouTube', 'Social — public indexed', 'https://www.youtube.com', 'youtube.com', 'Videos, channels and comments asking for tools'),
  d('Quora', 'Social — public indexed', 'https://www.quora.com', 'quora.com', 'Questions people ask before buying'),
  d('Threads (public)', 'Social — public indexed', 'https://www.threads.net', 'threads.net', 'Public posts — indexed only'),
  d('Bluesky', 'Social — public indexed', 'https://bsky.app', 'bsky.app', 'Public posts by founders and teams'),
  d('Universities (.edu / .ac.uk)', 'Universities', 'https://www.topuniversities.com', '.edu', 'University research, programmes, students and campus buyers worldwide'),
  d('Embassies — all countries', 'Countries and embassies', 'https://www.embassy-worldwide.com', 'embassy', 'Embassy small grants, programmes and partnerships in every country'),
  d('Government sites (.gov)', 'Countries and embassies', 'https://www.gov.uk', '.gov', 'Government grants, tenders and programmes by country'),
  d('UN and World Bank', 'Countries and embassies', 'https://www.un.org', 'un.org', 'UN agency grants, tenders and programmes'),
  d('Google (whole web)', 'Search engines', 'https://www.google.com', 'google.com', 'Whole-web search through the wider web index'),
  d('Brave Search (whole web)', 'Search engines', 'https://search.brave.com', 'search.brave.com', 'Whole-web search; Brave API runs server-side when its key is set'),
  d('Bing (whole web)', 'Search engines', 'https://www.bing.com', 'bing.com', 'Whole-web search through the wider web index'),
  d('Indeed jobs', 'Job and company pages', 'https://www.indeed.com', 'indeed.com', 'Companies hiring — a buying signal'),
  d('Greenhouse / Lever / Ashby jobs', 'Job and company pages', 'https://boards.greenhouse.io', 'boards.greenhouse.io', 'Company career pages — hiring companies'),
];
export const DIRECTORY_CATEGORIES = ['All', ...new Set(DIRECTORIES.map((x) => x.category))];
export function directorySearch(dir: Directory, topic: string): string {
  const t = cleanInline(topic) || 'companies';
  return `site:${dir.domain} "${t}"`;
}
export function directoryMatches(topic: string, category = 'All'): (Directory & { query: string })[] {
  return DIRECTORIES.filter((x) => category === 'All' || x.category === category)
    .map((x) => ({ ...x, query: directorySearch(x, topic) }));
}
