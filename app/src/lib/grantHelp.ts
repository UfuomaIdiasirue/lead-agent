import { cleanInline } from './markdown';
import { daysLeftLabel, formatDate } from './format';
import { daysLeft, grantTip, parseDeadline, whereLabel, type Grant } from './grants';

/** Plain explainer shown before the user clicks through. */
export function grantExplainer(g: Grant, today = new Date()) {
  const d = daysLeft(parseDeadline(g.rolling_or_deadline), today);
  return {
    what: `${cleanInline(g.program)} by ${cleanInline(g.funder)} — ${cleanInline(g.focus)}`,
    who: `${cleanInline(g.eligibility)} Individuals: ${cleanInline(g.individual_eligible)}.`,
    amount: cleanInline(g.amount) || 'Amount not stated — check official page.',
    deadline: d === null ? `${cleanInline(g.rolling_or_deadline)} (no fixed date found — verify)`
      : d < 0 ? `${cleanInline(g.rolling_or_deadline)} — deadline passed ${daysLeftLabel(d)}, verify new round`
      : `${cleanInline(g.rolling_or_deadline)} — ${daysLeftLabel(d)}`,
    tip: cleanInline(grantTip(g)),
    country: whereLabel(g),
    effort: cleanInline(g.application_effort),
    warning: 'Checked ' + formatDate(g.date_checked) + '. Always confirm amount, deadline and eligibility on the official page before applying. Never pay anyone promising a guaranteed grant.',
  };
}

export interface DeepGrantQuery { group: string; label: string; query: string; mode: string }

