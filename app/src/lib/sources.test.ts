import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blueskySearchUrl, githubSearchUrl, hnSearchUrl, parseRss, stackExchangeUrl } from './sources';
import { planQueries } from './discovery';
import { PLANNED_SOURCES, SOURCES } from './discovery';

test('parseRss extracts items, strips tags/CDATA', () => {
  const items = parseRss(`<rss><channel>
    <item><title>Acme: HR Manager</title><link>https://example.com/job/1</link>
    <description><![CDATA[<p>Staff <b>wellbeing</b> role</p>]]></description>
    <pubDate>Wed, 23 Dec 2026 01:00:00 GMT</pubDate></item>
    <item><title>No link</title></item>
  </channel></rss>`);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'Acme: HR Manager');
  assert.match(items[0].description, /Staff wellbeing role/);
});

test('registry: 13 live sources, reddit/craigslist honestly planned', () => {
  assert.equal(SOURCES.length, 13);
  assert.ok(SOURCES.every((s) => s.status === 'live' && s.terms));
  const planned = Object.fromEntries(PLANNED_SOURCES.map((s) => [s.label, s.status]));
  assert.equal(planned['Reddit'], 'key-needed');
  assert.equal(planned['Craigslist'], 'blocked');
  assert.equal(planned['Brave Search API'], 'key-needed');
  assert.equal(planned['G2 reviews'], 'blocked');
  assert.equal(planned['Trustpilot reviews'], 'key-needed');
});

test('source URLs ask newest-first; explicit window adds cutoff params', () => {
  const anyPlan = planQueries({ goal: 'mcp agent tools', mode: 'users' });
  assert.match(hnSearchUrl('mcp', anyPlan), /search_by_date/);
  assert.doesNotMatch(hnSearchUrl('mcp', anyPlan), /numericFilters/);
  assert.match(githubSearchUrl('mcp', anyPlan), /sort=created/);
  const strict = planQueries({ goal: 'mcp agent tools', mode: 'users', recency: '90d' });
  const now = new Date('2026-12-23T00:00:00Z');
  assert.match(hnSearchUrl('mcp', strict, now), /numericFilters=created_at_i%3E/);
  assert.match(githubSearchUrl('mcp', strict, now), /created:>=2026-09-24/);
  assert.match(stackExchangeUrl('mcp', strict, now), /sort=creation.*fromdate=/);
  assert.match(blueskySearchUrl('mcp', strict, now), /sort=latest.*since=/);
});
