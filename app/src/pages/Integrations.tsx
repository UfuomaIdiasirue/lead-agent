import { useEffect, useState } from 'react';
import { Button, Card, Field } from '../components/ui';
import { SOCIAL, SPACEMAIL } from '../lib/integrations';
import { cleanInline } from '../lib/markdown';
import { requireSupabase } from '../lib/supabase';
import { errorMessage } from '../lib/errors';
import { testEmailProblem } from '../lib/testEmail';

export default function IntegrationsPage() {
  const [cap, setCap] = useState('');
  const [from, setFrom] = useState('');
  const [approved, setApproved] = useState(false);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const { data, error: fnErr } = await requireSupabase().functions.invoke('send-email', { body: { action: 'status' } });
        if (fnErr) throw fnErr;
        setStatus(data?.smtp ? 'Email setup found — ready to send a test.' : 'Email setup not finished yet (mailbox details missing).');
      } catch {
        setStatus('Could not check email setup — you can still try the test; any problem will show here.');
      }
    })();
  }, []);

  async function sendTest() {
    const problem = testEmailProblem(from, approved);
    if (problem) { setError(problem); setResult(null); return; }
    setSending(true); setError(null); setResult(null);
    try {
      const { data, error: fnErr } = await requireSupabase().functions.invoke('send-email', {
        body: { action: 'test', to: from.trim(), approved: true },
      });
      if (fnErr) {
        // Edge function JSON error body, when present, is plainer than the wrapper.
        const ctx = (fnErr as { context?: Response }).context;
        const detail = ctx ? await ctx.clone().json().catch(() => null) : null;
        throw new Error(detail?.error ?? fnErr.message);
      }
      if (data?.error) throw new Error(data.error);
      setResult(`Test email sent to ${data?.sentTo ?? from.trim()}. Check that inbox (and spam) — subject: “Lead Agent test email”.`);
      setApproved(false);
    } catch (e) {
      setError(errorMessage(e, 'Test email did not send. Check the address and try again.'));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1>Connected accounts</h1>
        <p className="mt-1 max-w-2xl text-sm text-mist-300">Link your email and social accounts so Lead Agent can send and post only what you approve. Nothing sends by itself.</p>
      </header>
      <Card>
        <h2 className="font-semibold">Your Spacemail</h2>
        <p className="mt-1 text-sm text-mist-300">Send approved messages from your own mailbox, and see replies here. {SPACEMAIL.limits}.</p>
        <ul className="mt-2 list-disc pl-5 text-sm text-mist-300">{SPACEMAIL.notes.map((n) => <li key={n}>{cleanInline(n)}</li>)}</ul>
        {status ? <p className="mt-3 rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100" aria-live="polite">{status}</p> : null}
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Field label="Send test to (your own email)"><input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="ufuoma@bestieconnect.com" /></Field>
          <Field label="Daily send cap (you set it)"><input inputMode="numeric" value={cap} onChange={(e) => setCap(e.target.value)} placeholder="Leave blank until you decide" /></Field>
        </div>
        <p className="mt-3 text-sm text-mist-300">Settings (official Spaceship guide, checked 23 Dec 2026): sending server {SPACEMAIL.smtpHost} port {SPACEMAIL.smtpPort} SSL; receiving server {SPACEMAIL.imapHost} port {SPACEMAIL.imapPort} SSL. Username: {SPACEMAIL.username.toLowerCase()}.</p>
        <ol className="mt-4 list-decimal pl-5 text-sm text-mist-300">
          <li>Type your own email above. No business or message draft needed for the test.</li>
          <li>Tick approval, then send one test email to yourself.</li>
          <li>Real messages still need your approval each time, include an opt-out line, and stop at your daily cap.</li>
        </ol>
        <label className="check-row mt-4">
          <input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} />
          I approve sending one test email to the address above
        </label>
        {error ? <p className="mt-3 rounded-lg border border-red-900 bg-red-950/40 px-3 py-2 text-sm text-red-200" role="alert">{error}</p> : null}
        {result ? <p className="mt-3 rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100" aria-live="polite">{result}</p> : null}
        <Button className="mt-4" disabled={sending} onClick={() => void sendTest()}>
          {sending ? 'Sending test…' : 'Send test email to myself'}
        </Button>
      </Card>
      <details className="rounded-2xl border border-navy-700 bg-navy-900/60 px-5 py-2">
        <summary>Social accounts you can connect</summary>
        <div className="grid gap-4 pb-4 md:grid-cols-2">
          {SOCIAL.map((s) => (
            <Card key={s.id}>
              <h2 className="font-semibold">{cleanInline(String(s.name ?? ''))}</h2>
              <p className="mt-1 text-sm text-mist-300">{cleanInline(String(s.enables ?? ''))}.</p>
              <p className="mt-1 text-sm text-mist-300">Search and mentions: {cleanInline(s.search)}.</p>
              <p className="mt-1 text-sm text-mist-300">Approval: {cleanInline(String(s.approval ?? ''))}.</p>
              <Button disabled className="mt-3 opacity-50">Connect {cleanInline(s.name)} (after setup)</Button>
            </Card>
          ))}
        </div>
      </details>
      <p className="text-xs text-mist-400">Checked 23 Dec 2026. Each platform has its own approval rules — check before applying.</p>
    </div>
  );
}
