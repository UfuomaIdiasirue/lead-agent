import { test } from 'node:test';
import assert from 'node:assert/strict';
import { peopleCampaign, suggestSearches } from './suggest';

test('suggestions derived from keywords/pains/who/geography with why', () => {
  const s = suggestSearches({
    name: 'BestieConnect',
    keywords: ['staff wellbeing', 'burnout'],
    competitors: ['Competitor A'],
    icp: {
      who_uses: 'HR managers, team leads', who_decides: 'HR manager',
      pains: 'staff burnout, low morale', geographies: 'Nigeria, Ghana',
    },
  });
  assert.ok(s.length >= 6 && s.length <= 48);
  assert.match(s[0].goal, /linkedin\.com\/posts.*employee burnout/);
  assert.equal(s[0].mode, 'customers');
  assert.match(s[0].why, /500-people campaign/);
  assert.ok(s.some((x) => x.group === 'Grants'));
  assert.ok(s.some((x) => x.group === 'Investors'));
  assert.ok(s.some((x) => /unhappy with Competitor A/.test(x.goal)));
  // no duplicates
  assert.equal(new Set(s.map((x) => x.goal)).size, s.length);
});

test('empty profile invents nothing', () => {
  assert.deepEqual(suggestSearches(null), []);
  assert.deepEqual(suggestSearches({ name: 'X' }), []);
  assert.deepEqual(suggestSearches({ keywords: [], icp: {} }), []);
});

test('suggestions include new angle groups', () => {
  const s = suggestSearches({ keywords: ['wellbeing'], icp: { geographies: 'Nigeria' } });
  for (const g of ['Scholarships', 'Partnerships', 'Data market', 'Student research', 'University boards', 'Embassy grants']) {
    assert.ok(s.some((x) => x.group === g), g);
  }
});

test('sales searches exist for keywords even without who-pays', () => {
  const s = suggestSearches({ keywords: ['employee burnout','staff wellbeing','workload tracking'], icp: { who_uses: 'HR managers' } });
  const sales = s.filter((x) => x.group === 'Customers');
  assert.ok(sales.length >= 6);
  assert.ok(sales.some((x) => /companies hiring for employee burnout/.test(x.goal)));
  assert.ok(sales.some((x) => /linkedin\.com\/posts/.test(x.goal)));
});


test('500 people mental-health campaign is honest about runs', () => {
  const c = peopleCampaign({ name: 'BestieConnect', keywords: ['employee burnout'] }, 500);
  assert.equal(c?.target, 500);
  assert.equal(c?.runsNeeded, 13);
  assert.match(c?.note ?? '', /No logged-in LinkedIn scraping/);
  assert.equal(peopleCampaign({ name: 'Acme', keywords: ['shoes'] }), null);
});
