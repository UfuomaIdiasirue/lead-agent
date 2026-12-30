import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from './ui';
import { cleanInline } from '../lib/markdown';
import { useWorkspace } from '../context/WorkspaceContext';
import { useApplications } from '../lib/useApplications';
import { grantKey, grantStatusLabel, matchCheckedGrants, whereLabel, type Grant } from '../lib/grants';

/** Grants from the checked list, shown next to a live grant search so known funders are never missed. */
export default function CheckedGrants({ query, geography }: { query: string; geography: string }) {
  const { current } = useWorkspace();
  const { find } = useApplications(current?.id ?? null);
  const [grants, setGrants] = useState<Grant[]>([]);
  useEffect(() => {
    let live = true;
    void import('../lib/loadCheckedGrants').then((m) => m.loadCheckedGrants()).then((g) => { if (live) setGrants(g); });
    return () => { live = false; };
  }, []);
  const { found, terms } = useMemo(() => matchCheckedGrants(grants, query, geography), [grants, query, geography]);
  if (!found.length) return null;
  return (
    <Card>
      <h2 className="font-semibold">{found.length} already on the checked grants list</h2>
      <ul className="mt-3 space-y-3 text-sm">
        {found.slice(0, 6).map((g) => (
          <li key={`${g.funder}|${g.program}`}>
            <a className="font-semibold text-teal-glow hover:underline" href={g.url} target="_blank" rel="noreferrer">{cleanInline(g.program)}</a>
            <p className="text-mist-300">{find({ itemKey: grantKey(g), url: g.url })?.status === 'applied' ? 'You already applied. Do not apply again' : grantStatusLabel(g)}. Amount: {cleanInline(g.amount)}. Deadline: {cleanInline(g.rolling_or_deadline)}. {whereLabel(g)}.</p>
          </li>
        ))}
      </ul>
      <Link className="mt-3 inline-block text-sm font-semibold text-teal-glow hover:underline" to={`/grants?q=${encodeURIComponent(terms)}`}>See details on Grants</Link>
    </Card>
  );
}
