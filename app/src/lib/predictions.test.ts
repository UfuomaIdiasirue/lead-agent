import test from 'node:test';import assert from 'node:assert/strict';
import {predictionQueries,classifySignal,confidence,scenarios,salesActions} from './predictions';
test('queries cover areas',()=>assert.equal(predictionQueries('SaaS').length,13));
test('classify',()=>{assert.equal(classifySignal('Company acquisition announced'),'Takeovers');assert.equal(classifySignal('Inflation rises'),'Inflation')});
test('confidence scenarios actions',()=>{const s=[{title:'x',source:'HN',date:new Date().toISOString(),url:'https://x',area:'Sales' as const}];assert.ok(confidence(s).score>0);assert.equal(scenarios('SaaS',s).length,3);assert.ok(salesActions(s)[0].includes('hot buyers'))});
import {mergeSignals,dailyRefreshDue,predictionNewsQueries,signalFromNews,DEFAULT_PREDICTION_META} from './predictions';
test('daily merge dedupe newest cap',()=>{const old=[{title:'A',source:'HN',date:'2026-12-20',url:'https://x/a?utm=1',area:'Sales' as const}];const fresh=[{title:'A again',source:'HN',date:'2026-12-24',url:'https://x/a',area:'Sales' as const},{title:'Inflation rises',source:'News',date:'2026-12-24',url:'https://x/b',area:'Inflation' as const}];const r=mergeSignals(old,fresh);assert.equal(r.added,1);assert.equal(r.signals[0].title,'Inflation rises')});
test('daily due + news queries',()=>{assert.equal(dailyRefreshDue(DEFAULT_PREDICTION_META,'2026-12-24'),true);assert.equal(dailyRefreshDue({...DEFAULT_PREDICTION_META,lastAutoDate:'2026-12-24'},'2026-12-24'),false);assert.equal(predictionNewsQueries('SaaS').length,13);assert.equal(signalFromNews('Big acquisition announced','HN','https://x','2026-12-24','Markets').area,'Takeovers')});
import { wowOutlook } from './predictions';
test('wow outlook concrete, honest, dynamic date',()=>{
  const now=new Date(); const d=now.toISOString().slice(0,10);
  const s=[{title:'Wellbeing buyers looking for help, demand growth',source:'A',date:d,url:'https://a',area:'Sales' as const},{title:'Wellbeing company raised funding, hiring',source:'B',date:d,url:'https://b',area:'Funding' as const}];
  const w=wowOutlook('wellbeing',s,now);
  assert.match(w.headline,/heating up|mixed/); assert.ok(w.moneyWindows.length); assert.equal(w.moves.length,3);
  assert.match(w.disclaimer,/not financial advice/i);
  assert.ok(!predictionQueries('SaaS', new Date('2027-03-01')).some(q=>q.query.includes('December 2026')));
});
import { customerPlan21 } from './predictions';
test('21 day customer plan',()=>{const p=customerPlan21('wellbeing');assert.equal(p.length,4);assert.match(JSON.stringify(p),/Daily/);assert.match(JSON.stringify(p),/Grants/)}); 
import { autoPredictionTopic, fallbackNewsQueries, FRESH_NEWS_TOPIC } from './predictions';
test('auto topic never empty, even with no business',()=>{
  assert.equal(autoPredictionTopic({}).topic, FRESH_NEWS_TOPIC);
  assert.match(autoPredictionTopic({}).source, /no business needed/);
  assert.equal(autoPredictionTopic({workspaceName:'Staycai'}).topic,'Staycai');
  assert.match(autoPredictionTopic({workspaceName:'Staycai'}).source,/workspace/);
  assert.equal(autoPredictionTopic({workspaceName:'My Workspace'}).topic, FRESH_NEWS_TOPIC);
  assert.equal(autoPredictionTopic({workspaceName:'Staycai',businessKeywords:['AI agents','MCP','safety','extra']}).topic,'AI agents, MCP, safety');
  assert.equal(autoPredictionTopic({workspaceName:'Staycai',savedTopic:'fintech Nigeria'}).topic,'fintech Nigeria');
  assert.equal(autoPredictionTopic({savedTopic:'fintech',typed:'  health tech '}).topic,'health tech');
  assert.ok(fallbackNewsQueries().length>=5);
});
import { isFreshDate, hasFreshSignal, hnFreshSearchUrl } from './predictions';
test('predictions fresh: only last 30 days count',()=>{
  const now=new Date('2026-12-25T12:00:00Z');
  assert.equal(isFreshDate('2026-12-24',now),true);
  assert.equal(isFreshDate('2026-11-26',now),true);
  assert.equal(isFreshDate('2026-11-20',now),false);
  assert.equal(isFreshDate('2023-01-01',now),false);
  assert.equal(isFreshDate('2027-06-01',now),false);
  assert.equal(isFreshDate('',now),false);
  assert.equal(hasFreshSignal([{title:'old',source:'HN',date:'2024-01-01',url:'https://x',area:'Sales'}],now),false);
  assert.equal(hasFreshSignal([{title:'new',source:'HN',date:'2026-12-25',url:'https://x',area:'Sales'}],now),true);
  const url=hnFreshSearchUrl('small business funding',now);
  assert.match(url,/search_by_date/); assert.match(url,/numericFilters=created_at_i%3E\d+/);
  const cutoff=Number(decodeURIComponent(url).match(/created_at_i>(\d+)/)![1]);
  assert.ok(Math.abs(cutoff-(now.getTime()/1000-30*86400))<2);
});

