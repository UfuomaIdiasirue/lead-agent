import { Link } from 'react-router-dom';
import { suggestSearches, type BusinessLike, type SuggestedSearch } from '../lib/suggest';
import { Button } from './ui';
import { cleanInline } from '../lib/markdown';

/**
 * Recommended searches first: big, plain, one tap to run.
 * Extra ideas stay folded away so the page feels calm.
 */
export default function SuggestedSearches({
  business, onUse, onSave, onRun, busy,
}: {
  business: BusinessLike | null | undefined;
  onUse?: (s: SuggestedSearch) => void;
  onSave?: (s: SuggestedSearch) => void;
  onRun?: (s: SuggestedSearch) => void;
  busy?: boolean;
}) {
  const suggestions = suggestSearches(business);
  if (suggestions.length === 0) return null;
  const top = suggestions.slice(0, 6);
  const rest = suggestions.slice(6);

  const card = (s: SuggestedSearch) => (
    <li key={s.goal} className="flex flex-col rounded-2xl border border-navy-700 bg-navy-900 p-4">
      <p className="text-xs font-bold uppercase tracking-wide text-teal-glow">{cleanInline(s.group)}</p>
      <p className="mt-1.5 text-base font-semibold leading-snug">{cleanInline(s.goal)}</p>
      <p className="mt-1 flex-1 text-sm text-mist-400">{cleanInline(s.why)}</p>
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
      <h2 className="text-xl font-bold">Recommended for you</h2>
      <p className="mt-1 text-sm text-mist-300">
        Made from your business profile. Tap <strong className="text-mist-100">Run this search</strong> — results
        come with proof: what the person said, the link, and the date.
      </p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">{top.map(card)}</ul>
      {rest.length ? (
        <details className="mt-3 rounded-2xl border border-navy-700 bg-navy-900/60 px-4 py-2">
          <summary>More recommended searches ({rest.length})</summary>
          <ul className="grid gap-3 pb-3 sm:grid-cols-2">{rest.map(card)}</ul>
        </details>
      ) : null}
    </section>
  );
}
