/** Deepening the remaining partials + preparing the setup items.
 *  Everything here works without secrets: setup wizards with checklists,
 *  public DNS checks, paste-imports for blocked sources (never scraped),
 *  SEO period comparison, monitoring due-lists, consent receipts.
 *  Secret VALUES are never collected — only secret names, as placeholders. */
import { parseCsv, type SeoOpportunity } from './partials';

/* ---------- Setup wizards for every setup item ---------- */
export type SetupFieldKind = 'domain' | 'email' | 'url' | 'channel' | 'price' | 'text' | 'none';
export interface SetupWizard {
  id: string; title: string; why: string; officialUrl: string; officialLabel: string;
  steps: string[]; secretNames: string[]; fieldLabel: string; fieldPlaceholder: string; fieldKind: SetupFieldKind;
}
export const SETUP_WIZARDS: SetupWizard[] = [
  {
    id: 'reddit-craigslist-telegram', title: 'Reddit, Craigslist and Telegram public channels',
    why: 'Search these places directly instead of only public indexed pages.',
    officialUrl: 'https://www.reddit.com/prefs/apps', officialLabel: 'Reddit app page',
    steps: ['Create a Reddit app and ask Reddit for approval (they review each app)', 'Craigslist blocks automation — use the paste-import below for listings you open yourself; never scrape it', 'For Telegram, create a bot with BotFather and add only public channels you may read', 'Save the secret names below in advanced setup — never paste secret values in chat', 'Run one test search and check the results are public posts only'],
    secretNames: ['REDDIT_CLIENT_ID', 'REDDIT_CLIENT_SECRET', 'TELEGRAM_BOT_TOKEN'],
    fieldLabel: 'Public Telegram channel (optional)', fieldPlaceholder: '@channelname', fieldKind: 'channel',
  },
  {
    id: 'reviews-places', title: 'Product Hunt, Google Places and Yelp reviews',
    why: 'Unhappy reviewers are potential switchers; these feeds need their own accounts.',
    officialUrl: 'https://www.producthunt.com/v2/oauth/applications', officialLabel: 'Product Hunt developer page',
    steps: ['Create a Product Hunt developer app (free, approval by Product Hunt)', 'Google Places needs a Google Cloud project with billing enabled by you', 'Yelp Fusion needs a Yelp developer account and key', 'Save the secret names below in advanced setup', 'Meanwhile: App Store and WordPress.org reviews already work above, and review paste-import below finds unhappy reviews from text you copy'],
    secretNames: ['PRODUCT_HUNT_TOKEN', 'GOOGLE_PLACES_API_KEY', 'YELP_API_KEY'],
    fieldLabel: 'Competitor name to watch (optional)', fieldPlaceholder: 'e.g. a rival product', fieldKind: 'text',
  },
  {
    id: 'email-send', title: 'Send from your connected email (Spacemail / Gmail / Outlook)',
    why: 'Send approved messages from your own mailbox so replies come to you.',
    officialUrl: 'https://www.spaceship.com/en-GB/knowledgebase/connect-spacemail-to-email-client/', officialLabel: 'Official Spacemail settings',
    steps: ['Spacemail: IMAP/SMTP access is on by default — confirm in Spacemail Manager (mailbox menu, IMAP/POP3/SMTP) or webmail Settings. Sending server mail.spacemail.com port 465 SSL; username is your full Spacemail address', 'Save the secret names below in advanced setup — never share your password in chat', 'Check your domain email records with the DNS checker below (SPF, DKIM, DMARC)', 'Set your own daily send cap in Connected accounts — Lead Agent never presets it', 'Approve one message and send a test to yourself first'],
    secretNames: ['SMTP_USER', 'SMTP_PASS'],
    fieldLabel: 'Your sending email address', fieldPlaceholder: 'you@yourdomain.com', fieldKind: 'email',
  },
  {
    id: 'reply-detection', title: 'Reply detection',
    why: 'Replies move leads to Replied automatically, so nobody is chased twice.',
    officialUrl: 'https://www.spaceship.com/en-GB/knowledgebase/connect-spacemail-to-email-client/', officialLabel: 'Official Spacemail settings',
    steps: ['Finish the connected-email setup above first (same Spacemail mailbox; receiving server mail.spacemail.com port 993 SSL)', 'Save the mailbox secret names below in advanced setup', 'Lead Agent then checks only replies to messages you approved and sent', 'Unsubscribe or stop replies go straight to do-not-contact', 'Meanwhile: paste a reply into the reply checker below to classify it today'],
    secretNames: ['SMTP_USER', 'SMTP_PASS'],
    fieldLabel: 'Mailbox to watch for replies', fieldPlaceholder: 'you@yourdomain.com', fieldKind: 'email',
  },
  {
    id: 'telegram-finder', title: 'Telegram Lead Finder with alerts',
    why: 'Watch public channels you choose and get alerted on buying-intent posts.',
    officialUrl: 'https://t.me/BotFather', officialLabel: 'BotFather on Telegram',
    steps: ['Create a bot with BotFather and keep its token private', 'Add the bot to public channels you may read — private groups are never scraped', 'Save the secret names below in advanced setup', 'List your public channels and buying-intent words', 'Test with one channel, then turn alerts on'],
    secretNames: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_WEBHOOK_SECRET', 'TELEGRAM_ALLOWED_CHAT_IDS'],
    fieldLabel: 'First public channel to watch', fieldPlaceholder: '@channelname', fieldKind: 'channel',
  },
  {
    id: 'bestieconnect', title: 'BestieConnect team and task sync',
    why: 'Leads and campaigns become team tasks; wellbeing stays aggregate-only.',
    officialUrl: '/bestieconnect', officialLabel: 'Open BestieConnect linking',
    steps: ['Approve the BestieConnect Phase 0 privacy fixes first', 'Confirm the live BestieConnect address and which database is the real one', 'Build tasks and the tasks API inside BestieConnect, preserving its existing features', 'Link your company and choose permission scopes on the BestieConnect page', 'Save the secret names below in advanced setup, then sync one test lead'],
    secretNames: ['BESTIECONNECT_API_URL', 'BESTIECONNECT_API_KEY', 'BESTIECONNECT_WEBHOOK_SECRET'],
    fieldLabel: 'BestieConnect live address', fieldPlaceholder: 'https://your-bestieconnect-site.example', fieldKind: 'url',
  },
  {
    id: 'billing', title: 'Billing and paid plans',
    why: 'Charge for Lead Agent when you are ready — you set every price.',
    officialUrl: '/pricing', officialLabel: 'Open pricing page',
    steps: ['Decide your own plan names and prices — nothing is preset for you', 'Create a payment account (for example Paystack, Flutterwave or Stripe) in your own name', 'Create checkout links there and paste a link below to check it is a safe https link', 'Save the secret names below in advanced setup', 'Test with one small real payment to yourself before inviting paying users'],
    secretNames: ['PAYMENT_PROVIDER_SECRET_KEY', 'PAYMENT_WEBHOOK_SECRET'],
    fieldLabel: 'Checkout link to check (https)', fieldPlaceholder: 'https://pay.example.com/checkout/…', fieldKind: 'url',
  },
  {
    id: 'domain', title: 'Your own domain',
    why: 'Your product on your own name, with email records that help deliverability.',
    officialUrl: 'https://dash.cloudflare.com', officialLabel: 'Cloudflare dashboard',
    steps: ['Buy the domain in your own account', 'Point the domain at Lead Agent (the DNS checker below shows what the world sees)', 'Add email records: SPF, DKIM and DMARC for your sending mailbox', 'Update the site address and sign-in redirect addresses to the new domain', 'Check the site and a test sign-in on phone and desktop'],
    secretNames: [],
    fieldLabel: 'Domain you bought or plan to buy', fieldPlaceholder: 'yourdomain.com', fieldKind: 'domain',
  },
  {
    id: 'social-approvals', title: 'Social accounts (LinkedIn, X, Facebook, Instagram, TikTok, YouTube)',
    why: 'Post approved drafts to your own accounts. Until each platform approves your app, drafts stay copy-and-post yourself — nothing auto-posts.',
    officialUrl: '/integrations', officialLabel: 'Open Connected accounts',
    steps: ['Pick one platform first — start where your customers already are', 'Create a developer app in your own account on that platform and ask for posting approval (each platform reviews separately)', 'Save the secret names below in advanced setup — never paste tokens in chat', 'Approve one draft in Lead Agent, post it, and check it appears on the platform', 'Repeat per platform only when the first one works'],
    secretNames: ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET', 'X_API_KEY', 'X_API_SECRET', 'META_APP_ID', 'META_APP_SECRET', 'TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET', 'YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET'],
    fieldLabel: 'First platform to connect', fieldPlaceholder: 'e.g. LinkedIn', fieldKind: 'text',
  },
  {
    id: 'security-test', title: 'Second-email security test (before inviting anyone)',
    why: 'Prove another person cannot see your workspace, leads or messages. Do this before any invite.',
    officialUrl: '/signup', officialLabel: 'Open sign-up page',
    steps: ['Sign up with a second email you control (a different inbox from your main account)', 'Confirm the second account sees no workspace of yours and is asked to create its own', 'Create a test workspace there and confirm your real leads and messages are not visible', 'Log back in with your main email and confirm your previous workspaces load first, with no duplicates', 'Only then invite real people, one at a time'],
    secretNames: [],
    fieldLabel: 'Second email used for the test (optional)', fieldPlaceholder: 'you+test@example.com', fieldKind: 'email',
  },
];


