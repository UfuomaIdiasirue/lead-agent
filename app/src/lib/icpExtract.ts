// S2: website onboarding / ICP extraction (rule-based, no AI key needed).
// Drafts a business profile + ICP ONLY from words actually on the page.
// Unknown fields stay blank. Nothing is saved until the user edits + approves
// in the form. Fetching is client-side: direct fetch where CORS allows,
// then a public readable-text endpoint, then manual paste as final fallback.

export interface IcpDraft {
  name: string;
  website: string;
  description: string;
  keywords: string[];
  competitors: string[];
  whoUses: string;
  whoPays: string;
  whoDecides: string;
  pains: string;
  geographies: string;
  evidence: { field: string; quote: string }[];
  sourceNote: string;
}

const STOP = new Set(
  ('the and for with your you our are this that from have has will can all any ' +
    'more most other into over under about their they them then than when what ' +
    'who how why not but out get one two new use using used uses make made ' +
    'help helps way ways day days time work works working get gets need needs ' +
    'free just like also per via etc within without across every each own ' +
    'been being were was is it its in on of to a an at by or as be do does ' +
    'if so up down here there now today tomorrow get started learn read view ' +
    'click sign login log join try see check find take give keep let set open ' +
    'home page site website www com https http menu contact privacy terms cookies copyright reserved rights policy about blog news careers faq support help centre center product products services service solution solutions platform features feature pricing plans plan book demo request submit email phone address follow share subscribe newsletter supports supported remote fresh rates rate vibe postcard flyers frequent every anything something everything someone anyone view views check checks start starts started getting making using used user users customer customers people person thing things stuff lot lots bit way ways kind sort type types part parts area areas level levels point points case cases fact facts result results')
    .split(' '),
);

const AUDIENCE_WORDS = [
  'developers', 'engineers', 'teams', 'companies', 'businesses', 'startups',
  'founders', 'managers', 'hr teams', 'human resources', 'employees',
  'creators', 'agencies', 'freelancers', 'students', 'teachers', 'schools',
  'hospitals', 'clinics', 'retailers', 'sellers', 'merchants', 'marketers',
  'designers', 'writers', 'agents', 'ai agents', 'customers', 'users',
  'owners', 'operators', 'professionals', 'organisations', 'organizations',
  'enterprises', 'smbs', 'small businesses', 'remote teams', 'support teams',
];

const PAIN_WORDS = [
  'struggle', 'struggling', 'pain', 'problem', 'challenge', 'burnout',
  'stress', 'waste', 'wasting', 'slow', 'manual', 'expensive', 'costly',
  'difficult', 'hard to', 'frustrat', 'overwhelm', 'chaos', 'messy',
  'leak', 'risk', 'error', 'mistake', 'lose', 'losing', 'churn',
  'turnover', 'tired', 'exhaust', 'overload', 'bottleneck', 'delay',
];

const GEO_WORDS = [
  'Nigeria', 'Africa', 'African', 'Ghana', 'Kenya', 'South Africa', 'Egypt',
  'United States', 'USA', 'America', 'United Kingdom', 'UK', 'Europe',
  'European', 'Canada', 'Australia', 'India', 'worldwide', 'global',
  'remote-first', 'EMEA', 'APAC', 'Latin America', 'LatAm',
];

export function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
}

export interface ParsedPage { title: string; metaDescription: string; headings: string[]; text: string }

export function parseHtml(html: string): ParsedPage {
  const pick = (re: RegExp) => decodeEntities((html.match(re)?.[1] ?? '').trim());
  const title = pick(/<title[^>]*>([^<]*)<\/title>/i);
  const metaDescription =
    pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
    pick(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i) ||
    pick(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i);
  const headings = [...html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)]
    .map((m) => decodeEntities(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim())
    .filter((h) => h.length > 2).slice(0, 30);
  const text = decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
      .replace(/<\/(p|div|section|article|li|h[1-6]|tr|header|footer)>/gi, '. ')
      .replace(/<[^>]+>/g, ' '),
  ).replace(/https?:\/\/\S+/gi, ' ').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
  return { title, metaDescription, headings, text };
}

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).map((s) => s.trim())
    .filter((s) => s.length >= 25 && s.length <= 300);
}

