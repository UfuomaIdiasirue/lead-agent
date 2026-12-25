/**
 * GTM ideas combined from Apollo / Clay / Instantly / lemlist / HubSpot /
 * 6sense / Demandbase / ZoomInfo / Common Room / UserGems research
 * (2026-12-25), adapted to public proof only:
 * - Apollo: intent topics, job-change alerts, filters, sequences in one place
 * - Clay: waterfall enrichment + AI research bullets, signal workflows
 * - 6sense/Demandbase: buying stage + account intent, why-now
 * - Common Room/Trigify: community + LinkedIn engagement signals
 * - UserGems/Champify: champion changed job = warmest opener
 * - Instantly/lemlist/Outreach: multi-channel cadence, deliverability care
 * No bought personal data, no guessed emails, no logged-in scraping.
 */
export interface SignalStack {
  layers: string[]; // plain labels found in proof
  stackScore: number; // 0-30 bonus
  buyingStage: 'Decision' | 'Consideration' | 'Awareness' | 'Unknown';
  whyNow: string;
}

const SIGNALS: [RegExp, string, number][] = [
  [/\b(looking for|recommendations?|any advice|need help|researching|comparing|evaluating)\b/i, 'Asking / researching now', 10],
  [/\b(switching|alternative to|unhappy|frustrated|cancel|refund|downtime)\b/i, 'Unhappy / switching', 10],
  [/\b(hiring|new role|job opening|expanding|opening|new office)\b/i, 'Hiring / expanding', 6],
  [/\b(raised|funding|seed|series [a-c]|grant awarded|won|award)\b/i, 'Funding / win', 6],
  [/\b(joined|new job|started (at|as)|promoted|new (ceo|head|director|manager))\b/i, 'Champion / leader changed job', 8],
  [/\b(pricing|price|budget|quote|procurement|rfp|request for proposals|demo|trial)\b/i, 'Pricing / buying words', 10],
  [/\b(launched|launching|new product|rebrand|new website|migration|adopting)\b/i, 'Launch / change moment', 5],
  [/\b(survey|research help|participants|study|thesis|questionnaire)\b/i, 'Research-help opening', 7],
  [/\b(community|webinar|event|conference|meetup|podcast)\b/i, 'Community / event signal', 4],
];

export function signalStack(text: string): SignalStack {
  const layers: string[] = [];
  let stackScore = 0;
  for (const [re, label, pts] of SIGNALS) {
    if (re.test(text)) { layers.push(label); stackScore += pts; }
  }
  // Stacking matters (GTM lesson): 2+ independent signals = message today.
  if (layers.length >= 3) stackScore += 8;
  else if (layers.length === 2) stackScore += 4;
  stackScore = Math.min(30, stackScore);
  const buyingStage: SignalStack['buyingStage'] =
    /pricing|budget|quote|procurement|rfp|demo|trial|switching/i.test(text) ? 'Decision'
    : /looking for|recommend|researching|comparing|evaluating|any advice/i.test(text) ? 'Consideration'
    : layers.length ? 'Awareness' : 'Unknown';
  const whyNow = layers.length
    ? `Why now: ${layers.join(' + ')}${layers.length >= 2 ? ' — stacked signals, approach today' : ''}. Buying stage: ${buyingStage}.`
    : 'Why now: no clear trigger in proof yet — enrich/research before pitching.';
  return { layers, stackScore, buyingStage, whyNow };
}

/** Clay-style waterfall: try public routes in order, stop at first hit. */
export function waterfallChecklist(hasEmail: boolean, hasSocial: boolean, hasWebsite: boolean): string[] {
  const steps = [
    hasEmail ? '1. Public email stated — use it (verified by their own page).'
      : '1. Check proof + their public page for a stated email.',
    hasSocial ? '2. Public social link stated — reply/DM there.'
      : '2. Check official contact/about/team pages for a named owner.',
    hasWebsite ? '3. Company site found — find decision role (founder/HR/ops) on team page.'
      : '3. Search the company/person name publicly for official site + LinkedIn company page.',
    '4. Still nothing? Reply where you found them. Never guess an email pattern.',
  ];
  return steps;
}

/** Instantly/lemlist/Outreach-style cadence, approve-first, no auto-send. */
export function cadenceSteps(hasDirect: boolean): string[] {
  return [
    'Day 0: read the proof, personalise line 1 with their exact words. Approve before sending.',
    hasDirect ? 'Day 0: send short email/DM (one problem, one small next step).'
      : 'Day 0: reply publicly where they asked (help first, disclose who you are).',
    'Day 2: engage their post/company page genuinely (comment with value, no pitch).',
    'Day 4: gentle follow-up with one useful thing (guide, checklist, research help).',
    'Day 9: different angle — a peer example or a question about their trigger (hiring/funding/change).',
    'Day 16: polite close-the-loop. Stop on any no / opt-out. Move stage in pipeline + set next date.',
  ];
}
