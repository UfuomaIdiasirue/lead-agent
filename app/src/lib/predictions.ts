import { cleanInline } from './markdown';
export type PredictionArea='Markets'|'Inflation'|'Takeovers'|'Sales'|'World news'|'Online signals'|'Hiring'|'Funding'|'Product'|'Competitor'|'Geography'|'Seasonal'|'Company stock';
export interface Signal { title:string; source:string; date:string; url:string; area:PredictionArea }
export function predictionQueries(topic:string, now=new Date()){
 const t=cleanInline(topic)||'your market';
 const when=now.toLocaleString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'});
 return [
  {area:'Markets' as PredictionArea,query:`${t} market growth forecast demand ${when}`},
  {area:'Inflation' as PredictionArea,query:`inflation prices interest rates ${t} ${when}`},
  {area:'Takeovers' as PredictionArea,query:`${t} acquisition takeover merger funding ${when}`},
  {area:'Sales' as PredictionArea,query:`${t} buyers hiring budget looking for provider ${when}`},
  {area:'World news' as PredictionArea,query:`world news economy policy affecting ${t} ${when}`},
  {area:'Online signals' as PredictionArea,query:`${t} trending searches complaints reviews switching ${when}`},
  {area:'Hiring' as PredictionArea,query:`${t} companies hiring layoffs expansion ${when}`},
  {area:'Funding' as PredictionArea,query:`${t} funding round raised investment ${when}`},
  {area:'Product' as PredictionArea,query:`${t} product launch new feature release ${when}`},
  {area:'Competitor' as PredictionArea,query:`${t} competitor complaints switching alternative ${when}`},
  {area:'Geography' as PredictionArea,query:`${t} demand growth by country city Africa Europe America ${when}`},
  {area:'Seasonal' as PredictionArea,query:`${t} seasonal demand holiday peak season ${when}`},
  {area:'Company stock' as PredictionArea,query:`${t} company earnings guidance stock news ${when}`},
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
/** "1 source", "2 sources" — never "1 sources". */
export function sourceLabel(count:number):string{
 return `${count} source${count===1?'':'s'}`;
}
export function signalLabel(count:number):string{
 return `${count} signal${count===1?'':'s'}`;
}
const TOPIC_STOP=new Set(['the','and','for','with','your','you','are','from','that','this','into','about','latest','news','today','company','companies','business','small','market','markets','growth','demand','direction','outlook','prediction','predictions']);
function topicTokens(text:string):string[]{
 return cleanInline(text).toLowerCase().replace(/[^a-z0-9]+/g,' ').split(' ')
  .filter(w=>w.length>=3&&!TOPIC_STOP.has(w));
}
function tokensMatch(a:string,b:string):boolean{
 if(a===b)return true;
 // Light stemming: hiring/hire, funding/fund, sales/sale, wellbeing/well.
 const stem=(w:string)=>w.replace(/(ing|ers?|es|ed|s|e)$/,'');
 const sa=stem(a),sb=stem(b);
 if(sa.length>=3&&sa===sb)return true;
 if(sa.length>=4&&sb.length>=4&&(sa.startsWith(sb)||sb.startsWith(sa)))return true;
 return a.length>=5&&b.length>=5&&a.slice(0,5)===b.slice(0,5);
}
/** Keywords that make evidence count for a topic. Generic words alone
 *  ("business news") carry no topic, so they return no keywords. */
export function topicKeywords(topic:string):string[]{
 return [...new Set(topicTokens(topic))];
}
/** Evidence is relevant only when its headline shares a real keyword
 *  with the topic. A topic with no distinctive keyword (blank/generic)
 *  cannot filter, so everything counts — callers pass a real topic. */
export function isRelevantSignal(topic:string,signal:Pick<Signal,'title'>):boolean{
 const keys=topicKeywords(topic);
 if(!keys.length)return true;
 const words=topicTokens(signal.title);
 // Headline words keep stopwords out too, but a keyword may be a plain
 // word in the headline ("sales"), so also check raw headline tokens.
 const raw=cleanInline(signal.title).toLowerCase().replace(/[^a-z0-9]+/g,' ').split(' ').filter(Boolean);
 return keys.some(k=>words.some(w=>tokensMatch(k,w))||raw.some(w=>tokensMatch(k,w)));
}
export function relevantSignals(topic:string,signals:Signal[]):Signal[]{
 return signals.filter(s=>isRelevantSignal(topic,s));
}
/** Confidence from relevant evidence only, capped by how much of it
 *  there is: one thin or off-topic headline can never read as 90/100.
 *  Caps: by relevant count, by independent sources, and by freshness. */
export function confidence(signals:Signal[],topic?:string){
 const relevant=topic?relevantSignals(topic,signals):signals;
 const fresh=relevant.filter(s=>{const d=Date.parse(s.date);return !Number.isNaN(d)&&Date.now()-d>=0&&Date.now()-d<90*86400000}).length;
 const sources=new Set(relevant.map(s=>s.source.trim().toLowerCase()).filter(Boolean)).size;
 const countCap=relevant.length===0?0:relevant.length===1?20:relevant.length===2?32:relevant.length===3?42:relevant.length===4?52:relevant.length===5?60:relevant.length<=7?68:relevant.length<=11?76:85;
 const sourceCap=sources===0?0:sources===1?35:sources===2?55:sources===3?70:85;
 const freshCap=fresh===0?25:fresh===1?40:fresh===2?55:85;
 const raw=relevant.length*6+fresh*4+sources*5;
 const score=Math.max(0,Math.min(raw,countCap,sourceCap,freshCap));
 const leftOut=signals.length-relevant.length;
 return {score,label:score>=60?'Medium-high':score>=35?'Medium':'Low',
  relevantCount:relevant.length,leftOutCount:leftOut,
  note:`Based on ${signalLabel(relevant.length)}${topic?' matching this topic':''}, ${fresh} fresh, ${sourceLabel(sources)}.${leftOut>0?` ${leftOut} headline${leftOut===1?'':'s'} did not match the topic and ${leftOut===1?'was':'were'} left out.`:''} More fresh, independent evidence raises confidence.`};
}
/** Soonest deadline first across mixed lists (grants + opportunities).
 *  Past deadlines never jump the queue: they go last, still in order. */
export function sortSoonestFirst<T extends {days:number|null}>(items:T[]):T[]{
 return [...items].sort((a,b)=>{
  const rank=(d:number|null)=>d===null?2:d<0?1:0;
  const ra=rank(a.days),rb=rank(b.days);
  if(ra!==rb)return ra-rb;
  return (a.days??Number.MAX_SAFE_INTEGER)-(b.days??Number.MAX_SAFE_INTEGER);
 });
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
  return (s.url ? s.url.replace(/[?#].*$/, '').replace(/\/+$/, '') : s.title).trim().toLowerCase();
}
function signalTitleKey(s: Signal): string {
  return cleanInline(s.title).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
/** Merge fresh evidence into saved signals: dedupe by link OR by
 *  normalised headline, newest first, capped so the account copy
 *  stays small. */
export function mergeSignals(existing: Signal[], fresh: Signal[], cap = 120): { signals: Signal[]; added: number } {
  const seen = new Set(existing.flatMap((s) => [signalKey(s), signalTitleKey(s)]));
  const added: Signal[] = [];
  for (const s of fresh) {
    if (!s.title?.trim() || seen.has(signalKey(s)) || seen.has(signalTitleKey(s))) continue;
    seen.add(signalKey(s)); seen.add(signalTitleKey(s)); added.push(s);
  }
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
/** Fresh = published within the last `days` (default 30) and not future-dated.
 *  News search without a date filter returns years-old stories, which made
 *  the outlook say "no fresh evidence" even right after a refresh. */
export function isFreshDate(date: string, now = new Date(), days = 30): boolean {
  const d = Date.parse(date);
  if (Number.isNaN(d)) return false;
  const age = now.getTime() - d;
  return age >= -86400000 && age <= days * 86400000;
}
export function hasFreshSignal(signals: Signal[], now = new Date(), days = 30): boolean {
  return signals.some((s) => isFreshDate(s.date, now, days));
}
/** Hacker News (Algolia) search URL limited to the last `days`, newest first. */
export function hnFreshSearchUrl(query: string, now = new Date(), days = 30): string {
  const cutoff = Math.floor((now.getTime() - days * 86400000) / 1000);
  return `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(query)}&tags=story&hitsPerPage=5&numericFilters=${encodeURIComponent(`created_at_i>${cutoff}`)}`;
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
  // Only headlines that actually name this company count. General market
  // or takeover news about other companies is not evidence for it.
  const nameWords = name.replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w.length >= 2);
  const relevant = !name ? [] : signals.filter((s) => {
    const title = cleanInline(s.title).toLowerCase();
    if (title.includes(name)) return true;
    const words = title.replace(/[^a-z0-9]+/g, ' ').split(' ');
    return nameWords.length > 0 && nameWords.every((w) => words.includes(w));
  });
  const up = relevant.filter((s) => STOCK_UP.test(s.title));
  const down = relevant.filter((s) => STOCK_DOWN.test(s.title));
  const direction = up.length > down.length ? 'Leaning up' : down.length > up.length ? 'Leaning down' : 'Mixed / unclear';
  const conf = confidence(relevant, company);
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

/** Wow-but-honest outlook: one headline, money windows, risks, dated moves.
 *  Every line traces to saved evidence; no invented numbers. */
export function wowOutlook(topic: string, signals: Signal[], now = new Date()) {
  const t = cleanInline(topic) || 'your market';
  // Only headlines matching this topic shape the outlook. Off-topic
  // saved news must not inflate counts, hot areas or confidence.
  const relevant = relevantSignals(t, signals);
  const conf = confidence(signals, t);
  const fresh = relevant.filter((s) => {
    const d = Date.parse(s.date);
    return !Number.isNaN(d) && now.getTime() - d < 30 * 86400000 && d <= now.getTime();
  });
  const upWords = /growth|rise|rising|surge|record|funding|raised|hiring|demand|launch|acqui|expansion|profit|beat|looking for|budget|contract|win/i;
  const downWords = /fall|drop|decline|layoff|cut|inflation|recession|loss|slow|fear|crisis|shutdown|complaint|switching|unhappy/i;
  const up = fresh.filter((s) => upWords.test(s.title));
  const down = fresh.filter((s) => downWords.test(s.title));
  const momentum = !fresh.length ? 'No fresh evidence yet'
    : up.length > down.length + 1 ? 'Heating up'
    : down.length > up.length + 1 ? 'Cooling / risky'
    : 'Mixed — pick your spots';
  const byArea = new Map<string, number>();
  for (const s of fresh) byArea.set(s.area, (byArea.get(s.area) ?? 0) + 1);
  const hotAreas = [...byArea.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([a]) => a);
  const headline = !relevant.length
    ? signals.length
      ? `No saved headlines match ${t} yet. Refresh today for news about this topic — off-topic headlines do not count.`
      : `Add fresh news and Lead Agent will tell you where ${t} money is moving.`
    : momentum === 'Heating up'
      ? `${t} is heating up: ${up.length} fresh growth/buying signals vs ${down.length} warning signals in 30 days. Sell now, while budgets move.`
      : momentum === 'Cooling / risky'
        ? `${t} is cooling: ${down.length} fresh warning signals vs ${up.length} growth signals in 30 days. Sell savings, proof and small starters.`
        : `${t} is mixed: ${up.length} growth vs ${down.length} warning signals in 30 days. Chase only buyers who say they want help.`;
  const moneyWindows: string[] = [];
  if (hotAreas.includes('Sales')) moneyWindows.push('Buyers are asking now — work Sales leads today, same-day replies win.');
  if (hotAreas.includes('Funding')) moneyWindows.push('Fresh funding = fresh budgets. Pitch newly funded teams within 14 days.');
  if (hotAreas.includes('Hiring')) moneyWindows.push('Hiring teams feel pain first. Pitch the new manager / head of department.');
  if (hotAreas.includes('Takeovers')) moneyWindows.push('Takeovers create new owners and budgets. Pitch both sides after the announcement.');
  if (hotAreas.includes('Competitor')) moneyWindows.push('Competitor complaints are switch chances. Reply helpfully where they complained.');
  if (hotAreas.includes('Product')) moneyWindows.push('Launches need users. Offer launch help, content and first-customer finding.');
  if (!moneyWindows.length) moneyWindows.push('Run the fresh searches below and save signals — money windows appear from real evidence.');
  const risks: string[] = [];
  if (hotAreas.includes('Inflation')) risks.push('Prices/rates pressure: lead with money saved and a smaller starter you price.');
  if (down.length >= 3) risks.push(`${down.length} warning headlines in 30 days — qualify budget before long pitches.`);
  if (conf.score < 35) risks.push('Low evidence: treat this as a hunch until more fresh, independent sources agree.');
  if (!risks.length) risks.push('No big risk signal in fresh evidence — still verify budget and need before promising.');
  return {
    headline, momentum, confidenceLabel: conf.label, confidenceScore: conf.score,
    freshCount: fresh.length, upCount: up.length, downCount: down.length, hotAreas,
    moneyWindows, risks,
    moves: [
      { when: 'Next 7 days', do: momentum === 'Heating up' ? 'Contact every Wants-this-now / unhappy lead. Post one helpful answer where buyers ask.' : 'Contact only explicit want/unhappy leads. Ask about budget early.' },
      { when: 'Next 30 days', do: `Run daily searches in ${hotAreas.join(', ') || 'Sales, Funding, Hiring'}; save new signals; drop angles with no replies.` },
      { when: 'Next 90 days', do: 'Double down on the area that produced replies/customers. Re-check this outlook monthly — predictions expire.' },
    ],
    changeMyMind: 'This outlook changes if fresh independent headlines flip the growth/warning balance, or official filings/guidance contradict the news.',
    disclaimer: 'Evidence-based outlook, not financial advice. No guarantee — verify before spending money.',
  };
}

/** 21-day customer plan: daily use that compounds. No sales guarantee —
 *  it maximises real conversations with people who stated a want. */
export function customerPlan21(topic: string) {
  const t = cleanInline(topic) || 'your offer';
  return [
    { days: 'Days 1–3: Aim', steps: [
      `Save setup: who pays for ${t}, 10–15 keywords, one plain sentence.`,
      'Run Sales searches: Wants this now, No system yet, Unhappy — wants better. Save as Daily.',
      'Run Grants + Credits + Jobs once; save grant search as Daily so money deadlines never pass.',
    ]},
    { days: 'Days 4–7: Conversations', steps: [
      'Every morning: Daily brief → hot leads first. Reply/approach same day (approve each message).',
      'Post one helpful answer where buyers ask (Reddit/X/LinkedIn/community). No spam, disclose who you are.',
      'Paste one advert on the Adverts Board free boards that fit your buyers.',
    ]},
    { days: 'Days 8–14: Follow up + proof', steps: [
      'Follow up Day 2 / 4 / 9 cadence. Stop on any no.',
      'Turn every reply into proof: quote, result, screenshot with permission. Add to pitch deck.',
      'Check Predictions money windows weekly; shift searches to the hottest area.',
    ]},
    { days: 'Days 15–21: Close + repeat', steps: [
      'Offer a small starter with a clear price you set and a simple next step. Ask for the sale plainly.',
      'Ask happy replies for referrals. Win back old contacts with one useful update.',
      'Review: which search gave replies? Make it Daily, delete angles with zero replies, repeat 21 days.',
    ]},
  ];
}

/** Topic Predictions uses when the user typed nothing. Never empty:
 *  typed > saved > business keywords > business name > workspace name >
 *  a fresh-news default, so it works with no business profile at all. */
export interface AutoTopicInput {
  typed?: string; savedTopic?: string; businessKeywords?: string[];
  businessName?: string; workspaceName?: string; businessModel?: string;
}
export const FRESH_NEWS_TOPIC = 'small business sales marketing funding hiring';
/**
 * A topic people can read: keyword phrases joined with commas, never run
 * together. Accepts a list or a stored string separated by commas,
 * semicolons or pipes; duplicate phrases are dropped.
 */
export function readablePredictionTopic(topic: string | string[] | null | undefined): string {
  const parts = (Array.isArray(topic) ? topic : String(topic ?? '').split(/[,;|]+/))
    .map((part) => cleanInline(part).replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return [...new Set(parts.map((part) => part.toLowerCase()))]
    .map((lower) => parts.find((part) => part.toLowerCase() === lower)!)
    .join(', ');
}
const GENERIC_WORKSPACE = /^(my )?(workspace|business|company|team|untitled|new workspace|default)$/i;
export function autoPredictionTopic(input: AutoTopicInput): { topic: string; source: string } {
  const typed = cleanInline(input.typed ?? '');
  if (typed) return { topic: typed, source: 'your topic' };
  const saved = cleanInline(input.savedTopic ?? '');
  if (saved) return { topic: saved, source: 'your saved topic' };
  const keywords = (input.businessKeywords ?? []).map((k) => cleanInline(k)).filter(Boolean).slice(0, 3);
  if (keywords.length) return { topic: readablePredictionTopic(keywords), source: 'your business keywords' };
  const biz = cleanInline(input.businessName ?? '');
  if (biz) return { topic: biz, source: 'your business' };
  const ws = cleanInline(input.workspaceName ?? '');
  if (ws && !GENERIC_WORKSPACE.test(ws)) {
    const model = cleanInline(input.businessModel ?? '');
    return { topic: model && model.toLowerCase() !== 'mixed' && !GENERIC_WORKSPACE.test(model) ? readablePredictionTopic([ws, model]) : ws, source: 'your workspace name — no business needed' };
  }
  return { topic: FRESH_NEWS_TOPIC, source: 'fresh business news — no business needed' };
}
/** Broad fresh-news queries used when the topic itself returns little
 *  (e.g. a new workspace name nobody has written about yet), so the
 *  outlook always has real evidence instead of staying empty. */
export function fallbackNewsQueries(): { area: PredictionArea; query: string }[] {
  return [
    { area: 'Sales', query: 'small business sales marketing customers growth' },
    { area: 'Funding', query: 'startup funding raised investment' },
    { area: 'Hiring', query: 'companies hiring expansion jobs' },
    { area: 'Markets', query: 'market growth demand economy' },
    { area: 'Inflation', query: 'inflation interest rates prices economy' },
    { area: 'Takeovers', query: 'acquisition merger takeover company' },
  ];
}
