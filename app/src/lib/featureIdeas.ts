/**
 * Feature ideas from competitors.
 * Reads a company's own public website and competitor public websites,
 * extracts which product features each page mentions, then suggests
 * Add / Improve / Remove. Daily watch = compare today's snapshot with the
 * last saved snapshot and report what competitors added or removed, with
 * date and source link. Nothing is invented: a feature is only listed when
 * the words appear on the public page that was read.
 */

export interface FeatureDef { key: string; label: string; patterns: RegExp; money: string }

export const FEATURE_LEXICON: FeatureDef[] = [
  { key: 'pricing', label: 'Clear pricing page', patterns: /\bpricing\b|\bplans?\b.*\$|\$\d+\s*\/\s*(mo|month)/i, money: 'People buy faster when price is clear.' },
  { key: 'free_trial', label: 'Free trial / free plan', patterns: /free trial|free plan|start free|free forever/i, money: 'Lowers the fear of trying — more signups.' },
  { key: 'demo', label: 'Book a demo / sales call', patterns: /book a demo|request a demo|talk to sales|book a call/i, money: 'Companies with budget prefer a call.' },
  { key: 'integrations', label: 'Integrations page', patterns: /\bintegrations?\b|connects with|works with (slack|google|microsoft|zapier)/i, money: 'Buyers check it fits their tools.' },
  { key: 'api', label: 'API / developers', patterns: /\bapi\b|developer docs|webhooks?/i, money: 'Opens bigger, technical customers.' },
  { key: 'mobile_app', label: 'Mobile app', patterns: /mobile app|ios app|android app|app store|google play/i, money: 'Users expect phone access.' },
  { key: 'ai', label: 'AI assistant / automation', patterns: /\bai\b|artificial intelligence|automate|automation|chatbot/i, money: 'AI features are what buyers ask for now.' },
  { key: 'analytics', label: 'Reports and analytics', patterns: /analytics|reports?|dashboard|insights/i, money: 'Managers pay to see results.' },
  { key: 'team', label: 'Teams and roles', patterns: /teams?|roles?|permissions|admin|workspace/i, money: 'Team plans multiply revenue per customer.' },
  { key: 'support_chat', label: 'Live chat support', patterns: /live chat|chat with us|24\/7 support|support team/i, money: 'Fast help stops people leaving.' },
  { key: 'help_centre', label: 'Help centre / guides', patterns: /help cent(er|re)|knowledge base|guides?|tutorials?|faq/i, money: 'Answers questions without staff time.' },
  { key: 'testimonials', label: 'Customer stories / reviews', patterns: /testimonials?|customer stor(y|ies)|case stud(y|ies)|trusted by|loved by/i, money: 'Proof makes strangers trust you.' },
  { key: 'security', label: 'Security / privacy page', patterns: /security|privacy|gdpr|soc 2|encryption|compliance/i, money: 'Companies must check safety before buying.' },
  { key: 'onboarding', label: 'Easy onboarding', patterns: /get started in|set up in minutes|no credit card|easy setup|onboarding/i, money: 'Faster start means more paying users.' },
  { key: 'templates', label: 'Templates / examples', patterns: /templates?|examples?|gallery/i, money: 'Templates help users succeed on day one.' },
  { key: 'notifications', label: 'Alerts and notifications', patterns: /notifications?|alerts?|reminders?/i, money: 'Brings users back daily.' },
  { key: 'export', label: 'Export / download data', patterns: /export|download.*(csv|pdf|excel)|csv/i, money: 'Businesses need their data out.' },
  { key: 'billing', label: 'Online payment / checkout', patterns: /checkout|pay online|credit card|billing|subscribe/i, money: 'No checkout, no sales.' },
  { key: 'community', label: 'Community', patterns: /community|forum|discord|slack community/i, money: 'Community keeps users and spreads word.' },
  { key: 'blog', label: 'Blog / news updates', patterns: /\bblog\b|newsroom|changelog|product updates/i, money: 'Fresh content brings search visitors.' },
  { key: 'multilingual', label: 'Many languages / countries', patterns: /languages?|global|worldwide|countries/i, money: 'More countries, more customers.' },
  { key: 'affiliate', label: 'Referral / affiliate program', patterns: /referral|affiliate|earn.*commission|invite.*earn/i, money: 'Users bring users for you.' },
];

export interface SiteFeatures {
  name: string;
  url: string;
  features: string[]; // lexicon keys found on the page
  evidence: Record<string, string>; // key -> short quote from page
  checkedAt: string;
}

