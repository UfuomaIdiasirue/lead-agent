import { useState } from 'react';
import { Link } from 'react-router-dom';
import { approachPlan } from '../lib/approach';
import { cleanInline } from '../lib/markdown';
import type { Business, Evidence, Lead } from '../lib/types';
import { Button } from './ui';

/** Plain-words plan: who, why, angle, contact, steps, draft. */
export default function ApproachPlan({ lead, evidence, business, senderName }: {
  lead: Lead;
  evidence: Evidence[];
  business: Business | null | undefined;
  senderName?: string | null;
}) {
  const plan = approachPlan(lead, evidence, business, senderName);
  const [copied, setCopied] = useState(false);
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
