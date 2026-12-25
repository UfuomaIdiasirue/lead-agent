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
  [/\b(looking for|recommendations?|can anyone recommend|we need|i need|seeking)\b/i, 'Wants this now', 14],
  [/\b(switching|alternative to|unhappy|frustrated|bad experience|cancel|refund|downtime)\b/i, 'Unhappy — wants better', 14],
  [/\b(no system|don't have|do not have|nothing in place|doing it manually|manual process|spreadsheet|starting from scratch)\b/i, 'No system yet', 12],
  [/\b(burnout|overload|struggling|turnover|churn|complaint|backlog|stress|absenteeism)\b/i, 'Pain stated', 8],
  [/\b(hiring|expanding|new office|return to office|growing team)\b/i, 'Change trigger', 4],
  [/\b(raised|funding|seed|series [a-c])\b/i, 'Funding trigger', 3],
  [/\b(joined|new job|started (at|as)|promoted|new (ceo|head|director|manager))\b/i, 'New leader trigger', 5],
  [/\b(budget|quote|procurement|rfp|request for proposals|vendor selection)\b/i, 'Choosing a vendor / budget', 12],
  [/\b(survey|research help|participants|study|thesis|questionnaire)\b/i, 'Research-help opening', 7],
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
  const alreadyHas = /\b(we (use|built|created|launched|offer|provide|run|have)|our (platform|software|system|programme|program|solution|tool|service))\b/i.test(text)
    && !/unhappy|switching|looking for|alternative/i.test(text);
  if (alreadyHas) { layers.length = 0; stackScore = 0; }
  const buyingStage: SignalStack['buyingStage'] =
    alreadyHas ? 'Unknown'
    : /budget|quote|procurement|rfp|vendor selection|switching/i.test(text) ? 'Decision'
    : /looking for|recommend|we need|no system|unhappy/i.test(text) ? 'Consideration'
    : layers.length ? 'Awareness' : 'Unknown';
  const whyNow = layers.length
    ? `Why now: ${layers.join(' + ')}${layers.length >= 2 ? ' — stacked signals, approach today' : ''}. Buying stage: ${buyingStage}.`
    : 'Why now: no want / no-system / unhappy signal in proof — do not pitch yet; find proof they want this.';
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
