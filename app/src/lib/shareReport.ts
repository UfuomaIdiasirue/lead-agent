// Privacy-safe share summaries: only the public report facts the user chooses
// to copy/download. No workspace, user, email or lead data is included.
import { scoreHeadline, type SiteReport } from './analyser';
import { formatDate } from './format';

export function analyserShareSummary(r: SiteReport): string {
  const lines = [
    `Lead Agent website check — ${r.url}`,
    `Date: ${formatDate(r.analysedAt)} · Checklist: ${r.checks?.length ? scoreHeadline(r.checks).label : 'not scored'}`,
    ...r.categories.map((c) => `- ${c.category}: ${c.score === null || c.score === undefined ? 'could not be read' : `${c.score}/100 of the readable checks`}`),
    'Top fixes:',
    ...(r.actions.length ? r.actions.slice(0, 5).map((a) => `- ${a.label}: ${a.fix}`) : ['- No failed or warning checks.']),
    'This is a checklist score, not a ranking, traffic or AI-citation guarantee.',
  ];
  return lines.join('\n');
}
export function growthShareSummary(input: { business: string; users: number; companies: number; revenue: number; currency: string }): string {
  return [
    `Lead Agent growth snapshot — ${input.business}`,
    `Recorded users: ${input.users} · Companies: ${input.companies} · Revenue recorded: ${input.revenue}${input.currency ? ` ${input.currency}` : ''}`,
    'Counts are recorded by the owner in Lead Agent; targets are set by the owner.',
  ].join('\n');
}
export function shareHtml(title: string, summary: string): string {
  const esc = summary.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title.replace(/</g, '')}</title><style>body{font-family:system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;line-height:1.6;color:#0b1f30}pre{white-space:pre-wrap;background:#eef6f5;padding:20px;border-radius:12px}</style></head><body><h1>${title.replace(/</g, '')}</h1><pre>${esc}</pre><p>Generated with Lead Agent. Checklist only — no ranking or revenue guarantee.</p></body></html>`;
}
