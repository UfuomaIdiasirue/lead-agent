import type { Signal } from './predictions';
import type { Lead } from './types';

export interface EvolveInput {
  leads: Lead[]; signals: Signal[];
  feedback: { relevant: number; notRelevant: number; wrongAudience: number };
  searchesRun?: number;
  /** Canonical hot count from the shared lead dataset. */
  hotCount?: number;
}
export interface EvolveSuggestion { id: string; title: string; why: string; action: string; href: string }

/** Lead Agent teaching itself: suggestions from real results only.
 *  Nothing changes until the user approves (approve tick in UI). */
export function evolveSuggestions(input: EvolveInput): EvolveSuggestion[] {
  const out: EvolveSuggestion[] = [];
  const stages = (s: string) => input.leads.filter((l) => l.stage === s).length;
  const hot = input.hotCount ?? input.leads.filter((l) => (l.score ?? 0) >= 70 && l.stage === 'new').length;
  const replied = stages('replied') + stages('interested');
  const customers = stages('customer');
  const fb = input.feedback;
  const fbTotal = fb.relevant + fb.notRelevant + fb.wrongAudience;
  if (hot >= 3) out.push({ id: 'hot-queue', title: `Work ${hot} hot leads before searching more`, why: 'Hot leads cool fast; searching more while hot ones wait loses sales.', action: 'Open Leads, sales-first, approach top 3 today.', href: '/leads' });
  if (replied > 0 && customers === 0) out.push({ id: 'close-replies', title: 'Replies are not closing yet', why: `${replied} lead(s) replied/interested but no customer recorded.`, action: 'Reply with price, proof and one simple next step; use Closing templates.', href: '/sell' });
  if (customers > 0) out.push({ id: 'referral', title: 'Ask customers for referrals and proof', why: `${customers} customer(s) recorded — happiest source of new sales.`, action: 'Use referral and testimonial templates; permission first.', href: '/sell' });
  if (fbTotal >= 5 && fb.wrongAudience / fbTotal > 0.3) out.push({ id: 'tighten-audience', title: 'Tighten who you search for', why: 'Many leads marked wrong audience — search words are too broad.', action: 'Add who + problem + where; drop broad terms; save as daily search.', href: '/searches' });
  if (fbTotal >= 5 && fb.relevant / fbTotal >= 0.6) out.push({ id: 'double-down', title: 'Your search angles are working', why: 'Most marked leads were relevant.', action: 'Run the winning searches daily and copy the angle to a new country or niche.', href: '/searches' });
  if (fbTotal < 5) out.push({ id: 'teach', title: 'Teach Lead Agent with feedback', why: `Only ${fbTotal} lead(s) marked. Marking Relevant / Not relevant / Wrong audience trains scoring.`, action: 'Mark 5 leads today; suggestions get smarter from real results.', href: '/leads' });
  const freshSignals = input.signals.filter((s) => Date.now() - Date.parse(s.date || '') < 7 * 86400000).length;
  if (!input.signals.length) out.push({ id: 'signals', title: 'Turn on daily prediction signals', why: 'No evidence signals saved yet, so outlook cannot learn.', action: 'Open Predictions and refresh today; daily refresh keeps it current.', href: '/predictions' });
  else if (freshSignals === 0) out.push({ id: 'stale-signals', title: 'Prediction signals are stale', why: 'No signal from the last 7 days.', action: 'Refresh predictions today before trusting the outlook.', href: '/predictions' });
  if ((input.searchesRun ?? 0) === 0 && input.leads.length === 0) out.push({ id: 'first-search', title: 'Run your first search', why: 'No leads yet — learning needs real results.', action: 'Use a recommended search: who + problem + where.', href: '/searches' });
  out.push({ id: 'daily-loop', title: 'Daily growing loop', why: 'Small daily updates beat big occasional ones.', action: 'Each day: daily brief, approach hot leads, mark feedback, refresh predictions, check deadlines.', href: '/' });
  return out.slice(0, 6);
}
export function evolveScore(input: EvolveInput): { score: number; label: string } {
  const fbTotal = input.feedback.relevant + input.feedback.notRelevant + input.feedback.wrongAudience;
  let score = 0;
  if (input.leads.length) score += 25;
  if (input.leads.some((l) => l.stage === 'replied' || l.stage === 'interested')) score += 20;
  if (input.leads.some((l) => l.stage === 'customer')) score += 25;
  if (fbTotal >= 5) score += 15;
  if (input.signals.length >= 5) score += 15;
  return { score, label: score >= 70 ? 'Growing well' : score >= 40 ? 'Learning' : 'Just starting — feed it real results' };
}
