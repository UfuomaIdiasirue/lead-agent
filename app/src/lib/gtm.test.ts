import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cadenceSteps, signalStack, waterfallChecklist } from './gtm';

describe('GTM signal stack', () => {
  it('stacks independent signals and calls decision stage', () => {
    const s = signalStack('HR manager looking for recommendations, hiring fast, budget approved for a demo');
    assert.ok(s.layers.length>=3);
    assert.equal(s.buyingStage,'Decision');
    assert.match(s.whyNow,/stacked signals/);
    assert.ok(s.stackScore>15);
  });
  it('champion job change is a warm signal', () => {
    assert.match(signalStack('She joined as new Head of People').layers.join(),/changed job/);
  });
  it('waterfall never guesses email', () => {
    assert.match(waterfallChecklist(false,false,false).join(' '),/Never guess/);
  });
  it('cadence is approve-first and stops on no', () => {
    const c = cadenceSteps(true).join(' ');
    assert.match(c,/Approve before sending/);
    assert.match(c,/Stop on any no/);
  });
});
