/* Job application portals + data-annotation access directory.
   Checked 23 Dec 2026 against official pages and Dec 2026 reporting.
   Pay = advertised ranges only, never a promise. Always verify on the
   official page before applying. No auto-apply: you approve and apply. */
export type NigeriaFit = 'yes' | 'check' | 'no';
export interface Portal {
  name: string; kind: 'remote-board' | 'africa-board' | 'nigeria-board' | 'startup' | 'ats-search' | 'freelance' | 'vetted';
  url: string; nigeria: NigeriaFit; bestFor: string; tip: string; fresh: string;
}
export const JOB_PORTALS: Portal[] = [
  {name:'RemoteWork.ng',kind:'africa-board',url:'https://remotework.ng',nigeria:'yes',bestFor:'Global remote roles screened for Nigeria eligibility',tip:'Links go to employer application pages. Still read location fine print.',fresh:'New roles added through the day'},
  {name:'Kaboojobs',kind:'africa-board',url:'https://kaboojobs.com',nigeria:'yes',bestFor:'Jobs checked open to Nigeria/Ghana/Kenya/South Africa',tip:'Dec 2026 checks: about 11% of remote jobs were open to Nigeria — filtering matters.',fresh:'Checks boards every few minutes'},
  {name:'Open to Africa / Remotiko',kind:'africa-board',url:'https://opentoafrica.com',nigeria:'check',bestFor:'Africa-focused remote listings',tip:'Smaller volume, higher Nigeria share. Verify each listing date.',fresh:'Updates vary — check dates'},
  {name:'Himalayas',kind:'remote-board',url:'https://himalayas.app/jobs',nigeria:'check',bestFor:'Remote jobs with country-you-can-work-from filter',tip:'Use the country filter first, then role.',fresh:'Daily new listings'},
  {name:'We Work Remotely',kind:'remote-board',url:'https://weworkremotely.com',nigeria:'check',bestFor:'Support, programming, design, marketing remote roles',tip:'Only apply when region says Worldwide/Anywhere/Africa/EMEA.',fresh:'Daily'},
  {name:'Remote OK',kind:'remote-board',url:'https://remoteok.com',nigeria:'check',bestFor:'Tech and digital remote roles, salary tags',tip:'Filter Worldwide; read eligibility in the post.',fresh:'Daily'},
  {name:'Jobicy',kind:'remote-board',url:'https://jobicy.com',nigeria:'check',bestFor:'Remote jobs incl. support and HR',tip:'Higher Africa-open share than most big boards in Dec 2026 checks.',fresh:'Daily'},
  {name:'Working Nomads',kind:'remote-board',url:'https://www.workingnomads.com/jobs',nigeria:'check',bestFor:'Curated remote roles by category',tip:'Check region tags per listing.',fresh:'Daily digest'},
  {name:'Jobspresso',kind:'remote-board',url:'https://jobspresso.co',nigeria:'check',bestFor:'Curated remote support/marketing/tech',tip:'Small share open to Africa — filter hard.',fresh:'Weekly batches'},
  {name:'Wellfound',kind:'startup',url:'https://wellfound.com/jobs',nigeria:'check',bestFor:'Small startups hiring directly',tip:'Great for small companies. Set remote + worldwide.',fresh:'Daily'},
  {name:'Y Combinator Jobs',kind:'startup',url:'https://www.ycombinator.com/jobs',nigeria:'check',bestFor:'YC startups, many small teams',tip:'Filter remote; check country eligibility per role.',fresh:'Daily'},
  {name:'Greenhouse boards search',kind:'ats-search',url:'https://boards.greenhouse.io',nigeria:'check',bestFor:'Company career pages (apply direct)',tip:'Use fresh search below: site:boards.greenhouse.io role worldwide.',fresh:'Search by date'},
  {name:'Lever boards search',kind:'ats-search',url:'https://jobs.lever.co',nigeria:'check',bestFor:'Company career pages (apply direct)',tip:'Use fresh search below with your role + worldwide/Africa.',fresh:'Search by date'},
  {name:'Ashby boards search',kind:'ats-search',url:'https://jobs.ashbyhq.com',nigeria:'check',bestFor:'Startup career pages (apply direct)',tip:'Many small companies. Check location line.',fresh:'Search by date'},
  {name:'Workable boards search',kind:'ats-search',url:'https://apply.workable.com',nigeria:'check',bestFor:'SME career pages (apply direct)',tip:'Small-company friendly. Verify remote region.',fresh:'Search by date'},
  {name:'Jobberman',kind:'nigeria-board',url:'https://www.jobberman.com',nigeria:'yes',bestFor:'Nigerian employers, HR/support roles',tip:'Best for Nigeria-based roles.',fresh:'Daily'},
  {name:'MyJobMag',kind:'nigeria-board',url:'https://www.myjobmag.com',nigeria:'yes',bestFor:'Nigeria jobs incl. remote',tip:'Filter remote + fresh dates.',fresh:'Daily'},
  {name:'HotNigerianJobs',kind:'nigeria-board',url:'https://www.hotnigerianjobs.com',nigeria:'yes',bestFor:'Nigeria vacancies roundup',tip:'Apply only via employer link; never pay a fee.',fresh:'Daily'},
  {name:'LinkedIn Jobs',kind:'remote-board',url:'https://www.linkedin.com/jobs',nigeria:'check',bestFor:'All industries, recruiter visibility',tip:'Location Nigeria/Worldwide + Remote filter. Apply on company site when offered.',fresh:'Real-time'},
  {name:'Upwork',kind:'freelance',url:'https://www.upwork.com/freelance-jobs/',nigeria:'yes',bestFor:'Freelance support/HR/writing gigs',tip:'Needs Connects to apply. Never dodge Connects off-platform.',fresh:'Real-time'},
  {name:'Contra',kind:'freelance',url:'https://contra.com',nigeria:'check',bestFor:'Commission-free freelance projects',tip:'Build profile; check payout country support.',fresh:'Daily'},
  {name:'Andela',kind:'vetted',url:'https://andela.com',nigeria:'yes',bestFor:'Vetted tech talent network (Africa roots)',tip:'Screening-based; tech roles mainly.',fresh:'Rolling'},
];
export type AnnotationStatus = 'open' | 'new-growing' | 'watch' | 'closed-nigeria';
export interface AnnotationSite {
  name: string; by: string; url: string; status: AnnotationStatus; nigeria: NigeriaFit;
  pay: string; payout: string; entry: string; bestFor: string; warning?: string;
}
export const ANNOTATION_SITES: AnnotationSite[] = [
  {name:'Mercor',by:'Mercor',url:'https://work.mercor.com/explore',status:'open',nigeria:'yes',pay:'Per listing; expert average advertised ~$85–109/hr, generalist lower',payout:'Weekly Wed, Stripe/Wise',entry:'Resume + ~20-min AI interview + assessments',bestFor:'Domain experts, support/HR specialists',warning:'Nigeria is on supported list per Dec 2026 reporting — confirm in signup. Never pay a fee; only work.mercor.com is official.'},
  {name:'DataAnnotation.tech',by:'Surge AI / Surge Labs',url:'https://www.dataannotation.tech',status:'open',nigeria:'check',pay:'Advertised: general $25–50/hr, coding $40–150+, STEM/pro $40–125+',payout:'PayPal on request',entry:'Starter Assessment ~1 hr, ONE attempt only',bestFor:'Strong writers, coders, experts',warning:'Country list not published; PayPal availability in Nigeria is limited — check before investing test time.'},
  {name:'Outlier',by:'Scale AI',url:'https://outlier.ai',status:'open',nigeria:'check',pay:'Per project, shown before start; general up to ~$18/hr advertised',payout:'Weekly Tue, PayPal/Airtm/ACH',entry:'ID + phone from your country, 30–90 min screenings',bestFor:'Generalists and experts',warning:'Rates vary sharply by country/project. Quiet periods happen.'},
  {name:'Alignerr',by:'Labelbox',url:'https://www.alignerr.com',status:'open',nigeria:'check',pay:'Rate on every listing; advertised $80/hr average',payout:'Weekly, Stripe/PayPal/Deel',entry:'Resume + Persona ID check, some AI interviews',bestFor:'Experts, researchers, professionals',warning:'FAQ has listed US ID documents — confirm Nigeria ID acceptance before applying.'},
  {name:'OpenTrain AI',by:'OpenTrain AI',url:'https://www.opentrain.ai',status:'new-growing',nigeria:'check',pay:'Per milestone/project; median listed ~$70/hr Dec 2026',payout:'Per milestone/project',entry:'Marketplace profile, apply per project',bestFor:'AI trainers, annotators, evaluators',warning:'Newer marketplace (1,100+ roles read Dec 2026). Verify client + terms per project.'},
  {name:'Surge AI programs',by:'Surge AI',url:'https://surgehq.ai',status:'watch',nigeria:'check',pay:'Per program, not published',payout:'PayPal (labeling terms)',entry:'Program form + skills evaluation; expert programs need 2–10 yrs',bestFor:'Legal/finance/healthcare experts',warning:'No open contributor listings read Dec 22 2026 — watch for new programs.'},
  {name:'Handshake AI',by:'Handshake',url:'https://joinhandshake.com',status:'new-growing',nigeria:'check',pay:'Advertised up to ~$17/hr general, up to ~$125 experts',payout:'See official page',entry:'Degree often named; listed countries only',bestFor:'Graduates, experts',warning:'Confirm Nigeria is a listed country before applying.'},
  {name:'Mindrift',by:'Toloka',url:'https://mindrift.ai',status:'open',nigeria:'check',pay:'Per accepted task, region-adjusted',payout:'5th & 20th, Payoneer/Tipalti',entry:'Domain assessment per project',bestFor:'Domain experts',warning:'Most countries outside restricted list; volume depends on projects.'},
  {name:'Welo Data',by:'Welo Data',url:'https://welodata.ai',status:'new-growing',nigeria:'yes',pay:'Per project',payout:'See official page',entry:'AI Trainer Network application',bestFor:'Linguists/evaluators — Hausa, Igbo, Yoruba roles listed',warning:'Strong Nigeria angle via language roles; verify current openings.'},
  {name:'TELUS Digital AI Community',by:'TELUS Digital',url:'https://www.telusinternational.com',status:'open',nigeria:'check',pay:'Project-based; evaluator roles often $10–20/hr reported',payout:'Monthly, Hyperwallet',entry:'Qualification exams with retakes',bestFor:'Beginners, search/ads raters',warning:'Recruits by project/country.'},
  {name:'CrowdGen (Appen)',by:'Appen',url:'https://crowdgen.com',status:'open',nigeria:'check',pay:'Project-based',payout:'PayPal/bank/Airtm/Payoneer by country',entry:'Profile + per-project qualification',bestFor:'Language, evaluation, annotation',warning:'Slow onboarding reported; small balances may wait.'},
  {name:'OneForma',by:'Centific',url:'https://www.oneforma.com',status:'open',nigeria:'yes',pay:'Project-based',payout:'Payoneer/PayPal/Tipalti',entry:'Profile, languages, certifications',bestFor:'Multilingual, transcription, LLM judging',warning:'Widely open to Nigerians per Dec 2026 guides.'},
  {name:'Toloka',by:'Toloka',url:'https://toloka.ai',status:'open',nigeria:'check',pay:'Micro-task rates',payout:'PayPal/Payoneer by country',entry:'Sign up, task training',bestFor:'Beginners, mobile micro-tasks',warning:'Low rates; treat as starter income.'},
  {name:'clickworker',by:'clickworker',url:'https://www.clickworker.com',status:'open',nigeria:'check',pay:'Per task; UHRS access possible',payout:'PayPal/Payoneer weekly-ish',entry:'Assessments unlock better tasks',bestFor:'Beginners, UHRS evaluators',warning:'Desktop needed for UHRS.'},
  {name:'Hive Micro',by:'Hive',url:'https://www.hivemicro.com',status:'open',nigeria:'yes',pay:'Per task, low entry bar',payout:'Weekly PayPal',entry:'Quick signup + training tasks',bestFor:'African beginners',warning:'PayPal limits in Nigeria — check payout route first.'},
  {name:'SuperAnnotate / SME Careers',by:'SuperAnnotate',url:'https://www.superannotate.com',status:'new-growing',nigeria:'check',pay:'Per project; weekly pay listed',payout:'Weekly',entry:'Expert application',bestFor:'Subject-matter experts',warning:'Verify current SME openings on official page.'},
  {name:'Invisible',by:'Invisible Technologies',url:'https://invisible.co',status:'new-growing',nigeria:'check',pay:'Per role',payout:'See official page',entry:'Application + assessments',bestFor:'AI training operations, experts',warning:'700+ roles read Dec 2026; check Nigeria eligibility per role.'},
  {name:'iMerit Scholars',by:'iMerit',url:'https://imerit.net',status:'open',nigeria:'check',pay:'Per project',payout:'See official page',entry:'Expert matching programme',bestFor:'Domain experts, annotation',warning:'Flexible remote expert programme.'},
  {name:'RWS TrainAI',by:'RWS',url:'https://www.rws.com',status:'open',nigeria:'check',pay:'Freelance part-time rates per project',payout:'See official page',entry:'Freelance application',bestFor:'AI data, language work',warning:'Search TrainAI openings on official careers.'},
  {name:'LXT',by:'LXT',url:'https://www.lxt.ai',status:'open',nigeria:'check',pay:'Per project',payout:'See official page',entry:'Contributor application',bestFor:'Data collection, labelling, transcription',warning:'Some crowd projects via clickworker.'},
  {name:'CNTXT AI',by:'CNTXT',url:'https://cntxt.ai',status:'watch',nigeria:'check',pay:'Per project',payout:'See official page',entry:'Expert network application',bestFor:'Audio, coding, STEM, evaluation',warning:'Newer network, 30+ countries claimed — verify Nigeria.'},
  {name:'Scale AI careers',by:'Scale AI',url:'https://scale.com/careers',status:'open',nigeria:'check',pay:'Salary/contract per role',payout:'Payroll/contract',entry:'Standard job application',bestFor:'Full-time AI data roles',warning:'Contributor work is via Outlier, not Scale careers.'},
  {name:'Remotasks',by:'Scale AI',url:'https://www.remotasks.com',status:'closed-nigeria',nigeria:'no',pay:'—',payout:'—',entry:'Closed in Nigeria (2024)',bestFor:'—',warning:'Remotasks ended operations in Nigeria in 2024. Anyone selling Nigeria Remotasks access is a scam risk.'},
];
export const ANNOTATION_CHECKED = '23 Dec 2026';
export function annotationByStatus(s: AnnotationStatus | 'all'): AnnotationSite[] {
  return s === 'all' ? ANNOTATION_SITES : ANNOTATION_SITES.filter(a => a.status === s);
}
export function nigeriaLabel(f: NigeriaFit): string {
  return f === 'yes' ? 'Nigeria: yes' : f === 'no' ? 'Nigeria: no' : 'Nigeria: check listing';
}
/** Fresh job search pack: public indexed site: queries, newest first. */
export function freshJobQueries(role: string, opts: { small?: boolean; worldwide?: boolean } = {}): { label: string; query: string }[] {
  const r = (role || 'customer support').trim();
  const region = opts.worldwide === false ? '' : ' (worldwide OR anywhere OR Africa OR EMEA OR Nigeria)';
  const small = opts.small ? ' startup OR "small team"' : '';
  return [
    {label:'Career pages (Greenhouse)',query:`site:boards.greenhouse.io "${r}" remote${region}${small}`},
    {label:'Career pages (Lever)',query:`site:jobs.lever.co "${r}" remote${region}${small}`},
    {label:'Career pages (Ashby)',query:`site:jobs.ashbyhq.com "${r}" remote${region}${small}`},
    {label:'Career pages (Workable)',query:`site:apply.workable.com "${r}" remote${region}${small}`},
    {label:'Wellfound small companies',query:`site:wellfound.com/jobs "${r}" remote${region}`},
    {label:'YC startups',query:`site:ycombinator.com/jobs "${r}" remote`},
    {label:'Fresh this week',query:`"${r}" remote job hiring${region} ${new Date().toLocaleString('en-GB',{month:'long',year:'numeric'})}`},
    {label:'Data annotation fresh',query:`"data annotation" OR "AI training" remote apply Nigeria OR worldwide ${new Date().toLocaleString('en-GB',{month:'long',year:'numeric'})}`},
  ];
}
/** Scam guard for job/annotation offers. */
export function jobScamCheck(text: string): { risk: 'high' | 'medium' | 'low'; flags: string[] } {
  const t = text.toLowerCase(); const flags: string[] = [];
  if (/pay.*(fee|deposit|training kit|equipment)|registration fee|activation fee/.test(t)) flags.push('Asks you to pay — real platforms never charge to join.');
  if (/telegram|whatsapp/.test(t) && /recruiter|hiring manager|task/.test(t)) flags.push('Recruiting via chat apps — verify on the official site.');
  if (/gift card|crypto|usdt|bitcoin/.test(t)) flags.push('Gift card/crypto payment request — classic scam.');
  if (/guaranteed.*(\$|income|salary)|earn \$[0-9,]+ (per day|daily)/.test(t)) flags.push('Guaranteed income claim — no real platform guarantees pay.');
  if (/remotasks/.test(t) && /nigeria/.test(t)) flags.push('Remotasks closed in Nigeria in 2024.');
  if (/vpn|use.*(us|usa) (address|account)|borrow.*id/.test(t)) flags.push('Asks to fake location/ID — account ban and fraud risk.');
  if (/bank (login|password)|otp|verification code/.test(t)) flags.push('Asks for bank login/OTP — never share.');
  return { risk: flags.length >= 2 ? 'high' : flags.length === 1 ? 'medium' : 'low', flags };
}
export interface ApplicationItem { id: string; name: string; url: string; kind: 'job' | 'annotation'; stage: 'saved' | 'applied' | 'assessment' | 'interview' | 'offer' | 'rejected'; date: string; note: string }
export function applicationSummary(items: ApplicationItem[]): { total: number; applied: number; active: number; note: string } {
  const applied = items.filter(i => i.stage !== 'saved').length;
  const active = items.filter(i => ['assessment','interview','offer'].includes(i.stage)).length;
  return { total: items.length, applied, active, note: items.length ? `${applied} applied, ${active} in assessment/interview/offer. Follow up after 7 days of silence.` : 'Save portals/sites, then mark Applied after you apply yourself.' };
}
export function followUpDue(item: ApplicationItem, todayISO: string): boolean {
  if (!['applied','assessment'].includes(item.stage) || !item.date) return false;
  const days = (Date.parse(todayISO) - Date.parse(item.date)) / 86400000;
  return days >= 7;
}
