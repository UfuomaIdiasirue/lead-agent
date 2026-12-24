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

test('every /searches link in the app auto-runs (no silent fill-only buttons)', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.tsx') ? [join(d, e.name)] : []);
  const bad: string[] = [];
  for (const f of walk('src')) {
    for (const line of readFileSync(f, 'utf8').split('\n')) {
      if (line.includes('/searches?') && !line.includes('autorun=1')) bad.push(`${f}: ${line.trim()}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('same-page pack clicks each get a new autorun key (industry pack bug)', async () => {
  const { autoRunKey } = await import('./searchRun');
  const a = autoRunKey(new URLSearchParams('goal=fintech+buyers&mode=customers&autorun=1'));
  const b = autoRunKey(new URLSearchParams('goal=church+buyers&mode=customers&autorun=1'));
  const c = autoRunKey(new URLSearchParams('goal=fintech+grants&mode=grants&autorun=1'));
  assert.ok(a && b && c && a !== b && a !== c);
  assert.equal(autoRunKey(new URLSearchParams('goal=x')), '');
  // Page must react to URL changes, not only first mount.
  const { readFileSync } = await import('node:fs');
  const page = readFileSync('src/pages/Searches.tsx', 'utf8');
  assert.doesNotMatch(page, /parseRunParams\(params\), \[\]/);
  assert.match(page, /autoRunKey/);
  assert.match(page, /pendingAuto/); // queued, never silently dropped
});

test('audit: every internal link resolves to a route; no dead buttons', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.tsx') ? [join(d, e.name)] : []);
  const app = readFileSync('src/App.tsx', 'utf8');
  const routes = new Set([...app.matchAll(/path="(\/[^"]*)"/g)].map((m) => m[1]));
  routes.add('/');
  const bad: string[] = [];
  for (const f of walk('src')) {
    const text = readFileSync(f, 'utf8');
    if (/href="#"/.test(text)) bad.push(`${f}: href="#"`);
    for (const m of text.matchAll(/(?:to|href)=(?:\{`([^`]+)`|"([^"]+)")/g)) {
      const u = m[1] ?? m[2];
      if (!u.startsWith('/') || u.startsWith('//')) continue;
      const base = u.split('?')[0].split('${')[0].replace(/\/$/, '') || '/';
      if (!routes.has(base)) bad.push(`${f}: dead route ${u}`);
    }
    // Button with neither handler nor submit = silent dead control.
    for (const m of text.matchAll(/<(?:Button|button)\b/g)) {
      const window_ = text.slice(m.index, m.index + 700);
      const openTag = window_.split(/>\s*(?:\{|<|[A-Z'"])/)[0];
      if (!/onClick|type="submit"|type=\{type\}/.test(openTag) && !/\bdisabled\s/.test(openTag)) {
        bad.push(`${f}: button without handler: ${openTag.trim().slice(0, 80)}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});
