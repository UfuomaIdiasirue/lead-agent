import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gatedSalesLeads, salesGate } from './salesFocus';
import { normalizeDraftStatus } from './outreach';
import { isNigeriaRelevantSearch } from './grantCountries';
import { visibleFinds, type DailyFind } from './dailyFinds';
import { dedupeSortNews, type NewsItem } from './news';
import { DIRECTORIES } from './directories';
import type { Lead } from './types';

const lead = (p: Partial<Lead>): Lead => ({
  id: '1', workspace_id: 'w', business_id: null, kind: 'organisation', name: 'Acme',
  website_url: 'https://acme.example', domain: 'acme.example', country: null, industry: null,
  classification: 'active_buyer', stage: 'new', score: 100, score_breakdown: {},
  dedup_key: null, metadata: {}, source_keys: [], first_seen_at: '', last_seen_at: new Date().toISOString(),
  created_at: '', updated_at: '', ...p,
});
const ev = (id: string, quote: string) => [{
  id: 'e', workspace_id: 'w', lead_id: id, search_run_id: null, source_key: 'exa',
  url: 'https://x.example', quote, signal_type: null,
  published_at: new Date().toISOString(), retrieved_at: '',
}];

test('blocked recipe/crypto out of gated Sales everywhere, counts agree', () => {
  const recipe = lead({ id: 'r', name: 'Lankeeone' });
  const crypto = lead({ id: 'c', name: 'Obolcryptocoin' });
  const opensea = lead({ id: 'o', name: 'OpenSea' });
  const buyer = lead({ id: 'b', name: 'Acme HR' });
  const evidence = {
    r: ev('r', 'Lankeeone recipes, cooking ideas and dinner recipes.'),
    c: ev('c', 'Obolcryptocoin token sale.'),
    o: ev('o', 'OpenSea NFT marketplace.'),
    b: ev('b', 'We are looking for an employee wellbeing tool, please recommend one.'),
  };
  const gated = gatedSalesLeads([recipe, crypto, opensea, buyer], evidence, 'employee wellbeing');
  assert.deepEqual(gated.map((l) => l.id), ['b']);
  for (const l of [recipe, crypto, opensea]) {
    const gate = salesGate(l, evidence[l.id as keyof typeof evidence], 'employee wellbeing');
    assert.equal(gate.eligible, false, l.name);
    assert.notEqual(gate.category, 'sales', l.name);
  }
  const leadsPage = readFileSync('src/pages/Leads.tsx', 'utf8');
  assert.doesNotMatch(leadsPage, /\{v\.heat\} · sales score/);
  const pipeline = readFileSync('src/pages/Pipeline.tsx', 'utf8');
  assert.match(pipeline, /gatedSalesLeads\(leads, evidence, offer\)/);
  assert.match(pipeline, /dedupeLeads\(list, grouped\)/);
  const home = readFileSync('src/pages/Dashboard.tsx', 'utf8');
  assert.match(home, /gatedSalesLeads\(dedupeLeads\(fresh, grouped\), grouped, offer\)/);
});

test('legacy drafts normalise to Draft, placeholder never approved', () => {
  for (const raw of ['pending_approval', 'awaiting approval', 'ready', 'new', '', null, 'pending']) {
    assert.equal(normalizeDraftStatus(raw, 'Hi Ada'), 'draft', String(raw));
  }
  assert.equal(normalizeDraftStatus('approved', 'Hi [Name]'), 'draft');
  assert.equal(normalizeDraftStatus('sent_manually', 'Hi [Name]'), 'draft');
  assert.equal(normalizeDraftStatus('approved', 'Hi Chariti'), 'approved');
  const outreach = readFileSync('src/pages/Outreach.tsx', 'utf8');
  assert.match(outreach, /normalizeDraftStatus\(d\.status, d\.body\)/);
  assert.match(outreach, /cannot be approved or marked sent/);
  assert.match(outreach, /leadParam.*never overwritten|never overwritten by the default/s);
  assert.match(outreach, /plainDatesInText\(draft\.body\)/);
});