import { relevantSignals, isRelevantSignal, sourceLabel, signalLabel, sortSoonestFirst, stockDirection } from './predictions';
test('relevance: only topic-matching headlines count',()=>{
  const s=[
    {title:'Wellbeing budgets rise as employers hire',source:'A',date:'2026-12-30',url:'https://a',area:'Sales' as const},
    {title:'Football team wins cup final',source:'B',date:'2026-12-30',url:'https://b',area:'World news' as const},
    {title:'Well-being apps see demand growth',source:'C',date:'2026-12-30',url:'https://c',area:'Markets' as const},
  ];
  assert.equal(isRelevantSignal('employee wellbeing',s[0]),true);
  assert.equal(isRelevantSignal('employee wellbeing',s[1]),false);
  assert.equal(relevantSignals('employee wellbeing',s).length,2);
  const w=wowOutlook('employee wellbeing',s,new Date('2026-12-31T00:00:00Z'));
  assert.equal(w.freshCount,2);
});
test('confidence capped on thin or irrelevant evidence, grammar',()=>{
  const today=new Date().toISOString().slice(0,10);
  const one=[{title:'Wellbeing demand growth record',source:'Only',date:today,url:'https://a',area:'Sales' as const}];
  const c1=confidence(one,'wellbeing');
  assert.ok(c1.score<=20,String(c1.score));
  assert.match(c1.note,/1 signal matching this topic, 1 fresh, 1 source\./);
  assert.equal(sourceLabel(1),'1 source'); assert.equal(sourceLabel(2),'2 sources');
  assert.equal(signalLabel(1),'1 signal'); assert.equal(signalLabel(3),'3 signals');
  const irrelevant=Array.from({length:30},(_,i)=>({title:`Football result ${i}`,source:`S${i}`,date:today,url:`https://x/${i}`,area:'World news' as const}));
  const c2=confidence(irrelevant,'wellbeing');
  assert.equal(c2.score,0); assert.equal(c2.relevantCount,0); assert.equal(c2.leftOutCount,30);
  const manySameSource=Array.from({length:30},(_,i)=>({title:`Wellbeing demand growth ${i}`,source:'Only',date:today,url:`https://x/${i}`,area:'Sales' as const}));
  assert.ok(confidence(manySameSource,'wellbeing').score<=35);
  const strong=Array.from({length:14},(_,i)=>({title:`Wellbeing demand growth ${i}`,source:`S${i%5}`,date:today,url:`https://x/${i}`,area:'Sales' as const}));
  const cs=confidence(strong,'wellbeing');
  assert.ok(cs.score>60&&cs.score<=85,String(cs.score));
});
test('stock direction ignores other companies news',()=>{
  const today=new Date().toISOString().slice(0,10);
  const sd=stockDirection('Acme',[
    {title:'Rival earnings beat, record profit growth',source:'A',date:today,url:'https://a',area:'Markets' as const},
    {title:'Other takeover wins contract expansion',source:'B',date:today,url:'https://b',area:'Takeovers' as const},
  ]);
  assert.equal(sd.evidence.length,0); assert.equal(sd.confidenceScore,0);
});
test('deadline sort: soonest first, past last',()=>{
  const out=sortSoonestFirst([
    {label:'grant 7d',days:7},{label:'past',days:-2},{label:'opp 1d',days:1},
    {label:'grant 3d',days:3},{label:'unknown',days:null},{label:'today',days:0},
  ]);
  assert.deepEqual(out.map(x=>x.label),['today','opp 1d','grant 3d','grant 7d','past','unknown']);
});
