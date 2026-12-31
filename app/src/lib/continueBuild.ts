// Next build slices after fix-all. Pure logic only: no sending, posting,
// charging or live-sync claims. External setup stays labelled setup-needed.
import { REMINDER_DAYS, parseOpportunityPaste, reviewLabel } from './fixAll';

/* 1. Hosted other-agent access */
export const HOSTED_SCOPES = ['read_leads', 'read_grants', 'create_draft_searches', 'create_message_drafts'] as const;
export function scopeAllowed(granted: string[], needed: string) { return granted.includes(needed); }
export function workspaceAllowed(allowlist: string[], workspace: string) {
  return allowlist.length === 0 ? false : Boolean(workspace) && allowlist.includes(workspace);
}
export function rateLimitCheck(hitsMs: number[], nowMs: number, limit: number) {
  const recent = hitsMs.filter((t) => nowMs - t < 60000);
  return { allowed: recent.length < limit, remaining: Math.max(0, limit - recent.length - (recent.length < limit ? 1 : 0)), hits: recent };
}
export function hostedHealth(input: { tokenHashSet: boolean; workspaces: number; scopes: string[] }) {
  const ready = input.tokenHashSet && input.workspaces > 0 && input.scopes.length > 0;
  return { ok: true, ready, note: ready ? 'Other-agent access is ready to verify at its public health address.'
    : 'Setup needed: save the secret copy, allowed workspaces and permissions in secure setup, then put it behind a secure address.' };
}
export const HOSTED_DEPLOY_CHECKLIST = [
  'Create a workspace token in Finish setup and copy it once.',
  'Save only the secret copy in secure setup. Never share the token in chat.',
  'Choose allowed workspaces and the smallest permissions needed.',
  'Put it behind a secure address and open the health check.',
  'Test one read request, one blocked workspace and the rate limit.',
  'Revoke and replace the token if it is ever shared.',
];

/* 2. Deadline and monitoring alerts worker */
export interface AlertItem { id: string; kind: 'deadline' | 'competitor'; title: string; dueDay: number | null;
  channel: 'email' | 'telegram' | 'browser' | 'inbox'; status: 'queued' | 'setup-needed'; note: string }
export function generateDeadlineReminders(deadlines: { name: string; date: string }[], today = new Date(),
  prefs: { email: boolean; telegram?: boolean; browser: boolean; mailboxConnected: boolean; telegramConnected?: boolean }): AlertItem[] {
  const out: AlertItem[] = [];
  for (const d of deadlines) {
    const target = new Date(d.date); if (Number.isNaN(target.getTime())) continue;
    const days = Math.ceil((Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate())
      - Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())) / 86400000);
    if (!(REMINDER_DAYS as readonly number[]).includes(days)) continue;
    const channels = [
      ...(prefs.email && prefs.mailboxConnected ? ['email' as const] : []),
      ...(prefs.telegram && prefs.telegramConnected ? ['telegram' as const] : []),
      ...(prefs.browser ? ['browser' as const] : []),
    ];
    for (const channel of channels.length ? channels : ['inbox' as const]) {
      out.push({ id: `deadline:${d.name}:${d.date}:${days}:${channel}`, kind: 'deadline', title: `${d.name} closes in ${days} day${days === 1 ? '' : 's'}`,
        dueDay: days, channel, status: 'queued',
        note: channel === 'email' ? 'Queued for your connected mailbox. Nothing sends without your reminder opt-in.'
          : channel === 'telegram' ? 'Queued for your connected Telegram bot chat.'
          : channel === 'browser' ? 'Browser reminder fallback.'
          : prefs.telegram && !prefs.telegramConnected
            ? 'Telegram not connected, so this waits in your alerts inbox instead.'
            : prefs.email && !prefs.mailboxConnected
              ? 'Mailbox not connected, so this waits in your alerts inbox instead of email.'
              : 'Shown in your alerts inbox.' });
    }
  }
  return out;
}
export function generateCompetitorAlerts(changes: { competitor: string; change: string; priority: 'high' | 'normal' }[],
  prefs: { competitorOptIn: boolean; browser: boolean }): AlertItem[] {
  if (!prefs.competitorOptIn) return [];
  return changes.filter((c) => c.priority === 'high').map((c) => ({
    id: `competitor:${c.competitor}:${c.change}`, kind: 'competitor' as const,
    title: `${c.competitor}: ${c.change}`, dueDay: null,
    channel: prefs.browser ? 'browser' as const : 'inbox' as const, status: 'queued' as const,
    note: 'High-priority change only. Open Lead Agent to review proof before acting.' }));
}
export function dedupeAlerts(items: AlertItem[]) {
  const seen = new Set<string>(); return items.filter((i) => seen.has(i.id) ? false : (seen.add(i.id), true));
}

