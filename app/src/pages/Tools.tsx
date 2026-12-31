
import {useEffect,useMemo,useState} from "react";
import {useAuth} from "../context/AuthContext";
import {useWorkspace} from "../context/WorkspaceContext";
import {requireSupabase} from "../lib/supabase";
import {countryFormat,currencyForCountry,displayName,formatDateForCountry,plural} from "../lib/format";
import { cleanInline } from '../lib/markdown';
import {Card,Field,Button} from "../components/ui";
import {WA_TEMPLATES,fillTemplate,waLink,landingHtml,invoiceTotals,READINESS} from "../lib/tools";
const SYMBOLS:Record<string,string>={NGN:'₦',USD:'$',GBP:'£',EUR:'€',GHS:'GH₵',KES:'KSh',ZAR:'R',CAD:'CA$',AUD:'A$'};
const plainText=(v:string|null|undefined):string=>cleanInline(String(v??''))
 .replace(/\b[be]stieconnect\b/gi,'BestieConnect')
 .replace(/\bAi\b/g,'AI').replace(/\bSaa s\b/g,'SaaS').replace(/\bHr\b/g,'HR')
 .replace(/(\d+)\s+(\w+)\(s\)/g,(_m,n:string,w:string)=>plural(Number(n),w))
 .replace(/\bcloses in 0 days\b/gi,'closes today');
