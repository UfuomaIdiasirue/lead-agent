
export const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
export function waLink(phone:string,msg:string){const d=phone.replace(/\D/g,"");return d?`https://wa.me/${d}?text=${encodeURIComponent(msg)}`:""}
export const WA_TEMPLATES=[
 {id:"intro",name:"Introduction",text:"Hello {name}, I saw {evidence}. I help {audience} with {offer}. Would a short chat help? Reply STOP to opt out."},
 {id:"follow",name:"Follow-up",text:"Hello {name}, following up on {offer}. I can share a short example if useful. Reply STOP to opt out."},
 {id:"booking",name:"Booking",text:"Hello {name}, here is my booking link: {booking}. Pick a time that suits you. Reply STOP to opt out."}];
export function fillTemplate(t:string,v:Record<string,string>){return t.replace(/\{(\w+)\}/g,(_,k)=>{const val=(v[k]||'').trim();if(k==='name'&&(!val||/^(you|there)$/i.test(val)))return 'there';return val?val.replace(/bestieconnect/gi,'BestieConnect'):`[${k}]`}).replace(/\.{2,}(?!\.)/g,'.')}
export function landingHtml(o:{headline:string;sub:string;offer:string;cta:string;ctaUrl:string;magnet:string}){return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.headline)}</title><meta name="description" content="${esc(o.sub)}"></head><body style="font-family:system-ui;max-width:760px;margin:40px auto;padding:24px;line-height:1.6"><h1>${esc(o.headline)}</h1><p>${esc(o.sub)}</p><h2>What you get</h2><p>${esc(o.offer)}</p><h2>Free lead magnet</h2><p>${esc(o.magnet)}</p><p><a href="${esc(o.ctaUrl)}" style="display:inline-block;background:#0f766e;color:#fff;padding:14px 22px;border-radius:10px;text-decoration:none;font-weight:700">${esc(o.cta)}</a></p><p><small>Only true claims. Add your privacy/contact details before publishing.</small></p></body></html>`}
export function invoiceTotals(items:{qty:number;price:number}[],taxPct:number){const sub=items.reduce((a,i)=>a+(i.qty||0)*(i.price||0),0);const tax=sub*(taxPct||0)/100;return{sub,tax,total:sub+tax}}
export const READINESS=[
 {id:"crm",name:"CRM connection (HubSpot / Pipedrive)",status:"Setup needed",secrets:["HUBSPOT_PRIVATE_APP_TOKEN","PIPEDRIVE_API_TOKEN","CRM_WEBHOOK_SECRET"],notes:"Export works today. Live connection needs one-time setup in Settings, Advanced setup."},
 {id:"inbox",name:"Shared inbox",status:"Setup needed",secrets:["SMTP_USER","SMTP_PASS"],notes:"Needs your email connected first. You still approve every send."},
 {id:"telegram",name:"Telegram finder",status:"Setup needed",secrets:["TELEGRAM_BOT_TOKEN"],notes:"Only people who start your bot first. No private groups, ever."},
 {id:"agency",name:"Agency mode (many clients)",status:"Live (workspaces)",secrets:[],notes:"One workspace per client. Switch in the menu and export client reports."},
 {id:"extension",name:"Chrome extension",status:"Coming soon",secrets:[],notes:"Save a page you are viewing as proof for a lead. Store publishing needs review."},
 {id:"mcp",name:"Lead Agent for AI tools",status:"Coming soon",secrets:["LEAD_AGENT_API_KEY"],notes:"Let other AI tools use your Lead Agent search, with your permission."},
 {id:"autoruns",name:"Daily auto-runs + email alerts",status:"Setup needed",secrets:["CRON_SECRET","RESEND_API_KEY"],notes:"Reminders show here today. Daily auto-runs and email alerts need setup."}];
