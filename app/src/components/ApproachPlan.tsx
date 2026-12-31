import { useEffect, useRef, useState } from 'react';
import { friendlyError } from '../lib/friendlyError';
import { plainDatesInText } from '../lib/continueBuild';
import { draftPlaceholders } from '../lib/outreach';
import { Link } from 'react-router-dom';
import { approachPlan, plainReason } from '../lib/approach';
import { cleanInline } from '../lib/markdown';
import type { Business, Evidence, Lead } from '../lib/types';
import { Button } from './ui';
import { EMAIL_CHOICES, craftLeadEmail, emailFlowProblem, mailtoHref, publicEmails, type EmailChoice } from '../lib/emailFlow';
import { useWorkspace } from '../context/WorkspaceContext';
import { requireSupabase } from '../lib/supabase';

/** Plain-words plan: who, why, angle, contact, steps, draft. */
export default function ApproachPlan({ lead, evidence, business, senderName }: {
  lead: Lead;
  evidence: Evidence[];
  business: Business | null | undefined;
  senderName?: string | null;
}) {
  const plan = approachPlan(lead, evidence, business, senderName);
  const [copied, setCopied] = useState(false);
  const { current } = useWorkspace();
  const emails = publicEmails(lead, evidence);
  const crafted = craftLeadEmail(lead, evidence, business, senderName);
  const [to, setTo] = useState(emails[0] ?? '');
  const [subject, setSubject] = useState(crafted.subject);
  const [emailBody, setEmailBody] = useState(crafted.body);
  const [approved, setApproved] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const sendingRef = useRef(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [emailResult, setEmailResult] = useState<string | null>(null);
  const applyUrl = evidence[0]?.url ?? lead.website_url ?? '';
  // A new lead/evidence set must never inherit the previous recipient,
  // draft or approval (wrong-recipient risk).
  useEffect(() => {
    setTo(emails[0] ?? ''); setSubject(crafted.subject); setEmailBody(crafted.body);
    setApproved(false); setEmailResult(null); setCopied(false); setSent(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead.id, emails.join('|'), crafted.subject, crafted.body]);
  // Switching workspace clears approval: this lead belongs to one
  // workspace and must never be sent from another.
  useEffect(() => { setApproved(false); }, [current?.id]);
  // Bring the plan into view when it opens / the lead changes — it
  // renders below the lead card and was easy to miss off-screen.
  useEffect(() => {
    rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [lead.id]);

  async function sendFromMailbox(apply: boolean) {
    if (sendingRef.current || sent) return; // double-click / repeat send guard
    const finalSubject = apply && !/^application/i.test(subject) ? `Application — ${lead.name}`.slice(0, 80) : subject;
    const problem = emailFlowProblem({ to, publicList: emails, approved, body: emailBody });
    if (problem) { setEmailResult(problem); return; }
    if (!current) { setEmailResult('Open a workspace first, then send.'); return; }
    if (lead.workspace_id !== current.id) {
      setApproved(false);
      setEmailResult('This lead belongs to a different workspace. Switch back to that workspace to send.');
      return;
    }
    sendingRef.current = true;
    setSending(true); setEmailResult('Sending from your mailbox…');
    try {
      const db = requireSupabase();
      const { data: draft, error: insErr } = await db.from('outreach_drafts').insert({
        workspace_id: current.id, lead_id: lead.id, channel: 'email',
        subject: finalSubject, body: emailBody.trim(), status: 'approved', created_by: 'user',
      }).select('id').single();
      if (insErr || !draft) throw new Error(insErr?.message ?? 'Could not save the approved draft.');
      const { data, error: fnErr } = await db.functions.invoke('send-email', {
        body: { action: 'send', workspaceId: current.id, draftId: draft.id, to },
      });
      if (fnErr) { const ctx=(fnErr as {context?:Response}).context; const detail=ctx?await ctx.clone().json().catch(()=>null):null; throw new Error(detail?.error??fnErr.message); }
      if (data?.error) throw new Error(String(data.error));
      await db.from('leads').update({ stage: 'sent' }).eq('id', lead.id).eq('workspace_id', current.id);
      setSent(true); setApproved(false);
      setEmailResult(`Sent from your mailbox to ${to}. Lead moved to Sent.`);
    } catch (e) {
      setEmailResult(`Not sent: ${friendlyError(e)}. Draft saved in Messages to approve.`);
    } finally { sendingRef.current = false; setSending(false); }
  }
  function choose(choice: EmailChoice) {
    if (choice === 'send_for_me') void sendFromMailbox(false);
    else if (choice === 'apply_for_me') void sendFromMailbox(true);
    else if (choice === 'send_myself') {
      const problem = emailFlowProblem({ to, publicList: emails, approved, body: emailBody });
      if (problem) { setEmailResult(problem); return; }
      window.location.href = mailtoHref(to, subject, emailBody);
      setEmailResult('Email app opened. You press send.');
    } else {
      if (!applyUrl) { setEmailResult('No official page link was found for this lead.'); return; }
      window.open(applyUrl, '_blank', 'noreferrer');
      setEmailResult('Opened their official page — you apply there yourself. Copy the draft below if it helps.');
    }
  }
  return (
    <div ref={rootRef} className="scroll-mt-24 rounded-2xl border border-teal-900 bg-navy-950/50 p-4 text-sm">
      <h3 className="text-base font-bold text-teal-glow">Approach plan</h3>
      <p className="mt-2"><strong>Who:</strong> {plainDatesInText(cleanInline(plan.who))}</p>
      <p className="mt-2 font-semibold">Why relevant</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-mist-300">
        {plan.whyRelevant.map((r) => <li key={r}>{plainReason(r)}</li>)}
      </ul>
      <p className="mt-2 text-mist-200">{cleanInline(plan.angle)}</p>
      {plan.authorNote ? <p className="mt-2 text-mist-300">{cleanInline(plan.authorNote)}</p> : null}
      <p className="mt-3 font-semibold">How to contact</p>
      {plan.contacts.length ? (
        <ul className="mt-1 space-y-1">
          {plan.contacts.map((c) => (
            <li key={c.value} className="break-all">
              <span className="text-mist-400">{c.label}: </span>
              {c.href
                ? <a className="font-medium text-teal-glow hover:underline" href={c.href} target="_blank" rel="noreferrer">{cleanInline(c.value)}</a>
                : cleanInline(c.value)}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-1 text-xs text-mist-400">{plan.contactNote}</p>
      <p className="mt-3 font-semibold">Step by step</p>
      <ol className="mt-1 list-decimal space-y-1 pl-5 text-mist-300">
        {plan.steps.map((s) => <li key={s}>{cleanInline(s)}</li>)}
      </ol>
      <p className="mt-3 font-semibold">Draft message</p>
      <p className="mt-1 whitespace-pre-line rounded-xl bg-navy-900 p-3 text-mist-200">{plainDatesInText(plan.draft)}</p>
      {draftPlaceholders(plan.draft).length ? <p className="mt-1 text-sm text-amber-200">Still to fill: {draftPlaceholders(plan.draft).join(', ')}. Fill these before approving or sending.</p> : null}
      {emails.length ? (
        <div className="mt-4 rounded-xl border border-teal-800 bg-navy-900/70 p-3">
          <p className="font-semibold text-teal-glow">Public email found — do you want me to send this for you?</p>
          <p className="mt-1 text-xs text-mist-400">Only a published email. Nothing sends without your approval. “Send for me” uses your connected email — connect it in Connected accounts first if you have not.</p>
          <label className="mt-3 block text-sm">Send to
            <select value={to} onChange={(e) => { setTo(e.target.value); setApproved(false); }} className="mt-1 block w-full">
              {emails.map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
          </label>
          <label className="mt-3 block text-sm">Subject
            <input value={subject} onChange={(e) => { setSubject(e.target.value); setApproved(false); }} className="mt-1 block w-full" />
          </label>
          <label className="mt-3 block text-sm">Email
            <textarea rows={8} value={emailBody} onChange={(e) => { setEmailBody(e.target.value); setApproved(false); }} className="mt-1 block w-full" />
          </label>
          <label className="mt-3 flex min-h-11 items-center gap-2 text-sm font-semibold">
            <input type="checkbox" className="w-auto" checked={approved} onChange={(e) => setApproved(e.target.checked)} />
            I approve this exact email to {to}
          </label>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {EMAIL_CHOICES.map((c) => (
              <button key={c.value} type="button" disabled={sending || !approved || (sent && (c.value === 'send_for_me' || c.value === 'apply_for_me'))} onClick={() => choose(c.value)}
                className="min-h-11 rounded-xl border border-teal-700 px-3 py-2 text-left text-sm font-semibold text-teal-glow disabled:opacity-40">
                {sent && (c.value === 'send_for_me' || c.value === 'apply_for_me') ? 'Sent ✓' : sending && (c.value === 'send_for_me' || c.value === 'apply_for_me') ? 'Sending…' : c.label}
                <span className="block text-xs font-normal text-mist-400">{c.hint}</span>
              </button>
            ))}
          </div>
          {emailResult ? <p className="mt-3 rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100" role="status">{emailResult}</p> : null}
        </div>
      ) : (
        <p className="mt-3 text-xs text-mist-400">No public email found. Use their official page.</p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="ghost" className="px-3 py-1 text-xs"
          onClick={async () => { try { await navigator.clipboard.writeText(plan.draft); setCopied(true); } catch { setEmailResult('Copy failed. Copy the draft text manually.'); } }}>
          {copied ? 'Copied' : 'Copy draft'}
        </Button>
        <Link to={`/outreach?lead=${lead.id}`}
          className="inline-flex min-h-11 items-center rounded-xl border border-teal-800 px-3 py-1 text-xs font-semibold text-teal-glow hover:bg-teal-950/40">
          Open in Messages to approve
        </Link>
        <Link to="/pipeline"
          className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-3 py-1 text-xs font-semibold hover:border-teal-glow">
          Follow up in Sales pipeline
        </Link>
      </div>
    </div>
  );
}
