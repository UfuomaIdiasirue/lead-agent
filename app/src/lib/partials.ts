/** The 15 PDF partials, built as deep as public sources allow — no secrets,
 *  no accounts, no scraping blocked sites, nothing invented. Where a live
 *  public API exists we call it; where it does not, we build the official
 *  search route and label it honestly. Approve-first everywhere. */

/* ---------- 1. Directory connectors: YC, universities, charities ---------- */
export const ycCompaniesUrl = () => 'https://yc-oss.github.io/api/companies/all.json';
export interface DirectoryHit { name: string; detail: string; url: string }
export function parseYcCompanies(json: unknown, query: string, limit = 10): DirectoryHit[] {
  const rows = Array.isArray(json) ? json : [];
  const q = query.trim().toLowerCase();
  return rows
    .filter((r) => {
      const c = r as Record<string, unknown>;
      if (!q) return true;
      return [c.name, c.one_liner, c.industry, ...(Array.isArray(c.tags) ? c.tags : [])]
        .join(' ').toLowerCase().includes(q);
    })
    .slice(0, limit)
    .map((r) => {
      const c = r as Record<string, unknown>;
      return {
        name: String(c.name ?? ''),
        detail: [c.batch, c.one_liner, c.industry].filter(Boolean).join(' · '),
        url: String(c.website ?? c.url ?? 'https://www.ycombinator.com/companies'),
      };
    })
    .filter((h) => h.name);
}
export function universitiesUrl(country: string, name = ''): string {
  const p = new URLSearchParams();
  if (country.trim()) p.set('country', country.trim());
  if (name.trim()) p.set('name', name.trim());
  return `https://universities.hipolabs.com/search?${p.toString()}`;
}
export function parseUniversities(json: unknown, limit = 10): DirectoryHit[] {
  const rows = Array.isArray(json) ? json : [];
  return rows.slice(0, limit).map((r) => {
    const u = r as Record<string, unknown>;
    const web = Array.isArray(u.web_pages) ? String(u.web_pages[0] ?? '') : '';
    return { name: String(u.name ?? ''), detail: [u.country, u['state-province']].filter(Boolean).join(' · '), url: web };
  }).filter((h) => h.name);
}
export function nonprofitsUrl(query: string): string {
  return `https://projects.propublica.org/nonprofits/api/v2/search.json?q=${encodeURIComponent(query.trim())}`;
}
export function parseNonprofits(json: unknown, limit = 10): DirectoryHit[] {
  const rows = (json as { organizations?: unknown[] })?.organizations;
  if (!Array.isArray(rows)) return [];
  return rows.slice(0, limit).map((r) => {
    const o = r as Record<string, unknown>;
    return {
      name: String(o.name ?? ''),
      detail: [o.city, o.state, o.ntee_code ? `NTEE ${o.ntee_code}` : ''].filter(Boolean).join(' · '),
      url: o.ein ? `https://projects.propublica.org/nonprofits/organizations/${o.ein}` : '',
    };
  }).filter((h) => h.name);
}

