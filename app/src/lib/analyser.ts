// S6: SEO / AI-visibility analyser v1 (rule-based checklist, evidence-first).
// Transparent scoring: every check shows pass/warn/fail/unknown + evidence.
// Unknown (couldn't read it from the browser) is EXCLUDED from the score —
// never counted as a failure. No ranking guarantees, no fake endorsements.
import { decodeEntities, extractKeywords, isJunkPageText, normaliseUrl, parseHtml, stripSourceLabels, urlVariants } from './icpExtract';
import { formatDate, plural } from './format';

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'unknown';
export interface Check {
  id: string; category: string; label: string; status: CheckStatus;
  evidence: string; fix: string; effort: 'quick' | 'medium' | 'bigger';
  weight: number; // points within category
}
export interface CategoryScore { category: string; score: number | null; earned: number; possible: number }
export interface GithubReport {
  repo: string; url: string; description: string; topics: string[];
  homepage: string; license: string; stars: number; forks: number;
  readmeChars: number; checks: Check[]; score: number | null;
}
export interface SiteReport {
  url: string; analysedAt: string; sourceNote: string;
  title: string; metaDescription: string; keywords: string[];
  checks: Check[]; categories: CategoryScore[]; score: number | null;
  actions: Check[]; github: GithubReport | null;
}

