import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { cleanInline } from '../lib/markdown';
import { sortWorkspacesForChooser } from '../lib/workspaceChoice';
import { CreateBusinessForm, CreateWorkspaceForm } from '../components/forms';
import { Button, Card, ErrorNote, Logo, Spinner } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';

function Layout({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto min-h-screen max-w-2xl px-4 py-10">
      <div className="mb-6"><Logo /></div>
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mb-6 mt-2 text-sm text-mist-300">{cleanInline(intro ?? '')}</p>
      <Card>{children}</Card>
    </div>
  );
}

/**
 * After login: load previous workspaces first.
 * Returning users see their workspaces and continue — the create form
 * only appears if they choose it, or if they truly have none.
 */
export function OnboardingWorkspacePage() {
  const { workspaces, roles, lastUsedId, loading, error, refresh, addWorkspace, selectWorkspace } = useWorkspace();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);

  if (loading) {
    return (
      <Layout title="Your workspaces" intro="Checking for your previous workspaces…">
        <Spinner label="Loading your previous workspaces…" />
      </Layout>
    );
  }

  if (error && workspaces.length === 0) {
    return (
      <Layout
        title="Your workspaces"
        intro="We could not load your previous workspaces. Nothing was created — try again so you do not end up with duplicates."
      >
        <div className="space-y-4">
          <ErrorNote message={error} />
          <Button type="button" onClick={() => void refresh()}>Try again</Button>
        </div>
      </Layout>
    );
  }

  if (workspaces.length > 0 && !creating) {
    const ordered = sortWorkspacesForChooser(workspaces, lastUsedId);
    return (
      <Layout
        title="Your workspaces"
        intro="Welcome back. Continue with a previous workspace, or create a new one only if this is a different business or project."
      >
        <ul className="space-y-3">
          {ordered.map((w) => (
            <li
              key={w.id}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-navy-700 px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-mist-100">
                  {cleanInline(w.name)}
                  {w.id === lastUsedId ? (
                    <span className="ml-2 rounded-full bg-teal-500/15 px-2 py-0.5 text-xs font-semibold text-teal-glow">
                      Last used
                    </span>
                  ) : null}
                </p>
                <p className="text-xs capitalize text-mist-400">
                  {roles[w.id] ? `Your role: ${roles[w.id]}` : 'Workspace'}
                </p>
              </div>
              <Button
                type="button"
                onClick={() => {
                  selectWorkspace(w.id);
                  navigate('/');
                }}
              >
                Continue
              </Button>
            </li>
          ))}
        </ul>
        <div className="mt-5 border-t border-navy-700 pt-4">
          <Button type="button" variant="ghost" onClick={() => setCreating(true)}>
            Create a new workspace
          </Button>
        </div>
      </Layout>
    );
  }

  return (
    <Layout
      title={workspaces.length > 0 ? 'Create a new workspace' : 'Create your first workspace'}
      intro="A workspace is one business or project. You can add more later — for example one for BestieConnect and one for Staycai. Each workspace's leads and searches stay separate."
    >
      <CreateWorkspaceForm
        existingWorkspaces={workspaces}
        onUseExisting={(ws) => {
          selectWorkspace(ws.id);
          navigate('/');
        }}
        onCreated={async (ws) => {
          addWorkspace(ws);
          await refresh(ws.id);
          navigate('/onboarding/business');
        }}
      />
      {workspaces.length > 0 ? (
        <p className="mt-4 text-sm text-mist-400">
          <button
            type="button"
            className="font-semibold text-teal-glow hover:underline"
            onClick={() => setCreating(false)}
          >
            ← Back to your workspaces
          </button>
        </p>
      ) : null}
    </Layout>
  );
}

/** Step 2: first business / offer inside the current workspace. */
export function OnboardingBusinessPage() {
  const { current, loading, refresh, addBusiness } = useWorkspace();
  const navigate = useNavigate();

  if (loading) return <Spinner />;
  if (!current) {
    return (
      <Layout title="No workspace selected" intro="Create a workspace first.">
        <Link to="/onboarding" className="font-semibold text-teal-glow hover:underline">
          ← Create a workspace
        </Link>
      </Layout>
    );
  }

  return (
    <Layout
      title={`Add a business to ${current.name}`}
      intro="Tell Lead Agent what you offer and who it is for. Discovery and scoring use this profile — you can edit it any time in Settings."
    >
      <CreateBusinessForm
        workspaceId={current.id}
        onCreated={async (b) => {
          addBusiness(b);
          await refresh(current.id);
          navigate('/');
        }}
      />
      <p className="mt-4 text-sm text-mist-400">
        Not ready?{' '}
        <Link to="/" className="font-semibold text-teal-glow hover:underline">
          Skip for now — go to dashboard
        </Link>
      </p>
    </Layout>
  );
}
