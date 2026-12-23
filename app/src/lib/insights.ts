/**
 * Predictions (confidence-labelled, never guarantees), public-page lead
 * enrichment extraction, and cross-source dedup keys.
 */
import { cleanInline, stripMarkdown } from './markdown';

export interface Prediction {
  label: 'Likely to engage' | 'Possible' | 'Unlikely for now';
  confidence: 'high' | 'medium' | 'low';
  reason: string;
}

/** Rule-based, evidence-count aware. A label, not a promise. */
export function predictLead(input: {
  score: number | null; evidenceCount: number; sourceCount: number;
  lastSeenAt?: string | null; now?: Date;
}): Prediction {
  const score = input.score ?? 0;
  const days = input.lastSeenAt
    ? ((input.now ?? new Date()).getTime() - new Date(input.lastSeenAt).getTime()) / 86_400_000
    : null;
  const fresh = days !== null && days <= 14;
  const confidence: Prediction['confidence'] =
    input.evidenceCount >= 3 && input.sourceCount >= 2 ? 'high'
      : input.evidenceCount >= 2 || input.sourceCount >= 2 ? 'medium' : 'low';
  const label: Prediction['label'] =
    score >= 65 && fresh ? 'Likely to engage'
      : score >= 45 ? 'Possible' : 'Unlikely for now';
  return {
    label, confidence,
    reason: `Score ${score}/100, ${input.evidenceCount} evidence item(s) from ` +
      `${input.sourceCount} source(s)${days === null ? ', date unknown' : `, last seen ${Math.max(0, Math.round(days))}d ago`}. ` +
      'Prediction only — not a guarantee.',
  };
}

/** Cross-source dedup: same domain+name or same normalised URL = one lead. */
export function crossSourceKey(input: { name: string; url?: string | null }): string {
  let host = '';
  try { host = input.url ? new URL(input.url).hostname.replace(/^www\./, '') : ''; } catch { host = ''; }
  const name = cleanInline(input.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return host ? `domain:${host}:${name.slice(0, 60)}` : `name:${name.slice(0, 80)}`;
}

export interface Enrichment {
  title: string; description: string; emails: string[];
  keywords: string[]; about: string;
}

/** Extract only what a public page itself states. No guessed contacts:
 *  emails are only those printed on the page. */
export function enrichFromPage(htmlOrText: string): Enrichment {
  const raw = htmlOrText ?? '';
  const title = cleanInline(raw.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]
    ?? raw.match(/^Title:\s*(.+)$/m)?.[1] ?? '');
  const description = cleanInline(
    raw.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)?.[1]
    ?? raw.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i)?.[1] ?? '');
  const text = stripMarkdown(raw.replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '));
  const emails = [...new Set(
    (text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) ?? [])
      .map((e) => e.toLowerCase())
      .filter((e) => !/example\.|sentry|wixpress/.test(e)),
  )].slice(0, 5);
  const stop = new Set('the and for with your our are that this from into all can will has have not you'.split(' '));
  const freq = new Map<string, number>();
  for (const w of text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/)) {
    if (w.length >= 5 && !stop.has(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
  }
  const keywords = [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([w]) => w);
  const aboutMatch = text.match(/[^.]{0,80}\b(about us|we help|we build|our mission)\b[^.]{0,220}\./i);
  return {
    title, description, emails, keywords,
    about: aboutMatch ? cleanInline(aboutMatch[0]).slice(0, 300) : '',
  };
}
