import { Link, useNavigate } from 'react-router-dom';
import { cleanInline } from '../lib/markdown';
import { CreateBusinessForm, CreateWorkspaceForm } from '../components/forms';
import { Card, Logo, Spinner } from '../components/ui';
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

/** Step 1: first workspace. Shown when the user has none. */
export function OnboardingWorkspacePage() {
  const { refresh, addWorkspace } = useWorkspace();
  const navigate = useNavigate();
  return (
    <Layout
      title="Create your first workspace"
      intro="A workspace is one business or project. You can add more later — for example one for BestieConnect and one for Staycai. Each workspace's leads and searches stay separate."
    >
      <CreateWorkspaceForm
        onCreated={async (ws) => {
          addWorkspace(ws);
          await refresh(ws.id);
          navigate('/onboarding/business');
        }}
      />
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
