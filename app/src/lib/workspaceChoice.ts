// Login workspace choice: previous workspaces first, no duplicates.
import type { Workspace } from './types';

/** Compare names ignoring case, extra spaces and punctuation. */
export function normalizeWorkspaceName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

export function findDuplicateWorkspace(
  workspaces: Pick<Workspace, 'id' | 'name'>[],
  name: string,
): Pick<Workspace, 'id' | 'name'> | null {
  const wanted = normalizeWorkspaceName(name);
  if (!wanted) return null;
  return workspaces.find((w) => normalizeWorkspaceName(w.name) === wanted) ?? null;
}

/**
 * Which workspace to open: the one just created/chosen, else the last one
 * this user used (remembered), else the first previous workspace.
 */
export function pickWorkspaceId(
  workspaces: Pick<Workspace, 'id'>[],
  preferId?: string | null,
  lastUsedId?: string | null,
): string | null {
  if (preferId && workspaces.some((w) => w.id === preferId)) return preferId;
  if (lastUsedId && workspaces.some((w) => w.id === lastUsedId)) return lastUsedId;
  return workspaces[0]?.id ?? null;
}

/** Last-used workspace first in the chooser, the rest in their usual order. */
export function sortWorkspacesForChooser<T extends Pick<Workspace, 'id'>>(
  workspaces: T[],
  lastUsedId?: string | null,
): T[] {
  if (!lastUsedId) return [...workspaces];
  return [...workspaces].sort((a, b) =>
    a.id === lastUsedId ? -1 : b.id === lastUsedId ? 1 : 0,
  );
}