const strip = (h: string) => decodeEntities(h.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const meta = (html: string, key: string) => {
  const re1 = new RegExp(`<meta[^>]+(?:name|property)=["']${key}["'][^>]+content=["']([^"']*)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:name|property)=["']${key}["']`, 'i');
  return decodeEntities((html.match(re1)?.[1] ?? html.match(re2)?.[1] ?? '').trim());
};

export interface ProbeResult { llms: boolean | null; robots: boolean | null; sitemap: boolean | null; robotsText?: string }

const ALIGN_STOP = new Set(('the and for with your you our are that this from into per all any can will has have not but who what when how why get use using used help helps make made ').split(' '));
export function alignmentTerms(text: string): string[] {
  const seen = new Set<string>(); const out: string[] = [];
  for (const w of text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/)) {
    const term = w.replace(/^-+|-+$/g, '');
    if (term.length >= 4 && !ALIGN_STOP.has(term) && !seen.has(term)) { seen.add(term); out.push(term); }
  }
  return out;
}
/** Title/meta words vs H1/body words: matched + missing evidence terms. */
export function keywordAlignment(title: string, metaDescription: string, h1s: string[], body: string) {
  const headTerms = alignmentTerms(`${title} ${metaDescription}`);
  const pageText = `${h1s.join(' ')} ${body}`.toLowerCase();
  const has = (term: string) => new RegExp(`(^|[^a-z0-9])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(pageText);
  const matched = headTerms.filter(has);
  const missing = headTerms.filter((term) => !has(term));
  return { headTerms, matched, missing };
}

export function analyseHtml(url: string, html: string, probes: ProbeResult, sourceNote: string, now = new Date(), htmlKnown = true): SiteReport {
  const page = parseHtml(html);
  const checks: Check[] = [];
  const add = (c: Check) => checks.push(c);
  const isHtml = htmlKnown && /<html|<!doctype|<head|<title/i.test(html);
  const unknownIf = (cond: boolean): CheckStatus | null => (!isHtml ? 'unknown' : cond ? 'pass' : null);

  add({ id: 'https', category: 'SEO basics', label: 'HTTPS', weight: 10, effort: 'medium',
    status: url.startsWith('https://') ? 'pass' : 'fail',
    evidence: url, fix: 'Serve the site over HTTPS and redirect http to https.' });

  const tLen = page.title.length;
  add({ id: 'title', category: 'SEO basics', label: 'Page title', weight: 15, effort: 'quick',
    status: unknownIf(tLen >= 15 && tLen <= 65) ?? (tLen ? 'warn' : 'fail'),
    evidence: page.title ? `"${page.title}" (${tLen} chars)` : 'No page title found',
    fix: 'Write a clear 15–65 character title: what it is + who it is for.' });

  const realMeta = meta(html, 'description');
  const dLen = realMeta.length;
  add({ id: 'meta-desc', category: 'SEO basics', label: 'Search description', weight: 15, effort: 'quick',
    status: unknownIf(dLen >= 70 && dLen <= 170) ?? (dLen ? 'warn' : 'fail'),
    evidence: realMeta ? `"${realMeta.slice(0, 180)}" (${dLen} chars)` : 'No search description found',
    fix: 'Add a 70–170 character search description saying what, who, and the main benefit.' });

  const canonical = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i)?.[1] ?? html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i)?.[1] ?? '';
  add({ id: 'canonical', category: 'SEO basics', label: 'Preferred page link', weight: 10, effort: 'quick',
    status: unknownIf(!!canonical) ?? 'fail', evidence: canonical || 'No preferred page link set',
    fix: 'Set the preferred link for this page so search tools use one address.' });

  add({ id: 'viewport', category: 'SEO basics', label: 'Mobile view setting', weight: 10, effort: 'quick',
    status: unknownIf(/<meta[^>]+name=["']viewport["']/i.test(html)) ?? 'fail',
    evidence: /name=["']viewport["']/i.test(html) ? 'Mobile view setting present' : 'No mobile view setting',
    fix: 'Add the mobile view setting so the page fits phone screens.' });

  const lang = html.match(/<html[^>]+lang=["']([^"']+)["']/i)?.[1] ?? '';
  add({ id: 'lang', category: 'SEO basics', label: 'Language declared', weight: 5, effort: 'quick',
    status: unknownIf(!!lang) ?? 'warn', evidence: lang ? `Page language: ${lang}` : 'Page language not declared',
    fix: 'Declare the page language (for example English).' });

  const h1s = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => strip(m[1])).filter(Boolean);
  add({ id: 'h1', category: 'SEO basics', label: 'One clear main heading', weight: 15, effort: 'quick',
    status: unknownIf(h1s.length === 1) ?? (h1s.length ? 'warn' : 'fail'),
    evidence: h1s.length ? `${plural(h1s.length, 'main heading')}: ${h1s.slice(0, 3).join(' | ')}` : 'No main heading found',
    fix: 'Use exactly one main heading that plainly says what the product or page is.' });

  const imgs = [...html.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
  const withAlt = imgs.filter((i) => /alt=["'][^"']+["']/i.test(i)).length;
  add({ id: 'img-alt', category: 'SEO basics', label: 'Image descriptions', weight: 10, effort: 'medium',
    status: !isHtml ? 'unknown' : imgs.length === 0 ? 'pass' : withAlt / imgs.length >= 0.8 ? 'pass' : withAlt ? 'warn' : 'fail',
    evidence: imgs.length ? `${withAlt}/${imgs.length} images have a written description` : 'No images on this page',
    fix: 'Give meaningful images a short written description (helps search and accessibility).' });

  const links = [...html.matchAll(/<a\b[^>]+href=["']([^"']+)["']/gi)].map((m) => m[1]);
  const internal = links.filter((l) => { try { return new URL(l, url).hostname === new URL(url).hostname; } catch { return false; } }).length;
  add({ id: 'links', category: 'SEO basics', label: 'Internal links', weight: 10, effort: 'medium',
    status: unknownIf(internal >= 5) ?? (internal ? 'warn' : 'fail'),
    evidence: `${internal} internal / ${links.length} total links on page`,
    fix: 'Link to your key pages (features, pricing, about, contact) with descriptive text.' });

  // Social / sharing
  const ogT = meta(html, 'og:title'), ogD = meta(html, 'og:description'), ogI = meta(html, 'og:image');
  add({ id: 'og', category: 'Sharing preview', label: 'Sharing title and description', weight: 50, effort: 'quick',
    status: unknownIf(!!ogT && !!ogD) ?? (ogT || ogD ? 'warn' : 'fail'),
    evidence: `Sharing title ${ogT ? 'yes' : 'no'}, sharing description ${ogD ? 'yes' : 'no'}`,
    fix: 'Add a sharing title and description so shared links show a clear preview.' });
  add({ id: 'og-image', category: 'Sharing preview', label: 'Sharing image', weight: 30, effort: 'medium',
    status: unknownIf(!!ogI) ?? 'fail', evidence: ogI || 'No sharing image',
    fix: 'Add a wide sharing image so links shared on social or chat look trustworthy.' });
  const tw = meta(html, 'twitter:card');
  add({ id: 'twitter-card', category: 'Sharing preview', label: 'X sharing card', weight: 20, effort: 'quick',
    status: unknownIf(!!tw) ?? 'warn', evidence: tw ? 'X sharing card set' : 'No X sharing card set',
    fix: 'Add an X sharing card (it can reuse the sharing image).' });

  // Structured data / AI readiness
  const ldBlocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const ldTypes: string[] = []; let ldValid = 0;
  for (const b of ldBlocks) {
    try {
      const parsed = JSON.parse(b.trim());
      ldValid++;
      const items = Array.isArray(parsed) ? parsed : [parsed, ...(parsed['@graph'] ?? [])];
      for (const it of items) if (it?.['@type']) ldTypes.push(String(it['@type']));
    } catch { /* invalid JSON-LD counts below */ }
  }
  add({ id: 'jsonld', category: 'AI-search readiness', label: 'Structured details for search and AI', weight: 25, effort: 'medium',
    status: !isHtml ? 'unknown' : ldValid && ldTypes.length ? 'pass' : 'fail',
    evidence: ldBlocks.length ? `${ldValid}/${ldBlocks.length} valid ${ldBlocks.length === 1 ? 'block' : 'blocks'}; kinds: ${[...new Set(ldTypes)].join(', ') || 'none'}` : 'No structured details found',
    fix: 'Add structured details about your organisation and product so search and AI tools can identify you correctly.' });

  const faqSchema = ldTypes.some((t) => /faq/i.test(t));
  const faqContent = /\b(faq|frequently asked questions|common questions)\b/i.test(page.text) || page.headings.filter((h) => h.trim().endsWith('?')).length >= 3;
  const questionHeadings = page.headings.filter((h) => h.trim().endsWith('?')).length;
  add({ id: 'faq', category: 'AI-search readiness', label: 'Questions and answers section (important for AI answers)', weight: 20, effort: 'medium',
    status: !isHtml ? 'unknown' : faqSchema || faqContent ? 'pass' : 'fail',
    evidence: faqSchema
      ? `Questions-and-answers details present${questionHeadings ? `, ${plural(questionHeadings, 'question heading')}` : ''}`
      : faqContent
        ? `Questions found on the page (${plural(questionHeadings, 'question heading')})`
        : 'No questions-and-answers section found on this page',
    fix: 'Add a visible questions-and-answers section answering 5-8 real buyer questions (what, who for, price, how to start, privacy).' });

  const probe = (id: string, label: string, val: boolean | null, weight: number, fix: string, file: string) =>
    add({ id, category: 'AI-search readiness', label, weight, effort: 'quick',
      status: val === null ? 'unknown' : val ? 'pass' : 'fail',
      evidence: val === null ? `Could not check ${file} from here` : val ? `${file} found` : `${file} not found`,
      fix });
  probe('llms', 'AI guide file (llms.txt)', probes.llms, 20, 'Add /llms.txt: plain summary of what you do, key pages and docs links for AI assistants.', 'llms.txt');
  probe('robots', 'Search reader rules (robots.txt)', probes.robots, 15, 'Add /robots.txt allowing search/AI crawlers you want, pointing to your sitemap.', 'robots.txt');
  probe('sitemap', 'Page list for search (sitemap)', probes.sitemap, 15, 'Add /sitemap.xml listing key pages and reference it in robots.txt.', 'sitemap.xml');
  if (probes.robotsText && /user-agent:\s*(gptbot|claudebot|perplexitybot|google-extended)[^\n]*(\n[^\n]*)*?\ndisallow:\s*\/\s*($|\n)/i.test(probes.robotsText)) {
    add({ id: 'ai-crawlers', category: 'AI-search readiness', label: 'AI readers not blocked', weight: 10, effort: 'quick',
      status: 'warn', evidence: 'Your search reader rules appear to block at least one AI reader',
      fix: 'Only block AI readers on purpose — blocking them removes you from AI answers.' });
  }

  else add({ id: 'ai-crawlers', category: 'AI-search readiness', label: 'AI readers not blocked', weight: 10, effort: 'quick',
    status: probes.robotsText ? 'pass' : 'unknown', evidence: probes.robotsText ? 'Search reader rules read; no full AI reader block found' : 'Search reader rules could not be read', fix: 'Only block AI readers on purpose.' });
  // Clarity / entity
  const keywords = extractKeywords(page.text, page.headings, `${url} ${page.title}`);
  const headText = `${page.title} ${page.metaDescription} ${h1s.join(' ')}`.toLowerCase();
  const kwInHead = keywords.filter((k) => headText.includes(k.split(' ')[0]));
  add({ id: 'keyword-clarity', category: 'Content clarity', label: 'Topic clarity (title and heading match page)', weight: 30, effort: 'quick',
    status: !isHtml ? 'unknown' : kwInHead.length >= 2 ? 'pass' : kwInHead.length === 1 ? 'warn' : 'fail',
    evidence: `Top page terms: ${keywords.slice(0, 6).join(', ') || 'none'}; in title, description or main heading: ${kwInHead.join(', ') || 'none'}`,
    fix: 'Make the title, search description and main heading use the same plain words your buyers would search.' });

  const bodyOnly = page.text.split(page.title).join(' ').split(page.metaDescription).join(' ');
  const align = keywordAlignment(page.title, page.metaDescription, h1s, bodyOnly);
  add({ id: 'keyword-alignment', category: 'Content clarity',
    label: 'Title words match heading and page words', weight: 30, effort: 'quick',
    status: !isHtml || align.headTerms.length === 0 ? 'unknown'
      : align.matched.length >= 3 && align.missing.length <= align.matched.length ? 'pass'
      : align.matched.length >= 1 ? 'warn' : 'fail',
    evidence: align.headTerms.length
      ? `Title and description terms: ${align.headTerms.slice(0, 10).join(', ')}. Also on page: ${align.matched.join(', ') || 'none'}. Not on page: ${align.missing.join(', ') || 'none'}. Main heading: ${h1s[0] ?? 'none'}`
      : 'No title or description terms to compare (missing or unreadable)',
    fix: 'Use the same plain words in the title, search description, main heading and first paragraph — if the title promises "burnout prevention", the page itself must say those words.' });

  const words = page.text.split(/\s+/).filter(Boolean).length;
  add({ id: 'content-depth', category: 'Content clarity', label: 'Enough explanatory content', weight: 25, effort: 'bigger',
    status: words >= 300 ? 'pass' : words >= 120 ? 'warn' : 'fail',
    evidence: `~${words} words of readable text on this page`,
    fix: 'Explain what it is, who it is for, how it works and proof — thin pages are hard for search/AI to recommend.' });

  const findable = (label: string, re: RegExp, weight: number, fix: string) =>
    add({ id: label.toLowerCase().replace(/\W+/g, '-'), category: 'Content clarity', label, weight, effort: 'medium',
      status: unknownIf(re.test(page.text) || re.test(html)) ?? 'warn',
      evidence: re.test(page.text) || re.test(html) ? 'Found on page/links' : 'Not found on this page',
      fix });
  findable('Contact findable', /(contact|@[\w-]+\.[\w.]+|mailto:)/i, 15, 'Make a contact email/page easy to find — trust signal for buyers and AI answers.');
  findable('Pricing or how-to-start findable', /(pricing|price|per month|\/month|free plan|get started|sign up|book a demo)/i, 15, 'Show pricing or a clear how-to-start path; hiding it loses ready buyers.');
  findable('About / who-we-are findable', /(about us|our story|founded|team)/i, 15, 'Add an About section/page: who you are, where, and why you built this (entity clarity).');

  const categories = scoreCategories(checks);
  return {
    url, analysedAt: now.toISOString(), sourceNote, title: page.title,
    metaDescription: page.metaDescription, keywords, checks, categories,
    score: analyserScore(checks), actions: prioritiseActions(checks), github: null,
  };
}

export function scoreCategories(checks: Check[]): CategoryScore[] {
  const by = new Map<string, CategoryScore>();
  for (const c of checks) {
    const cat = by.get(c.category) ?? { category: c.category, score: null, earned: 0, possible: 0 };
    if (c.status !== 'unknown') {
      cat.possible += c.weight;
      cat.earned += c.status === 'pass' ? c.weight : c.status === 'warn' ? c.weight / 2 : 0;
    }
    by.set(c.category, cat);
  }
  for (const cat of by.values()) cat.score = cat.possible ? Math.round((cat.earned / cat.possible) * 100) : null;
  return [...by.values()];
}
export function overallScore(categories: CategoryScore[]): number | null {
  const scored = categories.filter((c) => c.score !== null);
  if (!scored.length) return null;
  return Math.round(scored.reduce((s, c) => s + (c.score ?? 0), 0) / scored.length);
}
/** Headline score from ALL checks: pass = full, warning = half, fail or
 *  not checked = none. 5 passed of 24 can never read as 100/100. */
export function analyserScore(checks: Check[]): number | null {
  if (!checks.length) return null;
  const earned = checks.reduce((sum, c) => sum + c.weight * (c.status === 'pass' ? 1 : c.status === 'warn' ? 0.5 : 0), 0);
  const possible = checks.reduce((sum, c) => sum + c.weight, 0);
  return possible ? Math.round((earned / possible) * 100) : null;
}
export function scoreHeadline(checks: Check[]): {
  score: number | null; passed: number; warnings: number; failed: number;
  notChecked: number; readable: number; total: number; label: string;
} {
  const passed = checks.filter((c) => c.status === 'pass').length;
  const warnings = checks.filter((c) => c.status === 'warn').length;
  const failed = checks.filter((c) => c.status === 'fail').length;
  const notChecked = checks.filter((c) => c.status === 'unknown').length;
  const readable = checks.length - notChecked;
  const score = analyserScore(checks);
  // Plain basis first: "5 of 5 readable checks passed · 19 could not be
  // read". A /100 score is only shown when every check could be read,
  // so 5 passed of 24 can never read as 100/100.
  const label = !checks.length ? 'Not scored yet'
    : notChecked > 0
      ? `${passed} of ${plural(readable, 'readable check')} passed · ${notChecked} could not be read`
        + (warnings ? ` · ${plural(warnings, 'warning')}` : '')
        + (failed ? ` · ${plural(failed, 'check')} to fix` : '')
      : `${score}/100 — ${passed} of ${plural(checks.length, 'check')} passed`
        + (warnings ? `, ${plural(warnings, 'warning')}` : '');
  return { score, passed, warnings, failed, notChecked, readable, total: checks.length, label };
}

export function prioritiseActions(checks: Check[]): Check[] {
  const rank = (c: Check) => (c.status === 'fail' ? 0 : c.status === 'warn' ? 1 : 2) * 10
    + (c.effort === 'quick' ? 0 : c.effort === 'medium' ? 1 : 2);
  return checks.filter((c) => c.status === 'fail' || c.status === 'warn')
    .sort((a, b) => rank(a) - rank(b) || b.weight - a.weight);
}

export function parseGithubRepo(input: string): { owner: string; repo: string } | null {
  const m = input.trim().match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#]|$)/i)
    ?? input.trim().match(/^([\w.-]+)\/([\w.-]+)$/);
  return m ? { owner: m[1], repo: m[2] } : null;
}

export function analyseGithubData(repo: string, data: Record<string, unknown>, readme: string): GithubReport {
  const topics = Array.isArray(data.topics) ? (data.topics as string[]) : [];
  const description = String(data.description ?? '');
  const license = (data.license as { spdx_id?: string } | null)?.spdx_id ?? '';
  const checks: Check[] = [];
  const add = (c: Check) => checks.push(c);
  add({ id: 'gh-desc', category: 'GitHub', label: 'Repo description', weight: 25, effort: 'quick',
    status: description.length >= 30 ? 'pass' : description ? 'warn' : 'fail',
    evidence: description || 'No description set', fix: 'Set a one-line description with searchable keywords (what + who).' });
  add({ id: 'gh-topics', category: 'GitHub', label: 'Topics (3+)', weight: 20, effort: 'quick',
    status: topics.length >= 3 ? 'pass' : topics.length ? 'warn' : 'fail',
    evidence: topics.length ? topics.join(', ') : 'No topics set',
    fix: 'Add 3–10 topics buyers/developers would browse (e.g. mcp, ai-agents, security).' });
  add({ id: 'gh-homepage', category: 'GitHub', label: 'Homepage link', weight: 15, effort: 'quick',
    status: data.homepage ? 'pass' : 'warn', evidence: String(data.homepage || 'No homepage set'),
    fix: 'Set the repo homepage to your product/docs site.' });
  add({ id: 'gh-license', category: 'GitHub', label: 'Licence', weight: 15, effort: 'quick',
    status: license && license !== 'NOASSERTION' ? 'pass' : 'warn',
    evidence: license || 'No licence detected', fix: 'Add a LICENSE file so users know they may use it.' });
  const hasInstall = /(install|getting started|quick ?start|usage|npm |pip |docker)/i.test(readme);
  add({ id: 'gh-readme', category: 'GitHub', label: 'README explains + install/usage', weight: 25, effort: 'medium',
    status: readme.length >= 800 && hasInstall ? 'pass' : readme.length >= 200 ? 'warn' : 'fail',
    evidence: `README ~${readme.length} chars${hasInstall ? ', has install/usage section' : ', no install/usage wording found'}`,
    fix: 'README: what it is, who for, install, quick example, licence, links. No fake stars/claims.' });
  return {
    repo, url: String(data.html_url ?? `https://github.com/${repo}`), description, topics,
    homepage: String(data.homepage ?? ''), license,
    stars: Number(data.stargazers_count ?? 0), forks: Number(data.forks_count ?? 0),
    readmeChars: readme.length, checks, score: analyserScore(checks),
  };
}

