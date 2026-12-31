import { test } from 'node:test';
import assert from 'node:assert/strict';
import { companyNameFromDomain, daysLeftLabel, displayName, plural } from './format';
import { cleanCompanyName, draftFromPage, draftFromPastedText, extractKeywords, stripSourceLabels } from './icpExtract';
import { analyseHtml, analyserScore, scoreHeadline, type Check } from './analyser';
import { buildDailyBrief } from './dailyBrief';
import { buildDailyUpdate } from './dailyUpdate';
import { DIRECTORIES } from './directories';
import { angleQueries } from './discoveryAngles';
import { buyerQuality, classify, isNearDuplicate, scoreCandidate, type Candidate, type SearchPlan } from './discovery';
import { isTenderText, leadCategory, salesIntent, salesView } from './salesFocus';
import { countryStatus, isNigeriaEligible, nigeriaLabel, splitByNigeria, whereLabel } from './grantCountries';
import { cleanCountries } from './checkedGrants';
import { dedupeSortNews, isJobPostingNews, type NewsItem } from './news';
import { oppKindLabel, oppNigeriaStatus, oppRoute, type Opportunity } from './opportunities';
import type { Lead } from './types';

const lead = (p: Partial<Lead>): Lead => ({
  id: '1', workspace_id: 'w', business_id: null, kind: 'organisation', name: 'Acme',
  website_url: 'https://acme.example', domain: 'acme.example', country: null, industry: null,
  classification: null, stage: 'new', score: 100, score_breakdown: {},
  dedup_key: null, metadata: {}, source_keys: [], first_seen_at: '', last_seen_at: '',
  created_at: '', updated_at: '', ...p,
});
const ev = (quote: string) => [{
  id: 'e', workspace_id: 'w', lead_id: '1', search_run_id: null, source_key: 'exa',
  url: 'https://x.example', quote, signal_type: null,
  published_at: new Date().toISOString(), retrieved_at: '',
}];

test('plural and days-left grammar', () => {
  assert.equal(plural(1, 'lead'), '1 lead');
  assert.equal(plural(2, 'lead'), '2 leads');
  assert.equal(plural(0, 'lead'), '0 leads');
  assert.equal(plural(1, 'search', 'searches'), '1 search');
  assert.equal(daysLeftLabel(1), '1 day left');
  assert.equal(daysLeftLabel(2), '2 days left');
  assert.equal(daysLeftLabel(0), 'closes today');
  assert.equal(daysLeftLabel(-1), '1 day ago');
  assert.equal(daysLeftLabel(null), 'Deadline not stated');
});

test('displayName casing and company from domain', () => {
  for (const raw of ['Bestieconnect', 'bestieconnect', 'estieConnect', 'BESTIECONNECT']) {
    assert.equal(displayName(raw), 'BestieConnect', raw);
  }
  assert.equal(displayName('lead-agent'), 'Lead Agent');
  assert.equal(companyNameFromDomain('https://bestieconnect.com.ng/about'), 'BestieConnect');
  assert.equal(companyNameFromDomain('lead-agent.pages.dev'), 'Lead Agent');
  assert.equal(companyNameFromDomain('www.staycai.lifestyle'), 'Staycai');
  assert.equal(cleanCompanyName('Company Not found', 'https://bestieconnect.com.ng'), 'BestieConnect');
  assert.equal(cleanCompanyName('Title: Bestieconnect'), 'BestieConnect');
});

test('daily brief/update: no (s) grammar', () => {
  const brief = buildDailyBrief({
    leads: [lead({})], signals: [], today: new Date('2026-12-31T08:00:00Z'),
    deadlines: [{ label: 'Grant X', days: 1, href: '/grants', kind: 'Grant' }],
    dueSearches: 1,
  });
  assert.doesNotMatch(`${brief.headline} ${brief.copyText} ${brief.checklist.join(' ')}`, /\(s\)/);
  assert.match(brief.copyText, /1 day left/);
  const update = buildDailyUpdate({
    leads: [lead({ first_seen_at: new Date().toISOString() })], signals: [],
    dueSearches: 0, closingSoon: 1, lastChecked: new Date().toISOString().slice(0, 10),
    predictionLastRefresh: '',
  });
  assert.doesNotMatch(JSON.stringify(update), /\(s\)|server-side|API/);
  assert.match(update.headline, /1 new lead and 0 fresh prediction signals/);
});

