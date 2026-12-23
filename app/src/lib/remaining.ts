/** Remaining spec items, honestly: what works now from recorded data,
 *  and exact setup for the rest. No fake data, no invented metrics. */

export interface Readiness { id: string; name: string; status: string; steps: string }
export const READINESS: Readiness[] = [
  { id: 'telegram', name: 'Telegram Lead Finder', status: 'Setup needed', steps: 'Create a bot with BotFather, add its token in advanced setup, list only public channels you may read. Private groups are never scraped.' },
  { id: 'search-console', name: 'Google Search Console + Analytics', status: 'Setup needed', steps: 'Connect your own Google account (owner permission) in advanced setup. Until then, CSV import with period compare, Website check and PageSpeed work without it.' },
  { id: 'semrush-ahrefs', name: 'Semrush / Ahrefs', status: 'Setup needed', steps: 'Needs your paid account key in advanced setup. CSV import, buyer-keyword and competitor tools work from your own exports and public evidence meanwhile.' },
  { id: 'pagespeed', name: 'PageSpeed check', status: 'Live below', steps: 'Public Google PageSpeed check for any website — no account needed for occasional checks.' },
  { id: 'auto-runs', name: 'Daily auto-runs', status: 'Live', steps: 'Saved searches set to Daily run by themselves every morning at 7am Lagos time; only new leads are added. Email alerts still need a sending domain verified.' },
  { id: 'reply-detection', name: 'Reply detection', status: 'Setup needed', steps: 'Needs your Spacemail mailbox connected (mail.spacemail.com) in advanced setup. Replies then move leads to Replied automatically.' },
  { id: 'billing-domain', name: 'Billing + your own domain', status: 'Setup needed', steps: 'Buy a domain, point it here, set your own prices, connect a payment provider. No prices are preset for you.' },
  { id: 'reddit', name: 'Reddit search', status: 'Setup needed', steps: 'Needs Reddit app approval. Public community angles work via wider web search meanwhile; blocked pages are never scraped.' },
  { id: 'directories', name: 'YC / university / charity directories', status: 'Live below', steps: 'Live public connectors in Setup and extras: YC companies, universities by country, charities/nonprofits and Grants.gov.' },
  { id: 'mcp-agency', name: 'Lead Agent for other AI tools + agency mode', status: 'Partly live', steps: 'Agency mode works today: one workspace per client. The connector runs locally with copy-paste configs for Claude Desktop, Cursor and VS Code; hosting it needs your server + key.' },
  { id: 'monitoring', name: 'Continuous monitoring', status: 'Live below (inbox)', steps: 'Watchlist, page snapshots and a monitoring inbox with re-check schedule and browser notifications. Daily auto-run covers saved searches; email/push alerts need email setup.' },
];

export function pageSpeedUrl(site: string): string {
  const u = site.startsWith('http') ? site : `https://${site}`;
  return `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=${encodeURIComponent(u)}&strategy=mobile&category=performance&category=seo&category=accessibility`;
}
export function parsePageSpeed(json: unknown): { performance: number | null; seo: number | null; accessibility: number | null } {
  const cats = (json as { lighthouseResult?: { categories?: Record<string, { score?: number }> } })?.lighthouseResult?.categories ?? {};
  const pct = (k: string) => typeof cats[k]?.score === 'number' ? Math.round((cats[k].score as number) * 100) : null;
  return { performance: pct('performance'), seo: pct('seo'), accessibility: pct('accessibility') };
}

/** Retention predictor from numbers the user recorded — labelled estimate. */
export function retentionEstimate(input: { customersStart: number; customersNow: number; months: number }) {
  const { customersStart, customersNow, months } = input;
  if (customersStart <= 0 || months <= 0) return null;
  const monthlyRetention = Math.pow(Math.max(0, customersNow) / customersStart, 1 / months);
  const churn = Math.max(0, 1 - monthlyRetention);
  return {
    monthlyRetentionPct: Math.round(monthlyRetention * 1000) / 10,
    monthlyChurnPct: Math.round(churn * 1000) / 10,
    projectedIn6Months: Math.round(customersNow * Math.pow(monthlyRetention, 6)),
    note: 'Estimate from your recorded numbers only — not a guarantee. New customers added in the period make retention look better than it is.',
  };
}

/** Learning score: adjust dimension emphasis from feedback counts. */
export function learningWeights(feedback: { relevant: number; notRelevant: number; wrongAudience: number }) {
  const total = feedback.relevant + feedback.notRelevant + feedback.wrongAudience;
  if (total < 5) return { ready: false, note: `Mark at least 5 leads Relevant / Not relevant / Wrong audience (you have ${total}) and Lead Agent will suggest score adjustments.`, relevanceBoost: 0, audienceBoost: 0 };
  const relevanceBoost = Math.round(((feedback.notRelevant / total) * 10 - 2) * 10) / 10;
  const audienceBoost = Math.round(((feedback.wrongAudience / total) * 10) * 10) / 10;
  return {
    ready: true, relevanceBoost, audienceBoost,
    note: `From ${total} feedback marks: ${relevanceBoost > 0 ? `raise relevance weight by about ${relevanceBoost} points` : 'relevance weight looks right'}${audienceBoost > 0 ? `, and check audience fit harder (+${audienceBoost})` : ''}. You approve any change — scores never change silently.`,
  };
}

export interface WatchItem { id: string; kind: 'competitor' | 'topic' | 'website'; value: string; lastChecked: string | null }
export function watchSearchGoal(item: WatchItem): string {
  return item.kind === 'competitor' ? `${item.value} new feature funding partnership launch`
    : item.kind === 'website' ? `${item.value} update announcement`
    : `${item.value} news announcement`;
}