export interface GrantSource { name: string; category: string; url: string; bestFor: string }
/** Official grant, research and bidding directories to open directly. */
export const GRANT_SOURCES: GrantSource[] = [
  { name: 'MacArthur Foundation', category: 'Big foundations', url: 'https://www.macfound.org', bestFor: 'Journalism, justice and climate. Mostly by invitation, with some open calls' },
  { name: 'Lever for Change', category: 'Big foundations', url: 'https://www.leverforchange.org', bestFor: 'Large open calls run for MacArthur and other funders' },
  { name: 'Pulitzer Center', category: 'Journalists and media', url: 'https://pulitzercenter.org/grants-fellowships/opportunities-journalists/global-reporting-grants', bestFor: 'Reporting grants for journalists worldwide' },
  { name: 'IWMF', category: 'Journalists and media', url: 'https://www.iwmf.org', bestFor: 'Grants and fellowships for women journalists' },
  { name: 'Global Investigative Journalism Network', category: 'Journalists and media', url: 'https://gijn.org', bestFor: 'Lists of grants and fellowships for investigative reporters' },
  { name: 'CPJ Emergency Assistance', category: 'Persecuted journalist and defender emergency grants', url: 'https://cpj.org/journalist-safety-and-emergencies/', bestFor: 'Emergency help after a serious incident related to journalism' },
  { name: 'Front Line Defenders', category: 'Persecuted journalist and defender emergency grants', url: 'https://www.frontlinedefenders.org/secure/grant.php?', bestFor: 'Protection grants up to €7,500 for defenders at real risk' },
  { name: 'ProtectDefenders.eu', category: 'Persecuted journalist and defender emergency grants', url: 'https://protectdefenders.eu/protecting-defenders/', bestFor: 'Emergency grants and temporary relocation for defenders at risk' },
  { name: 'Reporters Respond', category: 'Persecuted journalist and defender emergency grants', url: 'https://www.freepressunlimited.org/en/projects/reporters-respond-emergency-and-legal-support', bestFor: 'Emergency and legal support for journalists in distress' },
  { name: 'FundsforNGOs', category: 'NGO grants', url: 'https://www.fundsforngos.org', bestFor: 'Latest NGO grants and calls, by country and theme' },
  { name: 'FundsforCompanies', category: 'Company grants', url: 'https://www.fundsforcompanies.com', bestFor: 'Grants and funding for companies and startups' },
  { name: 'Grants.gov', category: 'Government grants', url: 'https://www.grants.gov/search-grants', bestFor: 'US federal grants for organisations and researchers' },
  { name: 'EU Funding & Tenders', category: 'Government grants', url: 'https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/home', bestFor: 'EU grants, research and tenders worldwide partners' },
  { name: 'UKRI Funding Finder', category: 'University & research', url: 'https://www.ukri.org/opportunity/', bestFor: 'UK research and innovation grants' },
  { name: 'ReliefWeb Jobs & funding', category: 'NGO grants', url: 'https://reliefweb.int/jobs', bestFor: 'Humanitarian calls, NGO work and funding notices' },
  { name: 'Devex Funding', category: 'NGO grants', url: 'https://www.devex.com/funding', bestFor: 'Development funding, grants and tenders' },
  { name: 'DevelopmentAid', category: 'Bidding & tenders', url: 'https://www.developmentaid.org/tenders', bestFor: 'Tenders and grants from donors and countries' },
  { name: 'UNGM', category: 'Bidding & tenders', url: 'https://www.ungm.org/Public/Notice', bestFor: 'UN tenders companies can bid for' },
  { name: 'TED — EU tenders', category: 'Bidding & tenders', url: 'https://ted.europa.eu/en/search/result', bestFor: 'European public tenders and contracts' },
  { name: 'SAM.gov Contract Opportunities', category: 'Bidding & tenders', url: 'https://sam.gov/search/?index=opp', bestFor: 'US government contracts to bid for' },
  { name: 'World Bank Procurement', category: 'Bidding & tenders', url: 'https://projects.worldbank.org/en/projects-operations/procurement', bestFor: 'World Bank project tenders by country' },
  { name: 'African Development Bank Procurement', category: 'Bidding & tenders', url: 'https://www.afdb.org/en/projects-and-operations/procurement', bestFor: 'AfDB tenders and consultancy calls in Africa' },
  { name: 'GlobalGiving', category: 'NGO grants', url: 'https://www.globalgiving.org/nonprofits/', bestFor: 'NGO crowdfunding and corporate grant routes' },
  { name: 'Idealist', category: 'NGO grants', url: 'https://www.idealist.org/en/nonprofit-jobs', bestFor: 'NGO opportunities and partnerships' },
  { name: 'Candid / Foundation Directory', category: 'Hidden grants', url: 'https://candid.org', bestFor: 'Find foundations that give grants quietly' },
  { name: 'ProPublica Nonprofit Explorer', category: 'Hidden grants', url: 'https://projects.propublica.org/nonprofits/', bestFor: 'See which foundations gave money, and to whom' },
  { name: 'Wellcome', category: 'Research grants', url: 'https://wellcome.org/grant-funding', bestFor: 'Health and science research grants and fellowships' },
  { name: 'European Research Council', category: 'Research grants', url: 'https://erc.europa.eu/apply-grant', bestFor: 'ERC research grants and fellowships' },
  { name: 'NSF Funding', category: 'Research grants', url: 'https://www.nsf.gov/funding/', bestFor: 'US National Science Foundation research funding' },
  { name: 'NIH Grants', category: 'Research grants', url: 'https://grants.nih.gov/', bestFor: 'US National Institutes of Health research grants' },
  { name: 'TWAS', category: 'Research grants', url: 'https://twas.org/opportunities', bestFor: 'Research grants and fellowships for scientists in developing countries' },
  { name: 'African Academy of Sciences', category: 'Research grants', url: 'https://www.aasciences.africa/funding', bestFor: 'Africa research funding and fellowships' },
  { name: 'GrantWatch', category: 'Directories', url: 'https://www.grantwatch.com', bestFor: 'Grant listings by country, type and deadline' },
];

/** Company grant/credit programmes monitored everywhere — not one company.
 * Batches of official company domains searched via public indexed pages. */