export function extractKeywords(text: string, headings: string[] = []): string[] {
  const counts = new Map<string, number>();
  const clean = text.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/https?:\/\/\S+/g, ' ');
  const words = (headings.join(' ') + ' ' + headings.join(' ') + ' ' + clean)
    .toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));
  for (let i = 0; i < words.length; i++) {
    counts.set(words[i], (counts.get(words[i]) ?? 0) + 1);
    if (i + 1 < words.length) {
      const bi = `${words[i]} ${words[i + 1]}`;
      counts.set(bi, (counts.get(bi) ?? 0) + 2);
    }
  }
  const SALES_BOOST = ['burnout','wellbeing','wellness','hiring','recruitment','sales','marketing','leads','customers','revenue','support','automation','analytics','security','compliance','training','booking','payments','delivery','inventory','crm','hr','employee','staff','team','remote','productivity','engagement','retention','turnover','workload','mental','health','agent','mcp','api','dashboard','reporting','scheduling','onboarding'];
  const ranked = [...counts.entries()].filter(([w, c]) => c >= 2 && (SALES_BOOST.some((b) => w.split(' ').includes(b)) || c >= 4))
    .map(([w, c]) => [w, c + (SALES_BOOST.some((b) => w.split(' ').includes(b)) ? 4 : 0) + (w.includes(' ') ? 2 : 0)] as [string, number])
    .sort((a, b) => b[1] - a[1]).map(([w]) => w);
  const out: string[] = [];
  for (const w of ranked) {
    if (out.some((o) => o.includes(w) || w.includes(o))) continue;
    out.push(w);
    if (out.length >= 15) break;
  }
  return out;
}

