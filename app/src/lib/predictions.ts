import { cleanInline } from './markdown';
export type PredictionArea='Markets'|'Inflation'|'Takeovers'|'Sales'|'World news'|'Online signals'|'Hiring'|'Funding'|'Product'|'Competitor'|'Geography'|'Seasonal'|'Company stock';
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
  {area:'Hiring' as PredictionArea,query:`${t} companies hiring layoffs expansion December 2026`},
  {area:'Funding' as PredictionArea,query:`${t} funding round raised investment December 2026`},
  {area:'Product' as PredictionArea,query:`${t} product launch new feature release December 2026`},
  {area:'Competitor' as PredictionArea,query:`${t} competitor complaints switching alternative December 2026`},
  {area:'Geography' as PredictionArea,query:`${t} demand growth by country city Africa Europe America December 2026`},
  {area:'Seasonal' as PredictionArea,query:`${t} seasonal demand holiday peak season December 2026`},
  {area:'Company stock' as PredictionArea,query:`${t} company earnings guidance stock news December 2026`},
 ];
}
export function classifySignal(text:string):PredictionArea{
 const t=text.toLowerCase();
 if(/acqui|takeover|merger|buyout/.test(t))return 'Takeovers';
 if(/inflation|interest rate|prices rise|cost of living/.test(t))return 'Inflation';
 if(/stock|shares|earnings|guidance|dividend/.test(t))return 'Company stock';
 if(/hiring|layoff|jobs|recruit/.test(t))return 'Hiring';
 if(/funding|raised|seed|series [a-z]|investment round/.test(t))return 'Funding';
 if(/launch|release|new feature|product/.test(t))return 'Product';
 if(/competitor|rival|switching|complaint/.test(t))return 'Competitor';
 if(/season|holiday|christmas|back.to.school|black friday/.test(t))return 'Seasonal';
 if(/market|investor/.test(t))return 'Markets';
 if(/buyer|budget|looking for|sales|revenue/.test(t))return 'Sales';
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
    { area: 'Hiring', query: `${t} hiring layoffs` },
    { area: 'Funding', query: `${t} funding raised` },
    { area: 'Product', query: `${t} launch release` },
    { area: 'Competitor', query: `${t} competitor switching` },
    { area: 'Geography', query: `${t} demand country growth` },
    { area: 'Seasonal', query: `${t} seasonal holiday demand` },
    { area: 'Company stock', query: `${t} earnings guidance` },
  ];
}
export function signalFromNews(title: string, source: string, url: string, date: string, area: PredictionArea): Signal {
  return { title: cleanInline(title), source, url, date, area: classifySignal(title) === 'World news' ? area : classifySignal(title) };
}

/* ---- Wider predictive suggestions ---- */
export const PREDICTION_SUGGESTIONS = [
  'Company stock direction from news', 'Market demand', 'Inflation and prices', 'Takeovers and mergers',
  'Sales and buyer budgets', 'Hiring and layoffs', 'Funding rounds', 'Product launches',
  'Competitor moves', 'Geography: which country or city is heating up', 'Seasonal demand',
  'Policy and regulation', 'Currency and interest rates', 'Search and social trends',
  'Grant and investor windows', 'Churn and complaint spikes',
] as const;

const STOCK_UP = /beat|beats|growth|record|profit|upgrade|raises guidance|strong demand|expansion|buyback|dividend|wins|contract|approval/i;
const STOCK_DOWN = /miss|misses|loss|downgrade|cuts guidance|layoff|recall|lawsuit|probe|decline|weak demand|debt|bankruptcy|warning/i;
/** News-based direction only — not financial advice, no price target. */
export function stockDirection(company: string, signals: Signal[]) {
  const name = cleanInline(company).toLowerCase();
  const relevant = signals.filter((s) => !name || s.title.toLowerCase().includes(name) || s.area === 'Markets' || s.area === 'Takeovers');
  const up = relevant.filter((s) => STOCK_UP.test(s.title));
  const down = relevant.filter((s) => STOCK_DOWN.test(s.title));
  const direction = up.length > down.length ? 'Leaning up' : down.length > up.length ? 'Leaning down' : 'Mixed / unclear';
  const conf = confidence(relevant);
  return {
    company: cleanInline(company) || 'Company', direction,
    confidenceLabel: conf.label, confidenceScore: conf.score,
    upCount: up.length, downCount: down.length, evidence: relevant.slice(0, 8),
    scenarios: [
      { name: 'Likely', body: direction === 'Leaning up' ? 'Positive news flow continues; watch earnings and guidance for confirmation.' : direction === 'Leaning down' ? 'Negative news flow continues; watch for guidance cuts or restructuring.' : 'Signals conflict; wait for earnings, filings or official announcements.' },
      { name: 'Upside', body: 'New contract, product win, takeover interest or raised guidance could lift sentiment.' },
      { name: 'Downside', body: 'Missed earnings, lawsuit, recall, layoffs or market-wide fear could pull sentiment down.' },
    ],
    salesAngle: direction === 'Leaning up' ? 'Growing company: pitch expansion, hiring and new-team needs.'
      : direction === 'Leaning down' ? 'Cost pressure: pitch money-saving, smaller starter offers and proof.'
      : 'Unclear: research first, sell to the team with a stated problem.',
    disclaimer: 'News sentiment only. Not financial advice. No price prediction or guarantee — check official filings before any money decision.',
  };
}
export function seasonalNote(date = new Date()): string {
  const m = date.getUTCMonth();
  const notes = ['January budgets reset — pitch new-year plans.', 'February: Valentine and early-year campaigns.', 'March: quarter-end budgets — close deals.', 'April: Easter season in many markets; tax season in some.', 'May: mid-year planning starts.', 'June: half-year reviews — prove ROI.', 'July: summer slowdown in some regions; back-to-school prep.', 'August: back-to-school demand rises.', 'September: budgets for next year open.', 'October: Q4 push — holiday campaigns.', 'November: Black Friday and year-end spending.', 'December: holidays, giving, year-end deadlines — close early.'];
  return notes[m];
}
