import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupForMode, runSearchHref, parseRunParams, emptyRunMessage } from './searchRun';

test('grant run link carries mode + autorun (regression: silent nothing)', () => {
  const href = runSearchHref('site:undp.org grant call', 'grants');
  assert.match(href, /mode=grants/);
  assert.match(href, /autorun=1/);
  const p = parseRunParams(new URLSearchParams(href.split('?')[1]));
  assert.equal(p.autorun, true);
  assert.equal(p.group, 'grants');
  assert.equal(p.engine, 'server');
  assert.equal(p.goal, 'site:undp.org grant call');
});

test('modes route to their category, never sales by accident', () => {
  assert.equal(groupForMode('grants'), 'grants');
  assert.equal(groupForMode('embassy_grants'), 'grants');
  assert.equal(groupForMode('investors'), 'investors');
  assert.equal(groupForMode('jobs'), 'jobs');
  assert.equal(groupForMode('users'), 'individual');
});

test('no autorun without a goal; empty run always explains + next step', () => {
  assert.equal(parseRunParams(new URLSearchParams('autorun=1')).autorun, false);
  assert.match(emptyRunMessage('grants', 0), /broader words/);
  assert.match(emptyRunMessage('grants', 12), /Checked 12/);
});
