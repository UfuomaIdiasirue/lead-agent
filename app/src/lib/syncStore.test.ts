import test from 'node:test'; import assert from 'node:assert/strict';
import { mergeSyncField, readSyncField, shouldUseRemote, isEmptyValue } from './syncStore';

test('merge keeps other icp keys and fields', () => {
  const icp = mergeSyncField({ growth: { a: 1 }, sync: { quotes: { value: [1], updatedAt: '2026-12-24T00:00:00Z' } } },
    'resumeText', 'Ada', '2026-12-24T01:00:00Z');
  assert.deepEqual((icp as { growth: unknown }).growth, { a: 1 });
  assert.equal(readSyncField(icp, 'resumeText')?.value, 'Ada');
  assert.deepEqual(readSyncField(icp, 'quotes')?.value, [1]);
});
test('newest copy wins, unsynced local kept', () => {
  const remote = { value: ['a'], updatedAt: '2026-12-24T02:00:00Z' };
  assert.equal(shouldUseRemote('2026-12-24T01:00:00Z', ['old'], remote), true);
  assert.equal(shouldUseRemote('2026-12-24T03:00:00Z', ['newer'], remote), false);
  assert.equal(shouldUseRemote(null, ['local work'], remote), false);
  assert.equal(shouldUseRemote(null, [], remote), true);
  assert.equal(shouldUseRemote(null, [], null), false);
});
test('empty values', () => {
  assert.ok(isEmptyValue('') && isEmptyValue([]) && isEmptyValue({}) && !isEmptyValue(['x']) && !isEmptyValue('x'));
});
