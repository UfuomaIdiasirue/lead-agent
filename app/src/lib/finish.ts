/** Final no-setup features: reply classification, social composers, daily refresh. */
export type ReplyKind = 'interested' | 'replied' | 'not_interested' | 'opt_out' | 'bounce' | 'auto_reply';
export function classifyReply(subject: string, body = ''): ReplyKind {
  const t = `${subject} ${body}`.toLowerCase();
  if (/undeliverable|delivery (status|failed)|mailbox (full|not found)|address not found|550|bounce/.test(t)) return 'bounce';
  if (/out of office|auto(matic)?[- ]?reply|on leave|away from/.test(t)) return 'auto_reply';
  if (/\bstop\b|unsubscribe|opt.?out|remove me|do not (email|contact)/.test(t)) return 'opt_out';
  if (/not interested|no thanks|no thank you|not for us|already have/.test(t)) return 'not_interested';
  if (/interested|tell me more|send (details|pricing)|book|call me|demo|price|cost|how much|yes please/.test(t)) return 'interested';
  return 'replied';
}
export const REPLY_LABEL: Record<ReplyKind, string> = {
  interested: 'Interested — reply today', replied: 'Replied', not_interested: 'Not interested',
  opt_out: 'Opted out — do not contact', bounce: 'Bounced', auto_reply: 'Auto-reply',
};
/** Public share/compose links — user reviews and posts themselves. No fake connect. */
export function socialComposeLinks(text: string, url = ''): { id: string; name: string; href: string }[] {
  const t = encodeURIComponent(text.slice(0, 1000)), u = encodeURIComponent(url);
  const full = encodeURIComponent(`${text}${url ? `\n${url}` : ''}`.slice(0, 1000));
  return [
    { id: 'x', name: 'X', href: `https://x.com/intent/post?text=${full}` },
    { id: 'linkedin', name: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${u || encodeURIComponent('https://lead-agent.pages.dev')}` },
    { id: 'facebook', name: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${u || encodeURIComponent('https://lead-agent.pages.dev')}&quote=${t}` },
    { id: 'whatsapp', name: 'WhatsApp', href: `https://wa.me/?text=${full}` },
    { id: 'telegram', name: 'Telegram', href: `https://t.me/share/url?url=${u}&text=${t}` },
    { id: 'bluesky', name: 'Bluesky', href: `https://bsky.app/intent/compose?text=${full}` },
    { id: 'mastodon', name: 'Mastodon', href: `https://mastodonshare.com/?text=${full}` },
    { id: 'email', name: 'Email', href: `mailto:?subject=${encodeURIComponent(text.slice(0, 80))}&body=${full}` },
  ];
}
export function refreshDue(lastIso: string | null | undefined, now = new Date()): boolean {
  if (!lastIso) return true;
  const d = new Date(lastIso); if (Number.isNaN(d.getTime())) return true;
  return d.toISOString().slice(0, 10) !== now.toISOString().slice(0, 10);
}
/** Expand a plain goal into fresh, deduped search angles (newest first). */
export function freshAngles(goal: string, year = new Date().getUTCFullYear()): string[] {
  const g = goal.trim().replace(/\s+/g, ' '); if (!g) return [];
  return [...new Set([`${g} ${year}`, `${g} latest`, `${g} new`, g])];
}
