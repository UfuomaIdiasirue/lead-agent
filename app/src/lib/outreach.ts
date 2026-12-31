/**
 * S5: outreach drafts + approval. Pure logic, unit-tested.
 *
 * NO auto-send: this module only generates editable text. Nothing here
 * sends email/DMs, guesses personal contacts, or invents claims/metrics.
 * Drafts use only: lead evidence quote, business name/description/keywords,
 * and sender name. Unknown recipient name stays as [Name] placeholder.
 *
 * DB status mapping (0001 check constraint): draft | approved |
 * sent_manually | discarded. UI labels discarded as "Rejected".
 * Channel mapping: email | linkedin_manual | x_manual | other_manual (DM).
 */
import { cleanInline } from './markdown';

export type Tone = 'friendly' | 'professional' | 'short';
export type DraftChannel = 'email' | 'linkedin_manual' | 'x_manual' | 'other_manual';
export type DraftStatus = 'draft' | 'approved' | 'sent_manually' | 'discarded';

export const STATUS_LABELS: Record<DraftStatus, string> = {
  draft: 'Draft — needs approval',
  approved: 'Approved — you send it yourself',
  sent_manually: 'Sent manually by you',
  discarded: 'Rejected',
};

export interface DraftInput {
  leadName: string;
  /** Real person name for the greeting, when known. */
  recipientName?: string | null;
  evidenceQuote?: string | null;
  evidenceUrl?: string | null;
  businessName?: string | null;
  businessDescription?: string | null;
  keywords?: string[];
  senderName?: string | null;
  tone: Tone;
  channel: DraftChannel;
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trim()}…` : s);
const clean = (s?: string | null) => cleanInline(s ?? '');

export function generateDraft(input: DraftInput): { subject: string | null; body: string } {
  const business = (clean(input.businessName) || '[Your business]').replace(/bestieconnect/gi, 'BestieConnect');
  const sender = clean(input.senderName) || '[Your name]';
  const recipient = clean(input.recipientName);
  const greetName = recipient && !/^(you|there)$/i.test(recipient) ? recipient.split(/\s+/)[0] : '[Name]';
  const quote = clip(clean(input.evidenceQuote), 240);
  const desc = clip(clean(input.businessDescription), 220);
  const kws = (input.keywords ?? []).map(clean).filter(Boolean).slice(0, 4);
  const isEmail = input.channel === 'email';
  const optOut = isEmail
    ? 'If this is not relevant, just reply “no thanks” and I will not follow up.'
    : 'If not relevant, no worries — I will not follow up.';

  const complaint = /unhappy|switching from|alternative to|frustrated|bad review|hate|terrible|awful|disappointed/i.test(quote);
  const saw = quote
    ? complaint
      ? `I saw your public post about being unhappy with your current tool: “${quote}” — sorry it has been frustrating.`
      : `I saw this publicly: “${quote}”`
    : `I came across ${clean(input.leadName) || 'your work'} publicly.`;
  const about = desc
    ? `I am ${sender} from ${business}. ${desc}`
    : `I am ${sender} from ${business}${kws.length ? `, working on ${kws.join(', ')}` : ''}.`;
  const ask = 'Would a short intro be useful? Happy to share details, or point me to the right person.';

  let lines: string[];
  if (input.tone === 'short') {
    lines = [`Hi ${greetName},`, '', saw, '', `${about} ${ask}`, '', optOut, '', `— ${sender}`];
  } else if (input.tone === 'professional') {
    lines = [
      `Hello ${greetName},`, '', saw, '', about, '',
      'I thought there may be a fit worth a brief conversation. ' + ask, '',
      optOut, '', 'Kind regards,', sender, business,
    ];
  } else {
    lines = [
      `Hi ${greetName},`, '', saw, '', about, '',
      'Thought it might be relevant to you. ' + ask, '',
      optOut, '', 'Thanks,', sender,
    ];
  }
  if (!isEmail && input.tone !== 'short') {
    // DM variant: drop formal sign-off block, keep opt-out.
    lines = lines.filter((l) => l !== business && l !== 'Kind regards,');
  }
  const subject = isEmail
    ? clip(`Quick intro from ${business}`, 80)
    : null;
  return { subject, body: lines.join('\n') };
}

// ------------------------------------------------------------ safeguards


export interface DraftLike {
  lead_id: string;
  status: DraftStatus;
  created_at: string;
  approved_at?: string | null;
}

/** Existing live (non-rejected) drafts for a lead — duplicate warning. */
export function liveDraftsForLead<T extends DraftLike>(drafts: T[], leadId: string): T[] {
  return drafts.filter((d) => d.lead_id === leadId && d.status !== 'discarded');
}

export const DAILY_DRAFT_WARN = 20;
export const DAILY_APPROVED_WARN = 10;

export function dailyCounts(drafts: DraftLike[], now = new Date()): {
  createdToday: number; approvedToday: number; warning: string | null;
} {
  const day = now.toDateString();
  const createdToday = drafts.filter((d) => new Date(d.created_at).toDateString() === day).length;
  const approvedToday = drafts.filter(
    (d) => d.approved_at && new Date(d.approved_at).toDateString() === day,
  ).length;
  let warning: string | null = null;
  if (approvedToday >= DAILY_APPROVED_WARN) {
    warning = `You have approved ${approvedToday} drafts today. Sending many similar messages can look like spam — consider slowing down and personalising each one.`;
  } else if (createdToday >= DAILY_DRAFT_WARN) {
    warning = `You have created ${createdToday} drafts today. Quality over quantity: personalise before approving.`;
  }
  return { createdToday, approvedToday, warning };
}

/** Copy / mark-sent are gated on explicit approval. */
/** Bracket placeholders still in a draft, e.g. [Name], [Your name]. */
export function draftPlaceholders(body: string): string[] {
  return [...new Set(body.match(/\[[^\]]{1,40}\]/g) ?? [])];
}

export const canCopy = (status: DraftStatus) => status === 'approved' || status === 'sent_manually';
export const canMarkSent = (status: DraftStatus) => status === 'approved';

/** Legacy draft rows normalise to Draft + Approve. Only an exact stored
 *  "approved" (with no placeholders) is Approved; pending_approval,
 *  awaiting approval, ready, new and unknown values are Draft, and a
 *  placeholder draft can never show Approved or Sent. */
export function normalizeDraftStatus(raw: unknown, body = ''): DraftStatus {
  const value = String(raw ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const placeholders = draftPlaceholders(body).length > 0;
  if (value === 'sent_manually' || value === 'sent') return placeholders ? 'draft' : 'sent_manually';
  if (value === 'discarded' || value === 'rejected') return 'discarded';
  if (value === 'approved') return placeholders ? 'draft' : 'approved';
  return 'draft';
}

// ---------------------------------------------------------------- export

export interface DraftExportRow {
  lead: string; channel: string; status: string; subject: string;
  body: string; created_at: string; approved_at: string;
}
export const DRAFT_EXPORT_COLUMNS: (keyof DraftExportRow)[] = [
  'lead', 'channel', 'status', 'subject', 'body', 'created_at', 'approved_at',
];
export function draftExportRows(
  drafts: (DraftLike & { channel: string; subject: string | null; body: string })[],
  leadNames: Record<string, string>,
): DraftExportRow[] {
  return drafts.map((d) => ({
    lead: leadNames[d.lead_id] ?? d.lead_id,
    channel: d.channel,
    status: STATUS_LABELS[d.status],
    subject: d.subject ?? '',
    body: d.body,
    created_at: d.created_at,
    approved_at: d.approved_at ?? '',
  }));
}
