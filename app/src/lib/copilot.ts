export interface CopilotAction{label:string;href:string;needsApproval:boolean}
export interface CopilotReply{text:string;actions:CopilotAction[];intent:string}
export const FEATURE_IDEAS=[
 {rank:1,name:'Hot leads today + approve queue',value:'Money fastest: work only intent+recent leads',status:'Live in Revenue'},
 {rank:2,name:'Send from your own email (approve each)',value:'Reach leads from your own mailbox',status:'Needs setup'},
 {rank:3,name:'Daily auto-runs + email alerts',value:'New leads while you sleep',status:'Needs setup'},
 {rank:4,name:'Social posting (approve each)',value:'Free distribution LinkedIn/X/Bluesky',status:'Needs setup'},
 {rank:5,name:'Payment checkout + affiliates',value:'Turn replies into paid sales',status:'Live: paste your links'},
 {rank:6,name:'Smarter AI brain',value:'Smarter drafts and plans',status:'Needs setup'},
 {rank:7,name:'Customer list connection',value:'HubSpot/Pipedrive without files',status:'Planned'},
 {rank:8,name:'Meeting booking + reminders',value:'Calls that actually happen',status:'Planned'},
 {rank:9,name:'Team roles + shared inbox',value:'Delegate outreach safely',status:'Partial: invites live'},
 {rank:10,name:'Custom domain + billing',value:'Charge users, look professional',status:'Setup: buy domain'},
];
export function copilotReply(input:string,businessName='your business'):CopilotReply{
 const q=input.toLowerCase();
 // Display casing only: Bestieconnect / estieConnect -> BestieConnect.
 businessName=String(businessName||'your business')
   .replace(/\b[be]stieconnect\b/gi,'BestieConnect')
   .replace(/\bAi\b/g,'AI').replace(/\bSaa s\b/g,'SaaS').replace(/\bHr\b/g,'HR');
 if(/grant|funding|investor|accelerator/.test(q))return{intent:'opportunities',text:`For ${businessName}: check Grants and Investors and more (all countries), track fits, watch closing-soon deadlines. I never apply for you.`,actions:[{label:'Open Grants',href:'/grants',needsApproval:false},{label:'Open Investors and more',href:'/opportunities',needsApproval:false}]};
 if(/analyse|analyze|website|seo|ai standing|visibility/.test(q))return{intent:'analyser',text:'Tap Check my website now. Your website address is filled in if you saved one, then press Check my website for a score and clear fixes. No ranking guarantees.',actions:[{label:'Check my website now',href:'/analyser',needsApproval:false}]};
 if(/outreach|email|message|dm|draft|ad\b|post/.test(q))return{intent:'draft',text:'Draft from proof only, approve before copy/send/post. Nothing auto-sends.',actions:[{label:'Messages to approve',href:'/outreach',needsApproval:true},{label:'Free Ads Finder',href:'/revenue',needsApproval:true}]};
 if(/pipeline|deal|forecast|follow.?up|next step/.test(q))return{intent:'pipeline',text:'Sales pipeline: set value and next step, clear overdue first.',actions:[{label:'Open sales pipeline',href:'/pipeline',needsApproval:false}]};
 if(/revenue|500|sales|money|price|offer/.test(q))return{intent:'revenue',text:'Revenue math: $500/day = 10×$50 or 2×$250 or 1×$500. Higher price + hot leads + checkout link wins. No sales guarantee.',actions:[{label:'Revenue plan',href:'/revenue',needsApproval:false}]};
 if(/score|why.*lead|explain/.test(q))return{intent:'explain',text:'Score mixes fit, intent, problem, freshness and place. Open Proof on any lead to see why.',actions:[{label:'Open Leads',href:'/leads',needsApproval:false}]};
 if(/search|find|users|customers|leads|competitor|g2|university|college/.test(q))return{intent:'search',text:`Tap Find customers now and the search starts straight away using your ${businessName} profile. Results land in Leads, Hot first.`,actions:[{label:'Find customers now (search starts)',href:'/searches?goal=Customers%20who%20may%20buy%20now&mode=customers&autorun=1',needsApproval:false},{label:'Choose a different search',href:'/searches',needsApproval:false}]};
 if(/feature|idea|add|improve/.test(q))return{intent:'features',text:'Ranked feature ideas are below, by user value. Tell me which to build next.',actions:[]};
 return{intent:'help',text:'Ask me: find customers, grants, check my website, draft a message, sales next steps, revenue plan. I invent nothing and never send without your approval.',actions:[{label:'Find customers now (search starts)',href:'/searches?goal=Customers%20who%20may%20buy%20now&mode=customers&autorun=1',needsApproval:false},{label:'Growth targets',href:'/growth',needsApproval:false}]};
}
