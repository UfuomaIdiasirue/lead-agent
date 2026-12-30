import assert from 'node:assert/strict';
import test from 'node:test';
import { buildAiVisibilityPlan } from './aiVisibility.ts';
test('ai visibility plan: generators are honest placeholders, no guarantees', () => {
  const plan = buildAiVisibilityPlan({ url: 'https://example.com/', title: 'Acme — team wellbeing', metaDescription: 'Acme helps teams prevent burnout.', keywords: ['wellbeing','burnout','teams'] } as never, ['Rival']);
  assert.match(plan.llmsTxt, /# Acme/);
  assert.match(plan.faqSchema, /FAQPage/);
  assert.match(plan.faqSchema, /visible on the page/);
  assert.match(plan.robotsTxt, /GPTBot/);
  assert.match(plan.comparisonOutline[0], /Acme vs Rival/);
  assert.doesNotMatch(JSON.stringify(plan), /guarantee|#1|best in the world/i);
});

test('no invented links', () => { const plan = buildAiVisibilityPlan({ url:'https://example.com/', title:'Acme', metaDescription:'x', keywords:['agent'], checks:[] } as never); assert.doesNotMatch(plan.llmsTxt+plan.jsonLd+plan.robotsTxt, /\/features|\/pricing|\/about|\/contact|sitemap\.xml/); });
