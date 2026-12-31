// Review platforms, ad libraries, newspapers/classifieds and campus media.
// Searched via public indexed pages (Exa MCP / web search site: queries),
// linking back with evidence quote + date when the source gives one.
// Blocked sites are never scraped; direct APIs stay honest in the registry.
export interface AngleSource { key: string; label: string; domain: string; url: string; note: string }

export const REVIEW_PLATFORMS: AngleSource[] = [
  { key: 'g2', label: 'G2', domain: 'g2.com', url: 'https://www.g2.com/search', note: 'Public pages only.' },
  { key: 'capterra', label: 'Capterra', domain: 'capterra.com', url: 'https://www.capterra.com/search/', note: 'Public pages only.' },
  { key: 'trustpilot', label: 'Trustpilot', domain: 'trustpilot.com', url: 'https://www.trustpilot.com/search', note: 'Public pages only today.' },
  { key: 'producthunt', label: 'Product Hunt', domain: 'producthunt.com', url: 'https://www.producthunt.com/search', note: 'Public pages only today.' },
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

// Scholarships, partnerships, data market, student research, university
// boards and embassy grants. Same rule as reviews/ads: public indexed
// pages via Exa MCP site: queries, link back, evidence + date when given.
export const SCHOLARSHIP_SOURCES: AngleSource[] = [
  { key: 'chevening', label: 'Chevening (UK)', domain: 'chevening.org', url: 'https://www.chevening.org/scholarship/nigeria/', note: 'UK Government scholarships; cycle opens/closes yearly — verify on official page.' },
  { key: 'fulbright', label: 'Fulbright (US)', domain: 'ng.usembassy.gov', url: 'https://ng.usembassy.gov/the-fulbright-foreign-student-program', note: 'US Embassy Nigeria programmes; eligibility is narrow (doctoral/scholar) — verify.' },
  { key: 'daad', label: 'DAAD (Germany)', domain: 'daad.de', url: 'https://www.daad.de/en/', note: 'German academic exchange scholarships; per-programme deadlines.' },
  { key: 'campusfrance', label: 'Campus France', domain: 'nigeria.campusfrance.org', url: 'https://www.nigeria.campusfrance.org/faq/how-can-i-obtain-a-scholarship-to-study-in-france', note: 'French Embassy/Campus France Nigeria; Campus France itself does not grant scholarships.' },
  { key: 'mext', label: 'MEXT (Japan)', domain: 'studyinjapan.go.jp', url: 'https://www.studyinjapan.go.jp/en/', note: 'Japanese Government scholarships via Embassy of Japan; hard-copy embassy rounds.' },
  { key: 'erasmus', label: 'Erasmus Mundus (EU)', domain: 'eacea.ec.europa.eu', url: 'https://www.eacea.ec.europa.eu/scholarships/erasmus-mundus-catalogue_en', note: 'EU joint masters catalogue; apply to each programme, deadlines Oct-Jan mostly.' },
];
export const EMBASSY_SOURCES: AngleSource[] = [
  { key: 'us-embassy', label: 'US Embassy Nigeria grants', domain: 'ng.usembassy.gov', url: 'https://ng.usembassy.gov/grants', note: 'Public Diplomacy grants, Ambassador Special Self-Help, PEPFAR small grants; watch for open calls.' },
  { key: 'eu-nigeria', label: 'EU Delegation Nigeria', domain: 'eeas.europa.eu', url: 'https://www.eeas.europa.eu/nigeria/eu-projects-nigeria_en?s=114', note: 'EU calls for proposals via Funding & Tenders portal; usually CSO/consortium scale.' },
  { key: 'german-embassy', label: 'German Embassy small projects', domain: 'nigeria.diplo.de', url: 'https://nigeria.diplo.de/resource/blob/1589946/6b62896458d882dd0a35f96cf8b838ac/kleinstprojekte--merkblatt-data.pdf', note: 'Small Scale Project Fund for local NGOs/community groups; verify current guidance with embassy.' },
  { key: 'french-embassy', label: 'French Embassy / Campus France', domain: 'institutfr-nigeria.org', url: 'https://www.institutfr-nigeria.org/campus-france-nigeria/', note: 'France Excellence masters + cultural/education calls via Campus France Nigeria.' },
  { key: 'japan-embassy', label: 'Japan Embassy / MEXT', domain: 'ng.emb-japan.go.jp', url: 'https://www.studyinjapan.go.jp/en/', note: 'MEXT scholarships announced by Embassy of Japan in Nigeria; hard-copy deadlines.' },
  { key: 'uk-nigeria', label: 'UK in Nigeria / British Council', domain: 'britishcouncil.org.ng', url: 'https://www.chevening.org/scholarship/nigeria/', note: 'Chevening + British Council programmes; verify open calls.' },
];
export const DATA_MARKET_SOURCES: AngleSource[] = [
  { key: 'datarade', label: 'Datarade', domain: 'datarade.ai', url: 'https://datarade.ai/', note: 'Data marketplace; registered businesses, legal right to commercialise data required.' },
  { key: 'aws-data', label: 'AWS Data Exchange', domain: 'aws.amazon.com/data-exchange', url: 'https://aws.amazon.com/data-exchange/', note: 'Cloud data exchange for AWS customers; seller qualification required.' },
  { key: 'snowflake', label: 'Snowflake Marketplace', domain: 'snowflake.com', url: 'https://www.snowflake.com/en/data-cloud/marketplace/', note: 'Listings for Snowflake accounts; no sensitive personal data in public products.' },
  { key: 'databricks', label: 'Databricks Marketplace', domain: 'databricks.com', url: 'https://www.databricks.com/product/marketplace', note: 'Datasets/apps for Databricks customers.' },
];
export const ANGLE_GUARDRAILS = {
  dataMarket: 'Legal datasets only: licensed, consented or public data with the right to sell/buy. No personal-data trading, no scraped emails/phone lists, no sensitive data.',
  studentResearch: 'Ethical help only: tutoring, survey/questionnaire design, finding respondents, data collection and analysis coaching. Never write assignments, projects, theses or exams for a student.',
  universityBoards: 'Post on university boards only with permission; follow student-union/campus rules and expiry dates.',
  scholarships: 'Apply only on official pages. Never pay an agent or anyone promising a guaranteed scholarship or embassy grant.',
};

export type AngleKind = 'scholarships' | 'partnerships' | 'data_market' | 'student_research' | 'university_boards' | 'embassy_grants';
export function angleQueries(kind: AngleKind, topic: string, place: string): string[] {
  const t = topic.trim() || 'opportunities';
  const where = place.trim() ? ` ${place.trim()}` : '';
  switch (kind) {
    case 'scholarships': {
      // Topic may already say "scholarship" — never "scholarship scholarship".
      const hasScholarship = /\bscholarships?\b/i.test(t);
      const topicWith = hasScholarship ? t : `${t} scholarship`;
      return [
        ...SCHOLARSHIP_SOURCES.slice(0, 4).map((s) => `site:${s.domain} ${topicWith}${where} applications open deadline`),
        `${topicWith} fellowship fully funded${where} applications open deadline`,
        `site:eacea.ec.europa.eu Erasmus Mundus ${topicWith}`,
      ];
    }
    case 'embassy_grants': return [
      ...EMBASSY_SOURCES.slice(0, 4).map((s) => `site:${s.domain} grants call for proposals ${t}${where}`),
      `embassy small grants${where} call for proposals deadline`,
      `site:ng.usembassy.gov grants public diplomacy small grants`,
    ];
    case 'partnerships': return [
      `companies looking for partners distributor reseller ${t}${where}`,
      `"partner programme" OR "channel partner" OR "become a reseller" ${t}${where}`,
      `"looking for a distributor" OR "distributors wanted" ${t}${where}`,
      `integration partner marketplace ${t} apply`,
    ];
    case 'data_market': return [
      ...DATA_MARKET_SOURCES.slice(0, 3).map((s) => `site:${s.domain} ${t} dataset`),
      `companies looking to buy ${t} dataset license data`,
      `sell ${t} dataset data marketplace provider`,
      `"request for data" OR "looking for data provider" ${t}`,
    ];
    case 'student_research': return [
      `students need help survey questionnaire respondents ${t}${where}`,
      `"research participants wanted" OR "survey respondents needed" students${where}`,
      `student tutoring help ${t}${where} university`,
      `questionnaire data collection help students${where}`,
    ];
    case 'university_boards': return [
      `university notice board advertisement students${where} ${t}`,
      `student union notice board post advert${where}`,
      `campus bulletin board classified ads university${where}`,
      `university ad board student services${where} ${t}`,
    ];
  }
}
