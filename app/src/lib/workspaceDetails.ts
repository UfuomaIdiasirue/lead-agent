import { normalizeWorkspaceName } from './workspaceChoice';
import type { Role, Workspace } from './types';

export interface WorkspaceCounts { businesses: number; leads: number; searches: number; members: number }

/** Group same-name workspaces so duplicates are visible,
 *  never auto-deleted. Returns id -> group size (>1 means duplicate). */
export function duplicateGroupSizes(list: Workspace[]): Map<string, number> {
  const groups = new Map<string, Workspace[]>();
  for (const w of list) {
    const key = normalizeWorkspaceName(w.name);
    groups.set(key, [...(groups.get(key) ?? []), w]);
  }
  const sizes = new Map<string, number>();
  for (const group of groups.values()) for (const w of group) sizes.set(w.id, group.length);
  return sizes;
}

/** Deleted workspaces can be restored for 7 days only. After that they
 *  leave the Deleted list and cannot be restored. */
export const WORKSPACE_RESTORE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export function workspaceRestoreDeadline(deletedAt: string | null): Date | null {
  if (!deletedAt) return null;
  const t = Date.parse(deletedAt);
  return Number.isNaN(t) ? null : new Date(t + WORKSPACE_RESTORE_DAYS * DAY_MS);
}

/** Whole days left to restore, rounded up (deleted today = 7, last day = 1).
 *  0 means the 7 days are over. */
export function workspaceRestoreDaysLeft(deletedAt: string | null, now: Date = new Date()): number {
  const deadline = workspaceRestoreDeadline(deletedAt);
  if (!deadline) return 0;
  return Math.max(0, Math.ceil((deadline.getTime() - now.getTime()) / DAY_MS));
}

export function isWorkspaceRestorable(deletedAt: string | null, now: Date = new Date()): boolean {
  return workspaceRestoreDaysLeft(deletedAt, now) > 0;
}

/** Easy delete: tap Delete, then tap Yes. Owner/admin only and never
 *  the only workspace. Soft delete with Undo in the UI, so a mistaken
 *  tap is recoverable. Nothing is deleted automatically anywhere. */
export function canDeleteWorkspace(args: {
  role: Role | null; totalWorkspaces: number;
  typedName?: string; workspaceName?: string; understood?: boolean;
}): { ok: boolean; reason: string } {
  if (args.role !== 'owner' && args.role !== 'admin')
    return { ok: false, reason: 'Only the workspace owner or an admin can delete a workspace.' };
  if (args.totalWorkspaces <= 1)
    return { ok: false, reason: 'This is your only workspace, so it cannot be deleted. Create another one first if you really want to replace it.' };
  return { ok: true, reason: '' };
}
