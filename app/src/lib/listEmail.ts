/** Paste/import your own email list, craft a personal message for each
 * person, preview, approve, send one by one from your connected mailbox.
 * Only for people who gave permission / existing contacts — never bought,
 * scraped or guessed lists. Opt-out line is always added. */
import { EMAIL_RE } from './emailConnect';

export interface ListContact { name: string; email: string; company: string; note: string }
export interface ParsedList { contacts: ListContact[]; invalid: string[]; duplicates: number; overflow: number }
export const LIST_MAX = 5000;
export const QUEUE_CHUNK = 250;

const cleanCell = (s: string) => s.trim().replace(/^"|"$/g, '').trim();

/** Accepts: bare emails (comma/space/newline), or lines/CSV like
 *  "Ada Lovelace, ada@acme.com, Acme Ltd, met at expo" in any column order,
 *  with or without a header row (name,email,company,note). */
export function parseEmailList(raw: string): ParsedList {
  const contacts: ListContact[] = []; const invalid: string[] = [];
  const seen = new Set<string>(); let duplicates = 0;
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    if (/^(name|full name|first name)\b/i.test(line) && /email/i.test(line) && !line.includes('@')) continue; // header
    const cells = line.split(/[,;\t]/).map(cleanCell).filter(Boolean);
    const emailCells = cells.filter((c) => EMAIL_RE.test(c.toLowerCase()));
    if (emailCells.length > 1) { // several bare emails on one line
      for (const c of emailCells) {
        const email = c.toLowerCase();
        if (seen.has(email)) { duplicates += 1; continue; }
        seen.add(email); contacts.push({ name: '', email, company: '', note: '' });
      }
      continue;
    }
    const emailCell = emailCells[0];
    if (!emailCell) {
      // Maybe several bare emails on one line.
      const found = line.toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g) ?? [];
      if (!found.length) { invalid.push(line.slice(0, 80)); continue; }
      for (const email of found) {
        if (seen.has(email)) { duplicates += 1; continue; }
        seen.add(email); contacts.push({ name: '', email, company: '', note: '' });
      }
      continue;
    }
    const email = emailCell.toLowerCase();
    if (seen.has(email)) { duplicates += 1; continue; }
    seen.add(email);
    const others = cells.filter((c) => c !== emailCell);
    contacts.push({
      name: others[0] ?? '', email,
      company: others[1] ?? '', note: others.slice(2).join(', '),
    });
  }
  return { contacts: contacts.slice(0, LIST_MAX), invalid, duplicates, overflow: Math.max(0, contacts.length - LIST_MAX) };
}

export type ListMessageKind = 'sales' | 'marketing' | 'season';
export const LIST_KINDS: { value: ListMessageKind; label: string }[] = [
  { value: 'sales', label: 'Sales intro' },
  { value: 'marketing', label: 'Marketing / offer' },
  { value: 'season', label: 'Season greeting' },
];

export function seasonGreeting(now = new Date()): string {
  const m = now.getMonth(); const d = now.getDate();
  if (m === 11 && d >= 20) return 'Merry Christmas';
  if (m === 0 && d <= 7) return 'Happy New Year';
  if (m === 11) return 'Season’s greetings';
  return 'Warm greetings';
}

export interface ListCraftInput {
  kind: ListMessageKind; offer: string; businessName?: string | null;
  senderName?: string | null; season?: string;
}
const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'there';

/** One personal message per contact. Uses only what the user typed. */
export function craftListEmail(contact: ListContact, input: ListCraftInput): { subject: string; body: string } {
  const business = (input.businessName ?? '').trim() || '[Your business]';
  const sender = (input.senderName ?? '').trim() || '[Your name]';
  const offer = input.offer.trim();
  const hi = `Hi ${firstName(contact.name)},`;
  const companyBit = contact.company ? ` at ${contact.company}` : '';
  const noteBit = contact.note ? `\n\n${contact.note}` : '';
  const optOut = 'If this is not relevant, just reply “no thanks” and I will not follow up.';
  let subject: string; let middle: string;
  if (input.kind === 'season') {
    const greet = input.season?.trim() || seasonGreeting();
    subject = `${greet} from ${business}`;
    middle = `${greet}! Thank you for being part of our journey${companyBit}. ${offer || 'Wishing you and your team a restful season and a strong start ahead.'}`;
  } else if (input.kind === 'marketing') {
    subject = offer ? offer.slice(0, 70) : `News from ${business}`;
    middle = `I wanted to share this with you${companyBit}: ${offer || '[your offer]'}\n\nHappy to send details if useful — just reply to this email.`;
  } else {
    subject = `Quick intro from ${business}`;
    middle = `I am ${sender} from ${business}. ${offer || '[what you help with]'}\n\nWould a short intro be useful? Happy to share details, or point me to the right person.`;
  }
  return { subject, body: `${hi}\n\n${middle}${noteBit}\n\n${optOut}\n\nThanks,\n${sender}\n${business}` };
}

export function listSendProblem(input: { count: number; consent: boolean; approved: boolean; offer: string; kind: ListMessageKind }): string | null {
  if (!input.count) return 'Paste or import at least one valid email first.';
  if (!input.consent) return 'Confirm these are your own contacts who gave permission — no bought or guessed lists.';
  if (input.kind !== 'season' && !input.offer.trim()) return 'Write what you are offering first — each message is crafted from it.';
  if (!input.approved) return 'Preview the messages, then tick approve.';
  return null;
}
