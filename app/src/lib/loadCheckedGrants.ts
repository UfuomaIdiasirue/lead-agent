import { useEffect, useState } from 'react';
import { CHECKED_COLUMNS, mergeCheckedGrants, type CheckedGrantRow } from './checkedGrants';
import type { Grant } from './grants';
import { GRANTS } from './grantsData';
import { requireSupabase } from './supabase';

let cached: Promise<Grant[]> | null = null;

/** The checked list from Supabase. If it cannot be read, the list built into the site is used and the next visit tries again. */
export function loadCheckedGrants(): Promise<Grant[]> {
  cached ??= (async () => {
    try {
      const { data, error } = await requireSupabase().from('checked_grants').select(CHECKED_COLUMNS).order('id').limit(1000);
      if (error) throw error;
      return mergeCheckedGrants(GRANTS, (data ?? []) as unknown as CheckedGrantRow[]);
    } catch (e) {
      console.warn('Checked grants: using the built-in list.', e);
      cached = null;
      return GRANTS;
    }
  })();
  return cached;
}

/** Shows the built-in list at once, then the Supabase one. */
export function useCheckedGrants(): Grant[] {
  const [grants, setGrants] = useState<Grant[]>(GRANTS);
  useEffect(() => {
    let live = true;
    void loadCheckedGrants().then((g) => { if (live) setGrants(g); });
    return () => { live = false; };
  }, []);
  return grants;
}
