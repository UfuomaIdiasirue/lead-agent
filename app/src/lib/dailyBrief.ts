import { cleanInline } from './markdown';
import { daysLeftLabel, formatDate, plural } from './format';
import { confidence, salesActions, type Signal } from './predictions';
import { areaOutlook } from './salesBoost';
import { salesGate } from './salesFocus';
import type { Lead } from './types';

export interface BriefDeadline { label: string; days: number; href: string; kind: string }
export interface DailyBrief {
  date: string; headline: string;
  hot: { id: string; name: string; score: number; heat: string; nextAction: string; moneyAngle: string }[];
  prediction: { topic: string; confidenceLabel: string; confidenceScore: number; topAreas: string[]; actions: string[]; signalCount: number };
  deadlines: BriefDeadline[]; checklist: string[]; copyText: string;
}

export function buildDailyBrief(input: {
  leads: Lead[]; signals: Signal[]; topic?: string; deadlines: BriefDeadline[];
  dueSearches?: number; offer?: string; today?: Date;
}): DailyBrief {
  const today = input.today ?? new Date();
  const date = formatDate(today);
  const hot = input.leads
    .filter((l) => l.classification !== 'grant' && l.stage !== 'not_interested' && l.stage !== 'customer')
    .map((l) => ({ lead: l, gate: salesGate(l, [], input.offer ?? '', today) }))
    .filter(({ gate }) => gate.eligible)
    .map(({ lead, gate }) => ({ lead, view: gate.view }))
    .sort((a, b) => b.view.salesScore - a.view.salesScore)
    .slice(0, 5)
    .map(({ lead, view }) => ({ id: lead.id, name: cleanInline(lead.name), score: view.salesScore, heat: view.heat, nextAction: view.nextAction, moneyAngle: view.moneyAngle }));
  const conf = confidence(input.signals);
  const outlook = areaOutlook(input.signals).slice(0, 3);
  const deadlines = [...input.deadlines].filter((d) => d.days >= 0).sort((a, b) => a.days - b.days).slice(0, 5);
  const urgent = deadlines.filter((d) => d.days <= 7).length;
  const hotCount = hot.filter((h) => h.heat === 'Hot').length;
  const headline = hotCount
    ? `${plural(hotCount, 'hot lead')} to work first${urgent ? `, ${plural(urgent, 'deadline')} within 7 days` : ''}.`
    : hot.length ? `${plural(hot.length, 'lead')} to work first${urgent ? `, ${plural(urgent, 'deadline')} within 7 days` : ''}.`
    : urgent ? `${plural(urgent, 'deadline')} within 7 days — prepare those first.`
    : 'Run a search to fill today with hot leads.';
  const checklist = [
    ...(hot[0] ? [`Approach ${hot[0].name} first — ${hot[0].nextAction}`] : ['Run Find customers with who + problem + where.']),
    ...(input.dueSearches ? [`Run ${plural(input.dueSearches, 'due saved search', 'due saved searches')} for fresh leads.`] : []),
    ...salesActions(input.signals).slice(0, 2),
    ...(deadlines[0] ? [`Prepare ${deadlines[0].label} — ${daysLeftLabel(deadlines[0].days)}.`] : []),
    'Approve every message yourself before sending. Nothing sends by itself.',
  ].slice(0, 5);
  const topic = cleanInline(input.topic ?? '') || 'your market';
  const prediction = {
    topic, confidenceLabel: conf.label, confidenceScore: conf.score,
    topAreas: outlook.map((o) => `${o.area}: ${o.direction} (${o.strength}/100)`),
    actions: salesActions(input.signals), signalCount: input.signals.length,
  };
  const copyText = [
    `Daily brief — ${date}`, headline, '',
    'Hot leads first:',
    ...(hot.length ? hot.map((h, i) => `${i + 1}. ${h.name} — ${h.heat} ${h.score}/100. ${h.nextAction}`) : ['None yet — run a search.']),
    '', `Predictions (${topic}): confidence ${conf.label} ${conf.score}/100 from ${plural(input.signals.length, 'signal')}. Not financial advice, no guarantees.`,
    ...(prediction.topAreas.length ? prediction.topAreas : ['No signals yet — open Predictions and refresh today.']),
    '', 'Deadlines:',
    ...(deadlines.length ? deadlines.map((d) => `- ${d.label} (${d.kind}) — ${daysLeftLabel(d.days)}`) : ['None closing soon found.']),
    '', 'Do today:', ...checklist.map((c, i) => `${i + 1}. ${c}`),
  ].join('\n');
  return { date, headline, hot, prediction, deadlines, checklist, copyText };
}
