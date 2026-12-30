import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import { requireSupabase } from '../lib/supabase';
import { errorMessage } from '../lib/errors';
import type { Business, Role, Workspace } from '../lib/types';
import { normalizeWorkspaceName, pickWorkspaceId } from '../lib/workspaceChoice';
import { useAuth } from './AuthContext';

interface WorkspaceState {
  workspaces: Workspace[];
  /** Every workspace incl. same-name duplicates (for Settings details). */
  allWorkspaces: Workspace[];
  /** Role per workspace id, for the chooser list. */
  roles: Record<string, Role>;
  /** Workspace this user used last (remembered per user). */
  lastUsedId: string | null;
  current: Workspace | null;
  currentRole: Role | null;
  businesses: Business[];
  /** True while businesses for the open workspace are loading. */
  businessesLoading: boolean;
  /** Same-name duplicate workspaces hidden from lists (never deleted). */
  hiddenDuplicates: number;
  loading: boolean;
  error: string | null;
  selectWorkspace: (id: string) => void;
  /** Reload from DB; preferId selects that workspace (e.g. just created). */
  refresh: (preferId?: string) => Promise<void>;
  /** Show a just-saved workspace immediately, then verify via refresh. */
  addWorkspace: (ws: Workspace) => void;
  addBusiness: (b: Business) => void;
}

const WorkspaceContext = createContext<WorkspaceState | null>(null);
const STORAGE_KEY = 'lead-agent:workspace-id';
const storageKeyFor = (userId: string) => `${STORAGE_KEY}:${userId}`;
function rememberedId(userId: string): string | null {
  try {
    return localStorage.getItem(storageKeyFor(userId));
  } catch { return null; }
}
function rememberId(userId: string, id: string) {
  try {
    localStorage.setItem(storageKeyFor(userId), id);
  } catch { /* private mode: choice simply is not remembered */ }
}

const ROLE_RANK: Record<string, number> = { owner: 3, admin: 2, member: 1 };

/**
 * Display dedupe only - nothing is deleted from the database.
 * Same id twice, or same name + same business model (the usual accidental
 * double-create), shows once. The copy the user last used / just created
 * is the one shown, so their place is kept.
 */
function dedupeWorkspaces(
  list: Workspace[], preferId?: string | null, remembered?: string | null,
): { shown: Workspace[]; hidden: number; canonical: Map<string, string> } {
  const byId = [...new Map(list.map((w) => [w.id, w])).values()];
  const groups = new Map<string, Workspace[]>();
  for (const w of byId) {
    const key = `${normalizeWorkspaceName(w.name)}|${w.business_model}`;
    groups.set(key, [...(groups.get(key) ?? []), w]);
  }
  const shown: Workspace[] = [];
  const canonical = new Map<string, string>();
  for (const group of groups.values()) {
    const keep = group.find((w) => w.id === preferId)
      ?? group.find((w) => w.id === remembered) ?? group[0];
    shown.push(keep);
    for (const w of group) canonical.set(w.id, keep.id);
  }
  shown.sort((a, b) => byId.indexOf(a) - byId.indexOf(b));
  return { shown, hidden: byId.length - shown.length, canonical };
}