/* ---------- 2. Competitor widget / tech detection on a public page ---------- */
export const WIDGET_SIGNATURES: { name: string; category: string; patterns: string[] }[] = [
  { name: 'Intercom', category: 'Support chat', patterns: ['widget.intercom.io', 'intercomSettings'] },
  { name: 'Crisp', category: 'Support chat', patterns: ['client.crisp.chat', '$crisp'] },
  { name: 'Drift', category: 'Support chat', patterns: ['js.driftt.com', 'drift.load'] },
  { name: 'Zendesk', category: 'Support chat', patterns: ['static.zdassets.com', 'zE('] },
  { name: 'Freshdesk / Freshchat', category: 'Support chat', patterns: ['wchat.freshchat.com', 'freshworks'] },
  { name: 'Tawk.to', category: 'Support chat', patterns: ['embed.tawk.to'] },
  { name: 'HubSpot', category: 'CRM / marketing', patterns: ['js.hs-scripts.com', 'js.hubspot.com'] },
  { name: 'Salesforce', category: 'CRM', patterns: ['salesforce.com/embeddedservice', 'force.com'] },
  { name: 'Google Analytics', category: 'Analytics', patterns: ['googletagmanager.com/gtag', 'google-analytics.com'] },
  { name: 'Google Tag Manager', category: 'Analytics', patterns: ['googletagmanager.com/gtm.js'] },
  { name: 'Meta Pixel', category: 'Ads', patterns: ['connect.facebook.net', 'fbq('] },
  { name: 'Hotjar', category: 'Analytics', patterns: ['static.hotjar.com'] },
  { name: 'Segment', category: 'Analytics', patterns: ['cdn.segment.com'] },
  { name: 'Mixpanel', category: 'Analytics', patterns: ['cdn.mxpnl.com'] },
  { name: 'Stripe', category: 'Payments', patterns: ['js.stripe.com'] },
  { name: 'Paystack', category: 'Payments', patterns: ['js.paystack.co'] },
  { name: 'Flutterwave', category: 'Payments', patterns: ['checkout.flutterwave.com'] },
  { name: 'Shopify', category: 'Commerce', patterns: ['cdn.shopify.com', 'Shopify.theme'] },
  { name: 'WooCommerce', category: 'Commerce', patterns: ['woocommerce', 'wp-content/plugins/woocommerce'] },
  { name: 'WordPress', category: 'Website builder', patterns: ['wp-content/', 'wp-includes/'] },
  { name: 'Webflow', category: 'Website builder', patterns: ['assets.website-files.com', 'webflow'] },
  { name: 'Calendly', category: 'Booking', patterns: ['assets.calendly.com'] },
  { name: 'Typeform', category: 'Forms', patterns: ['embed.typeform.com'] },
  { name: 'Crisp / chat alternative', category: 'Support chat', patterns: ['chatwoot'] },
];
export interface WidgetHit { name: string; category: string; evidence: string }
export function detectWidgets(html: string): WidgetHit[] {
  const hits: WidgetHit[] = [];
  for (const sig of WIDGET_SIGNATURES) {
    const found = sig.patterns.find((p) => html.includes(p));
    if (found) hits.push({ name: sig.name, category: sig.category, evidence: found });
  }
  return hits;
}
/** Customer-logo / "trusted by" mentions stated on the page itself. */
export function customerMentions(html: string): string[] {
  const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const out: string[] = [];
  const re = /(trusted by|used by|loved by|customers include|powering teams at)\s+([^.!]{3,120})/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && out.length < 5) out.push(`${m[1]} ${m[2].trim()}`);
  return out;
}

/* ---------- 3. Opportunity portals: Grants.gov live + official routes ---------- */
export function grantsGovBody(keyword: string) {
  return { keyword: keyword.trim(), oppStatuses: 'forecasted|posted', rows: 10, sortBy: 'openDate|desc' };
}
export const GRANTS_GOV_URL = 'https://api.grants.gov/v1/api/search2';
export function parseGrantsGov(json: unknown, limit = 10): DirectoryHit[] {
  const rows = (json as { data?: { oppHits?: unknown[] } })?.data?.oppHits;
  if (!Array.isArray(rows)) return [];
  return rows.slice(0, limit).map((r) => {
    const o = r as Record<string, unknown>;
    return {
      name: String(o.title ?? ''),
      detail: [o.agency, o.oppStatus, o.closeDate ? `closes ${o.closeDate}` : ''].filter(Boolean).join(' · '),
      url: o.id ? `https://www.grants.gov/search-results-detail/${o.id}` : 'https://www.grants.gov',
    };
  }).filter((h) => h.name);
}
export interface PortalRoute { name: string; kind: string; note: string; searchUrl: (q: string) => string }
export const PORTAL_ROUTES: PortalRoute[] = [
  { name: 'F6S', kind: 'Accelerators / grants', note: 'No public API — official search page', searchUrl: (q) => `https://www.f6s.com/search?q=${encodeURIComponent(q)}` },
  { name: 'EU Funding & Tenders', kind: 'EU grants', note: 'Portal API needs registration — official search page', searchUrl: (q) => `https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-search?searchText=${encodeURIComponent(q)}` },
  { name: 'FundsforNGOs', kind: 'NGO grants', note: 'Official search page', searchUrl: (q) => `https://www.fundsforngos.org/?s=${encodeURIComponent(q)}` },
  { name: 'Devex', kind: 'Development funding', note: 'Official search page', searchUrl: (q) => `https://www.devex.com/search?q=${encodeURIComponent(q)}` },
  { name: 'VC4A', kind: 'African startups', note: 'Official search page', searchUrl: (q) => `https://vc4a.com/?s=${encodeURIComponent(q)}` },
  { name: 'Crunchbase', kind: 'Companies / funding', note: 'Paid API — public search page only', searchUrl: (q) => `https://www.crunchbase.com/textsearch?q=${encodeURIComponent(q)}` },
  { name: 'OpenVC', kind: 'Investors', note: 'Official directory', searchUrl: () => 'https://www.openvc.app' },
  { name: 'Wellfound', kind: 'Startups / hiring', note: 'Official search page', searchUrl: (q) => `https://wellfound.com/search?q=${encodeURIComponent(q)}` },
];

