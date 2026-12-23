import {useEffect,useState} from 'react';import {Link} from 'react-router-dom';
import {Card,Field,Button} from '../components/ui';import {cleanInline} from '../lib/markdown';
import {TREND_PLATFORMS,trendQueries,trendContentIdeas,CREDITS,creditCategories} from '../lib/trendsCredits';
function useLocal<T>(k:string,v:T){const[x,setX]=useState<T>(()=>{try{return JSON.parse(localStorage.getItem(k)||'')??v}catch{return v}});useEffect(()=>localStorage.setItem(k,JSON.stringify(x)),[k,x]);return[x,setX] as const}
export function TrendsPage(){
 const [topic,setTopic]=useState('');const [plats,setPlats]=useState(['tiktok','instagram','youtube']);
 const [trend,setTrend]=useState('');const [offer,setOffer]=useState('');
 const [saved,setSaved]=useLocal<string[]>('la-trends',[]);
 const queries=trendQueries(topic,plats);
 return <div className="space-y-6"><header><h1 className="text-2xl font-bold">Trending tracker</h1><p className="mt-1 text-sm text-mist-300">Public indexed pages only. No logged-in scraping. Results show proof, source and date when available.</p></header>
 <Card><h2 className="font-semibold">What is trending?</h2><div className="mt-4"><Field label="Your topic"><input value={topic} onChange={e=>setTopic(e.target.value)} placeholder="e.g. burnout, AI agents, productivity"/></Field></div>
 <div className="mt-3 flex flex-wrap gap-3">{TREND_PLATFORMS.map(p=><label key={p.id} className="check-row"><input type="checkbox" checked={plats.includes(p.id)} onChange={e=>setPlats(e.target.checked?[...plats,p.id]:plats.filter(x=>x!==p.id))}/> {p.label}</label>)}</div>
 <ul className="mt-4 space-y-1 text-sm text-mist-200">{queries.map(q=><li key={q}>{q}</li>)}</ul>
 <div className="mt-4 flex flex-wrap gap-2"><Link className="inline-flex min-h-11 items-center rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950" to={`/searches?mode=trending&goal=${encodeURIComponent((topic||'trending')+' trending viral')}`}>Search trending now</Link>
 <Button variant="ghost" onClick={()=>navigator.clipboard?.writeText(queries.join('\n'))}>Copy search list</Button></div></Card>
 <Card><h2 className="font-semibold">Turn a trend into content</h2><div className="mt-4 grid gap-4 sm:grid-cols-2"><Field label="Trending statement / sound / topic"><input value={trend} onChange={e=>setTrend(e.target.value)}/></Field><Field label="Your offer"><input value={offer} onChange={e=>setOffer(e.target.value)}/></Field></div>
 <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm">{trendContentIdeas(trend,offer).map(i=><li key={i}>{i}</li>)}</ol>
 <Button className="mt-3" onClick={()=>trend&&setSaved([trend,...saved])}>Track this trend</Button>
 <ul className="mt-3 space-y-2">{saved.map((s,i)=><li key={i} className="flex gap-2 text-sm"><span>{cleanInline(s)}</span><Button variant="ghost" onClick={()=>confirm('Delete?')&&setSaved(saved.filter((_,j)=>j!==i))}>Delete</Button></li>)}</ul>
 <Link className="mt-2 inline-block text-sm text-teal-glow" to="/social">Add to social calendar</Link></Card></div>}
export function CreditsPage(){
 const [cat,setCat]=useState('All');const [tracked,setTracked]=useLocal<string[]>('la-credits',[]);
 const list=CREDITS.filter(c=>cat==='All'||c.category===cat);
 return <div className="space-y-6"><header><h1 className="text-2xl font-bold">Free credits finder</h1><p className="mt-1 text-sm text-mist-300">Cloud, AI, music and software credits. Checked Dec 2026 — always verify on the official page. Credits are not cash.</p></header>
 <div className="flex flex-wrap gap-2">{['All',...creditCategories()].map(c=><Button key={c} variant={cat===c?'primary':'ghost'} onClick={()=>setCat(c)}>{c}</Button>)}
 <Link className="inline-flex min-h-11 items-center rounded-lg border border-navy-600 px-4 py-2 text-sm font-semibold" to="/searches?mode=credits&goal=startup%20credits%20apply">Search more credits</Link></div>
 <div className="grid gap-4 md:grid-cols-2">{list.map(c=><Card key={c.name}><h2 className="font-semibold">{c.name}</h2><p className="mt-1 font-semibold text-teal-glow">{c.value}</p>
 <p className="mt-1 text-sm text-mist-300">{c.category} · {c.status}</p><p className="mt-1 text-sm">Who: {c.eligibility}</p><p className="text-sm">Deadline: {c.deadline}</p>
 <div className="mt-3 flex gap-2"><a className="inline-flex min-h-11 items-center rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950" href={c.link} target="_blank" rel="noreferrer">Apply / verify</a>
 <Button variant="ghost" onClick={()=>setTracked(tracked.includes(c.name)?tracked.filter(x=>x!==c.name):[...tracked,c.name])}>{tracked.includes(c.name)?'Tracked — remove':'Track'}</Button></div></Card>)}</div></div>}