test('Nigeria searches hide Middle East and crypto, US Embassy Nigeria only', () => {
  assert.equal(isNigeriaRelevantSearch('Middle East embassies grants Nigeria'), false);
  assert.equal(isNigeriaRelevantSearch('crypto grants Nigeria'), false);
  assert.equal(isNigeriaRelevantSearch('US Embassy grants site:state.gov'), false);
  assert.equal(isNigeriaRelevantSearch('US Embassy Nigeria grants site:ng.usembassy.gov'), true);
  assert.equal(isNigeriaRelevantSearch('Nigeria grants Africa apply'), true);
  assert.ok(DIRECTORIES.every((d) => !/public indexed|indexed only/i.test(`${d.name} ${d.category} ${d.bestFor}`)));
  const searches = readFileSync('src/pages/Searches.tsx', 'utf8');
  assert.match(searches, /hidden in the Nigeria view/);
});

test('newly found dedupe against confirmed by title containment', () => {
  const find = (p: Partial<DailyFind>): DailyFind => ({
    id: Math.random().toString(), kind: 'grant', title: 'Grant', url: 'https://x.example/g',
    site: 'x.example', summary: 'For African founders.', amount: '', deadline: null,
    rolling: true, first_seen_at: '2026-12-31', ...p,
  });
  const out = visibleFinds([
    find({ title: 'Mohamed bin Zayed Species Conservation Fund grants', url: 'https://a.example/1' }),
    find({ title: 'Species Conservation Fund by Mohamed bin Zayed', url: 'https://b.example/2' }),
    find({ title: 'Nigerian Founders Grant', url: 'https://c.example/3' }),
  ], { country: 'Nigeria', checkedUrls: [], checkedTitles: ['Mohamed bin Zayed Species Conservation Fund'] });
  assert.deepEqual(out.map((f) => f.title), ['Nigerian Founders Grant']);
});

test('news same entity and source pairs collapse to one', () => {
  const item = (p: Partial<NewsItem>): NewsItem => ({
    id: Math.random().toString(), title: 'Story', url: 'https://x.example/a',
    source: 'Example', date: '2026-12-31', snippet: '', kind: 'topic', ...p,
  });
  const out = dedupeSortNews([
    item({ title: 'Dow Jones: SK Hynix shares rise', url: 'https://dowjones.example/1', source: 'Dow Jones' }),
    item({ title: 'SK Hynix shares climb again', url: 'https://dowjones.example/2', source: 'Dow Jones' }),
    item({ title: 'MeetYu launches dating app', url: 'https://news.example/1', source: 'News' }),
    item({ title: 'MeetYu dating app goes live', url: 'https://news.example/2', source: 'News' }),
    item({ title: 'Gigged.AI raises funding', url: 'https://news.example/3', source: 'News' }),
    item({ title: 'Gigged.AI funding announced', url: 'https://news.example/4', source: 'News' }),
    item({ title: 'Callosum wins grant', url: 'https://news.example/5', source: 'News' }),
    item({ title: 'Callosum grant win reported', url: 'https://news.example/6', source: 'News' }),
    item({ title: 'Acme opens Lagos office', url: 'https://news.example/7', source: 'News' }),
  ]);
  assert.equal(out.length, 5, out.map((o) => o.title).join(' | '));
});

test('analyser links and growth dataset consistency guards', () => {
  const analyser = readFileSync('src/pages/Analyser.tsx', 'utf8');
  assert.match(analyser, /displayUrl=\{displayUrl\}/);
  assert.match(analyser, /fixLinks\(rawPlan\.llmsTxt\)/);
  const growth = readFileSync('src/pages/Growth.tsx', 'utf8');
  assert.match(growth, /dedupeLeads\(biz \? leads\.filter/);
});
