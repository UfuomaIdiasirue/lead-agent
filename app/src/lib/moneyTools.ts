import { cleanInline } from './markdown';
export interface DeckInput{client:string;problem:string;solution:string;price:string;proof:string;nextStep:string}
export function proposalDeck(i:DeckInput){const c=(cleanInline(i.client)&&!/^(you|there)$/i.test(cleanInline(i.client)))?cleanInline(i.client):'your client';return [
 {title:`Proposal for ${c}`,body:'Prepared with Lead Agent. Only true claims — edit before sending.'},
 {title:'The problem',body:cleanInline(i.problem)||'Describe the problem in their words.'},
 {title:'Our solution',body:cleanInline(i.solution)||'What you will do, plainly.'},
 {title:'Proof',body:cleanInline(i.proof)||'Add real proof only. Never invent numbers or testimonials.'},
 {title:'Price',body:cleanInline(i.price)||'You set the price.'},
 {title:'Next step',body:cleanInline(i.nextStep)||'Reply yes and we start.'}]}
export function deckHtml(i:DeckInput){const esc=(s:string)=>s.replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]!));
 return `<!doctype html><meta charset=utf-8><title>Proposal</title><style>body{font-family:system-ui;margin:0;background:#071521;color:#e6f4f1}section{min-height:90vh;padding:8vh 10vw;border-bottom:4px solid #2dd4bf}h1{font-size:44px}p{font-size:22px;line-height:1.6}</style>`+proposalDeck(i).map(s=>`<section><h1>${esc(s.title)}</h1><p>${esc(s.body)}</p></section>`).join('')}
export interface Quote{id:string;client:string;amount:number;currency:string;link:string;status:'sent'|'viewed'|'paid'|'overdue';due:string}
export const quoteTotals=(q:Quote[])=>({sent:q.filter(x=>x.status!=='paid').reduce((a,x)=>a+x.amount,0),paid:q.filter(x=>x.status==='paid').reduce((a,x)=>a+x.amount,0),overdue:q.filter(x=>x.status==='overdue').length});
export function referralLink(base:string,code:string){try{const u=new URL(base);u.searchParams.set('ref',code.trim().toLowerCase().replace(/[^a-z0-9-]/g,''));return u.toString()}catch{return ''}}
export const commission=(sales:number,rate:number)=>Math.round(sales*rate)/100;
export function webinarPlan(topic:string,audience:string){return [`Pick date 7-14 days out; title: ${cleanInline(topic)||'Your topic'} for ${cleanInline(audience)||'your audience'}`,'Landing page + registration form (Tools builder)','Invite: leads, social calendar, partners, communities','Reminder day before + 1 hour before','Live: teach 30 min, offer 10 min, questions 10 min','Follow-up same day: replay + offer + deadline you set','Record signups, attendees, sales in Revenue']}
export interface Tender{id:string;title:string;deadline:string;link:string}
export function tenderAlerts(t:Tender[],now=new Date()){return t.map(x=>({...x,days:Math.ceil((new Date(x.deadline).getTime()-now.getTime())/86400000)})).filter(x=>x.days>=-1).sort((a,b)=>a.days-b.days)}
export function winBackMessage(name:string,offer:string){const n=cleanInline(name);const greet=n&&!/^(you|there)$/i.test(n)?`Hi ${n},`:'Hi there,';const o=cleanInline(offer).replace(/\.+$/,'');return `${greet} we miss you. ${o?`${o}.`:'Here is a reason to come back.'} Reply if you want details. Reply STOP to opt out.`}
export interface TeamScore{name:string;leads:number;meetings:number;sales:number;revenue:number}
export const leaderboard=(t:TeamScore[])=>[...t].map(x=>({...x,points:x.leads+x.meetings*5+x.sales*20})).sort((a,b)=>b.points-a.points);
export const FINDER_MODES=[
 {mode:'podcasts',label:'Podcast guest finder',goal:'podcasts looking for guests interview',approach:'Pitch one clear topic, your proof, and 3 questions the host can ask. Use public contact page only.'},
 {mode:'creators',label:'Influencer / creator finder',goal:'creators looking for brand partnerships sponsorship',approach:'Offer product, affiliate commission or paid post you set. Ask audience size proof. Never fake followers.'},
 {mode:'local',label:'Local business finder',goal:'local businesses near me looking for customers',approach:'Visit/call public number, show one quick win, leave one-page offer.'},
 {mode:'events',label:'Webinar / event finder',goal:'webinars events conferences looking for speakers sponsors',approach:'Apply to speak/sponsor via public page; bring audience and clear topic.'}];
