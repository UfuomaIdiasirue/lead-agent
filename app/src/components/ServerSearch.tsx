import { useState } from 'react';
import { cleanInline } from '../lib/markdown';

/** Normal UI wording: no API/server/scrape tech talk. Setup key names stay
 *  only in the advanced checklist, where they are needed to do the setup. */
const plainSource = (v: string | null | undefined): string => cleanInline(String(v ?? ''))
  .replace(/\bBrave API runs server-side[^.]*\.?/gi, 'Wider web search after one-time setup.')
  .replace(/EXA_API_KEY/g, 'your Exa key')
  .replace(/\b(server-side|server side|scraping|scrape[sd]?|403|HTML)\b/gi, 'web search')
  .replace(/\b(API|MCP)\b/g, 'search')
  .replace(/\s+/g, ' ').trim();
import { Button } from './ui';
import {
  SERVER_SOURCE_INFO, checkServerStatus,
  type ServerSourceKey, type ServerStatus,
} from '../lib/serverDiscovery';

/**
 * Server search toggle + status + setup checklist.
 * Honest states: not deployed / deployed but no keys / ready.
 * Browser discovery always remains the fallback.
 */
export function ServerSearchPanel(props: {
  engine: 'browser' | 'server';
  onEngineChange: (e: 'browser' | 'server') => void;
  sources: ServerSourceKey[];
  onSourcesChange: (s: ServerSourceKey[]) => void;
}) {
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [checking, setChecking] = useState(false);

  async function check() {
    setChecking(true);
    try { setStatus(await checkServerStatus()); } finally { setChecking(false); }
  }

  const ready = status?.deployed
    ? SERVER_SOURCE_INFO.filter((s) => status.connectors[s.key]).map((s) => plainSource(s.label))
    : [];

  return (
    <fieldset className="rounded-xl border border-navy-700 p-3">
      <legend className="px-1 text-sm font-medium">Where to look</legend>
      <div className="flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="radio" className="w-auto" name="engine" value="browser"
            checked={props.engine === 'browser'}
            onChange={() => props.onEngineChange('browser')} />
          Free sources (works now)
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" className="w-auto" name="engine" value="server"
            checked={props.engine === 'server'}
            onChange={() => props.onEngineChange('server')} />
          Wider web search
        </label>
        <Button type="button" variant="ghost" disabled={checking} onClick={() => void check()}>
          {checking ? 'Checking…' : 'Check wider search'}
        </Button>
      </div>

      {status ? (
        <p className="mt-2 text-xs text-mist-300" aria-live="polite">
          {status.deployed
            ? ready.length
              ? `Wider web search is on. Ready: ${ready.join(', ')}.`
              : 'Wider search needs setup (Settings). Free sources keep working.'
            : 'Wider web search is not set up yet. Free sources keep working.'}
        </p>
      ) : (
        <p className="mt-2 text-xs text-mist-400">
          Wider search covers more of the internet. Free sources are the fallback.
        </p>
      )}

      {props.engine === 'server' ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {SERVER_SOURCE_INFO.map((s) => (
            <label key={s.key} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1 w-auto"
                checked={props.sources.includes(s.key)}
                onChange={(e) => props.onSourcesChange(
                  e.target.checked
                    ? [...props.sources, s.key]
                    : props.sources.filter((k) => k !== s.key),
                )} />
              <span>{plainSource(s.label)} <span className="text-mist-400">— {plainSource(s.note)}</span></span>
            </label>
          ))}
        </div>
      ) : null}
    </fieldset>
  );
}

export function ServerSetupChecklist() {
  return (
    <details className="mt-3">
      <summary className="cursor-pointer text-sm font-medium text-mist-300">
        Advanced setup — never paste keys in chat
      </summary>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-xs text-mist-300">
        <li>Supabase dashboard → your <strong>lead-agent</strong> project → <strong>Edge Functions</strong> → Deploy a new function named exactly <strong>discover</strong>, using the code in the repo folder <strong>supabase/functions/discover</strong> (index.ts + lib.ts). Or with the Supabase CLI: <strong>supabase functions deploy discover</strong>.</li>
        <li>Edge Functions → <strong>Secrets</strong> → add only the keys you have: <strong>BRAVE_API_KEY</strong> and/or <strong>EXA_API_KEY</strong>. (Brave/Exa free tiers exist; keys stay in Supabase, never in this app or chat.)</li>
        <li>Reddit (optional, needs approval): create a Reddit app, then add <strong>REDDIT_CLIENT_ID</strong>, <strong>REDDIT_CLIENT_SECRET</strong>, <strong>REDDIT_USER_AGENT</strong> (and username/password for a script app) as secrets. Use only the official connection Reddit approves.</li>
        <li>Back here, press <strong>Check wider search</strong>. It should say which sources are ready (it never shows key values).</li>
        <li>Exa search needs no key to try: tick <strong>Exa search</strong> for hosted web search at Exa's free rate limit. Adding <strong>EXA_API_KEY</strong> lifts it to your plan. Advanced Exa search is opt-in and not enabled here.</li>
        <li>Choose <strong>Wider web search</strong>, tick Brave, Exa or Reddit, run a search. Leads save to this workspace with evidence, same as free-source runs.</li>
        <li>Scheduled daily runs (optional): add a <strong>CRON_SECRET</strong> secret (any long random text you invent), then follow the pg_cron steps in <strong>supabase/functions/discover/README.md</strong>. Until then, daily/weekly searches only flag as due in-app — nothing auto-runs.</li>
        <li>Craigslist is not included: its terms restrict automated access, so Lead Agent does not collect it automatically.</li>
      </ol>
    </details>
  );
}
