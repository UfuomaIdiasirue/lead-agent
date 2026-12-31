import { useEffect, useState } from 'react';
import { Button, Card, Field } from '../components/ui';
import { SOCIAL } from '../lib/integrations';
import { cleanInline } from '../lib/markdown';
import { requireSupabase } from '../lib/supabase';
import { errorMessage } from '../lib/errors';
import { testEmailProblem } from '../lib/testEmail';
import { socialComposeLinks, REPLY_LABEL, type ReplyKind } from '../lib/finish';
import { useWorkspace } from '../context/WorkspaceContext';
import { EMAIL_PROVIDERS, providerById, emailConnectProblem, emailConnectPayload, type SmtpSecurity } from '../lib/emailConnect';

interface EmailStatus { connected: boolean; fromEmail?: string | null; provider?: string; setupPending?: boolean }

async function invokeEmail(body: Record<string, unknown>) {
  const { data, error } = await requireSupabase().functions.invoke('send-email', { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const detail = ctx ? await ctx.clone().json().catch(() => null) : null;
    throw new Error(detail?.error ?? error.message);
  }
  if (data?.error) throw new Error(String(data.error));
  return data;
}

export default function IntegrationsPage() {
  const { current } = useWorkspace();
  const [post, setPost] = useState('');
  const [replies, setReplies] = useState<{from:string;subject:string;kind:ReplyKind}[]>([]);
  const [status, setStatus] = useState<EmailStatus | null>(null);
  const [provider, setProvider] = useState('spacemail');
  const [host, setHost] = useState(providerById('spacemail').host);
  const [port, setPort] = useState('465');
  const [security, setSecurity] = useState<SmtpSecurity>('ssl');
  const [fromEmail, setFromEmail] = useState('');
  const [fromName, setFromName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState(''); const [showPw, setShowPw] = useState(false);
  const [cap, setCap] = useState('');
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [copyNote, setCopyNote] = useState<string | null>(null);

  async function refresh() {
    setStatusLoading(true);
    try { setStatus(await invokeEmail({ action: 'status' })); setStatusError(null); }
    catch (e) {
      setStatus(null);
      setStatusError(errorMessage(e, 'Could not check whether your email is connected.'));
    } finally { setStatusLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);
  const currentId = current?.id ?? null;
  useEffect(() => {
    // Replies belong to one workspace: clear them on switch.
    setReplies([]); setResult(null); setError(null); setPassword(''); setShowPw(false); void refresh();
  }, [currentId]);

  function pickProvider(id: string) {
    setProvider(id);
    const p = providerById(id);
    if (id !== 'custom') { setHost(p.host); setPort(String(p.port)); setSecurity(p.security); }
  }

  async function connect() {
    const input = { provider, host, port: Number(port), security, fromEmail, fromName, username: username || fromEmail, password, dailyCap: cap };
    const problem = emailConnectProblem(input);
    if (problem) { setError(problem); setResult(null); return; }
    setBusy('connect'); setError(null); setResult(null);
    try {
      const data = await invokeEmail(emailConnectPayload(input));
      setPassword('');
      setResult(`Connected: ${data?.fromEmail ?? fromEmail}. Approved emails now send from your mailbox.`);
      await refresh();
    } catch (e) {
      setError(errorMessage(e, 'Could not connect that mailbox. Check the details and try again.'));
    } finally { setBusy(''); }
  }

  async function checkReplies() {
    setBusy('replies'); setError(null); setResult(null);
    try {
      const data = await invokeEmail({ action: 'reply_check', workspaceId: current?.id });
      setReplies(data?.replies ?? []);
      setResult(`Checked ${data?.checked ?? 0} recent inbox messages. ${data?.moved ?? 0} lead(s) moved to Replied. ${data?.optedOut ?? 0} opt-out(s) added to do-not-contact.`);
    } catch (e) { setError(errorMessage(e, 'Could not check replies. Connect your email first.')); }
    finally { setBusy(''); }
  }
  async function disconnect() {
    setBusy('disconnect'); setError(null); setResult(null);
    try {
      await invokeEmail({ action: 'disconnect' });
      setPassword(''); setShowPw(false); setResult('Email disconnected. The saved password was deleted.');
      await refresh();
    } catch (e) { setError(errorMessage(e, 'Could not disconnect.')); }
    finally { setBusy(''); }
  }

  async function sendTest() {
    const to = (status?.fromEmail || fromEmail).trim();
    const problem = testEmailProblem(to, approved);
    if (problem) { setError(problem); setResult(null); return; }
    setBusy('test'); setError(null); setResult(null);
    try {
      const data = await invokeEmail({ action: 'test', to, approved: true });
      setResult(`Test email sent to ${data?.sentTo ?? to}. Check that inbox (and spam).`);
      setApproved(false);
    } catch (e) { setError(errorMessage(e, 'Test email did not send.')); }
    finally { setBusy(''); }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1>Connected accounts</h1>
        <p className="mt-1 max-w-2xl text-sm text-mist-300">Connect your own email in 4 steps: 1. Pick your email provider. 2. Enter your email and password. 3. Press Connect my email. 4. Send a test to yourself. Approved messages then send from your mailbox — nothing sends without your approval.</p>
      </header>
      <Card>
        <h2 className="font-semibold">Your email</h2>
        {statusLoading ? (
          <p className="mt-2 text-sm text-mist-400" role="status" aria-live="polite">Checking whether your email is connected...</p>
        ) : statusError ? (
          <div className="mt-2 rounded-lg border border-red-900 bg-red-950/40 px-3 py-2 text-sm text-red-200" role="alert">
            <p>{statusError}</p>
            <Button variant="ghost" className="mt-2" onClick={() => void refresh()}>Check again</Button>
          </div>
        ) : null}
        {status?.connected ? (
          <p className="mt-2 rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100" aria-live="polite">
            Connected: {status.fromEmail}. On a lead with a public email, choose “Send for me” and it sends from this mailbox.
          </p>
        ) : (
          <p className="mt-1 text-sm text-mist-300">Spacemail, Titan, Gmail, Outlook or any custom email. Your password is stored encrypted on the server and never shown again — use an app password where your provider offers one.</p>
        )}
        {status?.setupPending && !status.connected ? (
          <p className="mt-2 text-sm text-amber-200">Email connect needs one database step by the site owner before new mailboxes can save. “I send myself” on leads still works.</p>
        ) : null}
        <form autoComplete="off" onSubmit={(e) => e.preventDefault()}>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Email provider">
            <select value={provider} onChange={(e) => pickProvider(e.target.value)}>
              {EMAIL_PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
          <Field label="Your email address">
            <input type="email" name="mailbox-email" autoComplete="off" value={fromEmail} onChange={(e) => setFromEmail(e.target.value)} placeholder="you@yourcompany.com" />
          </Field>
          <Field label="Your name (shown as sender)">
            <input name="mailbox-sender-name" autoComplete="off" value={fromName} onChange={(e) => setFromName(e.target.value)} placeholder="Your name" />
          </Field>
          <Field label="Username (usually your full email)">
            <input name="mailbox-username" autoComplete="off" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Leave blank to use your email" />
          </Field>
          <Field label="Password or app password" hint="Never shared in chat. Masked by default.">
            <span className="flex gap-2"><input className="min-w-0 flex-1" type={showPw ? 'text' : 'password'} name="mailbox-password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="App password" />
            <button type="button" className="min-h-11 flex-none whitespace-nowrap rounded-lg border border-navy-600 px-3 text-sm" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Hide password' : 'Show password'}>{showPw ? 'Hide' : 'Show'}</button></span>
          </Field>
          <Field label="Daily send cap (you set it)">
            <input inputMode="numeric" value={cap} onChange={(e) => setCap(e.target.value)} placeholder="Blank = provider limit" />
          </Field>
          <Field label="Sending server (filled in for you — only change it if your provider told you to)">
            <input value={host} onChange={(e) => setHost(e.target.value)} placeholder="mail.spacemail.com" />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Server number (port)"><input inputMode="numeric" value={port} onChange={(e) => setPort(e.target.value)} /></Field>
            <Field label="Secure connection type">
              <select value={security} onChange={(e) => setSecurity(e.target.value as SmtpSecurity)}>
                <option value="ssl">SSL (465)</option>
                <option value="starttls">STARTTLS (587)</option>
              </select>
            </Field>
          </div>
        </div>
        <p className="mt-2 text-xs text-mist-400">{providerById(provider).hint}</p>
        </form>
        {error ? <p className="mt-3 rounded-lg border border-red-900 bg-red-950/40 px-3 py-2 text-sm text-red-200" role="alert">{error}</p> : null}
        {result ? <p className="mt-3 rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100" aria-live="polite">{result}</p> : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button disabled={busy !== ''} onClick={() => void connect()}>
            {busy === 'connect' ? 'Checking mailbox…' : status?.connected ? 'Reconnect / update email' : 'Connect my email'}
          </Button>
          {status?.connected ? (
            <Button variant="ghost" disabled={busy !== ''} onClick={() => void disconnect()}>
              {busy === 'disconnect' ? 'Disconnecting…' : 'Disconnect'}
            </Button>
          ) : null}
        </div>
        <div className="mt-6 border-t border-navy-700 pt-4">
          <label className="check-row">
            <input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} />
            I approve sending one test email to myself
          </label>
          <Button className="mt-3" disabled={busy !== '' || !status?.connected} onClick={() => void sendTest()}>
            {busy === 'test' ? 'Sending test…' : 'Send test email to myself'}
          </Button>
          <Button className="mt-3 ml-2" disabled={busy !== '' || !status?.connected} onClick={() => void checkReplies()}>
            {busy === 'replies' ? 'Checking inbox…' : 'Check replies'}
          </Button>
          {!status?.connected && !statusLoading ? <p className="mt-2 text-sm text-mist-400">Connect your email above first. Test email and Check replies stay off until then.</p> : null}
          {replies.length ? <>
            <p className="mt-3 text-sm text-mist-400">Showing {replies.length} repl{replies.length === 1 ? 'y' : 'ies'} found in your inbox.</p>
            <ul className="mt-2 space-y-2">{replies.map((r,i)=><li key={i} className="rounded-lg border border-navy-700 px-3 py-2 text-sm break-words"><b>{REPLY_LABEL[r.kind]}</b> — {r.from}<br/><span className="text-mist-300">{r.subject}</span></li>)}</ul>
          </> : null}
        </div>
      </Card>
      <Card>
        <p className="mb-3 text-sm text-mist-300">Email test, social queue, search data and other-agent access are in <a className="text-teal-glow underline" href="/setup-centre">Finish setup</a>.</p><h2 className="font-semibold">Post to social — you approve, you post</h2>
        <p className="mt-1 text-sm text-mist-300">Write once, open the platform with your words ready. Nothing posts by itself.</p>
        <Field label="Your post"><textarea rows={3} value={post} onChange={(e)=>setPost(e.target.value)} placeholder="Write your approved post…" /></Field>
        <div className="mt-3 flex flex-wrap gap-2">
          {(post.trim() ? socialComposeLinks(post) : []).map((l)=><a key={l.id} className="rounded-lg border border-navy-600 px-3 py-2 text-sm" href={l.href} target="_blank" rel="noreferrer">Open {l.name}</a>)}
          <Button variant="ghost" disabled={!post.trim()} onClick={() => {
            if (!navigator.clipboard?.writeText) { setCopyNote('Copy is not available in this browser. Select your post text and copy by hand.'); return; }
            void navigator.clipboard.writeText(post)
              .then(() => setCopyNote('Post copied. Paste it wherever you post.'))
              .catch(() => setCopyNote('Copy failed — your browser blocked it. Select your post text and copy by hand.'));
          }}>Copy post</Button>
        </div>
        {!post.trim() ? <p className="mt-2 text-xs text-mist-400">Write your post first, then copy it or open a platform.</p> : null}
        {copyNote ? <p className="mt-2 text-sm text-teal-100" aria-live="polite">{copyNote}</p> : null}
      </Card>
      <details className="rounded-2xl border border-navy-700 bg-navy-900/60 px-5 py-2">
        <summary>Social accounts — direct connect needs setup</summary>
        <div className="grid gap-4 pb-4 md:grid-cols-2">
          {SOCIAL.map((s) => (
            <Card key={s.id}>
              <h2 className="font-semibold">{cleanInline(String(s.name ?? ''))}</h2>
              <p className="mt-1 text-sm text-mist-300">{cleanInline(String(s.enables ?? ''))}.</p>
              <p className="mt-1 text-sm text-mist-300">Approval: {cleanInline(String(s.approval ?? ''))}.</p>
              <p className="mt-2 text-xs text-mist-400">Direct connect needs {cleanInline(s.approval.toLowerCase())}. Posting yourself works now with the composer above.</p>
            </Card>
          ))}
        </div>
      </details>
    </div>
  );
}
