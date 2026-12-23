import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRss } from './sources';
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
});
