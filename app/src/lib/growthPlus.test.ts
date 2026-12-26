import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifySignal, predictionQueries, seasonalNote, stockDirection, PREDICTION_SUGGESTIONS } from './predictions';
import { DIRECTORIES, directoryMatches } from './directories';
import { deepGrantQueries, grantAnswerHelp, grantExplainer, GRANT_SOURCES } from './grantHelp';
import { evolveScore, evolveSuggestions } from './evolve';
import type { Grant } from './grants';
import type { Lead } from './types';

test('predictions wider areas and stock direction', () => {
  assert.equal(classifySignal('Acme earnings beat, raises guidance'), 'Company stock');
  assert.equal(classifySignal('Company hiring 200, layoffs elsewhere'), 'Hiring');
  assert.equal(classifySignal('Startup raised seed funding round'), 'Funding');
  const areas = predictionQueries('SaaS').map((q) => q.area);
  for (const a of ['Hiring', 'Funding', 'Product', 'Competitor', 'Geography', 'Seasonal', 'Company stock']) assert.ok(areas.includes(a as never), a);
  assert.ok(PREDICTION_SUGGESTIONS.length >= 14);
  const sd = stockDirection('Acme', [
    { title: 'Acme earnings beat, record profit growth', source: 'News', date: '2026-12-23', url: 'https://x.example', area: 'Company stock' },
    { title: 'Acme wins big contract, expansion', source: 'News', date: '2026-12-22', url: 'https://y.example', area: 'Markets' },
  ]);
  assert.equal(sd.direction, 'Leaning up');
  assert.ok(sd.disclaimer.includes('Not financial advice'));
  assert.ok(seasonalNote(new Date('2026-12-24T00:00:00Z')).length > 10);
});

test('directories cover YC Wellfound Fortune500 and search', () => {
  for (const n of ['YC Companies', 'Wellfound', 'Fortune 500', 'OpenVC', 'F6S']) assert.ok(DIRECTORIES.some((d) => d.name === n), n);
  assert.ok(DIRECTORIES.length >= 25);
  assert.ok(directoryMatches('HR software')[0].query.includes('site:ycombinator.com'));
});

const grant: Grant = {
  rank: '1', tier: 'A', program: 'Test Grant', funder: 'Test Fund', focus: 'AI safety',
  amount: '$5,000', decision_timeline: '2 weeks', rolling_or_deadline: 'Deadline 31 Jan 2027',
  eligibility: 'Worldwide, any country', nigeria_eligible: 'yes', individual_eligible: 'yes',
  application_effort: 'Low', fit_for_ufuoma: '5', fit_notes: 'Strong fit', url: 'https://example.org',
  date_checked: '2026-12-24', status_open_closed_unknown: 'open',
};
test('grant explainer, deep queries, truthful answer help', () => {
  const ex = grantExplainer(grant, new Date('2026-12-24T00:00:00Z'));
  assert.ok(ex.what.includes('Test Grant')); assert.ok(ex.amount.includes('$5,000'));
  assert.ok(ex.deadline.includes('day(s) left')); assert.ok(ex.warning.includes('Never pay'));
  const qs = deepGrantQueries('AI safety');
  for (const g of ['Embassies — all countries', 'UN and agencies', 'Private individuals and family foundations', 'Hidden / deep grants', 'Silent and small investors']) assert.ok(qs.some((q) => q.group === g), g);
  assert.ok(qs.some((q) => q.query.includes('openvc.app')));
  assert.ok(qs.some((q) => q.query.includes('site:x.com')));
  assert.ok(qs.some((q) => q.query.includes('site:exa.ai')));
  assert.ok(qs.some((q) => q.group === 'Companies and credits'));
  const monitor = qs.filter((q) => q.group === 'All companies — grant and credits monitor');
  assert.ok(monitor.length >= 6);
  for (const d of ['exa.ai', 'openai.com', 'github.com', 'stripe.com', 'flutterwave.com', 'google.org'])
    assert.ok(monitor.some((q) => q.query.includes(`site:${d}`)), d);
  for (const g of ['FundsforNGOs and NGO grants','Grants by country','Grants for individuals','Grants for organisations','Hidden grants people do not know','University and research grants','Research grants','All directories and search engines','Bidding and tenders'])
    assert.ok(qs.some((q) => q.group === g), g);
  assert.ok(qs.length >= 45, `plenty grants ${qs.length}`);
  assert.ok(qs.filter((q) => q.group === 'Bidding and tenders').every((q) => q.mode === 'bids_tenders'));
  assert.ok(GRANT_SOURCES.some((r) => r.name === 'FundsforNGOs'));
  assert.ok(GRANT_SOURCES.length >= 20);
  assert.ok(qs.filter((q) => q.group === 'Research grants').length >= 10);
  for (const d of ['wellcome.org','erc.europa.eu','nsf.gov','nih.gov','twas.org']) assert.ok(qs.some((q) => q.query.includes(d)), d);
  const partial = grantAnswerHelp('Impact?', { project: 'Tool', who: '', evidence: '', budget: '', timeline: '' });
  assert.equal(partial.ready, false); assert.ok(partial.draft.includes('Never invent'));
  const full = grantAnswerHelp('Impact?', { project: 'Tool', who: 'Builders', evidence: 'Live site', budget: 'API costs', timeline: '6 weeks' });
  assert.equal(full.ready, true);
});

