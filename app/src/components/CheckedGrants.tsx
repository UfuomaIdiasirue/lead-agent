import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card } from './ui';
import { dedupeCards } from '../lib/cardFormats';
import { cleanInline } from '../lib/markdown';
import { useWorkspace } from '../context/WorkspaceContext';
import { useApplications } from '../lib/useApplications';
import { grantKey, grantStatusLabel, matchCheckedGrants, whereLabel, type Grant } from '../lib/grants';

/** Grants from the checked list, shown next to a live grant search so known funders are never missed. */
export default function CheckedGrants({ query, geography }: { query: string; geography: string }) {
  const { current } = useWorkspace();
  const { find } = useApplications(current?.id ?? null);
  const [grants, setGrants] = useState<Grant[]>([]);
  const [showCount, setShowCount] = useState(6);
  useEffect(() => {
    let live = true;
    void import('../lib/loadCheckedGrants').then((m) => m.loadCheckedGrants()).then((g) => { if (live) setGrants(g); });
    return () => { live = false; };
  }, []);
  const { found: matched, terms } = useMemo(() => matchCheckedGrants(grants, query, geography), [grants, query, geography]);
  const found = useMemo(() => dedupeCards(matched, (g) => `${g.program} ${g.funder}`, (g) => g.url), [matched]);
  useEffect(() => { setShowCount(6); }, [query, geography]);
  if (!found.length) return null;
  return (
    <Card>
      <h2 className="font-semibold">{found.length} already on the checked grants list</h2>
      <ul className="mt-3 space-y-3 text-sm">
        {found.slice(0, showCount).map((g) => (
          <li key={`${g.funder}|${g.program}`}>
            <a className="font-semibold text-teal-glow hover:underline" href={g.url} target="_blank" rel="noreferrer">{cleanInline(g.program)}</a>
            <p className="text-mist-300">{find({ itemKey: grantKey(g), url: g.url })?.status === 'applied' ? 'You already applied. Do not apply again' : grantStatusLabel(g)}. Amount: {cleanInline(g.amount)}. Deadline: {cleanInline(g.rolling_or_deadline)}. {whereLabel(g)}.</p>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <p className="text-sm text-mist-300" role="status">Showing {Math.min(showCount, found.length)} of {found.length}.</p>
        {showCount < found.length ? <Button variant="ghost" onClick={() => setShowCount((n) => n + 6)}>Show more ({found.length - showCount} more)</Button> : null}
        {showCount > 6 ? <Button variant="ghost" onClick={() => setShowCount(6)}>Show fewer</Button> : null}
      </div>
      <Link className="mt-3 inline-block text-sm font-semibold text-teal-glow hover:underline" to={`/grants?q=${encodeURIComponent(terms)}`}>See details on Grants</Link>
    </Card>
  );
}
