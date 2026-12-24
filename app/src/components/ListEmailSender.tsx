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
  const [batchId, setBatchId] = useState<string | null>(null);
  const [queue, setQueue] = useState<any>(null);
  const [previewKey, setPreviewKey] = useState('');
  const [queuedKey, setQueuedKey] = useState('');
  const processingRef = useRef(false);
  const queueingRef = useRef(false);
  const workspaceRef = useRef<string | null>(null);
  workspaceRef.current = workspaceId;
  // The queue pointer is scoped to one workspace: a batch queued in
  // workspace A must never show, resume or be controlled from B.
  const storageKey = workspaceId ? `lead-email-queue:${workspaceId}` : null;
  const parsed = useMemo(() => parseEmailList(raw), [raw]);
  // Approval is for these exact inputs. Changing the list, message,
  // business, sender or do-not-contact set after preview makes the
  // preview (and any approval of it) stale until rebuilt.
  const inputsKey = useMemo(() => JSON.stringify([
    workspaceId, raw, kind, offer, season, businessName ?? '', senderName ?? '',
    [...doNotContact].map((v) => v.trim().toLowerCase()).sort(),
  ]), [workspaceId, raw, kind, offer, season, businessName, senderName, doNotContact]);
  const stalePreview = rows.length > 0 && previewKey !== '' && previewKey !== inputsKey;
  useEffect(() => { if (stalePreview) setApproved(false); }, [stalePreview]);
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
  async function refreshQueue(id = batchId, ws = workspaceId) {
    if (!id || !ws) return null;
    const data = await invokeQueue({ action: 'queue_status', batchId: id, workspaceId: ws });
    if (workspaceRef.current === ws) setQueue(data);
    return data;
  }
  async function processQueue(id = batchId, ws = workspaceId) {
    if (!id || !ws || processingRef.current) return;
    processingRef.current = true; setSending(true);
    try {
      for (;;) {
        if (workspaceRef.current !== ws) break; // switched workspace: stop driving this batch from here
        const data = await invokeQueue({ action: 'queue_process', batchId: id, workspaceId: ws });
        if (workspaceRef.current !== ws) break;
        setQueue(data);
        const c = data.counts ?? {};
        setMessage(data.message ?? `Queue: ${c.sent ?? 0} sent · ${c.queued ?? 0} waiting · ${c.failed ?? 0} failed · ${c.skipped ?? 0} skipped.`);
        if (data.capWait || !['queued', 'sending'].includes(data.status) || !(c.queued > 0)) break;
      }
    } catch (e) { setMessage(errorMessage(e, 'Queue paused. Nothing was lost — resume when ready.')); }
    processingRef.current = false; setSending(false);
  }
  // On workspace change: clear the previous workspace's preview,
  // approval and queue, then resume only this workspace's batch.
  const prevWorkspaceRef = useRef<string | null>(null);
  useEffect(() => {
    if (prevWorkspaceRef.current && workspaceId && prevWorkspaceRef.current !== workspaceId) {
      setRaw(''); setOffer(''); setRows([]); setConsent(false); setApproved(false);
      setPreviewKey(''); setQueuedKey(''); setQueue(null); setBatchId(null); setMessage(null);
    }
    if (workspaceId) prevWorkspaceRef.current = workspaceId;
    if (!workspaceId || !storageKey) return;
    const id = localStorage.getItem(storageKey);
    if (!id) return;
    setBatchId(id);
    void refreshQueue(id, workspaceId).then((d) => {
      if (d && ['queued', 'sending'].includes(d.status) && workspaceRef.current === workspaceId) {
        void processQueue(d.batchId, workspaceId);
      }
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId]);
  async function queueControl(control: string) {
    if (!batchId || !workspaceId) return;
    try {
      const data = await invokeQueue({ action: 'queue_control', batchId, control, workspaceId });
      setQueue(data);
      setMessage(control === 'pause' ? 'Queue paused. Remaining emails are saved.'
        : control === 'stop' ? 'Queue stopped. Remaining emails will not send.'
        : 'Queue resumed.');
      if (control === 'resume' || control === 'retry_failed') void processQueue(batchId, workspaceId);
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
    setPreviewKey(inputsKey);
    setQueuedKey('');
    setMessage('Preview ready. Open any message to check it, then tick approve and send.');
  }

  async function queueAll() {
    if (queueingRef.current) return; // double-click: one batch only
    if (stalePreview) {
      setApproved(false);
      setMessage('You changed something after the preview. Press “Craft personal messages + preview” again, check it, then approve.');
      return;
    }
    const problem = listSendProblem({ count: rows.length, consent, approved, offer, kind });
    if (problem) { setMessage(problem); return; }
    if (!workspaceId) { setMessage('Open a workspace first.'); return; }
    if (rows.some((r) => !/opt.out|unsubscribe|reply stop|no thanks/i.test(r.body))) {
      setApproved(false);
      setMessage('Keep the opt-out line in every message, then approve again.');
      return;
    }
    const thisKey = `${previewKey}|${rows.map((r) => `${r.contact.email}:${r.body.length}`).join(',')}`;
    if (queuedKey && queuedKey === thisKey) {
      setMessage('These exact messages are already queued — no duplicate batch was created. Watch the queue below.');
      return;
    }
    queueingRef.current = true;
    setSending(true);
    try {
      const items = rows.map((r) => ({ email: r.contact.email, name: r.contact.name, company: r.contact.company, subject: r.subject, body: r.body }));
      let data = await invokeQueue({ action: 'queue_create', workspaceId, total: items.length, consent: true, approved: true, items: items.slice(0, QUEUE_CHUNK) });
      const id = data.batchId; setBatchId(id); if (storageKey) localStorage.setItem(storageKey, id); setQueue(data); setQueuedKey(thisKey);
      for (let i = QUEUE_CHUNK; i < items.length; i += QUEUE_CHUNK) {
        data = await invokeQueue({ action: 'queue_append', workspaceId, batchId: id, consent: true, approved: true, items: items.slice(i, i + QUEUE_CHUNK) });
        setQueue(data); setMessage(`Queueing… ${Math.min(i + QUEUE_CHUNK, items.length)} of ${items.length} saved.`);
      }
      setMessage(`${items.length} individual emails queued. Sending one by one automatically.`);
      setSending(false);
      void processQueue(id, workspaceId);
    } catch (e) { setSending(false); setMessage(errorMessage(e, 'Could not queue emails.')); }
    finally { queueingRef.current = false; }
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
          <select value={kind} onChange={(e) => { setKind(e.target.value as ListMessageKind); setApproved(false); }}>
            {LIST_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </Field>
        {kind === 'season' ? (
          <Field label="Season greeting"><input value={season} onChange={(e) => { setSeason(e.target.value); setApproved(false); }} /></Field>
        ) : null}
      </div>
      <Field label={kind === 'season' ? 'Your message (optional)' : 'What are you offering?'}>
        <textarea rows={3} value={offer} onChange={(e) => { setOffer(e.target.value); setApproved(false); }}
          placeholder={kind === 'season' ? 'Thank you for your support this year…' : 'We help … with …'} />
      </Field>
      <Field label="Emails — one per line, or name, email, company">
        <textarea rows={6} value={raw} onChange={(e) => { setRaw(e.target.value); setApproved(false); }}
          placeholder={'ada@acme.com\nBob, bob@beta.io, Beta Ltd'} />
      </Field>
      <label className="mt-2 block text-sm">
        Or import a file (CSV or text)
        <input type="file" accept=".csv,.txt,text/csv,text/plain" className="mt-1 block"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then((t) => { setRaw(t); setApproved(false); }); }} />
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
        <input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); if (!e.target.checked) setApproved(false); }} />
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
          {stalePreview ? (
            <p className="mt-2 rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-sm text-amber-100">
              You changed the list or message after this preview, so approval was cleared. Press “Craft personal messages + preview” again and check the new messages.
            </p>
          ) : null}
          <label className="check-row mt-2">
            <input type="checkbox" checked={approved} disabled={stalePreview} onChange={(e) => setApproved(e.target.checked)} />
            I approve these exact messages, sent one by one from my mailbox
          </label>
          <div className="flex flex-wrap gap-2">
            <Button disabled={sending || !approved || stalePreview} onClick={() => void queueAll()}>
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
