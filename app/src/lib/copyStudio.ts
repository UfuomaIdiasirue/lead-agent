/** Copywriting + social studio: honest drafts from user's own facts only. */
export interface CopyInput { business: string; offer: string; audience: string; pain: string; proof?: string; website?: string }
export interface CopyPack { hooks: string[]; captions: string[]; headlines: string[]; ctas: string[]; hashtags: string[] }
const clean=(s:string)=>s.trim().replace(/\s+/g,' ');
export function buildCopyPack(i:CopyInput):CopyPack{
  const b=clean(i.business)||'Our business', o=clean(i.offer)||'what we offer', a=clean(i.audience)||'busy people', p=clean(i.pain)||'wasting time', proof=clean(i.proof??''), web=clean(i.website??'');
  const proofLine=proof?` ${proof}.`:'';
  return {
    hooks:[`${a}: still ${p}?`,`Stop ${p}. Start getting results with ${b}.`,`Nobody talks about this: ${p} is costing you customers.`,`I built ${b} for ${a} who are tired of ${p}.`,`3 signs ${p} is hurting your growth (and what to do).`],
    captions:[`${a}, if ${p} sounds familiar, ${b} helps with ${o}.${proofLine} ${web?`See it: ${web}`:'Reply and I will show you.'}`,`We made ${o} simple for ${a}. No long setup, no confusion.${proofLine} Want a look?`,`Your customers are online today. ${b} helps you reach them with ${o} — while you focus on running your business.`],
    headlines:[`${b}: ${o} for ${a}`,`End ${p} — try ${b}`,`${o}, made simple`],
    ctas:['Reply YES and I will send details.','Tap the link and try it free today.','Send us a message — we reply fast.','Book a quick look this week.'],
    hashtags:['#SmallBusiness','#Marketing','#Sales','#NigeriaBusiness','#GrowYourBusiness'],
  };
}