export function draftFromPage(page: ParsedPage, website: string, sourceNote: string): IcpDraft {
  const evidence: { field: string; quote: string }[] = [];
  const sents = sentences(page.text);
  const lower = page.text.toLowerCase();

  const namePart = page.title.split(/[|–—·-]/)[0]?.trim() ?? '';
  const name = namePart.length >= 2 && namePart.length <= 60 ? namePart : '';
  if (name) evidence.push({ field: 'Name', quote: page.title });

  const description = page.metaDescription ||
    sents.find((s) => s.length >= 50) || '';
  if (description) evidence.push({ field: 'Description', quote: description });

  const keywords = extractKeywords(page.text, page.headings)
    .filter((k) => !name || !k.split(' ').includes(name.toLowerCase()));
  if (keywords.length) evidence.push({ field: 'Keywords', quote: `Most repeated terms on the page: ${keywords.join(', ')}` });

  const audiences = AUDIENCE_WORDS.filter((a) => lower.includes(a));
  const whoUses = audiences.slice(0, 4).join(', ');
  if (whoUses) {
    const q = sents.find((s) => audiences.some((a) => s.toLowerCase().includes(a)));
    if (q) evidence.push({ field: 'Who uses it', quote: q });
  }

  const painSents = sents.filter((s) => PAIN_WORDS.some((p) => s.toLowerCase().includes(p))).slice(0, 3);
  const pains = painSents.join(' ');
  painSents.forEach((q) => evidence.push({ field: 'Pains', quote: q }));

  const geos = GEO_WORDS.filter((g) => new RegExp(`\\b${g.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(page.text));
  const geographies = [...new Set(geos)].slice(0, 4).join(', ');
  if (geographies) {
    const q = sents.find((s) => geos.some((g) => s.toLowerCase().includes(g.toLowerCase())));
    if (q) evidence.push({ field: 'Geographies', quote: q });
  }

  const competitors = new Set<string>();
  for (const m of page.text.matchAll(/(?:alternative to|switch(?:ing)? from|migrat\w+ from|unlike|instead of)\s+([A-Z][A-Za-z0-9.]{2,30})/gi)) {
    if (m[1].toLowerCase() !== name.toLowerCase()) competitors.add(m[1]);
  }
  if (competitors.size) evidence.push({ field: 'Competitors', quote: `Named on page as alternative/switch-from: ${[...competitors].join(', ')}` });

  // Who pays / decides: only when pricing language is explicit on the page.
  let whoPays = '';
  const priceSent = sents.find((s) => /(\$\d|per user|per month|\/month|pricing|subscription|free plan)/i.test(s));
  if (priceSent) {
    evidence.push({ field: 'Pricing signal', quote: priceSent });
    if (/per user|per seat|per employee/i.test(priceSent)) whoPays = 'The organisation (priced per user/seat — check this)';
  }

  return {
    name, website, description, keywords,
    competitors: [...competitors].slice(0, 6),
    whoUses, whoPays,
    whoDecides: ['hr manager','hr managers','human resources manager','operations manager','founder','ceo','owner','procurement','head of people','people lead','team lead','manager']
      .find((r) => lower.includes(r)) ?? '',
    pains, geographies,
    evidence, sourceNote,
  };
}

export function draftFromPastedText(text: string, website = ''): IcpDraft {
  const clean = text.replace(/\s+/g, ' ').trim();
  const firstLine = text.split('\n').map((l) => l.trim()).find((l) => l.length >= 3) ?? '';
  return draftFromPage(
    { title: firstLine.slice(0, 80), metaDescription: '', headings: [], text: clean },
    website, 'Drafted from text you pasted. Check every field before saving.',
  );
}

export function normaliseUrl(input: string): string {
  const t = input.trim();
  if (!t) throw new Error('Paste a website address first.');
  const url = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only http/https websites are supported.');
  return url.toString();
}

async function tryFetch(url: string, timeoutMs = 12000): Promise<string | null> {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    const res = await fetch(url, { signal: ctl.signal, redirect: 'follow' });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.text()).slice(0, 600_000);
  } catch { return null; }
}

/** Fetch a public page: direct (CORS permitting), else readable-text endpoint. */
export async function fetchWebsiteDraft(input: string): Promise<IcpDraft> {
  const url = normaliseUrl(input);
  const origin = new URL(url).origin;

  // robots.txt best-effort: only blocks when we can actually read a blanket disallow.
  const robots = await tryFetch(`${origin}/robots.txt`, 6000);
  if (robots && /user-agent:\s*\*[\s\S]{0,200}?disallow:\s*\/\s*$/im.test(robots)) {
    throw new Error('This site\'s robots.txt asks automated tools not to read it. Paste the page text manually below instead.');
  }

  let page: ParsedPage | null = null;
  let note = '';
  const direct = await tryFetch(url);
  if (direct && /<html|<!doctype/i.test(direct)) {
    page = parseHtml(direct);
    note = `Read directly from ${url}. Draft only — edit before saving.`;
  } else {
    const readable = await tryFetch(`https://r.jina.ai/${url}`, 20000);
    if (readable && readable.length > 200) {
      const title = readable.match(/^Title:\s*(.+)$/m)?.[1]?.trim() ?? '';
      page = { title, metaDescription: '', headings: [], text: readable.replace(/\s+/g, ' ') };
      note = `Read via a public readable-text service (the site blocks direct browser reads). Draft only — edit before saving.`;
    }
  }
  if (!page || page.text.length < 120) {
    throw new Error('Could not read that site from the browser (many sites block this). Open the site, copy its main text, and paste it below — the draft works the same.');
  }

  // Best-effort extra pages (about/pricing) via the same readable route.
  for (const path of ['/about', '/pricing']) {
    const extra = await tryFetch(`https://r.jina.ai/${origin}${path}`, 15000);
    if (extra && extra.length > 300 && !/404|not found/i.test(extra.slice(0, 300))) {
      page.text += ' ' + extra.replace(/\s+/g, ' ');
      note += ` Also read ${path}.`;
    }
  }
  return draftFromPage(page, url, note);
}

/** Alternative to website analyse: user types 10-15 keywords/features
 *  their company does (one per line or comma separated). */
export function parseManualKeywords(text: string): string[] {
  const seen = new Set<string>(); const out: string[] = [];
  for (const raw of text.split(/[\n,;•·]+/)) {
    const k = raw.replace(/^[-*\d.\s]+/, '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (k.length < 2 || k.length > 60 || seen.has(k)) continue;
    seen.add(k); out.push(k);
    if (out.length >= 15) break;
  }
  return out;
}
export function draftFromManual(input: {
  name: string; whatYouDo: string; keywordsText: string; whoFor: string; website?: string;
}): IcpDraft {
  const keywords = parseManualKeywords(input.keywordsText);
  return {
    name: input.name.trim(), website: input.website?.trim() ?? '',
    description: input.whatYouDo.trim(), keywords, competitors: [],
    whoUses: input.whoFor.trim(), whoPays: '', whoDecides: '',
    pains: keywords.filter((k) => PAIN_WORDS.some((p) => k.includes(p))).join(', '),
    geographies: '',
    evidence: [{ field: 'Keywords', quote: `Typed by you: ${keywords.join(', ')}` }],
    sourceNote: 'Typed by you (10-15 keywords/features). Check, save setup, then run a recommended search.',
  };
}
