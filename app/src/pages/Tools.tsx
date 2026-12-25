
import {useMemo,useState} from "react";
import { cleanInline } from '../lib/markdown';
import {Card,Field,Button} from "../components/ui";
import {WA_TEMPLATES,fillTemplate,waLink,landingHtml,invoiceTotals,READINESS} from "../lib/tools";
function download(name:string,content:string,type="text/html"){const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click();URL.revokeObjectURL(a.href)}
export default function ToolsPage(){
 const [phone,setPhone]=useState("");const [name,setName]=useState("");const [offer,setOffer]=useState("");const [audience,setAudience]=useState("");const [evidence,setEvidence]=useState("");const [booking,setBooking]=useState("");const [tpl,setTpl]=useState(WA_TEMPLATES[0].id);
 const msg=fillTemplate(WA_TEMPLATES.find(t=>t.id===tpl)!.text,{name,offer,audience,evidence,booking});
 const [lp,setLp]=useState({headline:"",sub:"",offer:"",cta:"Get started",ctaUrl:"",magnet:""});
 const [book,setBook]=useState({title:"",duration:"",url:"",tz:"",days:"",hours:""});
 const [inv,setInv]=useState({kind:"Invoice",client:"",item:"",qty:"",price:"",tax:"",currency:"",due:""});
 const totals=invoiceTotals([{qty:+inv.qty||0,price:+inv.price||0}],+inv.tax||0);
 const bookingText=useMemo(()=>`${book.title||"Book a meeting"} (${book.duration} min, ${book.tz}, ${book.days} ${book.hours}) ${book.url}`,[book]);
 return <div className="space-y-6"><header><h1 className="text-2xl font-bold">Tools</h1><p className="mt-1 max-w-2xl text-sm text-mist-300">Simple sales tools. Nothing sends by itself.</p></header>
 <Card><h2 className="font-semibold">WhatsApp click-to-chat</h2><p className="mt-1 text-sm text-mist-300">You press send in WhatsApp yourself.</p>
 <div className="mt-4 grid gap-4 sm:grid-cols-3"><Field label="WhatsApp number"><input value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+234..."/></Field><Field label="Name"><input value={name} onChange={e=>setName(e.target.value)}/></Field><Field label="Offer"><input value={offer} onChange={e=>setOffer(e.target.value)}/></Field><Field label="Audience"><input value={audience} onChange={e=>setAudience(e.target.value)}/></Field><Field label="Evidence (true proof)"><input value={evidence} onChange={e=>setEvidence(e.target.value)}/></Field><Field label="Booking link"><input value={booking} onChange={e=>setBooking(e.target.value)}/></Field></div>{/\[[a-z]+\]/.test(msg)?<p className="mt-2 text-sm text-amber-300">Fill the fields above — bracket placeholders like [evidence] are still in this message.</p>:null}
 <div className="mt-3 flex flex-wrap gap-2">{WA_TEMPLATES.map(t=><Button key={t.id} variant={tpl===t.id?"primary":"ghost"} onClick={()=>setTpl(t.id)}>{cleanInline(String(t.name ?? ''))}</Button>)}</div>
 <textarea className="mt-3 w-full" rows={3} readOnly value={msg} aria-label="WhatsApp message"/>
 {waLink(phone,msg)&&!/\[[a-z]+\]/.test(msg)?<a className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950" href={waLink(phone,msg)} target="_blank" rel="noreferrer">Open WhatsApp chat</a>:<p className="mt-2 text-sm text-mist-400">Enter a number first.</p>}</Card>
 <Card><h2 className="font-semibold">Landing page builder</h2><div className="mt-4 grid gap-4 sm:grid-cols-2">
 {([["headline","Headline"],["sub","Sub-headline"],["offer","Offer"],["magnet","Free lead magnet"],["cta","Button text"],["ctaUrl","Button link"]] as const).map(([k,l])=><Field key={k} label={l}><input value={lp[k]} onChange={e=>setLp({...lp,[k]:e.target.value})}/></Field>)}</div>
 <div className="mt-4 rounded-xl border border-navy-700 p-4"><h3 className="text-xl font-bold">{cleanInline(lp.headline)||"Your headline"}</h3><p className="text-sm text-mist-300">{cleanInline(lp.sub)}</p><p className="mt-2 text-sm">{cleanInline(lp.offer)}</p><p className="mt-2 text-sm">Free: {cleanInline(lp.magnet)}</p></div>
 <Button className="mt-4" onClick={()=>download("landing-page.html",landingHtml(lp))}>Download landing page</Button></Card>
 <Card><h2 className="font-semibold">Meeting booking</h2><div className="mt-4 grid gap-4 sm:grid-cols-3">
 {([["title","Meeting title"],["duration","Minutes"],["url","Booking link"],["tz","Timezone"],["days","Days"],["hours","Hours"]] as const).map(([k,l])=><Field key={k} label={l}><input value={book[k]} onChange={e=>setBook({...book,[k]:e.target.value})}/></Field>)}</div>
 <p className="mt-3 text-sm text-mist-300">{cleanInline(bookingText)}</p><Button className="mt-3" variant="ghost" onClick={()=>navigator.clipboard?.writeText(bookingText)}>Copy booking text</Button>
 <p className="mt-2 text-xs text-mist-400">Calendar connection comes with setup.</p></Card>
 <Card><h2 className="font-semibold">Invoice and quotes</h2><div className="mt-4 grid gap-4 sm:grid-cols-4">
 <Field label="Type"><select value={inv.kind} onChange={e=>setInv({...inv,kind:e.target.value})}><option>Invoice</option><option>Quote</option></select></Field>
 {([["client","Client"],["item","Item"],["qty","Qty"],["price","Price"],["tax","Tax %"],["currency","Currency"],["due","Due date"]] as const).map(([k,l])=><Field key={k} label={l}><input value={inv[k]} onChange={e=>setInv({...inv,[k]:e.target.value})}/></Field>)}</div>
 <div className="print-area mt-4 rounded-xl bg-white p-5 text-slate-900"><h3 className="text-xl font-bold text-slate-900">{cleanInline(String(inv.kind ?? ''))}</h3><p>Client: {cleanInline(inv.client)}</p><p>{cleanInline(inv.item)} x {inv.qty} @ {inv.currency} {inv.price}</p><p>Subtotal {inv.currency} {totals.sub.toFixed(2)} · Tax {totals.tax.toFixed(2)} · <b>Total {inv.currency} {totals.total.toFixed(2)}</b></p><p>Due: {inv.due}</p></div>
 <Button className="mt-4" onClick={()=>window.print()}>Print / save as PDF</Button></Card>
 <details className="rounded-2xl border border-navy-700 bg-navy-900/60 px-5 py-2"><summary>Coming with setup</summary>
 <div className="grid gap-4 pb-4 md:grid-cols-2">{READINESS.map(r=><Card key={r.id}><h2 className="font-semibold">{cleanInline(String(r.name ?? ''))}</h2><p className="mt-1 text-sm font-semibold text-teal-glow">{cleanInline(String(r.status ?? ''))}</p><p className="mt-1 text-sm text-mist-300">{cleanInline(String(r.notes ?? ''))}</p></Card>)}</div></details>
 </div>}
