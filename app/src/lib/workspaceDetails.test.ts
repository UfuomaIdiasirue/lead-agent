import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDeleteWorkspace, duplicateGroupSizes } from './workspaceDetails.ts';

const ws = (id: string, name: string) => ({
  id, name, owner_id: 'u', slug: id, business_model: 'saas' as const,
  created_at: '2026-12-24', updated_at: '2026-12-24', deleted_at: null,
});

test('duplicate workspaces are grouped and shown, never auto-deleted', () => {
  const sizes = duplicateGroupSizes([ws('1', 'Bestieconnect'), ws('2', 'BestieConnect '), ws('3', 'Staycai')]);
  assert.equal(sizes.get('1'), 2); assert.equal(sizes.get('2'), 2); assert.equal(sizes.get('3'), 1);
});

test('easy delete: owner/admin + another workspace, no typing or tick', () => {
  assert.equal(canDeleteWorkspace({ role: 'owner', totalWorkspaces: 3 }).ok, true);
  assert.equal(canDeleteWorkspace({ role: 'admin', totalWorkspaces: 2 }).ok, true);
  assert.equal(canDeleteWorkspace({ role: 'member', totalWorkspaces: 3 }).ok, false);
  assert.equal(canDeleteWorkspace({ role: null, totalWorkspaces: 3 }).ok, false);
  assert.equal(canDeleteWorkspace({ role: 'owner', totalWorkspaces: 1 }).ok, false);
});
