import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('every app page can be opened directly, and no page is hidden from search', () => {
  const routes = [...readFileSync('src/App.tsx', 'utf8').matchAll(/<Route\s+path="(\/[^"]+)"/g)].map((m) => m[1]);
  const redirects = readFileSync('public/_redirects', 'utf8').split('\n');
  assert.ok(routes.length > 20);
  for (const r of routes) assert.ok(redirects.includes(`${r} / 200`), `Add "${r} / 200" to public/_redirects`);
  for (const f of ['index.html', 'public/404.html', '../index.html', '../404.html', '../privacy.html', '../terms.html'])
    assert.doesNotMatch(readFileSync(f, 'utf8'), /noindex/i, f);
});
