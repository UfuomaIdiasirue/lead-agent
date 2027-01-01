import { cleanInline } from './markdown';
import { ANNOTATION_SITES, JOB_PORTALS } from './jobsPortals';

export const SKILL_WORDS = ['customer support','zendesk','freshdesk','intercom','wordpress','woocommerce','shopify','hr','recruitment','onboarding','sales','marketing','content writing','data annotation','ai training','javascript','typescript','react','python','sql','excel','project management','virtual assistant','community','social media','design','figma','accounting','operations','training','quality assurance','live chat','email support','phone support','crm','hubspot','salesforce'];
export interface ResumeProfile { name:string; email:string; phone:string; links:string[]; skills:string[]; years:string; headline:string; summary:string; bullets:string[] }
export function parseResume(text:string):ResumeProfile{
  const t=(text||'').replace(/\r/g,''); const lines=t.split('\n').map(s=>s.trim()).filter(Boolean);
  const lower=t.toLowerCase();
  const email=t.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0]??'';
  const noLinks=t.replace(/https?:\/\/[^\s)]+/g,' ').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g,' ');
  const phone=(noLinks.match(/(?<![\w~+])(?:\+\d{1,3}[\s-]?)?(?:\(?\d{3,4}\)?[\s-]){2}\d{3,4}(?![\w-])|(?<![\w~])\+\d{10,15}(?![\w])|(?<![\w~])0\d{10}(?![\w])/)?.[0]??'').trim();
  const links=[...new Set(t.match(/https?:\/\/[^\s)]+/g)??[])].slice(0,5);
  const skills=SKILL_WORDS.filter(s=>lower.includes(s));
  const years=t.match(/(\d+)\+?\s*(years?|yrs?)/i)?.[0]??'';
  const name=lines.find(l=>l.length>2&&l.length<60&&!/@|http|resume|cv/i.test(l))??'';
  const headline=lines.find(l=>/support|manager|specialist|engineer|writer|assistant|recruit|sales|marketer|annotat/i.test(l)&&l.length<120)??'';
  const bulletLines=lines.filter(l=>/^[-•*]/.test(l)||/\b(increased|reduced|improved|managed|led|built|resolved|trained|supported|wrote|created|handled|helped|worked|served|taught|reported|published|designed|developed|coordinated|recruited|hired|supervised)\b/i.test(l));
  const historyLines=lines.filter(l=>l.length>12&&!/[@]|https?:\/\//i.test(l)&&(/(19|20)\d{2}/.test(l)||/\b(founder|ceo|manager|specialist|engineer|writer|assistant|recruit|sales|marketer|annotat|journalist|tutor|officer|lead|director|consultant|support|hr)\b/i.test(l)));
  const bullets=[...new Set([...bulletLines,...historyLines])].map(l=>cleanInline(l.replace(/^[-•*]\s*/,''))).filter(l=>l.length>12).slice(0,8);
  const summary=lines.filter(l=>l.length>60&&!/@|https?:\/\//i.test(l)).map(l=>cleanInline(l.replace(/https?:\/\/[^\s)]+/g,'').replace(/\s+/g,' '))).slice(0,2).join(' ');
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
export interface BoardMatch { name:string; url:string; why:string; query:string; group:string; score:number; reasons:string[] }
/** Same board under spelling variants counts once ("LinkedIn Jobs" = "LinkedIn"). */
export function normalizeBoardName(name:string):string{
  return name.toLowerCase().replace(/\b(jobs?|careers?|boards?|portal|search|pages?|company)\b/g,' ').replace(/[^a-z0-9]+/g,' ').trim();
}
export function dedupeBoards<T extends {name:string}>(items:T[], alreadyShown:string[]=[]):T[]{
  const seen=new Set(alreadyShown.map(normalizeBoardName));
  return items.filter(item=>{const key=normalizeBoardName(item.name);if(seen.has(key))return false;seen.add(key);return true;});
}
/** Closed means closed: no Register/Apply or Track as if it were open. */
export function isClosedJob(job:{status?:string;deadline?:string|null;entry?:string;warning?:string},today=new Date()):boolean{
  const status=(job.status??'').toLowerCase();
  if(/closed|expired|filled/.test(status))return true;
  if(job.deadline){const d=new Date(job.deadline);if(!Number.isNaN(d.getTime())&&d<today)return true;}
  return /\bclosed in\b|\bno longer (open|accepting|operating)\b|\bended operations\b/i.test(`${job.entry??''} ${job.warning??''}`);
}
const words=(s:string)=>new Set(s.toLowerCase().match(/[a-z][a-z+.#-]{2,}/g)??[]);
export function boardMatches(role:string, skills:string[]):BoardMatch[]{
  const r=(role||'customer support').trim(); const s=skills.slice(0,3).join(' ');
  // nigeria: yes/check from the board's own filters; tags: work it is known for.
  const boards=[
   ['Wellfound','wellfound.com/jobs','Small startups hiring directly','Startups','check','startup founder engineer product design marketing sales operations'],
   ['Upwork','upwork.com/freelance-jobs','Freelance gigs — apply inside Upwork with Connects','Freelance','yes','freelance writing design marketing support development virtual assistant'],
   ['Y Combinator Jobs','ycombinator.com/jobs','YC startups, small teams','Startups','check','startup engineer product design founder operations'],
   ['LinkedIn Jobs','linkedin.com/jobs','Big board + recruiter visibility','Big boards','check','support marketing sales hr recruitment operations management'],
   ['Remote OK','remoteok.com','Remote roles with salary tags','Remote','check','remote engineer design marketing support writing'],
   ['We Work Remotely','weworkremotely.com','Remote support/tech/marketing','Remote','check','remote support marketing programming design writing'],
   ['Himalayas','himalayas.app/jobs','Country filter for Nigeria eligibility','Remote','yes','remote support marketing operations design engineering'],
   ['Jobicy','jobicy.com','Remote support and HR','Remote','check','remote support hr marketing writing operations'],
   ['Greenhouse career pages','boards.greenhouse.io','Apply direct on company career page','Career pages','check','support operations marketing engineering hr sales'],
   ['Lever career pages','jobs.lever.co','Apply direct, many small companies','Career pages','check','support operations marketing engineering hr sales'],
   ['Ashby career pages','jobs.ashbyhq.com','Startup career pages','Career pages','check','startup engineering product support operations'],
   ['Workable career pages','apply.workable.com','Small/medium company career pages','Career pages','check','support hr operations sales marketing'],
   ['Contra','contra.com','Commission-free freelance','Freelance','check','freelance design writing marketing development'],
   ['RemoteWork.ng','remotework.ng','Screened open to Nigeria','Africa','yes','remote support marketing operations writing design'],
   ['Jobberman','jobberman.com','Nigerian employers','Nigeria','yes','nigeria hr sales support operations accounting marketing'],
  ] as const;
  const roleWords=words(r); const skillWords=words(skills.join(' '));
  return boards.map(([name,domain,why,group,nigeria,tags])=>{
    // Score from actual match factors, never from list position.
    const tagWords=words(`${tags} ${why} ${group}`);
    const roleHits=[...roleWords].filter(w=>tagWords.has(w));
    const skillHits=[...skillWords].filter(w=>tagWords.has(w));
    const reasons:string[]=[];
    let score=30;
    if(nigeria==='yes'){score+=25;reasons.push('Open to Nigeria or has a Nigeria filter');}
    else{score+=10;reasons.push('Check each listing for Nigeria eligibility');}
    if(/remote|africa|nigeria/i.test(group)){score+=15;reasons.push('Remote or Nigeria-focused board');}
    if(/career pages/i.test(group)){score+=12;reasons.push('Apply direct on the company page');}
    if(roleHits.length){score+=Math.min(18,roleHits.length*9);reasons.push(`Known for ${roleHits.join(', ')} roles`);}
    if(skillHits.length){score+=Math.min(12,skillHits.length*6);reasons.push(`Matches your skills: ${skillHits.join(', ')}`);}
    return {name,url:`https://${domain}`,why,group,reasons,score:Math.max(5,Math.min(98,score)),query:`site:${domain} "${r}" ${s} remote (worldwide OR anywhere OR Africa OR EMEA OR Nigeria) ${new Date().toLocaleString('en-GB',{month:'long',year:'numeric'})}`};
  }).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name));
}
export function annotationMatches(skills:string[]){
  const skillWords=words(skills.join(' '));
  return ANNOTATION_SITES.filter(a=>!isClosedJob(a)).map(a=>{
    const reasons:string[]=[];let score=10;
    if(a.nigeria==='yes'){score+=30;reasons.push('Nigeria accepted');}
    else if(a.nigeria==='check'){score+=15;reasons.push('Nigeria eligibility to check');}
    if(a.status==='open'){score+=25;reasons.push('Open now');}
    else if(a.status==='new-growing'){score+=18;reasons.push('New and growing');}
    else if(a.status==='watch'){score+=5;reasons.push('Watch only — not open yet');}
    const hits=[...skillWords].filter(w=>words(`${a.bestFor} ${a.entry}`).has(w));
    if(hits.length){score+=Math.min(20,hits.length*7);reasons.push(`Matches your skills: ${hits.join(', ')}`);}
    if(/writing|support|hr|training|annotation/.test(skills.join(' ').toLowerCase())&&/writer|expert|support|language|generalist/i.test(a.bestFor)){score+=10;reasons.push('Fits writing/support/language work');}
    if(a.pay&&a.pay!=='—'){score+=5;reasons.push('Pay is stated');}
    return {...a,score:Math.min(98,score),reasons};
  }).sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name));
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
