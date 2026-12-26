import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, EmptyState } from './ui';
import { cleanInline } from '../lib/markdown';
import { formatDate } from '../lib/format';
import { requireSupabase } from '../lib/supabase';
import { useWorkspace } from '../context/WorkspaceContext';
import { BUSINESS_MODELS, type Workspace } from '../lib/types';
import { canDeleteWorkspace, duplicateGroupSizes, isWorkspaceRestorable, workspaceRestoreDaysLeft, WORKSPACE_RESTORE_DAYS, type WorkspaceCounts } from '../lib/workspaceDetails';

/** Every workspace, including same-name duplicates hidden from lists.
 *  Details + counts + last used. Easy delete: tap Delete, tap Yes.
 *  Soft delete, verified, with Undo. Nothing auto-deleted. */
export default function WorkspaceDetails() {
  const { allWorkspaces, roles, lastUsedId, current, selectWorkspace, refresh } = useWorkspace();
  const navigate = useNavigate();
  const [counts, setCounts] = useState<Record<string, WorkspaceCounts>>({});
  const [countsError, setCountsError] = useState('');
  const [loadingCounts, setLoadingCounts] = useState(false);
  const [deleteId, setDeleteId] = useState('');
  const [undo, setUndo] = useState<{ id: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [deleted, setDeleted] = useState<Workspace[]>([]);
  const [deletedRoles, setDeletedRoles] = useState<Record<string, string>>({});

  // Persistent undo: deleted workspaces are loaded from the database on
  // every visit, so Restore still works after reload / logout / new device.
  const loadDeleted = useCallback(async () => {
    try {
      const db = requireSupabase();
      const { data: auth } = await db.auth.getUser();
      if (!auth.user) return;
      const { data: memberships, error: mErr } = await db
        .from('workspace_members').select('workspace_id, role').eq('user_id', auth.user.id);
      if (mErr) throw mErr;
      const ids = [...new Set((memberships ?? []).map((m) => m.workspace_id as string))];
      const roleMap: Record<string, string> = {};
      for (const m of memberships ?? []) roleMap[m.workspace_id as string] = m.role as string;
      setDeletedRoles(roleMap);
      if (!ids.length) { setDeleted([]); return; }
      const { data: ws, error: wErr } = await db.from('workspaces')
        .select('*').in('id', ids).not('deleted_at', 'is', null)
        .order('deleted_at', { ascending: false });
      if (wErr) throw wErr;
      const all = (ws ?? []) as Workspace[];
      // Restore window is 7 days. Expired ones leave the list for good:
      // the owner hard-deletes the row (children cascade); anyone else
      // simply no longer sees it and cannot restore it.
      const expired = all.filter((w) => !isWorkspaceRestorable(w.deleted_at));
      for (const w of expired) {
        if (roleMap[w.id] !== 'owner' || !w.deleted_at) continue;
        const cutoff = new Date(Date.now() - WORKSPACE_RESTORE_DAYS * 24 * 60 * 60 * 1000).toISOString();
        await db.from('workspaces').delete().eq('id', w.id).lt('deleted_at', cutoff);
      }
      setDeleted(all.filter((w) => isWorkspaceRestorable(w.deleted_at)));
    } catch { /* deleted list is best-effort; main list still works */ }
  }, []);
  useEffect(() => { void loadDeleted(); }, [loadDeleted, allWorkspaces.length]);
  // Links from the workspace switcher / Home land here: jump straight to
  // the delete list instead of leaving the user to hunt for it.
  useEffect(() => {
    if (window.location.hash !== '#delete-workspace') return;
    const t = window.setTimeout(() => {
      document.getElementById('delete-workspace')?.scrollIntoView({ block: 'start' });
    }, 50);
    return () => window.clearTimeout(t);
  }, []);

  async function restoreWorkspace(w: Workspace) {
    if (!isWorkspaceRestorable(w.deleted_at)) {
      setError('The 7 days to restore this workspace are over, so it cannot be brought back.');
      await loadDeleted(); return;
    }
    const role = deletedRoles[w.id];
    if (role !== 'owner' && role !== 'admin') {
      setError('Only an owner or admin can restore this workspace.'); return;
    }
    setBusy(true); setError('');
    try {
      const db = requireSupabase();
      const cutoff = new Date(Date.now() - WORKSPACE_RESTORE_DAYS * 24 * 60 * 60 * 1000).toISOString();
      const { data, error: upErr } = await db.from('workspaces')
        .update({ deleted_at: null }).eq('id', w.id).gt('deleted_at', cutoff)
        .select('id, deleted_at');
      if (upErr) throw upErr;
      if (!data?.length || data[0].deleted_at !== null) {
        throw new Error('Restore did not go through — you may not have permission. Nothing changed.');
      }
      // Read back from the database: only claim restored when it is visible again.
      const { data: check } = await db.from('workspaces')
        .select('id, deleted_at').eq('id', w.id).is('deleted_at', null).maybeSingle();
      if (!check) throw new Error('Restore could not be verified. Reload and check Deleted workspaces below.');
      setNotice(`“${w.name}” is back.`);
      setUndo(null);
      await refresh(w.id);
      await loadDeleted();
    } catch (e) {
      setError(`Could not restore: ${e instanceof Error ? e.message : 'unknown error'}.`);
    } finally { setBusy(false); }
  }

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
  // Duplicates first so they are easy to see and delete; then newest.
  const ordered = [...allWorkspaces].sort((a, b) =>
    ((dupSizes.get(b.id) ?? 1) > 1 ? 1 : 0) - ((dupSizes.get(a.id) ?? 1) > 1 ? 1 : 0)
    || b.created_at.localeCompare(a.created_at));
  const dupNumber = new Map<string, number>();
  const seenNames = new Map<string, number>();
  for (const w of ordered) {
    if ((dupSizes.get(w.id) ?? 1) > 1) {
      const key = w.name.trim().toLowerCase().replace(/\s+/g, ' ');
      const n = (seenNames.get(key) ?? 0) + 1;
      seenNames.set(key, n); dupNumber.set(w.id, n);
    }
  }
  const duplicateCount = allWorkspaces.filter((w) => (dupSizes.get(w.id) ?? 1) > 1).length;

  async function doDelete(id: string, name: string) {
    const check = canDeleteWorkspace({ role: roles[id] ?? null, totalWorkspaces: allWorkspaces.length });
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
      setNotice(`Deleted “${name}”. Your other workspaces were not touched.`);
      setUndo({ id, name });
      setDeleteId('');
      const remaining = allWorkspaces.find((w) => w.id !== id);
      await refresh(current?.id === id ? remaining?.id : current?.id);
      await loadDeleted();
    } catch (e) {
      setError(`Could not delete: ${e instanceof Error ? e.message : 'unknown error'}. Nothing was deleted.`);
    } finally { setBusy(false); }
  }

  async function undoDelete() {
    if (!undo) return;
    setBusy(true); setError('');
    try {
      const db = requireSupabase();
      const { data, error: upErr } = await db.from('workspaces')
        .update({ deleted_at: null }).eq('id', undo.id).select('id, deleted_at');
      if (upErr) throw upErr;
      if (!data?.length || data[0].deleted_at !== null) throw new Error('Undo did not go through. Nothing changed.');
      const { data: check } = await db.from('workspaces')
        .select('id, deleted_at').eq('id', undo.id).is('deleted_at', null).maybeSingle();
      if (!check) throw new Error('Undo could not be verified. Use Restore under Deleted workspaces below.');
      setNotice(`“${undo.name}” is back.`);
      setUndo(null);
      await refresh(undo.id);
      await loadDeleted();
    } catch (e) {
      setError(`Could not undo: ${e instanceof Error ? e.message : 'unknown error'}.`);
    } finally { setBusy(false); }
  }

  return (
    <Card className="scroll-mt-24 border border-red-900/70" >
      <div id="delete-workspace" className="scroll-mt-24">
      <div className="rounded-xl bg-red-700 px-4 py-3 text-white sm:px-5">
        <p className="text-xl font-bold leading-tight">Delete a workspace here</p>
        <p className="mt-1 text-sm font-semibold">Duplicates are listed first with their counts.</p>
        <p className="mt-0.5 text-sm text-red-100">Tap Delete on a workspace below, then tap Yes, delete.</p>
      </div>
      <h2 className="mt-4 text-xl font-bold text-mist-100">All your workspaces ({allWorkspaces.length})</h2>
      <p className="mt-1 text-base text-mist-200">
        Duplicates with the same name are first. Check the leads/searches count, then delete the copy you do not want.
        {duplicateCount > 0 ? ` ${duplicateCount} workspaces share a name with another (marked Duplicate).` : ''}
      </p>
      <ol className="mt-3 grid gap-2 text-sm font-semibold text-mist-100 sm:grid-cols-3">
        <li className="rounded-lg border border-red-900/70 bg-red-950/30 px-3 py-2"><span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-sm text-white">1</span>Find the workspace below</li>
        <li className="rounded-lg border border-red-900/70 bg-red-950/30 px-3 py-2"><span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-sm text-white">2</span>Tap its red Delete this workspace button</li>
        <li className="rounded-lg border border-red-900/70 bg-red-950/30 px-3 py-2"><span className="mr-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-sm text-white">3</span>Tap Yes, delete</li>
      </ol>
      <p className="mt-3 text-base text-mist-300">Made a mistake? Tap Undo delete, or Restore below within 7 days. After 7 days it is gone for good.</p>
      </div>
      {notice ? (
        <p role="status" className="mb-3 mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100">
          <span>{cleanInline(notice)}</span>
          {undo ? <button type="button" disabled={busy} className="min-h-11 rounded-xl bg-teal-500 px-5 py-2 font-bold text-navy-950 hover:bg-teal-glow disabled:opacity-50" onClick={() => void undoDelete()}>Undo delete</button> : null}
        </p>
      ) : null}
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
          {ordered.map((w) => {
            const c = counts[w.id];
            const isCurrent = current?.id === w.id;
            const isLastUsed = lastUsedId === w.id;
            const dup = (dupSizes.get(w.id) ?? 1) > 1;
            const role = roles[w.id] ?? null;
            const check = canDeleteWorkspace({ role, totalWorkspaces: allWorkspaces.length });
            return (
              <li key={w.id} className={`rounded-xl border-2 p-4 text-sm ${dup ? 'border-amber-700/80 bg-amber-950/10' : 'border-navy-700'}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="break-words text-lg font-bold text-mist-100">{cleanInline(w.name)}</span>
                  {isCurrent ? <span className="rounded-full bg-teal-500/15 px-2 py-0.5 text-xs font-semibold text-teal-glow">Open now</span> : null}
                  {isLastUsed ? <span className="rounded-full bg-navy-700 px-2 py-0.5 text-xs">Last used</span> : null}
                  {dup ? <span className="rounded-full bg-amber-950 px-2 py-0.5 text-xs font-semibold text-amber-200">Duplicate {dupNumber.get(w.id)} of {dupSizes.get(w.id)} with this name</span> : null}
                  <span className="rounded-full bg-navy-700 px-2 py-0.5 text-xs capitalize">Your role: {role ?? 'member'}</span>
                </div>
                <p className="mt-2 text-base font-semibold text-mist-100" aria-live="polite">
                  {loadingCounts && !c ? 'Counting businesses, leads and searches…'
                    : c ? `${c.businesses} business${c.businesses === 1 ? '' : 'es'} · ${c.leads} leads · ${c.searches} searches · ${c.members} people`
                    : 'Counts not loaded yet'}
                </p>
                <p className="mt-1 text-xs text-mist-400">
                  {BUSINESS_MODELS.find((m) => m.value === w.business_model)?.label ?? w.business_model}
                  {' · Created '}{formatDate(w.created_at)}{' · Last changed '}{formatDate(w.updated_at)}
                </p>
                <div className="mt-4 flex flex-col gap-3">
                  {deleteId !== w.id ? (
                    <Button variant="danger" disabled={!check.ok || busy} title={check.ok ? '' : check.reason}
                      aria-label={`Delete workspace ${w.name}${dup ? `, duplicate ${dupNumber.get(w.id)} of ${dupSizes.get(w.id)}` : ''}`}
                      className="min-h-11 w-full bg-red-600 px-4 py-2.5 text-base font-bold text-white hover:bg-red-500 sm:w-auto sm:min-w-56 sm:self-start"
                      onClick={() => { setDeleteId(w.id); setError(''); }}>
                      Delete this workspace
                    </Button>
                  ) : null}
                  {!isCurrent ? (
                    <Button variant="ghost" onClick={() => { selectWorkspace(w.id); navigate('/'); }}>
                      Open this workspace
                    </Button>
                  ) : (
                    <span className="text-sm font-semibold text-teal-glow">This is the workspace open now.</span>
                  )}
                </div>
                {!check.ok ? <p className="mt-2 text-xs text-mist-400">{cleanInline(check.reason)}</p> : null}
                {deleteId === w.id ? (
                  <div className="mt-3 rounded-xl border border-red-900/70 bg-red-950/30 p-4">
                    <p className="text-lg font-bold text-red-100">Delete “{cleanInline(w.name)}”{dup ? ` — Duplicate ${dupNumber.get(w.id)} of ${dupSizes.get(w.id)}` : ''}?</p>
                    <p className="mt-1 text-mist-200">
                      Its {c ? `${c.leads} leads and ${c.searches} searches` : 'leads and searches'} will be hidden.
                      Your other workspaces stay. You can Undo right after, or Restore it below within 7 days. After 7 days it cannot be restored.
                    </p>
                    <div className="mt-4 flex flex-col gap-3">
                      <Button variant="danger" autoFocus disabled={busy} onClick={() => void doDelete(w.id, w.name)}
                        className="min-h-11 w-full bg-red-600 px-4 py-2.5 text-base font-bold text-white hover:bg-red-500 sm:w-auto sm:min-w-56 sm:self-start">
                        {busy ? 'Deleting…' : 'Yes, delete'}
                      </Button>
                      <Button variant="ghost" disabled={busy} onClick={() => { setDeleteId(''); setError(''); }}
                        className="min-h-11 w-full px-4 py-2.5 text-base font-semibold sm:w-auto sm:min-w-40 sm:self-start">
                        Keep
                      </Button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {deleted.length ? (
        <div className="mt-5 rounded-xl border border-amber-900/70 bg-amber-950/20 p-4">
          <h3 className="font-semibold">Deleted workspaces ({deleted.length}) — restore within 7 days</h3>
          <p className="mt-1 text-sm text-mist-400">
            You have 7 days to restore a deleted workspace. After 7 days it is permanently removed and cannot be brought back.
            Tap Restore to bring one back with its leads and searches.
          </p>
          <ul className="mt-3 space-y-2">
            {deleted.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-navy-700 p-3 text-sm">
                <span className="font-semibold">{cleanInline(w.name)}</span>
                <span className="text-mist-400">Deleted {w.deleted_at ? formatDate(w.deleted_at) : ''} · Created {formatDate(w.created_at)}</span>
                <span className="rounded-full bg-amber-950 px-2 py-0.5 text-xs font-semibold text-amber-200">
                  {workspaceRestoreDaysLeft(w.deleted_at)} day{workspaceRestoreDaysLeft(w.deleted_at) === 1 ? '' : 's'} left to restore
                </span>
                <Button disabled={busy} onClick={() => void restoreWorkspace(w)} className="min-h-11">
                  {busy ? 'Restoring…' : 'Restore workspace'}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}
