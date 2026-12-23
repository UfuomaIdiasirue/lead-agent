import { test } from 'node:test';
import assert from 'node:assert';
import { JOB_PORTALS, ANNOTATION_SITES, freshJobQueries, jobScamCheck, applicationSummary, followUpDue, annotationByStatus } from './jobsPortals';
import { icsCalendar, parseFeed, sitemapDiff, ctrOpportunities, kAnonymityCheck, parseMcpTools, mentionSpike, portalRoutes, exportManifest } from './partials2';

test('portals and annotation directory are substantial and honest', () => {
  assert.ok(JOB_PORTALS.length >= 20);
  assert.ok(ANNOTATION_SITES.length >= 20);
  assert.ok(ANNOTATION_SITES.every(a => a.url.startsWith('https://')));
  const remo = ANNOTATION_SITES.find(a => a.name === 'Remotasks')!;
  assert.equal(remo.nigeria, 'no'); assert.equal(remo.status, 'closed-nigeria');
  assert.ok(annotationByStatus('new-growing').length >= 3);
});
test('fresh queries target career pages and worldwide', () => {
  const q = freshJobQueries('customer support', { small: true });
  assert.ok(q.some(x => x.query.includes('site:boards.greenhouse.io')));
  assert.ok(q.every(x => x.query.length > 10));
});
test('scam check flags fees and remotasks nigeria', () => {
  assert.equal(jobScamCheck('Pay registration fee via gift card').risk, 'high');
  assert.ok(jobScamCheck('Remotasks Nigeria account for sale').flags.length >= 1);
  assert.equal(jobScamCheck('Apply on our official careers page').risk, 'low');
});
test('application tracker summary and follow-up', () => {
  const items = [{id:'1',name:'Mercor',url:'https://work.mercor.com',kind:'annotation' as const,stage:'applied' as const,date:'2026-12-01',note:''}];
  assert.equal(applicationSummary(items).applied, 1);
  assert.equal(followUpDue(items[0], '2026-12-23'), true);
});
test('partials2 tools work', () => {
  assert.ok(icsCalendar([{title:'Deadline',dateISO:'2027-01-31'}],'2026-12-23T00:00:00').includes('BEGIN:VEVENT'));
  assert.equal(parseFeed('<rss><item><title>Hi</title><link>https://x.com/1</link><pubDate>Mon</pubDate></item></rss>')[0].title,'Hi');
  assert.equal(sitemapDiff('<loc>https://a.com/1</loc>','<loc>https://a.com/1</loc><loc>https://a.com/2</loc>').added.length,1);
  assert.ok(ctrOpportunities([{query:'crm',clicks:'10',impressions:'1000',position:'3'}])[0].gainClicks > 0);
  assert.equal(kAnonymityCheck([{label:'a',count:3}]).ok,false);
  assert.equal(parseMcpTools('{"result":{"tools":[{"name":"score_lead"}]}}').tools[0],'score_lead');
  assert.ok((mentionSpike(30,[10,10]).ratio ?? 0) >= 2);
  assert.ok(portalRoutes('grant').length >= 8);
  assert.ok(exportManifest([{name:'leads.csv',bytes:10}]).checksum.length === 8);
});
