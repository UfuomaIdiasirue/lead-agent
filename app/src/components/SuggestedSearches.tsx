import { Link } from 'react-router-dom';
import { suggestSearches, type BusinessLike, type SuggestedSearch } from '../lib/suggest';
import { Button } from './ui';
import { cleanInline } from '../lib/markdown';

/**
 * "Suggested searches" from the analysed business profile.
 * With onUse/onSave/onRun (Searches page) actions are one-click.
 * Without them (business form) each links to Searches prefilled.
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
  const groups = [...new Set(suggestions.map((s) => s.group))];
  return (
    <section className="space-y-3 rounded-2xl border border-teal-900 bg-navy-950/40 p-4">
      <div>
        <h2 className="font-semibold text-teal-glow">Suggested searches</h2>
        <p className="text-xs text-mist-400">
          Built from your analysed site / business profile (keywords, pains, who uses it).
          Edit any goal after choosing it — nothing runs until you press Run.
        </p>
      </div>
      {groups.map((group) => (
        <div key={group}>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-mist-400">{group}</h3>
          <ul className="space-y-2">
            {suggestions.filter((s) => s.group === group).map((s) => (
              <li key={s.goal} className="rounded-xl border border-navy-700 bg-navy-900 p-3">
                <p className="text-sm font-medium">{cleanInline(s.goal)}</p>
                <p className="mt-0.5 text-xs text-mist-400">{cleanInline(s.why)} Sources: {s.sources.join(', ')}.</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {onUse ? (
                    <Button type="button" variant="ghost" className="px-2 py-1 text-xs"
                      disabled={busy} onClick={() => onUse(s)}>Use this search</Button>
                  ) : (
                    <Link
                      to={`/searches?goal=${encodeURIComponent(s.goal)}&mode=${s.mode}&geo=${encodeURIComponent(s.geography)}`}
                      className="rounded-lg border border-teal-800 px-2 py-1 text-xs font-semibold text-teal-glow hover:bg-teal-950/40"
                    >
                      Use this search
                    </Link>
                  )}
                  {onSave ? (
                    <Button type="button" variant="ghost" className="px-2 py-1 text-xs"
                      disabled={busy} onClick={() => onSave(s)}>Save as saved search</Button>
                  ) : null}
                  {onRun ? (
                    <Button type="button" className="px-2 py-1 text-xs"
                      disabled={busy} onClick={() => onRun(s)}>Run now</Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
