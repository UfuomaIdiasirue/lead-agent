import { plainSearchName } from '../lib/format';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, Field } from './ui';
import { cleanInline } from '../lib/markdown';
import {
  portalDeadlinePlan, seoOpportunities, snapshotDiff, anonymisedLearning,
  mcpReadiness, publicSourcePack, deletionPlan,
} from '../lib/salesBoost';

const MODES = [
  ['portals', 'Opportunity portals — deadline plan'],
  ['seo', 'Search Console CSV — quick wins'],
  ['diff', 'Competitor / website change check'],
  ['learning', 'Anonymised learning safety'],
  ['mcp', 'AI tools / agency readiness'],
  ['sources', 'YouTube, Quora, Discord, OLX pack'],
  ['delete', 'Delete your data plan'],
] as const;
type Mode = typeof MODES[number][0];

const HINT: Record<Mode, string> = {
  portals: 'Paste one opportunity per line with its deadline (F6S, EU, Devex, Wellfound…). Get urgency order + calendar file.',
  seo: 'Paste your Search Console table: search words, clicks, times shown, click rate, position.',
  diff: 'Paste the old page text, then a line with --- then the new page text.',
  learning: 'Type: workspaces, relevant, not relevant, wrong audience. Example: 3, 20, 5, 2',
  mcp: 'Paste the tool list from your AI-tools tester.',
  sources: 'Type a topic. Get ready searches for public pages only — private or logged-in pages are never read.',
  delete: 'Type: leads, searches, synced groups. Example: 120, 8, 5',
};

export default function SalesBoostPanel() {
  const [mode, setMode] = useState<Mode>('portals');
  const [text, setText] = useState('');
  const [out, setOut] = useState<string[]>([]);
  const [ics, setIcs] = useState('');
  const [copied, setCopied] = useState(false);

  function run() {
    setIcs(''); setCopied(false);
    if (mode === 'portals') { const r = portalDeadlinePlan(text); setOut(r.lines); setIcs(r.ics); }
    else if (mode === 'seo') setOut(seoOpportunities(text));
    else if (mode === 'diff') {
      const [a, b] = text.split(/\n---\n/);
      setOut(b ? snapshotDiff(a, b).lines : ['Paste old text, then a line with --- then new text.']);
    } else if (mode === 'learning') {
      const [w, r, n, x] = text.split(/[,\s]+/).map(Number);
      setOut(anonymisedLearning({ workspaces: w || 0, relevant: r || 0, notRelevant: n || 0, wrongAudience: x || 0 }));
    } else if (mode === 'mcp') setOut(mcpReadiness(text));
    else if (mode === 'sources') setOut(publicSourcePack(text).map((s) => `${s.name}: ${plainSearchName(s.query)}`));
    else {
      const [l, s, g] = text.split(/[,\s]+/).map(Number);
      setOut(deletionPlan({ leads: l || 0, searches: s || 0, syncedFields: g || 0 }));
    }
  }
  function downloadIcs() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    a.download = 'deadlines.ics'; a.click();
  }

  return (
    <Card>
      <h2 className="font-semibold">Sales boost tools</h2>
      <p className="mt-1 text-sm text-mist-300">Pick a tool, paste, run. Nothing is sent.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Tool">
          <select value={mode} onChange={(e) => { setMode(e.target.value as Mode); setOut([]); }}>
            {MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </Field>
        <div className="self-end"><Button onClick={run}>Run tool</Button></div>
      </div>
      <p className="mt-2 text-sm text-mist-400">{HINT[mode]}</p>
      <div className="mt-3"><Field label="Paste here"><textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} /></Field></div>
      {mode === 'sources' && out.length ? (
        <ul className="mt-3 space-y-2 text-sm">
          {publicSourcePack(text).map((s) => (
            <li key={s.name} className="flex flex-wrap items-center gap-2">
              <strong>{s.name}</strong><span className="text-mist-300">{plainSearchName(s.query)}</span>
              <Link className="font-semibold text-teal-glow hover:underline" to={`/searches?goal=${encodeURIComponent(s.query)}&autorun=1`}>Run search</Link>
            </li>
          ))}
        </ul>
      ) : out.length ? (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-mist-200">
          {out.map((l, i) => <li key={i}>{cleanInline(l)}</li>)}
        </ul>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {ics ? <Button variant="ghost" onClick={downloadIcs}>Download calendar (.ics)</Button> : null}
        {out.length ? <Button variant="ghost" onClick={() => { void navigator.clipboard?.writeText(out.join('\n')).then(() => setCopied(true)).catch(() => setCopied(false)); }}>{copied ? 'Copied ✓' : 'Copy result'}</Button> : null}
      </div>
    </Card>
  );
}
