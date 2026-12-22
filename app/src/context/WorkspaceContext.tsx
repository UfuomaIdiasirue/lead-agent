import {
  createContext, useCallback, useContext, useEffect, useMemo, useState,
  type ReactNode,
} from 'react';
import { requireSupabase } from '../lib/supabase';
import { errorMessage } from '../lib/errors';
import type { Business, Role, Workspace } from '../lib/types';
import { useAuth } from './AuthContext';

interface WorkspaceState {
  workspaces: Workspace[];
  current: Workspace | null;
  currentRole: Role | null;
  businesses: Business[];
  loading: boolean;
  error: string | null;
  selectWorkspace: (id: string) => void;
  refresh: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceState | null>(null);
const STORAGE_KEY = 'lead-agent:workspace-id';

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [roles, setRoles] = useState<Record<string, Role>>({});
  const [currentId, setCurrentId] = useState<string | null>(
    () => localStorage.getItem(STORAGE_KEY),
  );
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!user) {
      setWorkspaces([]);
      setBusinesses([]);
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

      if (ids.length === 0) {
        setWorkspaces([]);
        setBusinesses([]);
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
      setWorkspaces(list);

      setCurrentId((prev) => {
        const next = prev && list.some((w) => w.id === prev) ? prev : list[0]?.id ?? null;
        if (next) localStorage.setItem(STORAGE_KEY, next);
        return next;
      });
    } catch (e) {
      setError(errorMessage(e, 'Could not load workspaces.'));
    } finally {
      setLoading(false);
    }
  }, [user]);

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
    current,
    currentRole: current ? roles[current.id] ?? null : null,
    businesses,
    loading,
    error,
    selectWorkspace(id) {
      setCurrentId(id);
      localStorage.setItem(STORAGE_KEY, id);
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
