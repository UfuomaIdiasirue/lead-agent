import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicEmails, craftLeadEmail, emailFlowProblem, mailtoHref, EMAIL_CHOICES } from './emailFlow';
const lead = { id:'1', name:'Acme NGO', kind:'organisation', classification:'partner', website_url:'https://acme.org', metadata:{enrichment:{emails:['hello@acme.org']}}, score:80, score_breakdown:{reasons:['fit']}, country:null, industry:null } as never;
const ev = [{ quote:'Contact grants@acme.org for partnerships', url:'https://acme.org/partners' }] as never[];
test('public emails only from enrichment/evidence, never guessed', () => {
  assert.deepEqual(publicEmails(lead, ev).sort(), ['grants@acme.org','hello@acme.org']);
  assert.ok(emailFlowProblem({to:'ceo@acme.org',publicList:publicEmails(lead,ev),approved:true,body:'hi reply stop'})?.includes('never guesses'));
});
test('approve tick + opt-out required', () => {
  const list = publicEmails(lead, ev);
  assert.ok(emailFlowProblem({to:'hello@acme.org',publicList:list,approved:false,body:'hi no thanks'}));
  assert.equal(emailFlowProblem({to:'hello@acme.org',publicList:list,approved:true,body:'hi, reply no thanks'}), null);
});
test('craft + choices + mailto', () => {
  const c = craftLeadEmail(lead, ev, null, 'Ufuoma', true);
  assert.match(c.subject, /Application/); assert.match(c.body, /no thanks/);
  assert.deepEqual(EMAIL_CHOICES.map(x=>x.label), ['Send for me from my mailbox','I send myself','Apply for me','I apply myself']);
  assert.ok(mailtoHref('hello@acme.org','Hi there','Body').startsWith('mailto:hello@acme.org?subject=Hi%20there'));
});
