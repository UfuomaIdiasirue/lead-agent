// S2: website onboarding / ICP extraction (rule-based, no AI key needed).
// Drafts a business profile + ICP ONLY from words actually on the page.
// Unknown fields stay blank. Nothing is saved until the user edits + approves
// in the form. Reading is done in the browser: direct where the site
// allows it, then a plain-text reading route, then manual paste.

import { companyNameFromDomain, displayName } from './format';
export { companyNameFromDomain };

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
    'home page site website www com https http menu contact privacy terms cookies copyright reserved rights policy about blog news careers faq support help centre center product products services service solution solutions platform features feature pricing plans plan book demo request submit email phone address follow share subscribe newsletter supports supported fresh rates rate vibe postcard flyers frequent every anything something everything someone anyone view views check checks start starts started getting making using used user users customer customers people person thing things stuff lot lots bit way ways kind sort type types part parts area areas level levels point points case cases fact facts result results never early private public always often really very much many first second third title url source markdown content published author webpage homepage welcome untitled found')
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

/** Remove readable-text labels ("Title:", "URL:", "Source:") so they never
 *  become the company name, description or keywords. */
export function stripSourceLabels(text: string): string {
  return String(text ?? '')
    .replace(/^\s*(url source|url|source|published(?: at)?|author|markdown content)\s*:.*$/gim, ' ')
    .replace(/\b(url source|url|source)\s*:\s*https?:\/\/\S+/gi, ' ')
    .replace(/\b(title|markdown content)\s*:\s*/gi, '')
    .replace(/\s+/g, ' ').trim();
}

const GENERIC_NAMES = new Set(['not found', 'company not found', 'home', 'homepage', 'welcome',
  'untitled', 'title', 'website', 'page not found', '404', 'error', 'loading', 'index']);
/** Clean company name for display; falls back to the domain when the title
 *  says nothing usable ("Company Not found" + bestieconnect.com.ng). */
export function cleanCompanyName(name: string | null | undefined, website = ''): string {
  const cleaned = String(name ?? '').replace(/^\s*(title|company|name)\s*:\s*/i, '').replace(/\s+/g, ' ').trim();
  if (!cleaned || GENERIC_NAMES.has(cleaned.toLowerCase())) return companyNameFromDomain(website);
  // A full page title is not a company name: prefer the domain name.
  if (cleaned.split(' ').length > 4) return companyNameFromDomain(website) || displayName(cleaned.split(/[|\u2013\u2014\u00b7-]/)[0].trim());
  return displayName(cleaned);
}

export function parseHtml(html: string): ParsedPage {
  const pick = (re: RegExp) => decodeEntities((html.match(re)?.[1] ?? '').trim());
  const title = pick(/<title[^>]*>([^<]*)<\/title>/i).replace(/^\s*title\s*:\s*/i, '');
  const metaDescription =
    pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
    pick(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i) ||
    pick(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i);
  const headings = [...html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)]
    .map((m) => decodeEntities(m[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim())
    .map((h) => stripSourceLabels(h)).filter((h) => h.length > 2).slice(0, 30);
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
  const cleanText = stripSourceLabels(text);
  return { title, metaDescription: stripSourceLabels(metaDescription), headings, text: cleanText };
}

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/).map((s) => s.trim())
    .filter((s) => s.length >= 25 && s.length <= 300);
}

const JUNK_KEYWORDS = new Set(['lead', 'agent', 'agents', 'never', 'early', 'private',
  'public', 'always', 'often', 'really', 'title', 'url', 'source', 'markdown', 'content',
  // Page furniture / sign-in prompts, never offer keywords:
  'count', 'counts', 'towards', 'toward', 'daily', 'load', 'loads', 'loading',
  'busy', 'connect', 'connects', 'connected', 'google']);
const SHORT_OK = new Set(['ai', 'hr', 'mcp', 'crm', 'seo']);

/** Sales-weighted keywords from real page words. Generic filler
 *  (never/early/private) and bare lead/agent never become keywords;
 *  "lead agent" only counts when analysing Lead Agent itself (pass its
 *  website or name as context). */
