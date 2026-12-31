import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isJunkLeadName, salesGate } from './salesFocus';
import { pipelineScore, intentSignal } from './pipeline';
import { draftFromSavedProfile, profileMatchesWebsite } from './icpExtract';
import { plainSearchName, searchDedupeKey } from './format';
import { visibleFinds, type DailyFind } from './dailyFinds';
import { isNigeriaRelevantSearch } from './grantCountries';
import { dedupeSortNews, isJobPostingNews, type NewsItem } from './news';
import { buildCopyPack } from './copyStudio';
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

test('recipe and junk names out of Sales, one gated score', () => {
  const recipe = lead({ name: 'Lankeeone recipes' });
  const gate = salesGate(recipe, ev('Lankeeone recipes and cooking ideas.'), 'employee wellbeing', new Date(), 'customers');
  assert.equal(gate.eligible, false);
  assert.notEqual(gate.category, 'sales');
  assert.equal(gate.view.heat, 'Cold');
  assert.ok(gate.view.salesScore <= 25);
  assert.equal(pipelineScore(recipe, ['employee burnout']).score, salesGate(recipe, [], 'employee burnout').view.salesScore);
  assert.doesNotMatch(intentSignal(recipe, 'employee wellbeing'), /High intent/);
  for (const junk of ['Subjects of interest', 'Overalls Aprons', 'Selectsoftwarereviews', 'October', 'Linkedin']) {
    assert.equal(isJunkLeadName(junk), true, junk);
    assert.equal(salesGate(lead({ name: junk }), [], 'wellbeing').eligible, false, junk);
  }
  const buyer = salesGate(lead({ name: 'Acme HR' }),
    ev('We are looking for an employee wellbeing tool, please recommend one.'), 'employee wellbeing');
  assert.equal(buyer.eligible, true);
  assert.ok(buyer.view.salesScore < 100, 'single intent caps below 100');
});

