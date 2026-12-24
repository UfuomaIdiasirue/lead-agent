import { cleanInline } from './markdown';
export type PredictionArea='Markets'|'Inflation'|'Takeovers'|'Sales'|'World news'|'Online signals';
export interface Signal { title:string; source:string; date:string; url:string; area:PredictionArea }
export function predictionQueries(topic:string){
 const t=cleanInline(topic)||'your market';
 return [
  {area:'Markets' as PredictionArea,query:`${t} market growth forecast demand December 2026`},
  {area:'Inflation' as PredictionArea,query:`inflation prices interest rates ${t} December 2026`},
  {area:'Takeovers' as PredictionArea,query:`${t} acquisition takeover merger funding December 2026`},
  {area:'Sales' as PredictionArea,query:`${t} buyers hiring budget looking for provider December 2026`},
  {area:'World news' as PredictionArea,query:`world news economy policy affecting ${t} December 2026`},
  {area:'Online signals' as PredictionArea,query:`${t} trending searches complaints reviews switching December 2026`},
 ];
}
export function classifySignal(text:string):PredictionArea{
 const t=text.toLowerCase();
 if(/acqui|takeover|merger|buyout/.test(t))return 'Takeovers';
 if(/inflation|interest rate|prices rise|cost of living/.test(t))return 'Inflation';
 if(/stock|market|shares|investor|funding/.test(t))return 'Markets';
 if(/hiring|buyer|budget|looking for|sales|revenue/.test(t))return 'Sales';
 if(/trending|search|review|complaint|viral/.test(t))return 'Online signals';
 return 'World news';
}
export function confidence(signals:Signal[]){
 const fresh=signals.filter(s=>{const d=Date.parse(s.date);return !Number.isNaN(d)&&Date.now()-d<90*86400000}).length;
 const sources=new Set(signals.map(s=>s.source)).size;
 const score=Math.min(90, signals.length*8+fresh*6+sources*7);
 return {score,label:score>=60?'Medium-high':score>=35?'Medium':'Low',note:`Based on ${signals.length} signals, ${fresh} fresh, ${sources} sources. More fresh evidence raises confidence.`};
}
export function scenarios(topic:string, signals:Signal[]){
 const t=cleanInline(topic)||'your market'; const areas=[...new Set(signals.map(s=>s.area))];
 return [
  {name:'Likely',body:`Demand in ${t} follows the strongest signals (${areas.join(', ')||'add signals first'}). Focus sales on buyers showing intent now.`},
  {name:'Upside',body:`If funding, hiring or search interest rises, move fast: launch offer, partnerships and ads while attention is high.`},
  {name:'Downside',body:`If inflation, policy or market fear slows budgets, sell smaller starter offers, proof and payment plans you control.`},
 ];
}
export function salesActions(signals:Signal[]){
 const areas=new Set(signals.map(s=>s.area)); const out:string[]=[];
 if(areas.has('Sales'))out.push('Contact hot buyers today with approach plan.');
 if(areas.has('Takeovers'))out.push('Pitch companies being acquired / acquiring — new budgets and teams.');
 if(areas.has('Inflation'))out.push('Add money-saving angle and smaller starter price you set.');
 if(areas.has('Online signals'))out.push('Post content answering trending complaints; run competitor-review search.');
 if(areas.has('Markets'))out.push('Target funded/growing companies in Investors and more.');
 if(!out.length)out.push('Run the searches, save signals, then act on the strongest area.');
 return out;
}

export interface PredictionMeta { topic: string; autoDaily: boolean; lastAutoDate: string }
export const DEFAULT_PREDICTION_META: PredictionMeta = { topic: '', autoDaily: true, lastAutoDate: '' };

export function signalKey(s: Signal): string {
  return (s.url ? s.url.replace(/[?#].*$/, '') : s.title).trim().toLowerCase();
}
/** Merge fresh evidence into saved signals: dedupe by link/title,
 *  newest first, capped so the account copy stays small. */
export function mergeSignals(existing: Signal[], fresh: Signal[], cap = 120): { signals: Signal[]; added: number } {
  const seen = new Set(existing.map(signalKey));
  const added = fresh.filter((s) => s.title && !seen.has(signalKey(s)));
  const signals = [...added, ...existing]
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
    .slice(0, cap);
  return { signals, added: added.length };
}
/** Daily auto-refresh is due when enabled and not yet run today. */
export function dailyRefreshDue(meta: PredictionMeta, today: string): boolean {
  return meta.autoDaily && meta.lastAutoDate !== today;
}
/** Short search words per area for public news sources (HN/Dev.to). */
export function predictionNewsQueries(topic: string): { area: PredictionArea; query: string }[] {
  const t = cleanInline(topic) || 'business';
  return [
    { area: 'Markets', query: `${t} market funding growth` },
    { area: 'Inflation', query: `inflation interest rates prices ${t}` },
    { area: 'Takeovers', query: `${t} acquisition merger takeover` },
    { area: 'Sales', query: `${t} hiring buyers demand` },
    { area: 'World news', query: `economy policy ${t}` },
    { area: 'Online signals', query: `${t} trending complaints reviews` },
  ];
}
export function signalFromNews(title: string, source: string, url: string, date: string, area: PredictionArea): Signal {
  return { title: cleanInline(title), source, url, date, area: classifySignal(title) === 'World news' ? area : classifySignal(title) };
}
