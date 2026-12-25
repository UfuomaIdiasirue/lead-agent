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

test('safe delete needs owner/admin, another workspace, exact name, tick', () => {
  const base = { role: 'owner' as const, totalWorkspaces: 3, typedName: 'Staycai', workspaceName: 'Staycai', understood: true };
  assert.equal(canDeleteWorkspace(base).ok, true);
  assert.equal(canDeleteWorkspace({ ...base, role: 'member' }).ok, false);
  assert.equal(canDeleteWorkspace({ ...base, totalWorkspaces: 1 }).ok, false);
  assert.equal(canDeleteWorkspace({ ...base, typedName: 'staycai' }).ok, false);
  assert.equal(canDeleteWorkspace({ ...base, understood: false }).ok, false);
});
