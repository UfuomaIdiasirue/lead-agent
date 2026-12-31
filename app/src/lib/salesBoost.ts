import { cleanInline } from './markdown';
import type { Signal } from './predictions';
import { SKILL_WORDS, type PitchInput, type ResumeProfile } from './jobFinder';

/* Deepens the 8 partial areas with public/paste tools only — no setup,
   never reading logged-in pages, no invented data. */

const lines = (t: string) => t.split('\n').map((s) => s.trim()).filter(Boolean);
const plainDay = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); return Number.isNaN(d.getTime()) ? iso : new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d); };
const words = (t: string) => new Set(t.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length > 3));

/** 1. Opportunity portals with no public list: paste listings, get a
 *  deadline plan sorted by urgency + calendar file. */
export function portalDeadlinePlan(text: string, today = new Date().toISOString().slice(0, 10)) {
  const items = lines(text).map((l) => {
    const iso = l.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? '';
    const named = l.match(/(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{4})/i);
    const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
    const date = iso || (named ? `${named[3]}-${String(months.indexOf(named[2].slice(0, 3).toLowerCase()) + 1).padStart(2, '0')}-${named[1].padStart(2, '0')}` : '');
    const days = date ? Math.round((Date.parse(date) - Date.parse(today)) / 86400000) : null;
    return { title: cleanInline(l.replace(/\d{4}-\d{2}-\d{2}/, '').replace(named?.[0] ?? '', '')).slice(0, 90) || 'Opportunity', date, days };
  }).sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999));
  const out = items.map((i) => i.days === null
    ? `${i.title} — no date found, check the official page`
    : i.days < 0 ? `${i.title} — deadline passed ${-i.days} ${-i.days === 1 ? 'day' : 'days'} ago (${plainDay(i.date)}), skip unless reopened`
    : `${i.title} — ${i.days} ${i.days === 1 ? 'day' : 'days'} left (${plainDay(i.date)})${i.days <= 7 ? ' — apply this week' : i.days <= 30 ? ' — prepare documents now' : ''}`);
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', ...items.filter((i) => i.date && (i.days ?? -1) >= 0).flatMap((i) => [
    'BEGIN:VEVENT', `DTSTART;VALUE=DATE:${i.date.replace(/-/g, '')}`, `SUMMARY:Deadline — ${i.title}`, 'END:VEVENT',
  ]), 'END:VCALENDAR'].join('\r\n');
  return { items, lines: out.length ? out : ['Paste one opportunity per line, with its deadline date.'], ics };
}

/** 2. Search Console / Analytics CSV paste: striking-distance + CTR gaps. */
export function seoOpportunities(csv: string) {
  const rows = lines(csv).slice(1).map((l) => l.split(/[,\t]/).map((c) => c.trim().replace(/^"|"$/g, '')))
    .filter((c) => c.length >= 3 && c[0]);
  const num = (s: string) => parseFloat((s ?? '').replace(/[^0-9.]/g, '')) || 0;
  const out: string[] = [];
  for (const c of rows) {
    const [query, clicks, impressions, ctr, position] = [c[0], num(c[1]), num(c[2]), num(c[3]), num(c[4])];
    if (position >= 4 && position <= 20 && impressions >= 50)
      out.push(`Striking distance: “${cleanInline(query)}” is position ${position} with ${impressions} impressions — improve that page's title, questions section and links to your other pages to reach page 1.`);
    else if (impressions >= 100 && ctr > 0 && ctr < 2)
      out.push(`Click gap: “${cleanInline(query)}” gets ${impressions} impressions but only ${ctr}% clicks (${clicks} clicks) — rewrite the title and search description to match what searchers want.`);
    else if (clicks >= 20)
      out.push(`Protect: “${cleanInline(query)}” already brings ${clicks} clicks — keep it fresh, add proof and a clear next step.`);
  }
  return out.length ? out.slice(0, 12)
    : ['Paste Search Console CSV rows (Query, Clicks, Impressions, CTR, Position). Nothing matched the quick-win rules yet — or the paste needs those columns.'];
}

