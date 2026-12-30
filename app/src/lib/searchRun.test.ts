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
  assert.match(page, /queueAuto/); // queued, never silently dropped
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
      const base = u.split('?')[0].split('#')[0].split('${')[0].replace(/\/$/, '') || '/'; // hash = in-page anchor, route is before it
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

test('world/NGO links without a mode infer grants, not Individual', async () => {
  const { inferMode, parseRunParams: parse } = await import('./searchRun');
  assert.equal(inferMode('Chevening scholarship masters all countries deadline 2026'), 'scholarships');
  assert.equal(inferMode('embassy small grants Europe applications open'), 'embassy_grants');
  assert.equal(inferMode('NGO grants call for proposals'), 'ngo_grants');
  assert.equal(inferMode('volunteers looking to volunteer with NGOs'), 'ngo_volunteers');
  assert.equal(inferMode('latest news today business economy'), 'signals');
  assert.equal(inferMode('anything', 'customers'), 'customers'); // explicit wins
  const world = parse(new URLSearchParams('goal=DAAD+scholarship+deadline&autorun=1'));
  assert.equal(world.group, 'grants');
  assert.equal(world.engine, 'server');
  // Guide "Companies to sell to" (partners) lands under Company.
  assert.equal(groupForMode('partners'), 'company');
  assert.equal(groupForMode('ngos'), 'company');
  assert.equal(groupForMode('ngo_volunteers'), 'individual');
});

test('repeat click with a nonce is a new run; queue dedupes waiting runs', async () => {
  const { autoRunKey, enqueueRun, dequeueRun } = await import('./searchRun');
  const a = autoRunKey(new URLSearchParams('goal=fintech+buyers&mode=customers&autorun=1'));
  const b = autoRunKey(new URLSearchParams('goal=fintech+buyers&mode=customers&autorun=1&r=2'));
  assert.ok(a && b && a !== b);
  assert.match(runSearchHref('x y', 'grants', 7), /autorun=1&r=7/);
  let q = enqueueRun([] as { key: string; value: string }[], 'k1', 'one');
  q = enqueueRun(q, 'k1', 'one again'); // already waiting: no duplicate
  q = enqueueRun(q, 'k2', 'two');
  assert.deepEqual(q.map((x) => x.value), ['one', 'two']);
  const { next, rest } = dequeueRun(q);
  assert.equal(next?.value, 'one');
  assert.deepEqual(rest.map((x) => x.value), ['two']);
  // After it ran, the same key may queue again.
  assert.equal(enqueueRun(rest, 'k1', 'one').length, 2);
});

test('stale running status never reads as live', async () => {
  const { searchStatusLabel } = await import('./searchRun');
  const now = new Date('2026-12-24T12:00:00Z');
  assert.equal(searchStatusLabel('running', { isRunningHere: true, now }), 'running now');
  assert.equal(searchStatusLabel('running', { updatedAt: '2026-12-24T11:00:00Z', now }), 'stopped — run again');
  assert.equal(searchStatusLabel('queued', { updatedAt: null, now }), 'stopped — run again');
  assert.equal(searchStatusLabel('running', { updatedAt: '2026-12-24T11:55:00Z', now }), 'running');
  assert.equal(searchStatusLabel('done', { now }), 'done');
  assert.equal(searchStatusLabel(null, { now }), 'draft');
});

test('guided start choices are plain and route to their group', async () => {
  const { GUIDED_CHOICES } = await import('./searchRun');
  assert.deepEqual(GUIDED_CHOICES.slice(0, 2).map((c) => c.label), ['Find customers', 'Find companies']);
  for (const c of GUIDED_CHOICES) assert.equal(groupForMode(c.mode), c.group, c.label);
});

