import { useCallback, useEffect, useRef, useState } from 'react';
import { applicationsLoadState, findApplication, isMissingApplicationsTable, matchLink, sharedLinks, type Applyable, type Application, type ApplicationStatus } from './applications';
import { requireSupabase } from './supabase';

/** Null means the Applied list is not switched on in the database yet. */
export async function loadApplications(workspaceId: string): Promise<Application[] | null> {
  const { data, error } = await requireSupabase().from('applications')
    .select('id, kind, item_key, link_key, title, funder, url, status, started_at, applied_at')
    .eq('workspace_id', workspaceId).order('started_at', { ascending: false }).limit(1000);
  if (error) {
    // Only a genuinely missing table means "not switched on". An empty
    // table returns [] above and is shown as a clean empty list.
    if (isMissingApplicationsTable(error)) return null;
    throw error;
  }
  return (data ?? []) as Application[];
}

export interface Applications {
  /** loading: not known yet. off: not switched on. error: could not be read. */
  state: 'loading' | 'off' | 'error' | 'ready';
  list: Application[];
  find: (item: Pick<Applyable, 'itemKey' | 'url'>) => Application | null;
  /** True when it was newly saved, false when it had been started or applied for already. */
  record: (item: Applyable, status: ApplicationStatus) => Promise<boolean>;
  undo: (id: string) => Promise<void>;
}

let sharedOnce: Promise<Set<string>> | null = null;
/** Every page must agree on which links are shared, so it is worked out in one place. */
function loadShared(): Promise<Set<string>> {
  sharedOnce ??= Promise.all([
    import('./loadCheckedGrants').then((m) => m.loadCheckedGrants()), import('./opportunitiesData'),
  ]).then(([g, o]) => new Set([...sharedLinks(g.map((x) => x.url)), ...sharedLinks(o.OPPORTUNITIES.map((x) => x.url))]))
    .catch((e) => { sharedOnce = null; throw e; });
  return sharedOnce;
}
const NONE = new Set<string>();
const OFF = { state: 'off' as const, list: [] as Application[] };
const LOADING = { state: 'loading' as const, list: [] as Application[] };

export function useApplications(workspaceId: string | null): Applications {
  const [shared, setShared] = useState<Set<string>>(NONE);
  const [saved, setSaved] = useState<{ ws: string | null; state: Applications['state']; list: Application[] }>({ ws: null, state: 'loading', list: [] });
  const wsRef = useRef(workspaceId);
  wsRef.current = workspaceId;
  const reload = useCallback(async () => {
    if (!workspaceId) return;
    let next: { state: Applications['state']; list: Application[] };
    try {
      const [list, links] = await Promise.all([loadApplications(workspaceId), loadShared()]);
      setShared(links);
      next = { state: applicationsLoadState(list), list: list ?? [] };
    } catch { next = { state: 'error', list: [] }; }
    if (wsRef.current === workspaceId) setSaved({ ws: workspaceId, ...next });
  }, [workspaceId]);
  useEffect(() => {
    void reload();
    // Coming back from the funder's site, or from another tab, shows the latest.
    const onFocus = () => void reload();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [reload]);

  // Never show one workspace's applications in another.
  const now = !workspaceId ? OFF : saved.ws === workspaceId ? saved : LOADING;
  const find = useCallback((item: Pick<Applyable, 'itemKey' | 'url'>) => findApplication(now.list, item, shared), [now.list, shared]);
  const record = useCallback(async (item: Applyable, status: ApplicationStatus) => {
    if (!workspaceId) throw new Error('No workspace');
    const { data, error } = await requireSupabase().rpc('record_application', {
      p_workspace: workspaceId, p_status: status, p_kind: item.kind, p_item_key: item.itemKey, p_link_key: matchLink(item.url, shared),
      p_title: item.title, p_funder: item.funder, p_url: item.url,
    });
    if (error) throw error;
    await reload();
    return !(data as { already: boolean }).already;
  }, [workspaceId, shared, reload]);
  const undo = useCallback(async (id: string) => {
    const { error } = await requireSupabase().from('applications').delete().eq('id', id);
    if (error) throw error;
    await reload();
  }, [reload]);
  return { state: now.state, list: now.list, find, record, undo };
}