test('saved profile fallback fills company what who keywords', () => {
  const keywords = ['remote team workload', 'team capacity planning', 'HR workload visibility',
    'workload management software', 'employee burnout prevention', 'manager dashboard',
    'remote team management', 'Slack', 'Google Calendar', 'HR software Nigeria',
    'people operations', 'team productivity', 'staff workload', 'capacity planning'];
  const profile = {
    name: 'BestieConnect', website: 'https://bestieconnect.com.ng',
    description: 'BestieConnect shows remote team workload in one place, with capacity and burnout warnings for managers.',
    keywords, whoUses: 'HR managers and remote team leaders', geographies: 'Nigeria',
  };
  assert.equal(profileMatchesWebsite(profile, 'https://bestieconnect.com.ng'), true);
  const draft = draftFromSavedProfile(profile, 'https://bestieconnect.com.ng');
  assert.equal(draft.name, 'BestieConnect');
  assert.ok(draft.description.length > 20);
  assert.match(draft.whoUses, /HR managers/);
  assert.equal(draft.keywords.length, 14);
  assert.ok(draft.keywords.includes('Google Calendar'));
  const start = readFileSync('src/components/StartWithWebsite.tsx', 'utf8');
  assert.match(start, /shownKeywords\.length/);
  assert.doesNotMatch(start, /filter\(k=>!\/\^\(count/);
});

test('plain search names and dedupe keys', () => {
  assert.doesNotMatch(plainSearchName('site:daad.de scholarship Nigeria public indexed pages'), /site:|public indexed/);
  assert.doesNotMatch(plainSearchName('site:reddit.com employee burnout "looking for" OR recommendations'), /site:|OR/);
  assert.equal(searchDedupeKey('HR in Nigeria 2026'), searchDedupeKey('HR managers Nigeria users'));
  assert.equal(searchDedupeKey('remote team workload management software users'),
    searchDedupeKey('remote team workload management software'));
});

test('grants newly found dedupe against confirmed and itself, Nigeria searches', () => {
  const find = (p: Partial<DailyFind>): DailyFind => ({
    id: Math.random().toString(), kind: 'grant', title: 'Grant', url: 'https://x.example/g',
    site: 'x.example', summary: 'For African founders.', amount: '', deadline: null,
    rolling: true, first_seen_at: '2026-12-31', ...p,
  });
  const out = visibleFinds([
    find({ title: 'Liveability Grant 2026', url: 'https://a.example/1' }),
    find({ title: 'Liveability Grant', url: 'https://b.example/2' }),
    find({ title: 'Africa Youth Climate Grant', url: 'https://c.example/3' }),
    find({ title: 'Africa Youth Climate Funding Opportunity', url: 'https://d.example/4' }),
    find({ title: 'Nigerian Founders Grant', url: 'https://e.example/5' }),
  ], { country: 'Nigeria', checkedUrls: [], checkedTitles: ['Liveability Grant', 'Africa Youth Climate Grant'] });
  assert.deepEqual(out.map((f) => f.title), ['Nigerian Founders Grant']);
  assert.equal(isNigeriaRelevantSearch('Grants by world region Middle East and North Africa grant "Middle East" OR MENA Nigeria'), false);
  assert.equal(isNigeriaRelevantSearch('Embassies — all countries Embassy small grants "embassy" small grants Nigeria 2026'), false);
  assert.equal(isNigeriaRelevantSearch('US Embassy grants site:ng.usembassy.gov grants Nigeria'), true);
  assert.equal(isNigeriaRelevantSearch('Nigeria grants apply Africa startup grants'), true);
});

test('news hiring filter and entity dedupe', () => {
  const item = (p: Partial<NewsItem>): NewsItem => ({
    id: Math.random().toString(), title: 'Story', url: 'https://x.example/a',
    source: 'Example', date: '2026-12-31', snippet: '', kind: 'topic', ...p,
  });
  assert.equal(isJobPostingNews(item({ title: 'Curacel Hires New Chief Technology Officer' })), true);
  assert.equal(isJobPostingNews(item({ title: 'Cross-Border Hiring Trends for Remote Teams' })), true);
  assert.equal(isJobPostingNews(item({ title: 'Acme hires 500 people in Lagos as it expands' })), false);
  const out = dedupeSortNews([
    item({ title: 'Dow Jones: SK Hynix shares rise on AI chip demand', url: 'https://a.example/1' }),
    item({ title: 'SK Hynix stock climbs as AI chip demand grows', url: 'https://b.example/2' }),
    item({ title: 'MeetYu launches video dating app for singles', url: 'https://c.example/3' }),
    item({ title: 'MeetYu dating app launches for video singles', url: 'https://d.example/4' }),
    item({ title: 'Gigged.AI raises funding to grow freelance platform', url: 'https://e.example/5' }),
    item({ title: 'Gigged.AI funding round to expand freelance work platform', url: 'https://f.example/6' }),
    item({ title: 'Callosum wins grant for brain research software', url: 'https://g.example/7' }),
    item({ title: 'Callosum brain research software wins new grant', url: 'https://h.example/8' }),
    item({ title: 'Acme opens new office in Lagos', url: 'https://i.example/9' }),
  ]);
  assert.equal(out.length, 5, out.map((o) => o.title).join(' | '));
});

test('social offer long description not placeholder, outreach status guard', () => {
  const pack = buildCopyPack({
    business: 'BestieConnect',
    offer: 'BestieConnect shows remote team workload in one place, with capacity and burnout warnings for managers',
    audience: 'HR managers', pain: 'burnout',
  });
  assert.doesNotMatch(JSON.stringify(pack), /what we offer/);
  const outreach = readFileSync('src/pages/Outreach.tsx', 'utf8');
  assert.match(outreach, /normalizeDraftStatus/);
  assert.match(outreach, /Approve is blocked until you fill/);
  assert.match(outreach, /draftStatus === 'approved' && !draftNotSales/);
});
