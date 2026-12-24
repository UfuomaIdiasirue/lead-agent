import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SETUP_WIZARDS, validateSetupField, wizardProgress, setupConfigSnippet, setupChecklistText,
  dohUrl, parseDoh, domainDnsChecks, summariseDns, parseManualListing, parseReplyPaste,
  parseReviewImport, extractDeadline, parsePortalImport, seoCompare, seoActionPlanCsv,
  dueForRecheck, mergeAlerts, anonPayloadGuard, consentReceipt, socialRoutePack,
  extractChannelId, parseYoutubeRss, mcpClientConfigs, localPurgeKeys, accountDeletionPlan,
} from './deepen.ts';
import { parseCsv, seoOpportunities } from './partials.ts';

test('setup wizards cover every setup item incl social + security test, secret names only', () => {
  assert.equal(SETUP_WIZARDS.length, 10);
  assert.ok(SETUP_WIZARDS.some((w) => w.id === 'social-approvals'));
  assert.ok(SETUP_WIZARDS.some((w) => w.id === 'security-test'));
  for (const w of SETUP_WIZARDS) {
    assert.ok(w.steps.length >= 4, w.id);
    const snippet = setupConfigSnippet(w, 'note');
    assert.ok(!/password\s*=\s*\S*(?!paste)/i.test(snippet.replace('paste-your-own-value-in-advanced-setup', '')));
    for (const name of w.secretNames) assert.match(snippet, new RegExp(`${name}=paste-your-own-value`));
    assert.match(setupChecklistText(w, [true]), /\[x\]/);
  }
});
test('setup field validation', () => {
  assert.equal(validateSetupField('domain', 'example.com').ok, true);
  assert.equal(validateSetupField('domain', 'not a domain').ok, false);
  assert.equal(validateSetupField('email', 'a@b.co').ok, true);
  assert.equal(validateSetupField('url', 'http://x.example').ok, false);
  assert.equal(validateSetupField('url', 'https://x.example/pay').ok, true);
  assert.equal(validateSetupField('channel', '@mychannel').ok, true);
  assert.equal(validateSetupField('channel', '@ab').ok, false);
  assert.equal(wizardProgress([true, false], 2).pct, 50);
});
test('dns checks build public queries and summarise honestly', () => {
  assert.match(dohUrl('_dmarc.example.com', 'TXT'), /dns\.google/);
  const checks = domainDnsChecks('https://Example.com/path', 'google');
  assert.ok(checks.some((c) => c.name === '_dmarc.example.com'));
  assert.ok(checks.some((c) => c.name === 'google._domainkey.example.com'));
  const spf = checks.find((c) => c.label.includes('SPF'))!;
  assert.match(summariseDns(spf, parseDoh({ Answer: [{ name: 'example.com.', type: 16, data: '"v=spf1 include:_spf.example.com ~all"' }] })), /SPF found/);
  assert.match(summariseDns(spf, []), /nothing found/);
  assert.deepEqual(parseDoh({}), []);
});
test('paste-imports: listing, reply, reviews, portals', () => {
  const listing = parseManualListing('Need WordPress support help\nBudget $25/hr, remote.\nApply: https://example.com/job or help@example.com', 'Craigslist (pasted by you)');
  assert.equal(listing?.title, 'Need WordPress support help');
  assert.match(listing?.price ?? '', /\$25/);
  assert.equal(listing?.contactInText, 'help@example.com');
  assert.equal(parseManualListing('short', 'x'), null);

  assert.equal(parseReplyPaste('From: a@b.co\nSubject: Re: hello\nPlease unsubscribe me').mood, 'unsubscribe');
  assert.equal(parseReplyPaste('Sounds good, tell me more about pricing').mood, 'interested');
  assert.equal(parseReplyPaste('Not interested, thanks').mood, 'not-interested');
  assert.equal(parseReplyPaste('How much does it cost?').mood, 'question');

  const reviews = parseReviewImport('2 stars — support never replies, switching to an alternative\n\n5 stars — love it, fast and friendly');
  assert.equal(reviews.reviews.length, 2);
  assert.equal(reviews.unhappy.length, 1);
  assert.ok(reviews.unhappy[0].themes.includes('support'));

  assert.equal(extractDeadline('closes 15 Jan 2027'), '2027-01-15');
  const hits = parsePortalImport('AI Grant | https://example.com/g | closes 2027-02-01\nAI Grant | https://example.com/g\nOther Fund https://example.com/o');
  assert.equal(hits.length, 2);
  assert.equal(hits[0].deadline, '2027-02-01');
});
test('seo compare and action plan export', () => {
  const now = parseCsv('Query,Clicks,Impressions,Position\ncrm,10,500,9\nnew term,5,100,12\n');
  const before = parseCsv('Query,Clicks,Impressions,Position\ncrm,40,600,4\n');
  const changes = seoCompare(now, before);
  assert.equal(changes[0].term, 'crm');
  assert.match(changes[0].note, /Falling/);
  assert.match(seoActionPlanCsv(seoOpportunities(now)), /term,impressions/);
});
test('monitoring due list and alert inbox dedupe', () => {
  assert.equal(dueForRecheck(null, 7, '2026-12-23'), true);
  assert.equal(dueForRecheck('2026-12-20', 7, '2026-12-23'), false);
  assert.equal(dueForRecheck('2026-12-01', 7, '2026-12-23'), true);
  const merged = mergeAlerts([{ id: '1', at: '2026-12-22', text: 'A changed', read: false }], ['A changed', 'B changed'], '2026-12-23');
  assert.equal(merged.length, 2);
  assert.equal(merged[0].text, 'B changed');
});
test('anonymised payload guard and consent receipt', () => {
  assert.equal(anonPayloadGuard({ relevantPct: 50 }).ok, true);
  assert.equal(anonPayloadGuard({ email: 'a@b.co' }).ok, false);
  assert.equal(anonPayloadGuard({ note: 'hello' }).ok, false);
  assert.match(consentReceipt(true, '2026-12-23'), /turned ON/);
  assert.match(consentReceipt(false, '2026-12-23'), /turned OFF/);
});
test('social pack, youtube rss, mcp configs, deletion plan', () => {
  const pack = socialRoutePack('crm');
  assert.equal(pack.length, 5);
  assert.ok(pack.every((p) => p.query.includes('site:')));
  assert.equal(extractChannelId('channel UC' + 'a'.repeat(22)), 'UC' + 'a'.repeat(22));
  const rss = parseYoutubeRss('<feed><entry><title>Video one</title><link href="https://youtu.be/1"/><published>2026-12-20T00:00:00Z</published></entry></feed>');
  assert.equal(rss[0].title, 'Video one');
  assert.equal(rss[0].published, '2026-12-20');
  const configs = mcpClientConfigs();
  assert.equal(configs.length, 3);
  assert.ok(configs.every((c) => c.config.includes('paste-your-own-key-here')));
  assert.ok(localPurgeKeys('ws1').every((k) => k.includes('ws1')));
  assert.ok(accountDeletionPlan('Staycai').some((s) => /support confirmation/.test(s)));
});
