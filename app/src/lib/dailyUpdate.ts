import { plural } from './format';
import type { Signal } from './predictions';
import type { Lead } from './types';

export interface DailyUpdate {
  today: string; newLeads24h: number; freshSignals24h: number;
  dueSearches: number; closingSoon: number; headline: string; areas: { name: string; status: string; href: string }[];
}
export function buildDailyUpdate(input: {
  leads: Lead[]; signals: Signal[]; dueSearches: number; closingSoon: number;
  lastChecked: string; predictionLastRefresh: string; today?: Date;
}): DailyUpdate {
  const todayDate = input.today ?? new Date();
  const today = todayDate.toISOString().slice(0, 10);
  const since = todayDate.getTime() - 86_400_000;
  const newLeads24h = input.leads.filter((l) => Date.parse(l.first_seen_at) >= since).length;
  const freshSignals24h = input.signals.filter((s) => Date.parse(s.date) >= since).length;
  const checkedToday = input.lastChecked === today;
  return {
    today, newLeads24h, freshSignals24h, dueSearches: input.dueSearches, closingSoon: input.closingSoon,
    headline: checkedToday
      ? `Updated today: ${plural(newLeads24h, 'new lead')} and ${plural(freshSignals24h, 'fresh prediction signal')} since yesterday.`
      : 'Not checked yet today — press Mark checked today after reviewing, or open Predictions to refresh signals.',
    areas: [
      { name: 'Leads', status: `${plural(newLeads24h, 'new lead')} in the last 24 hours. Saved Daily searches run automatically at 7:00am Lagos time.`, href: '/leads' },
      { name: 'Grants', status: `${plural(input.closingSoon, 'grant or opportunity deadline')} closing soon. Checked dates are shown; verify on the official page.`, href: '/grants' },
      { name: 'Investors and accelerators', status: 'Closing-soon deadlines are in the daily brief; run deep investor search for fresh rounds.', href: '/opportunities' },
      { name: 'Predictions', status: input.predictionLastRefresh === today ? 'Refreshed today in the app.' : `Last refreshed ${input.predictionLastRefresh || 'never'} — refreshes when you open Predictions.`, href: '/predictions' },
      { name: 'Jobs and data annotation', status: 'Fresh board searches are one tap in Job Finder; save a Daily search to run it automatically.', href: '/jobs' },
      { name: 'News and competitors', status: 'News tracker and competitor feature watch update when you open them; daily snapshots show changes.', href: '/news' },
      { name: 'Saved searches', status: input.dueSearches ? `${input.dueSearches} due now.` : 'None due now. Daily ones run automatically.', href: '/searches' },
    ],
  };
}
export const DAILY_UPDATE_HONESTY =
  'Honest limits: saved Daily searches run automatically every day at 7:00am Lagos time, even when the app is closed. Predictions, news, grants and competitor checks refresh in the app when you open them that day.';
