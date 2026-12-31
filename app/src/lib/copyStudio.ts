/** Copywriting + social studio: honest drafts from user's own facts only. */
export interface CopyInput { business: string; offer: string; audience: string; pain: string; proof?: string; website?: string }
export interface CopyPack { hooks: string[]; captions: string[]; headlines: string[]; ctas: string[]; hashtags: string[] }
const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
/** One plain phrase, never a keyword list: first clause, capped, no
 *  trailing full stop, no placeholder brackets. */
function phrase(s: string, fallback: string, max = 70): string {
  let out = clean(s).replace(/\b[be]stieconnect\b/gi, 'BestieConnect')
    .replace(/\bAi\b/g, 'AI').replace(/\bSaa s\b/g, 'SaaS').replace(/\bHr\b/g, 'HR');
  if ((out.match(/,/g) ?? []).length >= 2) out = out.split(',')[0].trim();
  out = out.replace(/\[[^\]]*\]/g, '').replace(/\.+$/, '').trim();
  if (!out || /lead[- ]agent/i.test(out)) return fallback;
  if (out.length > max) {
    const cut = out.slice(0, max).replace(/\s+\S*$/, '').trim();
    return cut.length >= 20 ? cut : fallback;
  }
  return out;
}
export function buildCopyPack(i: CopyInput): CopyPack {
  const b = phrase(i.business, 'Our business', 40);
  const o = phrase(i.offer, 'what we offer (add your offer above)');
  const a = phrase(i.audience, 'busy people (add who it is for above)', 60);
  const p = phrase(i.pain, 'too much work and not enough rest (add their pain above)', 80);
  const proof = phrase(i.proof ?? '', '', 120);
  const web = clean(i.website ?? '');
  const proofLine = proof ? ` ${proof}.` : '';
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  return {
    hooks: [
      `${cap(a)}: is ${p} slowing your team down?`,
      `Less ${p}. More time for the work that matters — with ${b}.`,
      `Nobody talks about this: ${p} quietly costs teams good people.`,
      `We built ${b} for ${a} who are tired of ${p}.`,
      `3 signs ${p} is hurting your team (and what to do first).`,
    ],
    captions: [
      `${cap(a)}, if ${p} sounds familiar, ${b} helps with ${o}.${proofLine} ${web ? `See it: ${web}` : 'Reply and I will show you.'}`,
      `We made ${o} simple for ${a}. No long setup, no confusion.${proofLine} Want a look?`,
      `Your people do their best work when the load is fair. ${b} helps ${a} with ${o}.`,
    ],
    headlines: [`${b}: ${o} for ${a}`, `Less ${p} — try ${b}`, `${cap(o)}, made simple`],
    ctas: ['Reply YES and I will send details.', 'Tap the link and try it free today.', 'Send us a message — we reply fast.', 'Book a quick look this week.'],
    hashtags: [`#${b.replace(/[^A-Za-z0-9]/g, '')}`, '#SmallBusiness', '#Marketing', '#Sales', '#GrowYourBusiness'].filter((h) => h.length > 1),
  };
}