export function validateSetupField(kind: SetupFieldKind, value: string): { ok: boolean; note: string } {
  const v = value.trim();
  if (kind === 'none' || !v) return { ok: true, note: v ? '' : 'Optional — you can fill this when ready.' };
  if (kind === 'domain') {
    const ok = /^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/i.test(v.replace(/^https?:\/\//, '').replace(/\/.*$/, ''));
    return { ok, note: ok ? 'Looks like a valid domain.' : 'Enter a domain like yourdomain.com (no spaces).' };
  }
  if (kind === 'email') {
    const ok = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);
    return { ok, note: ok ? 'Looks like a valid email address.' : 'Enter a full email address.' };
  }
  if (kind === 'url') {
    const ok = /^https:\/\/[^\s]+\.[^\s]+/.test(v);
    return { ok, note: ok ? 'Safe https link.' : 'Use a full https:// link.' };
  }
  if (kind === 'channel') {
    const ok = /^@?[a-zA-Z][a-zA-Z0-9_]{4,31}$/.test(v);
    return { ok, note: ok ? 'Looks like a public channel name.' : 'Channel names look like @channelname (5+ letters).' };
  }
  if (kind === 'price') {
    const ok = Number(v) > 0;
    return { ok, note: ok ? 'Your price, your choice.' : 'Enter a price above zero — you set it.' };
  }
  return { ok: true, note: '' };
}

export function wizardProgress(doneSteps: boolean[], total: number): { pct: number; note: string } {
  const done = doneSteps.filter(Boolean).length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  return { pct, note: pct === 100 ? 'Checklist complete — run the test step, then it is live.' : `${done} of ${total} steps ticked.` };
}

/** Config snippet with secret NAMES only — values are placeholders by design. */
export function setupConfigSnippet(w: SetupWizard, fieldValue = ''): string {
  const lines = [`# ${w.title}`, '# Save these in advanced setup. Never paste secret values in chat.'];
  if (fieldValue.trim()) lines.push(`# Your note: ${fieldValue.trim()}`);
  for (const name of w.secretNames) lines.push(`${name}=paste-your-own-value-in-advanced-setup`);
  if (!w.secretNames.length) lines.push('# No secrets needed for this one.');
  return lines.join('\n');
}
export function setupChecklistText(w: SetupWizard, doneSteps: boolean[]): string {
  return [`${w.title}`, w.why, '', ...w.steps.map((s, i) => `${doneSteps[i] ? '[x]' : '[ ]'} ${s}`),
    '', w.secretNames.length ? `Secret names to save in advanced setup: ${w.secretNames.join(', ')}` : 'No secrets needed.'].join('\n');
}

/* ---------- Public DNS checks (domain + email records), no key needed ---------- */
export function dohUrl(name: string, type: string): string {
  return `https://dns.google/resolve?name=${encodeURIComponent(name.trim())}&type=${encodeURIComponent(type)}`;
}
export interface DnsRecord { name: string; type: number; data: string }
export function parseDoh(json: unknown): DnsRecord[] {
  const ans = (json as { Answer?: unknown[] })?.Answer;
  if (!Array.isArray(ans)) return [];
  return ans.map((a) => {
    const r = a as Record<string, unknown>;
    return { name: String(r.name ?? ''), type: Number(r.type ?? 0), data: String(r.data ?? '').replace(/^"|"$/g, '') };
  }).filter((r) => r.data);
}
export interface DnsCheck { label: string; name: string; type: string; hint: string }
export function domainDnsChecks(domain: string, dkimSelector = ''): DnsCheck[] {
  const d = domain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!d) return [];
  const checks: DnsCheck[] = [
    { label: 'Website address (A)', name: d, type: 'A', hint: 'Points your domain at a server' },
    { label: 'www address (CNAME)', name: `www.${d}`, type: 'CNAME', hint: 'www version of your site' },
    { label: 'Email sender record (SPF)', name: d, type: 'TXT', hint: 'Look for v=spf1 — says who may send email for you' },
    { label: 'Email policy (DMARC)', name: `_dmarc.${d}`, type: 'TXT', hint: 'Look for v=DMARC1 — protects your domain from spoofing' },
    { label: 'Mail servers (MX)', name: d, type: 'MX', hint: 'Where email to your domain is delivered' },
  ];
  if (dkimSelector.trim()) {
    checks.push({ label: 'Email signature (DKIM)', name: `${dkimSelector.trim()}._domainkey.${d}`, type: 'TXT', hint: 'Look for v=DKIM1 — signs your outgoing email' });
  }
  return checks;
}
export function summariseDns(check: DnsCheck, records: DnsRecord[]): string {
  if (!records.length) return `${check.label}: nothing found yet. ${check.hint}.`;
  const joined = records.map((r) => r.data).join(' · ');
  if (check.label.includes('SPF')) return /v=spf1/i.test(joined) ? `SPF found: ${joined}` : `TXT records found but no SPF (v=spf1) yet: ${joined}`;
  if (check.label.includes('DMARC')) return /v=DMARC1/i.test(joined) ? `DMARC found: ${joined}` : `No DMARC policy found yet: ${joined}`;
  if (check.label.includes('DKIM')) return /v=DKIM1|p=/i.test(joined) ? `DKIM found for this selector.` : `No DKIM record for this selector yet.`;
  return `${check.label}: ${joined}`;
}