test('signed-in regressions stay fixed (source guards)', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (f: string) => readFileSync(f, 'utf8');
  const searches = read('src/pages/Searches.tsx');
  // Hooks order: every hook runs before the signed-out early return.
  assert.ok(searches.indexOf('useEffect(() => {\n    if (!current) return;\n    const key = autoRunKey')
    < searches.indexOf('if (!current) return <NoWorkspace />;'));
  assert.match(searches, /busyRef/); // global lock
  assert.match(searches, /queueAuto/); // queue, never drop
  assert.match(searches, /onRootClick/); // repeat click on same URL reruns
  assert.match(searches, /const editId = override \? null : editingId/); // pack click never overwrites edit
  assert.match(searches, /GUIDED_CHOICES/);
  assert.match(searches, /searchStatusLabel/);
  assert.doesNotMatch(searches, /pendingAuto/);

  const outreach = read('src/pages/Outreach.tsx');
  assert.match(outreach, /disabled=\{dirty \|\| draftBlocked/); // no approving unsaved edits
  assert.match(outreach, /eq\('updated_at', draft\.updated_at\)/); // stale approval fails
  assert.match(outreach, /staleGenerated/); // draft for old lead cannot save to new lead

  const opps = read('src/pages/Opportunities.tsx');
  assert.match(opps, /trackedAll/); // grant-kind tracked state unified
  assert.match(opps, /buildCalendar\(OPPORTUNITIES, trackedAll, checkedGrants, trackedGrants\)/);
  assert.match(opps, /already on your leads board — no duplicate/);

  const grants = read('src/pages/Grants.tsx');
  assert.match(grants, /cleanInline\(String\(g\.rolling_or_deadline/);
  assert.match(grants, /grantStatusLabel\(g\)/); // live status: expired never labelled open
  assert.match(grants, /busyRef\.current\.has\(key\)/);

  for (const [file, key] of [['src/pages/Growth.tsx', 'growth'], ['src/pages/Revenue.tsx', 'revenue']] as const) {
    const src = read(file);
    assert.match(src, /saveChainRef/, file); // serialized saves
    assert.match(src, new RegExp(`freshRow\\.icp.*${key}: next`), file); // fresh icp merge
    assert.doesNotMatch(src, new RegExp(`biz\\.icp \\?\\? \\{\\}\\), ${key}:`), file); // no stale icp overwrite
  }

  const list = read('src/components/ListEmailSender.tsx');
  assert.match(list, /lead-email-queue:\$\{workspaceId\}/); // workspace-scoped batch
  assert.doesNotMatch(list, /localStorage\.(get|set)Item\('lead-email-queue'\)/);
  assert.match(list, /stalePreview/); // approval cleared when inputs change
  assert.match(list, /queueingRef/); // double-click = one batch

  const approach = read('src/components/ApproachPlan.tsx');
  assert.match(approach, /scrollIntoView/); // plan scrolls into view
  assert.match(approach, /sendingRef/); // double-click send guard
  assert.match(approach, /lead\.workspace_id !== current\.id/);
});

test('example searches run one-tap in the correct mode/category', async () => {
  const { EXAMPLE_SEARCHES, parseRunParams: parse } = await import('./searchRun');
  const phrases = EXAMPLE_SEARCHES.map((e) => e.phrase);
  for (const want of [
    'companies posting about employee burnout',
    'HR managers researching staff wellbeing',
    'remote teams struggling with burnout',
    'companies hiring wellbeing or HR staff',
    'research posts asking for staff wellbeing tools',
  ]) assert.ok(phrases.includes(want), want);
  for (const ex of EXAMPLE_SEARCHES) {
    assert.equal(groupForMode(ex.mode), ex.group, ex.phrase);
    const rp = parse(new URLSearchParams({ goal: ex.phrase, mode: ex.mode, autorun: '1' }));
    assert.equal(rp.autorun, true);
    assert.equal(rp.group, ex.group, ex.phrase);
  }
  const { readFileSync } = await import('node:fs');
  const page = readFileSync('src/pages/Searches.tsx', 'utf8');
  assert.match(page, /EXAMPLE_SEARCHES\.map/);
  assert.match(page, /Try an example — one tap runs it/);
});
