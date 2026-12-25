import { cleanInline } from './markdown';
import { ANNOTATION_SITES, JOB_PORTALS } from './jobsPortals';

export const SKILL_WORDS = ['customer support','zendesk','freshdesk','intercom','wordpress','woocommerce','shopify','hr','recruitment','onboarding','sales','marketing','content writing','data annotation','ai training','javascript','typescript','react','python','sql','excel','project management','virtual assistant','community','social media','design','figma','accounting','operations','training','quality assurance','live chat','email support','phone support','crm','hubspot','salesforce'];
export interface ResumeProfile { name:string; email:string; phone:string; links:string[]; skills:string[]; years:string; headline:string; summary:string; bullets:string[] }
export function parseResume(text:string):ResumeProfile{
  const t=(text||'').replace(/\r/g,''); const lines=t.split('\n').map(s=>s.trim()).filter(Boolean);
  const lower=t.toLowerCase();
  const email=t.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0]??'';
  const phone=t.match(/(\+?\d[\d\s()-]{7,}\d)/)?.[0]?.trim()??'';
  const links=[...new Set(t.match(/https?:\/\/[^\s)]+/g)??[])].slice(0,5);
  const skills=SKILL_WORDS.filter(s=>lower.includes(s));
  const years=t.match(/(\d+)\+?\s*(years?|yrs?)/i)?.[0]??'';
  const name=lines.find(l=>l.length>2&&l.length<60&&!/@|http|resume|cv/i.test(l))??'';
  const headline=lines.find(l=>/support|manager|specialist|engineer|writer|assistant|recruit|sales|marketer|annotat/i.test(l)&&l.length<120)??'';
  const bullets=lines.filter(l=>/^[-•*]/.test(l)||/\b(increased|reduced|improved|managed|led|built|resolved|trained|supported)\b/i.test(l)).map(l=>cleanInline(l.replace(/^[-•*]\s*/,''))).slice(0,8);
  const summary=lines.filter(l=>l.length>60).slice(0,2).join(' ');
  return {name,email,phone,links,skills,years,headline,summary,bullets};
}
export function buildResume(p:ResumeProfile, role:string):string{
  const r=cleanInline(role)||cleanInline(p.headline)||'Professional';
  return [p.name||'Your name',r,[p.email,p.phone,...p.links].filter(Boolean).join(' | '),'',
  'SUMMARY',p.summary||`${r}${p.years?` with ${p.years} of experience`:''}. Skilled in ${p.skills.slice(0,6).join(', ')||'add your strongest skills'}.`,'',
  'CORE SKILLS',p.skills.join(' • ')||'Add skills here','',
  'EXPERIENCE HIGHLIGHTS',...(p.bullets.length?p.bullets.map(b=>`- ${b}`):['- Add true results with numbers where you have them.','- Add tools, team size, customers helped, and outcomes.']),'',
  'Note: check every line is true before sending.'].join('\n');
}
export interface BoardMatch { name:string; url:string; why:string; query:string; group:string; score:number }
export function boardMatches(role:string, skills:string[]):BoardMatch[]{
  const r=(role||'customer support').trim(); const s=skills.slice(0,3).join(' ');
  const boards=[
   ['Wellfound','wellfound.com/jobs','Small startups hiring directly','Startups'],
   ['Upwork','upwork.com/freelance-jobs','Freelance gigs — apply inside Upwork with Connects','Freelance'],
   ['Y Combinator Jobs','ycombinator.com/jobs','YC startups, small teams','Startups'],
   ['LinkedIn Jobs','linkedin.com/jobs','Big board + recruiter visibility','Big boards'],
   ['Remote OK','remoteok.com','Remote roles with salary tags','Remote'],
   ['We Work Remotely','weworkremotely.com','Remote support/tech/marketing','Remote'],
   ['Himalayas','himalayas.app/jobs','Country filter for Nigeria eligibility','Remote'],
   ['Jobicy','jobicy.com','Remote support and HR','Remote'],
   ['Greenhouse career pages','boards.greenhouse.io','Apply direct on company career page','Career pages'],
   ['Lever career pages','jobs.lever.co','Apply direct, many small companies','Career pages'],
   ['Ashby career pages','jobs.ashbyhq.com','Startup career pages','Career pages'],
   ['Workable career pages','apply.workable.com','Small/medium company career pages','Career pages'],
   ['Contra','contra.com','Commission-free freelance','Freelance'],
   ['RemoteWork.ng','remotework.ng','Screened open to Nigeria','Africa'],
   ['Jobberman','jobberman.com','Nigerian employers','Nigeria'],
  ] as const;
  return boards.map(([name,domain,why,group],i)=>({name,url:`https://${domain}`,why,group,score:100-i*2,query:`site:${domain} "${r}" ${s} remote (worldwide OR anywhere OR Africa OR EMEA OR Nigeria) ${new Date().toLocaleString('en-GB',{month:'long',year:'numeric'})}`}));
}
export function annotationMatches(skills:string[]){
  const lower=skills.join(' ').toLowerCase();
  return ANNOTATION_SITES.filter(a=>a.status!=='closed-nigeria').map(a=>{
    let score=a.nigeria==='yes'?30:a.nigeria==='check'?15:0;
    if(a.status==='open')score+=25; if(a.status==='new-growing')score+=18;
    if(/writing|support|hr|training|annotation/.test(lower)&&/writer|expert|support|language|generalist/i.test(a.bestFor))score+=15;
    return {...a,score};
  }).sort((a,b)=>b.score-a.score);
}
export function applicationPack(p:ResumeProfile, role:string, company:string, jobText:string){
  const skills=p.skills.filter(s=>jobText.toLowerCase().includes(s));
  const use=(skills.length?skills:p.skills).slice(0,5);
  return {
   cover:`Hello ${cleanInline(company)||'team'},\n\nI am applying for the ${cleanInline(role)||'role'}. ${p.years?`I bring ${p.years} of experience. `:''}My strongest match is ${use.join(', ')||'relevant hands-on experience'}.\n\n${p.bullets[0]?`One example: ${p.bullets[0]}\n\n`:''}I work remotely, communicate clearly, and can start after we agree terms. My profile/resume is attached${p.links[0]?` and here: ${p.links[0]}`:''}.\n\nThank you for considering me.\n${p.name||''}`,
   answers:[
    ['Why you?',`My experience in ${use.join(', ')||'this work'} matches what you asked for. I focus on clear communication and measurable results.`],
    ['Availability','State your true hours and timezone here before approving.'],
    ['Salary / rate','State your true rate here. Never accept a fee to apply.'],
    ['Work sample / profile',p.links.join(' ')||'Add your Upwork/LinkedIn/portfolio link.'],
   ] as [string,string][],
   checklist:['Check location says Worldwide / Africa / EMEA / Nigeria','Check pay and hours','Paste only true facts','Apply on the official page','For Upwork, apply inside Upwork — never dodge Connects off-platform','Mark Applied in tracker after you submit'],
  };
}
export interface PitchInput { business:string; website:string; audience:string; problem:string; solution:string; proof:string; price:string; nextStep:string; client:string }
export function pitchSlides(i:PitchInput){
  const b=cleanInline(i.business)||'Our business';
  return [
   {title:b,body:cleanInline(i.solution)||'What we do, in one plain sentence.'},
   {title:`For ${cleanInline(i.client)||cleanInline(i.audience)||'you'}`,body:cleanInline(i.problem)||'The problem you face, in your words.'},
   {title:'How it works',body:'1. We learn your goal. 2. We do the work. 3. You approve before anything goes out.'},
   {title:'Why us',body:cleanInline(i.proof)||'Add real proof only — customers, results, experience. Never invent numbers.'},
   {title:'Price',body:cleanInline(i.price)||'You set the price here.'},
   {title:'Next step',body:cleanInline(i.nextStep)||'Reply yes and we start this week.'},
   {title:'Contact',body:cleanInline(i.website)||'Add your website / email / WhatsApp.'},
  ];
}
export function pitchHtml(i:PitchInput){
  const esc=(s:string)=>s.replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]!));
  return `<!doctype html><meta charset=utf-8><title>Pitch deck</title><style>body{font-family:system-ui;margin:0;background:#071521;color:#e6f4f1}section{min-height:92vh;padding:9vh 10vw;border-bottom:4px solid #2dd4bf;display:flex;flex-direction:column;justify-content:center}h1{font-size:46px;margin:0 0 18px}p{font-size:23px;line-height:1.6;white-space:pre-line}@media print{section{min-height:auto;page-break-after:always}}</style>`+pitchSlides(i).map(s=>`<section><h1>${esc(s.title)}</h1><p>${esc(s.body)}</p></section>`).join('');
}
export const portalCount=JOB_PORTALS.length;
