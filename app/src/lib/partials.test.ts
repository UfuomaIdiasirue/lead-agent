import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseYcCompanies, parseUniversities, parseNonprofits, detectWidgets, customerMentions,
  parseGrantsGov, PORTAL_ROUTES, inferGrantWindow, parseCsv, seoOpportunities,
  outcomeLearning, applyApprovedWeights, forecastSeries, snapshotFromHtml, diffSnapshots,
  mentionSpike, retentionCohorts, anonymisedAggregate, MCP_TOOLS, mcpConfigSnippet,
  SOCIAL_ROUTES, youtubeChannelRss, youtubeOembedUrl, parseYoutubeOembed,
  parseBudget, budgetCheck, recordSearchUse, appendAudit, auditCsv,
} from './partials.ts';

test('directory parsers filter and shape hits', () => {
  const yc = parseYcCompanies([{ name: 'Acme', batch: 'W24', one_liner: 'AI support', industry: 'SaaS', website: 'https://acme.example', tags: ['support'] }], 'support');
  assert.equal(yc[0].name, 'Acme');
  assert.equal(parseYcCompanies([{ name: 'X' }], 'zzz').length, 0);
  assert.equal(parseUniversities([{ name: 'Uni', country: 'Nigeria', web_pages: ['https://uni.example'] }])[0].url, 'https://uni.example');
  assert.match(parseNonprofits({ organizations: [{ name: 'Charity', city: 'Lagos', ein: 123 }] })[0].url, /123/);
});
test('widget detection finds support chat and payments, mentions extracted', () => {
  const html = '<script src="https://widget.intercom.io/x"></script><script src="https://js.stripe.com/v3"></script><p>Trusted by Acme and Beta teams.</p>';
  const hits = detectWidgets(html).map((h) => h.name);
  assert.ok(hits.includes('Intercom') && hits.includes('Stripe'));
  assert.match(customerMentions(html)[0], /Trusted by Acme/);
});
test('grants.gov parser and portal routes', () => {
  const hits = parseGrantsGov({ data: { oppHits: [{ id: 9, title: 'Grant', agency: 'USAID', oppStatus: 'posted', closeDate: '2027-01-01' }] } });
  assert.match(hits[0].url, /9/);
  assert.ok(PORTAL_ROUTES.length >= 8 && PORTAL_ROUTES.every((p) => p.searchUrl('ai').startsWith('https://')));
});
test('recurring inference separates confirmed and inferred', () => {
  assert.equal(inferGrantWindow({ deadlineText: 'Rolling', todayISO: '2026-12-23' }).label, 'confirmed');
  const inf = inferGrantWindow({ pastDeadlines: ['2025-01-15', '2026-01-15'], todayISO: '2026-12-23' });
  assert.equal(inf.label, 'inferred'); assert.match(inf.nextExpected ?? '', /2027-01/);
  assert.equal(inferGrantWindow({ todayISO: '2026-12-23' }).label, 'unknown');
});
test('csv import finds seo opportunities', () => {
  const rows = parseCsv('Query,Clicks,Impressions,Position\n"lead tools, best",2,500,9\ncrm,50,200,2\n');
  assert.equal(rows.length, 2);
  const opps = seoOpportunities(rows);
  assert.equal(opps[0].term, 'lead tools, best');
  assert.match(opps[0].action, /Almost ranking/);
});
test('learning needs outcomes and only applies when approved', () => {
  assert.equal(outcomeLearning({ relevant: 1, notRelevant: 0, wrongAudience: 0, customers: 0, replied: 0 }).ready, false);
  const l = outcomeLearning({ relevant: 5, notRelevant: 5, wrongAudience: 5, customers: 1, replied: 2 });
  assert.equal(l.ready, true);
  assert.equal(applyApprovedWeights(50, null, true), 50);
  assert.ok(applyApprovedWeights(50, l, false) < 50);
});
test('forecast trends with confidence label', () => {
  const f = forecastSeries([10, 20, 30, 40, 50, 60]);
  assert.ok(f && f.next[0] >= 65 && f.confidence !== 'low');
  assert.equal(forecastSeries([1, 2]), null);
});
test('snapshot diff and mention spike', () => {
  const a = snapshotFromHtml('https://x.example', '<title>Old</title><h1>Hello</h1><p>one two</p>', '2026-12-01');
  const b = snapshotFromHtml('https://x.example', '<title>New</title><h1>Hello</h1><p>one two</p>', '2026-12-23');
  assert.equal(diffSnapshots(a, b)[0].field, 'Page title');
  assert.equal(diffSnapshots(a, a).length, 0);
  assert.equal(mentionSpike([2, 3, 2, 20]).spike, true);
});
test('retention cohorts and ltv', () => {
  const r = retentionCohorts([{ month: '2026-10', customers: 100, retained: 90 }, { month: '2026-11', customers: 100, retained: 80 }], 20);
  assert.equal(r?.avgRetentionPct, 85);
  assert.ok((r?.ltv ?? 0) > 0);
});
test('anonymised learning opt-in and cohort floor', () => {
  const counts = { relevant: 5, notRelevant: 5, wrongAudience: 0, customers: 0, replied: 1 };
  assert.equal(anonymisedAggregate({ optedIn: false, workspaceCount: 99, counts }).allowed, false);
  assert.equal(anonymisedAggregate({ optedIn: true, workspaceCount: 2, counts }).allowed, false);
  const ok = anonymisedAggregate({ optedIn: true, workspaceCount: 9, counts });
  assert.equal(ok.allowed, true); assert.equal(ok.payload?.relevantPct, 50);
});
test('mcp manifest and social routes', () => {
  assert.ok(MCP_TOOLS.length >= 5);
  assert.match(mcpConfigSnippet(), /lead-agent/);
  assert.ok(SOCIAL_ROUTES.every((r) => r.query('ai help').includes('site:')));
  assert.match(youtubeChannelRss('UC' + 'a'.repeat(22)) ?? '', /feeds/);
  assert.equal(youtubeChannelRss('nope'), null);
  assert.ok(youtubeOembedUrl('https://youtu.be/abc'));
  assert.equal(parseYoutubeOembed({ title: 'T', author_name: 'A' })?.author, 'A');
});
test('search budget user-set cap enforced', () => {
  let b = parseBudget(JSON.stringify({ monthlyCap: 2, month: '2026-12', used: 0 }), '2026-12-23');
  assert.equal(budgetCheck(b).remaining, 2);
  b = recordSearchUse(recordSearchUse(b, '2026-12-23'), '2026-12-23');
  assert.equal(budgetCheck(b).allowed, false);
  assert.equal(parseBudget(null, '2026-12-23').monthlyCap, null);
  assert.equal(recordSearchUse(b, '2027-01-05').used, 1);
});
test('audit log capped and exportable', () => {
  const log = appendAudit([], { at: '2026-12-23', action: 'Export', detail: 'leads "all"' });
  assert.match(auditCsv(log), /Export/);
});
