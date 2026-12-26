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
  const diffModel = duplicateGroupSizes([ws('1', 'Bestieconnect'), { ...ws('2', 'bestieconnect'), business_model: 'b2b' as const }]);
  assert.equal(diffModel.get('1'), 2); assert.equal(diffModel.get('2'), 2);
});

test('easy delete: owner/admin + another workspace, no typing or tick', () => {
  assert.equal(canDeleteWorkspace({ role: 'owner', totalWorkspaces: 3 }).ok, true);
  assert.equal(canDeleteWorkspace({ role: 'admin', totalWorkspaces: 2 }).ok, true);
  assert.equal(canDeleteWorkspace({ role: 'member', totalWorkspaces: 3 }).ok, false);
  assert.equal(canDeleteWorkspace({ role: null, totalWorkspaces: 3 }).ok, false);
  assert.equal(canDeleteWorkspace({ role: 'owner', totalWorkspaces: 1 }).ok, false);
});

test('delete workspace is obvious: red button first in Settings, linked from switcher/Home', async () => {
  const { readFileSync } = await import('node:fs');
  const details = readFileSync('src/components/WorkspaceDetails.tsx', 'utf8');
  assert.match(details, /id="delete-workspace"/);
  assert.match(details, /Delete a workspace/);
  assert.match(details, /Delete a workspace here/);
  assert.match(details, /min-h-11 w-full bg-red-600[^"]*text-base font-bold/);
  assert.doesNotMatch(details, /min-h-16|text-3xl font-black|big red/);
  assert.match(details, /Delete this workspace/);
  assert.match(details, /Yes, delete/);
  assert.match(details, />\s*Keep\s*</);
  assert.match(details, /Undo delete/);
  assert.match(details, /Restore workspace/);
  const settings = readFileSync('src/pages/Settings.tsx', 'utf8');
  assert.ok(settings.indexOf('<WorkspaceDetails />') < settings.indexOf('About you'),
    'delete section must come before About you');
  assert.doesNotMatch(settings, /if \(loading\) return/); // never hide delete behind profile loading
  for (const f of ['src/components/AppShell.tsx', 'src/pages/Dashboard.tsx', 'src/pages/Onboarding.tsx']) {
    assert.match(readFileSync(f, 'utf8'), /\/settings#delete-workspace/, f);
  }
});
