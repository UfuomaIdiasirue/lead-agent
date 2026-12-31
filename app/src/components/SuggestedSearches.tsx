import { useState } from 'react';
import { Link } from 'react-router-dom';
import { peopleCampaign, suggestSearches, type BusinessLike, type SuggestedSearch } from '../lib/suggest';
import { Button } from './ui';
import { cleanInline } from '../lib/markdown';
import { searchDedupeKey } from '../lib/format';
import { plainGroupLabel, plainSearchLabel } from '../lib/continueBuild';

/** No repeated word in a displayed/run query ("scholarship scholarship"). */
const cleanQuery = (v: string): string => {
  const out: string[] = [];
  for (const w of cleanInline(v).split(/\s+/).filter(Boolean)) {
    const stem = w.toLowerCase().replace(/s$/, '');
    const prev = out[out.length - 1]?.toLowerCase().replace(/s$/, '');
    if (stem && stem === prev) continue;
    out.push(w);
  }
  return out.join(' ').replace(/\bbestieconnect\b/gi, 'BestieConnect');
};

/**
 * Recommended searches first: big, plain, one tap to run.
 * Extra ideas stay folded away so the page feels calm.
 */
export default function SuggestedSearches({
  business, onUse, onSave, onRun, busy, initialCategory,
}: {
  business: BusinessLike | null | undefined;
  onUse?: (s: SuggestedSearch) => void;
  onSave?: (s: SuggestedSearch) => void;
  onRun?: (s: SuggestedSearch) => void;
  busy?: boolean;
  initialCategory?: string;
}) {
  const seenGoals = new Set<string>();
  const suggestions = suggestSearches(business)
    .map((s) => ({ ...s, goal: cleanQuery(s.goal), why: cleanQuery(s.why) }))
    .filter((s) => {
      const k = searchDedupeKey(s.goal);
      if (seenGoals.has(k)) return false;
      seenGoals.add(k); return true;
    });
  // Targets are the user's to set — blank until they type one, never preset.
  const [target, setTarget] = useState('');
  const targetNumber = Number(target);
  const campaignRelevant = peopleCampaign(business, 10) !== null;
  const campaign = targetNumber >= 10 ? peopleCampaign(business, targetNumber) : null;
  const [category, setCategory] = useState(initialCategory ?? 'Sales');
  if (suggestions.length === 0) return null;
  const CATEGORIES: [string, string[], string][] = [
    ['Sales', ['Customers'], 'People and companies who may buy now.'],
    ['Companies', ['Partners','Partnerships','Launch'], 'Companies to sell to or partner with.'],
    ['People', ['Users','Communities'], 'Individual people asking, researching or struggling.'],
    ['Students & research', ['Student research','Campus','Universities & Schools','University boards','Scholarships'], 'Students, schools, universities and research chances.'],
    ['Grants & money', ['Grants','Grant-givers','Embassy grants','Investors','Bids & Tenders'], 'Grants, investors, tenders and funding.'],
    ['Competitors', ['Competitor reviews'], 'Unhappy competitor users who may switch.'],
    ['More', ['Data market'], 'Other useful chances.'],
  ];
  const inCategory = (name: string) => {
    const groups = CATEGORIES.find(c => c[0] === name)?.[1] ?? [];
    return suggestions.filter(s => groups.includes(s.group));
  };
  const shown = inCategory(category);
  const top = shown.slice(0, 6);
  const rest = shown.slice(6);

  const card = (s: SuggestedSearch) => (
    <li key={s.goal} className="flex flex-col rounded-2xl border border-navy-700 bg-navy-900 p-4">
      <p className="text-xs font-bold tracking-wide text-teal-glow">{plainGroupLabel(s.group)}</p>
      <p className="mt-1.5 text-base font-semibold leading-snug">{plainSearchLabel(s.goal)}</p>
      <p className="mt-1 flex-1 text-sm text-mist-400">{plainSearchLabel(s.why)}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {onRun ? (
          <Button type="button" className="px-5" disabled={busy} onClick={() => onRun(s)}>
            {busy ? 'Running…' : 'Run this search'}
          </Button>
        ) : (
          <Link
            to={`/searches?goal=${encodeURIComponent(s.goal)}&mode=${s.mode}&geo=${encodeURIComponent(s.geography)}&autorun=1`}
            className="inline-flex min-h-11 items-center rounded-xl bg-teal-500 px-5 py-2.5 text-sm font-semibold text-navy-950 hover:bg-teal-glow"
          >
            Run this search
          </Link>
        )}
        {onUse ? (
          <button type="button" disabled={busy} onClick={() => onUse(s)}
            className="min-h-11 rounded-xl px-3 text-sm font-medium text-mist-300 hover:text-mist-100">
            Edit first
          </button>
        ) : null}
        {onSave ? (
          <button type="button" disabled={busy} onClick={() => onSave(s)}
            className="min-h-11 rounded-xl px-3 text-sm font-medium text-mist-300 hover:text-mist-100">
            Save for later
          </button>
        ) : null}
      </div>
    </li>
  );

  return (
    <section aria-label="Recommended searches">
      <h2 className="text-xl font-bold">Recommended searches</h2>
      <p className="mt-1 text-sm text-mist-300">
        Pick a clean category. One tap runs the search. Results include proof, link and date.
      </p>
      {campaignRelevant ? (
        <div className="mt-3 rounded-2xl border border-teal-500/50 bg-teal-500/5 p-4">
          <h3 className="font-bold">{campaign ? `Find ${campaign.target} potential customers` : 'Find potential customers'} — mental health / burnout campaign</h3>
          {campaign ? (
            <p className="mt-1 text-sm text-mist-300">
              Angles: {campaign.angles.join(' · ')}. Each run keeps up to {campaign.perRun} best people/companies,
              duplicates merge, so plan about {campaign.runsNeeded} runs. Run one Sales search below today,
              then save it as Daily. {campaign.note.replace(/scraping/gi, 'collecting')}
            </p>
          ) : (
            <p className="mt-1 text-sm text-mist-300">Type your own people target and Lead Agent will work out how many runs it takes. No target is set for you.</p>
          )}
          <label className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            Your people target
            <input type="number" min={10} max={5000} value={target} placeholder="e.g. 100"
              onChange={(e) => setTarget(e.target.value)} className="w-28" />
          </label>
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Recommended search categories">
        {CATEGORIES.map(([name,,help]) => {
          const count = inCategory(name).length;
          return <button key={name} type="button" role="tab" aria-selected={category===name} title={help}
            onClick={() => setCategory(name)}
            className={`min-h-11 rounded-full border px-4 py-2 text-sm font-semibold ${category===name?'border-teal-400 bg-teal-950 text-teal-glow':'border-navy-600 text-mist-200'}`}>
            {name} ({count})
          </button>;
        })}
      </div>
      <p className="mt-2 text-sm text-mist-400" role="status">Showing {shown.length} recommended {shown.length === 1 ? 'search' : 'searches'} in {category}. {CATEGORIES.find(c=>c[0]===category)?.[2]}</p>
      {shown.length===0 ? <p className="mt-3 text-sm text-mist-300">No recommended search in this category yet. Try Sales or Companies.</p> : null}
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">{top.map(card)}</ul>
      {rest.length ? (
        <details className="mt-3 rounded-2xl border border-navy-700 bg-navy-900/60 px-4 py-2">
          <summary>More in {category} ({rest.length})</summary>
          <ul className="grid gap-3 pb-3 sm:grid-cols-2">{rest.map(card)}</ul>
        </details>
      ) : null}
    </section>
  );
}