const lead = (p: Partial<Lead>): Lead => ({
  id: '1', workspace_id: 'w', business_id: null, kind: 'organisation', name: 'Acme', website_url: null,
  domain: null, country: null, industry: null, classification: null, stage: 'new', score: 90,
  score_breakdown: {}, dedup_key: null, metadata: {}, source_keys: [], first_seen_at: '2026-12-23',
  last_seen_at: '2026-12-23', created_at: '2026-12-23', updated_at: '2026-12-23', ...p,
});
test('evolve learns from results, approve-first suggestions', () => {
  const s = evolveSuggestions({ leads: [lead({}), lead({ id: '2' }), lead({ id: '3' })], signals: [], feedback: { relevant: 0, notRelevant: 0, wrongAudience: 0 } });
  assert.ok(s.some((x) => x.id === 'hot-queue'));
  assert.ok(s.some((x) => x.id === 'teach'));
  assert.ok(evolveScore({ leads: [lead({ stage: 'customer' })], signals: [], feedback: { relevant: 5, notRelevant: 0, wrongAudience: 0 } }).score >= 40);
});

import { INDUSTRIES, NEXT_RANKED, industryPack } from './industries';
test('industry packs cover crypto fintech sports education and web3 grants', () => {
  const names = INDUSTRIES.map((x) => x.name);
  for (const n of ['Crypto and Web3', 'Fintech', 'Sports', 'Education', 'Web2 and SaaS', 'AI and Data']) assert.ok(names.includes(n), n);
  const web3 = industryPack('Crypto and Web3');
  assert.ok(web3.grants.some((g) => g.label.includes('Gitcoin')));
  assert.ok(web3.searches.length >= 5 && web3.predictions.length >= 5 && web3.jobs.length >= 3);
  assert.ok(web3.templates.length >= 4);
  assert.ok(NEXT_RANKED.length >= 5);
});

import { worldPack, scholarshipQueries, embassyGrantQueries, NEWS_DIRECTORIES, COUNTRY_RANKINGS } from './worldPacks';
test('church small business student packs, scholarships embassies news rankings', () => {
  const names = INDUSTRIES.map((x) => x.name);
  for (const n of ['Church and Nonprofit', 'NGOs and Charities', 'Small Business and Anyone', 'Students and Scholarships']) assert.ok(names.includes(n), n);
  assert.ok(scholarshipQueries('masters').length >= 10);
  assert.ok(embassyGrantQueries('youth').length >= 8);
  assert.ok(NEWS_DIRECTORIES.length >= 10 && COUNTRY_RANKINGS.length >= 10);
  assert.ok(worldPack().length >= 35);
});

import { buildDailyUpdate, DAILY_UPDATE_HONESTY } from './dailyUpdate';
test('daily update new since yesterday and honest limits', () => {
  const u = buildDailyUpdate({
    leads: [lead({ first_seen_at: '2026-12-24T07:00:00Z' }), lead({ id: '9', first_seen_at: '2026-12-20T07:00:00Z' })],
    signals: [{ title: 'Fresh', source: 'HN', date: '2026-12-24', url: 'https://x', area: 'Sales' }],
    dueSearches: 1, closingSoon: 2, lastChecked: '', predictionLastRefresh: '2026-12-23',
    today: new Date('2026-12-24T08:00:00Z'),
  });
  assert.equal(u.newLeads24h, 1); assert.equal(u.freshSignals24h, 1);
  assert.ok(u.areas.some((a) => a.name === 'Grants'));
  assert.ok(DAILY_UPDATE_HONESTY.includes('7:00am Lagos'));
  assert.ok(DAILY_UPDATE_HONESTY.includes('7am cron'));
});

test('NGO pack covers grants donors volunteers partnerships', () => {
  const ngo = industryPack('NGOs and Charities', 'youth empowerment Nigeria');
  const labels = ngo.searches.map((s) => s.label).join(' ');
  for (const w of ['Grants', 'Donors', 'Volunteers', 'Partnerships']) assert.ok(labels.includes(w), w);
  assert.ok(ngo.grants.length >= 5 && ngo.jobs.some((j) => /volunteer/i.test(j.label)));
  assert.ok(ngo.directories.some((d) => /NGO|charity/i.test(d.label)));
});
