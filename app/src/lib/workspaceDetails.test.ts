import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDeleteWorkspace, duplicateGroupSizes, isWorkspaceRestorable, workspaceRestoreDaysLeft } from './workspaceDetails.ts';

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

test('delete workspace is calm and findable in Settings, not prominent in sidebar', async () => {
  const { readFileSync } = await import('node:fs');
  const details = readFileSync('src/components/WorkspaceDetails.tsx', 'utf8');
  assert.match(details, /id="delete-workspace"/);
  assert.match(details, /To delete a workspace/);
  assert.match(details, /To delete a workspace, tap Delete/);
  assert.doesNotMatch(details, /w-full bg-red-600/);
  assert.doesNotMatch(details, /min-h-16|text-3xl font-black|big red/);
  assert.match(details, /Delete this workspace/);
  assert.match(details, /Yes, delete/);
  assert.match(details, />\s*Keep\s*</);
  assert.match(details, /Undo delete/);
  assert.match(details, /Restore workspace/);
  assert.match(details, /restore within 7 days/);
  assert.match(details, /days left to restore|left to restore/);
  assert.doesNotMatch(details, /restore any time/);
  const settings = readFileSync('src/pages/Settings.tsx', 'utf8');
  assert.ok(settings.indexOf('<WorkspaceDetails />') > settings.indexOf('About you'),
    'delete section must not be the most prominent thing in Settings');
  assert.doesNotMatch(settings, /if \(loading\) return/); // never hide delete behind profile loading
  assert.doesNotMatch(readFileSync('src/components/AppShell.tsx', 'utf8'), /Delete workspace|delete-workspace/);
  for (const f of ['src/pages/Dashboard.tsx', 'src/pages/Onboarding.tsx']) {
    const src = readFileSync(f, 'utf8');
    assert.match(src, /\/settings#delete-workspace/, f);
    assert.doesNotMatch(src, /bg-red-600/, f);
  }
});

test('deleted workspace restores for 7 days only, with days left', () => {
  const deleted = '2026-12-25T10:00:00.000Z';
  assert.equal(workspaceRestoreDaysLeft(deleted, new Date('2026-12-25T10:00:00Z')), 7);
  assert.equal(workspaceRestoreDaysLeft(deleted, new Date('2026-12-31T10:00:00Z')), 1);
  assert.equal(isWorkspaceRestorable(deleted, new Date('2027-01-01T09:59:00Z')), true);
  assert.equal(workspaceRestoreDaysLeft(deleted, new Date('2027-01-01T10:00:00Z')), 0);
  assert.equal(isWorkspaceRestorable(deleted, new Date('2027-01-02T10:00:00Z')), false);
  assert.equal(isWorkspaceRestorable(null), false);
});