export function extractFeatures(name: string, url: string, pageText: string, now = new Date()): SiteFeatures {
  const text = pageText.replace(/\s+/g, ' ');
  const features: string[] = [];
  const evidence: Record<string, string> = {};
  for (const def of FEATURE_LEXICON) {
    const m = text.match(def.patterns);
    if (m && m.index !== undefined) {
      features.push(def.key);
      evidence[def.key] = text.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60).trim();
    }
  }
  return { name, url, features, evidence, checkedAt: now.toISOString() };
}

export interface FeatureSuggestion {
  action: 'add' | 'improve' | 'remove';
  feature: string;
  label: string;
  why: string;
  whoHasIt: string[];
  sourceUrl?: string;
  evidence?: string;
}

export function suggestFeatures(own: SiteFeatures, competitors: SiteFeatures[]): FeatureSuggestion[] {
  const out: FeatureSuggestion[] = [];
  const ownSet = new Set(own.features);
  for (const def of FEATURE_LEXICON) {
    const holders = competitors.filter((c) => c.features.includes(def.key));
    if (!ownSet.has(def.key) && holders.length) {
      out.push({
        action: 'add', feature: def.key, label: def.label,
        why: `${holders.map((h) => h.name).join(', ')} show this on their website; your page does not mention it. ${def.money}`,
        whoHasIt: holders.map((h) => h.name),
        sourceUrl: holders[0].url, evidence: holders[0].evidence[def.key],
      });
    } else if (ownSet.has(def.key) && holders.length) {
      out.push({
        action: 'improve', feature: def.key, label: def.label,
        why: `You and ${holders.map((h) => h.name).join(', ')} both mention this — make yours clearer and stronger on your page. ${def.money}`,
        whoHasIt: holders.map((h) => h.name),
        sourceUrl: holders[0].url, evidence: holders[0].evidence[def.key],
      });
    } else if (ownSet.has(def.key) && competitors.length && !holders.length) {
      out.push({
        action: 'improve', feature: def.key, label: def.label,
        why: `Only you mention this — shout about it, it is your advantage. ${def.money}`,
        whoHasIt: [], sourceUrl: own.url, evidence: own.evidence[def.key],
      });
    }
  }
  // Remove = clutter signals on own page that rarely sell.
  const clutter: [RegExp, string][] = [
    [/coming soon/i, '“Coming soon” promises that are not ready — remove until live, they stop people buying today.'],
    [/under construction/i, '“Under construction” text — remove, it makes the company look closed.'],
    [/lorem ipsum/i, 'Placeholder text — remove before customers see it.'],
  ];
  const ownText = Object.values(own.evidence).join(' ');
  for (const [re, why] of clutter) {
    if (re.test(ownText)) out.push({ action: 'remove', feature: 'clutter', label: 'Remove clutter', why, whoHasIt: [], sourceUrl: own.url });
  }
  const order = { add: 0, improve: 1, remove: 2 };
  return out.sort((a, b) => order[a.action] - order[b.action] || b.whoHasIt.length - a.whoHasIt.length);
}

export interface FeatureChange {
  competitor: string;
  url: string;
  added: string[];
  removed: string[];
  fromDate: string;
  toDate: string;
}

/** Daily watch diff: what a competitor added/removed since last snapshot. */
export function diffSnapshots(previous: SiteFeatures[], current: SiteFeatures[]): FeatureChange[] {
  const label = (k: string) => FEATURE_LEXICON.find((d) => d.key === k)?.label ?? k;
  const changes: FeatureChange[] = [];
  for (const cur of current) {
    const prev = previous.find((p) => p.url === cur.url);
    if (!prev) continue;
    const added = cur.features.filter((f) => !prev.features.includes(f)).map(label);
    const removed = prev.features.filter((f) => !cur.features.includes(f)).map(label);
    if (added.length || removed.length) {
      changes.push({
        competitor: cur.name, url: cur.url, added, removed,
        fromDate: prev.checkedAt.slice(0, 10), toDate: cur.checkedAt.slice(0, 10),
      });
    }
  }
  return changes;
}

export function normaliseUrl(input: string): string | null {
  const t = input.trim();
  if (!t) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
    return u.hostname.includes('.') ? u.toString() : null;
  } catch { return null; }
}

/** Read a public page as text (direct first, readable mirror fallback). */
export async function fetchPageText(url: string): Promise<string> {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (res.ok) {
      const html = await res.text();
      const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ');
      if (text.trim().length > 200) return text;
    }
  } catch { /* fall through */ }
  const res = await fetch(`https://r.jina.ai/${url}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`could not read ${url}`);
  return res.text();
}
