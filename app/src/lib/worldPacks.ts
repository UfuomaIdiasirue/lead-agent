import { cleanInline } from './markdown';

export interface WorldQuery { group: string; label: string; query: string; url?: string }
const q = (group: string, label: string, query: string, url?: string): WorldQuery => ({ group, label, query, url });

export function scholarshipQueries(topic = '', country = ''): WorldQuery[] {
  const t = cleanInline(topic) || 'scholarship';
  const c = cleanInline(country);
  const where = c ? ` ${c}` : ' all countries';
  const y = new Date().getUTCFullYear();
  return [
    q('Free scholarship finders — all countries', 'Chevening (UK)', `Chevening scholarship ${t}${where} applications open deadline ${y}`, 'https://www.chevening.org/scholarships/'),
    q('Free scholarship finders — all countries', 'Fulbright (USA)', `Fulbright scholarship ${t}${where} applications deadline ${y}`, 'https://foreign.fulbrightonline.org'),
    q('Free scholarship finders — all countries', 'DAAD (Germany)', `site:daad.de scholarship ${t}${where} deadline`, 'https://www.daad.de/en/study-and-research-in-germany/scholarships/'),
    q('Free scholarship finders — all countries', 'Erasmus Mundus (EU)', `Erasmus Mundus scholarship ${t} applications deadline ${y}`, 'https://erasmus-plus.ec.europa.eu'),
    q('Free scholarship finders — all countries', 'MEXT (Japan)', `MEXT scholarship ${t}${where} embassy deadline ${y}`, 'https://www.studyinjapan.go.jp/en/'),
    q('Free scholarship finders — all countries', 'Australia Awards', `Australia Awards scholarship ${t}${where} deadline ${y}`, 'https://www.dfat.gov.au/people-to-people/australia-awards'),
    q('Free scholarship finders — all countries', 'Canada / Vanier / Lester Pearson', `Canada scholarship international students ${t} fully funded deadline ${y}`),
    q('Free scholarship finders — all countries', 'China CSC scholarship', `Chinese government CSC scholarship ${t} applications deadline ${y}`),
    q('Free scholarship finders — all countries', 'Turkey Turkiye Burslari', `Turkiye Burslari scholarship ${t} applications deadline ${y}`),
    q('Free scholarship finders — all countries', 'South Korea GKS', `Global Korea Scholarship GKS ${t} deadline ${y}`),
    q('Free scholarship finders — all countries', 'Fully funded, no application fee', `fully funded scholarship ${t}${where} "no application fee" deadline ${y}`),
    q('Free scholarship finders — all countries', 'Undergraduate / Masters / PhD', `${t} scholarship undergraduate masters PhD fully funded ${y}${where}`),
  ];
}

export function embassyGrantQueries(topic = ''): WorldQuery[] {
  const t = cleanInline(topic) || 'community project';
  const y = new Date().getUTCFullYear();
  const regions: [string, string][] = [
    ['Africa embassies', 'embassy grant call proposals Africa Nigeria Ghana Kenya South Africa'],
    ['Europe embassies', 'embassy small grants Europe Germany France Netherlands UK'],
    ['America embassies', 'embassy grant United States Canada Brazil Mexico small grants'],
    ['Asia embassies', 'embassy grant Japan Korea China India small grants'],
    ['Middle East embassies', 'embassy grant UAE Qatar Saudi Israel small grants'],
    ['Oceania embassies', 'embassy grant Australia New Zealand Pacific small grants'],
  ];
  return [
    ...regions.map(([label, base]) => q('Embassy grants — all countries', label, `${base} ${t} ${y} applications open`)),
    q('Embassy grants — all countries', 'Ambassador self-help funds', `"Ambassador" "self-help fund" grant ${t} applications ${y}`),
    q('Embassy grants — all countries', 'Public diplomacy grants', `"public diplomacy" grant embassy ${t} call proposals ${y}`),
    q('Embassy grants — all countries', 'Cultural and exchange grants', `embassy cultural grant exchange programme ${t} ${y}`),
  ];
}

export const NEWS_DIRECTORIES: WorldQuery[] = [
  q('News directories', 'Google News', 'latest news today business economy', 'https://news.google.com'),
  q('News directories', 'BBC News', 'BBC world business news today', 'https://www.bbc.com/news'),
  q('News directories', 'Reuters', 'Reuters business markets news today', 'https://www.reuters.com'),
  q('News directories', 'AP News', 'AP world news today', 'https://apnews.com'),
  q('News directories', 'Al Jazeera', 'Al Jazeera economy news today', 'https://www.aljazeera.com'),
  q('News directories', 'TechCrunch', 'TechCrunch startups funding today', 'https://techcrunch.com'),
  q('News directories', 'Hacker News', 'Hacker News top stories today', 'https://news.ycombinator.com'),
  q('News directories', 'Premium Times / Punch / Vanguard (Nigeria)', 'Nigeria business news today Premium Times Punch Vanguard'),
  q('News directories', 'TechCabal / Disrupt Africa', 'Africa tech startup news today TechCabal Disrupt Africa'),
  q('News directories', 'CoinDesk / Cointelegraph', 'crypto news today CoinDesk Cointelegraph'),
  q('News directories', 'ESPN / BBC Sport', 'sports news transfers today ESPN BBC Sport'),
  q('News directories', 'PR Newswire / Business Wire', 'company announcement launch funding press release today'),
];

export const COUNTRY_RANKINGS: WorldQuery[] = [
  q('Country rankings', 'Ease of doing business / business climate', 'best countries to do business ranking World Bank business climate', 'https://www.worldbank.org/en/businessready'),
  q('Country rankings', 'Global Innovation Index', 'Global Innovation Index country ranking latest', 'https://www.wipo.int/global_innovation_index'),
  q('Country rankings', 'Startup ecosystem ranking', 'StartupBlink startup ecosystem country ranking', 'https://www.startupblink.com/startupecosystemreport'),
  q('Country rankings', 'Passport power', 'Henley Passport Index ranking latest', 'https://www.henleyglobal.com/passport-index'),
  q('Country rankings', 'Cost of living', 'Numbeo cost of living by country ranking', 'https://www.numbeo.com/cost-of-living/rankings_by_country.jsp'),
  q('Country rankings', 'Safety / peace', 'Global Peace Index country ranking safest countries'),
  q('Country rankings', 'Corruption perceptions', 'Transparency International corruption perceptions index ranking'),
  q('Country rankings', 'Happiness', 'World Happiness Report country ranking'),
  q('Country rankings', 'Universities by country', 'QS world university rankings by country'),
  q('Country rankings', 'Internet speed and digital', 'internet speed by country ranking digital economy index'),
  q('Country rankings', 'Talent competitiveness', 'Global Talent Competitiveness Index ranking'),
  q('Country rankings', 'GDP and economy size', 'IMF GDP by country ranking latest'),
];
export function worldPack(topic = '', country = ''): WorldQuery[] {
  return [...scholarshipQueries(topic, country), ...embassyGrantQueries(topic), ...NEWS_DIRECTORIES, ...COUNTRY_RANKINGS];
}
