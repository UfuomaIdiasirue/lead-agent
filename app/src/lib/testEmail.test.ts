import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEST_BODY, testEmailProblem } from './testEmail';

test('test email needs valid recipient + explicit approval, carries opt-out', () => {
  assert.match(testEmailProblem('nope', true)!, /valid email/);
  assert.match(testEmailProblem('ufuoma@bestieconnect.com', false)!, /approval/);
  assert.equal(testEmailProblem('ufuoma@bestieconnect.com', true), null);
  assert.match(TEST_BODY, /Opt out: reply STOP/);
});
