import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { salesGate, gatedSalesScore } from './salesFocus';
import { hotLeads } from './revenue';
import { scoreHeadline, type Check } from './analyser';
import { draftFromSavedProfile, extractKeywords, profileMatchesWebsite, urlVariants } from './icpExtract';
import { eligibleCountriesLabel, nigeriaDisplayLabel, splitNigeriaSearches } from './grantCountries';
import { countHiddenFindsForCountry, findCountryStatus, visibleFinds, type DailyFind } from './dailyFinds';
import { dedupeSortNews, isJobPostingNews, type NewsItem } from './news';
import type { Lead } from './types';

const lead = (p: Partial<Lead>): Lead => ({
  id: '1', workspace_id: 'w', business_id: null, kind: 'organisation', name: 'Acme',
  website_url: 'https://acme.example', domain: 'acme.example', country: null, industry: null,
  classification: 'active_buyer', stage: 'new', score: 100, score_breakdown: {},
  dedup_key: null, metadata: {}, source_keys: [], first_seen_at: '', last_seen_at: new Date().toISOString(),
  created_at: '', updated_at: '', ...p,
});
const ev = (quote: string) => [{
  id: 'e', workspace_id: 'w', lead_id: '1', search_run_id: null, source_key: 'exa',
  url: 'https://x.example', quote, signal_type: null,
  published_at: new Date().toISOString(), retrieved_at: '',
}];

test('sales display gate: stored Hot 100 vendor/crypto/exchange excluded', () => {
  const cases: [string, string][] = [
    ['Bidscope', 'Bidscope RFP response software. Book a demo. Our platform helps teams win bids.'],
    ['Fireblocks', 'Fireblocks digital asset custody platform for crypto companies.'],
    ['Jerzy Pi coin', 'Jerzy talks about Pi coin and crypto token mining.'],
    ['Steven Bitget', 'Steven works at Bitget crypto exchange.'],
  ];
  for (const [name, quote] of cases) {
    const l = lead({ name });
    const gate = salesGate(l, ev(quote), 'employee wellbeing remote teams', new Date(), 'customers');
    assert.equal(gate.eligible, false, name);
    assert.equal(gate.hot, false, name);
    assert.notEqual(gate.category, 'sales', name);
    assert.ok(gate.view.salesScore <= 35, `${name} ${gate.view.salesScore}`);
    assert.ok(gatedSalesScore(l, ev(quote), 'employee wellbeing') <= 35, name);
  }
  // Revenue best hot leads uses the same gate.
  const hot = hotLeads(cases.map(([name], i) => lead({ id: String(i), name })), new Date(), 10,
    'employee wellbeing', Object.fromEntries(cases.map(([, q], i) => [String(i), ev(q)])));
  assert.equal(hot.length, 0);
  // Recipe item stays, but Cold and not Hot/outreach-eligible.
  const recipe = salesGate(lead({ name: 'Recipe app' }),
    ev('Our recipe app and meal planner for cooking fans.'), 'employee wellbeing', new Date(), 'customers');
  assert.equal(recipe.view.heat, 'Cold');
  assert.equal(recipe.hot, false);
  // Real intent can be Hot; classification alone cannot.
  const buyer = salesGate(lead({ name: 'Acme HR' }),
    ev('We are looking for an employee wellbeing tool. Please recommend one, budget ready.'),
    'employee wellbeing', new Date(), 'customers');
  assert.equal(buyer.eligible, true);
  assert.equal(buyer.hot, true);
  const noIntent = salesGate(lead({ name: 'Acme' }), ev('Acme has offices and a team page.'),
    'employee wellbeing', new Date(), 'customers');
  assert.equal(noIntent.hot, false);
});

test('analyser score basis: readable checks, no bare 100', () => {
  const mk = (status: Check['status'], i: number): Check => ({
    id: `c${i}`, category: 'Test', label: `Check ${i}`, status,
    evidence: '', fix: '', effort: 'quick', weight: 10,
  });
  const partial = scoreHeadline([
    ...Array.from({ length: 5 }, (_, i) => mk('pass', i)),
    ...Array.from({ length: 19 }, (_, i) => mk('unknown', i + 5)),
  ]);
  assert.equal(partial.label, '5 of 5 readable checks passed · 19 could not be read');
  assert.doesNotMatch(partial.label, /100/);
  const full = scoreHeadline(Array.from({ length: 4 }, (_, i) => mk('pass', i)));
  assert.match(full.label, /100\/100 — 4 of 4 checks passed/);
});

test('analyse fallback helpers: variants, saved profile, junk keywords', () => {
  const variants = urlVariants('https://bestieconnect.com.ng');
  assert.ok(variants.some((v) => v.includes('www.bestieconnect.com.ng')), variants.join(','));
  assert.ok(variants.some((v) => v.startsWith('https://bestieconnect.com.ng')), variants.join(','));
  const profile = {
    name: 'BestieConnect', website_url: 'https://bestieconnect.com.ng',
    description: 'Remote team workload and burnout warnings.',
    icp: { industries: 'HR teams', pains: 'burnout', geographies: 'Nigeria' },
    keywords: ['employee burnout', 'remote teams'],
  };
  assert.equal(profileMatchesWebsite(profile, 'https://www.bestieconnect.com.ng/'), true);
  const draft = draftFromSavedProfile(profile, 'https://bestieconnect.com.ng');
  assert.equal(draft.name, 'BestieConnect');
  assert.ok(draft.description.length > 0);
  assert.ok(draft.keywords.length > 0);
  const kws = extractKeywords(
    'Count towards daily load. Busy teams connect Google. Employee burnout hurts remote teams. '
    + 'Employee burnout and staff wellbeing for remote teams. Staff wellbeing and workload visibility.',
    [], 'https://bestieconnect.com.ng');
  for (const junk of ['count', 'towards', 'toward', 'daily', 'load', 'busy', 'connect', 'google']) {
    assert.ok(!kws.some((k) => k.split(' ').includes(junk)), `${junk} in ${kws.join(',')}`);
  }
});

