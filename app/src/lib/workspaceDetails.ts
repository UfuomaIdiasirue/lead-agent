import { normalizeWorkspaceName } from './workspaceChoice';
import type { Role, Workspace } from './types';

export interface WorkspaceCounts { businesses: number; leads: number; searches: number; members: number }

/** Group same-name + same-model workspaces so duplicates are visible,
 *  never auto-deleted. Returns id -> group size (>1 means duplicate). */
export function duplicateGroupSizes(list: Workspace[]): Map<string, number> {
  const groups = new Map<string, Workspace[]>();
  for (const w of list) {
    const key = `${normalizeWorkspaceName(w.name)}|${w.business_model}`;
    groups.set(key, [...(groups.get(key) ?? []), w]);
  }
  const sizes = new Map<string, number>();
  for (const group of groups.values()) for (const w of group) sizes.set(w.id, group.length);
  return sizes;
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
