import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Button, Card, ErrorNote, Field, Logo } from '../components/ui';
import { useAuth } from '../context/AuthContext';

function AuthLayout({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center"><Logo /></div>
        <Card>
          <h1 className="mb-4 text-xl font-bold">{title}</h1>
          {children}
        </Card>
        <p className="mt-4 text-center text-xs text-mist-400">
          Lead Agent finds customers, grants and partners from public sources —
          every lead backed by evidence. In development / early access.
        </p>
      </div>
    </div>
  );
}

export function SetupNeededPage() {
  return (
    <AuthLayout title="Setup needed">
      <div className="space-y-3 text-sm text-mist-300">
        <p>
          This app is not connected to a database yet. That is expected on a
          fresh copy — nothing is broken.
        </p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Create a free Supabase project (separate from BestieConnect).</li>
          <li>Run <code className="text-teal-glow">supabase/migrations/0001_s0_foundation.sql</code> in its SQL editor.</li>
          <li>
            Copy <code className="text-teal-glow">app/.env.example</code> to{' '}
            <code className="text-teal-glow">app/.env.local</code> and fill in the project URL
            and anon (public) key.
          </li>
          <li>Restart the dev server, or redeploy.</li>
        </ol>
        <p>
          Full steps are in <code className="text-teal-glow">SETUP.md</code>. Never put the
          service_role key in the frontend, and never paste secrets in chat.
        </p>
      </div>
    </AuthLayout>
  );
}

export function LoginPage() {
  const { user, signIn, signInWithMagicLink } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [magicSent, setMagicSent] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log in.');
    } finally {
      setBusy(false);
    }
  }

  async function magicLink() {
    if (!email.trim()) {
      setError('Enter your email first, then tap the magic-link button.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signInWithMagicLink(email.trim());
      setMagicSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send magic link.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Log in">
      <form onSubmit={submit} className="space-y-4">
        <ErrorNote message={error} />
        {magicSent ? (
          <p className="rounded-lg border border-teal-900 bg-teal-950/50 px-3 py-2 text-sm text-teal-100">
            Magic link sent — check your email and tap the link to log in.
          </p>
        ) : null}
        <Field label="Email">
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </Field>
        <Field label="Password">
          <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? 'Logging in…' : 'Log in'}
        </Button>
        <Button type="button" variant="ghost" className="w-full" disabled={busy} onClick={magicLink}>
          Email me a magic link instead
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-mist-300">
        No account yet?{' '}
        <Link to="/signup" className="font-semibold text-teal-glow hover:underline">Sign up</Link>
      </p>
    </AuthLayout>
  );
}

export function SignupPage() {
  const { user, signUp } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmSent, setConfirmSent] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { needsEmailConfirm } = await signUp(email.trim(), password, name.trim());
      if (needsEmailConfirm) setConfirmSent(true);
      else navigate('/onboarding');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign up.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Create your account">
      {confirmSent ? (
        <p className="rounded-lg border border-teal-900 bg-teal-950/50 px-3 py-2 text-sm text-teal-100">
          Almost there — we sent a confirmation link to {email}. Tap it, then log in.
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <ErrorNote message={error} />
          <Field label="Your name">
            <input required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ufuoma" />
          </Field>
          <Field label="Email">
            <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          </Field>
          <Field label="Password" hint="At least 8 characters.">
            <input type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? 'Creating account…' : 'Sign up'}
          </Button>
        </form>
      )}
      <p className="mt-4 text-center text-sm text-mist-300">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-teal-glow hover:underline">Log in</Link>
      </p>
    </AuthLayout>
  );
}
