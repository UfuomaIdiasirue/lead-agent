import assert from 'node:assert/strict';
import test from 'node:test';
import {
  alertChannel, alertChannels, alertEmailBody, alertTelegramText, competitorAlertRows, deadlineAlertRows,
  dedupeAlertRows, dueReminders, readSetupCentreAlerts, secretMatches,
} from '../../../supabase/functions/alerts-worker/lib';

const today = new Date('2027-01-01T06:05:00Z');
const prefs = { email: true, telegram: false, browser: false, competitor: true };

test('alerts worker: only 30/14/7/1 day reminders are due', () => {
  const due = dueReminders([
    { name: 'In 30', date: '2027-01-31' },
    { name: 'In 14', date: '2027-01-15' },
    { name: 'In 7', date: '2027-01-08' },
    { name: 'In 1', date: '2027-01-02' },
    { name: 'In 2', date: '2027-01-03' },
    { name: 'Past', date: '2026-12-31' },
    { name: 'Bad date', date: '2027-02-30' },
    { name: 'In 7', date: '2027-01-08' },
  ], today);
  assert.deepEqual(due.map((d) => d.days), [30, 14, 7, 1]);
});

test('alerts worker: email needs opt-in and connected mailbox, else browser/inbox', () => {
  assert.equal(alertChannel(prefs, true), 'email');
  assert.equal(alertChannel(prefs, false), 'inbox');
  assert.equal(alertChannel({ ...prefs, browser: true }, false), 'browser');
  assert.equal(alertChannel({ email: false, telegram: false, browser: true, competitor: false }, true), 'browser');
  assert.equal(alertChannel({ email: false, telegram: false, browser: false, competitor: false }, true), 'inbox');
});

test('alerts worker: deadline rows dedupe and carry workspace, user and channel', () => {
  const rows = deadlineAlertRows({
    workspaceId: 'ws1', businessId: 'biz1', userId: 'user1',
    deadlines: [{ name: 'Grant A', date: '2027-01-08' }, { name: 'Grant A', date: '2027-01-08' }],
    prefs, mailboxConnected: false, today,
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].channel, 'inbox');
  assert.equal(rows[0].status, 'queued');
  assert.match(rows[0].title, /Grant A closes in 7 days/);
  assert.equal(dedupeAlertRows([...rows, ...rows]).length, 1);
});

test('alerts worker: competitor alerts need opt-in, strong recent competitor lead', () => {
  const leads = [
    { id: 'l1', name: 'Rival Co', score: 90, classification: 'competitor', first_seen_at: '2026-12-31T12:00:00Z' },
    { id: 'l2', name: 'Weak Rival', score: 50, classification: 'competitor', first_seen_at: '2026-12-31T12:00:00Z' },
    { id: 'l3', name: 'Old Rival', score: 95, classification: 'competitor', first_seen_at: '2026-12-20T12:00:00Z' },
    { id: 'l4', name: 'Buyer', score: 95, classification: 'active_buyer', first_seen_at: '2026-12-31T12:00:00Z' },
  ];
  const rows = competitorAlertRows({
    workspaceId: 'ws1', businessId: 'biz1', userId: 'user1', leads,
    prefs, mailboxConnected: true, today,
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].channel, 'email');
  assert.match(rows[0].title, /Rival Co/);
  assert.equal(competitorAlertRows({
    workspaceId: 'ws1', businessId: 'biz1', userId: 'user1', leads,
    prefs: { ...prefs, competitor: false }, mailboxConnected: true, today,
  }).length, 0);
});

test('alerts worker: setup choices read safely, malformed data ignored', () => {
  const setup = readSetupCentreAlerts({
    sync: { setupCentre: { value: {
      alerts: { email: true, browser: 'yes', competitor: true },
      deadlines: [
        { name: ' Grant A ', date: '2027-01-08' },
        { name: '', date: '2027-01-08' },
        { name: 'Bad', date: '08/01/2027' },
        'junk',
      ],
    }, updatedAt: '2027-01-01T00:00:00Z' } },
  });
  assert.deepEqual(setup.alerts, { email: true, telegram: false, browser: false, competitor: true });
  assert.deepEqual(setup.deadlines, [{ name: 'Grant A', date: '2027-01-08' }]);
  assert.equal(readSetupCentreAlerts({ sync: { setupCentre: { value: { alerts: { telegram: true } } } } }).alerts.telegram, true);
  assert.deepEqual(readSetupCentreAlerts(null).deadlines, []);
  assert.deepEqual(readSetupCentreAlerts({ sync: 'junk' }).alerts,
    { email: false, telegram: false, browser: false, competitor: false });
});

test('alerts worker: secret check and email body opt-out wording', () => {
  assert.equal(secretMatches('long-random-secret', 'long-random-secret'), true);
  assert.equal(secretMatches('long-random-secrex', 'long-random-secret'), false);
  assert.equal(secretMatches(null, 'long-random-secret'), false);
  assert.equal(secretMatches('short', 'long-random-secret'), false);
  assert.match(alertEmailBody('Grant A closes in 7 days'), /Turn Email reminders off/);
});

test('alerts worker: Telegram needs opt-in and connected bot chat, channels combine', () => {
  const both = { email: true, telegram: true, browser: false, competitor: true };
  assert.deepEqual(alertChannels(both, { mailboxConnected: true, telegramConnected: true }), ['email', 'telegram']);
  assert.deepEqual(alertChannels(both, { mailboxConnected: false, telegramConnected: true }), ['telegram']);
  assert.deepEqual(alertChannels(both, { mailboxConnected: true, telegramConnected: false }), ['email']);
  assert.deepEqual(alertChannels(both, { mailboxConnected: false, telegramConnected: false }), ['inbox']);
  const rows = deadlineAlertRows({
    workspaceId: 'ws1', businessId: 'biz1', userId: 'user1',
    deadlines: [{ name: 'Grant A', date: '2027-01-08' }],
    prefs: both, mailboxConnected: true, telegramConnected: true, today,
  });
  assert.deepEqual(rows.map((r) => r.channel), ['email', 'telegram']);
  assert.equal(new Set(rows.map((r) => r.dedupe_key)).size, 2);
  assert.equal(dedupeAlertRows([...rows, ...rows]).length, 2);
  assert.match(alertTelegramText('Grant A closes in 7 days'), /Turn Telegram reminders off/);
});
