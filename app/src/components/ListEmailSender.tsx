import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, Field } from './ui';
import { requireSupabase } from '../lib/supabase';
import { errorMessage } from '../lib/errors';
import {
  LIST_KINDS, parseEmailList, craftListEmail, listSendProblem, seasonGreeting,
  type ListContact, type ListMessageKind,
} from '../lib/listEmail';

type RowStatus = 'waiting' | 'sending' | 'sent' | 'failed' | 'skipped';
interface Row { contact: ListContact; subject: string; body: string; status: RowStatus; error?: string }

/** Paste/import your own list (e.g. 30 emails), personal message each,
 * preview + approve, then send one by one from your connected mailbox. */
export default function ListEmailSender({ workspaceId, businessName, senderName, doNotContact }: {
  workspaceId: string | null;
  businessName?: string | null;
  senderName?: string | null;
  doNotContact: string[];
}) {
  const [raw, setRaw] = useState('');
  const [kind, setKind] = useState<ListMessageKind>('sales');
  const [offer, setOffer] = useState('');
  const [season, setSeason] = useState(seasonGreeting());
  const [rows, setRows] = useState<Row[]>([]);
  const [consent, setConsent] = useState(false);
  const [approved, setApproved] = useState(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const stopRef = useRef(false);
  const parsed = useMemo(() => parseEmailList(raw), [raw]);
  const dnc = useMemo(() => new Set(doNotContact.map((v) => v.trim().toLowerCase())), [doNotContact]);
  const blocked = (email: string) => dnc.has(email) || dnc.has(email.split('@')[1] ?? '');

  function buildPreview() {
    const problem = listSendProblem({ count: parsed.contacts.length, consent, approved: true, offer, kind });
    if (problem) { setMessage(problem); return; }
    setRows(parsed.contacts.map((contact) => {
      const crafted = craftListEmail(contact, { kind, offer, businessName, senderName, season });
      return { contact, ...crafted, status: blocked(contact.email) ? 'skipped' as RowStatus : 'waiting' as RowStatus,
        error: blocked(contact.email) ? 'On do-not-contact list' : undefined };
    }));
    setApproved(false);
    setMessage('Preview ready. Open any message to check it, then tick approve and send.');
  }

  async function sendAll(onlyFailed = false) {
    const problem = listSendProblem({ count: rows.length, consent, approved, offer, kind });
    if (problem) { setMessage(problem); return; }
    if (!workspaceId) { setMessage('Open a workspace first.'); return; }
    setSending(true); stopRef.current = false;
    let sent = 0; let failed = 0;
    for (let i = 0; i < rows.length; i += 1) {
      if (stopRef.current) { setMessage(`Stopped. ${sent} sent, ${failed} failed. The rest were not sent.`); break; }
      const row = rows[i];
      if (row.status === 'skipped' || row.status === 'sent') continue;
      if (onlyFailed && row.status !== 'failed') continue;
      setRows((prev) => prev.map((r, j) => (j === i ? { ...r, status: 'sending', error: undefined } : r)));
      try {
        const { data, error } = await requireSupabase().functions.invoke('send-email', {
          body: { action: 'send_list_one', workspaceId, to: row.contact.email, subject: row.subject, body: row.body, approved: true, consent: true },
        });
        if (error) {
          const ctx = (error as { context?: Response }).context;
          const detail = ctx ? await ctx.clone().json().catch(() => null) : null;
          throw new Error(detail?.error ?? error.message);
        }
        if (data?.error) throw new Error(String(data.error));
        sent += 1;
        setRows((prev) => prev.map((r, j) => (j === i ? { ...r, status: 'sent' } : r)));
      } catch (e) {
        failed += 1;
        const text = errorMessage(e, 'Send failed.');
        setRows((prev) => prev.map((r, j) => (j === i ? { ...r, status: 'failed', error: text } : r)));
        if (/daily cap|connect your email/i.test(text)) { setMessage(text); break; }
      }
      setMessage(`Sending one by one… ${sent} sent, ${failed} failed, ${rows.length - i - 1} to go.`);
      await new Promise((r) => setTimeout(r, 1200)); // gentle pace, no blast
    }
    setSending(false);
    if (!stopRef.current) setMessage(`Done: ${sent} sent, ${failed} failed. Failed ones can be retried below.`);
  }

  const sentCount = rows.filter((r) => r.status === 'sent').length;
  const failedCount = rows.filter((r) => r.status === 'failed').length;

  return (
    <Card>
      <h2 className="font-semibold">Send to your own list</h2>
      <p className="mt-1 text-sm text-mist-300">
        Paste emails (for example 30) or import a file. Each person gets their own personal message.
        Preview, approve, then Lead Agent sends one by one from your{' '}
        <Link className="text-teal-glow hover:underline" to="/integrations">connected email</Link>.
        Only your own contacts who gave permission — no bought or guessed lists.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Message type">
          <select value={kind} onChange={(e) => setKind(e.target.value as ListMessageKind)}>
            {LIST_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </Field>
        {kind === 'season' ? (
          <Field label="Season greeting"><input value={season} onChange={(e) => setSeason(e.target.value)} /></Field>
        ) : null}
      </div>
      <Field label={kind === 'season' ? 'Your message (optional)' : 'What are you offering?'}>
        <textarea rows={3} value={offer} onChange={(e) => setOffer(e.target.value)}
          placeholder={kind === 'season' ? 'Thank you for your support this year…' : 'We help … with …'} />
      </Field>
      <Field label="Emails — one per line, or name, email, company">
        <textarea rows={6} value={raw} onChange={(e) => setRaw(e.target.value)}
          placeholder={'ada@acme.com\nBob, bob@beta.io, Beta Ltd'} />
      </Field>
      <label className="mt-2 block text-sm">
        Or import a file (CSV or text)
        <input type="file" accept=".csv,.txt,text/csv,text/plain" className="mt-1 block"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then(setRaw); }} />
      </label>
      {raw.trim() ? (
        <p className="mt-2 text-sm text-mist-300" aria-live="polite">
          {parsed.contacts.length} valid email{parsed.contacts.length === 1 ? '' : 's'}
          {parsed.duplicates ? ` · ${parsed.duplicates} duplicate${parsed.duplicates === 1 ? '' : 's'} removed` : ''}
          {parsed.invalid.length ? ` · ${parsed.invalid.length} line${parsed.invalid.length === 1 ? '' : 's'} could not be read` : ''}
        </p>
      ) : null}
      <label className="check-row mt-3">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        These are my own contacts/customers who gave permission to email them
      </label>
      <Button className="mt-3" disabled={sending} onClick={buildPreview}>Craft personal messages + preview</Button>

      {rows.length ? (
        <div className="mt-4 space-y-2">
          <p className="text-sm font-semibold">{rows.length} messages · {sentCount} sent{failedCount ? ` · ${failedCount} failed` : ''}</p>
          {rows.map((row, i) => (
            <details key={row.contact.email} className="rounded-xl border border-navy-700 bg-navy-900/60 px-3 py-2">
              <summary className="cursor-pointer text-sm">
                {row.contact.name ? `${row.contact.name} · ` : ''}{row.contact.email}
                <span className="ml-2 text-xs text-mist-400">{row.status}{row.error ? ` — ${row.error}` : ''}</span>
              </summary>
              <p className="mt-2 text-sm font-semibold">{row.subject}</p>
              <textarea rows={7} className="mt-1 w-full" value={row.body} disabled={sending || row.status === 'sent'}
                onChange={(e) => { setApproved(false); setRows((prev) => prev.map((r, j) => (j === i ? { ...r, body: e.target.value } : r))); }} />
            </details>
          ))}
          <label className="check-row mt-2">
            <input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} />
            I approve these exact messages, sent one by one from my mailbox
          </label>
          <div className="flex flex-wrap gap-2">
            <Button disabled={sending || !approved} onClick={() => void sendAll(false)}>
              {sending ? 'Sending…' : `Send ${rows.filter((r) => r.status === 'waiting' || r.status === 'failed').length} one by one`}
            </Button>
            {failedCount && !sending ? (
              <Button variant="ghost" disabled={!approved} onClick={() => void sendAll(true)}>Retry failed ({failedCount})</Button>
            ) : null}
            {sending ? <Button variant="ghost" onClick={() => { stopRef.current = true; }}>Stop sending</Button> : null}
          </div>
        </div>
      ) : null}
      {message ? <p className="mt-3 rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100" role="status">{message}</p> : null}
    </Card>
  );
}
