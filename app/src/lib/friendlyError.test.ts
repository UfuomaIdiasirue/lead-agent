import { test } from 'node:test';
import assert from 'node:assert/strict';
import { friendlyError } from './friendlyError';
test('raw db errors become plain words', () => {
  assert.match(friendlyError(new Error('duplicate key value violates unique constraint "leads_pkey"')), /already exists/);
  assert.match(friendlyError({message:'new row violates row-level security policy'}), /sign-in/);
  assert.doesNotMatch(friendlyError(new Error('relation "x" does not exist')), /relation/);
});
