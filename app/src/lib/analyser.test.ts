import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyseGithubData, analyseHtml, analyserExportRows, parseGithubRepo, prioritiseActions } from './analyser';

const GOOD = `<!doctype html><html lang="en"><head>
<title>Staycai — rest stop and security checkpoint for AI agents</title>
<meta name="description" content="Staycai helps AI agents rest, scrub secrets and check MCP tool safety before they act. Built for developers shipping agents.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="canonical" href="https://staycai.lifestyle/">
<meta property="og:title" content="Staycai"><meta property="og:description" content="Rest stop for AI agents">
<meta property="og:image" content="https://staycai.lifestyle/og.png">
<meta name="twitter:card" content="summary_large_image">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Staycai"}</script>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[]}</script>
</head><body><h1>Staycai: a rest stop for AI agents</h1>
<p>${'AI agents need a safe checkpoint. Developers use Staycai to scrub secrets, pin MCP tools and rest between tasks. '.repeat(12)}</p>
<p>Frequently asked questions. Contact us at hello@example.com. Pricing: free plan, then per month. About us: founded by builders. Get started today.</p>
<img src="/a.png" alt="Staycai dashboard"><a href="/pricing">Pricing</a><a href="/about">About</a><a href="/contact">Contact</a><a href="/docs">Docs</a><a href="/blog">Blog</a>
</body></html>`;

test('good page scores high with evidence', () => {
  const r = analyseHtml('https://staycai.lifestyle/', GOOD, { llms: true, robots: true, sitemap: true }, 'test');
  assert.ok((r.score ?? 0) >= 85, `score ${r.score}`);
  assert.equal(r.checks.find((c) => c.id === 'jsonld')?.status, 'pass');
  assert.equal(r.checks.find((c) => c.id === 'llms')?.status, 'pass');
  assert.ok(r.keywords.length > 0);
});

test('bare page fails honestly and actions prioritise quick fixes', () => {
  const r = analyseHtml('http://example.com/', '<html><body><p>hi</p></body></html>',
    { llms: false, robots: false, sitemap: false }, 'test');
  assert.ok((r.score ?? 100) < 40);
  assert.equal(r.checks.find((c) => c.id === 'https')?.status, 'fail');
  const actions = prioritiseActions(r.checks);
  assert.ok(actions.length > 5);
  assert.equal(actions[0].status, 'fail');
});

test('unknown probes excluded from score, not failed', () => {
  const r = analyseHtml('https://staycai.lifestyle/', GOOD, { llms: null, robots: null, sitemap: null }, 'test');
  assert.equal(r.checks.find((c) => c.id === 'llms')?.status, 'unknown');
  assert.ok((r.score ?? 0) < 100, 'headline score must match checks, unknowns earn nothing');
  assert.ok(!r.actions.some((a) => a.id === 'llms'));
});

test('invalid JSON-LD reported', () => {
  const html = GOOD.replace('{"@context":"https://schema.org","@type":"Organization","name":"Staycai"}', '{broken');
  const r = analyseHtml('https://x.example/', html, { llms: true, robots: true, sitemap: true }, 'test');
  const c = r.checks.find((x) => x.id === 'jsonld');
  assert.match(c?.evidence ?? '', /1\/2 valid/);
});

test('github parse + audit', () => {
  assert.deepEqual(parseGithubRepo('https://github.com/UfuomaIdiasirue/lead-agent'), { owner: 'UfuomaIdiasirue', repo: 'lead-agent' });
  assert.equal(parseGithubRepo('not a repo'), null);
  const g = analyseGithubData('o/r', {
    description: 'Lead Agent — opportunity discovery with evidence for founders',
    topics: ['ai-agents', 'lead-generation', 'mcp'], homepage: 'https://example.com',
    license: { spdx_id: 'MIT' }, stargazers_count: 3, forks_count: 1, html_url: 'https://github.com/o/r',
  }, '# Lead Agent\n'.repeat(20) + 'Install: npm install. Usage example here. '.repeat(20));
  assert.ok((g.score ?? 0) >= 90);
  const bare = analyseGithubData('o/r', {}, '');
  assert.ok((bare.score ?? 100) < 30);
});

test('export rows include github checks', () => {
  const r = analyseHtml('https://staycai.lifestyle/', GOOD, { llms: true, robots: true, sitemap: true }, 'test');
  r.github = analyseGithubData('o/r', { description: 'x'.repeat(40) }, 'readme '.repeat(200));
  const rows = analyserExportRows(r);
  assert.ok(rows.some((x) => x.category === 'GitHub'));
  assert.ok(rows.every((x) => x.analysed_at && x.status));
});

test('present title/meta never reported missing; alignment + FAQ flagged', () => {
  // Regression: live title/meta existed but page words did not match, no FAQ.
  const title = 'BestieConnect: burnout prevention for remote teams';
  assert.equal(title.length, 50);
  const html = `<!doctype html><html lang="en"><head><title>${title}</title>
  <meta name="description" content="BestieConnect helps companies prevent employee burnout with workload visibility and wellbeing check-ins for distributed teams.">
  </head><body><h1>Feel closer to your people</h1>
  <p>${'Our platform brings colleagues together with gratitude notes, mood check-ins, quests and friendly support every day. '.repeat(8)}</p>
  </body></html>`;
  const r = analyseHtml('https://example.com/', html, { llms: null, robots: null, sitemap: null }, 'test');
  const titleCheck = r.checks.find((c) => c.id === 'title');
  assert.equal(titleCheck?.status, 'pass');
  assert.match(titleCheck?.evidence ?? '', /50 chars/);
  assert.match(titleCheck?.evidence ?? '', /burnout prevention/);
  const metaCheck = r.checks.find((c) => c.id === 'meta-desc');
  assert.notEqual(metaCheck?.status, 'fail');
  assert.match(metaCheck?.evidence ?? '', /chars/);
  assert.ok(!/No meta description/.test(metaCheck?.evidence ?? ''));
  const align = r.checks.find((c) => c.id === 'keyword-alignment');
  assert.ok(align && align.status !== 'pass', `alignment ${align?.status}: ${align?.evidence}`);
  assert.match(align?.evidence ?? '', /Not on page:/);
  const faq = r.checks.find((c) => c.id === 'faq');
  assert.equal(faq?.status, 'fail');
  assert.ok(r.actions.some((a) => a.id === 'faq'));
});

test('keywordAlignment matched/missing terms', async () => {
  const { keywordAlignment } = await import('./analyser');
  const a = keywordAlignment('Burnout prevention for remote teams', 'Workload visibility',
    ['Burnout prevention that works'], 'Remote teams use workload visibility daily.');
  assert.ok(a.matched.includes('burnout'));
  assert.ok(a.matched.includes('remote'));
  assert.equal(a.missing.length, 0);
});
