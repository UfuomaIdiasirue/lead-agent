/** Cross-device sync stored in businesses.icp.sync (existing JSON column,
 *  no migration). Each field keeps { value, updatedAt } so the newest
 *  copy wins and a stale device cannot overwrite fresh work. RLS on
 *  businesses already limits rows to workspace members. */

export interface SyncEntry<T = unknown> { value: T; updatedAt: string }
export type SyncBag = Record<string, SyncEntry>;

export function readSyncBag(icp: unknown): SyncBag {
  const sync = (icp as { sync?: unknown } | null | undefined)?.sync;
  if (!sync || typeof sync !== 'object' || Array.isArray(sync)) return {};
  const out: SyncBag = {};
  for (const [k, v] of Object.entries(sync as Record<string, unknown>)) {
    const e = v as Partial<SyncEntry> | null;
    if (e && typeof e === 'object' && 'value' in e && typeof e.updatedAt === 'string') {
      out[k] = { value: e.value, updatedAt: e.updatedAt };
    }
  }
  return out;
}

export function readSyncField<T>(icp: unknown, field: string): SyncEntry<T> | null {
  const e = readSyncBag(icp)[field];
  return e ? (e as SyncEntry<T>) : null;
}

/** Return a new icp with one sync field replaced; other icp keys kept. */
export function mergeSyncField(icp: unknown, field: string, value: unknown, updatedAt: string): Record<string, unknown> {
  const base = icp && typeof icp === 'object' && !Array.isArray(icp) ? { ...(icp as Record<string, unknown>) } : {};
  base.sync = { ...readSyncBag(icp), [field]: { value, updatedAt } };
  return base;
}

export function isEmptyValue(v: unknown): boolean {
  if (v == null || v === '') return true;
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === 'object') return Object.keys(v as object).length === 0;
  return false;
}

/** Use the account copy when it is newer than what this device last synced,
 *  or when this device has nothing and the account does. */
export function shouldUseRemote(localSyncedAt: string | null, localValue: unknown, remote: SyncEntry | null): boolean {
  if (!remote || isEmptyValue(remote.value)) return false;
  if (isEmptyValue(localValue)) return true;
  if (!localSyncedAt) return false; // unsynced local work: keep it, push it up
  return remote.updatedAt > localSyncedAt;
}

export const SYNC_FIELDS = [
  'resumeText', 'resumeRole', 'resumeVersions', 'resumeSelectedId', 'applications',
  'predictionSignals', 'predictionMeta',
  'sprintDone', 'followUps', 'proof',
  'quotes', 'tenders', 'team', 'trends', 'credits',
] as const;