/* 3. Direct social posting adapters */
export type SocialStatus = 'draft' | 'approved' | 'queued' | 'posted' | 'failed';
export function transitionSocial(status: SocialStatus, action: 'approve' | 'queue' | 'posted' | 'failed' | 'edit',
  input: { connected: boolean; approved: boolean }): { status: SocialStatus; note: string } {
  if (action === 'edit') return { status: 'draft', note: 'Edited. Approve the exact new text again.' };
  if (action === 'approve') return input.approved ? { status: 'approved', note: 'Approved. Queue it, or copy and post yourself.' }
    : { status, note: 'Tick approval for the exact post first.' };
  if (action === 'queue') {
    if (status !== 'approved') return { status, note: 'Approve the exact post before queueing.' };
    if (!input.connected) return { status: 'approved', note: 'Setup needed: platform approval and connected account. Copy fallback stays available.' };
    return { status: 'queued', note: 'Queued for the connected platform.' };
  }
  if (action === 'posted') return status === 'queued' ? { status: 'posted', note: 'Posted and recorded.' } : { status, note: 'Only a queued post can be marked posted.' };
  return status === 'queued' ? { status: 'failed', note: 'Posting failed. Copy fallback is ready; nothing was posted twice.' } : { status, note: 'Nothing queued to fail.' };
}
export function socialOAuthState(platform: string, input: { appApproved: boolean; accountConnected: boolean }) {
  return { platform, ready: input.appApproved && input.accountConnected,
    note: !input.appApproved ? `Setup needed: ${platform} app approval for posting.`
      : !input.accountConnected ? `Setup needed: connect your ${platform} account in secure setup.`
      : `${platform} connected. Every post still needs your approval tick.` };
}
export const SOCIAL_APPROVAL_CHECKLIST = ['Create the platform app', 'Request posting permission', 'Connect your account in secure setup',
  'Approve one exact test post', 'Queue it and verify the platform link', 'Keep copy fallback on'];

/* 4. Billing readiness */
export function checkoutEnabled(input: { proPrice: string; agencyPrice: string; provider: string; keysSaved: boolean; ownerTurnedOn: boolean }) {
  const pricesSet = Boolean(input.proPrice.trim() && input.agencyPrice.trim());
  return { enabled: pricesSet && Boolean(input.provider) && input.keysSaved && input.ownerTurnedOn,
    note: !pricesSet ? 'Checkout disabled. Prices are blank until the owner sets them.'
      : !input.provider ? 'Checkout disabled. Choose Flutterwave or Stripe.'
      : !input.keysSaved ? 'Checkout disabled. Save payment keys in secure setup.'
      : !input.ownerTurnedOn ? 'Test mode ready. Owner has not turned live checkout on.'
      : 'Checkout enabled by the owner.' };
}
export function webhookGate(provider: 'Flutterwave' | 'Stripe', input: { secretSet: boolean; signaturePresent: boolean }) {
  if (!input.secretSet) return { accepted: false, note: `Setup needed: save the ${provider} webhook secret in server secrets.` };
  if (!input.signaturePresent) return { accepted: false, note: 'Rejected: signature missing.' };
  return { accepted: true, note: 'Signature present. Server verifies it before any plan change.' };
}
export function enforcePlanLimit(plan: string, used: number, limit: number | null) {
  if (limit === null) return { allowed: true, note: `${plan}: no limit set while prices are blank.` };
  return used < limit ? { allowed: true, note: `${used} of ${limit} used.` }
    : { allowed: false, note: `Limit reached: ${used} of ${limit}. Upgrade or wait for the next period.` };
}

