import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findApplication, jobKey, jobName, linkKey, matchLink, sharedLinks, type Application } from './applications';

const app = (o: Partial<Application>): Application => ({ id: '1', kind: 'grant', item_key: 'grant:a', link_key: 'fund.org/apply', title: 'A', funder: '', url: 'https://fund.org/apply', status: 'applied', started_at: '', applied_at: '', ...o });
const none = new Set<string>();

test('the same page is recognised however it was linked', () => {
  assert.equal(linkKey('https://www.Fund.org/apply/?utm_source=x&ref=y'), 'fund.org/apply');
  assert.equal(linkKey('https://list.com/grant.php?g=b&a=1'), 'list.com/grant.php?a=1&g=b');
  assert.notEqual(linkKey('https://list.com/grant.php?g=a'), linkKey('https://list.com/grant.php?g=b'));
  for (const u of ['https://fund.org/', 'https://co.com/careers', 'https://co.com/jobs/', 'not a link', '']) assert.equal(linkKey(u), null, u);
  assert.equal(linkKey('https://co.com/jobs/support-123'), 'co.com/jobs/support-123');
});

test('an applied programme is found by name or link, never by a shared listing link', () => {
  const list = [app({})];
  assert.ok(findApplication(list, { itemKey: 'grant:a', url: 'https://moved.org/x' }, none));
  assert.ok(findApplication(list, { itemKey: 'find:1', url: 'https://www.fund.org/apply?utm_campaign=z' }, none));
  assert.equal(findApplication(list, { itemKey: 'grant:b', url: 'https://other.org/x' }, none), null);
  const shared = sharedLinks(['https://fund.org/apply', 'https://fund.org/apply/', 'https://one.org/x']);
  assert.deepEqual([...shared], ['fund.org/apply']);
  assert.equal(matchLink('https://fund.org/apply', shared), null);
  assert.equal(findApplication(list, { itemKey: 'grant:b', url: 'https://fund.org/apply' }, shared), null);
  const both = [app({ id: 's', status: 'started' }), app({ id: 'a', item_key: 'x' })];
  assert.equal(findApplication(both, { itemKey: 'grant:a', url: 'https://fund.org/apply' }, none)?.id, 'a');
});

test('jobs are told apart by role and company', () => {
  assert.equal(jobKey(jobName('Support Engineer', 'Acme')), jobKey('support  engineer at ACME'));
  assert.notEqual(jobKey(jobName('Writer', 'Acme')), jobKey(jobName('Editor', 'Acme')));
  assert.equal(jobName('', 'Acme'), 'Acme');
});
