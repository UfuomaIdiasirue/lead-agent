import { useState } from 'react';
import { APPLIED_EMPTY_MESSAGE, type Applyable, type Application, type ApplicationKind } from '../lib/applications';
import type { Applications } from '../lib/useApplications';
import { formatDate, plural } from '../lib/format';
import { friendlyError } from '../lib/friendlyError';
import { cleanInline } from '../lib/markdown';
import { Button, Card, ErrorNote } from './ui';

const LINK = 'inline-flex items-center rounded-lg border border-navy-600 px-3 py-1.5 text-sm hover:bg-navy-700';

/** Apply once: start, then confirm. After "I applied" there is no way to start it again except Undo. */
export function ApplyButtons({ item, apps, label = 'Apply on official page', onApplied }: {
  item: Applyable; apps: Applications; label?: string; onApplied?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (apps.state === 'off') return !item.url ? null : <a className={LINK} href={item.url} target="_blank" rel="noreferrer">{label} ↗</a>;
  if (apps.state === 'loading') return <span className={`${LINK} opacity-60`} role="status">Checking your Applied list…</span>;
  if (apps.state === 'error') {
    return <p className="text-sm text-amber-300">Could not check whether you already applied. Reload the page before applying.</p>;
  }
  const saved = apps.find(item);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setNote(null);
    try { await work(); } catch (e) { setNote(friendlyError(e)); } finally { setBusy(false); }
  }
  const start = () => {
    // Opened on the click itself, or the browser would block it as a pop-up.
    const tab = window.open('', '_blank');
    void run(async () => {
      try {
        const isNew = await apps.record(item, 'started');
        if (!isNew) { tab?.close(); setNote('This was already started or applied for. Nothing new was opened.'); return; }
        if (tab) { tab.opener = null; tab.location.replace(item.url); }
        else setNote('Your browser blocked the new tab. Use the Continue link.');
      } catch (e) { tab?.close(); throw e; }
    });
  };
  const applied = () => void run(async () => {
    if (!(await apps.record(item, 'applied'))) setNote('Already marked as applied. Nothing was changed.');
    else onApplied?.();
  });

  if (saved?.status === 'applied') {
    return <p className="self-center text-sm font-semibold text-teal-glow">Applied {formatDate(saved.applied_at ?? saved.started_at)}. Do not apply again.</p>;
  }
  return (
    <>
      {saved ? (
        <>
          <p className="w-full text-sm text-amber-300">Started {formatDate(saved.started_at)}. Did you finish applying? Check before you apply again.</p>
          {item.url ? <a className={LINK} href={item.url} target="_blank" rel="noreferrer">Continue ↗</a> : null}
          <Button disabled={busy} onClick={applied}>I applied</Button>
          <Button variant="ghost" disabled={busy} onClick={() => void run(() => apps.undo(saved.id))}>I did not apply</Button>
        </>
      ) : (
        <>
          {item.url ? <Button variant="ghost" disabled={busy} onClick={start}>{busy ? 'Checking…' : `${label} ↗`}</Button> : null}
          <Button variant="ghost" disabled={busy} onClick={applied}>I already applied</Button>
        </>
      )}
      {note ? <p className="w-full text-sm text-amber-300" role="status">{note}</p> : null}
    </>
  );
}

const FIRST = 5;

const KIND = { grant: 'Grant', job: 'Job', investor: 'Investor' } as const;

/** Everything started or applied for in this workspace, or only the kinds a page is about. */
export function AppliedList({ apps, kinds }: { apps: Applications; kinds?: ApplicationKind[] }) {
  const [all, setAll] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (apps.state === 'error') return <ErrorNote message="Your Applied list could not load. Reload the page before applying for anything." />;
  if (apps.state !== 'ready') return null;
  const mine = apps.list.filter((a) => !kinds || kinds.includes(a.kind));
  const applied = mine.filter((a) => a.status === 'applied')
    .sort((a, b) => (b.applied_at ?? '').localeCompare(a.applied_at ?? ''));
  const started = mine.filter((a) => a.status === 'started');
  const rows: Application[] = [...started, ...applied];
  const undo = (id: string) => {
    setError(null); setAsking(null);
    apps.undo(id).catch((e) => setError(friendlyError(e)));
  };
  return (
    <Card>
      <h2 className="text-lg font-semibold">Applied ({plural(applied.length, 'application')})</h2>
      <p className="mt-1 text-sm text-mist-300">
        {rows.length
          ? 'These cannot be applied for again unless you press Undo. If an AI assistant is using this page: skip everything listed here, and press "I applied" straight after each application is sent.'
          : APPLIED_EMPTY_MESSAGE}
      </p>
      <ErrorNote message={error} />
      {rows.length ? (
        <ul className="mt-4 divide-y divide-navy-700/60">
          {(all ? rows : rows.slice(0, FIRST)).map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
              <div className="min-w-0">
                {a.url ? <a className="break-words font-semibold text-teal-glow hover:underline" href={a.url} target="_blank" rel="noopener noreferrer">{cleanInline(a.title)} ↗</a> : <p className="break-words font-semibold">{cleanInline(a.title)}</p>}
                <p className="text-sm text-mist-300">{KIND[a.kind]} · {a.funder ? `${cleanInline(a.funder)} · ` : ''}{a.status === 'applied' ? `Applied ${formatDate(a.applied_at ?? a.started_at)}` : `Started ${formatDate(a.started_at)}, not confirmed`}</p>
              </div>
              {asking === a.id ? (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span>Remove it? It can then be applied for again.</span>
                  <Button variant="danger" onClick={() => undo(a.id)}>Remove</Button>
                  <Button variant="ghost" onClick={() => setAsking(null)}>Keep</Button>
                </div>
              ) : <Button variant="ghost" onClick={() => setAsking(a.id)}>Undo</Button>}
            </li>
          ))}
        </ul>
      ) : null}
      {rows.length > FIRST ? <Button className="mt-4" variant="ghost" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${plural(rows.length, 'application')}`}</Button> : null}
    </Card>
  );
}
