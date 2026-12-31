/**
 * Approach plan for one lead, in plain words.
 * Contacts come ONLY from what is publicly stated in the proof or on the
 * lead's public page (enrichment). Nothing is ever guessed.
 */
import { cleanInline } from './markdown';
import { generateDraft } from './outreach';
import { cadenceSteps, signalStack, waterfallChecklist } from './gtm';
import type { Business, Evidence, Lead } from './types';

export interface ApproachPlan {
  who: string;
  whyRelevant: string[];
  angle: string;
  steps: string[];
  contacts: { label: string; value: string; href?: string }[];
  contactNote: string;
  authorNote: string | null;
  draft: string;
}

const WHO: Record<string, string> = {
  active_buyer: 'Actively looking to buy',
  high_intent: 'Showing strong interest',
  potential: 'Possible fit',
  grant: 'Grant opportunity',
  investor: 'Investor',
  accelerator: 'Accelerator programme',
  scholarship: 'Scholarship',
  embassy_grant: 'Embassy grant',
  partner: 'Possible partner',
};

function publicContacts(lead: Lead, evidence: Evidence[]) {
  const contacts: ApproachPlan['contacts'] = [];
  const seen = new Set<string>();
  const add = (label: string, value: string, href?: string) => {
    const key = value.toLowerCase();
    if (!value || seen.has(key)) return;
    seen.add(key);
    contacts.push({ label, value, href });
  };
  const enrichment = lead.metadata?.enrichment as
    | { emails?: string[]; description?: string; about?: string }
    | undefined;
  for (const email of enrichment?.emails ?? []) add('Email (on their public page)', email, `mailto:${email}`);
  const text = evidence.map((e) => e.quote).join(' ');
  for (const email of text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? []) {
    if (!/example\.|sentry|wixpress/i.test(email)) add('Email (stated in their post)', email.toLowerCase(), `mailto:${email.toLowerCase()}`);
  }
  for (const url of text.match(/https?:\/\/[^\s)]+/gi) ?? []) {
    const clean = url.replace(/[.,;]+$/, '');
    if (/linkedin\.com|x\.com|twitter\.com|instagram\.com|facebook\.com|github\.com|wa\.me/i.test(clean)) {
      add('Social link (in their post)', clean, clean);
    }
  }
  if (lead.website_url) add('Public page where we found them', lead.website_url, lead.website_url);
  try {
    const origin = lead.website_url ? new URL(lead.website_url).origin : '';
    const host = origin ? new URL(origin).hostname : '';
    if (origin && !/linkedin\.com|reddit\.com|news\.ycombinator\.com|g2\.com|capterra\.com|trustpilot\.com/i.test(host)) {
      add('Check official contact page', `${origin}/contact`, `${origin}/contact`);
      add('Check official about/team page', `${origin}/about`, `${origin}/about`);
    }
  } catch { /* ignore bad URL */ }
  if (lead.name && lead.kind === 'organisation') {
    const q = encodeURIComponent(`${lead.name} LinkedIn company`);
    add('Find on LinkedIn (public search)', `https://www.google.com/search?q=${q}`,
      `https://www.google.com/search?q=${q}`);
  }
  return contacts;
}

/** Plain words only in Why relevant, including old saved reasons:
 *  no server/search-engine talk and no score arithmetic. */
export function plainReason(text: string): string {
  return cleanInline(text)
    .replace(/^found via server search[.:]?\s*/i, '')
    .replace(/\bserver[- ]side search\b/gi, 'wider web search')
    .replace(/\bserver search\b/gi, 'wider web search')
    .replace(/\brelevance \+\d+:\s*matches\b/gi, 'Matches your offer:')
    .replace(/\b(intent|problem|recency|geography|authority|purchasing) \+\d+:\s*/gi,
      (_m, w: string) => ({ intent: 'They want help: ', problem: 'Pain they mention: ',
        recency: 'How fresh: ', geography: 'Place: ', authority: 'Decision role: ',
        purchasing: 'Buying signal: ' }[w.toLowerCase()] ?? ''))
    .replace(/\b(exa[-_ ]?mcp|exa|api|scraping|scrape[sd]?|403|cors|html)\b/gi, 'web search')
    .replace(/\s{2,}/g, ' ').trim()
    .replace(/^./, (c) => c.toUpperCase());
}

