import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  findDuplicateWorkspace, normalizeWorkspaceName, pickWorkspaceId,
  sortWorkspacesForChooser,
} from './workspaceChoice';

const ws = [
  { id: 'a', name: 'Staycai' },
  { id: 'b', name: 'BestieConnect' },
];

test('duplicate check ignores case, spaces and punctuation', () => {
  assert.equal(normalizeWorkspaceName('  Bestie-Connect! '), 'bestie connect');
  assert.equal(findDuplicateWorkspace(ws, ' staycai ')?.id, 'a');
  assert.equal(findDuplicateWorkspace(ws, 'BESTIECONNECT')?.id, 'b');
  assert.equal(findDuplicateWorkspace(ws, 'New Project'), null);
  assert.equal(findDuplicateWorkspace(ws, '   '), null);
});

test('remembered last workspace wins over first; explicit choice wins over both', () => {
  assert.equal(pickWorkspaceId(ws, null, 'b'), 'b');
  assert.equal(pickWorkspaceId(ws, 'a', 'b'), 'a');
  assert.equal(pickWorkspaceId(ws, null, 'gone'), 'a');
  assert.equal(pickWorkspaceId([], null, 'b'), null);
});

test('chooser lists last-used workspace first, keeps others', () => {
  assert.deepEqual(sortWorkspacesForChooser(ws, 'b').map((w) => w.id), ['b', 'a']);
  assert.deepEqual(sortWorkspacesForChooser(ws, null).map((w) => w.id), ['a', 'b']);
});
