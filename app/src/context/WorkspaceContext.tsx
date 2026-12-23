import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
  type ReactNode,
} from 'react';
import { requireSupabase } from '../lib/supabase';
import { errorMessage } from '../lib/errors';
import type { Business, Role, Workspace } from '../lib/types';
import { pickWorkspaceId } from '../lib/workspaceChoice';
import { useAuth } from './AuthContext';

interface WorkspaceState {
  workspaces: Workspace[];
  /** Role per workspace id, for the chooser list. */
  roles: Record<string, Role>;
  /** Workspace this user used last (remembered per user). */
  lastUsedId: string | null;
  current: Workspace | null;
  currentRole: Role | null;
  businesses: Business[];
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
  return localStorage.getItem(storageKeyFor(userId)) ?? localStorage.getItem(STORAGE_KEY);
}
function rememberId(userId: string, id: string) {
  localStorage.setItem(storageKeyFor(userId), id);
  localStorage.setItem(STORAGE_KEY, id);
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [roles, setRoles] = useState<Record<string, Role>>({});
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [lastUsedId, setLastUsedId] = useState<string | null>(null);
  const requestRef = useRef(0);
  const [businesses, setBusinesses] = useState<Business[]>([]);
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
      setWorkspaces([]);
      setBusinesses([]);
      setCurrentId(null);
      setLastUsedId(null);
      setLoading(false);
      return;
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

      const ids = (memberships ?? []).map((m) => m.workspace_id as string);
      const roleMap: Record<string, Role> = {};
      for (const m of memberships ?? []) roleMap[m.workspace_id as string] = m.role as Role;
      setRoles(roleMap);

      if (request !== requestRef.current) return;
      if (ids.length === 0) {
        setWorkspaces([]);
        setBusinesses([]);
        setCurrentId(null);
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
      setWorkspaces(list);
      const remembered = rememberedId(user.id);
      setLastUsedId(remembered && list.some((w) => w.id === remembered) ? remembered : null);
      const next = pickWorkspaceId(list, preferId, remembered);
      if (preferId && next === preferId) setLastUsedId(next);
      setCurrentId(next);
      if (next) rememberId(user.id, next);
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
    () => workspaces.find((w) => w.id === currentId) ?? null,
    [workspaces, currentId],
  );

  useEffect(() => {
    if (!current) {
      setBusinesses([]);
      return;
    }
    let cancelled = false;
    requireSupabase()
      .from('businesses')
      .select('*')
      .eq('workspace_id', current.id)
      .order('created_at', { ascending: true })
      .then(({ data, error: bErr }) => {
        if (cancelled) return;
        if (bErr) setError(bErr.message);
        else setBusinesses((data ?? []) as Business[]);
      });
    return () => {
      cancelled = true;
    };
  }, [current]);

  const value: WorkspaceState = {
    workspaces,
    roles,
    lastUsedId,
    current,
    currentRole: current ? roles[current.id] ?? null : null,
    businesses,
    loading,
    error,
    selectWorkspace(id) {
      setCurrentId(id);
      setLastUsedId(id);
      if (user) rememberId(user.id, id);
    },
    addWorkspace(ws) {
      setWorkspaces((prev) => (prev.some((w) => w.id === ws.id) ? prev : [...prev, ws]));
      setRoles((prev) => ({ ...prev, [ws.id]: prev[ws.id] ?? 'owner' }));
      setCurrentId(ws.id);
      setLastUsedId(ws.id);
      if (user) rememberId(user.id, ws.id);
    },
    addBusiness(b) {
      setBusinesses((prev) => (prev.some((x) => x.id === b.id) ? prev : [...prev, b]));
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
