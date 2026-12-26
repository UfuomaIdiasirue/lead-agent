import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { cleanInline } from '../lib/markdown';
import { sortWorkspacesForChooser } from '../lib/workspaceChoice';
import { CreateBusinessForm, CreateWorkspaceForm } from '../components/forms';
import { Button, Card, ErrorNote, Logo, Spinner } from '../components/ui';
import { formatDate } from '../lib/format';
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
  const { workspaces, roles, lastUsedId, hiddenDuplicates, loading, error, refresh, addWorkspace, selectWorkspace } = useWorkspace();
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
        intro="Could not load your workspaces. Nothing was created. Try again."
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
        intro="A workspace is one business or project, with its own leads. Continue the one you want, or create a new one for a different business."
      >
        {hiddenDuplicates > 0 ? (
          <div className="mb-4 rounded-xl border-2 border-amber-700 bg-amber-950/40 px-4 py-3 text-sm text-amber-100">
            <p><strong>You have {hiddenDuplicates} extra duplicate workspace{hiddenDuplicates === 1 ? '' : 's'} with the same name.</strong> They are not shown in this short list. See every copy with its count and delete the ones you do not want:</p>
            <Link to="/settings#delete-workspace" className="mt-3 inline-flex min-h-16 w-full items-center justify-center rounded-xl border-2 border-red-400 bg-red-600 px-6 py-4 text-xl font-black uppercase tracking-wide text-white shadow-[0_10px_28px_rgba(220,38,38,0.5)] hover:bg-red-500">
              Delete a workspace
            </Link>
          </div>
        ) : null}
        <ul className="space-y-3">
          {ordered.map((w) => (
            <li
              key={w.id}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-navy-700 px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="break-words font-semibold text-mist-100">
                  {cleanInline(w.name)}
                  {w.id === lastUsedId ? (
                    <span className="ml-2 rounded-full bg-teal-500/15 px-2 py-0.5 text-xs font-semibold text-teal-glow">
                      Last used
                    </span>
                  ) : null}
                </p>
                <p className="text-xs text-mist-400">
                  {roles[w.id] === 'owner' ? 'You own this workspace'
                    : roles[w.id] === 'admin' ? 'You help manage this workspace'
                    : roles[w.id] ? 'You are on this team' : 'Workspace'}
                  {' · started '}{formatDate(w.created_at)}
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
            Create a workspace for a different business
          </Button>
        </div>
      </Layout>
    );
  }

  return (
    <Layout
      title={workspaces.length > 0 ? 'Create a new workspace' : 'Create your first workspace'}
      intro="One workspace per business or project, so leads never mix. Give it the business or project name."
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

  if (loading) return (
    <Layout title="Add what you sell" intro="Loading your workspace...">
      <Spinner label="Loading your workspace..." />
    </Layout>
  );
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
      title={`Add what you sell — ${current.name}`}
      intro="Tell Lead Agent your business name, website, what you offer and who it is for. Searches and draft messages use only these true facts. You can edit this any time in Settings."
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
          Skip for now — go to Home
        </Link>
      </p>
    </Layout>
  );
}
