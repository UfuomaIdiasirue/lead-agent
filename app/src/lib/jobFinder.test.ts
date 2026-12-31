import test from 'node:test'; import assert from 'node:assert/strict';
import {parseResume,buildResume,boardMatches,annotationMatches,applicationPack,pitchSlides,pitchHtml} from './jobFinder';
test('resume parse/build',()=>{const p=parseResume('Ada Lovelace\nCustomer Support Specialist\nada@example.com +234 800 000 0000\n5 years Zendesk WordPress Shopify\n- Resolved 100 tickets weekly');assert.equal(p.email,'ada@example.com');assert.ok(p.skills.includes('zendesk'));assert.match(buildResume(p,'Support Lead'),/CORE SKILLS/)});
test('boards include requested',()=>{const b=boardMatches('customer support',['zendesk']);for(const n of ['Wellfound','Upwork','Y Combinator Jobs','LinkedIn Jobs'])assert.ok(b.some(x=>x.name===n));assert.ok(b[0].query.includes('site:'))});
test('annotation sorted no closed',()=>{const a=annotationMatches(['writing']);assert.ok(a.length>10);assert.ok(!a.some(x=>x.name==='Remotasks'))});
test('application pack approve guardrails',()=>{const p=parseResume('Ada\nada@example.com\nZendesk support');const pack=applicationPack(p,'Support','Acme','zendesk role');assert.match(pack.cover,/Acme/);assert.ok(pack.checklist.join(' ').includes('never dodge Connects'))});
test('pitch deck true claims',()=>{const s=pitchSlides({business:'Lead Agent',website:'',audience:'founders',problem:'',solution:'Find customers',proof:'',price:'',nextStep:'',client:''});assert.equal(s.length,7);assert.match(pitchHtml({business:'X',website:'',audience:'',problem:'',solution:'',proof:'',price:'',nextStep:'',client:''}),/Pitch deck/)});

import {dedupeBoards,isClosedJob,normalizeBoardName} from './jobFinder';
test('closed jobs are closed, open jobs are not',()=>{
  assert.equal(isClosedJob({status:'closed-nigeria',entry:'Closed in Nigeria (2024)'}),true);
  assert.equal(isClosedJob({status:'open',deadline:'2020-01-01'}),true);
  assert.equal(isClosedJob({status:'open',deadline:'2999-01-01'}),false);
  assert.equal(isClosedJob({status:'new-growing'}),false);
});
test('board match scores come from match factors, not list position',()=>{
  const support=boardMatches('customer support',['zendesk','wordpress']);
  const design=boardMatches('product designer',['figma','design']);
  // Not a mechanical 100, 98, 96... ladder.
  assert.ok(!support.every((b,i)=>b.score===100-i*2));
  assert.ok(support.every(b=>b.reasons.length>0));
  // Different roles score the same board differently.
  const s=support.find(b=>b.name==='Jobicy')!.score;
  const d=design.find(b=>b.name==='Jobicy')!.score;
  assert.notEqual(s,d);
  // Sorted best first.
  assert.ok(support.every((b,i)=>i===0||support[i-1].score>=b.score));
  const ann=annotationMatches(['writing','support']);
  assert.ok(ann.every(a=>a.reasons.length>0&&a.score<=98));
});
test('same board repeated across sections dedupes',()=>{
  assert.equal(normalizeBoardName('LinkedIn Jobs'),normalizeBoardName('LinkedIn'));
  const shown=boardMatches('customer support',[]).map(b=>b.name);
  const portals=dedupeBoards([{name:'LinkedIn Jobs'},{name:'Greenhouse boards search'},{name:'MyJobMag'}],shown);
  assert.deepEqual(portals.map(p=>p.name),['MyJobMag']);
});
