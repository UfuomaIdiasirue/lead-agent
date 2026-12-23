/* Deeper tools for the 8 remaining partials — public/free only, no keys.
   1 portals 2 SEO 3 monitoring 4 anonymised 5 MCP 6 social sources
   7 rival/news/trend 8 delete/audit. Honest: statuses stay partial
   where accounts/hosting are still required. */

/** ICS calendar file for deadlines/alerts (monitoring, rival, portals). */
export function icsCalendar(events: { title: string; dateISO: string; note?: string }[], stampISO: string): string {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const day = (d: string) => d.replace(/-/g, '').slice(0, 8);
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Lead Agent//EN'];
  events.filter(e => /^\d{4}-\d{2}-\d{2}/.test(e.dateISO)).forEach((e, i) => {
    lines.push('BEGIN:VEVENT', `UID:lead-agent-${i}-${day(e.dateISO)}@lead-agent`, `DTSTAMP:${stampISO.replace(/[-:]/g,'').slice(0,15)}Z`,
      `DTSTART;VALUE=DATE:${day(e.dateISO)}`, `SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc(e.note ?? '')}`, 'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
/** Generic RSS/Atom feed parser (YouTube, Indie Hackers, blogs, OLX feeds). */
export function parseFeed(xml: string, limit = 10): { title: string; url: string; date: string }[] {
  const out: { title: string; url: string; date: string }[] = [];
  const clean = (s: string) => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').trim();
  const blocks = xml.split(/<(?:item|entry)[\s>]/).slice(1);
  for (const b of blocks) {
    const title = clean((b.match(/<title[^>]*>([\s\S]*?)<\/title>/) ?? [])[1] ?? '');
    const link = (b.match(/<link[^>]*href="([^"]+)"/) ?? b.match(/<link[^>]*>([^<]+)<\/link>/) ?? [])[1] ?? '';
    const date = clean((b.match(/<(?:pubDate|published|updated)[^>]*>([\s\S]*?)<\/(?:pubDate|published|updated)>/) ?? [])[1] ?? '').slice(0, 25);
    if (title && link) out.push({ title, url: link.trim(), date });
    if (out.length >= limit) break;
  }
  return out;
}
export function feedUrlFor(input: string): string {
  const t = input.trim();
  if (/youtube\.com\/channel\/(UC[\w-]+)/.test(t)) return `https://www.youtube.com/feeds/videos.xml?channel_id=${t.match(/channel\/(UC[\w-]+)/)![1]}`;
  if (/^UC[\w-]{20,}$/.test(t)) return `https://www.youtube.com/feeds/videos.xml?channel_id=${t}`;
  return t;
}
/** Sitemap diff: new/removed URLs between two sitemap pastes/fetches. */
export function sitemapDiff(before: string, after: string): { added: string[]; removed: string[]; note: string } {
  const urls = (s: string) => new Set([...s.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim()));
  const a = urls(before), b = urls(after);
  const added = [...b].filter(u => !a.has(u)), removed = [...a].filter(u => !b.has(u));
  return { added, removed, note: `${added.length} new page(s), ${removed.length} removed. New rival pages often mean new features/offers.` };
}
/** SEO: CTR opportunity from Search Console CSV rows (query,clicks,impressions,ctr,position). */
export interface CtrOpp { query: string; position: number; ctr: number; expectedCtr: number; gainClicks: number; note: string }
const EXPECTED_CTR = [0, 28, 15, 11, 8, 6, 5, 4, 3.5, 3, 2.5];
export function ctrOpportunities(rows: Record<string, string>[], limit = 10): CtrOpp[] {
  const num = (v: string) => parseFloat(String(v ?? '').replace(/[%,]/g, '')) || 0;
  return rows.map(r => {
    const query = r.query || r.Query || r['Top queries'] || '';
    const clicks = num(r.clicks || r.Clicks), impressions = num(r.impressions || r.Impressions);
    const position = num(r.position || r.Position);
    const ctr = impressions ? (clicks / impressions) * 100 : num(r.ctr || r.CTR);
    const expectedCtr = EXPECTED_CTR[Math.min(10, Math.max(1, Math.round(position)))] ?? 2;
    const gainClicks = Math.max(0, Math.round(impressions * (expectedCtr - ctr) / 100));
    return { query, position, ctr: Math.round(ctr * 10) / 10, expectedCtr, gainClicks,
      note: gainClicks > 0 ? `Title/meta rewrite could win about ${gainClicks} more clicks at same position.` : 'CTR already at/above typical for position.' };
  }).filter(o => o.query && o.position > 0).sort((a, b) => b.gainClicks - a.gainClicks).slice(0, limit);
}
/** Anonymised learning: k-anonymity check before any aggregate is shared. */
export function kAnonymityCheck(groups: { label: string; count: number }[], k = 5): { ok: boolean; held: string[]; note: string } {
  const held = groups.filter(g => g.count < k).map(g => g.label);
  return { ok: held.length === 0 && groups.length > 0, held,
    note: held.length ? `Held back: ${held.join(', ')} (under ${k} workspaces — could identify someone).` : `All groups have at least ${k} workspaces. Aggregate only, still opt-in.` };
}
/** MCP: validate a tools/list response + build JSON-RPC ping payload. */
export function mcpPingPayload(id = 1): string {
  return JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/list', params: {} }, null, 2);
}
export function parseMcpTools(jsonText: string): { ok: boolean; tools: string[]; note: string } {
  try {
    const j = JSON.parse(jsonText);
    const tools = (j?.result?.tools ?? j?.tools ?? []).map((t: { name?: string }) => t?.name).filter(Boolean) as string[];
    return { ok: tools.length > 0, tools, note: tools.length ? `Server answered with ${tools.length} tool(s): ${tools.join(', ')}` : 'No tools found in response — check server URL/path.' };
  } catch { return { ok: false, tools: [], note: 'Response is not valid JSON — server may need auth or a different path.' }; }
}
/** Webhook alert payload for monitoring/rival alerts (user's own webhook). */
export function alertWebhookPayload(title: string, text: string, atISO: string): string {
  return JSON.stringify({ source: 'lead-agent', title, text, at: atISO }, null, 2);
}
export function isSafeWebhookUrl(url: string): boolean {
  try { const u = new URL(url); return u.protocol === 'https:'; } catch { return false; }
}
/** Mention spike: this week vs baseline average. */
export function mentionSpike(thisWeek: number, priorWeeks: number[]): { ratio: number | null; note: string } {
  const base = priorWeeks.filter(n => n >= 0);
  if (!base.length) return { ratio: null, note: 'Add prior weeks to get a baseline.' };
  const avg = base.reduce((a, b) => a + b, 0) / base.length;
  if (avg === 0) return { ratio: null, note: thisWeek > 0 ? 'First mentions after silence — check what changed.' : 'No mentions yet.' };
  const ratio = Math.round((thisWeek / avg) * 10) / 10;
  return { ratio, note: ratio >= 2 ? `Spike: ${ratio}x baseline — rival/news moment, check source.` : ratio <= 0.5 ? 'Quieter than baseline.' : 'Within normal range.' };
}
/** Portal pack: official search routes for no-API portals. */
export function portalRoutes(topic: string): { name: string; url: string; note: string }[] {
  const q = encodeURIComponent(topic || 'startup grant');
  return [
    {name:'F6S',url:`https://www.f6s.com/search?q=${q}`,note:'Programs/deals search; apply on F6S.'},
    {name:'EU Funding & Tenders',url:`https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-search?keywords=${q}`,note:'Official EU calls; check eligibility countries.'},
    {name:'FundsforNGOs',url:`https://www.fundsforngos.org/?s=${q}`,note:'Grant listings; verify on funder page.'},
    {name:'Devex',url:`https://www.devex.com/search?query%5B%5D=${q}`,note:'Development jobs/funding; some paywalled.'},
    {name:'VC4A',url:`https://vc4a.com/?s=${q}`,note:'Africa ventures/programs.'},
    {name:'OpenVC',url:`https://www.openvc.app/search?q=${q}`,note:'Investor search; pitch via listed route.'},
    {name:'Wellfound',url:`https://wellfound.com/jobs?q=${q}`,note:'Startup jobs; small companies.'},
    {name:'Crunchbase',url:`https://www.crunchbase.com/search/organizations/field/organizations/name/${q}`,note:'Company research; much is paywalled, never scrape.'},
  ];
}
/** Delete/audit: export manifest with simple checksum + verification list. */
export function exportManifest(files: { name: string; bytes: number }[]): { totalBytes: number; checksum: string; lines: string[] } {
  let h = 5381; const lines = files.map(f => `${f.name} — ${f.bytes} bytes`);
  const s = lines.join('|');
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return { totalBytes: files.reduce((a, f) => a + f.bytes, 0), checksum: h.toString(16).padStart(8, '0'), lines };
}
export function deletionVerifyChecklist(): string[] {
  return ['Export workspace data and keep the manifest checksum','Delete leads and saved searches in the workspace','Clear browser data for this workspace','Ask support to delete the account (full deletion needs confirmation)','Confirm you can no longer log in','Keep the activity-record CSV as your proof'];
}
