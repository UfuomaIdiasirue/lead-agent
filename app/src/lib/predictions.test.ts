import test from 'node:test';import assert from 'node:assert/strict';
import {predictionQueries,classifySignal,confidence,scenarios,salesActions} from './predictions';
test('queries cover areas',()=>assert.equal(predictionQueries('SaaS').length,6));
test('classify',()=>{assert.equal(classifySignal('Company acquisition announced'),'Takeovers');assert.equal(classifySignal('Inflation rises'),'Inflation')});
test('confidence scenarios actions',()=>{const s=[{title:'x',source:'HN',date:new Date().toISOString(),url:'https://x',area:'Sales' as const}];assert.ok(confidence(s).score>0);assert.equal(scenarios('SaaS',s).length,3);assert.ok(salesActions(s)[0].includes('hot buyers'))});
