import { useEffect, useRef, useState } from 'react';
import { useWorkspace } from '../context/WorkspaceContext';
import { requireSupabase } from './supabase';
import { isEmptyValue, mergeSyncField, readSyncField, shouldUseRemote } from './syncStore';

/** Serialize account writes so several synced fields on one page
 *  never overwrite each other. */
let writeQueue: Promise<unknown> = Promise.resolve();
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = writeQueue.then(fn, fn);
  writeQueue = run.catch(() => undefined);
  return run;
}

async function fetchIcp(bizId: string): Promise<unknown> {
  const { data, error } = await requireSupabase()
    .from('businesses').select('icp').eq('id', bizId).maybeSingle();
  if (error) throw error;
  return (data as { icp?: unknown } | null)?.icp ?? {};
}

/** State that saves on this device instantly and syncs to the workspace
 *  account (businesses.icp.sync) so phone and desktop match.
 *  Read-back verified after every account save. No business yet =
 *  device-only, said plainly in the status line. */
export function useSyncedState<T>(localKey: string, field: string, fallback: T) {
  const { businesses, current } = useWorkspace();
  const biz = businesses[0];
  const scopedKey = `${localKey}:${current?.id ?? 'no-workspace'}:${biz?.id ?? 'no-business'}`;
  const [value, setValue] = useState<T>(fallback);
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState('Saved on this device');
  const hydratedFor = useRef<string | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load account copy once per business; push local up if account is empty.
  useEffect(() => {
    setHydrated(false);
    try { const raw = localStorage.getItem(scopedKey); setValue(raw ? JSON.parse(raw) : fallback); valueRef.current = raw ? JSON.parse(raw) : fallback; } catch { setValue(fallback); valueRef.current = fallback; }
    if (!biz) { setHydrated(true); return; }
    if (hydratedFor.current === scopedKey) { setHydrated(true); return; }
    hydratedFor.current = scopedKey;
    let cancelled = false;
    (async () => {
      try {
        const icp = await fetchIcp(biz.id);
        if (cancelled) return;
        const remote = readSyncField<T>(icp, field);
        const localSyncedAt = localStorage.getItem(`${scopedKey}:syncedAt`);
        if (shouldUseRemote(localSyncedAt, valueRef.current, remote)) {
          setValue(remote!.value);
          localStorage.setItem(scopedKey, JSON.stringify(remote!.value));
          localStorage.setItem(`${scopedKey}:syncedAt`, remote!.updatedAt);
          setStatus('Synced from your account — same on phone and desktop');
        } else if (!isEmptyValue(valueRef.current) && JSON.stringify(remote?.value) !== JSON.stringify(valueRef.current)) {
          await push(biz.id, valueRef.current);
        } else if (remote) {
          setStatus('Synced to your account — same on phone and desktop');
        }
      } catch {
        if (!cancelled) setStatus('Saved on this device — account sync will retry when you change something');
      } finally { if (!cancelled) setHydrated(true); }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopedKey]);

  async function push(bizId: string, next: T) {
    const updatedAt = new Date().toISOString();
    await enqueue(async () => {
      const icp = await fetchIcp(bizId); // fresh, so other fields are kept
      const merged = mergeSyncField(icp, field, next, updatedAt);
      const { error } = await requireSupabase()
        .from('businesses').update({ icp: merged }).eq('id', bizId);
      if (error) throw error;
      const check = readSyncField(await fetchIcp(bizId), field); // read-back
      if (!check || check.updatedAt !== updatedAt) throw new Error('read-back differed');
    });
    localStorage.setItem(`${scopedKey}:syncedAt`, updatedAt);
    setStatus('Synced to your account — same on phone and desktop');
  }

  function set(next: T | ((prev: T) => T)) {
    const resolved = typeof next === 'function' ? (next as (p: T) => T)(valueRef.current) : next;
    setValue(resolved);
    valueRef.current = resolved;
    try { localStorage.setItem(scopedKey, JSON.stringify(resolved)); } catch { /* private mode */ }
    if (!biz) {
      setStatus('Saved on this device only — add a business in Settings to sync across devices');
      return;
    }
    setStatus('Saving to your account…');
    if (timer.current) clearTimeout(timer.current);
    const bizId = biz.id;
    timer.current = setTimeout(() => {
      push(bizId, resolved).catch(() =>
        setStatus('Saved on this device — account sync failed, will retry on next change'));
    }, 700);
  }

  return [value, set, status, hydrated] as const;
}
