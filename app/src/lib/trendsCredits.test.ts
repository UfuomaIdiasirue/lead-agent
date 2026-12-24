import test from 'node:test';import assert from 'node:assert';
import {trendQueries,trendContentIdeas,CREDITS} from './trendsCredits';
test('trend queries site',()=>{const q=trendQueries('burnout',['tiktok']);assert.equal(q.length,3);assert.ok(q[0].includes('site:tiktok.com'));assert.ok(trendContentIdeas('AI agents','demo').length>=5)});
test('credits curated',()=>{assert.ok(CREDITS.length>=12);assert.ok(CREDITS.some(c=>/Exa for Open Source/.test(c.name)));assert.ok(CREDITS.every(c=>c.link.startsWith('https://')&&c.eligibility&&c.deadline))});
