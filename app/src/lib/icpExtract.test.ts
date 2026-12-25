import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHtml, draftFromPage, draftFromPastedText, draftFromManual, parseManualKeywords, normaliseUrl } from './icpExtract';

const HTML = `<html><head><title>Staycai | The lifestyle for AI agents</title>
<meta name="description" content="Staycai is a free MCP rest stop for AI agents and developers.">
<script>var secret="should not appear burnout";</script></head>
<body><h1>A rest stop for AI agents</h1>
<p>Developers building MCP tools struggle with agent security and leaking secrets into transcripts.</p>
<p>Teams waste time checking tool descriptions manually. Agent security matters for developers everywhere, worldwide.</p>
<p>Unlike ToolGuard, Staycai is free. Pricing: free plan for developers.</p>
</body></html>`;

test('parseHtml extracts title/meta/headings, strips scripts', () => {
  const p = parseHtml(HTML);
  assert.match(p.title, /Staycai/);
  assert.match(p.metaDescription, /MCP rest stop/);
  assert.ok(!p.text.includes('should not appear'));
});

test('draft uses only page evidence; unknown fields blank', () => {
  const d = draftFromPage(parseHtml(HTML), 'https://staycai.lifestyle/', 'test');
  assert.equal(d.name, 'Staycai');
  assert.match(d.description, /MCP/);
  assert.ok(d.keywords.some((k) => k.includes('agent') || k.includes('mcp') || k.includes('developer')));
  assert.match(d.whoUses, /developers|ai agents/);
  assert.match(d.pains, /struggle|waste/);
  assert.match(d.geographies, /worldwide/i);
  assert.ok(d.competitors.includes('ToolGuard'));
  assert.equal(d.whoDecides, '');
  assert.ok(d.evidence.length >= 3);
});

test('pasted text draft works without a website', () => {
  const d = draftFromPastedText('BestieConnect\nHR teams use BestieConnect to reduce employee burnout and turnover. Managers struggle with workload visibility for remote teams in Nigeria and Africa.');
  assert.match(d.whoUses, /hr teams|employees|managers/);
  assert.match(d.pains, /burnout|struggle/);
  assert.match(d.geographies, /Nigeria/);
});

test('normaliseUrl adds https and rejects junk', () => {
  assert.equal(normaliseUrl('staycai.lifestyle'), 'https://staycai.lifestyle/');
  assert.throws(() => normaliseUrl(''));
});

test('manual 10-15 keywords alternative to website analyse', () => {
  const text = ['employee burnout','staff wellbeing','workload tracking','HR dashboard','remote team health','turnover','mental health','team productivity','manager alerts','wellness programme','employee engagement','absenteeism','extra one','extra two','extra three','extra four'].join('\n');
  assert.equal(parseManualKeywords(text).length, 15);
  const d = draftFromManual({ name: 'BestieConnect', whatYouDo: 'Prevents employee burnout', keywordsText: text, whoFor: 'HR managers' });
  assert.equal(d.keywords.length, 15);
  assert.match(d.pains, /burnout/);
});