test('analyser parsing: labels stripped, domain name, junk keywords out', () => {
  const text = [
    'Title: Company Not found',
    'URL: https://bestieconnect.com.ng/',
    'Source: https://bestieconnect.com.ng/',
    'Markdown Content:',
    'Employee burnout hurts remote teams. Remote teams need employee burnout support and staff wellbeing.',
    'Staff wellbeing and workload visibility help remote teams. Never early private lead agent never early private.',
    'Never early private lead agent. Employee burnout, staff wellbeing, remote teams, workload visibility.',
  ].join('\n');
  const d = draftFromPastedText(text, 'https://bestieconnect.com.ng/');
  assert.equal(d.name, 'BestieConnect');
  assert.doesNotMatch(`${d.description} ${d.keywords.join(' ')}`, /Title:|URL:|Source:/);
  for (const junk of ['never', 'early', 'private', 'lead', 'agent', 'lead agent', 'title', 'url', 'source']) {
    assert.ok(!d.keywords.includes(junk), `junk keyword: ${junk} in ${d.keywords}`);
  }
  assert.ok(d.keywords.some((k) => k.includes('burnout') || k.includes('wellbeing') || k.includes('remote')),
    d.keywords.join(','));
  assert.equal(stripSourceLabels('Title: Acme\nURL: https://x.example\nReal words here'), 'Acme Real words here');
  // "lead agent" is a real keyword only when analysing Lead Agent itself.
  const own = extractKeywords('Lead Agent lead agent sales leads. Lead Agent finds sales leads.', [], 'https://lead-agent.pages.dev');
  const other = extractKeywords('Lead Agent lead agent sales leads. Lead Agent finds sales leads.', [], 'https://bestieconnect.com.ng');
  assert.ok(!other.includes('lead agent'));
  assert.ok(own.length >= 0); // allowed there, never required
  const page = draftFromPage(
    { title: 'Title: bestieconnect', metaDescription: 'Source: x', headings: [], text },
    'https://bestieconnect.com.ng/', 'test');
  assert.equal(page.name, 'BestieConnect');
});

test('searches data: plain Brave note, no scholarship duplication', () => {
  const brave = DIRECTORIES.find((d) => /Brave/.test(d.name))!;
  assert.doesNotMatch(brave.bestFor, /API|server-side|key/);
  for (const q of angleQueries('scholarships', 'women scholarship', 'Nigeria')) {
    assert.doesNotMatch(q, /scholarship scholarship/i, q);
  }
  assert.ok(angleQueries('scholarships', 'women', 'Nigeria').some((q) => /women scholarship/.test(q)));
});

test('sales gate: tender routed to grants, hot only with real intent', () => {
  const tenderLead = lead({ name: 'City Council tender' });
  const tenderEv = ev('Invitation to bid: request for proposals for staff wellbeing services. Bid deadline 20 Jan 2027.');
  assert.equal(isTenderText(tenderEv[0].quote), true);
  assert.equal(leadCategory(tenderLead, tenderEv, 'customers'), 'grants');
  const tenderView = salesView(tenderLead, tenderEv, 'wellbeing tool');
  assert.equal(tenderView.category, 'grants');
  assert.notEqual(tenderView.heat, 'Hot');
  assert.ok(tenderView.salesScore <= 35);
  assert.match(tenderView.moneyAngle, /Tender/);

  // High stored score + website, but no intent words: never Hot, never 100.
  const noIntent = salesView(lead({ classification: 'active_buyer' }),
    ev('Acme is a company with offices and a team page.'), 'wellbeing tool');
  assert.notEqual(noIntent.heat, 'Hot');
  assert.ok(noIntent.salesScore <= 69, String(noIntent.salesScore));

  // Real intent can be Hot.
  const hot = salesView(lead({ classification: 'active_buyer', score: 90 }),
    ev('We are looking for a wellbeing tool, budget ready, please recommend one.'), 'wellbeing tool');
  assert.equal(hot.heat, 'Hot');
  assert.equal(salesIntent('We have no system yet and do it manually with spreadsheets').hasIntent, true);
  assert.equal(salesIntent('Request for proposals: procurement notice, bid deadline soon').hasIntent, false);
  assert.equal(salesIntent('I am looking for a remote job').hasIntent, false);

  // Off-topic crypto/recipe finds stay low for a wellbeing offer.
  const crypto = salesView(lead({ name: 'Crypto recipe app' }),
    ev('Our crypto token sale and recipe app for meal planner fans.'), 'wellbeing tool');
  assert.ok(crypto.salesScore <= 35, String(crypto.salesScore));
  assert.notEqual(crypto.heat, 'Hot');
});

