import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { friendlyError } from '../lib/friendlyError';
import { cleanInline } from '../lib/markdown';
import { displayName, formatDateForCountry, plainLabel, plural } from '../lib/format';
import { CreateBusinessForm } from '../components/forms';
import { Button, Card, EmptyState, ErrorNote, Field, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { requireSupabase } from '../lib/supabase';
import {
  BUSINESS_MODELS, type Profile, type WorkspaceMember,
} from '../lib/types';
import { ServerSetupChecklist } from '../components/ServerSearch';
import RichText from '../components/RichText';
import { accountDeletionGuard } from '../lib/fixAll';
import { useNavigate } from 'react-router-dom';
import WorkspaceDetails from '../components/WorkspaceDetails';

export default function SettingsPage() {
  const { user, signOut } = useAuth(); const navigate = useNavigate();
  const { current, businesses, businessesLoading, hiddenDuplicates, refresh, addBusiness } = useWorkspace();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showAddBusiness, setShowAddBusiness] = useState(false);
  const [exported, setExported] = useState(false); const [deleteTyped, setDeleteTyped] = useState('');
  const [deleteShared, setDeleteShared] = useState(false); const [deleting, setDeleting] = useState(false);
  const [sharedOwned, setSharedOwned] = useState(0);

  const load = useCallback(async () => {
    if (!user || !current) { setLoading(false); return; }
    setLoading(true);
    setError(null);
    const db = requireSupabase();
    // No embedded join: workspace_members.user_id has no FK to profiles.id
    // in the schema cache, so PostgREST cannot embed. Fetch + merge here.
    const [p, m] = await Promise.all([
      db.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      db.from('workspace_members').select('*')
        .eq('workspace_id', current.id)
        .order('joined_at', { ascending: true }),
    ]);
    if (p.error) setError(`Could not load your profile: ${friendlyError(p.error)}`);
    else setProfile(p.data as Profile | null);
    if (m.error) {
      setError(`Could not load team members: ${friendlyError(m.error)}`);
    } else {
      const rows = (m.data ?? []) as WorkspaceMember[];
      const ids = [...new Set(rows.map((r) => r.user_id))];
      if (ids.length) {
        const { data: profs, error: profErr } = await db.from('profiles')
          .select('id, display_name, email').in('id', ids);
        if (profErr) {
          setError(`Members loaded, but names could not be loaded: ${friendlyError(profErr)}`);
        } else {
          const byId = new Map((profs ?? []).map((x) => [x.id as string, x]));
          for (const r of rows) {
            const prof = byId.get(r.user_id);
            r.profiles = prof
              ? { display_name: prof.display_name as string | null, email: prof.email as string | null }
              : null;
          }
        }
      }
      setMembers(rows);
    }
    try { const { data: owned } = await db.from('workspaces').select('id').eq('owner_id', user.id);
      let shared = 0; for (const w of owned ?? []) { const { count } = await db.from('workspace_members').select('id',{count:'exact',head:true}).eq('workspace_id', w.id).neq('user_id', user.id); if ((count ?? 0) > 0) shared++; }
      setSharedOwned(shared); } catch { /* deletion guard rechecks on server */ }
    setLoading(false);
  }, [user, current]);

  const scopeKey = `${user?.id ?? 'none'}:${current?.id ?? 'none'}`;
  useEffect(() => {
    // User or workspace switch: clear the previous team/profile first.
    setProfile(null); setMembers([]); setSaved(false); setShowAddBusiness(false);
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopeKey]);

  if (!current) return (
    <div role="status" aria-live="polite"><h1>Settings</h1>
      <p className="mt-1 text-sm text-mist-300">Loading your workspace...</p></div>
  );
  // Delete-a-workspace must show at once: never hide the whole page
  // behind profile/team loading. Those cards load below it.

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    if (!user || !profile) return;
    setError(null);
    setSaved(false);
    setSaving(true);
    const { data: savedRow, error: upErr } = await requireSupabase()
      .from('profiles')
      .update({
        display_name: profile.display_name?.trim() || null,
        country: profile.country?.trim() || null,
      })
      .eq('id', user.id)
      .select('*')
      .maybeSingle();
    setSaving(false);
    if (upErr) setError(`Could not save your profile: ${friendlyError(upErr)}`);
    else {
      // Last changed updates on screen straight away, from the saved row
      // when it comes back, otherwise from now.
      setProfile((prev) => prev ? {
        ...prev,
        ...((savedRow as Profile | null) ?? {}),
        updated_at: (savedRow as Profile | null)?.updated_at ?? new Date().toISOString(),
      } : prev);
      setSaved(true);
    }
  }

  async function exportData() {
    if (!user) return; const db = requireSupabase();
    const [prof, mem, owned] = await Promise.all([
      db.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      db.from('workspace_members').select('*').eq('user_id', user.id),
      db.from('workspaces').select('*').eq('owner_id', user.id)]);
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), profile: prof.data, memberships: mem.data, ownedWorkspaces: owned.data }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'lead-agent-my-data.json'; a.click(); URL.revokeObjectURL(a.href);
    setExported(true);
  }
  async function deleteAccount() {
    const guard = accountDeletionGuard({ exported, typed: deleteTyped, sharedOwned, deleteShared });
    if (guard) { setError(guard); return; }
    setDeleting(true); setError(null);
    const { error: rpcErr } = await requireSupabase().rpc('delete_my_account', { p_delete_shared: deleteShared });
    setDeleting(false);
    if (rpcErr) { setError(`Account not deleted. ${friendlyError(rpcErr)} If this says the function is missing, the owner must finish the one account-deletion setup step first.`); return; }
    await signOut(); navigate('/login');
  }
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="mt-1 text-sm text-mist-300">
          Your profile, this workspace, your team and what you sell.
          {hiddenDuplicates > 0
            ? ` You have ${plural(hiddenDuplicates, 'extra workspace')} with the same name as another — they are listed under Workspaces below, with their counts.`
            : ' Every workspace is listed under Workspaces below, with its counts.'}
        </p>
      </header>
      {!loading ? <ErrorNote message={error} /> : null}
      {loading ? (
        <div className="space-y-3" role="status" aria-live="polite">
          <Spinner label="Loading your profile and team…" />
        </div>
      ) : null}

      <Card>
        <h2 className="mb-3 font-semibold">About you</h2>
        {loading && !profile ? (
          <p className="text-sm text-mist-400" role="status">Loading your profile…</p>
        ) : profile ? (
          <form onSubmit={saveProfile} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Display name">
                <input
                  value={profile.display_name ?? ''}
                  onChange={(e) => setProfile({ ...profile, display_name: e.target.value })}
                />
              </Field>
              <Field label="Country">
                <input
                  value={profile.country ?? ''}
                  onChange={(e) => setProfile({ ...profile, country: e.target.value })}
                  placeholder="Your country"
                />
              </Field>
            </div>
            <p className="text-sm text-mist-400">
              Email: {profile.email ?? user?.email} · Plan: {plainLabel(profile.plan)}
              {profile.updated_at ? ` · Last changed ${formatDateForCountry(profile.updated_at, profile.country)}` : ''}
            </p>
            <div className="flex items-center gap-3">
              <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save profile'}</Button>
              {saved ? <span className="text-sm text-teal-glow" aria-live="polite">Saved ✓</span> : null}
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            <EmptyState title="Your profile could not load" body="Your account is fine. Try loading it again." />
            <Button variant="ghost" onClick={() => void load()}>Load my profile again</Button>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold">This workspace</h2>
        <p className="mb-3 text-sm text-mist-400">A workspace is one business or project. Its leads and searches stay separate from your other workspaces.</p>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="text-mist-400">Name</dt><dd className="break-words font-medium">{displayName(cleanInline(String(current.name ?? '')))}</dd></div>
          <div>
            <dt className="text-mist-400">How this business makes money</dt>
            <dd className="font-medium">
              {BUSINESS_MODELS.find((m) => m.value === current.business_model)?.label ?? plainLabel(current.business_model)}
            </dd>
          </div>
          <div>
            <dt className="text-mist-400">Created</dt>
            <dd className="font-medium">{formatDateForCountry(current.created_at, profile?.country)}</dd>
          </div>
          <div>
            <dt className="text-mist-400">Last changed</dt>
            <dd className="font-medium">{formatDateForCountry(current.updated_at, profile?.country)}</dd>
          </div>
        </dl>
      </Card>


      <Card>
        <h2 className="mb-3 font-semibold">People who can see this workspace</h2>
        <p className="mb-3 text-sm text-mist-400">Owner = full control. Admin = can manage the team. Member = can work with leads.</p>
        {loading && members.length === 0 ? (
          <p className="text-sm text-mist-400" role="status">Loading team members…</p>
        ) : members.length === 0 ? (
          <EmptyState title="No members found" body="Workspace members will appear here." />
        ) : (
          <ul className="divide-y divide-navy-700">
            {members.map((m) => (
              <li key={m.id} className="flex items-center justify-between py-2 text-sm">
                <span className="min-w-0 break-all">
                  {m.profiles?.display_name ?? m.profiles?.email ?? 'Team member (name not loaded)'}
                  {m.profiles?.display_name && m.profiles?.email ? (
                    <span className="text-mist-400"> · {m.profiles.email}</span>
                  ) : null}
                </span>
                <span className="rounded-full bg-navy-700 px-2 py-0.5 text-xs">{plainLabel(m.role)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-mist-400">
Only people in this workspace can see its data.
        </p>
      </Card>

      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">What you sell in this workspace</h2>
          <Button variant="ghost" onClick={() => setShowAddBusiness((v) => !v)}>
            {showAddBusiness ? 'Cancel' : '+ Add what I sell'}
          </Button>
        </div>
        <p className="mb-3 text-sm text-mist-400">Your business name, website, offer and ideal customer. Lead Agent uses only these true facts in searches and draft messages.</p>
        {businessesLoading ? (
          <p className="text-sm text-mist-400" role="status" aria-live="polite">Loading what you sell...</p>
        ) : businesses.length === 0 && !showAddBusiness ? (
          <EmptyState title="Nothing added yet" body="Add what you sell first — every search and message gets better after that." />
        ) : (
          <ul className="space-y-3">
            {businesses.map((b) => (
              <li key={b.id} className="rounded-xl border border-navy-700 p-3 text-sm">
                <p className="break-words font-medium">{displayName(cleanInline(String(b.name ?? '')))}</p>
                {b.website_url ? (
                  <a href={b.website_url} target="_blank" rel="noreferrer" className="break-all text-teal-glow hover:underline">
                    {b.website_url}
                  </a>
                ) : null}
                {b.description ? <RichText text={b.description} className="mt-1 text-mist-300" /> : null}
                {b.icp.who_decides ? (
                  <p className="mt-1 text-xs text-mist-400">Person who decides to buy: {cleanInline(String(b.icp.who_decides ?? ''))}</p>
                ) : null}
                {b.keywords.length ? (
                  <p className="mt-1 text-xs text-mist-400">Words customers use: {cleanInline(b.keywords.join(' · '))}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {showAddBusiness ? (
          <div className="mt-4">
            <CreateBusinessForm
              workspaceId={current.id}
              onCreated={async (b) => {
                setShowAddBusiness(false);
                addBusiness(b);
                await refresh(current.id);
              }}
            />
          </div>
        ) : null}
      </Card>
      <Card>
        <h2 className="font-semibold">Invite someone to your team</h2>
        <p className="mt-1 text-sm text-mist-300">
          Owners and admins manage the team. Invitees sign up first, then you add them.
        </p>
        <a className="mt-2 inline-block text-sm font-semibold text-teal-glow hover:underline"
          href={`mailto:?subject=${encodeURIComponent('Join my Lead Agent workspace')}&body=${encodeURIComponent('Sign up at https://lead-agent.pages.dev then tell me your email so I can add you to the workspace.')}`}>
          Draft invite email →
        </a>
      </Card>

      <Card>
        <h2 className="font-semibold">Billing</h2>
        <p className="mt-1 text-sm text-mist-300">
Free in early access. No charging yet.
        </p>
      </Card>

      {/* Workspaces and delete live below the workspace info and actions:
          clear when needed, never the most prominent thing on the page. */}
      <Card>
        <h2 className="font-semibold">Finish setup</h2>
        <p className="mt-1 text-sm text-mist-300">Alerts, GitHub monitoring, AI visibility, social queue, billing setup, email test and BestieConnect readiness.</p>
        <a className="mt-2 inline-block text-sm font-semibold text-teal-glow underline" href="/setup-centre">Open Finish setup</a>
      </Card>
      <WorkspaceDetails />
      <Card>
        <h2 className="font-semibold">Delete my account</h2>
        <p className="mt-1 text-sm text-mist-300">Export first. Deleting removes your login, profile, memberships and workspaces you own. Shared workspaces you own block deletion unless you tick delete them too. A small audit record that deletion happened may remain, without lead or message content.</p>
        {sharedOwned > 0 ? <p className="mt-2 text-sm text-amber-signal">You own {sharedOwned} shared workspace(s) with other people.</p> : null}
        <div className="mt-3 flex flex-wrap gap-2"><Button variant="ghost" onClick={exportData}>Export my data</Button></div>
        <label className="check-row mt-2"><input type="checkbox" checked={exported} onChange={(e)=>setExported(e.target.checked)} />I exported, or I do not need an export</label>
        <label className="check-row"><input type="checkbox" checked={deleteShared} onChange={(e)=>setDeleteShared(e.target.checked)} />Delete shared workspaces I own too</label>
        <Field label="Type DELETE to confirm"><input value={deleteTyped} onChange={(e)=>setDeleteTyped(e.target.value)} autoComplete="off" /></Field>
        <Button variant="danger" className="mt-3" disabled={deleting} onClick={deleteAccount}>{deleting ? 'Deleting…' : 'Delete my account'}</Button>
      </Card>

      <details className="rounded-2xl border border-navy-700 bg-navy-900/60 px-5 py-2">
        <summary>Advanced setup</summary>
        <div className="space-y-4 pb-4">
      <Card>
        <h2 className="font-semibold">Domain and email alerts</h2>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-mist-300">
          <li>Domain: when bought, connect it to the marketing site and the app, then update the sign-in links. No code change needed.</li>
          <li>Email alerts readiness: in-app alerts work now. To turn email on: (1) buy/connect a domain, (2) verify it with your email sender, (3) save the sender key in the secure setup area, (4) turn on the scheduled sender, (5) send yourself a test alert. Until all five are done, email alerts are not claimed live.</li>
          <li>Daily auto-runs: live — saved searches set to Daily run every morning at 7am Lagos time.</li>
        </ul>
      </Card>

      <Card>
        <h2 className="font-semibold">Wider web search setup</h2>
        <p className="mt-1 text-sm text-mist-300">
          Optional. Free sources keep working either way.
        </p>
        <ServerSetupChecklist />
        <p className="mt-3 text-xs text-mist-400">
          Other setup values go only in the secure setup area, never in chat.
          The setup checklist above names each one where it is needed.
        </p>
      </Card>
        </div>
      </details>
    </div>
  );
}