// ---- fetching (browser, public only) ----
async function fetchText(url: string, timeoutMs = 12000): Promise<{ ok: boolean; text: string; status: number; finalUrl?: string } | null> {
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    const res = await fetch(url, { signal: ctl.signal, redirect: 'follow', cache: 'no-store' });
    clearTimeout(timer);
    return { ok: res.ok, text: (await res.text()).slice(0, 800_000), status: res.status, finalUrl: res.url || url };
  } catch { return null; }
}

export async function probeFile(origin: string, file: string): Promise<{ found: boolean | null; text?: string }> {
  const direct = await fetchText(`${origin}/${file}`, 7000);
  if (direct) {
    if (direct.ok && direct.text.trim().length > 10 && !/<html/i.test(direct.text.slice(0, 200))) {
      return { found: true, text: direct.text };
    }
    if (direct.status === 404) return { found: false };
  }
  const readable = await fetchText(`https://r.jina.ai/${origin}/${file}`, 12000);
  const shapeOk = (txt: string) => file === 'sitemap.xml' ? /<urlset|<sitemapindex/i.test(txt)
    : file === 'robots.txt' ? /user-agent\s*:/i.test(txt) : txt.trim().length > 40;
  if (readable?.ok && shapeOk(readable.text) && !/404|not found/i.test(readable.text.slice(0, 200))) {
    return { found: true, text: readable.text };
  }
  return { found: direct?.status === 404 ? false : null };
}