/* ---------- 4. Recurring grant-window inference (confirmed vs inferred) ---------- */
export interface GrantWindow { label: 'confirmed' | 'inferred' | 'unknown'; nextExpected: string | null; note: string }
export function inferGrantWindow(input: { deadlineText?: string; pastDeadlines?: string[]; todayISO: string }): GrantWindow {
  const text = (input.deadlineText ?? '').toLowerCase();
  const past = (input.pastDeadlines ?? []).map((d) => Date.parse(d)).filter((n) => !Number.isNaN(n)).sort((a, b) => a - b);
  const today = Date.parse(input.todayISO.slice(0, 10));
  if (/\brolling\b|\bopen now\b|\bno deadline\b/.test(text)) {
    return { label: 'confirmed', nextExpected: null, note: 'Listed as rolling/open — confirmed on the official page, still re-check before applying.' };
  }
  if (past.length >= 2) {
    const gaps = past.slice(1).map((d, i) => d - past[i]);
    const avgGap = gaps.reduce((a, b) => a + b, 0) / gaps.length;
    let next = past[past.length - 1] + avgGap;
    while (next < today) next += avgGap;
    return {
      label: 'inferred',
      nextExpected: new Date(next).toISOString().slice(0, 10),
      note: `Inferred from ${past.length} past cycles (about every ${Math.round(avgGap / 86_400_000)} days). Prediction only — not a confirmed date.`,
    };
  }
  if (past.length === 1) {
    return { label: 'inferred', nextExpected: null, note: 'Only one past cycle known — too little to infer the next window honestly.' };
  }
  return { label: 'unknown', nextExpected: null, note: 'No cycle history recorded yet. Add past deadlines to infer the next window.' };
}

