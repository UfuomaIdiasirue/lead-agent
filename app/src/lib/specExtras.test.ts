import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deadlineReminders, parseAppStoreReviews, parseAppStoreSearch, parseWpPlugin,
  parseWikipediaViews, githubRepoApiUrl, masterTotals, parseLearningControl,
} from './specExtras';

test('deadline reminders honour chosen 30/14/7/1 windows', () => {
  const items = [
    { name: 'Soon grant', deadline: '2026-12-28' },
    { name: 'Month grant', deadline: '2027-01-20' },
    { name: 'Past grant', deadline: '2026-12-01' },
    { name: 'Rolling', deadline: null },
  ];
  const all = deadlineReminders(items, [30, 14, 7, 1], '2026-12-23');
  assert.deepEqual(all.map((r) => [r.name, r.daysLeft, r.remindAt]), [['Soon grant', 5, 7], ['Month grant', 28, 30]]);
  assert.deepEqual(deadlineReminders(items, [7], '2026-12-23').map((r) => r.name), ['Soon grant']);
  assert.deepEqual(deadlineReminders(items, [], '2026-12-23'), []);
});

test('app store + wordpress review parsing', () => {
  const reviews = parseAppStoreReviews({ feed: { entry: [{ title: { label: 'Good' }, 'im:rating': { label: '5' }, content: { label: 'Works well' }, author: { name: { label: 'Ada' } } }] } });
  assert.deepEqual(reviews, [{ title: 'Good', rating: 5, text: 'Works well', author: 'Ada' }]);
  assert.deepEqual(parseAppStoreSearch({ results: [{ trackId: 42, trackName: 'Acme' }] }), [{ id: 42, name: 'Acme' }]);
  const wp = parseWpPlugin({ name: 'Acme Forms', rating: 92, num_ratings: 120, active_installs: 10000, ratings: { 5: 100, 1: 5 } });
  assert.equal(wp?.ratingPct, 92);
  assert.equal(parseWpPlugin({ error: 'not found' }), null);
});

test('interest, master totals, learning control default off', () => {
  assert.deepEqual(parseWikipediaViews({ items: [{ views: 10 }, { views: 15 }] }), { total: 25, days: 2, latest: 15 });
  assert.equal(githubRepoApiUrl('https://github.com/acme/tool'), 'https://api.github.com/repos/acme/tool');
  assert.equal(githubRepoApiUrl('not a repo'), null);
  const t = masterTotals([{ workspaceId: 'a', name: 'A', leads: 3, searches: 1 }, { workspaceId: 'b', name: 'B', leads: 9, searches: 2 }]);
  assert.deepEqual([t.workspaces, t.leads, t.searches, t.rows[0].name], [2, 12, 3, 'B']);
  assert.equal(parseLearningControl(null).anonymisedLearning, false);
  assert.equal(parseLearningControl('{"anonymisedLearning":true}').anonymisedLearning, true);
});
