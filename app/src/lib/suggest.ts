/**
 * Suggested searches: derived ONLY from business profile/ICP/keywords/
 * pains/geographies (e.g. S2 website draft). No invented audience claims —
 * if the profile has no keywords/pains/who-uses, returns [].
 */
import type { SourceKey } from './discovery';
import type { Icp, SearchMode } from './types';

export interface BusinessLike {
  name?: string | null;
  description?: string | null;
  keywords?: string[];
  competitors?: string[];
  icp?: Icp | null;
}

export interface SuggestedSearch {
  goal: string;
  mode: SearchMode;
  group: 'Users' | 'Customers' | 'Partners' | 'Grants' | 'Investors' | 'Universities & Schools' | 'Communities' | 'Grant-givers' | 'Bids & Tenders' | 'Campus' | 'Competitor reviews' | 'Launch' | 'Scholarships' | 'Partnerships' | 'Data market' | 'Student research' | 'University boards' | 'Embassy grants';
  geography: string;
  why: string;
  sources: SourceKey[];
}

const clean = (s?: string | null) => (s ?? '').replace(/\s+/g, ' ').trim();
const firstPhrase = (s?: string | null) =>
  clean(s).split(/[,;]/)[0]?.trim() ?? '';

export function suggestSearches(biz: BusinessLike | null | undefined): SuggestedSearch[] {
  if (!biz) return [];
  const keywords = [...new Set((biz.keywords ?? []).map(clean).filter(Boolean))].slice(0, 15);
  const whoUses = firstPhrase(biz.icp?.who_uses);
  const whoPays = firstPhrase(biz.icp?.who_pays);
  const whoDecides = firstPhrase(biz.icp?.who_decides);
  const pains = clean(biz.icp?.pains).split(/[,;]/).map((p) => p.trim()).filter(Boolean).slice(0, 2);
  const geography = firstPhrase(biz.icp?.geographies);
  const competitors = (biz.competitors ?? []).map(clean).filter(Boolean);
  if (keywords.length === 0 && pains.length === 0 && !whoUses && competitors.length === 0) return [];

  const out: SuggestedSearch[] = [];
  const geoSuffix = geography ? ` in ${geography}` : '';
  const SOURCES_BY_GROUP: Record<SuggestedSearch['group'], SourceKey[]> = {
    Users: ['hn_algolia', 'bluesky', 'lemmy', 'mastodon', 'devto', 'stack_exchange'],
    Customers: ['hn_algolia', 'github', 'gitlab', 'remote_ok', 'arbeitnow', 'jobicy', 'remotive', 'weworkremotely'],
    Partners: ['bluesky', 'lemmy', 'mastodon', 'devto', 'github'],
    Grants: ['hn_algolia', 'bluesky', 'lemmy'],
    Investors: ['hn_algolia', 'bluesky', 'lemmy', 'devto'],
    'Universities & Schools': ['hn_algolia', 'bluesky', 'lemmy', 'devto'],
    Communities: ['bluesky', 'lemmy', 'mastodon', 'devto'],
    'Grant-givers': ['hn_algolia', 'bluesky', 'lemmy'],
    'Bids & Tenders': ['hn_algolia', 'bluesky'],
    Campus: ['bluesky', 'lemmy', 'mastodon', 'devto'],
    'Competitor reviews': ['hn_algolia', 'github', 'bluesky', 'lemmy', 'mastodon'],
    Launch: ['devhunt', 'hn_algolia', 'devto', 'bluesky'],
    Scholarships: ['hn_algolia', 'bluesky', 'lemmy'],
    Partnerships: ['bluesky', 'lemmy', 'mastodon', 'devto', 'github'],
    'Data market': ['hn_algolia', 'github', 'bluesky', 'devto'],
    'Student research': ['bluesky', 'lemmy', 'mastodon', 'devto'],
    'University boards': ['bluesky', 'lemmy', 'mastodon', 'devto'],
    'Embassy grants': ['hn_algolia', 'bluesky', 'lemmy'],
  };
  const add = (s: Omit<SuggestedSearch, 'sources'>) => {
    const full: SuggestedSearch = { ...s, sources: SOURCES_BY_GROUP[s.group] };
    if (!out.some((o) => o.goal.toLowerCase() === full.goal.toLowerCase())) out.push(full);
  };

  const mentalHealth = /bestieconnect|mental health|wellbeing|wellness|burnout/i
    .test(`${biz.name ?? ''} ${biz.description ?? ''} ${keywords.join(' ')} ${pains.join(' ')}`);
  if (mentalHealth) {
    const campaign: [string, SearchMode, SuggestedSearch['group'], string][] = [
      ['site:linkedin.com/posts "employee burnout" "looking for" OR recommendations OR "any advice"',
        'customers', 'Customers', '500-people campaign: LinkedIn public posts asking for burnout help/recommendations. Public indexed pages only — no logged-in scraping.'],
      ['site:linkedin.com/posts "mental health" workplace "looking for" OR recommend OR research',
        'customers', 'Customers', '500-people campaign: people publicly asking about workplace mental health help or research.'],
      ['"looking for recommendations" "employee wellbeing" OR "staff wellbeing" HR manager',
        'customers', 'Customers', 'Buyers asking peers what to buy — approach with help first, not a hard pitch.'],
      ['HR managers researching employee burnout wellbeing solutions looking for recommendations',
        'customers', 'Customers', 'Decision-makers researching the problem BestieConnect solves.'],
      ['companies hiring HR wellbeing people operations burnout remote teams',
        'customers', 'Customers', 'Hiring is a why-now trigger: growing teams feel burnout and workload pain.'],
      ['people asking research help employee mental health burnout survey participants',
        'conversations', 'Users', 'Research-help angle: offer a useful survey/research conversation, then show BestieConnect. Ethical help only.'],
      ['site:reddit.com employee burnout manager looking for advice recommendations',
        'conversations', 'Users', 'Public community posts from people living the problem. Help first, disclose BestieConnect.'],
      ['remote team managers struggling employee burnout looking for tools recommendations',
        'customers', 'Customers', 'Remote-team buyers with the exact pain.'],
    ];
    for (const [goal, mode, group, why] of campaign) add({ goal, mode, group, geography, why });
  }
  // GTM signal searches (Apollo/Clay/6sense/Common Room/UserGems ideas):
  // start from the trigger, not a static list.
  for (const kw of keywords.slice(0, 2)) {
    add({ goal: `site:linkedin.com/posts "joined" OR "new role" OR "started as" ${kw} leader`, mode: 'customers', group: 'Customers', geography,
      why: 'Champion/leader changed job — warmest opener; new leaders buy in first 90 days.' });
    add({ goal: `companies raised funding OR expanding hiring ${kw}${geoSuffix}`, mode: 'customers', group: 'Customers', geography,
      why: 'Funding + hiring trigger: budget exists and pain is live.' });
    add({ goal: `site:linkedin.com/posts ${kw} "looking for" OR recommendations OR "any advice"`, mode: 'customers', group: 'Customers', geography,
      why: 'LinkedIn public posts asking for help — intent in their own words.' });
    add({ goal: `people asking research help survey participants ${kw}`, mode: 'conversations', group: 'Users', geography,
      why: 'Research-help opening: help with a survey/study, earn the conversation.' });
    add({ goal: `community webinar event people discussing ${kw} problems recommendations`, mode: 'conversations', group: 'Communities', geography,
      why: 'Community signal: people already talking about the problem in public.' });
  }
  for (const kw of keywords.slice(0, 3)) {
    add({
      goal: `${whoUses || 'people'} asking for recommendations for ${kw}${geoSuffix}`,
      mode: 'customers', group: 'Customers', geography,
      why: `Potential customers asking peers what to use for “${kw}” — not articles about it.`,
    });
  }
  for (const pain of pains) {
    add({
      goal: `${whoUses || 'people'} struggling with ${pain}${geoSuffix}`,
      mode: 'conversations', group: 'Users', geography,
      why: `From the pain in your profile: “${pain}”.`,
    });
  }
  // Sales first-class: companies showing the problem / buying signal,
  // for every strong keyword — not only when who-pays is known.
  for (const kw of keywords.slice(0, 5)) {
    add({
      goal: `companies hiring for ${kw} roles${geoSuffix}`,
      mode: 'customers', group: 'Customers', geography,
      why: `Why-now sales angle: hiring around “${kw}” means budget and a live problem.`,
    });
    add({
      goal: `${whoDecides || whoPays || 'decision makers'} researching ${kw} solutions recommendations${geoSuffix}`,
      mode: 'customers', group: 'Customers', geography,
      why: `Apollo-style angle: named decision roles researching “${kw}”, with public proof.`,
    });
    add({
      goal: `${whoUses || 'companies'} looking for ${kw} help or tools${geoSuffix}`,
      mode: 'customers', group: 'Customers', geography,
      why: `Buying-signal angle on “${kw}”: people asking for help are ready to hear an offer.`,
    });
  }
  for (const pain of pains) {
    add({
      goal: `companies struggling with ${pain} looking for a solution${geoSuffix}`,
      mode: 'customers', group: 'Customers', geography,
      why: `Sales angle on the pain “${pain}”: pitch the fix, not the feature list.`,
    });
  }
  const buyer = whoDecides || whoPays;
  if (buyer && keywords[0]) {
    add({
      goal: `${buyer} looking for ${keywords[0]} solutions${geoSuffix}`,
      mode: 'customers', group: 'Customers', geography,
      why: `From your profile: ${whoDecides ? 'who decides' : 'who pays'} = “${buyer}”, keyword = “${keywords[0]}”.`,
    });
  }
  if (keywords[0]) {
    add({
      goal: `${keywords[0]} communities and partners${geoSuffix}`,
      mode: 'partners', group: 'Partners', geography,
      why: `Partner angle on your top keyword “${keywords[0]}”.`,
    });
    add({
      goal: `grants funding ${keywords[0]} projects`,
      mode: 'grants', group: 'Grants', geography: '',
      why: `Grant angle on your top keyword “${keywords[0]}” — also check Grant Radar.`,
    });
    add({
      goal: `investors funding ${keywords[0]} startups`,
      mode: 'partners', group: 'Investors', geography: '',
      why: `Investor angle on your top keyword “${keywords[0]}”.`,
    });
  }
  if (keywords[0]) {
    add({ goal: `universities and schools offering grants or pilots for ${keywords[0]}${geoSuffix}`,
      mode: 'universities', group: 'Universities & Schools', geography,
      why: `Campus angle on “${keywords[0]}”: universities/schools can be grant-givers, partners and customers.` });
    add({ goal: `${keywords[0]} communities asking for help${geoSuffix}`,
      mode: 'communities', group: 'Communities', geography,
      why: `Community angle on “${keywords[0]}” — forums/groups where users gather.` });
    add({ goal: `grant-givers funding ${keywords[0]} including universities and foundations`,
      mode: 'grant_givers', group: 'Grant-givers', geography: '',
      why: `Grant-giver angle on “${keywords[0]}” — also check Grant + Opportunity Radar.` });
    add({ goal: `bids and tenders for ${keywords[0]} services${geoSuffix}`,
      mode: 'bids_tenders', group: 'Bids & Tenders', geography,
      why: `Tender angle on “${keywords[0]}” — verify deadlines on the official portal.` });
    add({ goal: `students and campus teams looking for ${keywords[0]} tools${geoSuffix}`,
      mode: 'campus_customers', group: 'Campus', geography,
      why: `Campus-customer angle on “${keywords[0]}”.` });
  }
  if (keywords[0]) {
    add({ goal: `scholarships and fellowships for ${keywords[0]} students${geoSuffix}`,
      mode: 'scholarships', group: 'Scholarships', geography,
      why: `Scholarship angle on “${keywords[0]}” — also check Opportunity Radar Scholarships tab. Official pages only.` });
    add({ goal: `companies looking for partners distributors resellers for ${keywords[0]}${geoSuffix}`,
      mode: 'partnerships', group: 'Partnerships', geography,
      why: `Partnership angle on “${keywords[0]}”: partner/distributor/reseller programmes.` });
    add({ goal: `companies looking to buy or sell legal ${keywords[0]} datasets`,
      mode: 'data_market', group: 'Data market', geography: '',
      why: `Data-market angle on “${keywords[0]}” — licensed/non-personal datasets only, no personal-data trading.` });
    add({ goal: `students needing ethical research survey questionnaire help for ${keywords[0]}${geoSuffix}`,
      mode: 'student_research', group: 'Student research', geography,
      why: `Student angle on “${keywords[0]}” — tutoring/survey/respondents only, never writing assignments or exams.` });
    add({ goal: `university ad boards and notice boards to reach students for ${keywords[0]}${geoSuffix}`,
      mode: 'university_boards', group: 'University boards', geography,
      why: `University-board angle on “${keywords[0]}” — post only with permission.` });
    add({ goal: `embassy small grants and funding calls for ${keywords[0]}${geoSuffix}`,
      mode: 'embassy_grants', group: 'Embassy grants', geography,
      why: `Embassy angle on “${keywords[0]}” — also check Opportunity Radar Embassy grants tab.` });
  }
  for (const comp of (biz.competitors ?? []).map(clean).filter(Boolean).slice(0, 2)) {
    add({
      goal: `users unhappy with ${comp} bad reviews${geoSuffix}`,
      mode: 'competitor_reviews', group: 'Competitor reviews', geography,
      why: `Bad-review angle on competitor “${comp}” — public complaints you can approach.`,
    });
    add({
      goal: `people switching from ${comp} looking for alternatives${geoSuffix}`,
      mode: 'competitor_reviews', group: 'Competitor reviews', geography,
      why: `Switching angle on competitor “${comp}”.`,
    });
    add({
      goal: `${comp} alternative recommendations wanted${geoSuffix}`,
      mode: 'competitor_reviews', group: 'Competitor reviews', geography,
      why: `Alternative-seeking angle on competitor “${comp}”.`,
    });
  }
  if (keywords[0]) {
    add({ goal: `${keywords[0]} developer tools launching on DevHunt`,
      mode: 'partners', group: 'Launch', geography: '',
      why: `Launch intel on “${keywords[0]}”: tools launching on DevHunt are partners, competitors, and proof of demand. Then use the Growth launch checklist.` });
    add({ goal: `Show HN ${keywords[0]} launches asking for feedback`,
      mode: 'conversations', group: 'Launch', geography: '',
      why: `Launch intel on “${keywords[0]}” from Hacker News Show HN.` });
  }
  return out.slice(0, 48);
}


export interface PeopleCampaign {
  target: number; perRun: number; runsNeeded: number;
  angles: string[]; note: string;
}
/** 500-people campaign maths: honest — each server run keeps at most 40,
 *  duplicates merge, so reaching 500 needs repeated daily angles, not one click. */
export function peopleCampaign(biz: BusinessLike | null | undefined, target = 500): PeopleCampaign | null {
  const text = `${biz?.name ?? ''} ${biz?.description ?? ''} ${(biz?.keywords ?? []).join(' ')} ${biz?.icp?.pains ?? ''}`;
  if (!/bestieconnect|mental health|wellbeing|wellness|burnout/i.test(text)) return null;
  const safeTarget = Math.max(10, Math.min(5000, Math.round(target) || 500));
  return {
    target: safeTarget, perRun: 40, runsNeeded: Math.ceil(safeTarget / 40),
    angles: ['LinkedIn public posts asking for help', 'HR managers researching solutions',
      'Companies hiring HR/wellbeing roles', 'People asking research/survey help',
      'Communities struggling with burnout', 'Competitor switchers'],
    note: 'Public posts/pages only. No logged-in LinkedIn scraping and no guessed emails. Run one angle daily, save as Daily, approach only people with public proof/contact routes.',
  };
}
