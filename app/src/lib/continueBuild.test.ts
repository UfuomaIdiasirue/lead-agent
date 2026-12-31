import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bestieStatusReturn, bestieTestTask, checkoutEnabled, communityIntake, dedupeAlerts, deletionSafety,
  enforcePlanLimit, exportCompleteness, generateCompetitorAlerts, generateDeadlineReminders, hostedHealth,
  importAnalyticsCsv, importOpportunities, importReviews, mailboxHealth, ownEmailTestDraft, parseCsv,
  rateLimitCheck, scopeAllowed, socialOAuthState, transitionSocial, webhookGate, workspaceAllowed,
} from './continueBuild';

test('hosted access: scopes, allowlist, rate limit, health', () => {
  assert.equal(scopeAllowed(['read_leads'], 'read_leads'), true);
  assert.equal(scopeAllowed(['read_leads'], 'create_message_drafts'), false);
  assert.equal(workspaceAllowed([], 'ws1'), false);
  assert.equal(workspaceAllowed(['ws1'], 'ws2'), false);
  assert.equal(rateLimitCheck([1000, 2000], 3000, 2).allowed, false);
  assert.equal(rateLimitCheck([1000], 70000, 2).allowed, true);
  assert.match(hostedHealth({ tokenHashSet: false, workspaces: 0, scopes: [] }).note, /Setup needed/);
});
test('alerts: 30/14/7/1 reminders, channel fallback, competitor opt-in, dedupe', () => {
  const today = new Date('2027-01-01T00:00:00Z');
  const rows = generateDeadlineReminders([{ name: 'Grant A', date: '2027-01-08' }, { name: 'Grant B', date: '2027-01-20' }],
    today, { email: true, browser: false, mailboxConnected: false });
  assert.equal(rows.length, 1); assert.equal(rows[0].dueDay, 7); assert.equal(rows[0].status, 'queued');
  assert.equal(rows[0].channel, 'inbox'); assert.match(rows[0].note, /alerts inbox instead of email/);
  const browser = generateDeadlineReminders([{ name: 'Grant A', date: '2027-01-02' }], today,
    { email: true, browser: true, mailboxConnected: false });
  assert.equal(browser[0].channel, 'browser');
  assert.equal(generateCompetitorAlerts([{ competitor: 'Rival', change: 'price cut', priority: 'high' }],
    { competitorOptIn: false, browser: true }).length, 0);
  assert.equal(dedupeAlerts([...browser, ...browser]).length, 1);
});
test('social state machine and oauth setup states', () => {
  assert.equal(transitionSocial('draft', 'queue', { connected: true, approved: false }).status, 'draft');
  assert.match(transitionSocial('approved', 'queue', { connected: false, approved: true }).note, /Setup needed/);
  assert.equal(transitionSocial('queued', 'posted', { connected: true, approved: true }).status, 'posted');
  assert.equal(transitionSocial('posted', 'edit', { connected: true, approved: true }).status, 'draft');
  assert.match(socialOAuthState('LinkedIn', { appApproved: false, accountConnected: false }).note, /app approval/);
});
test('billing disabled until prices keys owner-on; webhook gate; limits', () => {
  assert.equal(checkoutEnabled({ proPrice: '', agencyPrice: '', provider: '', keysSaved: false, ownerTurnedOn: false }).enabled, false);
  assert.match(checkoutEnabled({ proPrice: '10', agencyPrice: '30', provider: 'Stripe', keysSaved: true, ownerTurnedOn: false }).note, /Test mode/);
  assert.equal(webhookGate('Stripe', { secretSet: false, signaturePresent: true }).accepted, false);
  assert.equal(webhookGate('Flutterwave', { secretSet: true, signaturePresent: false }).accepted, false);
  assert.equal(enforcePlanLimit('Pro', 10, 10).allowed, false);
});
test('adapters: quoted csv, opportunity dedupe, reviews, analytics', () => {
  assert.equal(parseCsv('Title,Note\n"Grant, One","a ""quote"""')[0].title, 'Grant, One');
  const opps = importOpportunities('FundsforNGOs',
    'Title,Deadline,Countries,Who can apply,URL\nGrant A,2027-02-01,Nigeria,Startups,https://example.org/a\nGrant A,2027-02-01,Nigeria,Startups,https://example.org/a');
  assert.equal(opps.length, 1); assert.equal(opps[0].countries, 'Nigeria');
  assert.equal(importReviews('G2', 'Review\n"Support never replies, broken"\n"Support never replies, broken"').length, 1);
  assert.equal(importAnalyticsCsv('Page,Sessions,Conversions\n/pricing,"1,200",30')[0].sessions, 1200);
});
test('community intake allowlist and buyer gate', () => {
  const ok = communityIntake({ source: 'Telegram', channel: 'founders', allowlist: ['founders'], text: 'Looking for a workload tool, unhappy with ours' });
  assert.equal(ok.allowed, true); assert.match(ok.label, /Possible buyer/);
  assert.equal(communityIntake({ source: 'Reddit', channel: 'x', allowlist: [], text: 'need help' }).allowed, false);
  assert.match(communityIntake({ source: 'Classifieds', channel: 'a', allowlist: ['a'], text: 'Buy now, discount' }).label, /Seller/);
});
test('email verification, bestie test harness, deletion safety', () => {
  assert.equal(mailboxHealth({ connected: true, lastTestOk: true, replySeen: true, optOutSeen: true }).ready, true);
  assert.match(ownEmailTestDraft('me@example.com').body, /STOP/);
  assert.equal(bestieStatusReturn(bestieTestTask('Ada'), 'done').ok, true);
  assert.equal(exportCompleteness(['profile']).complete, false);
  assert.match(deletionSafety({ exportedSections: ['profile'], typed: 'DELETE', sharedOwned: 0, deleteShared: false, signedIn: true }), /missing/);
  assert.equal(deletionSafety({ exportedSections: ['profile','workspaces','leads','searches','drafts','applied','settings'],
    typed: 'DELETE', sharedOwned: 0, deleteShared: false, signedIn: true }), '');
});
import { grantTimingLabel, plainDatesInText, plainSearchLabel, rewriteHostIdempotent, sameEntityStory, shouldSaveReport, strongKeywords } from './continueBuild';
test('re-click: host rewrite, saved report guard, keywords, dates, grant timing, labels, entity story', () => {
  assert.equal(rewriteHostIdempotent('https://bestieconnect.com.ng and bestieconnect.com', 'bestieconnect.com', 'bestieconnect.com.ng'),
    'https://bestieconnect.com.ng and bestieconnect.com.ng');
  assert.equal(shouldSaveReport({ readableChecks: 1, totalChecks: 24, existingSameUrl: true, fromSavedSetupText: true }).save, false);
  assert.deepEqual(strongKeywords(['load busy', 'remote workload', 'team load', 'burnout prevention']), ['remote workload', 'burnout prevention']);
  assert.equal(plainDatesInText('on 2026-10-19T00:00:00.000Z'), 'on 19 Oct 2026');
  assert.match(grantTimingLabel('Opens 4 January, closes 31 January 2027', new Date('2026-12-31T00:00:00Z')), /Opens soon/);
  assert.equal(plainSearchLabel('USERS COMMUNITIES site:reddit.com'), 'People groups');
  assert.equal(sameEntityStory('Callosum raises funding for AI chips', 'Callosum secures funding for AI chip startup'), true);
});
