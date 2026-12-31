import { useEffect, useMemo, useState } from 'react';
import { FIND_LABEL, visibleFinds, type DailyFind, type FindKind } from '../lib/dailyFinds';
import { formatDate } from '../lib/format';
import { friendlyError } from '../lib/friendlyError';
import { cleanInline } from '../lib/markdown';
import { requireSupabase } from '../lib/supabase';
import { ApplyButtons } from './Applied';
import type { Applyable } from '../lib/applications';
import type { Applications } from '../lib/useApplications';
import { Button, Card, ErrorNote } from './ui';
import { dedupeCards, plainLabel } from '../lib/cardFormats';

const FIRST = 6;
const asItem = (f: DailyFind): Applyable => ({
  kind: f.kind === 'investor' || f.kind === 'accelerator' ? 'investor' : 'grant', itemKey: `find:${f.url}`, title: f.title, funder: f.site, url: f.url,
});

/** Null means the daily search is not switched on in the database yet. */
async function loadDailyFinds(kinds: FindKind[]): Promise<DailyFind[] | null> {
  const { data, error } = await requireSupabase().from('daily_finds')
    .select('id, kind, title, url, site, summary, amount, deadline, rolling, first_seen_at')
    .in('kind', kinds).order('first_seen_at', { ascending: false }).limit(300);
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') return null;
    throw error;
  }
  return (data ?? []) as DailyFind[];
}

/** What the site found by itself. Shows nothing until the daily search is switched on. */
export function DailyFinds({ kinds, checkedUrls, query = '', country = null, apps }: {
  kinds: FindKind[]; checkedUrls: string[]; query?: string; country?: string | null; apps: Applications;
}) {
  const [finds, setFinds] = useState<DailyFind[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showCount, setShowCount] = useState(FIRST);
  const wanted = kinds.join(',');
  useEffect(() => {
    let live = true;
    setError(null);
    loadDailyFinds(wanted.split(',') as FindKind[])
      .then((f) => { if (live) setFinds(f); })
      .catch((e) => { if (live) setError(friendlyError(e)); });
    return () => { live = false; };
  }, [wanted]);
  const { find } = apps;
  const list = useMemo(
    () => dedupeCards(
      visibleFinds(finds ?? [], { query, country, checkedUrls }).filter((f) => find(asItem(f))?.status !== 'applied'),
      (f) => f.title, (f) => f.url),
    [finds, query, country, checkedUrls, find]);
  useEffect(() => { setShowCount(FIRST); }, [query, country, wanted]);

  if (error) return <ErrorNote message={`Could not load newly found opportunities. ${error}`} />;
  if (!list.length) return null;
  return (
    <Card>
      <h2 className="text-lg font-semibold">Newly found, not checked yet ({list.length})</h2>
      <p className="mt-1 text-sm text-mist-300">Found by the site's own daily search. Amounts and deadlines are copied from each page, so confirm everything there before you apply.</p>
      <ul className="mt-4 divide-y divide-navy-700/60">
        {list.slice(0, showCount).map((f) => (
          <li key={f.id} className="py-4 first:pt-0 last:pb-0">
            <a className="break-words font-semibold text-teal-glow hover:underline" href={f.url} target="_blank" rel="noopener noreferrer">{cleanInline(f.title)} ↗</a>
            <p className="mt-1 text-sm text-mist-300">{plainLabel(FIND_LABEL[f.kind])} · {f.site} · Found {formatDate(f.first_seen_at)}</p>
            <p className="mt-1 text-sm text-mist-100">
              Deadline: {f.deadline ? formatDate(`${f.deadline}T12:00:00`) : f.rolling ? 'Rolling' : 'not found'} · Amount: {f.amount ?? 'not found'}
            </p>
            {f.summary ? <p className="mt-1 line-clamp-3 break-words text-sm text-mist-300">{cleanInline(f.summary)}</p> : null}
            <div className="mt-2 flex flex-wrap gap-2"><ApplyButtons item={asItem(f)} apps={apps} label={asItem(f).kind === 'investor' ? 'Pitch on their page' : 'Apply on their page'} /></div>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <p className="text-sm text-mist-300" role="status">Showing {Math.min(showCount, list.length)} of {list.length} newly found.</p>
        {showCount < list.length ? (
          <Button variant="ghost" onClick={() => setShowCount((n) => n + 12)}>Show more ({list.length - showCount} more)</Button>
        ) : null}
        {showCount > FIRST ? <Button variant="ghost" onClick={() => setShowCount(FIRST)}>Show fewer</Button> : null}
      </div>
    </Card>
  );
}
