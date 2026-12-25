import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADVERT_CATEGORIES, ADVERT_ROUTES, advertPlan, advertSearchRoutes, advertStats, tailorAd } from './advertsBoard.ts';

const ad = { title: 'BestieConnect wellbeing', body: 'Staff wellbeing for remote teams.', link: 'https://bestieconnect.example/', audience: 'HR managers', price: 'Free to start', contact: 'hi@example.com', place: 'Port Harcourt, Nigeria' };

test('adverts board covers universities, jobs, directories, classifieds, social worldwide', () => {
  for (const c of ADVERT_CATEGORIES) assert.ok(ADVERT_ROUTES.some((x) => x.category === c), c);
  assert.ok(ADVERT_ROUTES.length >= 50);
  assert.ok(ADVERT_ROUTES.some((x) => x.key === 'handshake'));
  assert.ok(ADVERT_ROUTES.some((x) => x.key === 'google_business'));
  assert.ok(ADVERT_ROUTES.some((x) => x.key === 'whatsapp_biz'));
  const keys = ADVERT_ROUTES.map((x) => x.key);
  assert.equal(new Set(keys).size, keys.length, 'no duplicate routes');
  for (const x of ADVERT_ROUTES) {
    assert.match(x.postUrl, /^https:\/\//, x.key);
    assert.ok(x.rules.length > 10 && x.cost.length > 3 && x.region.length >= 2, x.key);
  }
});

test('tailorAd adds tracked link, framing and respects limits', () => {
  const uni = ADVERT_ROUTES.find((x) => x.key === 'campus_boards')!;
  const t = tailorAd(uni, ad);
  assert.match(t.body, /For students in Port Harcourt/);
  assert.match(t.trackedLink, /utm_source=campus_boards/);
  const x = ADVERT_ROUTES.find((x) => x.key === 'x_post')!;
  const long = tailorAd(x, { ...ad, body: 'word '.repeat(200) });
  assert.ok(long.body.length <= 280, String(long.body.length));
  assert.match(long.body, /utm_source=x_post/);
});

test('search routes use place and stats/plan work', () => {
  const s = advertSearchRoutes('Lagos, Nigeria', 'HR managers');
  assert.ok(s.length >= 6 && s.every((x) => x.url.startsWith('https://www.google.com/search?q=')));
  assert.match(decodeURIComponent(s[0].url), /Lagos/);
  const stats = advertStats([
    { id: '1', routeKey: 'jiji_post', date: '2026-12-25', url: '', status: 'live', clicks: 10, sales: 2, revenue: 50 },
    { id: '2', routeKey: 'handshake', date: '2026-12-25', url: '', status: 'planned', clicks: 0, sales: 0, revenue: 0 },
  ]);
  assert.equal(stats.posted, 1); assert.equal(stats.best?.routeKey, 'jiji_post');
  assert.ok(advertPlan(ADVERT_ROUTES).length >= 4);
});
