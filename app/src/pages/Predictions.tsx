import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, Field } from '../components/ui';
import { cleanInline } from '../lib/markdown';
import { useWorkspace } from '../context/WorkspaceContext';
import { predictionQueries, classifySignal, confidence, scenarios, salesActions, type Signal } from '../lib/predictions';

function useLocal<T>(k:string,v:T){const[x,setX]=useState<T>(()=>{try{return JSON.parse(localStorage.getItem(k)||'')??v}catch{return v}});useEffect(()=>localStorage.setItem(k,JSON.stringify(x)),[k,x]);return[x,setX] as const}

export default function PredictionsPage(){
 const {businesses}=useWorkspace(); const biz=businesses[0];
 const [topic,setTopic]=useState('');
 const effective=topic||biz?.keywords?.slice(0,3).join(' ')||biz?.name||'';
 const [signals,setSignals]=useLocal<Signal[]>('la-prediction-signals',[]);
 const [form,setForm]=useState({title:'',source:'',url:'',date:new Date().toISOString().slice(0,10)});
 const queries=predictionQueries(effective);
 const conf=useMemo(()=>confidence(signals),[signals]);
 const grouped=useMemo(()=>{const m=new Map<string,Signal[]>();signals.forEach(s=>m.set(s.area,[...(m.get(s.area)??[]),s]));return [...m.entries()]},[signals]);
 function add(){if(!form.title.trim())return;setSignals([{title:form.title,source:form.source||'Manual',url:form.url,date:form.date,area:classifySignal(form.title)},...signals]);setForm({...form,title:'',url:''})}
 return <div className="space-y-6">
  <header><h1 className="text-2xl font-bold">Predictions — what may happen next</h1>
  <p className="mt-1 text-sm text-mist-300">Markets, inflation, takeovers, sales, world news and online signals — with evidence and confidence. Not financial advice. No guarantees.</p></header>

  <Card><h2 className="font-semibold">1. Choose market / topic</h2>
   <div className="mt-4"><Field label="Topic (blank uses your business)"><input value={topic} onChange={e=>setTopic(e.target.value)} placeholder={effective||'e.g. SaaS customer support Nigeria'} /></Field></div>
   <div className="mt-4 grid gap-3 md:grid-cols-2">{queries.map(q=><div key={q.area} className="rounded-xl border border-navy-700 p-4">
     <p className="font-semibold">{q.area}</p><p className="mt-1 text-sm text-mist-300">{q.query}</p>
     <Link className="mt-2 inline-block font-semibold text-teal-glow hover:underline" to={`/searches?goal=${encodeURIComponent(q.query)}`}>Run fresh search</Link>
   </div>)}</div>
  </Card>

  <Card><h2 className="font-semibold">2. Save evidence signals</h2>
   <p className="mt-1 text-sm text-mist-300">Paste headline/news you found. We classify it and build the outlook. Always keep source + date.</p>
   <div className="mt-4 grid gap-4 sm:grid-cols-2">
    <Field label="Headline / signal"><input value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="Company X acquires Y, hiring support team…" /></Field>
    <Field label="Source"><input value={form.source} onChange={e=>setForm({...form,source:e.target.value})} placeholder="News site / HN / company page" /></Field>
    <Field label="Link"><input value={form.url} onChange={e=>setForm({...form,url:e.target.value})} placeholder="https://…" /></Field>
    <Field label="Date"><input type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})} /></Field>
   </div>
   <Button className="mt-4" onClick={add}>Add signal</Button>
   <div className="mt-4 space-y-4">{grouped.map(([area,items])=><div key={area}><h3 className="font-semibold">{area} ({items.length})</h3>
    <ul className="mt-2 space-y-2 text-sm">{items.map((s,i)=><li key={i} className="flex flex-wrap gap-2 rounded-xl bg-navy-800 p-3">
      {s.url?<a className="font-semibold text-teal-glow hover:underline" href={s.url} target="_blank" rel="noreferrer">{cleanInline(s.title)}</a>:<span className="font-semibold">{cleanInline(s.title)}</span>}
      <span className="text-mist-400">{cleanInline(s.source)} · {s.date}</span>
      <Button variant="ghost" onClick={()=>confirm('Delete signal?')&&setSignals(signals.filter(x=>x!==s))}>Delete</Button>
    </li>)}</ul></div>)}
   {signals.length===0?<p className="text-sm text-mist-400">No signals yet. Run a search above, then save the strongest headlines here.</p>:null}</div>
  </Card>

  <Card><h2 className="font-semibold">3. Outlook</h2>
   <p className="mt-2 text-sm"><strong>Confidence: {conf.label} ({conf.score}/100).</strong> {conf.note}</p>
   <div className="mt-4 grid gap-3 md:grid-cols-3">{scenarios(effective,signals).map(s=><div key={s.name} className="rounded-xl border border-navy-700 p-4"><p className="font-semibold">{s.name}</p><p className="mt-1 text-sm text-mist-300">{s.body}</p></div>)}</div>
   <h3 className="mt-5 font-semibold">Sales actions from this</h3>
   <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">{salesActions(signals).map(a=><li key={a}>{a}</li>)}</ol>
   <div className="mt-4 flex flex-wrap gap-2"><Link className="inline-flex min-h-11 items-center rounded-xl bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950" to="/leads">Work hot leads</Link><Link className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-4 py-2 text-sm font-semibold" to="/news">Check news</Link></div>
  </Card>
 </div>
}
