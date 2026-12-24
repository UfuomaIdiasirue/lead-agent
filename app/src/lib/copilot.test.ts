import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copilotReply, FEATURE_IDEAS } from './copilot.ts';

test('copilot routes intents', () => {
  assert.equal(copilotReply('find grants').intent, 'opportunities');
  assert.equal(copilotReply('draft outreach email').actions[0].needsApproval, true);
  assert.match(copilotReply('make $500 sales').text, /No sales guarantee/);
});

test('copilot actions land doing something (autorun / prefill route)', () => {
  const find = copilotReply('Find customers for my business');
  assert.match(find.actions[0].href, /^\/searches\?.*autorun=1/);
  const site = copilotReply('Analyse my website');
  assert.equal(site.intent, 'analyser');
  assert.equal(site.actions[0].href, '/analyser');
});

test('copilot feature ideas are ranked', () => {
  assert.equal(FEATURE_IDEAS[0].rank, 1);
  assert.equal(FEATURE_IDEAS.length, 10);
});