export function approachPlan(
  lead: Lead,
  evidence: Evidence[],
  business: Business | null | undefined,
  senderName?: string | null,
): ApproachPlan {
  const name = cleanInline(lead.name) || 'This lead';
  const kind = lead.kind === 'organisation' ? 'Company / organisation'
    : lead.kind === 'opportunity' ? 'Opportunity' : 'Person';
  const who = `${kind}${lead.classification ? ` — ${WHO[lead.classification] ?? cleanInline(lead.classification.replaceAll('_', ' '))}` : ''}${lead.country ? ` · ${cleanInline(lead.country)}` : ''}${lead.industry ? ` · ${cleanInline(lead.industry)}` : ''}`;

  const reasons = ((lead.score_breakdown as { reasons?: string[] })?.reasons ?? [])
    .map((r) => plainReason(r)).filter(Boolean).slice(0, 4);
  const whyRelevant = reasons.length ? reasons : [
    evidence[0]
      ? `They said publicly: “${cleanInline(evidence[0].quote).slice(0, 180)}”`
      : 'Found by your search with public proof attached.',
    lead.score !== null ? `Score ${lead.score}/100 for fit and freshness.` : 'Score not set yet.',
  ];

  const bizName = cleanInline(business?.name ?? '') || 'your business';
  const keywords = (business?.keywords ?? []).map(cleanInline).filter(Boolean).slice(0, 3);
  const pains = cleanInline(business?.icp?.pains ?? '');
  const complaint = /unhappy|switching|alternative|frustrated|bad review/i
    .test(evidence.map((e) => e.quote).join(' '));
  const angle = complaint
    ? `Sales angle: they are unhappy with their current tool. Lead with help, not a pitch — offer ${bizName} as the calmer alternative${keywords.length ? ` for ${keywords.join(', ')}` : ''}, and ask what is not working.`
    : lead.classification === 'partner'
      ? `Partnership angle: offer a simple win-win — ${bizName}${keywords.length ? ` (${keywords.join(', ')})` : ''} for their audience, and ask who handles partnerships.`
      : `Sales angle: connect what they asked for to ${bizName}${keywords.length ? ` — ${keywords.join(', ')}` : ''}${pains ? `. Speak to this pain: ${pains}` : ''}. One small next step, no pressure.`;

  const contacts = publicContacts(lead, evidence);
  const hasDirect = contacts.some((c) => c.label.startsWith('Email') || c.label.startsWith('Social'));
  const stack = signalStack(evidence.map((e) => e.quote).join(' '));
  const steps = [
    stack.whyNow,
    'Contact waterfall (public routes only): ' + waterfallChecklist(
      contacts.some((c) => c.label.startsWith('Email')),
      contacts.some((c) => c.label.startsWith('Social')),
      Boolean(lead.website_url)).join(' '),
    ...cadenceSteps(hasDirect),
  ];

  const author = cleanInline(String(lead.metadata?.author ?? ''));
  const title = cleanInline(String(lead.metadata?.title ?? ''));
  const authorNote = author || title
    ? `${title ? `From: “${title}”. ` : ''}${author ? `Written by ${author} — approach the author first; if it is a company article, ask the author who owns partnerships or buying.` : 'If this is an article, approach the author first and ask who owns partnerships or buying.'}`
    : null;

  const draft = generateDraft({
    leadName: name,
    evidenceQuote: evidence[0]?.quote ?? null,
    evidenceUrl: evidence[0]?.url ?? lead.website_url,
    businessName: business?.name,
    businessDescription: business?.description,
    keywords: business?.keywords,
    senderName,
    tone: 'friendly',
    channel: hasDirect && contacts[0]?.label.startsWith('Email') ? 'email' : 'other_manual',
  }).body;

  return {
    who,
    whyRelevant,
    angle,
    steps,
    contacts,
    contactNote: hasDirect
      ? 'Only contacts they published themselves. Nothing guessed.'
      : 'No public email or social link stated — none guessed.',
    authorNote,
    draft,
  };
}
