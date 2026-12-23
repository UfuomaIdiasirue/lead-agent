import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanInline, parseInlineMarkdown, parseMarkdownBlocks, stripMarkdown,
} from './markdown';

test('stripMarkdown removes raw symbols, keeps meaning (Ufuoma example)', () => {
  const raw = '* Team stand-up Light * Plan next sprint Medium **Burnout Watch: Caution** You are close to your limit.';
  const clean = stripMarkdown(raw);
  assert.ok(!clean.includes('*'), clean);
  assert.match(clean, /Burnout Watch: Caution/);
  assert.match(clean, /Team stand-up/);
});

test('headings, bullets, links, code, quotes cleaned', () => {
  const clean = stripMarkdown(
    '## Looking for help\n- **MCP** security\n- see [docs](https://example.com)\n> quoted `code` here\n1. first step',
  );
  assert.ok(!/[#*`[\]]/.test(clean), clean);
  assert.match(clean, /Looking for help/);
  assert.match(clean, /• MCP security/);
  assert.match(clean, /• see docs/);
  assert.match(clean, /quoted code here/);
});

test('parseMarkdownBlocks: heading + list + paragraph', () => {
  const blocks = parseMarkdownBlocks('# Title\n\nIntro **bold** text.\n\n* one\n* two\n\nAfter.');
  assert.deepEqual(blocks.map((b) => b.type), ['heading', 'paragraph', 'list', 'paragraph']);
  const list = blocks[2];
  assert.ok(list.type === 'list' && list.items.length === 2);
});

test('parseInlineMarkdown styles bold/italic/code, strips the rest', () => {
  const parts = parseInlineMarkdown('A **bold** and *soft* and `code` and [link](https://x.com)');
  assert.ok(parts.some((p) => p.bold && p.text === 'bold'));
  assert.ok(parts.some((p) => p.italic && p.text === 'soft'));
  assert.ok(parts.some((p) => p.code && p.text === 'code'));
  assert.ok(parts.every((p) => !/[*`[\]]/.test(p.text)));
});

test('cleanInline one-liners titles', () => {
  assert.equal(cleanInline('**Hiring:** HR Manager #remote'), 'Hiring: HR Manager remote');
  assert.equal(cleanInline(''), '');
});
test('hashtags, no-space headings, html and unbalanced symbols never show', () => {
  const clean = stripMarkdown('##Looking for **help\n<p>We need <b>support</b> #remote #hiring</p>\n*** sale ~~old~~ `x');
  assert.ok(!/[#*`~<>]/.test(clean), clean);
  assert.match(clean, /Looking for help/);
  assert.match(clean, /remote hiring/);
  assert.equal(cleanInline('## Title **bold'), 'Title bold');
  const blocks = parseMarkdownBlocks('##NoSpace\n\nText #tag **bold**');
  assert.equal(blocks[0].type, 'heading');
});