test('discovery gate: tender classified grant, capped; dedupe variants', () => {
  const cand: Candidate = {
    sourceKey: 'exa', name: 'Council', kind: 'opportunity',
    title: 'Tender: staff wellbeing services', url: 'https://council.example/tender',
    quote: 'Request for proposals for employee wellbeing. Bid deadline 20 Jan 2027. HR manager contact.',
    publishedAt: new Date().toISOString(),
  };
  const plan: SearchPlan = {
    keywords: ['staff wellbeing', 'employee wellbeing'], queries: [], sources: [],
    geography: '', mode: 'customers', generatedAt: '', warnings: [], tooVague: false,
  };
  const quality = buyerQuality(cand, 'customers');
  assert.equal(quality.signal, 'tender');
  assert.equal(quality.buyerSignal, false);
  const score = scoreCandidate(cand, plan);
  assert.ok(score.total <= 35, String(score.total));
  assert.equal(classify(cand, score, 'customers'), 'grant');

  const a = {
    title: 'Women in STEM grants for African researchers — FundsforNGOs',
    quote: 'Applications open for women in STEM research grants in Africa. Deadline soon.',
    url: 'https://fundsforngos.org/women-stem',
  };
  const b = {
    title: 'UNDP Women in STEM research grants Africa',
    quote: 'Women in STEM research grants for African researchers, applications open.',
    url: 'https://undp.org/women-stem',
  };
  assert.equal(isNearDuplicate(a, b), true);
  const different = {
    title: 'Men in agriculture loans for Kenyan farmers',
    quote: 'Loans for farmers in Kenya.',
    url: 'https://example.org/loans',
  };
  assert.equal(isNearDuplicate(a, different), false);
});

test('grants Nigeria logic: explicit only, unstated check-first, no false only', () => {
  const eu = { where: ['EU'], eligibility: 'Startups in the EU only' };
  const med = { eligibility: 'Organisations in the Southern Mediterranean' };
  const asean = { where: ['ASEAN'], eligibility: 'ASEAN startups' };
  const caribbean = { eligibility: 'Artists from the Caribbean' };
  const africa = { where: ['Africa'], eligibility: 'African founders' };
  const worldwide = { eligibility: 'Individuals worldwide' };
  const unstated = { eligibility: 'Individuals', nigeria_eligible: 'unknown' };
  const bluedotLike = { where: ['Nigeria'], eligibility: 'Individuals; Nigeria not on restricted list', nigeria_eligible: 'yes' };
  for (const g of [eu, med, asean, caribbean]) {
    assert.equal(countryStatus(g, 'Nigeria'), 'no', JSON.stringify(g));
    assert.equal(isNigeriaEligible(g), false);
  }
  assert.equal(countryStatus(africa, 'Nigeria'), 'yes');
  assert.equal(countryStatus(worldwide, 'Nigeria'), 'yes');
  assert.equal(countryStatus(unstated, 'Nigeria'), 'check');
  assert.match(nigeriaLabel(unstated), /not stated — check first/);
  assert.doesNotMatch(whereLabel(unstated), /Nigeria/);
  assert.match(whereLabel(unstated), /not stated/);
  // Listing Nigeria is not "Nigeria only" unless only-these-countries is set.
  assert.doesNotMatch(whereLabel(bluedotLike), /only/);
  assert.match(whereLabel({ ...bluedotLike, only: true }), /Nigeria only/);
  const split = splitByNigeria([eu, africa, unstated, worldwide]);
  assert.equal(split.eligible.length, 2);
  assert.equal(split.checkFirst.length, 1);
  assert.equal(split.notEligible.length, 1);
  assert.deepEqual(cleanCountries(['unknown', ' Nigeria ', 'not stated']), ['Nigeria']);
});

