/** Lead email flow: public email only, crafted draft, user chooses how to send/apply.
 * Nothing sends without the approve tick. No guessed emails — recipient must
 * be one the lead published (evidence quote or public-page enrichment). */
import { approachPlan } from './approach';
import { generateDraft } from './outreach';
import type { Business, Evidence, Lead } from './types';

export type EmailChoice = 'send_for_me' | 'send_myself' | 'apply_for_me' | 'apply_myself';
export const EMAIL_CHOICES: { value: EmailChoice; label: string; hint: string }[] = [
  { value: 'send_for_me', label: 'Send for me from my mailbox', hint: 'Lead Agent sends this approved email from your connected email' },
  { value: 'send_myself', label: 'I send myself', hint: 'Opens your own email app with the draft filled in' },
  { value: 'apply_for_me', label: 'Apply for me', hint: 'Sends this as an application email from your connected email' },
  { value: 'apply_myself', label: 'I apply myself', hint: 'Opens their official page so you apply there' },
];

export function publicEmails(lead: Lead, evidence: Evidence[]): string[] {
  return approachPlan(lead, evidence, null).contacts
    .filter((c) => c.label.startsWith('Email'))
    .map((c) => c.value.toLowerCase());
}

export function craftLeadEmail(lead: Lead, evidence: Evidence[], business: Business | null | undefined, senderName?: string | null, apply = false) {
  const d = generateDraft({
    leadName: lead.name, evidenceQuote: evidence[0]?.quote, evidenceUrl: evidence[0]?.url ?? lead.website_url,
    businessName: business?.name, businessDescription: business?.description,
    keywords: business?.keywords, senderName, tone: 'professional', channel: 'email',
  });
  return {
    subject: apply ? `Application — ${lead.name}`.slice(0, 80) : (d.subject ?? 'Hello'),
    body: apply
      ? d.body.replace('Would a short intro be useful? Happy to share details, or point me to the right person.',
          'I would like to apply / be considered for this opportunity. Happy to share my CV and more details, or point me to the right person.')
      : d.body,
  };
}

export function emailFlowProblem(input: { to: string; publicList: string[]; approved: boolean; body: string }): string | null {
  const to = input.to.trim().toLowerCase();
  if (!input.publicList.map((e) => e.toLowerCase()).includes(to)) {
    return 'That email was not published by this lead. Lead Agent never guesses emails — use a public contact or their official page.';
  }
  if (!input.approved) return 'Tick approve first — nothing sends without your approval.';
  if (!input.body.trim()) return 'The email is empty. Write something first.';
  if (!/opt.out|unsubscribe|reply stop|no thanks/i.test(input.body)) return 'Keep the opt-out line in the email before sending.';
  return null;
}

export function mailtoHref(to: string, subject: string, body: string): string {
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
