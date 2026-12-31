import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { hostedHealth, isWeakerReport, pickStrongestSavedReport, plainGroupLabel, plainSearchLabel, priorityKeywords, removeSocialQueueItem, shouldSaveReport, sortSavedReports } from './continueBuild';
import { plainReason } from './approach';
import { isOpen, type Grant } from './grants';

const report = (passed: number, readable: number) => ({
  score: passed * 10,
  checks: Array.from({ length: 24 }, (_, i) => ({ status: i < passed ? 'pass' : i < readable ? 'warn' : 'unknown' })),
});

test('strongest saved analyser report stays default over newer fragmented report', () => {
  const strong = { url: 'https://bestieconnect.com.ng', score: 50, created_at: '2026-12-30', report: report(5, 5) };
  const weak = { url: 'https://bestieconnect.com.ng', score: 10, created_at: '2026-12-31', report: report(1, 2) };
  assert.equal(pickStrongestSavedReport([weak, strong]), strong);
  assert.equal(isWeakerReport(weak.report, strong.report), true);
  assert.equal(shouldSaveReport({ readableChecks: 2, totalChecks: 24, existingSameUrl: false, fromSavedSetupText: false, existingReadableChecks: 5 }).save, false);
});

test('recommended labels are plain everywhere', () => {
  assert.equal(plainGroupLabel('Users'), 'People asking');
  assert.equal(plainGroupLabel('Communities'), 'Groups');
  assert.equal(plainSearchLabel('site:reddit.com USERS COMMUNITIES "scholarship scholarship" OR help'), 'People groups scholarship or help');
  assert.doesNotMatch(plainSearchLabel('public indexed users'), /indexed|users/i);
});

test('finish setup notes use plain words', () => {
  assert.doesNotMatch(hostedHealth({ tokenHashSet: false, workspaces: 0, scopes: [] }).note, /token hash|allowlist|scopes|server secrets/i);
  const setup = readFileSync('src/pages/SetupCentre.tsx', 'utf8')
    .split('\n').filter((line) => !line.startsWith('import ')).join('\n');
  assert.doesNotMatch(setup, /migration 001|Supabase|token hash|allowlisted|Webhook checks|Social adapters/);
  assert.match(setup, /Remove from queue/);
});

test('social queue item can be removed', () => {
  assert.deepEqual(removeSocialQueueItem(['test', 'keep'], 0), ['keep']);
});

test('grants open now excludes opens soon', () => {
  const base = { rank: '', tier: '', program: 'Awesome', funder: '', focus: '', amount: '$1,000', decision_timeline: '', eligibility: 'Worldwide', nigeria_eligible: 'yes', individual_eligible: 'yes', application_effort: '', fit_for_ufuoma: '', fit_notes: '', url: 'https://example.org', date_checked: '2026-12-31', status_open_closed_unknown: 'open' } as Grant;
  assert.equal(isOpen({ ...base, rolling_or_deadline: 'Opens 1 Jan, closes 10 Jan 2027' }, new Date('2026-12-31T00:00:00Z')), false);
  assert.equal(isOpen({ ...base, rolling_or_deadline: 'Opens 1 Jan, closes 10 Jan 2027' }, new Date('2027-01-01T00:00:00Z')), true);
});

test('normal UI tech talk and counts are consistent in source', () => {
  const leads = readFileSync('src/pages/Leads.tsx', 'utf8');
  const jobs = readFileSync('src/pages/Jobs.tsx', 'utf8');
  const revenue = readFileSync('src/pages/Revenue.tsx', 'utf8');
  const css = readFileSync('src/index.css', 'utf8');
  assert.match(leads, /Matches your offer/);
  assert.doesNotMatch(jobs, /\{plainSearchName\(q\.query\)\}/);
  assert.match(revenue, /Outreach to approve \(\{approvableDrafts\.length\}\)/);
  assert.match(css, /Polish phone audit/);
});

test('analyser default is strongest report for own website, not another site', () => {
  const bestieStrong = { url: 'https://bestieconnect.com', score: 100, created_at: '2026-12-30T10:00:00Z', report: report(5, 5) };
  const bestieWeak = { url: 'https://bestieconnect.com.ng', score: 50, created_at: '2026-12-31T10:00:00Z', report: report(1, 2) };
  const leadAgent = { url: 'https://lead-agent.pages.dev', score: 51, created_at: '2026-12-31T12:00:00Z', report: report(12, 24) };
  const own = (r: { url: string }) => /bestieconnect\.com/.test(r.url);
  assert.equal(pickStrongestSavedReport([leadAgent, bestieWeak, bestieStrong], own), bestieStrong);
  assert.deepEqual(sortSavedReports([bestieWeak, leadAgent, bestieStrong], own),
    [bestieStrong, bestieWeak, leadAgent]);
  const analyser = readFileSync('src/pages/Analyser.tsx', 'utf8');
  assert.match(analyser, /rowMatches\(row, ownWebsite, list\)/);
  assert.match(analyser, /rowMatches\(row, main\.url, businesses\)/);
  assert.match(analyser, /sortedSaved\.map/);
  assert.doesNotMatch(analyser, /our offer|our topic|our project/);
});

test('priority keywords fall back to saved workspace setup', () => {
  assert.deepEqual(priorityKeywords([], ['remote team workload', 'burnout prevention']),
    ['remote team workload', 'burnout prevention']);
  assert.deepEqual(priorityKeywords(['employee wellbeing app'], ['employee wellbeing app', 'burnout watch']),
    ['employee wellbeing app', 'burnout watch']);
});

test('why relevant and revenue grammar are plain', () => {
  assert.equal(plainReason('Found via server search'), '');
  assert.equal(plainReason('Relevance +9: matches burnout, workload'),
    'Matches your offer: burnout, workload');
  assert.doesNotMatch(plainReason('Intent +25: explicit request language'), /\+\d|server/i);
  const revenue = readFileSync('src/pages/Revenue.tsx', 'utf8');
  assert.match(revenue, /still needs filling first and is not counted/);
});