/* ---------- Paste-imports for blocked sources (user opens, user pastes) ---------- */
export interface ManualListing { title: string; urls: string[]; price: string | null; contactInText: string | null; summary: string; source: string }
export function parseManualListing(text: string, source: string): ManualListing | null {
  const clean = text.trim();
  if (clean.length < 10) return null;
  const lines = clean.split('\n').map((l) => l.trim()).filter(Boolean);
  const title = (lines[0] ?? '').slice(0, 140);
  const urls = [...new Set(clean.match(/https?:\/\/[^\s)]+/g) ?? [])].slice(0, 5);
  const price = clean.match(/(\$|₦|NGN|USD|£|€)\s?[\d,]+(?:\.\d{2})?(?:\s?\/\s?(?:hr|hour|month|mo))?/i)?.[0] ?? null;
  const contactInText = clean.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? null;
  const summary = lines.slice(1, 4).join(' ').slice(0, 300);
  return { title, urls, price, contactInText, summary, source };
}

export interface ReplyCheck { from: string | null; subject: string | null; mood: 'interested' | 'question' | 'not-interested' | 'unsubscribe' | 'unclear'; suggestedStage: string; note: string }
export function parseReplyPaste(text: string): ReplyCheck {
  const from = text.match(/^From:\s*(.+)$/im)?.[1]?.trim() ?? text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] ?? null;
  const subject = text.match(/^Subject:\s*(.+)$/im)?.[1]?.trim() ?? null;
  const t = text.toLowerCase();
  if (/unsubscribe|remove me|stop emailing|do not contact|opt.?out/.test(t)) {
    return { from, subject, mood: 'unsubscribe', suggestedStage: 'Do not contact', note: 'They asked to stop. Add them to do-not-contact and do not reply with a pitch.' };
  }
  if (/not interested|no thanks|no thank you|not for us|already have|pass on this/.test(t)) {
    return { from, subject, mood: 'not-interested', suggestedStage: 'Not interested', note: 'A clear no. Mark Not interested and move on politely.' };
  }
  if (/interested|tell me more|send (me )?(details|info|pricing)|book|call|demo|let'?s talk|sounds good/.test(t)) {
    return { from, subject, mood: 'interested', suggestedStage: 'Interested', note: 'Warm reply. Answer their exact point and offer one clear next step.' };
  }
  if (/\?|how much|what (is|does)|when|where|pricing|price|cost/.test(t)) {
    return { from, subject, mood: 'question', suggestedStage: 'Replied', note: 'They asked something. Answer plainly, then one next step.' };
  }
  return { from, subject, mood: 'unclear', suggestedStage: 'Replied', note: 'Read it yourself before deciding — Lead Agent will not guess the mood.' };
}