/* ---------- 5. Search Console / Analytics / Semrush / Ahrefs via CSV import ---------- */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === ';' || ch === '\t') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}
const num = (v: string | undefined) => {
  const n = Number(String(v ?? '').replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};
export interface SeoOpportunity { term: string; impressions: number; clicks: number; ctrPct: number; position: number | null; action: string }
export function seoOpportunities(rows: Record<string, string>[], limit = 15): SeoOpportunity[] {
  const pick = (r: Record<string, string>, keys: string[]) => keys.map((k) => r[k]).find((v) => v !== undefined && v !== '');
  return rows.map((r) => {
    const term = pick(r, ['query', 'keyword', 'page', 'landing page', 'url']) ?? '';
    const impressions = num(pick(r, ['impressions', 'search volume', 'volume', 'sessions', 'users']));
    const clicks = num(pick(r, ['clicks', 'traffic', 'organic traffic']));
    const positionRaw = pick(r, ['position', 'avg. position', 'average position', 'rank']);
    const position = positionRaw !== undefined ? num(positionRaw) : null;
    const ctrPct = impressions > 0 ? Math.round((clicks / impressions) * 1000) / 10 : 0;
    let action = 'Keep monitoring';
    if (position !== null && position > 3 && position <= 20 && impressions >= 50) action = 'Almost ranking — improve this page and its title to break into the top results';
    else if (impressions >= 100 && ctrPct < 2) action = 'Seen often, clicked rarely — rewrite the title and description';
    else if (position !== null && position <= 3) action = 'Already strong — protect it, add FAQ/internal links';
    else if (impressions >= 100) action = 'Real demand — make sure a page answers this directly';
    return { term, impressions, clicks, ctrPct, position, action };
  }).filter((o) => o.term).sort((a, b) => b.impressions - a.impressions).slice(0, limit);
}

/* ---------- 6. Learning score from real outcomes (approve-first) ---------- */
export interface OutcomeCounts { relevant: number; notRelevant: number; wrongAudience: number; customers: number; replied: number }
export function outcomeLearning(c: OutcomeCounts) {
  const total = c.relevant + c.notRelevant + c.wrongAudience;
  if (total < 5) return { ready: false, relevanceBoost: 0, audienceBoost: 0, note: `Mark at least 5 leads Relevant / Not relevant / Wrong audience (you have ${total}) and Lead Agent will suggest score changes from your real outcomes.` };
  const relevanceBoost = Math.round(((c.notRelevant / total) * 10 - 2) * 10) / 10;
  const audienceBoost = Math.round((c.wrongAudience / total) * 100) / 10;
  const winNote = c.customers > 0 ? ` ${c.customers} lead(s) became customers and ${c.replied} replied — those patterns weigh most.` : '';
  return {
    ready: true, relevanceBoost, audienceBoost,
    note: `From ${total} outcome marks:${winNote} ${relevanceBoost > 0 ? `raise relevance weight by about ${relevanceBoost} points` : 'relevance weight looks right'}${audienceBoost > 0 ? `, check audience fit harder (+${audienceBoost})` : ''}. Nothing changes until you approve below.`,
  };
}
export function applyApprovedWeights(score: number, weights: { relevanceBoost: number; audienceBoost: number } | null, leadRelevant: boolean): number {
  if (!weights) return score;
  const delta = leadRelevant ? weights.relevanceBoost : -weights.audienceBoost;
  return Math.max(0, Math.min(100, Math.round(score + delta)));
}

/* ---------- 7. Forecasts from a real monthly series ---------- */
export interface Forecast { next: number[]; trendPerMonth: number; confidence: 'low' | 'medium' | 'high'; note: string }
export function forecastSeries(values: number[], monthsAhead = 3): Forecast | null {
  const v = values.filter((n) => Number.isFinite(n));
  if (v.length < 3) return null;
  const n = v.length, xs = v.map((_, i) => i);
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = v.reduce((a, b) => a + b, 0) / n;
  const denom = xs.reduce((a, x) => a + (x - mx) ** 2, 0) || 1;
  const slope = xs.reduce((a, x, i) => a + (x - mx) * (v[i] - my), 0) / denom;
  const intercept = my - slope * mx;
  const ssTot = v.reduce((a, y) => a + (y - my) ** 2, 0);
  const ssRes = v.reduce((a, y, i) => a + (y - (intercept + slope * i)) ** 2, 0);
  const r2 = ssTot === 0 ? 1 : Math.max(0, 1 - ssRes / ssTot);
  const next = Array.from({ length: monthsAhead }, (_, k) => Math.max(0, Math.round(intercept + slope * (n + k))));
  const confidence = n >= 8 && r2 >= 0.7 ? 'high' : n >= 5 && r2 >= 0.4 ? 'medium' : 'low';
  return {
    next, trendPerMonth: Math.round(slope * 10) / 10, confidence,
    note: `Straight-line trend from your ${n} recorded months (${confidence} confidence). A scenario, not a guarantee — real months jump around.`,
  };
}

/* ---------- 8 + 12. Website / rival change snapshots and alerts ---------- */
export interface PageSnapshot { url: string; title: string; description: string; h1: string; wordCount: number; hash: string; takenAt: string }
export function snapshotFromHtml(url: string, html: string, takenAt: string): PageSnapshot {
  const pick = (re: RegExp) => (html.match(re)?.[1] ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return {
    url,
    title: pick(/<title[^>]*>([\s\S]*?)<\/title>/i),
    description: pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)
      || pick(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i),
    h1: pick(/<h1[^>]*>([\s\S]*?)<\/h1>/i),
    wordCount: text ? text.split(' ').length : 0,
    hash: h.toString(36),
    takenAt,
  };
}
export interface PageChange { field: string; before: string; after: string; severity: 'high' | 'medium' | 'low' }
export function diffSnapshots(before: PageSnapshot, after: PageSnapshot): PageChange[] {
  const out: PageChange[] = [];
  if (before.title !== after.title) out.push({ field: 'Page title', before: before.title, after: after.title, severity: 'high' });
  if (before.h1 !== after.h1) out.push({ field: 'Main heading', before: before.h1, after: after.h1, severity: 'high' });
  if (before.description !== after.description) out.push({ field: 'Description', before: before.description, after: after.description, severity: 'medium' });
  const wordDelta = after.wordCount - before.wordCount;
  if (Math.abs(wordDelta) >= 50) out.push({ field: 'Page length', before: `${before.wordCount} words`, after: `${after.wordCount} words`, severity: 'low' });
  if (!out.length && before.hash !== after.hash) out.push({ field: 'Page content', before: 'Earlier version', after: 'Wording changed somewhere on the page', severity: 'low' });
  return out;
}
export function mentionSpike(counts: number[]): { spike: boolean; note: string } {
  if (counts.length < 3) return { spike: false, note: 'Need at least 3 checks to spot a spike honestly.' };
  const latest = counts[counts.length - 1];
  const prior = counts.slice(0, -1);
  const avg = prior.reduce((a, b) => a + b, 0) / prior.length;
  const spike = latest >= Math.max(5, avg * 2);
  return { spike, note: spike ? `Mentions jumped to ${latest} (usual about ${Math.round(avg)}). Worth a look today.` : `Mentions steady at ${latest} (usual about ${Math.round(avg)}).` };
}

/* ---------- 9. Retention cohorts + LTV from recorded numbers ---------- */
export interface CohortRow { month: string; customers: number; retained: number }
export function retentionCohorts(rows: CohortRow[], monthlyRevenuePerCustomer = 0) {
  const clean = rows.filter((r) => r.customers > 0);
  if (!clean.length) return null;
  const rates = clean.map((r) => Math.min(1, Math.max(0, r.retained / r.customers)));
  const avgRetention = rates.reduce((a, b) => a + b, 0) / rates.length;
  const churn = 1 - avgRetention;
  const expectedMonths = churn > 0 ? Math.round((1 / churn) * 10) / 10 : null;
  return {
    cohorts: clean.map((r, i) => ({ ...r, retentionPct: Math.round(rates[i] * 1000) / 10 })),
    avgRetentionPct: Math.round(avgRetention * 1000) / 10,
    monthlyChurnPct: Math.round(churn * 1000) / 10,
    expectedMonths,
    ltv: monthlyRevenuePerCustomer > 0 && expectedMonths ? Math.round(monthlyRevenuePerCustomer * expectedMonths) : null,
    note: 'From cohorts you recorded. Connected usage data would sharpen this; nothing is guessed.',
  };
}

/* ---------- 10. Anonymised learning: aggregate only, opt-in, cohort floor ---------- */
export const ANON_MIN_COHORT = 5;
export function anonymisedAggregate(input: { optedIn: boolean; workspaceCount: number; counts: OutcomeCounts }) {
  if (!input.optedIn) return { allowed: false, payload: null, note: 'Off. Your feedback stays in your own workspace until you turn this on.' };
  if (input.workspaceCount < ANON_MIN_COHORT) {
    return { allowed: false, payload: null, note: `Held back: anonymised learning needs at least ${ANON_MIN_COHORT} workspaces in the pool so nobody can be identified (currently ${input.workspaceCount}).` };
  }
  const total = input.counts.relevant + input.counts.notRelevant + input.counts.wrongAudience;
  return {
    allowed: true,
    payload: {
      relevantPct: total ? Math.round((input.counts.relevant / total) * 100) : 0,
      wrongAudiencePct: total ? Math.round((input.counts.wrongAudience / total) * 100) : 0,
      replyRatePct: total ? Math.round((input.counts.replied / total) * 100) : 0,
    },
    note: 'Only percentages leave — no names, leads, emails or workspace details. Preview shown before anything is shared.',
  };
}

/* ---------- 11. MCP connector: manifest + copy-paste config ---------- */
export const MCP_TOOLS = [
  { name: 'search_leads', description: 'Search public sources for leads (approve-first, evidence included)' },
  { name: 'list_leads', description: 'List saved leads in a workspace you own' },
  { name: 'score_lead', description: 'Explain a lead score 0–100 with reasons' },
  { name: 'draft_outreach', description: 'Draft a message — a human approves before anything sends' },
  { name: 'grant_radar', description: 'Grants closing soon, all countries, official links' },
] as const;
export function mcpConfigSnippet(serverPath = 'mcp-server/server.mjs'): string {
  return JSON.stringify({
    mcpServers: {
      'lead-agent': { command: 'node', args: [serverPath], env: { LEAD_AGENT_API_KEY: 'paste-your-own-key-here' } },
    },
  }, null, 2);
}

/* ---------- 13. YouTube / Quora / Indie Hackers / Discord / OLX routes ---------- */
export interface SocialRoute { name: string; note: string; query: (q: string) => string }
export const SOCIAL_ROUTES: SocialRoute[] = [
  { name: 'YouTube', note: 'Public indexed videos; channel RSS works without a key', query: (q) => `site:youtube.com ${q}` },
  { name: 'Quora', note: 'Public indexed questions only', query: (q) => `site:quora.com ${q}` },
  { name: 'Indie Hackers', note: 'Public posts and milestones', query: (q) => `site:indiehackers.com ${q}` },
  { name: 'Discord', note: 'Public server listings only — private servers never scraped', query: (q) => `site:discord.com/servers ${q}` },
  { name: 'OLX / Locanto', note: 'Public classifieds via web search', query: (q) => `(site:olx.com OR site:locanto.com) ${q}` },
];
export function youtubeChannelRss(channelId: string): string | null {
  const id = channelId.trim();
  return /^UC[\w-]{20,}$/.test(id) ? `https://www.youtube.com/feeds/videos.xml?channel_id=${id}` : null;
}
export function youtubeOembedUrl(videoUrl: string): string | null {
  return /youtube\.com\/watch|youtu\.be\//.test(videoUrl)
    ? `https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl.trim())}&format=json` : null;
}
export function parseYoutubeOembed(json: unknown): { title: string; author: string } | null {
  const v = json as { title?: string; author_name?: string };
  return v?.title ? { title: v.title, author: v.author_name ?? '' } : null;
}

/* ---------- 14. Per-workspace search budgets (user-set, never preset) ---------- */
export interface SearchBudget { monthlyCap: number | null; month: string; used: number }
export function monthKey(dateISO: string): string { return dateISO.slice(0, 7); }
export function parseBudget(raw: string | null, todayISO: string): SearchBudget {
  try {
    const v = JSON.parse(raw ?? 'null') as Partial<SearchBudget> | null;
    const month = monthKey(todayISO);
    return {
      monthlyCap: typeof v?.monthlyCap === 'number' && v.monthlyCap > 0 ? v.monthlyCap : null,
      month,
      used: v?.month === month && typeof v.used === 'number' ? v.used : 0,
    };
  } catch { return { monthlyCap: null, month: monthKey(todayISO), used: 0 }; }
}
export function budgetCheck(b: SearchBudget): { allowed: boolean; remaining: number | null; note: string } {
  if (b.monthlyCap === null) return { allowed: true, remaining: null, note: 'No cap set — you set the limit, Lead Agent never presets one.' };
  const remaining = Math.max(0, b.monthlyCap - b.used);
  return {
    allowed: remaining > 0, remaining,
    note: remaining > 0 ? `${remaining} of your ${b.monthlyCap} searches left this month.` : `Monthly cap reached (${b.monthlyCap}). Raise it in Setup and extras to keep searching.`,
  };
}
export function recordSearchUse(b: SearchBudget, todayISO: string): SearchBudget {
  const month = monthKey(todayISO);
  return { monthlyCap: b.monthlyCap, month, used: (b.month === month ? b.used : 0) + 1 };
}

/* ---------- 15. Activity record (audit log) + data controls ---------- */
export interface AuditEntry { at: string; action: string; detail: string }
export function appendAudit(log: AuditEntry[], entry: AuditEntry, cap = 200): AuditEntry[] {
  return [entry, ...log].slice(0, cap);
}
export function parseAudit(raw: string | null): AuditEntry[] {
  try {
    const v = JSON.parse(raw ?? '[]') as AuditEntry[];
    return Array.isArray(v) ? v.filter((e) => e && typeof e.action === 'string') : [];
  } catch { return []; }
}
export function auditCsv(log: AuditEntry[]): string {
  const esc = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
  return ['when,action,detail', ...log.map((e) => [e.at, esc(e.action), esc(e.detail)].join(','))].join('\n');
}
