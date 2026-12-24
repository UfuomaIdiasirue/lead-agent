import { useState } from 'react';
import { Link } from 'react-router-dom';
import { approachPlan } from '../lib/approach';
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
  const [emailResult, setEmailResult] = useState<string | null>(null);
  const applyUrl = evidence[0]?.url ?? lead.website_url ?? '';

  async function sendViaSpacemail(apply: boolean) {
    const finalSubject = apply && !/^application/i.test(subject) ? `Application — ${lead.name}`.slice(0, 80) : subject;
    const problem = emailFlowProblem({ to, publicList: emails, approved, body: emailBody });
    if (problem) { setEmailResult(problem); return; }
    if (!current) { setEmailResult('Open a workspace first, then send.'); return; }
    setSending(true); setEmailResult('Saving your approved draft, then sending from your Spacemail mailbox…');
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
      if (fnErr) throw new Error(fnErr.message);
      if (data?.error) throw new Error(String(data.error));
      await db.from('leads').update({ stage: 'sent' }).eq('id', lead.id);
      setEmailResult(`Sent from your Spacemail mailbox to ${to}. Lead moved to Sent.`);
    } catch (e) {
      setEmailResult(`Not sent: ${e instanceof Error ? e.message : 'something went wrong'}. Your approved draft is saved in Messages to approve — check Connected accounts if Spacemail setup is unfinished.`);
    } finally { setSending(false); }
  }
  function choose(choice: EmailChoice) {
    if (choice === 'send_for_me') void sendViaSpacemail(false);
    else if (choice === 'apply_for_me') void sendViaSpacemail(true);
    else if (choice === 'send_myself') {
      const problem = emailFlowProblem({ to, publicList: emails, approved, body: emailBody });
      if (problem) { setEmailResult(problem); return; }
      window.location.href = mailtoHref(to, subject, emailBody);
      setEmailResult('Opened your email app with the draft filled in — you press send there.');
    } else {
      if (!applyUrl) { setEmailResult('No official page link was found for this lead.'); return; }
      window.open(applyUrl, '_blank', 'noreferrer');
      setEmailResult('Opened their official page — you apply there yourself. Copy the draft below if it helps.');
    }
  }
  return (
    <div className="rounded-2xl border border-teal-900 bg-navy-950/50 p-4 text-sm">
      <h3 className="text-base font-bold text-teal-glow">Approach plan</h3>
      <p className="mt-2"><strong>Who:</strong> {cleanInline(plan.who)}</p>
      <p className="mt-2 font-semibold">Why they are relevant</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-mist-300">
        {plan.whyRelevant.map((r) => <li key={r}>{cleanInline(r)}</li>)}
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
      <p className="mt-3 font-semibold">Draft message — approve before sending</p>
      <p className="mt-1 whitespace-pre-line rounded-xl bg-navy-900 p-3 text-mist-200">{plan.draft}</p>
      {emails.length ? (
        <div className="mt-4 rounded-xl border border-teal-800 bg-navy-900/70 p-3">
          <p className="font-semibold text-teal-glow">Public email found — crafted email ready</p>
          <p className="mt-1 text-xs text-mist-400">Only an email they published. Nothing guessed, nothing sends without your approval tick.</p>
          <label className="mt-3 block text-sm">Send to
            <select value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 block w-full">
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
              <button key={c.value} type="button" disabled={sending || !approved} onClick={() => choose(c.value)}
                className="min-h-11 rounded-xl border border-teal-700 px-3 py-2 text-left text-sm font-semibold text-teal-glow disabled:opacity-40">
                {sending && (c.value === 'send_for_me' || c.value === 'apply_for_me') ? 'Sending…' : c.label}
                <span className="block text-xs font-normal text-mist-400">{c.hint}</span>
              </button>
            ))}
          </div>
          {emailResult ? <p className="mt-3 rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100" role="status">{emailResult}</p> : null}
        </div>
      ) : (
        <p className="mt-3 text-xs text-mist-400">No public email found for this lead, so no email was crafted to a guessed address. Use their official page or reply where you found them.</p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="ghost" className="px-3 py-1 text-xs"
          onClick={() => { void navigator.clipboard?.writeText(plan.draft); setCopied(true); }}>
          {copied ? 'Copied' : 'Copy draft'}
        </Button>
        <Link to={`/outreach?lead=${lead.id}`}
          className="inline-flex min-h-11 items-center rounded-xl border border-teal-800 px-3 py-1 text-xs font-semibold text-teal-glow hover:bg-teal-950/40">
          Open in Messages to approve
        </Link>
        <Link to="/pipeline"
          className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-3 py-1 text-xs font-semibold hover:border-teal-glow">
          Set next step in pipeline
        </Link>
      </div>
    </div>
  );
}
