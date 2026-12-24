import { test } from 'node:test';
import assert from 'node:assert/strict';
import { portalDeadlinePlan, seoOpportunities, snapshotDiff, anonymisedLearning, mcpReadiness, publicSourcePack, deletionPlan, areaOutlook, predictionBrief, jobMatch, pitchVariants } from './salesBoost';
import { parseResume } from './jobFinder';

test('portal deadlines sorted with ics', () => {
  const r = portalDeadlinePlan('Grant B 2027-02-01\nGrant A 15 Jan 2027\nOld 2026-01-01', '2026-12-24');
  assert.match(r.lines[0], /Old.*passed/);
  assert.match(r.lines[1], /Grant A.*22 day/);
  assert.match(r.ics, /DTSTART;VALUE=DATE:20270115/);
  assert.doesNotMatch(r.ics, /20260101/);
});
test('seo opportunities', () => {
  const out = seoOpportunities('Query,Clicks,Impressions,CTR,Position\nlead tool,5,400,1.2,8\ncrm,30,500,6,3');
  assert.match(out[0], /Striking distance/);
  assert.match(out[1], /Protect/);
});
test('snapshot diff price change', () => {
  const r = snapshotDiff('Pro plan $20 monthly basic', 'Pro plan $30 monthly advanced automation');
  assert.ok(r.score >= 35);
  assert.match(r.lines.join(' '), /Prices changed/);
});
test('anonymised learning held under 5', () => {
  assert.match(anonymisedLearning({ workspaces: 3, relevant: 9, notRelevant: 1, wrongAudience: 0 })[0], /Held back/);
  assert.match(anonymisedLearning({ workspaces: 6, relevant: 9, notRelevant: 1, wrongAudience: 0 })[0], /90%/);
});
test('mcp readiness + source pack + deletion', () => {
  assert.match(mcpReadiness('search_leads tool\nexport_csv tool').join(' '), /Ready: Search/);
  assert.equal(publicSourcePack('crm').length, 5);
  assert.match(deletionPlan({ leads: 4, searches: 2, syncedFields: 3 })[0], /4 lead/);
});
test('area outlook direction + brief', () => {
  const sig = [
    { title: 'Market growth surge, hiring demand', source: 'HN', date: '2026-12-24', url: 'https://x', area: 'Markets' as const },
    { title: 'Inflation fall fear, layoff cuts', source: 'News', date: '2026-12-23', url: '', area: 'Inflation' as const },
  ];
  const o = areaOutlook(sig);
  assert.equal(o.find((x) => x.area === 'Markets')?.direction, 'Rising');
  assert.equal(o.find((x) => x.area === 'Inflation')?.direction, 'Cooling');
  assert.match(predictionBrief('SaaS', sig, 'Medium', 40), /Not financial advice/);
});
test('job match honest', () => {
  const p = parseResume('Ada Lovelace\nCustomer support with Zendesk and Shopify, 5 years');
  const m = jobMatch(p, 'Need Zendesk, Shopify and Salesforce experience');
  assert.equal(m.score, 50);
  assert.ok(m.missing.includes('salesforce'));
});
test('pitch variants completeness', () => {
  const v = pitchVariants({ business: 'Lead Agent', website: 'lead-agent.pages.dev', audience: 'founders', problem: 'finding customers', solution: 'finds buyers daily', proof: '', price: '', nextStep: '', client: 'Ada' });
  assert.equal(v.completeness, 50);
  assert.deepEqual(v.missing, ['proof', 'price', 'nextStep']);
  assert.match(v.whatsapp, /Ada/);
  assert.doesNotMatch(v.thirtySecond, /Proof:/);
});