function isCsvHeader(text: string, allowed: string[]): boolean {
  const first = text.split('\n')[0] ?? '';
  if (!first.includes(',')) return false;
  const tokens = first.split(',').map((t) => t.trim().toLowerCase());
  return tokens.filter((t) => allowed.includes(t)).length >= 2;
}

export interface ImportedReview { rating: number | null; text: string; themes: string[] }
const REVIEW_THEMES: [string, RegExp][] = [
  ['price', /expensive|price|cost|charged|billing/i],
  ['support', /support|no reply|ignored|help desk|ticket/i],
  ['bugs', /bug|crash|broken|error|not working|slow/i],
  ['missing feature', /missing|wish|no way to|can'?t|cannot/i],
  ['switching', /switch|moved to|alternative|leaving|cancel/i],
];
export function parseReviewImport(text: string): { reviews: ImportedReview[]; unhappy: ImportedReview[]; note: string } {
  const rows = isCsvHeader(text, ['rating', 'stars', 'score', 'review', 'comment', 'text', 'title']) ? parseCsv(text) : [];
  let reviews: ImportedReview[] = [];
  if (rows.length) {
    reviews = rows.map((r) => {
      const ratingRaw = r.rating ?? r.stars ?? r.score ?? '';
      const rating = Number(String(ratingRaw).replace(/[^0-9.]/g, '')) || null;
      const body = r.review ?? r.text ?? r.comment ?? r.title ?? Object.values(r).join(' ');
      return { rating, text: body.slice(0, 300), themes: REVIEW_THEMES.filter(([, re]) => re.test(body)).map(([n]) => n) };
    }).filter((r) => r.text.trim());
  } else {
    reviews = text.split(/\n{2,}/).map((block) => block.trim()).filter((b) => b.length > 15).map((block) => {
      const rating = Number(block.match(/([1-5])\s*(?:\/\s*5|stars?)/i)?.[1] ?? '') || null;
      return { rating, text: block.replace(/\s+/g, ' ').slice(0, 300), themes: REVIEW_THEMES.filter(([, re]) => re.test(block)).map(([n]) => n) };
    });
  }
  const unhappy = reviews.filter((r) => (r.rating !== null && r.rating <= 3) || r.themes.includes('switching'));
  return {
    reviews, unhappy,
    note: reviews.length
      ? `${reviews.length} review(s) read, ${unhappy.length} unhappy or switching — those writers are potential switchers. Approach with help, not a hard pitch.`
      : 'Paste reviews (one per paragraph) or a CSV with rating and review columns.',
  };
}

export function extractDeadline(text: string): string | null {
  const iso = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/)?.[0];
  if (iso) return iso;
  const named = text.match(/\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(20\d{2})\b/i);
  if (named) {
    const months: Record<string, string> = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
    return `${named[3]}-${months[named[2].toLowerCase()]}-${named[1].padStart(2, '0')}`;
  }
  return null;
}
export interface PortalImportHit { name: string; url: string; deadline: string | null }
export function parsePortalImport(text: string): PortalImportHit[] {
  const rows = isCsvHeader(text, ['name', 'title', 'program', 'opportunity', 'url', 'link', 'deadline', 'closes']) ? parseCsv(text) : [];
  const hits: PortalImportHit[] = [];
  if (rows.length) {
    for (const r of rows) {
      const name = r.name ?? r.title ?? r.program ?? r.opportunity ?? '';
      if (!name) continue;
      hits.push({ name, url: r.url ?? r.link ?? '', deadline: extractDeadline(r.deadline ?? r.closes ?? '') });
    }
  } else {
    for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
      const url = line.match(/https?:\/\/[^\s)]+/)?.[0] ?? '';
      const name = line.replace(url, '').replace(/\|[^|]*$/, '').replace(/[|·–-]\s*$/, '').trim().slice(0, 140);
      if (name.length > 3) hits.push({ name, url, deadline: extractDeadline(line) });
    }
  }
  const seen = new Set<string>();
  return hits.filter((h) => { const k = h.name.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 50);
}

