export const REMINDER_DAYS = [30, 14, 7, 1] as const;
export function reminderDue(deadlineIso: string, today = new Date()): number | null {
  const d = new Date(deadlineIso); if (Number.isNaN(d.getTime())) return null;
  const days = Math.ceil((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) / 86400000);
  return (REMINDER_DAYS as readonly number[]).includes(days) ? days : null;
}
export interface GithubSnapshot { repo: string; stars: number; forks: number; openIssues: number; latestRelease: string; checkedAt: string }
export function githubChanges(prev: GithubSnapshot | null, next: GithubSnapshot): string[] {
  if (!prev) return [`First snapshot saved for ${next.repo}.`];
  const out: string[] = [];
  if (next.stars !== prev.stars) out.push(`Stars ${prev.stars} to ${next.stars}.`);
  if (next.forks !== prev.forks) out.push(`Forks ${prev.forks} to ${next.forks}.`);
  if (next.openIssues !== prev.openIssues) out.push(`Open issues ${prev.openIssues} to ${next.openIssues}.`);
  if (next.latestRelease !== prev.latestRelease) out.push(`Latest release ${prev.latestRelease || 'not stated'} to ${next.latestRelease || 'not stated'}.`);
  return out.length ? out : ['No change since the last check.'];
}
export interface AiVisibilityRecord { query: string; platform: string; date: string; mentioned: boolean; position: string; source: 'manual' | 'provider' }
export function aiVisibilityTrend(rows: AiVisibilityRecord[]) {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const mentioned = sorted.filter((r) => r.mentioned).length;
  return { total: sorted.length, mentioned, rate: sorted.length ? Math.round((mentioned / sorted.length) * 100) : 0, latest: sorted.at(-1) ?? null };
}
export function learningPreview(input: { optIn: boolean; cohort: number; categories: string[] }) {
  const ready = input.optIn && input.cohort >= 5;
  return { ready, shared: ready ? input.categories.map((c) => `Count of ${c} results by broad industry and country`) : [],
    neverShared: ['Lead names', 'Contact details', 'Message text', 'Business name', 'Exact revenue'],
    note: !input.optIn ? 'Off. Nothing is shared.' : input.cohort < 5 ? 'Waiting for at least 5 workspaces, so no workspace can be identified.' : 'Aggregate counts only. You can withdraw any time.' };
}
export const MCP_SCOPES = ['Read leads', 'Read grants', 'Create draft searches', 'Create message drafts'] as const;
export function mcpTokenLabel(token: string) { return token ? `…${token.slice(-4)}` : 'not created'; }
export function mcpRateLimit(scopeCount: number) { return scopeCount > 2 ? 60 : 30; }
export function parseSeoCsv(text: string) {
  const lines = text.trim().split(/\r?\n/).filter(Boolean); if (lines.length < 2) return [];
  const head = lines[0].split(',').map((x) => x.trim().toLowerCase());
  const qi = head.findIndex((x) => /query|keyword/.test(x)); const ci = head.findIndex((x) => /click/.test(x));
  const ii = head.findIndex((x) => /impression/.test(x)); const pi = head.findIndex((x) => /position/.test(x));
  return lines.slice(1, 101).map((line) => { const c = line.split(',').map((x) => x.trim().replace(/^"|"$/g, ''));
    return { query: c[qi] || c[0] || '', clicks: Number(c[ci]) || 0, impressions: Number(c[ii]) || 0, position: c[pi] || 'not stated', volume: 'not stated — exact volume needs a paid tool' }; }).filter((r) => r.query);
}
export function reviewLabel(text: string) {
  const t = text.toLowerCase();
  if (/(cancel|refund|broken|crash|slow|support.*(bad|never|no reply)|too expensive|missing|bug)/.test(t)) return 'Unhappy user — may switch';
  if (/(love|great|excellent|easy|fast|recommend)/.test(t)) return 'Happy user';
  return 'Check first';
}
export const OPPORTUNITY_SOURCES = [
  ['FundsforNGOs', 'https://www.fundsforngos.org/'], ['EU Funding Portal', 'https://ec.europa.eu/info/funding-tenders/opportunities/portal/'],
  ['F6S', 'https://www.f6s.com/'], ['Devex', 'https://www.devex.com/funding'], ['VC4A', 'https://vc4a.com/'],
  ['OpenVC', 'https://www.openvc.app/'], ['Wellfound', 'https://wellfound.com/'], ['Crunchbase', 'https://www.crunchbase.com/'],
] as const;
export const REVIEW_SOURCES = [
  ['Product Hunt', 'https://www.producthunt.com/'], ['Google Places', 'https://developers.google.com/maps/documentation/places/web-service'],
  ['Yelp', 'https://www.yelp.com/'], ['Trustpilot', 'https://www.trustpilot.com/'], ['G2', 'https://www.g2.com/'], ['Capterra', 'https://www.capterra.com/'],
] as const;
export function parseOpportunityPaste(text: string) {
  const clean = text.replace(/\s+/g, ' ').trim();
  const deadline = clean.match(/(?:deadline|closes?|apply by)[:\s]+([0-9]{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+20\d\d|20\d\d-\d\d-\d\d)/i)?.[1] ?? 'not stated';
  const countries = clean.match(/(?:eligible countries|countries|open to)[:\s]+(.+?)(?=\s+(?:who can apply|eligible applicants|eligibility|deadline|closes?|apply by)\b|\s+https?:\/\/|$)/i)?.[1]?.trim() ?? 'not stated';
  const who = clean.match(/(?:who can apply|eligible applicants|eligibility)[:\s]+(.+?)(?=\s+https?:\/\/|$)/i)?.[1]?.trim() ?? 'not stated';
  const url = clean.match(/https?:\/\/\S+/)?.[0] ?? '';
  return { title: clean.slice(0, 90) || 'Pasted opportunity', deadline, countries, who, url };
}
export function classifyCommunityPaste(text: string) {
  const t = text.toLowerCase();
  if (/(looking for|need|recommend|alternative|switch|unhappy|frustrat|help me find)/.test(t)) return 'Possible buyer — check proof before contact';
  if (/(selling|discount|promo|buy now|our product)/.test(t)) return 'Seller post — not a lead';
  return 'Check first';
}
export interface SocialQueueItem { platform: string; text: string; approved: boolean; status: string }
export function socialQueueGate(item: SocialQueueItem, connected: boolean) {
  if (!item.approved) return 'Waiting for your approval tick.';
  if (!connected) return 'Approved. Direct posting needs platform setup, so copy and post yourself for now.';
  return 'Approved and ready for the connected platform.';
}
export function billingReadiness(input: { proPrice: string; agencyPrice: string; provider: string; keysSaved: boolean }) {
  const prices = Boolean(input.proPrice.trim() && input.agencyPrice.trim());
  return { ready: prices && Boolean(input.provider) && input.keysSaved,
    note: !prices ? 'Free early access. Prices are blank until the owner sets them.' : !input.provider ? 'Choose Flutterwave or Stripe.' : !input.keysSaved ? 'Save payment keys in secure setup. Never paste keys in chat.' : 'Ready for a test checkout. No live charge until the owner turns it on.' };
}
export function planLimit(plan: string, used: number, limit: number | null) {
  if (limit === null) return { allowed: true, note: `${plan}: no limit set in early access.` };
  return { allowed: used < limit, note: used < limit ? `${used} of ${limit} used.` : `Limit reached: ${used} of ${limit}.` };
}
export function accountDeletionGuard(input: { exported: boolean; typed: string; sharedOwned: number; deleteShared: boolean }) {
  if (!input.exported) return 'Export your data first, or tick that you do not need an export.';
  if (input.typed !== 'DELETE') return 'Type DELETE to confirm.';
  if (input.sharedOwned > 0 && !input.deleteShared) return 'You own shared workspaces. Transfer them first, or tick delete shared workspaces too.';
  return '';
}
export function bestieHealth(input: { privacyApproved: boolean; addressConfirmed: boolean; apiReady: boolean; testTaskDone: boolean }) {
  const done = Object.values(input).filter(Boolean).length;
  return { done, total: 4, live: done === 4, note: done === 4 ? 'Live sync checks passed.' : 'Not live yet. Finish the checklist; test mode is clearly labelled and sends no real lead.' };
}
export function emailTestState(input: { mailboxConnected: boolean; approved: boolean; sent: boolean; replySeen: boolean; optOutSeen: boolean }) {
  if (!input.mailboxConnected) return 'Setup needed: reconnect your mailbox first.';
  if (!input.approved) return 'Waiting for your approval tick for a test to your own email.';
  if (!input.sent) return 'Approved. Send the test to your own email, not a lead.';
  if (!input.replySeen) return 'Test sent. Reply to it, then check reply detection.';
  if (!input.optOutSeen) return 'Reply seen. Test the opt-out line next.';
  return 'Mailbox test complete: sent, reply and opt-out verified.';
}