export async function analyseWebsite(input: string, pasted = ''): Promise<SiteReport> {
  const url = normaliseUrl(input);
  const parsed = new URL(url);
  // Probe llms/robots/sitemap at the site root; for subpath sites
  // (e.g. user.github.io/project/) also honour the project folder.
  const basePath = parsed.pathname.replace(/\/[^/]*\.[a-z0-9]+$/i, '').replace(/\/$/, '');
  const origin = parsed.origin + (basePath && basePath !== '/' ? basePath : '');
  const robotsProbe = await probeFile(origin, 'robots.txt');
  if (robotsProbe.text && /user-agent:\s*\*[\s\S]{0,200}?disallow:\s*\/\s*$/im.test(robotsProbe.text) && !pasted) {
    throw new Error('That website asks tools not to read it. Paste its main text below instead.');
  }
  const [llms, sitemap] = await Promise.all([probeFile(origin, 'llms.txt'), probeFile(origin, 'sitemap.xml')]);
  const probes: ProbeResult = { llms: llms.found, robots: robotsProbe.found, sitemap: sitemap.found, robotsText: robotsProbe.text };

  if (pasted.trim()) {
    const isHtml = /<html|<!doctype|<head|<title/i.test(pasted);
    return analyseHtml(url, isHtml ? pasted : `<html><body>${pasted}</body></html>`, probes,
      isHtml ? 'Analysed from the page copy you pasted; the AI guide, reader rules and page list were checked live.' : 'Analysed from text you pasted — checks that need the full page copy are marked as could not be checked, not failed.', new Date(), isHtml);
  }
  // Try the address as typed, then www/non-www and the other scheme.
  for (const variant of urlVariants(input)) {
    const direct = await fetchText(variant, 12000);
    if (direct?.ok && /<html|<!doctype/i.test(direct.text)
      && !isJunkPageText(parseHtml(direct.text).text)) {
      const finalUrl = direct.finalUrl || variant;
      return analyseHtml(finalUrl, direct.text, probes, `Read from ${finalUrl} on ${formatDate(new Date())}. The title and description below are what that page shows.`);
    }
  }
  let readable: Awaited<ReturnType<typeof fetchText>> = null;
  for (const variant of urlVariants(input)) {
    const attempt = await fetchText(`https://r.jina.ai/${variant}`, 15000);
    if (attempt?.ok && attempt.text.length > 200 && !isJunkPageText(stripSourceLabels(attempt.text))) {
      readable = attempt; break;
    }
  }
  if (readable?.ok && readable.text.length > 200) {
    const title = readable.text.match(/^Title:\s*(.+)$/m)?.[1]?.trim() ?? '';
    const html = `<html><head><title>${title}</title></head><body>${stripSourceLabels(readable.text)}</body></html>`;
    const report = analyseHtml(url, html, probes,
      `This site would not let us read it directly, so we read its plain text on ${formatDate(new Date())}. Checks that need the full page copy are marked as could not be checked, not failed — paste the page copy for exact title and description.`);
    // Title came from readable service; HTML-only checks must not fail on synthetic shell.
    report.checks = report.checks.map((c) =>
      ['canonical', 'viewport', 'lang', 'h1', 'img-alt', 'links', 'og', 'og-image', 'twitter-card', 'jsonld', 'meta-desc', 'keyword-alignment', 'faq', 'keyword-clarity', 'content-depth', 'contact-findable', 'pricing-or-how-to-start-findable', 'about-who-we-are-findable', ...(title ? [] : ['title'])].includes(c.id)
        ? { ...c, status: 'unknown' as CheckStatus, evidence: 'Could not read the full page copy from here, so this could not be checked (not missing) — paste the page copy to check the exact value.' }
        : c);
    report.categories = scoreCategories(report.checks);
    report.score = analyserScore(report.checks);
    report.actions = prioritiseActions(report.checks);
    return report;
  }
  throw new Error('Could not read that website just now. Paste its main text below, or check the address and try again.');
}