/** 3 + 7. Monitoring / rival watch: compare two snapshots of a page. */
export function snapshotDiff(before: string, after: string) {
  const a = words(before), b = words(after);
  const added = [...b].filter((w) => !a.has(w)).slice(0, 14);
  const removed = [...a].filter((w) => !b.has(w)).slice(0, 14);
  const price = (t: string) => t.match(/[$£€]\s?\d[\d,.]*/g) ?? [];
  const pa = price(before), pb = price(after);
  const priceChanged = pa.join() !== pb.join() && (pa.length || pb.length);
  const score = Math.min(100, added.length * 5 + removed.length * 3 + (priceChanged ? 35 : 0));
  const out = [`Change score: ${score}/100 — ${score >= 50 ? 'big change, check today' : score >= 20 ? 'noticeable change' : 'small or no change'}.`];
  if (priceChanged) out.push(`Prices changed: was ${pa.join(', ') || 'none shown'} → now ${pb.join(', ') || 'none shown'}. Update your offer angle.`);
  if (added.length) out.push(`New words appearing: ${added.join(', ')} — possible new feature/offer. Check Feature ideas.`);
  if (removed.length) out.push(`Words removed: ${removed.join(', ')} — possible feature/offer dropped.`);
  if (!added.length && !removed.length && !priceChanged) out.push('No meaningful change between the two snapshots.');
  return { score, lines: out };
}

/** 4. Anonymised learning: aggregate only, held back under 5 workspaces. */
export function anonymisedLearning(input: { workspaces: number; relevant: number; notRelevant: number; wrongAudience: number }) {
  if (input.workspaces < 5)
    return [`Held back: only ${input.workspaces} ${input.workspaces === 1 ? 'workspace' : 'workspaces'} opted in — shared learning needs at least 5 so nobody can be identified. Your own feedback still improves your workspace.`];
  const total = input.relevant + input.notRelevant + input.wrongAudience;
  if (!total) return ['No feedback counted yet. Mark leads Relevant / Not relevant / Wrong audience first.'];
  const pct = Math.round((input.relevant / total) * 100);
  return [
    `Aggregate only across ${input.workspaces} workspaces: ${pct}% of marked leads were relevant.`,
    pct >= 60 ? 'Search angles are working — keep the winning queries daily.' : 'Tighten search words: add who + problem + where, and drop broad terms.',
    'No names, emails or lead text ever enter this aggregate.',
  ];
}

/** 5. AI tools / agency: check a pasted tool list, summarise readiness. */
export function mcpReadiness(text: string) {
  const tools = lines(text).filter((l) => /tool|search|lead|grant|export/i.test(l));
  const has = (re: RegExp) => tools.some((t) => re.test(t));
  const checks: [string, boolean][] = [
    ['Search / discovery tool', has(/search|discover/i)],
    ['Leads tool', has(/lead/i)],
    ['Grants / opportunities tool', has(/grant|opportunit/i)],
    ['Export tool', has(/export|csv/i)],
  ];
  return [
    ...checks.map(([name, ok]) => `${ok ? 'Ready' : 'Missing'}: ${name}`),
    tools.length ? `${tools.length} ${tools.length === 1 ? 'tool' : 'tools'} found. These can run on this computer; using them for other people still needs setup.`
      : 'Paste the tool list from your AI-tools tester to check readiness.',
  ];
}

/** 6. Public sources pack: YouTube/Quora/Indie Hackers/Discord/OLX queries. */
export function publicSourcePack(topic: string) {
  const t = cleanInline(topic) || 'your topic';
  return [
    ['YouTube', `site:youtube.com "${t}" review OR tutorial OR complaints`],
    ['Quora', `site:quora.com "${t}" best OR alternative OR problem`],
    ['Indie Hackers', `site:indiehackers.com "${t}" launched OR revenue OR users`],
    ['Discord (public pages only)', `site:discord.com "${t}" community`],
    ['OLX / classifieds', `site:olx.com.ng "${t}" OR site:jiji.ng "${t}"`],
  ].map(([name, query]) => ({ name, query }));
}

/** 8. Delete-your-data: export manifest + deletion readiness. */
export function deletionPlan(input: { leads: number; searches: number; syncedFields: number }) {
  return [
    `Export first: ${input.leads} ${input.leads === 1 ? 'lead' : 'leads'}, ${input.searches} ${input.searches === 1 ? 'search' : 'searches'}, ${input.syncedFields} saved ${input.syncedFields === 1 ? 'group' : 'groups'} — download the export in Settings and keep the checksum.`,
    'Then delete leads and searches in the app (tick boxes, with Undo), and clear browser data in Setup and extras.',
    'Full account deletion still needs support confirmation so nobody can delete your account by mistake.',
  ];
}

