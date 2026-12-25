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
  const s=[{title:'Buyers looking for help, demand growth',source:'A',date:d,url:'https://a',area:'Sales' as const},{title:'Company raised funding, hiring',source:'B',date:d,url:'https://b',area:'Funding' as const}];
  const w=wowOutlook('wellbeing',s,now);
  assert.match(w.headline,/heating up|mixed/); assert.ok(w.moneyWindows.length); assert.equal(w.moves.length,3);
  assert.match(w.disclaimer,/not financial advice/i);
  assert.ok(!predictionQueries('SaaS', new Date('2027-03-01')).some(q=>q.query.includes('December 2026')));
});
import { customerPlan21 } from './predictions';
test('21 day customer plan',()=>{const p=customerPlan21('wellbeing');assert.equal(p.length,4);assert.match(JSON.stringify(p),/Daily/);assert.match(JSON.stringify(p),/Grants/)}); 