test('spec guard: example.com hidden, own company from profile', () => {
  const spec = readFileSync('src/pages/Spec.tsx', 'utf8');
  assert.match(spec, /isExampleSite/);
  assert.match(spec, /example\\\.\(com\|org\|net\)/);
  assert.match(spec, /business\?\.website_url/);
  assert.match(spec, /isLeadAgentSite/);
});

test('grants Nigeria label consistency and newly-found filtering', () => {
  const unstated = { eligibility: 'Individuals', nigeria_eligible: 'unknown' };
  assert.match(eligibleCountriesLabel(unstated), /not stated/);
  assert.equal(nigeriaDisplayLabel(unstated), 'Nigeria: Check first');
  assert.equal(nigeriaDisplayLabel({ eligibility: 'African founders' }), 'Nigeria: Can apply');
  assert.equal(nigeriaDisplayLabel({ eligibility: 'Startups in India' }), 'Nigeria: Cannot apply');

  const find = (p: Partial<DailyFind>): DailyFind => ({
    id: Math.random().toString(), kind: 'grant', title: 'Grant', url: 'https://x.example/g',
    site: 'x.example', summary: '', amount: '', deadline: null, rolling: true,
    first_seen_at: '2026-12-31', ...p,
  });
  const finds = [
    find({ title: 'Caribbean artists grant', url: 'https://x.example/caribbean', summary: 'For Caribbean artists.' }),
    find({ title: 'India startup grant', url: 'https://x.example/india', summary: 'For startups based in India.' }),
    find({ title: 'Nigerian founders grant', url: 'https://x.example/nigeria', summary: 'For Nigerian founders.' }),
    find({ title: 'Open grant', url: 'https://x.example/open', summary: 'For early teams.' }),
  ];
  assert.equal(findCountryStatus(finds[0], 'Nigeria'), 'no');
  assert.equal(findCountryStatus(finds[1], 'Nigeria'), 'no');
  assert.equal(findCountryStatus(finds[2], 'Nigeria'), 'yes');
  assert.equal(findCountryStatus(finds[3], 'Nigeria'), 'check');
  const view = { country: 'Nigeria', checkedUrls: [] };
  assert.equal(countHiddenFindsForCountry(finds, view), 2);
  assert.deepEqual(visibleFinds(finds, view).map((f) => f.title),
    ['Nigerian founders grant', 'Open grant']);

  const searches = ['Europe embassy grants', 'Latin America grants', 'Nigeria grants apply',
    'Africa startup grants', 'EU grants call'];
  const split = splitNigeriaSearches(searches, (s) => s);
  assert.deepEqual(split.shown, ['Nigeria grants apply', 'Africa startup grants']);
  assert.equal(split.hidden.length, 3);
});

test('news dedupe: syndicated copies collapse, hiring listings filtered', () => {
  const item = (p: Partial<NewsItem>): NewsItem => ({
    id: Math.random().toString(), title: 'Story', url: 'https://x.example/a',
    source: 'Example', date: '2026-12-31', snippet: '', kind: 'topic', ...p,
  });
  const out = dedupeSortNews([
    item({ title: 'Dow Jones: SK Hynix shares rise on AI chip demand', url: 'https://a.example/1' }),
    item({ title: 'SK Hynix shares rise on AI chip demand - Reuters', url: 'https://b.example/2' }),
    item({ title: 'Gigged.AI raises funding to grow freelance platform', url: 'https://c.example/3' }),
    item({ title: 'Gigged.AI raises funding to grow its freelance platform', url: 'https://d.example/4' }),
    item({ title: 'FlexSys raises $10m to expand battery materials plant', url: 'https://e.example/5' }),
    item({ title: 'FlexSys raises 10 million dollars to expand battery materials plant', url: 'https://f.example/6' }),
    item({ title: 'FlexSys opens new office in Lagos', url: 'https://g.example/7' }),
    item({ title: 'Who Is Actually Hiring in January', url: 'https://h.example/8' }),
    item({ title: 'Acme Opens Recruitment for engineers', url: 'https://i.example/9' }),
    item({ title: 'Acme hires 500 people in Lagos as it expands', url: 'https://j.example/10' }),
  ]);
  assert.equal(out.length, 5, out.map((o) => o.title).join(' | '));
  assert.ok(out.some((o) => /opens new office/.test(o.title)));
  assert.ok(out.some((o) => /hires 500/.test(o.title)));
  assert.equal(isJobPostingNews(item({ title: 'Who Is Actually Hiring' })), true);
  assert.equal(isJobPostingNews(item({ title: 'Company Opens Recruitment drive' })), true);
});