function download(name:string,content:string,type="text/html"){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click();URL.revokeObjectURL(a.href)}
export default function ToolsPage(){
 const {user}=useAuth(); const {businesses,current}=useWorkspace(); const biz=businesses[0];
 const [country,setCountry]=useState("");
 const [phone,setPhone]=useState("");const [copied,setCopied]=useState("");const [name,setName]=useState("");const [offer,setOffer]=useState("");const [audience,setAudience]=useState("");const [evidence,setEvidence]=useState("");const [booking,setBooking]=useState("");const [tpl,setTpl]=useState(WA_TEMPLATES[0].id);
 const msg=fillTemplate(WA_TEMPLATES.find(t=>t.id===tpl)!.text,{name,offer,audience,evidence,booking});
 const [lp,setLp]=useState({headline:"",sub:"",offer:"",cta:"Get started",ctaUrl:"",magnet:""});
 const [book,setBook]=useState({title:"",duration:"",url:"",tz:"",days:"",hours:""});
 const [inv,setInv]=useState({kind:"Invoice",client:"",item:"",qty:"",price:"",tax:"",currency:"",due:""});
 // Prefill from the signed-in profile/workspace, empty fields only.
 useEffect(()=>{ if(biz?.description) setOffer(v=>v||biz.description!);
   if(biz?.icp?.who_uses) setAudience(v=>v||biz.icp.who_uses!);
   if(biz?.icp?.geographies) setCountry(v=>v||biz.icp.geographies!.split(/[,;/]/)[0].trim());
   setLp(v=>({...v,headline:v.headline||displayName(cleanInline(biz?.name||current?.name||"")),sub:v.sub||biz?.description||"",offer:v.offer||biz?.description||"",ctaUrl:v.ctaUrl||biz?.website_url||""}));
   setBook(v=>({...v,title:v.title||(biz?.name?`Meeting with ${displayName(cleanInline(biz.name))}`:""),url:v.url||biz?.website_url||""}));
   setInv(v=>({...v,item:v.item||biz?.description||""}));
 },[biz?.id,biz?.name,biz?.description,biz?.website_url,biz?.icp?.who_uses,biz?.icp?.geographies,current?.name]);
 useEffect(()=>{ if(!user) return; let live=true;
   requireSupabase().from("profiles").select("country").eq("id",user.id).maybeSingle()
     .then(({data})=>{ if(live&&data?.country) setCountry(String(data.country)); },()=>{});
   return ()=>{live=false}; },[user]);
 useEffect(()=>{ const cur=currencyForCountry(country); const tz=countryFormat(country).timeZone;
   if(cur) setInv(v=>({...v,currency:v.currency||cur}));
   if(tz) setBook(v=>({...v,tz:v.tz||tz})); },[country]);
 const totals=invoiceTotals([{qty:+inv.qty||0,price:+inv.price||0}],+inv.tax||0);
 const bookingText=useMemo(()=>{const parts=[book.duration?`${book.duration} minutes`:"",book.tz,`${book.days} ${book.hours}`.trim()].filter(Boolean);return `${book.title||"Book a meeting"}${parts.length?` (${parts.join(", ")})`:""}${book.url?` ${book.url}`:""}`},[book]);
 return <div className="space-y-6"><header><h1 className="text-2xl font-bold">Tools</h1><p className="mt-1 max-w-2xl text-sm text-mist-300">Simple sales tools, filled in from your business profile where we have it. Nothing sends by itself.</p></header>
 <Card><h2 className="font-semibold">WhatsApp click-to-chat</h2><p className="mt-1 text-sm text-mist-300">You press send in WhatsApp yourself.</p>
 <div className="mt-4 grid gap-4 sm:grid-cols-3"><Field label="WhatsApp number"><input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="Number with country code"/></Field><Field label="Their name"><input placeholder="Who are you messaging?" value={name} onChange={e=>setName(e.target.value)}/></Field><Field label="Offer"><input placeholder="What you offer" value={offer} onChange={e=>setOffer(e.target.value)}/></Field><Field label="Who it is for"><input placeholder="Who it helps" value={audience} onChange={e=>setAudience(e.target.value)}/></Field><Field label="True proof"><input placeholder="Only true proof, e.g. about 100 users" value={evidence} onChange={e=>setEvidence(e.target.value)}/></Field><Field label="Booking link"><input placeholder="Your booking link (optional)" value={booking} onChange={e=>setBooking(e.target.value)}/></Field></div>{/\[[a-z]+\]/.test(msg)?<p className="mt-2 text-sm text-amber-300">Fill the fields above — bracket placeholders like [evidence] are still in this message.</p>:null}
 <div className="mt-3 flex flex-wrap gap-2">{WA_TEMPLATES.map(t=><Button key={t.id} variant={tpl===t.id?"primary":"ghost"} onClick={()=>setTpl(t.id)}>{plainText(t.name)}</Button>)}</div>
 <textarea className="mt-3 w-full" rows={3} readOnly value={msg} aria-label="WhatsApp message"/>
 {waLink(phone,msg)&&!/\[[a-z]+\]/.test(msg)?<a className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950" href={waLink(phone,msg)} target="_blank" rel="noreferrer">Open WhatsApp chat</a>:<p className="mt-2 text-sm text-mist-400">Enter a number first.</p>}</Card>
 <Card><h2 className="font-semibold">Landing page builder</h2><div className="mt-4 grid gap-4 sm:grid-cols-2">
 {([["headline","Headline","Your business name or main promise"],["sub","Sub-headline","One plain sentence about what you do"],["offer","Offer","What you offer and who it helps"],["magnet","Free thing to attract people (optional)","e.g. Free checklist"],["cta","Button text","e.g. Get started"],["ctaUrl","Button link",biz?.website_url||"Your website link"]] as const).map(([k,l,ph])=><Field key={k} label={l}><input value={lp[k]} placeholder={ph} onChange={e=>setLp({...lp,[k]:e.target.value})}/></Field>)}</div>
 <div className="mt-4 rounded-xl border border-navy-700 p-4"><h3 className="text-xl font-bold">{plainText(lp.headline)||"Your headline"}</h3><p className="text-sm text-mist-300">{plainText(lp.sub)||"Your sub-headline will show here."}</p><p className="mt-2 text-sm">{plainText(lp.offer)||"Your offer will show here."}</p>{lp.magnet?<p className="mt-2 text-sm">{`Free: ${plainText(lp.magnet)}`}</p>:null}</div>
 <Button className="mt-4" onClick={()=>download("landing-page.html",landingHtml(lp))}>Download landing page</Button></Card>
 <Card><h2 className="font-semibold">Meeting booking</h2><div className="mt-4 grid gap-4 sm:grid-cols-3">
 {([["title","Meeting title","e.g. Meeting with us"],["duration","Minutes","e.g. 30"],["url","Booking link",biz?.website_url||"Your booking link"],["tz","Time zone","e.g. Africa/Lagos"],["days","Days","e.g. Monday to Friday"],["hours","Hours","e.g. 9am to 5pm"]] as const).map(([k,l,ph])=><Field key={k} label={l}><input value={book[k]} placeholder={ph} onChange={e=>setBook({...book,[k]:e.target.value})}/></Field>)}</div>
 <p className="mt-3 text-sm text-mist-300">{plainText(bookingText)}</p><Button className="mt-3" variant="ghost" onClick={()=>{void navigator.clipboard?.writeText(bookingText).then(()=>setCopied("booking")).catch(()=>setCopied(""));}}>{copied==="booking"?"Copied ✓":"Copy booking text"}</Button>
 <p className="mt-2 text-xs text-mist-400">Calendar connection comes with setup.</p></Card>
 <Card><h2 className="font-semibold">Invoice and quotes</h2><div className="mt-4 grid gap-4 sm:grid-cols-4">
 <Field label="Type"><select value={inv.kind} onChange={e=>setInv({...inv,kind:e.target.value})}><option>Invoice</option><option>Quote</option></select></Field>
 {([["client","Client","Who is paying?"],["item","Item",biz?.description||"What are you charging for?"],["qty","Quantity","e.g. 1"],["price",inv.currency?`Price (${SYMBOLS[inv.currency.toUpperCase()]??inv.currency})`:"Price","Price each — you set it"],["tax","Tax % (optional)","e.g. 0"],["currency","Currency code (NGN for ₦)","NGN, USD, GBP…"],["due","Due date",""]] as const).map(([k,l,ph])=><Field key={k} label={l}><input type={k==="due"?"date":"text"} value={inv[k]} placeholder={ph} onChange={e=>setInv({...inv,[k]:e.target.value})}/></Field>)}</div>
 <div className="print-area mt-4 rounded-xl bg-white p-5 text-slate-900"><h3 className="text-xl font-bold text-slate-900">{plainText(inv.kind)}</h3><p>{`Client: ${plainText(inv.client)||"not stated"}`}</p><p>{`${plainText(inv.item)||"Item not stated"} × ${inv.qty||"1"} at ${inv.currency?`${SYMBOLS[inv.currency.toUpperCase()]??`${inv.currency.toUpperCase()} `}${inv.price||"0"}`:`${inv.price||"0"} (currency not stated)`}`}</p><p>{`Amount: ${inv.currency?`${SYMBOLS[inv.currency.toUpperCase()]??`${inv.currency.toUpperCase()} `}${totals.sub.toFixed(2)}`:`${totals.sub.toFixed(2)} (currency not stated)`} · Tax: ${totals.tax.toFixed(2)} · `}<b>{`Total: ${inv.currency?`${SYMBOLS[inv.currency.toUpperCase()]??`${inv.currency.toUpperCase()} `}${totals.total.toFixed(2)}`:`${totals.total.toFixed(2)} (currency not stated)`}`}</b></p><p>{`Due: ${inv.due?formatDateForCountry(inv.due,country):"not stated"}`}</p></div>
 <Button className="mt-4" onClick={()=>window.print()}>Print / save as PDF</Button></Card>
 <details className="rounded-2xl border border-navy-700 bg-navy-900/60 px-5 py-2"><summary>Coming with setup</summary>
 <div className="grid gap-4 pb-4 md:grid-cols-2">{READINESS.map(r=><Card key={r.id}><h2 className="font-semibold">{plainText(r.name)}</h2><p className="mt-1 text-sm font-semibold text-teal-glow">{plainText(r.status)}</p><p className="mt-1 text-sm text-mist-300">{plainText(r.notes)}</p></Card>)}</div></details>
 </div>}