/* ---------- SEO: compare two periods + exportable action plan ---------- */
export interface SeoChange { term: string; clicksNow: number; clicksBefore: number; changePct: number | null; note: string }
function seoTermMap(rows: Record<string, string>[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) {
    const term = (r.query ?? r.keyword ?? r.page ?? r.url ?? '').trim().toLowerCase();
    if (!term) continue;
    const clicks = Number(String(r.clicks ?? r.traffic ?? '0').replace(/[^0-9.]/g, '')) || 0;
    m.set(term, (m.get(term) ?? 0) + clicks);
  }
  return m;
}
export function seoCompare(current: Record<string, string>[], previous: Record<string, string>[], limit = 15): SeoChange[] {
  const now = seoTermMap(current), before = seoTermMap(previous);
  const terms = new Set([...now.keys(), ...before.keys()]);
  return [...terms].map((term) => {
    const clicksNow = now.get(term) ?? 0, clicksBefore = before.get(term) ?? 0;
    const changePct = clicksBefore > 0 ? Math.round(((clicksNow - clicksBefore) / clicksBefore) * 100) : null;
    const note = clicksBefore === 0 && clicksNow > 0 ? 'New traffic — protect and expand this page'
      : clicksNow === 0 && clicksBefore > 0 ? 'Traffic lost — check the page still exists and answers the query'
      : changePct !== null && changePct <= -30 ? 'Falling fast — refresh the page, title and internal links'
      : changePct !== null && changePct >= 30 ? 'Growing — add FAQ and related pages while it is hot'
      : 'Steady';
    return { term, clicksNow, clicksBefore, changePct, note };
  }).sort((a, b) => Math.abs(b.clicksNow - b.clicksBefore) - Math.abs(a.clicksNow - a.clicksBefore)).slice(0, limit);
}
export function seoActionPlanCsv(opps: SeoOpportunity[]): string {
  const esc = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
  return ['term,impressions,clicks,ctr_pct,position,action',
    ...opps.map((o) => [esc(o.term), o.impressions, o.clicks, o.ctrPct, o.position ?? '', esc(o.action)].join(','))].join('\n');
}