/** Same business listed twice (same name + website) shows once. */
function businessScore(b: Business): number {
  const icp = (b.icp ?? {}) as Record<string, unknown>;
  const kw = (b.keywords?.length ?? 0) + (Array.isArray(icp.keywords) ? icp.keywords.length : 0);
  return kw * 10 + (b.description ? 5 : 0) + (b.website_url ? 3 : 0) + (b.name ? 1 : 0);
}
function dedupeBusinesses(list: Business[]): Business[] {
  const seen = new Set<string>();
  // Primary business first: the one with keywords/description, not an empty shell.
  const sorted = [...list].sort((a, b) => businessScore(b) - businessScore(a));
  return sorted.filter((b) => {
    const key = `${b.workspace_id}|${normalizeWorkspaceName(b.name)}|${(b.website_url ?? '').trim().toLowerCase()}`;
    if (seen.has(b.id) || seen.has(key)) return false;
    seen.add(b.id); seen.add(key);
    return true;
  });
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [allWorkspaces, setAllWorkspaces] = useState<Workspace[]>([]);
  const [roles, setRoles] = useState<Record<string, Role>>({});
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [lastUsedId, setLastUsedId] = useState<string | null>(null);
  const requestRef = useRef(0);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [businessesLoading, setBusinessesLoading] = useState(false);
  const [hiddenDuplicates, setHiddenDuplicates] = useState(0);
  const [businessNonce, setBusinessNonce] = useState(0);
  const canonicalRef = useRef<Map<string, string>>(new Map());
  const ownerRef = useRef<string | null>(null);
  const currentIdRef = useRef<string | null>(null);
  const setCurrent = (id: string | null) => { currentIdRef.current = id; setCurrentId(id); };
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (preferId?: string) => {
    const request = ++requestRef.current;
    if (authLoading) {
      // Session still restoring: stay in loading, never flash the
      // create-workspace form at a returning user.
      setLoading(true);
      return;
    }
    if (!user) {
      ownerRef.current = null;
      setWorkspaces([]); setAllWorkspaces([]);
      setRoles({});
      setBusinesses([]);
      setBusinessesLoading(false);
      setHiddenDuplicates(0);
      canonicalRef.current = new Map();
      setCurrent(null);
      setLastUsedId(null);
      setError(null);
      setLoading(false);
      return;
    }
    if (ownerRef.current !== user.id) {
      // Different user signed in: never show the previous user's lists.
      ownerRef.current = user.id;
      setWorkspaces([]); setAllWorkspaces([]);
      setRoles({});
      setBusinesses([]);
      setCurrent(null);
      setLastUsedId(null);
      setHiddenDuplicates(0);
    }
    setLoading(true);
    setError(null);
    try {
      const db = requireSupabase();
      const { data: memberships, error: mErr } = await db
        .from('workspace_members')
        .select('workspace_id, role')
        .eq('user_id', user.id);
      if (mErr) throw mErr;

      const ids = [...new Set((memberships ?? []).map((m) => m.workspace_id as string))];
      const roleMap: Record<string, Role> = {};
      for (const m of memberships ?? []) {
        const id = m.workspace_id as string;
        const role = m.role as Role;
        if (!roleMap[id] || (ROLE_RANK[role] ?? 0) > (ROLE_RANK[roleMap[id]] ?? 0)) {
          roleMap[id] = role;
        }
      }
      if (request !== requestRef.current) return;
      setRoles(roleMap);

      if (request !== requestRef.current) return;
      if (ids.length === 0) {
        setWorkspaces([]); setAllWorkspaces([]);
        setBusinesses([]);
        setHiddenDuplicates(0);
        canonicalRef.current = new Map();
        setCurrent(null);
        setLastUsedId(null);
        return;
      }
      const { data: ws, error: wErr } = await db
        .from('workspaces')
        .select('*')
        .in('id', ids)
        .is('deleted_at', null)
        .order('created_at', { ascending: true });
      if (wErr) throw wErr;
      const list = (ws ?? []) as Workspace[];
      if (list.length === 0) {
        // Membership exists but no workspace row is visible: a permissions
        // (RLS) problem, not "you have no workspace". Say so plainly.
        throw new Error(
          'Your workspace membership exists but the workspace itself is not visible — ' +
          'this is a database permission issue. Reload; if it stays, run migration 0002 in Supabase.',
        );
      }
      if (request !== requestRef.current) return;
      const remembered = rememberedId(user.id);
      const { shown, hidden, canonical } = dedupeWorkspaces(list, preferId, remembered);
      canonicalRef.current = canonical;
      setWorkspaces(shown); setAllWorkspaces(list);
      setAllWorkspaces(list);
      setHiddenDuplicates(hidden);
      const rememberedShown = remembered && list.some((w) => w.id === remembered) ? remembered : null;
      setLastUsedId(rememberedShown);
      const preferShown = preferId && list.some((w) => w.id === preferId) ? preferId : undefined;
      const next = pickWorkspaceId(list, preferShown ?? currentIdRef.current, rememberedShown);
      if (preferShown && next === preferShown) setLastUsedId(next);
      setCurrent(next);
      if (next) rememberId(user.id, next);
      setBusinessNonce((n) => n + 1);
    } catch (e) {
      if (request === requestRef.current) {
        setError(errorMessage(e, 'Could not load your previous workspaces.'));
      }
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, [user, authLoading]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const current = useMemo(
    () => allWorkspaces.find((w) => w.id === currentId) ?? workspaces.find((w) => w.id === currentId) ?? null,
    [allWorkspaces, workspaces, currentId],
  );

  const currentIdOnly = current?.id ?? null;
  useEffect(() => {
    // Clear the previous workspace's businesses at once on switch, so a
    // page never shows the old workspace's business under the new name.
    setBusinesses([]);
    if (!currentIdOnly) {
      setBusinessesLoading(false);
      return;
    }
    let cancelled = false;
    setBusinessesLoading(true);
    requireSupabase()
      .from('businesses')
      .select('*')
      .eq('workspace_id', currentIdOnly)
      .order('created_at', { ascending: true })
      .then(({ data, error: bErr }) => {
        if (cancelled) return;
        setBusinessesLoading(false);
        if (bErr) setError(`Could not load businesses for this workspace: ${bErr.message}`);
        else setBusinesses(dedupeBusinesses((data ?? []) as Business[]));
      }, (e: unknown) => {
        if (cancelled) return;
        setBusinessesLoading(false);
        setError(errorMessage(e, 'Could not load businesses for this workspace.'));
      });
    return () => {
      cancelled = true;
    };
  }, [currentIdOnly, businessNonce]);

  const value: WorkspaceState = {
    workspaces,
    allWorkspaces,
    roles,
    lastUsedId,
    current,
    currentRole: current ? roles[current.id] ?? null : null,
    businesses: businesses.filter((b) => b.workspace_id === currentId),
    businessesLoading,
    hiddenDuplicates,
    loading,
    error,
    selectWorkspace(id) {
      const shownId = id;
      if (allWorkspaces.length && !allWorkspaces.some((w) => w.id === shownId)) return;
      setError(null);
      setCurrent(shownId);
      setLastUsedId(shownId);
      if (user) rememberId(user.id, shownId);
    },
    addWorkspace(ws) {
      setAllWorkspaces((prev) => (prev.some((w) => w.id === ws.id) ? prev : [...prev, ws]));
      setWorkspaces((prev) => (prev.some((w) => w.id === ws.id) ? prev : [...prev, ws]));
      setRoles((prev) => ({ ...prev, [ws.id]: prev[ws.id] ?? 'owner' }));
      setCurrent(ws.id);
      setLastUsedId(ws.id);
      if (user) rememberId(user.id, ws.id);
    },
    addBusiness(b) {
      if (b.workspace_id !== currentIdRef.current) return;
      setBusinesses((prev) => dedupeBusinesses([b, ...prev.filter((x) => x.id !== b.id)]));
    },
    refresh,
  };

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceState {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return ctx;
}
