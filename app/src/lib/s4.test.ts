import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAlerts, csvCell, grantExportRows, isDoNotContact, isDue,
  leadExportRows, nextDue, searchName, toCsv, withSavedMeta,
} from './s4';
import {  grantKey } from './grants';
import { GRANTS } from './grantsData';
import type { Evidence, Lead, Search } from './types';

const mkSearch = (p: Partial<Search>): Search => ({
  id: 's1', workspace_id: 'w', business_id: null, goal_text: 'devs asking for MCP tools',
  mode: 'users', plan: {}, status: 'done', is_saved: true, schedule: null,
  last_run_at: null, created_at: '2026-12-20T00:00:00Z', updated_at: '2026-12-20T00:00:00Z',
  ...p,
});
const now = new Date('2026-12-23T12:00:00Z');

test('schedule due: off/paused never due, never-run due now, daily/weekly intervals', () => {
  assert.equal(nextDue(mkSearch({ schedule: null })), null);
  assert.equal(isDue(mkSearch({ schedule: 'daily', plan: { saved: { paused: true } } }), now), false);
  assert.equal(isDue(mkSearch({ schedule: 'daily' }), now), true); // never run
  const ranYesterday = mkSearch({ schedule: 'daily', last_run_at: '2026-12-22T11:00:00Z' });
  assert.equal(isDue(ranYesterday, now), true);
  assert.equal(isDue(mkSearch({ schedule: 'daily', last_run_at: '2026-12-23T11:00:00Z' }), now), false);
  assert.equal(isDue(mkSearch({ schedule: 'weekly', last_run_at: '2026-12-17T12:00:00Z' }), now), false);
  assert.equal(isDue(mkSearch({ schedule: 'weekly', last_run_at: '2026-12-16T12:00:00Z' }), now), true);
  assert.equal(
    nextDue(mkSearch({ schedule: 'weekly', last_run_at: '2026-12-20T00:00:00Z' }))?.toISOString(),
    '2026-12-27T00:00:00.000Z',
  );
});

test('saved name + meta merge preserves plan', () => {
  const plan = withSavedMeta({ queries: ['a'], sources: ['github'] }, { name: ' MCP watch ', paused: false });
  assert.deepEqual(plan.queries, ['a']);
  assert.equal(searchName(mkSearch({ plan: plan as unknown as Record<string, unknown> })), 'MCP watch');
  assert.equal(searchName(mkSearch({})), 'devs asking for MCP tools');
});

test('csv escaping: commas, quotes, newlines, formula guard', () => {
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('line1\nline2'), '"line1\nline2"');
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell(null), '');
  assert.equal(toCsv([{ a: 1, b: 'x,y' }], ['a', 'b']), 'a,b\r\n1,"x,y"\r\n');
});

const mkLead = (p: Partial<Lead>): Lead => ({
  id: 'l1', workspace_id: 'w', business_id: null, kind: 'person', name: 'Ada, "Dev"',
  website_url: 'https://example.com/post', domain: 'example.com', country: 'Nigeria',
  industry: null, classification: 'high_intent', stage: 'new', score: 72,
  score_breakdown: {}, dedup_key: 'url:x', metadata: {}, source_keys: ['github'],
  first_seen_at: '2026-12-22T00:00:00Z', last_seen_at: '2026-12-22T00:00:00Z',
  created_at: '2026-12-22T00:00:00Z', updated_at: '2026-12-22T00:00:00Z', ...p,
});
const ev: Evidence = {
  id: 'e1', workspace_id: 'w', lead_id: 'l1', search_run_id: null, source_key: 'github',
  url: 'https://example.com/post', quote: 'looking for, "a tool"', signal_type: 'request',
  published_at: null, retrieved_at: '2026-12-22T00:00:00Z',
};

test('lead + grant export rows carry evidence, stage, do-not-contact flag', () => {
  const dnc = [{ match_type: 'name', value: 'ada, "dev"' }];
  assert.equal(isDoNotContact(mkLead({}), dnc), true);
  assert.equal(isDoNotContact(mkLead({}), [{ match_type: 'domain', value: 'other.com' }]), false);
  const rows = leadExportRows([mkLead({})], { l1: [ev] }, dnc);
  assert.equal(rows[0].do_not_contact, 'yes');
  assert.equal(rows[0].evidence_urls, 'https://example.com/post');
  assert.match(toCsv(rows, ['name', 'evidence_quotes']), /"Ada, ""Dev"""/);

  const grantLead = mkLead({
    id: 'g1', classification: 'grant', name: 'BlueDot Rapid — BlueDot',
    metadata: { amount: '$2,400', deadline: 'Rolling', next_action: 'Verify then draft.' },
  });
  const grows = grantExportRows([grantLead, mkLead({})], {}, []);
  assert.equal(grows.length, 1);
  assert.equal(grows[0].amount, '$2,400');
  assert.equal(grows[0].evidence_urls, 'https://example.com/post');
});

test('alerts: due search, failed/done run, new leads, closing tracked grant first', () => {
  const soon = { ...GRANTS[0], program: 'Soon Grant', funder: 'F', status_open_closed_unknown: 'open', rolling_or_deadline: 'Deadline 31 Dec 2026', amount: '$5k' };
  const alerts = buildAlerts({
    searches: [mkSearch({ schedule: 'daily' })],
    runs: [
      { id: 'r1', search_id: 's1', status: 'failed', stats: { error: 'boom' }, started_at: null, finished_at: '2026-12-23T00:00:00Z', created_at: '2026-12-23T00:00:00Z' },
      { id: 'r0', search_id: 's1', status: 'done', stats: { new_leads: 3 }, started_at: null, finished_at: '2026-12-22T00:00:00Z', created_at: '2026-12-22T00:00:00Z' },
    ],
    leads: [mkLead({})],
    grants: [soon],
    trackedGrantKeys: new Set([grantKey(soon)]),
    now,
  });
  const kinds = alerts.map((a) => a.kind);
  assert.ok(kinds.includes('search_due'));
  assert.ok(kinds.includes('run_failed')); // latest run wins over older done
  assert.ok(!kinds.includes('run_done'));
  assert.ok(kinds.includes('new_leads'));
  const grant = alerts.find((a) => a.kind === 'grant_closing');
  assert.match(grant?.detail ?? '', /tracked in this workspace/);
  assert.equal(alerts[0].severity, 'urgent');
  // Paused + off + old data = quiet
  assert.equal(buildAlerts({
    searches: [mkSearch({ schedule: 'daily', plan: { saved: { paused: true } } })],
    runs: [], leads: [], grants: [], trackedGrantKeys: new Set(), now,
  }).length, 0);
});