export function extractKeywords(text: string, headings: string[] = [], context = ''): string[] {
  const counts = new Map<string, number>();
  const clean = stripSourceLabels(text)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ');
  const raw = (headings.join(' ') + ' ' + headings.join(' ') + ' ' + clean)
    .toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/)
    .map((w) => w.replace(/^-+|-+$/g, '')).filter(Boolean);
  const usable = (w: string) => (w.length >= 3 || SHORT_OK.has(w)) && !STOP.has(w) && !/^\d+$/.test(w);
  for (let i = 0; i < raw.length; i++) {
    const w = raw[i];
    if (usable(w) && !JUNK_KEYWORDS.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
    const next = raw[i + 1];
    if (next && usable(w) && usable(next)
      && !(JUNK_KEYWORDS.has(w) && JUNK_KEYWORDS.has(next))
      && !JUNK_KEYWORDS.has(w) && !JUNK_KEYWORDS.has(next)) {
      const bi = `${w} ${next}`;
      counts.set(bi, (counts.get(bi) ?? 0) + 2);
    }
  }
  const SALES_BOOST = ['burnout','wellbeing','wellness','hiring','recruitment','sales','marketing','leads','revenue','support','automation','analytics','security','compliance','training','booking','payments','delivery','inventory','crm','hr','employee','staff','team','teams','remote','productivity','engagement','retention','turnover','workload','mental','health','mcp','dashboard','reporting','scheduling','onboarding','customers','checkpoint','secrets'];
  const allowLeadAgent = /lead[- ]agent/i.test(context);
  const ranked = [...counts.entries()]
    .filter(([w, c]) => {
      if (JUNK_KEYWORDS.has(w)) return false;
      if (w === 'lead agent' && !allowLeadAgent) return false;
      if (w.split(' ').some((x) => JUNK_KEYWORDS.has(x))) return false;
      const sales = SALES_BOOST.some((b) => w.split(' ').includes(b));
      return c >= 2 && (sales || c >= 4) && (w.includes(' ') || sales || c >= 5);
    })
    .map(([w, c]) => [w, c + (SALES_BOOST.some((b) => w.split(' ').includes(b)) ? 4 : 0) + (w.includes(' ') ? 3 : 0)] as [string, number])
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
  const cleanText = stripSourceLabels(page.text);
  const sents = sentences(cleanText);
  const lower = cleanText.toLowerCase();

  const cleanTitle = page.title.replace(/^\s*title\s*:\s*/i, '').trim();
  const parts = cleanTitle.split(/[|–—·]/).map((x) => x.trim()).filter(Boolean);
  const shortPart = parts.find((x) => x.split(/\s+/).length <= 4 && x.length <= 60
    && !GENERIC_NAMES.has(x.toLowerCase()));
  const firstPart = (parts[0] ?? cleanTitle.split(/\s+-\s+/)[0] ?? '').trim();
  const domainName = companyNameFromDomain(website);
  const welcome = cleanTitle.match(/welcome to ([A-Z][A-Za-z0-9&.'-]*(?: [A-Z][A-Za-z0-9&.'-]*){0,3})/i)?.[1] ?? '';
  const candidate = domainName && cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, '')
      .includes(domainName.toLowerCase().replace(/[^a-z0-9]/g, ''))
    ? domainName
    : welcome || (firstPart.split(/\s+/).length <= 4 ? firstPart : (shortPart ?? ''));
  const name = cleanCompanyName(
    candidate.length >= 2 && candidate.length <= 60 ? candidate : '', website);
  if (name) evidence.push({ field: 'Name', quote: cleanTitle || name });

  const description = stripSourceLabels(page.metaDescription) ||
    sents.find((s) => s.length >= 50) || '';
  if (description) evidence.push({ field: 'Description', quote: description });

  const keywords = extractKeywords(cleanText, page.headings, `${website} ${name}`)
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

  const geos = GEO_WORDS.filter((g) => new RegExp(`\\b${g.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(cleanText));
  const geographies = [...new Set(geos)].slice(0, 4).join(', ');
  if (geographies) {
    const q = sents.find((s) => geos.some((g) => s.toLowerCase().includes(g.toLowerCase())));
    if (q) evidence.push({ field: 'Geographies', quote: q });
  }

  const competitors = new Set<string>();
  for (const m of cleanText.matchAll(/(?:alternative to|switch(?:ing)? from|migrat\w+ from|unlike|instead of)\s+([A-Z][A-Za-z0-9.]{2,30})/gi)) {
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
  const titleLine = text.match(/^\s*title\s*:\s*(.+)$/im)?.[1]?.trim() ?? '';
  const clean = stripSourceLabels(text);
  const firstLine = text.split('\n').map((l) => l.trim())
    .find((l) => l.length >= 3 && !/^(title|url source|url|source|markdown content)\s*:/i.test(l)) ?? '';
  return draftFromPage(
    { title: (titleLine || firstLine).slice(0, 80), metaDescription: '', headings: [], text: clean },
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

/** Address variants to try, in order: as typed, www / non-www, then
 *  the other scheme. bestieconnect.com.ng also tries
 *  www.bestieconnect.com.ng and the http forms. */
export function urlVariants(input: string): string[] {
  const first = normaliseUrl(input);
  const out: string[] = [];
  const add = (u: URL) => { const v = u.toString(); if (!out.includes(v)) out.push(v); };
  const base = new URL(first);
  add(base);
  const flipWww = (u: URL) => {
    const v = new URL(u.toString());
    v.hostname = v.hostname.startsWith('www.') ? v.hostname.slice(4) : `www.${v.hostname}`;
    return v;
  };
  add(flipWww(base));
  const otherScheme = new URL(first);
  otherScheme.protocol = base.protocol === 'https:' ? 'http:' : 'https:';
  add(otherScheme);
  add(flipWww(otherScheme));
  return out;
}

/** Host without www, for comparing two website addresses. '' if unusable. */
export function domainOf(value: string | null | undefined): string {
  try {
    return new URL(normaliseUrl(String(value ?? ''))).hostname.replace(/^www\./, '').toLowerCase();
  } catch { return ''; }
}
export function sameDomain(a: string | null | undefined, b: string | null | undefined): boolean {
  const da = domainOf(a); const db = domainOf(b);
  return Boolean(da && db && da === db);
}

/** A saved business profile, as already stored in the workspace. */
export interface SavedBusinessProfile {
  name?: string | null; website?: string | null; description?: string | null;
  keywords?: string[] | null; competitors?: string[] | null;
  whoUses?: string | null; whoPays?: string | null; whoDecides?: string | null;
  pains?: string | null; geographies?: string | null;
}
/** Does this typed address belong to the saved profile? Same domain, or
 *  the domain name matches the saved company name (bestieconnect.com.ng
 *  for a saved BestieConnect profile with no website saved yet). */
export function profileMatchesWebsite(
  profile: SavedBusinessProfile | null | undefined, input: string,
): boolean {
  if (!profile) return false;
  if (sameDomain(profile.website, input)) return true;
  const squash = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, '');
  const fromDomain = squash(companyNameFromDomain(input));
  return Boolean(fromDomain && profile.name && squash(profile.name) === fromDomain);
}
/** Draft from the saved profile — used when the site cannot be opened
 *  just now, so Company / What / Who are never blank for your own site. */
export function draftFromSavedProfile(
  profile: SavedBusinessProfile, website: string, note?: string,
): IcpDraft {
  const keywords = [...new Set((profile.keywords ?? []).map((k) => k.trim()).filter(Boolean))].slice(0, 15);
  return {
    name: cleanCompanyName(profile.name, website || profile.website || ''),
    website: website || profile.website || '',
    description: String(profile.description ?? '').trim()
      || (keywords.length ? `Saved setup for ${cleanCompanyName(profile.name, website || profile.website || '')}: ${keywords.slice(0, 4).join(', ')}.` : ''),
    keywords,
    competitors: (profile.competitors ?? []).filter((c) => c && !/example\.(com|org|net)/i.test(c)),
    whoUses: String(profile.whoUses ?? '').trim()
      || String(profile.whoDecides ?? '').trim()
      || String(profile.geographies ?? '').trim(),
    whoPays: String(profile.whoPays ?? '').trim(),
    whoDecides: String(profile.whoDecides ?? '').trim(),
    pains: String(profile.pains ?? '').trim(),
    geographies: String(profile.geographies ?? '').trim(),
    evidence: [{ field: 'Saved setup', quote: 'Taken from your saved business profile.' }],
    sourceNote: note ?? 'We could not open that website just now, so this draft uses your saved setup. Check it before saving.',
  };
}

/** Placeholder / parked / not-found pages are not a real homepage. */
export function isJunkPageText(text: string): boolean {
  const t = String(text ?? '').trim();
  if (t.length < 120) return true;
  return /^(company not found|page not found|404|domain (is )?parked|coming soon|under construction|this domain)/i.test(t)
    || (t.length < 600 && /\b(company not found|page not found|domain parked|coming soon)\b/i.test(t));
}

/** Read a public website draft. Tries www/non-www and https/http
 *  variants, then a plain-text reading route. If the typed site is the
 *  saved profile's own site and it cannot be opened, the draft comes
 *  from the saved profile instead of coming back empty. */
export async function fetchWebsiteDraft(
  input: string, savedProfile?: SavedBusinessProfile | null,
): Promise<IcpDraft> {
  const url = normaliseUrl(input);
  const variants = urlVariants(input);
  const origin = new URL(url).origin;

  // Site reader rules, best effort: only block on a clear blanket "no".
  const robots = await tryFetch(`${origin}/robots.txt`, 6000);
  if (robots && /user-agent:\s*\*[\s\S]{0,200}?disallow:\s*\/\s*$/im.test(robots)) {
    if (profileMatchesWebsite(savedProfile, input)) {
      return draftFromSavedProfile(savedProfile!, url,
        'That website asks tools not to read it, so this draft uses your saved setup. Check it before saving.');
    }
    throw new Error('That website asks tools not to read it. Paste its main text below instead, or type your keywords.');
  }

  let page: ParsedPage | null = null;
  let usedUrl = url;
  let note = '';
  for (const variant of variants) {
    const direct = await tryFetch(variant, 10000);
    if (direct && /<html|<!doctype/i.test(direct)) {
      const parsed = parseHtml(direct);
      if (!isJunkPageText(parsed.text)) {
        page = parsed; usedUrl = variant;
        note = `Read from ${variant}. Draft only — check it before saving.`;
        break;
      }
    }
  }
  if (!page) {
    for (const variant of variants) {
      const readable = await tryFetch(`https://r.jina.ai/${variant}`, 15000);
      if (readable && readable.length > 200) {
        const title = readable.match(/^Title:\s*(.+)$/m)?.[1]?.trim() ?? '';
        const text = stripSourceLabels(readable);
        if (!isJunkPageText(text)) {
          page = { title, metaDescription: '', headings: [], text };
          usedUrl = variant;
          note = 'We could not open the website directly, so we read its public text another way. Draft only — check it before saving.';
          break;
        }
      }
    }
  }
  if (!page) {
    if (profileMatchesWebsite(savedProfile, input)) {
      return draftFromSavedProfile(savedProfile!, url);
    }
    throw new Error('Could not read that website just now. Your saved keywords are filled in below — check them, type your keywords, or paste the main website text.');
  }

  // Best-effort extra pages (about/pricing) on the address that worked.
  const usedOrigin = new URL(usedUrl).origin;
  for (const path of ['/about', '/pricing']) {
    const extra = await tryFetch(`https://r.jina.ai/${usedOrigin}${path}`, 10000);
    if (extra && extra.length > 300 && !/404|not found/i.test(extra.slice(0, 300))) {
      page.text += ' ' + stripSourceLabels(extra);
      note += ` Also read the ${path.slice(1)} page.`;
    }
  }
  const draft = draftFromPage(page, usedUrl, note);
  // Your own site: saved setup wins over a weak/empty read. Company,
  // What, Who, website and all saved keywords are filled, never blank.
  if (profileMatchesWebsite(savedProfile, input) && savedProfile) {
    const saved = draftFromSavedProfile(savedProfile, savedProfile.website || url);
    const weak = !draft.description || draft.description.length < 25
      || !draft.whoUses || draft.keywords.length < 5
      || /not found|untitled|welcome/i.test(draft.name);
    if (weak) {
      return { ...saved, website: saved.website || url,
        sourceNote: 'We could not open that website just now, so this draft uses your saved setup. Check it, then save setup.' };
    }
    draft.name = saved.name || draft.name;
    draft.website = saved.website || draft.website;
    draft.description = draft.description || saved.description;
    draft.whoUses = draft.whoUses || saved.whoUses;
    draft.keywords = [...new Set([...saved.keywords, ...draft.keywords])].slice(0, 15);
  }
  return draft;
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
    name: cleanCompanyName(input.name, input.website ?? ''), website: input.website?.trim() ?? '',
    description: input.whatYouDo.trim(), keywords, competitors: [],
    whoUses: input.whoFor.trim(), whoPays: '', whoDecides: '',
    pains: keywords.filter((k) => PAIN_WORDS.some((p) => k.includes(p))).join(', '),
    geographies: '',
    evidence: [{ field: 'Keywords', quote: `Typed by you: ${keywords.join(', ')}` }],
    sourceNote: 'Typed by you (10-15 keywords/features). Check, save setup, then run a recommended search.',
  };
}
