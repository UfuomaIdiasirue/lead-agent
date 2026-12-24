import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCopyPack } from './copyStudio';
test('copy pack uses only given facts, plenty variants',()=>{
  const p=buildCopyPack({business:'BestieConnect',offer:'team wellbeing tools',audience:'remote teams',pain:'burnout',website:'https://example.com'});
  assert.ok(p.hooks.length>=5&&p.captions.length>=3&&p.ctas.length>=4);
  assert.match(p.captions[0],/BestieConnect/); assert.doesNotMatch(JSON.stringify(p),/guarantee/i);
});