/* 5. Opportunity, review and SEO adapters */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') quoted = false; else cell += ch; }
    else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n') { row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
  return rows.slice(1).filter((r) => r.some(Boolean)).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
const pick = (row: Record<string, string>, keys: string[]) => keys.map((k) => row[k]).find(Boolean) ?? '';
export function importOpportunities(source: string, text: string) {
  const rows = parseCsv(text);
  const parsed = rows.length ? rows.map((r) => ({
    source, title: pick(r, ['title', 'name', 'opportunity', 'programme', 'program']) || 'Imported opportunity',
    deadline: pick(r, ['deadline', 'closing_date', 'close_date', 'apply_by']) || 'not stated',
    countries: pick(r, ['countries', 'eligible_countries', 'country', 'region']) || 'not stated',
    who: pick(r, ['who_can_apply', 'eligibility', 'eligible_applicants', 'applicant']) || 'not stated',
    url: pick(r, ['url', 'link', 'apply_url', 'website']),
  })) : [{ source, ...parseOpportunityPaste(text) }];
  const seen = new Set<string>();
  return parsed.filter((o) => { const key = `${o.title.toLowerCase()}|${o.url.toLowerCase()}`;
    return seen.has(key) ? false : (seen.add(key), true); });
}
export function importReviews(source: string, text: string) {
  const rows = parseCsv(text);
  const texts = rows.length ? rows.map((r) => pick(r, ['review', 'text', 'comment', 'body'])).filter(Boolean)
    : text.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean);
  const seen = new Set<string>();
  return texts.filter((t) => seen.has(t.toLowerCase()) ? false : (seen.add(t.toLowerCase()), true))
    .map((t) => ({ source, text: t, label: reviewLabel(t) }));
}
export function importAnalyticsCsv(text: string) {
  return parseCsv(text).map((r) => ({
    page: pick(r, ['page', 'page_path', 'landing_page', 'url']) || 'not stated',
    sessions: Number(pick(r, ['sessions', 'users', 'active_users']).replace(/,/g, '')) || 0,
    conversions: Number(pick(r, ['conversions', 'key_events', 'goals']).replace(/,/g, '')) || 0,
    source: pick(r, ['source', 'session_source', 'channel']) || 'not stated',
  })).filter((r) => r.page !== 'not stated' || r.sessions > 0);
}

/* 6. Telegram, Reddit and classified intake */
export function communityIntake(input: { source: string; channel: string; allowlist: string[]; text: string }) {
  const t = input.text.toLowerCase();
  const seller = /(selling|discount|promo|buy now|our product|we offer)/.test(t);
  const buyer = /(looking for|need|recommend|alternative|switch|unhappy|frustrat|help me find|who can)/.test(t);
  const allowed = input.allowlist.map((x) => x.toLowerCase()).includes(input.channel.toLowerCase());
  return { allowed, label: seller ? 'Seller post — not a lead' : buyer ? 'Possible buyer — check proof before contact' : 'Check first',
    note: !allowed ? 'Channel is not on your allowlist, so it stays in paste review only.'
      : buyer && !seller ? 'Added to alerts inbox for your review. No message is sent.'
      : 'Kept for review. No message is sent.' };
}
export const COMMUNITY_SETUP_CHECKLIST = ['Create your own Telegram bot', 'Save its secret only in secure setup',
  'List public channels you allow', 'Get Reddit app approval', 'Paste classified adverts where automation is restricted', 'Review alerts before any contact'];