test('news: job listings filtered, hiring news kept, duplicates deduped', () => {
  const item = (p: Partial<NewsItem>): NewsItem => ({
    id: Math.random().toString(), title: 'Story', url: 'https://x.example/a',
    source: 'Example', date: '2026-12-31', snippet: '', kind: 'topic', ...p,
  });
  for (const title of ['Remote Jobs this week', 'Audited job postings', 'Who is hiring? January',
    'Viktor Jobs board', 'Latest job listings for engineers']) {
    assert.equal(isJobPostingNews(item({ title })), true, title);
  }
  assert.equal(isJobPostingNews(item({
    title: 'Acme hires 500 people in Lagos as it expands',
    snippet: 'The company announced new offices and hiring plans.',
  })), false);

  const dupes = dedupeSortNews([
    item({ title: 'Bokra raises funding to expand team wellbeing platform', url: 'https://a.example/1', source: 'Aeon' }),
    item({ title: 'Bokra raises funding to expand team wellbeing platform - TeamOhana', url: 'https://b.example/2', source: 'TeamOhana' }),
    item({ title: 'Global Business: First Signal launches new wellbeing platform for teams', url: 'https://c.example/3' }),
    item({ title: 'First Signal launches new wellbeing platform for teams', url: 'https://d.example/4' }),
    item({ title: 'Remote Jobs roundup', url: 'https://e.example/5' }),
    item({ title: 'Acme hires 500 people in Lagos as it expands', url: 'https://f.example/6' }),
  ]);
  assert.equal(dupes.length, 3, dupes.map((d) => d.title).join(' | '));
  assert.ok(dupes.some((d) => /hires 500/.test(d.title)));
});

test('opportunities: plain labels, tender routed to grants', () => {
  assert.equal(oppKindLabel('embassy_grant'), 'Embassy grant');
  assert.equal(oppKindLabel('tender_portal'), 'Tender');
  const opp = (p: Partial<Opportunity>): Opportunity => ({
    kind: 'embassy_grant', name: 'Small grants', org: 'Embassy', focus: 'community',
    stage: '', amount: 'unknown', deadline: 'rolling', eligibility: 'Nigerian NGOs',
    country: 'Nigeria', status: 'open', fit: 50, fit_notes: '', url: 'https://x.example',
    date_checked: '2026-12-31', ...p,
  });
  assert.deepEqual(oppRoute(opp({})), { category: 'grants', label: 'Embassy grant', isTender: false });
  const tender = oppRoute(opp({ kind: 'tender_portal', name: 'Wellbeing services tender' }));
  assert.equal(tender.category, 'grants');
  assert.equal(tender.label, 'Tender');
  assert.equal(tender.isTender, true);
  assert.equal(oppNigeriaStatus(opp({ country: 'EU only', eligibility: 'EU organisations' })), 'no');
  assert.equal(oppNigeriaStatus(opp({ country: 'unknown', eligibility: 'Organisations' })), 'check');
  assert.equal(oppNigeriaStatus(opp({ country: 'Africa', eligibility: 'African NGOs' })), 'yes');
});

test('analyser score headline matches checks passed; plain strings', () => {
  const mk = (status: Check['status'], i: number): Check => ({
    id: `c${i}`, category: 'Test', label: `Check ${i}`, status,
    evidence: '', fix: '', effort: 'quick', weight: 10,
  });
  const checks = [
    ...Array.from({ length: 5 }, (_, i) => mk('pass', i)),
    ...Array.from({ length: 19 }, (_, i) => mk('unknown', i + 5)),
  ];
  const head = scoreHeadline(checks);
  assert.equal(head.passed, 5);
  assert.equal(head.total, 24);
  assert.ok((head.score ?? 100) <= 25, String(head.score));
  assert.match(head.label, /5 of 5 readable checks passed · 19 could not be read/);
  assert.doesNotMatch(head.label, /100/);
  assert.equal(analyserScore(checks), head.score);

  const report = analyseHtml('https://bestieconnect.com.ng/',
    '<html><body><p>Employee burnout and staff wellbeing for remote teams.</p></body></html>',
    { llms: null, robots: null, sitemap: null }, 'Read on 31 Dec 2026.');
  const strings = JSON.stringify(report.checks) + report.sourceNote;
  assert.doesNotMatch(strings, /\(s\)|JSON-LD|FAQPage|og:|CORS|\d{4}-\d{2}-\d{2}T/);
  assert.ok((report.score ?? 100) < 100);
});
