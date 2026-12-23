export interface CopilotAction{label:string;href:string;needsApproval:boolean}
export interface CopilotReply{text:string;actions:CopilotAction[];intent:string}
export const FEATURE_IDEAS=[
 {rank:1,name:'Hot leads today + approve queue',value:'Money fastest: work only intent+recent leads',status:'Live in Revenue'},
 {rank:2,name:'Titan email send (approve each)',value:'Reach leads from your own mailbox',status:'Setup: deploy + secrets'},
 {rank:3,name:'Daily auto-runs + email alerts',value:'New leads while you sleep',status:'Setup: cron secret'},
 {rank:4,name:'Social posting (approve each)',value:'Free distribution LinkedIn/X/Bluesky',status:'Setup: OAuth per platform'},
 {rank:5,name:'Payment checkout + affiliates',value:'Turn replies into paid sales',status:'Live: paste your links'},
 {rank:6,name:'LLM brain upgrade',value:'Smarter drafts/plans via your API key',status:'Setup: provider secret'},
 {rank:7,name:'CRM two-way sync',value:'HubSpot/Pipedrive without CSV',status:'Planned'},
 {rank:8,name:'Meeting booking + reminders',value:'Calls that actually happen',status:'Planned'},
 {rank:9,name:'Team roles + shared inbox',value:'Delegate outreach safely',status:'Partial: invites live'},
 {rank:10,name:'Custom domain + billing',value:'Charge users, look professional',status:'Setup: buy domain'},
];
export function copilotReply(input:string,businessName='your business'):CopilotReply{
 const q=input.toLowerCase();
 if(/grant|funding|investor|accelerator/.test(q))return{intent:'opportunities',text:`For ${businessName}: check Grant Radar and Opportunity Radar (all countries), track fits, watch closing-soon deadlines. I never apply for you.`,actions:[{label:'Open Grant Radar',href:'/grants',needsApproval:false},{label:'Open Opportunity Radar',href:'/opportunities',needsApproval:false}]};
 if(/analyse|analyze|website|seo|ai standing|visibility/.test(q))return{intent:'analyser',text:'Paste your URL in Website analyser for score, AI-standings action plan, llms.txt/FAQ snippets. No ranking guarantees.',actions:[{label:'Analyse website',href:'/analyser',needsApproval:false}]};
 if(/outreach|email|message|dm|draft|ad\b|post/.test(q))return{intent:'draft',text:'Draft from lead evidence only, approve before copy/send/post. Nothing auto-sends.',actions:[{label:'Outreach drafts',href:'/outreach',needsApproval:true},{label:'Free Ads Finder',href:'/revenue',needsApproval:true}]};
 if(/pipeline|deal|forecast|follow.?up|next step/.test(q))return{intent:'pipeline',text:'Pipeline: set value/probability/next step, clear overdue first, weighted forecast shows real money path.',actions:[{label:'Open Pipeline',href:'/pipeline',needsApproval:false}]};
 if(/revenue|500|sales|money|price|offer/.test(q))return{intent:'revenue',text:'Revenue math: $500/day = 10×$50 or 2×$250 or 1×$500. Higher price + hot leads + checkout link wins. No sales guarantee.',actions:[{label:'Revenue plan',href:'/revenue',needsApproval:false}]};
 if(/score|why.*lead|explain/.test(q))return{intent:'explain',text:'Lead score = relevance 25 + intent 25 + problem 15 + recency 15 + geography 10 + authority 5 + purchasing 5. Open Evidence on any lead to see reasons.',actions:[{label:'Open Leads',href:'/leads',needsApproval:false}]};
 if(/search|find|users|customers|leads|competitor|g2|university|college/.test(q))return{intent:'search',text:`Create a search in plain words: who + problem + where. Example: "developers in USA asking for MCP agent security tools". Suggested searches use your ${businessName} profile.`,actions:[{label:'Create search',href:'/searches',needsApproval:false}]};
 if(/feature|idea|add|improve/.test(q))return{intent:'features',text:'Ranked feature ideas are below, by user value. Tell me which to build next.',actions:[]};
 return{intent:'help',text:'Ask me: find customers, grants, analyse my website, draft outreach, pipeline next steps, revenue plan, explain a lead score. I use your saved business/leads only — no invented facts, approve before any send/post.',actions:[{label:'Searches',href:'/searches',needsApproval:false},{label:'Growth',href:'/growth',needsApproval:false}]};
}