export async function analyseGithub(input: string): Promise<GithubReport> {
  const parsed = parseGithubRepo(input);
  if (!parsed) throw new Error('Paste a GitHub repo URL like https://github.com/owner/repo');
  const base = `https://api.github.com/repos/${parsed.owner}/${parsed.repo}`;
  const res = await fetchText(base, 12000);
  if (!res?.ok) throw new Error(`Could not read ${parsed.owner}/${parsed.repo} on GitHub (it may be private, missing, or busy — try again shortly).`);
  const data = JSON.parse(res.text) as Record<string, unknown>;
  let readme = '';
  const rm = await fetchText(`${base}/readme`, 12000);
  if (rm?.ok) {
    try {
      const j = JSON.parse(rm.text) as { content?: string; encoding?: string };
      if (j.content && j.encoding === 'base64') readme = atob(j.content.replace(/\n/g, ''));
    } catch { /* readme stays empty, check reports it */ }
  }
  return analyseGithubData(`${parsed.owner}/${parsed.repo}`, data, readme);
}

export const ANALYSER_EXPORT_COLUMNS = ['url', 'analysed_at', 'category', 'check', 'status', 'evidence', 'fix', 'effort'];
export function analyserExportRows(report: SiteReport): Record<string, string>[] {
  const rows = report.checks.map((c) => ({
    url: report.url, analysed_at: formatDate(report.analysedAt), category: c.category, check: c.label,
    status: c.status, evidence: c.evidence, fix: c.fix, effort: c.effort,
  }));
  if (report.github) {
    for (const c of report.github.checks) rows.push({
      url: report.github.url, analysed_at: formatDate(report.analysedAt), category: c.category, check: c.label,
      status: c.status, evidence: c.evidence, fix: c.fix, effort: c.effort,
    });
  }
  return rows;
}
