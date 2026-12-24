import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grantCard, investorCard, jobCard, stageLabel, applicantTypes, NOT_STATED } from './cardFormats';
import type { Evidence, Lead } from './types';

const lead = (p: Partial<Lead>): Lead => ({
  id: '1', workspace_id: 'w', business_id: null, kind: 'opportunity', name: 'X',
  website_url: 'https://official.example/apply', domain: null, country: null,
  industry: null, classification: 'grant', stage: 'new', score: 80,
  score_breakdown: {}, dedup_key: null, metadata: {}, source_keys: [],
  first_seen_at: '', last_seen_at: '', created_at: '', updated_at: '', ...p,
});
const ev = (quote: string): Evidence[] => [{
  id: 'e', workspace_id: 'w', lead_id: '1', search_run_id: null, source_key: 'exa',
  url: 'https://official.example/apply', quote, signal_type: null,
  published_at: null, retrieved_at: '',
}];
const today = new Date(Date.UTC(2026, 11, 24));

test('grant card: eligible countries/people, amount, deadline, requirements, fit, apply link', () => {
  const c = grantCard(lead({ metadata: {
    amount: '$2,400', deadline: '31 Dec 2026', eligibility: 'Independent builders worldwide',
    nigeria_eligible: 'yes', individual_eligible: 'yes', focus: 'AI safety',
    application_effort: 'short form', fit_notes: 'Strong fit',
  } }), [], today);
  assert.equal(c.amount, '$2,400');
  assert.match(c.deadline, /7 days left/);
  assert.match(c.eligibleCountries, /Nigeria: yes/);
  assert.match(c.whoCanApply, /Independent builders worldwide/);
  assert.match(c.whoCanApply, /Individuals: yes/);
  assert.match(c.requirements, /AI safety/);
  assert.equal(c.fit, 'Fit 4/5');
  assert.equal(c.applyUrl, 'https://official.example/apply');
  assert.match(c.nextStep, /Closing soon/);
});

test('grant card from proof text only; unstated fields stay honest', () => {
  const c = grantCard(lead({ website_url: null }),
    ev('Applications open. Grants of $5,000 for NGOs. Open to applicants from Nigeria and Ghana. Deadline 15 Jan 2027.'), today);
  assert.equal(c.amount, '$5,000');
  assert.match(c.deadline, /15 Jan 2027/);
  assert.match(c.whoCanApply, /Nigeria/);
  const bare = grantCard(lead({}), ev('A funding opportunity was announced.'), today);
  assert.equal(bare.amount, NOT_STATED);
  assert.equal(bare.deadline, NOT_STATED);
  assert.equal(bare.eligibleCountries, NOT_STATED);
});

test('investor card is a different format: cheque, stage, focus, geography, pitch link', () => {
  const c = investorCard(lead({ classification: 'investor', metadata: {
    amount: '$100k-$500k', stage: 'pre-seed', focus: 'AI SaaS', country: 'Africa incl. Nigeria',
  } }), [], today);
  assert.equal(c.cheque, '$100k-$500k');
  assert.equal(c.stage, 'pre-seed');
  assert.equal(c.focus, 'AI SaaS');
  assert.match(c.geography, /Nigeria/);
  assert.match(c.deadline, /Rolling/);
  assert.equal(c.pitchUrl, 'https://official.example/apply');
  assert.match(c.nextStep, /pitch/i);
});

test('job card: pay, location, apply link', () => {
  const c = jobCard(lead({ classification: 'job' }),
    ev('Customer support role, $18/hr, remote - worldwide. Zendesk experience required.'));
  assert.match(c.pay, /\$18/);
  assert.match(c.location, /remote/i);
  assert.match(c.nextStep, /never auto-apply/);
});

test('stage labels differ per format, sales unchanged', () => {
  assert.equal(stageLabel('grants', 'customer'), 'Awarded');
  assert.equal(stageLabel('grants', 'sent'), 'Applying');
  assert.equal(stageLabel('investors', 'customer'), 'Funded');
  assert.equal(stageLabel('investors', 'sent'), 'Pitched');
  assert.equal(stageLabel('jobs', 'interested'), 'Interview');
  assert.equal(stageLabel('sales', 'customer'), 'Customer');
});

test('applicant types: person / company / NGO stated clearly, never guessed', () => {
  assert.deepEqual(applicantTypes('Open to NGOs and charities in Africa'), ['NGO / charity']);
  assert.ok(applicantTypes('Individual builders and small companies').includes('Individual / person'));
  assert.ok(applicantTypes('Individual builders and small companies').includes('Company / business'));
  assert.deepEqual(applicantTypes('Applications are open now'), []);
  const c = grantCard(lead({ metadata: {
    eligibility: 'Registered NGOs and community groups', nigeria_eligible: 'yes',
  } }), [], today);
  assert.equal(c.applicantTypes, 'NGO / charity');
  assert.match(c.eligibleCountries, /Nigeria: yes/);
  const bare = grantCard(lead({}), [], today);
  assert.match(bare.applicantTypes, /not stated/i);
});