/* ---- Predictions polish ---- */
const UP = /growth|rise|rising|surge|record|funding|hiring|demand|launch|acqui|expansion|profit|beat/i;
const DOWN = /fall|drop|decline|layoff|cut|inflation|recession|loss|slow|fear|crisis|shutdown/i;
export function areaOutlook(signals: Signal[]) {
  const areas = [...new Set(signals.map((s) => s.area))];
  return areas.map((area) => {
    const items = signals.filter((s) => s.area === area);
    const up = items.filter((s) => UP.test(s.title)).length;
    const down = items.filter((s) => DOWN.test(s.title)).length;
    const direction = up > down ? 'Rising' : down > up ? 'Cooling' : 'Mixed';
    const strength = Math.min(100, items.length * 18 + Math.abs(up - down) * 12);
    return { area, count: items.length, direction, strength,
      note: direction === 'Rising' ? 'Momentum up — sell into it now.'
        : direction === 'Cooling' ? 'Momentum down — smaller offers, proof, money-saving angle.'
        : 'Mixed signals — watch daily, act on the strongest headline.' };
  }).sort((a, b) => b.strength - a.strength);
}
export function predictionBrief(topic: string, signals: Signal[], confLabel: string, confScore: number) {
  const outlook = areaOutlook(signals);
  return [
    `Prediction brief — ${cleanInline(topic) || 'your market'} (${plainDay(new Date().toISOString().slice(0, 10))})`,
    `Confidence: ${confLabel} (${confScore}/100). Not financial advice. No guarantees.`,
    '',
    ...outlook.map((o) => `${o.area}: ${o.direction}, strength ${o.strength}/100 from ${o.count} ${o.count === 1 ? 'signal' : 'signals'}. ${o.note}`),
    '',
    'Evidence:',
    ...signals.slice(0, 15).map((s) => `- [${s.area}] ${cleanInline(s.title)} (${cleanInline(s.source)}, ${s.date}) ${s.url}`),
  ].join('\n');
}

/* ---- Job Finder polish ---- */
export function jobMatch(profile: ResumeProfile, jobText: string) {
  const lower = jobText.toLowerCase();
  const wanted = SKILL_WORDS.filter((s) => lower.includes(s));
  const have = wanted.filter((s) => profile.skills.includes(s));
  const missing = wanted.filter((s) => !profile.skills.includes(s));
  const score = wanted.length ? Math.round((have.length / wanted.length) * 100) : 0;
  return { score, have, missing,
    verdict: !jobText.trim() ? 'Paste a job post to see your match.'
      : !wanted.length ? 'No known skill words found in that post — read it and match your true experience manually.'
      : score >= 70 ? 'Strong match — apply, lead with the matched skills.'
      : score >= 40 ? 'Fair match — apply if location and pay fit; explain transferable experience honestly.'
      : 'Weak match on listed skills — only apply if you truly have the experience; never invent skills.' };
}

/* ---- Pitch polish ---- */
export function pitchVariants(i: PitchInput) {
  const fixName = (s: string) => s.replace(/bestieconnect/gi, 'BestieConnect');
  const noDot = (s: string) => s.replace(/\.+$/, '');
  const b = fixName(cleanInline(i.business)) || 'We';
  const rawClient = cleanInline(i.client);
  const client = rawClient && !/^(you|there|team|everyone)$/i.test(rawClient) ? rawClient : '';
  const hi = client ? `Hi ${client},` : 'Hi there,';
  const hello = client ? `Hello ${client}` : 'Hello there';
  const problem = noDot(cleanInline(i.problem)) || 'the problem you mentioned';
  const solution = noDot(fixName(cleanInline(i.solution))) || 'our service';
  const proof = noDot(fixName(cleanInline(i.proof)));
  const price = noDot(cleanInline(i.price));
  const next = cleanInline(i.nextStep) || 'Reply yes and we start this week.';
  const filled = [i.client, i.problem, i.solution, i.proof, i.price, i.nextStep].filter((x) => x?.trim()).length;
  return {
    completeness: Math.round((filled / 6) * 100),
    missing: (['client', 'problem', 'solution', 'proof', 'price', 'nextStep'] as const).filter((k) => !i[k]?.trim()),
    thirtySecond: `${hi} ${b} helps with ${problem}. ${solution}.${proof ? ` Proof: ${proof}.` : ''}${price ? ` Price: ${price}.` : ''} ${next}`,
    whatsapp: `${hello} 👋 ${b} can help with ${problem}. ${solution}.${proof ? ` ${proof}.` : ''}${price ? ` ${price}.` : ''} ${next}`,
    email: `Subject: Help with ${problem}\n\n${hello},\n\n${b} — ${solution}.${proof ? `\n\nProof: ${proof}.` : ''}${price ? `\n\nPrice: ${price}.` : ''}\n\n${next}\n\n${cleanInline(i.website)}`,
    objection: `If price is the worry: start smaller, prove value first${price ? ` (full price ${price})` : ''}. If timing is the worry: ${next} No pressure either way.`,
  };
}
