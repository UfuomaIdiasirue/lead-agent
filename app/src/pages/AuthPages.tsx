import { useState, type FormEvent } from 'react';
import { errorMessage } from '../lib/errors';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Button, Card, ErrorNote, Field, Logo, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';

function AuthLayout({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="main" className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center"><Logo /></div>
        <Card>
          <h1 className="mb-4 text-xl font-bold">{title}</h1>
          {children}
        </Card>
        <p className="mt-4 text-center text-xs text-mist-400">
          Find customers, grants and partners, with proof you can check.
        </p>
        <p className="mt-2 flex justify-center gap-4 text-sm">
          <a className="inline-flex min-h-11 items-center text-mist-300 underline" href={`${SITE}privacy.html`}>Privacy Policy</a>
          <a className="inline-flex min-h-11 items-center text-mist-300 underline" href={`${SITE}terms.html`}>Terms</a>
        </p>
      </div>
    </div>
  );
}

const SITE = 'https://ufuomaidiasirue.github.io/lead-agent/';

export function NotFoundPage() {
  return (
    <AuthLayout title="We could not find that page">
      <p className="text-sm text-mist-300">The link may be old or mistyped.</p>
      <Link to="/" className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-teal-glow px-5 font-semibold text-navy-950">Go to Lead Agent</Link>
    </AuthLayout>
  );
}

export function SetupNeededPage() {
  return (
    <AuthLayout title="Setup needed">
      <div className="space-y-3 text-sm text-mist-300">
        <p>Not connected yet. One-time setup is needed.</p>
        <details className="rounded-xl border border-navy-700 px-4 py-1">
          <summary>Setup steps</summary>
          <ol className="list-decimal space-y-2 pb-3 pl-5">
            <li>Create a free Supabase project (separate from BestieConnect).</li>
            <li>Run the setup file in its SQL editor (see SETUP.md).</li>
            <li>Add the project URL and public key to the app settings.</li>
            <li>Restart or redeploy. Never paste secret keys in chat.</li>
          </ol>
        </details>
      </div>
    </AuthLayout>
  );
}

export function LoginPage() {
  const { user, loading, signIn, signInWithMagicLink } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [magicSent, setMagicSent] = useState(false);

  if (loading) return <AuthLayout title="Log in"><Spinner label="Checking if you are already logged in..." /></AuthLayout>;
  if (user) return <Navigate to="/" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMagicSent(false);
    try {
      await signIn(email.trim(), password);
      // Load previous workspaces first: continue one, or choose to create.
      navigate('/onboarding');
    } catch (err) {
      setError(errorMessage(err, 'Could not log in.'));
    } finally {
      setBusy(false);
    }
  }

  async function magicLink() {
    if (!email.trim()) {
      setError('Enter your email first.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await signInWithMagicLink(email.trim());
      setMagicSent(true);
    } catch (err) {
      setError(errorMessage(err, 'Could not send magic link.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Log in">
      <form onSubmit={submit} className="space-y-4">
        <ErrorNote message={error} />
        {magicSent ? (
          <p className="rounded-lg border border-teal-900 bg-teal-950/50 px-3 py-2 text-sm text-teal-100 break-all" aria-live="polite">
            Login link sent to {email.trim()}. Open that email and tap the link — no password needed. Check spam if you do not see it.
          </p>
        ) : null}
        {busy ? <p className="text-sm text-mist-400" role="status" aria-live="polite">Please wait...</p> : null}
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
          Email me a login link instead (no password)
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
  const { user, loading, signUp } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmSent, setConfirmSent] = useState(false);
  const [trap, setTrap] = useState('');

  if (loading) return <AuthLayout title="Create your account"><Spinner label="Checking if you are already logged in..." /></AuthLayout>;
  if (user) return <Navigate to="/" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) { setError('Enter your name.'); return; }
    // Hidden field: people never see it, simple bots fill it in.
    if (trap) { setError('Could not sign up. Reload the page and try again.'); return; }
    setBusy(true);
    setError(null);
    try {
      const { needsEmailConfirm } = await signUp(email.trim(), password, name.trim());
      if (needsEmailConfirm) setConfirmSent(true);
      else navigate('/onboarding');
    } catch (err) {
      setError(errorMessage(err, 'Could not sign up.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Create your account">
      {confirmSent ? (
        <p className="rounded-lg border border-teal-900 bg-teal-950/50 px-3 py-2 text-sm text-teal-100 break-all" aria-live="polite">
          Confirmation link sent to {email.trim()}. Open that email, tap the link, then log in. Check spam if you do not see it.
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <ErrorNote message={error} />
          <Field label="Your name">
            <input required maxLength={80} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" />
          </Field>
          <Field label="Email">
            <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
          </Field>
          <Field label="Choose a password" hint="At least 8 characters. Never share it in chat.">
            <input type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <div className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
            <label>Leave this empty<input tabIndex={-1} autoComplete="off" name="company_fax" value={trap} onChange={(e) => setTrap(e.target.value)} /></label>
          </div>
          <p className="text-sm text-mist-300">
            By creating an account you agree to the <a className="underline" href={`${SITE}terms.html`} target="_blank" rel="noreferrer">Terms</a> and <a className="underline" href={`${SITE}privacy.html`} target="_blank" rel="noreferrer">Privacy Policy</a>.
          </p>
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? 'Creating your account...' : 'Create my account'}
          </Button>
          {busy ? <p className="text-sm text-mist-400" role="status" aria-live="polite">Please wait...</p> : null}
        </form>
      )}
      <p className="mt-4 text-center text-sm text-mist-300">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-teal-glow hover:underline">Log in</Link>
      </p>
    </AuthLayout>
  );
}