/* 7. Email send verification flow */
export function mailboxHealth(input: { connected: boolean; lastTestOk: boolean; replySeen: boolean; optOutSeen: boolean }) {
  const checks = [input.connected, input.lastTestOk, input.replySeen, input.optOutSeen].filter(Boolean).length;
  return { checks, total: 4, ready: checks === 4,
    note: !input.connected ? 'Setup needed: reconnect your mailbox.'
      : checks === 4 ? 'Mailbox verified with your own-email test.'
      : 'Finish the own-email test: send to yourself, reply, then test opt-out.' };
}
export function ownEmailTestDraft(email: string) {
  return { to: email || 'your own email', subject: 'Lead Agent mailbox test',
    body: 'This is a test to your own email only. Reply to check reply detection. Opt out: reply STOP.',
    note: 'Approve this exact test before sending. It never goes to a lead.' };
}

/* 8. BestieConnect sync test harness */
export function bestieTestTask(leadName: string) {
  return { mode: 'test' as const, title: `TEST ONLY: follow up ${leadName || 'sample lead'}`,
    status: 'created-in-test', note: 'Mock test task. No real lead is sent and live sync is not claimed.' };
}
export function bestieStatusReturn(task: { mode: string; status: string }, returnedStatus: string) {
  const ok = task.mode === 'test' && ['done', 'in-progress', 'waiting'].includes(returnedStatus);
  return { ok, note: ok ? `Test contract passed: status returned as ${returnedStatus}. Live sync still needs BestieConnect connection.`
    : 'Test contract not passed. Check the returned status wording.' };
}

/* 9. Account deletion safety */
export const EXPORT_SECTIONS = ['profile', 'workspaces', 'leads', 'searches', 'drafts', 'applied', 'settings'] as const;
export function exportCompleteness(exported: string[]) {
  const missing = EXPORT_SECTIONS.filter((s) => !exported.includes(s));
  return { complete: missing.length === 0, missing,
    note: missing.length ? `Export is missing: ${missing.join(', ')}. Export again before deleting.` : 'Export covers every section.' };
}
export function deletionSafety(input: { exportedSections: string[]; typed: string; sharedOwned: number; deleteShared: boolean; signedIn: boolean }) {
  if (!input.signedIn) return 'Sign in first.';
  const exp = exportCompleteness(input.exportedSections); if (!exp.complete) return exp.note;
  if (input.typed !== 'DELETE') return 'Type DELETE to confirm.';
  if (input.sharedOwned > 0 && !input.deleteShared) return 'You own shared workspaces. Transfer them first, or tick delete shared workspaces too.';
  return '';
}

/* Re-click fixes */
export function rewriteHostIdempotent(text: string, fromHost: string, toHost: string) {
  if (!fromHost || !toHost || fromHost === toHost) return text;
  const esc = fromHost.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Host boundary: bestieconnect.com inside bestieconnect.com.ng must not match.
  return text.replace(new RegExp(`(?<![A-Za-z0-9.-])${esc}(?![A-Za-z0-9.-])`, 'g'), toHost)
    .replace(new RegExp(`(${toHost.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(\\.ng)+(?![A-Za-z0-9.-])`, 'g'),
      (m) => toHost.endsWith('.ng') ? toHost : m);
}
export function dedupeSavedReports<T extends { url: string; score: number | null; created_at: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((r) => { const key = `${r.url.toLowerCase()}|${r.score}|${r.created_at.slice(0, 10)}`;
    return seen.has(key) ? false : (seen.add(key), true); });
}
export interface ReportLike { checks?: { status: string }[]; score?: number | null }
export function reportStrength(report: ReportLike | null | undefined) {
  const checks = report?.checks ?? [];
  const readable = checks.filter((c) => c.status !== 'unknown').length;
  const passed = checks.filter((c) => c.status === 'pass').length;
  return { readable, passed, total: checks.length, score: report?.score ?? 0,
    value: readable * 1000 + passed * 10 + (report?.score ?? 0) };
}
const reportTime = (v: string) => { const t = Date.parse(v); return Number.isNaN(t) ? 0 : t; };
/** Strongest first. Reports for the current workspace website always
 *  come before reports for other websites, however readable those are:
 *  a full Lead Agent report must never outrank the BestieConnect one. */
