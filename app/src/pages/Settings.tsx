import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { formatDate } from '../lib/format';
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

export default function SettingsPage() {
  const { user } = useAuth();
  const { current, businesses, refresh, addBusiness } = useWorkspace();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [showAddBusiness, setShowAddBusiness] = useState(false);

  const load = useCallback(async () => {
    if (!user || !current) return;
    setLoading(true);
    const db = requireSupabase();
    // No embedded join: workspace_members.user_id has no FK to profiles.id
    // in the schema cache, so PostgREST cannot embed. Fetch + merge here.
    const [p, m] = await Promise.all([
      db.from('profiles').select('*').eq('id', user.id).maybeSingle(),
      db.from('workspace_members').select('*')
        .eq('workspace_id', current.id)
        .order('joined_at', { ascending: true }),
    ]);
    if (p.error) setError(`Could not load your profile: ${p.error.message}`);
    else setProfile(p.data as Profile | null);
    if (m.error) {
      setError(`Could not load team members: ${m.error.message}`);
    } else {
      const rows = (m.data ?? []) as WorkspaceMember[];
      const ids = [...new Set(rows.map((r) => r.user_id))];
      if (ids.length) {
        const { data: profs, error: profErr } = await db.from('profiles')
          .select('id, display_name, email').in('id', ids);
        if (profErr) {
          setError(`Members loaded, but names could not be loaded: ${profErr.message}`);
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
    setLoading(false);
  }, [user, current]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!current) return null;
  if (loading) return <Spinner label="Loading settings…" />;

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    if (!user || !profile) return;
    setError(null);
    setSaved(false);
    const { error: upErr } = await requireSupabase()
      .from('profiles')
      .update({
        display_name: profile.display_name?.trim() || null,
        country: profile.country?.trim() || null,
      })
      .eq('id', user.id);
    if (upErr) setError(upErr.message);
    else setSaved(true);
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="mt-1 text-sm text-mist-300">Profile, workspace and team for {current.name}.</p>
      </header>
      <ErrorNote message={error} />

      <Card>
        <h2 className="mb-3 font-semibold">Your profile</h2>
        {profile ? (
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
                  placeholder="Nigeria"
                />
              </Field>
            </div>
            <p className="text-sm text-mist-400">
              Email: {profile.email ?? user?.email} · Plan: {profile.plan}
            </p>
            <div className="flex items-center gap-3">
              <Button type="submit">Save profile</Button>
              {saved ? <span className="text-sm text-teal-glow">Saved.</span> : null}
            </div>
          </form>
        ) : (
          <EmptyState title="No profile row yet" body="Your profile is created automatically at signup. If this persists, check that the migration ran fully." />
        )}
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold">Workspace</h2>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className="text-mist-400">Name</dt><dd className="font-medium">{current.name}</dd></div>
          <div>
            <dt className="text-mist-400">Business model</dt>
            <dd className="font-medium">
              {BUSINESS_MODELS.find((m) => m.value === current.business_model)?.label ?? current.business_model}
            </dd>
          </div>
          <div><dt className="text-mist-400">Slug</dt><dd className="font-medium">{current.slug}</dd></div>
          <div>
            <dt className="text-mist-400">Created</dt>
            <dd className="font-medium">{formatDate(current.created_at)}</dd>
          </div>
        </dl>
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold">Team members</h2>
        {members.length === 0 ? (
          <EmptyState title="No members found" body="Workspace members will appear here." />
        ) : (
          <ul className="divide-y divide-navy-700">
            {members.map((m) => (
              <li key={m.id} className="flex items-center justify-between py-2 text-sm">
                <span>
                  {m.profiles?.display_name ?? m.profiles?.email ?? m.user_id}
                  {m.profiles?.display_name && m.profiles?.email ? (
                    <span className="text-mist-400"> · {m.profiles.email}</span>
                  ) : null}
                </span>
                <span className="rounded-full bg-navy-700 px-2 py-0.5 text-xs capitalize">{m.role}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-mist-400">
          Inviting teammates arrives with the team features; membership and roles
          are already enforced by database security (RLS).
        </p>
      </Card>

      <Card>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-semibold">Businesses in this workspace</h2>
          <Button variant="ghost" onClick={() => setShowAddBusiness((v) => !v)}>
            {showAddBusiness ? 'Cancel' : '+ Add business'}
          </Button>
        </div>
        {businesses.length === 0 && !showAddBusiness ? (
          <EmptyState title="No businesses yet" body="Add the offer Lead Agent should find opportunities for." />
        ) : (
          <ul className="space-y-3">
            {businesses.map((b) => (
              <li key={b.id} className="rounded-xl border border-navy-700 p-3 text-sm">
                <p className="font-medium">{b.name}</p>
                {b.website_url ? (
                  <a href={b.website_url} target="_blank" rel="noreferrer" className="text-teal-glow hover:underline">
                    {b.website_url}
                  </a>
                ) : null}
                {b.description ? <RichText text={b.description} className="mt-1 text-mist-300" /> : null}
                {b.icp.who_decides ? (
                  <p className="mt-1 text-xs text-mist-400">Decision-maker: {b.icp.who_decides}</p>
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
        <h2 className="font-semibold">Team invites and roles</h2>
        <p className="mt-1 text-sm text-mist-300">
          Roles already enforced: owner/admin manage, member works, viewer reads only.
          Invite flow: teammate signs up first, then an owner/admin adds them.
          One-click email invites need the invites table (migration 0004 in repo) —
          until that SQL is run, use the email draft below; nothing is sent automatically.
        </p>
        <a className="mt-2 inline-block text-sm font-semibold text-teal-glow hover:underline"
          href={`mailto:?subject=${encodeURIComponent('Join my Lead Agent workspace')}&body=${encodeURIComponent('Sign up at https://lead-agent.pages.dev then tell me your email so I can add you to the workspace.')}`}>
          Draft invite email (you send it) →
        </a>
      </Card>

      <Card>
        <h2 className="font-semibold">Billing readiness</h2>
        <p className="mt-1 text-sm text-mist-300">
          Free early access today. Planned tiers: Starter, Pro (server search + scheduled runs),
          Agency (multi-workspace). No live charging yet — checkout stays off until a payment
          provider (e.g. Stripe/Paystack) is connected and prices are approved by you.
        </p>
      </Card>

      <Card>
        <h2 className="font-semibold">Domain and email alerts</h2>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-mist-300">
          <li>Domain: when bought, point root to the marketing site and app subdomain to Cloudflare Pages, then update Supabase auth redirect URLs. App links are relative, so no code change.</li>
          <li>Email alerts readiness: in-app alerts work now. To turn email on: (1) buy/connect a domain, (2) verify it with a sender such as Resend (DNS records), (3) add the sender key as a Supabase secret, (4) deploy the scheduled function, (5) send yourself a test alert. Until all five are done, email alerts are not claimed live.</li>
          <li>Daily auto-runs: need the discover function deployed + CRON_SECRET + pg_cron steps in its README.</li>
        </ul>
      </Card>

      <Card>
        <h2 className="font-semibold">Server search (Brave / Exa / Reddit)</h2>
        <p className="mt-1 text-sm text-mist-300">
          Optional upgrade: web search runs on Supabase with secret keys, plus
          scheduled daily runs. Browser sources keep working either way.
        </p>
        <ServerSetupChecklist />
      </Card>
    </div>
  );
}