/* ---------- Monitoring: due list + alert inbox helpers ---------- */
export function dueForRecheck(lastCheckedISO: string | null, everyDays: number, todayISO: string): boolean {
  if (!lastCheckedISO) return true;
  const last = Date.parse(lastCheckedISO.slice(0, 10)), today = Date.parse(todayISO.slice(0, 10));
  if (Number.isNaN(last) || Number.isNaN(today)) return true;
  return today - last >= Math.max(1, everyDays) * 86_400_000;
}
export interface AlertItem { id: string; at: string; text: string; read: boolean }
export function mergeAlerts(existing: AlertItem[], fresh: string[], atISO: string, cap = 50): AlertItem[] {
  const known = new Set(existing.map((a) => a.text));
  const added = fresh.filter((t) => t && !known.has(t)).map((t, i) => ({ id: `${atISO}-${i}-${t.slice(0, 24)}`, at: atISO, text: t, read: false }));
  return [...added, ...existing].slice(0, cap);
}

/* ---------- Anonymised learning: payload guard + consent receipt ---------- */
const FORBIDDEN_KEYS = /email|name|lead|workspace|user|phone|address|company|url|id$/i;
export function anonPayloadGuard(payload: Record<string, unknown> | null): { ok: boolean; note: string } {
  if (!payload) return { ok: false, note: 'Nothing to share yet.' };
  const bad = Object.keys(payload).filter((k) => FORBIDDEN_KEYS.test(k));
  if (bad.length) return { ok: false, note: `Blocked: these fields could identify someone (${bad.join(', ')}). Only percentages may leave.` };
  const nonNumber = Object.entries(payload).filter(([, v]) => typeof v !== 'number');
  if (nonNumber.length) return { ok: false, note: 'Blocked: only plain percentage numbers may leave.' };
  return { ok: true, note: 'Safe: percentages only, no names, leads or workspace details.' };
}
export function consentReceipt(optedIn: boolean, atISO: string): string {
  return optedIn
    ? `Anonymised learning turned ON at ${atISO}. Only aggregate percentages, held back under 5 workspaces. Turn it off any time in Setup and extras; turning off stops future sharing.`
    : `Anonymised learning turned OFF at ${atISO}. Your feedback stays in your own workspace.`;
}