export function sortSavedReports<T extends { report?: ReportLike | null; score: number | null; created_at: string }>(
  rows: T[], isCurrentWebsite?: (row: T) => boolean,
): T[] {
  return [...rows].sort((a, b) => {
    const pref = Number(Boolean(isCurrentWebsite?.(b))) - Number(Boolean(isCurrentWebsite?.(a)));
    if (pref) return pref;
    const diff = reportStrength(b.report).value - reportStrength(a.report).value;
    return diff || reportTime(b.created_at) - reportTime(a.created_at)
      || String(b.created_at).localeCompare(String(a.created_at));
  });
}
export function pickStrongestSavedReport<T extends { report?: ReportLike | null; score: number | null; created_at: string }>(
  rows: T[], isCurrentWebsite?: (row: T) => boolean,
): T | null {
  if (!rows.length) return null;
  const current = isCurrentWebsite ? rows.filter(isCurrentWebsite) : [];
  return sortSavedReports(current.length ? current : rows)[0] ?? null;
}
/** Priority keywords: strongest report first, then the saved workspace
 *  setup, so an empty report keyword list never falls back to a
 *  generic phrase. */
export function priorityKeywords(reportKeywords: string[] = [], setupKeywords: string[] = []): string[] {
  return strongKeywords([...reportKeywords, ...setupKeywords]).slice(0, 15);
}
export function isWeakerReport(next: ReportLike, strongest: ReportLike | null | undefined) {
  if (!strongest?.checks?.length) return false;
  const a = reportStrength(next); const b = reportStrength(strongest);
  return a.readable < b.readable || (a.readable === b.readable && a.passed < b.passed);
}
export function shouldSaveReport(input: { readableChecks: number; totalChecks: number; existingSameUrl: boolean; fromSavedSetupText: boolean; existingReadableChecks?: number }) {
  if ((input.existingReadableChecks ?? 0) > input.readableChecks) return { save: false, note: 'Strongest saved report kept. This check could read less, so it did not replace your saved report.' };
  if (input.existingSameUrl && input.fromSavedSetupText) return { save: false, note: 'Saved report kept. This check used your saved setup text, so no duplicate low report was saved.' };
  if (input.existingSameUrl && input.readableChecks <= 2 && input.totalChecks > 5) return { save: false, note: 'Saved report kept. This check could read too little to replace it.' };
  return { save: true, note: 'Report saved.' };
}
const WEAK_BIGRAM = /^(count|counts|towards|toward|daily|load|loads|busy|connect|connects|google|see|seeing|get|getting|make|making|help|helps|use|using|work|working|team|teams|your|our|with|for|the|and|how|what|when|more|less|better|easy|simple|one|place|real|early|before|after|every|each|all|any)$/;
export function strongKeywords(keywords: string[]): string[] {
  return [...new Set(keywords.map((k) => k.trim().toLowerCase()).filter((k) => {
    if (!k || k.length > 40 || /lead[- ]agent|pages\.dev|example\.com|https?:/.test(k)) return false;
    const words = k.split(/\s+/);
    if (words.length === 1) return !WEAK_BIGRAM.test(words[0]) && words[0].length >= 4;
    return words.filter((w) => !WEAK_BIGRAM.test(w)).length >= 2;
  }))];
}
export function plainDatesInText(text: string) {
  return text.replace(/\b(20\d\d)-(\d\d)-(\d\d)(?:T[0-9:.]+Z?)?\b/g, (_m, y, mo, d) => {
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return `${Number(d)} ${months[Number(mo) - 1] ?? mo} ${y}`;
  });
}
export function grantTimingLabel(deadlineText: string, today = new Date()) {
  const text = deadlineText || '';
  const opens = text.match(/opens?\s+(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:\s+(20\d\d))?/i);
  const closes = text.match(/closes?\s+(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(20\d\d)/i);
  const months: Record<string, number> = { jan:0,feb:1,mar:2,apr:3,may:4,jun:5,jul:6,aug:7,sep:8,oct:9,nov:10,dec:11 };
  if (opens) {
    const year = opens[3] ? Number(opens[3]) : (closes ? Number(closes[3]) : today.getUTCFullYear());
    const openDate = Date.UTC(year, months[opens[2].toLowerCase()], Number(opens[1]));
    const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    if (openDate > todayUtc) return `Opens soon — opens ${opens[1]} ${opens[2]} ${year}${closes ? `, closes ${closes[1]} ${closes[2]} ${closes[3]}` : ''}`;
  }
  return '';
}
export function plainSearchLabel(text: string) {
  const cleaned = String(text ?? '')
    .replace(/\(?\s*-?site:\S+\)?/gi, ' ')
    .replace(/["()]/g, ' ')
    .replace(/\bOR\b/g, 'or')
    .replace(/\busers\b/gi, 'people').replace(/\bcommunities\b/gi, 'groups')
    .replace(/\bpublic[- ]indexed( pages| posts)?\b/gi, 'public pages')
    .replace(/\bno logged-in (scraping|search|access)\b/gi, 'public pages only')
    .replace(/\b(server-side|scraping|scrape[sd]?|403|CORS)\b/gi, 'web search')
    .replace(/\s{2,}/g, ' ').trim();
  const out: string[] = [];
  for (const w of cleaned.split(/\s+/).filter(Boolean)) {
    const stem = w.toLowerCase().replace(/[^a-z]/g, '').replace(/s$/, '');
    const prev = out[out.length - 1]?.toLowerCase().replace(/[^a-z]/g, '').replace(/s$/, '');
    if (stem.length > 2 && stem === prev) continue;
    out.push(w);
  }
  const joined = out.join(' ');
  return joined ? joined[0].toUpperCase() + joined.slice(1) : '';
}
export function plainGroupLabel(group: string) {
  const known: Record<string, string> = {
    Users: 'People asking', Communities: 'Groups', Customers: 'Customers',
    Partners: 'Partners', Grants: 'Grants', Investors: 'Investors',
    Scholarships: 'Scholarships', Campus: 'Campus',
    'Competitor reviews': 'Competitor reviews', 'Grant-givers': 'Grant givers',
    'Bids & Tenders': 'Bids and tenders', 'Universities & Schools': 'Universities and schools',
    'Student research': 'Student research', 'University boards': 'University boards',
    'Embassy grants': 'Embassy grants', 'Data market': 'Data market',
    Partnerships: 'Partnerships', Launch: 'Launch',
  };
  return known[group] ?? plainSearchLabel(group);
}
export function removeSocialQueueItem<T>(items: T[], index: number): T[] {
  return items.filter((_, i) => i !== index);
}
export function sameEntityStory(aTitle: string, bTitle: string) {
  const entity = (t: string) => [...new Set((t.match(/\b[A-Z][A-Za-z0-9.]{2,}\b/g) ?? []).map((x) => x.toLowerCase()))];
  const shared = entity(aTitle).filter((x) => entity(bTitle).includes(x));
  const words = (t: string) => new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 3));
  const wa = words(aTitle); const wb = words(bTitle);
  const inter = [...wa].filter((w) => wb.has(w)).length;
  return shared.length > 0 && inter >= 2;
}