export const COMPANY_GRANT_WATCH: { label: string; domains: string[] }[] = [
  { label: 'AI companies', domains: ['exa.ai', 'openai.com', 'anthropic.com', 'perplexity.ai', 'mistral.ai', 'cohere.com', 'huggingface.co', 'elevenlabs.io', 'deepgram.com'] },
  { label: 'Cloud and developer companies', domains: ['aws.amazon.com', 'cloud.google.com', 'microsoft.com', 'cloudflare.com', 'vercel.com', 'supabase.com', 'github.com', 'gitlab.com', 'digitalocean.com', 'nvidia.com'] },
  { label: 'Fintech and business companies', domains: ['stripe.com', 'paypal.com', 'flutterwave.com', 'paystack.com', 'wise.com', 'revolut.com', 'shopify.com', 'hubspot.com'] },
  { label: 'Big-company foundations', domains: ['google.org', 'about.meta.com', 'apple.com', 'aboutamazon.com', 'samsung.com', 'cisco.com', 'ibm.com', 'oracle.com', 'salesforce.com'] },
  { label: 'Africa company programmes', domains: ['flutterwave.com', 'paystack.com', 'mtn.com', 'safaricom.co.ke', 'vc4a.com', 'africatechsummit.com'] },
];
/** Deep/hidden grant + investor search pack. Public pages only. */
export function deepGrantQueries(topic: string, country = ''): DeepGrantQuery[] {
  const t = cleanInline(topic) || 'your project';
  const c = cleanInline(country);
  const where = c ? ` ${c}` : '';
  const q = (group: string, label: string, query: string): DeepGrantQuery => ({ group, label, query, mode: /bidding|tender/i.test(group) ? 'bids_tenders' : /investor|accelerator/i.test(group) ? 'investors' : /ngo/i.test(group) ? 'ngo_grants' : 'grants' });
  return [
    q('FundsforNGOs and NGO grants', 'FundsforNGOs — latest grants', `site:fundsforngos.org ${t} grant deadline applications${where}`),
    q('FundsforNGOs and NGO grants', 'FundsforNGOs by country and theme', `site:fundsforngos.org grants ${where || 'Africa'} ${t} NGOs eligible countries deadline`),
    q('FundsforNGOs and NGO grants', 'NGO grants worldwide', `(site:reliefweb.int OR site:devex.com OR site:globalgiving.org OR site:idealist.org) grant call proposals ${t}${where} deadline`),
    q('Free compute and credits', 'AI company credits', `(site:anthropic.com OR site:claude.com OR site:openai.com OR site:x.ai OR site:mistral.ai OR site:together.ai OR site:elevenlabs.io OR site:deepgram.com) credits programme apply ${t}`),
    q('Free compute and credits', 'Cloud and GPU credits', `(site:cloud.google.com OR site:aws.amazon.com OR site:microsoft.com OR site:nvidia.com OR site:modal.com OR site:runpod.io OR site:nebius.com OR site:lambda.ai) credits programme startups researchers ${t}`),
    q('Free compute and credits', 'Free compute for researchers and students', `free GPU compute grant OR cloud credits researchers students ${t}${where} apply`),
    q('Grants by world region', 'Asia and the Pacific', `${t} grant Asia Pacific eligible countries applications open deadline`),
    q('Grants by world region', 'Latin America and the Caribbean', `${t} grant OR convocatoria "Latin America" Caribbean applications open deadline`),
    q('Grants by world region', 'Europe and the UK', `${t} grant Europe OR UK applications open deadline`),
    q('Grants by world region', 'United States and Canada', `${t} grant "United States" OR Canada applications open deadline`),
    q('Grants by world region', 'Middle East and North Africa', `${t} grant "Middle East" OR MENA applications open deadline`),
    q('Grants by world region', 'Australia and New Zealand', `${t} grant Australia OR "New Zealand" applications open deadline`),
    q('Journalists and media', 'Reporting grants for journalists', `journalism reporting grant freelance journalists ${t}${where} applications open deadline`),
    q('Journalists and media', 'Journalism funders', `(site:pulitzercenter.org OR site:iwmf.org OR site:icfj.org OR site:journalismfund.eu OR site:gijn.org OR site:earthjournalism.net) grant fellowship ${t} deadline`),
    q('Journalists and media', 'Newsroom and media nonprofit grants', `newsroom OR "independent media" grant nonprofit ${t}${where} applications open deadline`),
    q('Journalist grants', 'Journalist grants and fellowships Nigeria Africa', `journalist grant fellowship Nigeria Africa ${t}${where} applications open deadline official`),
    q('Journalist grants', 'Investigative reporting grants', `(site:gijn.org OR site:pulitzercenter.org OR site:icfj.org OR site:journalismfund.eu) investigative journalism grant fellowship deadline apply`),
    q('Journalist grants', 'Media and newsroom grants', `independent media newsroom grant ${t}${where} applications open eligibility deadline`),
    q('Persecuted journalist and defender emergency grants', 'Emergency help for journalists at risk', `(site:cpj.org OR site:freepressunlimited.org OR site:rsf.org) journalist emergency assistance threats relocation legal medical apply`),
    q('Persecuted journalist and defender emergency grants', 'Protection grants for human rights defenders', `(site:frontlinedefenders.org OR site:protectdefenders.eu) protection grant human rights defender at risk emergency relocation apply`),
    q('Persecuted journalist and defender emergency grants', 'Temporary relocation and safety grants', `human rights defender journalist temporary relocation grant safety legal medical emergency rolling apply`),
    q('Film, arts and writing', 'Film and documentary funds', `documentary OR film fund grant filmmakers ${t}${where} applications open deadline`),
    q('Film, arts and writing', 'Artist and writer grants', `artist OR writer grant residency ${t}${where} applications open deadline`),
    q('Women and young people', 'Grants for women', `grant for women founders OR "women-led" ${t}${where} applications open deadline`),
    q('Women and young people', 'Grants for young people', `youth-led OR "young people" grant ${t}${where} applications open deadline`),
    q('Climate, health and education', 'Climate and nature grants', `climate OR conservation small grants ${t}${where} applications open deadline`),
    q('Climate, health and education', 'Health and education grants', `health OR education grant ${t}${where} call for proposals open deadline`),
    q('Big foundations', 'MacArthur, Ford, Rockefeller and Open Society', `(site:macfound.org OR site:leverforchange.org OR site:fordfoundation.org OR site:rockefellerfoundation.org OR site:opensocietyfoundations.org) open call grant ${t} apply`),
    q('Big foundations', 'Gates, Mastercard, Hewlett and Packard', `(site:gatesfoundation.org OR site:mastercardfdn.org OR site:hewlett.org OR site:packard.org) grant open call ${t} apply`),
    q('Grants by country', 'Grants targeted to my country', `${t} grant ${where || 'worldwide'} eligible countries applications open deadline official`),
    q('Grants by country', 'Africa and developing-country grants', `${t} grant Africa OR "developing countries" OR "low-income countries" eligible apply deadline`),
    q('Grants by country', 'Country government grant programmes', `government grant programme ${t}${where} applications open eligibility deadline`),
    q('Grants for individuals', 'Individuals can apply', `${t} grant "individuals can apply" OR "individual applicants" OR "personal grant" deadline eligibility`),
    q('Grants for individuals', 'Founder and creator grants', `${t} grant founder OR creator OR researcher individual apply funding deadline`),
    q('Grants for organisations', 'NGO and charity grants', `${t} grant NGOs charities nonprofit organisations eligible countries deadline apply`),
    q('Grants for organisations', 'Company and startup grants', `${t} grant companies startups SMEs social enterprises eligible apply deadline`),
    q('Hidden grants people do not know', 'Little-known grants, rolling', `${t} "small grants" rolling applications open little-known foundation deadline`),
    q('Hidden grants people do not know', 'Community and local foundations', `"community foundation" grants ${t}${where} applications open eligibility`),
    q('Hidden grants people do not know', 'No-deadline and year-round grants', `${t} grant "no deadline" OR "year-round" OR "rolling basis" apply`),
    q('University and research grants', 'University research grants', `university research grant ${t}${where} call for proposals deadline eligibility`),
    q('University and research grants', 'Research fellowships and PhD funding', `${t} research fellowship OR PhD funding OR postdoctoral grant applications open deadline`),
    q('University and research grants', 'Research councils and institutes', `(site:ukri.org OR site:nsf.gov OR site:nih.gov OR site:erc.europa.eu) research grant ${t} deadline`),
    q('University and research grants', 'Academic and lab grants worldwide', `${t} academic grant laboratory research funding university partners eligible countries`),
    q('Research grants', 'Independent researcher grants', `${t} research grant "independent researcher" OR "individual researcher" applications open eligibility deadline`),
    q('Research grants', 'AI and open-source research grants', `${t} AI research grant open source funding applications open eligibility deadline`),
    q('Research grants', 'Africa and Nigeria research grants', `${t} research grant Africa Nigeria researchers eligible applications open deadline`),
    q('Research grants', 'Wellcome and UKRI research', `(site:wellcome.org OR site:ukri.org) research grant fellowship ${t} applications deadline eligibility`),
    q('Research grants', 'ERC and EU research', `(site:erc.europa.eu OR site:ec.europa.eu) research grant fellowship ${t} deadline eligibility`),
    q('Research grants', 'NSF and NIH research', `(site:nsf.gov OR site:nih.gov OR site:grants.gov) research grant ${t} deadline eligibility`),
    q('Research grants', 'Research fellowships worldwide', `${t} research fellowship funding applications open worldwide eligibility deadline`),
    q('Research grants', 'TWAS and African Academy of Sciences', `(site:twas.org OR site:aasciences.africa) research grant fellowship ${t} Africa deadline`),
    q('Research grants', 'Small research grants and seed funding', `${t} "small research grant" OR "seed funding" researcher applications open deadline`),
    q('Research grants', 'Research prizes and awards', `${t} research prize award grant applications nominations open deadline`),
    q('All directories and search engines', 'Grant directories everywhere', `(site:grantwatch.com OR site:candid.org OR site:fundsforngos.org OR site:devex.com OR site:developmentaid.org) ${t} grant deadline`),
    q('All directories and search engines', 'Government grant portals', `(site:grants.gov OR site:ec.europa.eu OR site:gov.uk) grant funding ${t} eligibility deadline`),
    q('Bidding and tenders', 'Companies asking for bids (RFP)', `${t} "request for proposals" OR RFP OR "invitation to bid" services deadline${where}`),
    q('Bidding and tenders', 'Government tenders by country', `${t} government tender procurement bid deadline${where} official notice`),
    q('Bidding and tenders', 'UN, World Bank and AfDB tenders', `(site:ungm.org OR site:worldbank.org OR site:afdb.org OR site:ted.europa.eu OR site:sam.gov) tender ${t} bid deadline`),
    q('Bidding and tenders', 'NGO and donor procurement', `(site:reliefweb.int OR site:devex.com OR site:developmentaid.org) tender procurement ${t}${where} deadline`),
    q('Companies and credits', 'Company grant and credit programmes', `"for startups" OR "for open source" ${t} credits grant apply eligibility`),
    ...COMPANY_GRANT_WATCH.map((b) => q('All companies — grant and credits monitor', b.label,
      `(${b.domains.map((d) => `site:${d}`).join(' OR ')}) grant OR credits OR funding ${t} apply eligibility`)),
    q('All companies — grant and credits monitor', 'Any company, anywhere', `company "grant programme" OR "credits programme" OR "for startups" OR "for open source" ${t} applications open eligibility${where}`),
    q('Companies and credits', 'Startup credits directories', `(site:startupscredits.com OR site:creditforstartups.com OR site:grabaicredits.com) ${t} credits grant`),
    q('Directories — everywhere', 'Grant and startup directories', `(site:f6s.com OR site:vc4a.com OR site:openvc.app OR site:wellfound.com OR site:fundsforngos.org) ${t} grant credits funding`),
    q('Directories — everywhere', 'NGO and relief directories', `(site:reliefweb.int OR site:idealist.org OR site:globalgiving.org OR site:devex.com) grant funding ${t}${where}`),
    q('X and social — public posts', 'Grant announcements on X', `site:x.com ${t} grant OR credits OR funding apply`),
    q('X and social — public posts', 'Company pages announcing grants', `site:linkedin.com/company ${t} grant OR credits applications open`),
    q('Embassies — all countries', 'Embassy small grants', `"embassy" small grants call for proposals ${t}${where} ${new Date().getFullYear()}`),
    q('Embassies — Nigeria', 'US Embassy Nigeria grants', `site:ng.usembassy.gov grants ${t}`),
    q('Embassies — all countries', 'EU / Germany / France / Japan embassies', `(site:eeas.europa.eu OR site:daad.de OR site:campusfrance.org OR site:studyinjapan.go.jp) grants scholarship ${t}`),
    q('UN and agencies', 'UNDP / UNICEF / UNESCO / UN Women', `(site:undp.org OR site:unicef.org OR site:unesco.org OR site:unwomen.org) grant call proposals ${t}${where}`),
    q('UN and agencies', 'World Bank / IFC programmes', `(site:worldbank.org OR site:ifc.org) grant programme ${t}${where} applications open`),
    q('Private individuals and family foundations', 'Family foundations', `"family foundation" grants ${t}${where} applications open`),
    q('Private individuals and family foundations', 'Private philanthropists / silent givers', `philanthropist OR "private foundation" funding ${t}${where} grant`),
    q('Hidden / deep grants', 'Little-known rolling grants', `${t} grant rolling applications open "apply" -site:grants.gov ${new Date().getFullYear()}`),
    q('Hidden / deep grants', 'Corporate social impact funds', `company foundation "social impact" grant ${t}${where} applications`),
    q('Hidden / deep grants', 'University and research grants', `university research grant ${t}${where} call for proposals ${new Date().getFullYear()}`),
    q('Silent and small investors', 'OpenVC investors', `site:openvc.app ${t} investor`),
    q('Silent and small investors', 'Angel investors quiet / syndicates', `angel investor syndicate ${t}${where} "invest" contact`),
    q('Silent and small investors', 'Family offices', `"family office" invests ${t}${where}`),
    q('Big and small investors', 'VC4A Africa investors', `site:vc4a.com ${t} investor programme`),
    q('Big and small investors', 'Accelerators with money', `${t} accelerator funding stipend applications open ${new Date().getFullYear()}${where}`),
    q('Big and small investors', 'Micro-grants and prizes', `${t} micro grant prize competition $1000 OR $5000 applications open`),
  ];
}

