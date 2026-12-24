import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, Field } from './ui';
import { requireSupabase } from '../lib/supabase';
import { errorMessage } from '../lib/errors';
import {
  LIST_KINDS, LIST_MAX, QUEUE_CHUNK, parseEmailList, craftListEmail, listSendProblem, seasonGreeting,
  type ListContact, type ListMessageKind,
} from '../lib/listEmail';

type RowStatus = 'waiting' | 'sending' | 'sent' | 'failed' | 'skipped';
interface Row { contact: ListContact; subject: string; body: string; status: RowStatus; error?: string }

/** Paste/import up to 5,000 own contacts. Preview, approve once, then a
 * persistent queue sends individual personal messages one by one. */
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
  const [batchId, setBatchId] = useState<string | null>(() => localStorage.getItem('lead-email-queue'));
  const [queue, setQueue] = useState<any>(null);
  const processingRef = useRef(false);
  const parsed = useMemo(() => parseEmailList(raw), [raw]);
  const dnc = useMemo(() => new Set(doNotContact.map((v) => v.trim().toLowerCase())), [doNotContact]);
  const blocked = (email: string) => dnc.has(email) || dnc.has(email.split('@')[1] ?? '');

  async function invokeQueue(body: Record<string, unknown>) {
    const { data, error } = await requireSupabase().functions.invoke('send-email', { body });
    if (error) {
      const ctx = (error as { context?: Response }).context;
      const detail = ctx ? await ctx.clone().json().catch(() => null) : null;
      throw new Error(detail?.error ?? error.message);
    }
    if (data?.error) throw new Error(String(data.error));
    return data;
  }
  async function refreshQueue(id = batchId) {
    if (!id) return null;
    const data = await invokeQueue({ action: 'queue_status', batchId: id });
    setQueue(data); return data;
  }
  async function processQueue(id = batchId) {
    if (!id || processingRef.current) return;
    processingRef.current = true; setSending(true);
    try {
      for (;;) {
        const data = await invokeQueue({ action: 'queue_process', batchId: id });
        setQueue(data);
        const c = data.counts ?? {};
        setMessage(data.message ?? `Queue: ${c.sent ?? 0} sent · ${c.queued ?? 0} waiting · ${c.failed ?? 0} failed · ${c.skipped ?? 0} skipped.`);
        if (data.capWait || !['queued', 'sending'].includes(data.status) || !(c.queued > 0)) break;
      }
    } catch (e) { setMessage(errorMessage(e, 'Queue paused. Nothing was lost — resume when ready.')); }
    processingRef.current = false; setSending(false);
  }
  useEffect(() => { if (batchId) void refreshQueue().then((d) => {
    if (d && ['queued', 'sending'].includes(d.status)) void processQueue(d.batchId);
  }).catch(() => {}); }, []); // resume approved queue on return
  async function queueControl(control: string) {
    if (!batchId) return;
    try {
      const data = await invokeQueue({ action: 'queue_control', batchId, control });
      setQueue(data);
      setMessage(control === 'pause' ? 'Queue paused. Remaining emails are saved.'
        : control === 'stop' ? 'Queue stopped. Remaining emails will not send.'
        : 'Queue resumed.');
      if (control === 'resume' || control === 'retry_failed') void processQueue(batchId);
    } catch (e) { setMessage(errorMessage(e, 'Queue control failed.')); }
  }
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

  async function queueAll() {
    const problem = listSendProblem({ count: rows.length, consent, approved, offer, kind });
    if (problem) { setMessage(problem); return; }
    if (!workspaceId) { setMessage('Open a workspace first.'); return; }
    setSending(true);
    try {
      const items = rows.map((r) => ({ email: r.contact.email, name: r.contact.name, company: r.contact.company, subject: r.subject, body: r.body }));
      let data = await invokeQueue({ action: 'queue_create', workspaceId, total: items.length, consent: true, approved: true, items: items.slice(0, QUEUE_CHUNK) });
      const id = data.batchId; setBatchId(id); localStorage.setItem('lead-email-queue', id); setQueue(data);
      for (let i = QUEUE_CHUNK; i < items.length; i += QUEUE_CHUNK) {
        data = await invokeQueue({ action: 'queue_append', workspaceId, batchId: id, consent: true, approved: true, items: items.slice(i, i + QUEUE_CHUNK) });
        setQueue(data); setMessage(`Queueing… ${Math.min(i + QUEUE_CHUNK, items.length)} of ${items.length} saved.`);
      }
      setMessage(`${items.length} individual emails queued. Sending one by one automatically.`);
      setSending(false);
      void processQueue(id);
    } catch (e) { setSending(false); setMessage(errorMessage(e, 'Could not queue emails.')); }
  }


  return (
    <Card>
      <h2 className="font-semibold">Send to your own list</h2>
      <p className="mt-1 text-sm text-mist-300">
        Paste or import up to 5,000 emails. Each person gets their own personal message.
        Preview, approve once, then Lead Agent queues and sends one by one automatically from your{' '}
        <Link className="text-teal-glow hover:underline" to="/integrations">connected email</Link>.
        Only your own contacts who gave permission — no bought or guessed lists. If your daily/provider limit is reached, the rest stay queued for the next days.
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
          {parsed.overflow ? ` · ${parsed.overflow} over the ${LIST_MAX.toLocaleString()} limit were left out` : ''}
        </p>
      ) : null}
      <label className="check-row mt-3">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        These are my own contacts/customers who gave permission to email them
      </label>
      <Button className="mt-3" disabled={sending} onClick={buildPreview}>Craft personal messages + preview</Button>

      {rows.length ? (
        <div className="mt-4 space-y-2">
          <p className="text-sm font-semibold">{rows.length.toLocaleString()} individual messages{rows.length > 25 ? ' · showing first 25 to preview' : ''}</p>
          {rows.slice(0, 25).map((row, i) => (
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
            <Button disabled={sending || !approved} onClick={() => void queueAll()}>
              {sending ? 'Working…' : `Queue ${rows.length.toLocaleString()} and send automatically`}
            </Button>
          </div>
        </div>
      ) : null}
{queue?.batchId ? (
        <div className="mt-4 rounded-xl border border-navy-700 bg-navy-900/60 px-3 py-3">
          <p className="text-sm font-semibold">Email queue · {queue.status}</p>
          <p className="mt-1 text-sm text-mist-300">
            {(queue.counts?.sent ?? 0).toLocaleString()} sent · {(queue.counts?.queued ?? 0).toLocaleString()} waiting ·{' '}
            {(queue.counts?.failed ?? 0).toLocaleString()} failed · {(queue.counts?.skipped ?? 0).toLocaleString()} skipped
            {queue.status === 'cap_wait' ? ' · daily/provider limit reached, remaining continue tomorrow' : ''}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {['queued', 'sending'].includes(queue.status) ? <Button variant="ghost" onClick={() => void queueControl('pause')}>Pause</Button> : null}
            {['paused', 'cap_wait'].includes(queue.status) ? <Button variant="ghost" onClick={() => void queueControl('resume')}>Resume now</Button> : null}
            {(queue.counts?.failed ?? 0) > 0 ? <Button variant="ghost" onClick={() => void queueControl('retry_failed')}>Retry failed</Button> : null}
            {!['done', 'stopped'].includes(queue.status) ? <Button variant="ghost" onClick={() => void queueControl('stop')}>Stop queue</Button> : null}
            <Button variant="ghost" onClick={() => void refreshQueue()}>Refresh progress</Button>
          </div>
        </div>
      ) : null}
      {message ? <p className="mt-3 rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100" role="status">{message}</p> : null}
    </Card>
  );
}