/* ---------- Social routes pack + YouTube RSS ---------- */
export function socialRoutePack(topic: string): { name: string; query: string; angle: string }[] {
  const t = topic.trim() || 'looking for help';
  return [
    { name: 'YouTube', query: `site:youtube.com ${t} alternative OR review OR "looking for"`, angle: 'Creators reviewing rivals — approach with a specific, honest message' },
    { name: 'Quora', query: `site:quora.com ${t} recommend OR alternative`, angle: 'Answer the question helpfully first; pitch second' },
    { name: 'Indie Hackers', query: `site:indiehackers.com ${t}`, angle: 'Founders sharing milestones and struggles' },
    { name: 'Discord', query: `site:discord.com/servers ${t}`, angle: 'Public server listings only — join and be useful, never scrape' },
    { name: 'OLX / Locanto', query: `(site:olx.com OR site:locanto.com) ${t}`, angle: 'Public classifieds — sellers and buyers stating intent' },
  ];
}
export function extractChannelId(text: string): string | null {
  return text.match(/\b(UC[\w-]{20,})\b/)?.[1] ?? null;
}
export function parseYoutubeRss(xml: string, limit = 10): { title: string; url: string; published: string }[] {
  const entries = xml.split('<entry>').slice(1, limit + 1);
  return entries.map((e) => ({
    title: (e.match(/<title>([^<]*)<\/title>/)?.[1] ?? '').trim(),
    url: e.match(/<link[^>]+href="([^"]+)"/)?.[1] ?? '',
    published: (e.match(/<published>([^<]*)<\/published>/)?.[1] ?? '').slice(0, 10),
  })).filter((v) => v.title);
}

/* ---------- MCP client configs (copy-paste, placeholder key only) ---------- */
export function mcpClientConfigs(serverPath = 'mcp-server/server.mjs'): { client: string; config: string }[] {
  const base = { command: 'node', args: [serverPath], env: { LEAD_AGENT_API_KEY: 'paste-your-own-key-here' } };
  return [
    { client: 'Claude Desktop', config: JSON.stringify({ mcpServers: { 'lead-agent': base } }, null, 2) },
    { client: 'Cursor', config: JSON.stringify({ mcpServers: { 'lead-agent': base } }, null, 2) },
    { client: 'VS Code', config: JSON.stringify({ servers: { 'lead-agent': { type: 'stdio', ...base } } }, null, 2) },
  ];
}

/* ---------- Data deletion plan (honest, step by step) ---------- */
export function localPurgeKeys(workspaceId: string): string[] {
  return [
    `lead-agent:snapshots:${workspaceId}`, `lead-agent:watchlist:${workspaceId}`,
    `lead-agent:search-budget:${workspaceId}`, `lead-agent:approved-weights:${workspaceId}`,
    `lead-agent-visibility-${workspaceId}`, `lead-agent:setup-wizards:${workspaceId}`,
    `lead-agent:alerts:${workspaceId}`,
  ];
}
export function accountDeletionPlan(workspaceName: string): string[] {
  return [
    `Export ${workspaceName} data first (button above) and keep the file somewhere safe`,
    'Delete workspace leads and saved searches (type DELETE above)',
    'Clear this browser\u2019s Lead Agent data for the workspace (button below)',
    'Repeat for every workspace you own; workspaces you only belong to are left by removing your membership',
    'Full account deletion needs support confirmation with your account email, so nobody can delete your account by accident or impersonation',
    'After confirmation, sign-in is removed and remaining workspace data is deleted; anonymised percentages already shared cannot be pulled back because they identify nobody',
  ];
}
