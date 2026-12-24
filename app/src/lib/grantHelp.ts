import { cleanInline } from './markdown';
import { daysLeft, fitScore, isWorldwide, nigeriaOk, parseDeadline, type Grant } from './grants';

/** Plain explainer shown before the user clicks through. */
export function grantExplainer(g: Grant, today = new Date()) {
  const d = daysLeft(parseDeadline(g.rolling_or_deadline), today);
  return {
    what: `${cleanInline(g.program)} by ${cleanInline(g.funder)} — ${cleanInline(g.focus)}`,
    who: `${cleanInline(g.eligibility)} Individuals: ${cleanInline(g.individual_eligible)}.`,
    amount: cleanInline(g.amount) || 'Amount not stated — check official page.',
    deadline: d === null ? `${cleanInline(g.rolling_or_deadline)} (no fixed date found — verify)`
      : d < 0 ? `${cleanInline(g.rolling_or_deadline)} — passed ${-d} day(s) ago, verify new round`
      : `${cleanInline(g.rolling_or_deadline)} — ${d} day(s) left`,
    fit: `Fit ${fitScore(g)}/5. ${cleanInline(g.fit_notes)}`,
    country: isWorldwide(g) ? 'Worldwide / global in the data.' : nigeriaOk(g) ? 'Nigeria eligible in the data; other countries verify.' : 'Country eligibility not confirmed — verify on official page.',
    effort: cleanInline(g.application_effort),
    warning: 'Checked ' + g.date_checked + '. Always confirm amount, deadline and eligibility on the official page before applying. Never pay anyone promising a guaranteed grant.',
  };
}

export interface DeepGrantQuery { group: string; label: string; query: string }

/** Company grant/credit programmes monitored everywhere — not one company.
 * Batches of official company domains searched via public indexed pages. */
export const COMPANY_GRANT_WATCH: { label: string; domains: string[] }[] = [
  { label: 'AI companies', domains: ['exa.ai', 'openai.com', 'anthropic.com', 'perplexity.ai', 'mistral.ai', 'cohere.com', 'huggingface.co', 'elevenlabs.io', 'deepgram.com'] },
  { label: 'Cloud and developer companies', domains: ['aws.amazon.com', 'cloud.google.com', 'microsoft.com', 'cloudflare.com', 'vercel.com', 'supabase.com', 'github.com', 'gitlab.com', 'digitalocean.com', 'nvidia.com'] },
  { label: 'Fintech and business companies', domains: ['stripe.com', 'paypal.com', 'flutterwave.com', 'paystack.com', 'wise.com', 'revolut.com', 'shopify.com', 'hubspot.com'] },
  { label: 'Big-company foundations', domains: ['google.org', 'about.meta.com', 'apple.com', 'aboutamazon.com', 'samsung.com', 'cisco.com', 'ibm.com', 'oracle.com', 'salesforce.com'] },
  { label: 'Africa company programmes', domains: ['flutterwave.com', 'paystack.com', 'mtn.com', 'safaricom.co.ke', 'vc4a.com', 'africatechsummit.com'] },
];
/** Deep/hidden grant + investor search pack. Public indexed pages only. */
export function deepGrantQueries(topic: string, country = ''): DeepGrantQuery[] {
  const t = cleanInline(topic) || 'your project';
  const c = cleanInline(country);
  const where = c ? ` ${c}` : '';
  const q = (group: string, label: string, query: string): DeepGrantQuery => ({ group, label, query });
  return [
    q('Companies and credits', 'Company grant and credit programmes', `"for startups" OR "for open source" ${t} credits grant apply eligibility`),
    ...COMPANY_GRANT_WATCH.map((b) => q('All companies — grant and credits monitor', b.label,
      `(${b.domains.map((d) => `site:${d}`).join(' OR ')}) grant OR credits OR funding ${t} apply eligibility`)),
    q('All companies — grant and credits monitor', 'Any company, anywhere', `company "grant programme" OR "credits programme" OR "for startups" OR "for open source" ${t} applications open eligibility${where}`),
    q('Companies and credits', 'Startup credits directories', `(site:startupscredits.com OR site:creditforstartups.com OR site:grabaicredits.com) ${t} credits grant`),
    q('Directories — everywhere', 'Grant and startup directories', `(site:f6s.com OR site:vc4a.com OR site:openvc.app OR site:wellfound.com OR site:fundsforngos.org) ${t} grant credits funding`),
    q('Directories — everywhere', 'NGO and relief directories', `(site:reliefweb.int OR site:idealist.org OR site:globalgiving.org OR site:devex.com) grant funding ${t}${where}`),
    q('X and social — public posts', 'Grant announcements on X', `site:x.com ${t} grant OR credits OR funding apply`),
    q('X and social — public posts', 'Company pages announcing grants', `site:linkedin.com/company ${t} grant OR credits applications open`),
    q('Embassies — all countries', 'Embassy small grants', `"embassy" small grants call for proposals ${t}${where} 2026`),
    q('Embassies — all countries', 'US Embassy grants', `site:ng.usembassy.gov grants ${t} OR site:state.gov grants ${t}`),
    q('Embassies — all countries', 'EU / Germany / France / Japan embassies', `(site:eeas.europa.eu OR site:daad.de OR site:campusfrance.org OR site:studyinjapan.go.jp) grants scholarship ${t}`),
    q('UN and agencies', 'UNDP / UNICEF / UNESCO / UN Women', `(site:undp.org OR site:unicef.org OR site:unesco.org OR site:unwomen.org) grant call proposals ${t}${where}`),
    q('UN and agencies', 'World Bank / IFC programmes', `(site:worldbank.org OR site:ifc.org) grant programme ${t}${where} applications open`),
    q('Private individuals and family foundations', 'Family foundations', `"family foundation" grants ${t}${where} applications open`),
    q('Private individuals and family foundations', 'Private philanthropists / silent givers', `philanthropist OR "private foundation" funding ${t}${where} grant`),
    q('Hidden / deep grants', 'Little-known rolling grants', `${t} grant rolling applications open "apply" -site:grants.gov 2026`),
    q('Hidden / deep grants', 'Corporate social impact funds', `company foundation "social impact" grant ${t}${where} applications`),
    q('Hidden / deep grants', 'University and research grants', `university research grant ${t}${where} call for proposals 2026`),
    q('Silent and small investors', 'OpenVC investors', `site:openvc.app ${t} investor`),
    q('Silent and small investors', 'Angel investors quiet / syndicates', `angel investor syndicate ${t}${where} "invest" contact`),
    q('Silent and small investors', 'Family offices', `"family office" invests ${t}${where}`),
    q('Big and small investors', 'VC4A Africa investors', `site:vc4a.com ${t} investor programme`),
    q('Big and small investors', 'Accelerators with money', `${t} accelerator funding stipend applications open 2026${where}`),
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