/** Truthful answer helper: drafts from facts the user typed; gaps stay visible. */
export function grantAnswerHelp(question: string, facts: { project: string; who: string; evidence: string; budget: string; timeline: string }) {
  const missing: string[] = [];
  if (!facts.project.trim()) missing.push('what your project does');
  if (!facts.who.trim()) missing.push('who it helps');
  if (!facts.evidence.trim()) missing.push('real evidence (users, results, links)');
  if (!facts.budget.trim()) missing.push('how the money will be used');
  if (!facts.timeline.trim()) missing.push('your timeline');
  const draft = [
    `Question: ${cleanInline(question) || '[paste the grant question]'}`,
    '',
    facts.project.trim() ? `Our project: ${cleanInline(facts.project)}` : '[Add true detail: what your project does]',
    facts.who.trim() ? `Who it helps: ${cleanInline(facts.who)}` : '[Add true detail: who it helps, with real numbers if you have them]',
    facts.evidence.trim() ? `Evidence so far: ${cleanInline(facts.evidence)}` : '[Add true detail: real evidence — users, results, live links. Never invent numbers]',
    facts.budget.trim() ? `Use of funds: ${cleanInline(facts.budget)}` : '[Add true detail: exactly how the grant money will be spent]',
    facts.timeline.trim() ? `Timeline: ${cleanInline(facts.timeline)}` : '[Add true detail: when each step happens]',
  ].join('\n');
  return { draft, missing, ready: missing.length === 0,
    note: missing.length ? `Not ready yet — add: ${missing.join(', ')}. Then approve before using.` : 'All facts filled. Read it, edit in your own words, approve, then paste into the official form yourself.' };
}
