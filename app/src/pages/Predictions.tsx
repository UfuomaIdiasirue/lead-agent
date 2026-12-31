import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, Field } from '../components/ui';
import { cleanInline } from '../lib/markdown';
import { formatDate, plainSearchName } from '../lib/format';
import { useWorkspace } from '../context/WorkspaceContext';
import { predictionQueries, predictionNewsQueries, classifySignal, confidence, relevantSignals, signalLabel, scenarios, salesActions, mergeSignals, dailyRefreshDue, signalFromNews, DEFAULT_PREDICTION_META, type PredictionMeta, type Signal } from '../lib/predictions';
import { useSyncedState } from '../lib/useSyncedState';
import { areaOutlook, predictionBrief } from '../lib/salesBoost';
import { PREDICTION_SUGGESTIONS, seasonalNote, stockDirection, wowOutlook, customerPlan21, autoPredictionTopic, readablePredictionTopic, fallbackNewsQueries, hnFreshSearchUrl, isFreshDate, hasFreshSignal } from '../lib/predictions';


export default function PredictionsPage(){
 const {businesses,current,businessesLoading}=useWorkspace(); const biz=businesses[0];
 const [topic,setTopic]=useState('');
 const [signals,setSignals,signalsStatus,signalsHydrated]=useSyncedState<Signal[]>('la-prediction-signals','predictionSignals',[]);
 const [meta,setMeta,,metaHydrated]=useSyncedState<PredictionMeta>('la-prediction-meta','predictionMeta',DEFAULT_PREDICTION_META);
 const [refreshNote,setRefreshNote]=useState('');
 const [busy,setBusy]=useState(false);
 const autoRan=useRef('');
 const today=new Date().toISOString().slice(0,10);
 const auto=autoPredictionTopic({typed:topic,savedTopic:meta.topic,businessKeywords:biz?.keywords,businessName:biz?.name,workspaceName:current?.name,businessModel:current?.business_model});
 const effective=auto.topic; const effectiveLabel=readablePredictionTopic(effective)||effective;
 const [company,setCompany]=useState('');
 const [form,setForm]=useState({title:'',source:'',url:'',date:new Date().toISOString().slice(0,10)});
 const queries=predictionQueries(effective);
 const relevant=useMemo(()=>relevantSignals(effective,signals),[effective,signals]);
 const leftOut=signals.length-relevant.length;
 const conf=useMemo(()=>confidence(signals,effective),[signals,effective]);
 const grouped=useMemo(()=>{const m=new Map<string,Signal[]>();relevant.forEach(s=>m.set(s.area,[...(m.get(s.area)??[]),s]));return [...m.entries()]},[relevant]);
 const evidenceLoading=businessesLoading||!signalsHydrated||!metaHydrated||(busy&&signals.length===0);
 function add(){if(!form.title.trim())return;setSignals([{title:form.title,source:form.source||'Manual',url:form.url,date:form.date,area:classifySignal(form.title)},...signals]);setForm({...form,title:'',url:''})}
 async function refreshToday(topicOverride?:string){
  if(busy) return;
  const topicUsed=topicOverride||effective;
  setBusy(true); setRefreshNote(`Checking fresh public news for “${readablePredictionTopic(topicUsed)||topicUsed}” (${auto.source})…`);
  const fresh:Signal[]=[]; let answered=0;
  for(const q of predictionNewsQueries(topicUsed)){
   try{
    const r=await fetch(hnFreshSearchUrl(q.query));
    if(!r.ok) continue; answered++;
    const j=await r.json();
    for(const h of j.hits??[]) if(h.url&&h.title&&isFreshDate(h.created_at??'')) fresh.push(signalFromNews(h.title,'Hacker News',h.url,(h.created_at??today).slice(0,10),q.area));
   }catch{ /* source down: others still count */ }
  }
  if(fresh.length<5){
   for(const q of fallbackNewsQueries()){
    try{
     const r=await fetch(hnFreshSearchUrl(q.query));
     if(!r.ok) continue; answered++;
     const j=await r.json();
     for(const h of j.hits??[]) if(h.url&&h.title&&isFreshDate(h.created_at??'')) fresh.push(signalFromNews(h.title,'Hacker News',h.url,(h.created_at??today).slice(0,10),q.area));
    }catch{ /* source down: others still count */ }
   }
  }
  try{
   const tag=(fresh.length<5?'business':topicUsed).toLowerCase().replace(/[^a-z0-9 ]/g,'').split(' ').filter(Boolean)[0]??'';
   if(tag){ const r=await fetch(`https://dev.to/api/articles?tag=${tag}&per_page=8`);
    if(r.ok){ answered++; const j=await r.json();
     for(const a of j??[]) if(isFreshDate(a.published_at??'')) fresh.push(signalFromNews(a.title,'Dev.to',a.url,(a.published_at??today).slice(0,10),'Online signals')); } }
  }catch{ /* ignore */ }
  setBusy(false);
  if(!answered){ setRefreshNote('News sources did not answer. Nothing changed — try again later.'); return; }
  const matching=relevantSignals(topicUsed,fresh);
  const merged=mergeSignals(signals,matching);
  setSignals(merged.signals);
  setMeta({...meta,topic:topic.trim()||meta.topic,lastAutoDate:today});
  setRefreshNote(merged.added?`Added ${merged.added} fresh news item${merged.added===1?'':'s'} (last 30 days) matching “${readablePredictionTopic(topicUsed)||topicUsed}”.`:`No new fresh news (last 30 days) matching “${readablePredictionTopic(topicUsed)||topicUsed}” — showing saved matching evidence.`);
 }
 useEffect(()=>{
  if(businessesLoading||!signalsHydrated||!metaHydrated) return;
  const key=`${current?.id}|${effective}|${today}`;
  if(autoRan.current===key) return;
  if(dailyRefreshDue(meta,today)||!hasFreshSignal(signals)){ autoRan.current=key; void refreshToday(); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[effective,meta.autoDaily,meta.lastAutoDate,signalsHydrated,metaHydrated,businessesLoading]);
 return <div className="space-y-6">
  <header><h1 className="text-2xl font-bold">Predictions</h1>
  <p className="mt-1 text-sm text-mist-300">Outlook from fresh news, with evidence and confidence. Not financial advice. No guarantees.</p><p className="mt-2 text-sm text-teal-glow">Seasonal note: {seasonalNote()}</p><div className="mt-3 flex flex-wrap gap-2">{PREDICTION_SUGGESTIONS.map(x=><button key={x} type="button" onClick={()=>{setTopic(x);setMeta({...meta,topic:x});void refreshToday(x)}} className="rounded-full border border-navy-600 px-3 py-1 text-xs hover:border-teal-glow">{x}</button>)}</div></header>

  {evidenceLoading ? <Card><p className="text-xs font-bold uppercase tracking-wide text-teal-glow">Your outlook</p><p className="mt-2 text-sm text-mist-300" role="status" aria-live="polite">Loading fresh evidence for “{effectiveLabel}”...</p></Card> : (() => { const wow = wowOutlook(effective, signals); return (
  <Card>
   <p className="text-xs font-bold uppercase tracking-wide text-teal-glow">Your outlook — {wow.momentum}</p>
   <h2 className="mt-1 text-xl font-bold">{wow.headline}</h2>
   <p className="mt-2 text-sm text-mist-300">Confidence {wow.confidenceLabel} ({wow.confidenceScore}/100) · {wow.freshCount} fresh signals in 30 days · growth {wow.upCount} · warnings {wow.downCount}{wow.hotAreas.length ? ` · hottest: ${wow.hotAreas.join(', ')}` : ''}</p>
   <div className="mt-4 grid gap-3 md:grid-cols-2">
    <div className="rounded-xl bg-navy-800 p-4"><h3 className="font-semibold">Money windows</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{wow.moneyWindows.map((m,i)=><li key={i}>{m}</li>)}</ul></div>
    <div className="rounded-xl bg-navy-800 p-4"><h3 className="font-semibold">Watch out</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{wow.risks.map((m,i)=><li key={i}>{m}</li>)}</ul></div>
   </div>
   <div className="mt-3 grid gap-3 md:grid-cols-3">{wow.moves.map(m=><div key={m.when} className="rounded-xl border border-navy-700 p-4"><p className="font-semibold">{m.when}</p><p className="mt-1 text-sm text-mist-300">{m.do}</p></div>)}</div>
   <p className="mt-3 text-sm text-mist-400">{wow.changeMyMind} {wow.disclaimer}</p>
  </Card>); })()}

  <Card><h2 className="font-semibold">1. Choose market / topic</h2>
   <p className="mt-1 text-sm text-mist-300">Using topic: <strong>{effectiveLabel}</strong> ({auto.source}). Fresh news loads by itself — type a different topic any time to change it.</p>
   <div className="mt-4"><Field label="Topic (blank uses your business)"><input value={topic} onChange={e=>setTopic(e.target.value)} onBlur={e=>e.target.value.trim()&&setMeta({...meta,topic:e.target.value.trim()})} placeholder={`Auto: ${effectiveLabel} — or type e.g. SaaS customer support Nigeria`} /></Field></div>
   <div className="mt-4 flex flex-wrap items-center gap-3">
     <label className="check-row"><input type="checkbox" checked={meta.autoDaily} onChange={e=>setMeta({...meta,autoDaily:e.target.checked})} /> Refresh predictions daily</label>
     <Button variant="ghost" disabled={busy} onClick={()=>void refreshToday()}>{busy?'Checking news…':'Refresh today now'}</Button>
     <span className="text-sm text-mist-400">{meta.lastAutoDate?`Last auto-refresh: ${formatDate(meta.lastAutoDate)}`:'Not auto-refreshed yet'} · runs when you open the app</span>
   </div>
   {refreshNote?<p className="mt-2 text-sm text-mist-300" role="status">{refreshNote}</p>:null}
   <div className="mt-4 grid gap-3 md:grid-cols-2">{queries.map(q=><div key={q.area} className="rounded-xl border border-navy-700 p-4">
     <p className="font-semibold">{q.area}</p><p className="mt-1 text-sm text-mist-300">{plainSearchName(q.query)}</p>
     <Link className="mt-2 inline-block font-semibold text-teal-glow hover:underline" to={`/searches?goal=${encodeURIComponent(q.query)}&mode=signals&autorun=1`}>Run fresh search</Link>
   </div>)}</div>
  </Card>

  <Card><h2 className="font-semibold">Get customers fast — do this daily</h2>
   <p className="mt-1 text-sm text-mist-300">Morning routine that turns searches into replies: hot want/unhappy leads first, same-day approach, follow up, repeat. No guarantee.</p>
   <div className="mt-4 grid gap-3 md:grid-cols-2">{customerPlan21(effective).map(w=><div key={w.days} className="rounded-xl border border-navy-700 p-4"><p className="font-semibold">{w.days}</p><ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-mist-300">{w.steps.map((s,i)=><li key={i}>{s}</li>)}</ol></div>)}</div>
  </Card>

  <Card><h2 className="font-semibold">Company stock direction from news</h2>
   <p className="mt-1 text-sm text-mist-300">Based only on saved news below. Not financial advice.</p>
   <div className="mt-4"><Field label="Company name"><input value={company} onChange={e=>setCompany(e.target.value)} placeholder="e.g. Microsoft" /></Field></div>
   {company.trim()&&evidenceLoading ? <p className="mt-4 text-sm text-mist-300" role="status">Loading saved evidence...</p> : company.trim() ? (() => { const sd = stockDirection(company, signals); return <div className="mt-4 rounded-xl bg-navy-800 p-4 text-sm">
     <p className="text-base font-bold">{sd.company}: {sd.direction}</p>
     <p className="mt-1">Confidence {sd.confidenceLabel} ({sd.confidenceScore}/100) · positive news {sd.upCount} · negative news {sd.downCount}</p>
     <p className="mt-2"><strong>Sales angle:</strong> {sd.salesAngle}</p>
     <div className="mt-3 grid gap-3 md:grid-cols-3">{sd.scenarios.map(x=><div key={x.name} className="rounded-xl border border-navy-700 p-3"><p className="font-semibold">{x.name}</p><p className="mt-1 text-mist-300">{x.body}</p></div>)}</div>
     {sd.evidence.length ? <ul className="mt-3 space-y-1">{sd.evidence.map((e,i)=><li key={i}>{e.url?<a className="text-teal-glow hover:underline" href={e.url} target="_blank" rel="noreferrer">{cleanInline(e.title)}</a>:cleanInline(e.title)} <span className="text-mist-400">· {cleanInline(e.source)} · {formatDate(e.date)}</span></li>)}</ul> : <p className="mt-3 text-mist-400">No news for this company yet.</p>}
     <p className="mt-3 text-amber-300">{sd.disclaimer}</p>
   </div>; })() : null}
  </Card>

  <Card><h2 className="font-semibold">2. Evidence</h2>
   <p className="mt-1 text-sm text-mist-300">Fresh news saves daily. You can also add headlines. {signalsStatus}.</p>
   <div className="mt-4 grid gap-4 sm:grid-cols-2">
    <Field label="Headline"><input value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="Company X acquires Y, hiring support team…" /></Field>
    <Field label="Source"><input value={form.source} onChange={e=>setForm({...form,source:e.target.value})} placeholder="News site / HN / company page" /></Field>
    <Field label="Link"><input value={form.url} onChange={e=>setForm({...form,url:e.target.value})} placeholder="https://…" /></Field>
    <Field label="Date"><input type="date" value={form.date} onChange={e=>setForm({...form,date:e.target.value})} /></Field>
   </div>
   <Button className="mt-4" onClick={add}>Add headline</Button>
   {leftOut>0&&!evidenceLoading?<p className="mt-2 text-sm text-mist-400">{leftOut} saved headline{leftOut===1?'':'s'} did not match “{effectiveLabel}” and {leftOut===1?'is':'are'} left out of this outlook. Change the topic to use {leftOut===1?'it':'them'}.</p>:null}
   <div className="mt-4 space-y-4">{evidenceLoading?<p className="text-sm text-mist-300" role="status" aria-live="polite">Loading saved evidence...</p>:grouped.map(([area,items])=><div key={area}><h3 className="font-semibold">{area} ({items.length})</h3>
    <ul className="mt-2 space-y-2 text-sm">{items.map((s,i)=><li key={i} className="flex flex-wrap gap-2 rounded-xl bg-navy-800 p-3">
      {s.url?<a className="font-semibold text-teal-glow hover:underline" href={s.url} target="_blank" rel="noreferrer">{cleanInline(s.title)}</a>:<span className="font-semibold">{cleanInline(s.title)}</span>}
      <span className="text-mist-400">{cleanInline(s.source)} · {formatDate(s.date)}</span>
      <Button variant="ghost" onClick={()=>confirm('Delete headline?')&&setSignals(signals.filter(x=>x!==s))}>Delete</Button>
    </li>)}</ul></div>)}
   {!evidenceLoading&&relevant.length===0?<p className="text-sm text-mist-400">No matching news yet for “{effectiveLabel}”. Refresh today or add a headline about this topic.</p>:null}</div>
  </Card>

  <Card><h2 className="font-semibold">3. Outlook</h2>
   {evidenceLoading?<p className="mt-2 text-sm text-mist-300" role="status" aria-live="polite">Loading outlook...</p>:<>
   <p className="mt-2 text-sm"><strong>Confidence: {conf.label} ({conf.score}/100).</strong> {conf.note}</p>
   {relevant.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{areaOutlook(relevant).map(o=><div key={o.area} className="rounded-xl bg-navy-800 p-4"><p className="font-semibold">{o.area} — {o.direction}</p><p className="mt-1 text-sm text-mist-300">Strength {o.strength}/100 · {signalLabel(o.count)}. {o.note}</p></div>)}</div> : null}
   <div className="mt-4 grid gap-3 md:grid-cols-3">{scenarios(effective,relevant).map(s=><div key={s.name} className="rounded-xl border border-navy-700 p-4"><p className="font-semibold">{s.name}</p><p className="mt-1 text-sm text-mist-300">{s.body}</p></div>)}</div>
   <h3 className="mt-5 font-semibold">Sales actions</h3>
   <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">{salesActions(relevant).map(a=><li key={a}>{a}</li>)}</ol></>}
   <div className="mt-4 flex flex-wrap gap-2"><Link className="inline-flex min-h-11 items-center rounded-xl bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950" to="/leads">Work hot leads</Link><Link className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-4 py-2 text-sm font-semibold" to="/news">Check news</Link><Button variant="ghost" onClick={()=>navigator.clipboard?.writeText(predictionBrief(effective,relevant,conf.label,conf.score))}>Copy brief</Button><Button variant="ghost" onClick={()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([predictionBrief(effective,relevant,conf.label,conf.score)],{type:'text/plain'}));a.download='prediction-brief.txt';a.click()}}>Download brief</Button></div>
  </Card>
 </div>
}
