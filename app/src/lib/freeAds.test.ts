import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FREE_AD_CHANNELS, adDraft, adStats, postingPlan, utmLink } from './freeAds';

test('directory covers requested channels with rules/cost/link', () => {
  const keys = FREE_AD_CHANNELS.map((c) => c.key);
  for (const k of ['product_hunt','devhunt','betalist','uneed','fazier','indie_hackers','show_hn','reddit','facebook_groups','linkedin','x','tiktok','youtube','gumtree','jiji','craigslist','g2','capterra','alternativeto','saashub','appsumo','slack_discord','university_boards','newspapers']) {
    assert.ok(keys.includes(k), k);
  }
  for (const c of FREE_AD_CHANNELS) assert.ok(c.url.startsWith('https://') && c.rules && c.cost && c.audience && c.bestFor);
});

test('utm builder', () => {
  assert.equal(utmLink('https://example.com', 'reddit', 'free-ad', 'Launch Day'),
    'https://example.com?utm_source=reddit&utm_medium=free-ad&utm_campaign=launch-day');
  assert.equal(utmLink('not-a-url', 'x'), '');
});

test('ad drafts are channel-shaped, no invented proof', () => {
  const hn = FREE_AD_CHANNELS.find((c) => c.key === 'show_hn')!;
  const d = adDraft(hn, { bizName: 'Lead Agent', product: 'finds buyers', audience: 'founders', priceLine: '', link: 'https://x.co', proof: '' });
  assert.match(d.title, /^Show HN:/);
  const reddit = FREE_AD_CHANNELS.find((c) => c.key === 'reddit')!;
  assert.match(adDraft(reddit, { bizName: 'L', product: 'p', audience: 'a', priceLine: '', link: '', proof: '' }).body, /Disclosure/);
});

test('ad stats + posting plan', () => {
  const s = adStats([
    { id: '1', channelKey: 'reddit', date: '2026-12-23', url: '', status: 'posted', clicks: 50, sales: 2, revenue: 200 },
    { id: '2', channelKey: 'x', date: '2026-12-24', url: '', status: 'planned', clicks: 0, sales: 0, revenue: 0 },
  ]);
  assert.equal(s.posted, 1); assert.equal(s.revenue, 200); assert.equal(s.best?.channelKey, 'reddit');
  assert.ok(postingPlan(FREE_AD_CHANNELS).length >= 4);
});
