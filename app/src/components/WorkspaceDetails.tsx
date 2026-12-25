import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, EmptyState } from './ui';
import { cleanInline } from '../lib/markdown';
import { formatDate } from '../lib/format';
import { requireSupabase } from '../lib/supabase';
import { useWorkspace } from '../context/WorkspaceContext';
import { BUSINESS_MODELS } from '../lib/types';
import { canDeleteWorkspace, duplicateGroupSizes, type WorkspaceCounts } from '../lib/workspaceDetails';

/** Every workspace, including same-name duplicates hidden from lists.
 *  Details + counts + last used. Delete is the user's choice only:
 *  type the name, tick understanding, confirm — soft delete, verified.
 *  Nothing is ever deleted automatically. */
export default function WorkspaceDetails() {
  const { allWorkspaces, roles, lastUsedId, current, selectWorkspace, refresh } = useWorkspace();
  const navigate = useNavigate();
  const [counts, setCounts] = useState<Record<string, WorkspaceCounts>>({});
  const [countsError, setCountsError] = useState('');
  const [loadingCounts, setLoadingCounts] = useState(false);
  const [deleteId, setDeleteId] = useState('');
  const [typed, setTyped] = useState('');
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadCounts = useCallback(async () => {
    if (!allWorkspaces.length) return;
    setLoadingCounts(true); setCountsError('');
    const db = requireSupabase();
    const next: Record<string, WorkspaceCounts> = {};
    try {
      await Promise.all(allWorkspaces.map(async (w) => {
        const [b, l, s, m] = await Promise.all([
          db.from('businesses').select('id', { count: 'exact', head: true }).eq('workspace_id', w.id),
          db.from('leads').select('id', { count: 'exact', head: true }).eq('workspace_id', w.id).is('deleted_at', null),
          db.from('searches').select('id', { count: 'exact', head: true }).eq('workspace_id', w.id),
          db.from('workspace_members').select('id', { count: 'exact', head: true }).eq('workspace_id', w.id),
        ]);
        const failed = [b, l, s, m].find((x) => x.error);
        if (failed?.error) throw failed.error;
        next[w.id] = { businesses: b.count ?? 0, leads: l.count ?? 0, searches: s.count ?? 0, members: m.count ?? 0 };
      }));
      setCounts(next);
    } catch (e) {
      setCountsError(`Counts could not load: ${e instanceof Error ? e.message : 'unknown error'}. Your workspaces are safe — try again.`);
    } finally { setLoadingCounts(false); }
  }, [allWorkspaces]);

  useEffect(() => { void loadCounts(); }, [loadCounts]);

  const dupSizes = duplicateGroupSizes(allWorkspaces);
  const duplicateCount = allWorkspaces.filter((w) => (dupSizes.get(w.id) ?? 1) > 1).length;

  async function doDelete(id: string, name: string) {
    const check = canDeleteWorkspace({
      role: roles[id] ?? null, totalWorkspaces: allWorkspaces.length,
      typedName: typed, workspaceName: name, understood,
    });
    if (!check.ok) { setError(check.reason); return; }
    setBusy(true); setError(''); setNotice('');
    try {
      const db = requireSupabase();
      const { data, error: upErr } = await db.from('workspaces')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', id).is('deleted_at', null)
        .select('id, deleted_at');
      if (upErr) throw upErr;
      if (!data?.length) throw new Error('Delete did not go through — you may not have permission. Nothing was deleted.');
      setNotice(`Deleted “${name}”. It is hidden from your lists. Your other workspaces were not touched.`);
      setDeleteId(''); setTyped(''); setUnderstood(false);
      const remaining = allWorkspaces.find((w) => w.id !== id);
      await refresh(current?.id === id ? remaining?.id : current?.id);
    } catch (e) {
      setError(`Could not delete: ${e instanceof Error ? e.message : 'unknown error'}. Nothing was deleted.`);
    } finally { setBusy(false); }
  }

  return (
    <Card>
      <h2 className="mb-1 font-semibold">All your workspaces ({allWorkspaces.length})</h2>
      <p className="mb-3 text-sm text-mist-400">
        Every workspace you belong to, including same-name duplicates that are hidden from the menu.
        Nothing here is deleted automatically — deleting is always your choice, with confirmation.
        {duplicateCount > 0 ? ` ${duplicateCount} of these share a name with another workspace (marked Duplicate).` : ''}
      </p>
      {notice ? <p role="status" className="mb-3 rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100">{cleanInline(notice)}</p> : null}
      {error ? <p role="alert" className="mb-3 rounded-lg border border-red-800/70 bg-red-950/50 px-3 py-2 text-sm text-red-200">{cleanInline(error)}</p> : null}
      {countsError ? (
        <p role="alert" className="mb-3 text-sm text-amber-200">{cleanInline(countsError)}{' '}
          <button type="button" className="font-semibold underline" onClick={() => void loadCounts()}>Try counts again</button>
        </p>
      ) : null}
      {allWorkspaces.length === 0 ? (
        <EmptyState title="No workspaces loaded" body="Reload the page — your workspaces will list here." />
      ) : (
        <ul className="space-y-3">
          {allWorkspaces.map((w) => {
            const c = counts[w.id];
            const isCurrent = current?.id === w.id;
            const isLastUsed = lastUsedId === w.id;
            const dup = (dupSizes.get(w.id) ?? 1) > 1;
            const role = roles[w.id] ?? null;
            const check = canDeleteWorkspace({
              role, totalWorkspaces: allWorkspaces.length,
              typedName: typed, workspaceName: w.name, understood,
            });
            return (
              <li key={w.id} className="rounded-xl border border-navy-700 p-4 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-mist-100">{cleanInline(w.name)}</span>
                  {isCurrent ? <span className="rounded-full bg-teal-500/15 px-2 py-0.5 text-xs font-semibold text-teal-glow">Open now</span> : null}
                  {isLastUsed ? <span className="rounded-full bg-navy-700 px-2 py-0.5 text-xs">Last used</span> : null}
                  {dup ? <span className="rounded-full bg-amber-950 px-2 py-0.5 text-xs font-semibold text-amber-200">Duplicate name</span> : null}
                  <span className="rounded-full bg-navy-700 px-2 py-0.5 text-xs capitalize">Your role: {role ?? 'member'}</span>
                </div>
                <dl className="mt-2 grid gap-1 text-mist-300 sm:grid-cols-2">
                  <div>How it makes money: {BUSINESS_MODELS.find((m) => m.value === w.business_model)?.label ?? w.business_model}</div>
                  <div>Created: {formatDate(w.created_at)}</div>
                  <div>Last changed: {formatDate(w.updated_at)}</div>
                  <div>
                    {loadingCounts && !c ? 'Counting businesses, leads, searches…'
                      : c ? `${c.businesses} business${c.businesses === 1 ? '' : 'es'} · ${c.leads} leads · ${c.searches} searches · ${c.members} people`
                      : 'Counts not loaded yet'}
                  </div>
                </dl>
                <div className="mt-3 flex flex-wrap gap-2">
                  {!isCurrent ? (
                    <Button variant="ghost" onClick={() => { selectWorkspace(w.id); navigate('/'); }}>
                      Open this workspace
                    </Button>
                  ) : null}
                  {deleteId !== w.id ? (
                    <Button variant="danger" onClick={() => { setDeleteId(w.id); setTyped(''); setUnderstood(false); setError(''); }}>
                      Delete this workspace…
                    </Button>
                  ) : null}
                </div>
                {deleteId === w.id ? (
                  <div className="mt-3 rounded-xl border border-red-900/70 bg-red-950/30 p-4">
                    <p className="font-semibold text-red-100">Delete “{cleanInline(w.name)}”?</p>
                    <p className="mt-1 text-mist-300">
                      This hides the workspace with its {c ? `${c.leads} leads and ${c.searches} searches` : 'leads and searches'}.
                      Your other workspaces stay untouched. This only happens if you confirm below.
                    </p>
                    <label className="mt-3 block">
                      Type the workspace name exactly to confirm
                      <input className="mt-1 w-full" value={typed} placeholder={w.name}
                        onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
                    </label>
                    <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-3">
                      <input type="checkbox" className="h-5 w-5 shrink-0" checked={understood}
                        onChange={(e) => setUnderstood(e.target.checked)} />
                      <span>I understand this workspace will be hidden and I chose this myself.</span>
                    </label>
                    {!check.ok && (typed || understood) ? <p className="text-sm text-amber-200">{cleanInline(check.reason)}</p> : null}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button variant="danger" disabled={busy || !check.ok} onClick={() => void doDelete(w.id, w.name)}>
                        {busy ? 'Deleting…' : `Yes, delete ${cleanInline(w.name)}`}
                      </Button>
                      <Button variant="ghost" disabled={busy}
                        onClick={() => { setDeleteId(''); setTyped(''); setUnderstood(false); setError(''); }}>
                        Keep it — cancel
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
