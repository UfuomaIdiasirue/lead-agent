import {cleanInline} from './markdown';
export const TREND_PLATFORMS=[{id:'tiktok',label:'TikTok',site:'tiktok.com'},{id:'instagram',label:'Instagram Reels',site:'instagram.com'},{id:'youtube',label:'YouTube Shorts',site:'youtube.com'},{id:'x',label:'X',site:'x.com'},{id:'linkedin',label:'LinkedIn',site:'linkedin.com'}];
export function trendQueries(topic:string,platforms:string[]){const t=cleanInline(topic)||'your topic';const ps=TREND_PLATFORMS.filter(p=>platforms.includes(p.id));return (ps.length?ps:TREND_PLATFORMS).flatMap(p=>[`site:${p.site} ${t} trending today`,`site:${p.site} ${t} viral video sound`,`${p.label} trending topics ${t} this week`])}
export function trendContentIdeas(trend:string,offer:string){const t=cleanInline(trend)||'this trend';const o=cleanInline(offer)||'your offer';return[
 `Hook video: “Everyone is talking about ${t}. Here is what it means for you.” End with ${o}.`,
 `Quote post: one honest line about ${t}, then ask a question.`,
 `Before/after: show the old way vs new way using ${t}.`,
 `Myth vs fact carousel about ${t} (5 slides, save-worthy).`,
 `Reply to a trending comment with a helpful video, no spam.`,
 `Live/Q&A: answer questions about ${t} for 20 minutes.`]}
export interface Credit{name:string;category:string;value:string;eligibility:string;deadline:string;link:string;status:string}
export const CREDITS:Credit[]=[
 {name:'Exa for Open Source',category:'AI / Search',value:'$50 to $10,000/month Exa credits + up to $1,000/month cash for select projects',eligibility:'Individual maintainers/developers of a public GitHub repo with OSI-approved licence; no minimum stars; countries not restricted on official page — verify',deadline:'Rolling',link:'https://exa.ai/oss',status:'Open — checked 24 Dec 2026'},
 {name:'Exa for Startups',category:'AI / Search',value:'$2,500 credits on approval + 1:1 reload match up to $5,000',eligibility:'Companies pre-seed to Series A building with AI, new to Exa paid plans; students $100, educators/researchers up to $1,000',deadline:'Rolling',link:'https://exa.ai/startups',status:'Open — checked 24 Dec 2026'},
 {name:'AWS Activate Founders',category:'Cloud',value:'$1,000 to $5,000 credits',eligibility:'Self-funded, pre-Series B, founded last 10 years',deadline:'Rolling',link:'https://aws.amazon.com/startups/credits',status:'Open — checked Dec 2026'},
 {name:'Google for Startups Cloud',category:'Cloud / AI',value:'Up to $2,000 start tier; up to $350,000 AI scale tier',eligibility:'Start tier early; scale tier needs pre-seed/seed/Series A',deadline:'Rolling',link:'https://cloud.google.com/startup',status:'Open — checked Dec 2026'},
 {name:'Microsoft for Startups',category:'Cloud / AI',value:'Up to $150,000 Azure credits in steps',eligibility:'Software startup, business verification unlocks more',deadline:'Rolling',link:'https://www.microsoft.com/en-us/startups',status:'Open — checked Dec 2026'},
 {name:'Cloudflare for Startups',category:'Cloud',value:'$10,000 / $100,000 / $350,000 tiers',eligibility:'Entry tier no minimum funding; live website',deadline:'Rolling, credits 1 year',link:'https://www.cloudflare.com/startups/',status:'Open — checked Dec 2026'},
 {name:'ElevenLabs Startup Grants',category:'AI / Music / Voice',value:'33M characters over 12 months',eligibility:'Under 25 employees, business email, monetisation plan',deadline:'Rolling, decision about 1 week',link:'https://elevenlabs.io/startup-grants',status:'Open — checked Dec 2026'},
 {name:'Deepgram Startup Program',category:'AI / Voice',value:'Up to $100,000 voice credits',eligibility:'Startup building voice AI',deadline:'Rolling',link:'https://deepgram.com/startup-program',status:'Open — checked Dec 2026'},
 {name:'NVIDIA Inception',category:'AI',value:'Partner credits and discounts via portal',eligibility:'AI startup, direct application',deadline:'Rolling',link:'https://www.nvidia.com/en-us/startups/',status:'Open — checked Dec 2026'},
 {name:'Anthropic Claude for Startups',category:'AI',value:'Up to $100,000 API credits via partner VC',eligibility:'Public cohort full Dec 2026; partner VC route',deadline:'Closed to direct applicants for now',link:'https://www.anthropic.com/startups',status:'Waitlist / VC only — checked Dec 2026'},
 {name:'OpenAI for Startups',category:'AI',value:'API credits, amount not published',eligibility:'Partner VC referral code needed',deadline:'Rolling via VC',link:'https://openai.com/startups/',status:'VC only — checked Dec 2026'},
 {name:'DigitalOcean Hatch',category:'Cloud',value:'Credits paused for new applicants',eligibility:'Paused until early 2027 per Dec 2026 guides',deadline:'Paused',link:'https://www.digitalocean.com/hatch',status:'Paused — verify before applying'}];
export const creditCategories=()=>[...new Set(CREDITS.map(c=>c.category))];
