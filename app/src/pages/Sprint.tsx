import { useEffect, useState } from 'react';
import { friendlyError } from '../lib/friendlyError';
import { Link } from 'react-router-dom';
import { Button, Card, Field } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { cleanInline } from '../lib/markdown';
import { displayName, formatDate, plainLabel, plural , plainSearchName } from '../lib/format';

/** Plain sentence-case text: BestieConnect/AI/SaaS/HR casing, never "(s)". */
const plainText = (v: string | null | undefined): string => cleanInline(String(v ?? ''))
  .replace(/\b[be]stieconnect\b/gi, 'BestieConnect')
  .replace(/\bAi\b/g, 'AI').replace(/\bSaa s\b/g, 'SaaS').replace(/\bHr\b/g, 'HR')
  .replace(/(\d+)\s+(\w+)\(s\)/g, (_m, n: string, w: string) => plural(Number(n), w))
  .replace(/\bcloses in 0 days\b/gi, 'closes today');
import { requireSupabase } from '../lib/supabase';
import type { Lead } from '../lib/types';
import {
  sprintPlan, freelanceQueries, FREELANCE_PLATFORMS, signalQueries,
  sortFollowUps, replyRate, publishableProof, caseStudyText, dailyTop10,
  type FollowUp, type ProofItem,
} from '../lib/sprint';

import { useSyncedState } from '../lib/useSyncedState';

const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

export default function SprintPage() {
  const { current, businesses, businessesLoading } = useWorkspace();
  const business = businesses[0];
  const keyword = business?.keywords?.[0] ?? '';
  const plan = sprintPlan(business?.name ?? '', keyword);
  const wsKey = current?.id ?? 'none';

  const [rawDone, setDone] = useSyncedState<Record<string, boolean>>(`la-sprint-done-${wsKey}`, 'sprintDone', {});
  const done: Record<string, boolean> = rawDone && typeof rawDone === 'object' && !Array.isArray(rawDone) ? rawDone : {};
  const [rawFollowUps, setFollowUps] = useSyncedState<FollowUp[]>(`la-followups-${wsKey}`, 'followUps', []);
  const followUps = Array.isArray(rawFollowUps) ? rawFollowUps : [];
  const [rawProof, setProof] = useSyncedState<ProofItem[]>(`la-proof-${wsKey}`, 'proof', []);
  const proof = Array.isArray(rawProof) ? rawProof : [];
  const [leads, setLeads] = useState<Lead[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(true);
  const [leadsError, setLeadsError] = useState('');
  const [fu, setFu] = useState({ name: '', channel: 'email', dueAt: plusDays(3) });
  const [pr, setPr] = useState({ name: '', quote: '', result: '', kind: 'testimonial' as ProofItem['kind'], permission: false });

  useEffect(() => {
    if (!current) { setLeadsLoading(false); return; }
    let cancelled = false;
    setLeadsLoading(true); setLeadsError('');
    requireSupabase().from('leads').select('*').eq('workspace_id', current.id)
      .is('deleted_at', null).order('last_seen_at', { ascending: false }).limit(200)
      .then(({ data, error }) => {
        if (cancelled) return;
        setLeadsLoading(false);
        if (error) setLeadsError(`Your leads could not load: ${friendlyError(error)}. Reload to try again.`);
        else setLeads((data ?? []) as Lead[]);
      });
    return () => { cancelled = true; };
  }, [current]);

  const top10 = dailyTop10(leads);
  const sortedFu = sortFollowUps(followUps);
  const rate = replyRate(followUps);
  const publishable = publishableProof(proof);
  const doneCount = plan.reduce((n, d) => n + d.tasks.filter((_, i) => done[`${d.day}-${i}`]).length, 0);
  const taskCount = plan.reduce((n, d) => n + d.tasks.length, 0);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">7-day customer sprint</h1>
        <p className="mt-1 text-sm text-mist-300">
          One clear job per day for {displayName(cleanInline(business?.name ?? '')) || 'your business'}.
          A work plan, not a sales guarantee.
          {`Progress: ${doneCount} of ${taskCount} tasks done.`}
        </p>
      </header>

      {!businessesLoading && !business ? (
        <Card className="border-amber-800">
          <h2 className="font-semibold text-amber-200">No business added yet in this workspace</h2>
          <p className="mt-1 text-sm text-mist-300">
            The top leads, follow-ups and proof below are saved data for the
            {' '}{displayName(cleanInline(current?.name ?? '')) || 'this'} workspace. The 7-day plan is
            general until you add what you sell and your keywords — its searches
            use general words, not your offer.
          </p>
          <Link to="/onboarding/business"
            className="mt-3 inline-block rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950 hover:bg-teal-glow">
            Add what I sell
          </Link>
        </Card>
      ) : null}

      <Card>
        <h2 className="font-semibold">Today's top 10 leads</h2>
        <p className="mt-1 text-sm text-mist-300">Work these first.</p>
        {leadsError ? (
          <p className="mt-3 text-sm text-red-200" role="alert">{cleanInline(leadsError)}</p>
        ) : leadsLoading ? (
          <p className="mt-3 text-sm text-mist-400" role="status">Loading your leads...</p>
        ) : top10.length === 0 ? (
          <p className="mt-3 text-sm text-mist-400">
            {leads.length>0?`${plural(leads.length,'lead')} loaded, but none ${leads.length===1?'is':'are'} right for today's top 10 (already customers, not interested, or do not contact).`:'No leads yet.'} <Link className="font-semibold text-teal-glow hover:underline" to="/searches">Run a search</Link> to fill your top 10.
          </p>
        ) : (
          <ol className="mt-3 space-y-2">
            {top10.map(({ lead, reasons }, i) => (
              <li key={lead.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-navy-700 px-4 py-3 text-sm">
                <span className="font-bold text-teal-glow">{i + 1}.</span>
                <span className="min-w-0 flex-1">
                  <strong>{displayName(cleanInline(lead.name))}</strong>
                  <span className="block text-xs text-mist-400">{reasons.map(plainText).join(' · ') || 'Fresh lead'}</span>
                </span>
                <Link className="font-semibold text-teal-glow hover:underline" to="/leads">Approach plan</Link>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {plan.map((d) => (
          <Card key={d.day}>
            <h2 className="font-semibold">{`Day ${d.day} — ${plainText(d.title)}`}</h2>
            <p className="mt-1 text-sm text-mist-300">{plainText(d.goal)}</p>
            <ul className="mt-3 space-y-2">
              {d.tasks.map((task, i) => {
                const id = `${d.day}-${i}`;
                return (
                  <li key={id}>
                    <label className="flex min-h-11 items-start gap-3 text-sm">
                      <input
                        type="checkbox"
                        checked={!!done[id]}
                        onChange={(e) => setDone({ ...done, [id]: e.target.checked })}
                      />
                      <span className={done[id] ? 'text-mist-400 line-through' : ''}>{plainText(task)}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <Link
              className="mt-2 inline-block text-sm font-semibold text-teal-glow hover:underline"
              to={`/searches?mode=${d.searchMode}&goal=${encodeURIComponent(d.searchGoal)}&autorun=1`}
            >
              Run today&apos;s search
            </Link>
          </Card>
        ))}
      </div>

      <Card>
        <h2 className="font-semibold">Freelance platforms</h2>
        <p className="mt-1 text-sm text-mist-300">
          Fresh public listings. Apply on the company page when available.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {FREELANCE_PLATFORMS.map((p) => (
            <div key={p.key} className="rounded-xl border border-navy-700 p-4 text-sm">
              <p className="font-semibold">{plainText(p.name)}</p>
              <p className="mt-1 text-mist-300">{plainText(p.note)}</p>
            </div>
          ))}
        </div>
        <ul className="mt-3 space-y-1 text-sm text-mist-300">
          {freelanceQueries(keyword).map((q) => (
            <li key={q.platform}>{`Search ${q.platform} for ${keyword || 'your offer'} work`}</li>
          ))}
        </ul>
        <details className="mt-2">
          <summary className="min-h-11 cursor-pointer text-sm font-semibold">Advanced: exact search words</summary>
          <ul className="mt-1 space-y-1 text-xs text-mist-400">
            {freelanceQueries(keyword).map((q) => <li key={q.platform}>{q.platform}: {plainSearchName(q.query)}</li>)}
          </ul>
        </details>
        <Link className="mt-3 inline-block font-semibold text-teal-glow hover:underline"
          to={`/searches?mode=freelance&goal=${encodeURIComponent(`fresh freelance work ${keyword}`.trim())}&autorun=1`}>
          Search freelance platforms now
        </Link>
      </Card>

      <Card>
        <h2 className="font-semibold">Buying signals</h2>
        <p className="mt-1 text-sm text-mist-300">Hiring, funded or struggling companies may need help now.</p>
        <ul className="mt-3 space-y-1 text-sm text-mist-300">
          {signalQueries(keyword).map((q) => <li key={q.signal}><strong>{plainText(q.signal)}:</strong> {plainSearchName(q.query)}</li>)}
        </ul>
        <Link className="mt-3 inline-block font-semibold text-teal-glow hover:underline"
          to={`/searches?mode=signals&goal=${encodeURIComponent(`companies hiring funding new website ${keyword}`.trim())}&autorun=1`}>
          Search buying signals now
        </Link>
      </Card>

      <Card>
        <h2 className="font-semibold">Follow-ups and replies</h2>
        <p className="mt-1 text-sm text-mist-300">
          Contacted {rate.contacted} · Replied {rate.replied} · Reply rate {rate.pct}%.
          One gentle follow-up, then stop if they say no.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Field label="Who did you contact?"><input placeholder="Their name" value={fu.name} onChange={(e) => setFu({ ...fu, name: e.target.value })} /></Field>
          <Field label="Channel">
            <select value={fu.channel} onChange={(e) => setFu({ ...fu, channel: e.target.value })}>
              <option value="email">Email</option><option value="whatsapp">WhatsApp</option>
              <option value="dm">Social DM</option><option value="call">Call</option>
            </select>
          </Field>
          <Field label="Follow up on"><input type="date" value={fu.dueAt} onChange={(e) => setFu({ ...fu, dueAt: e.target.value })} /></Field>
        </div>
        <Button className="mt-3" disabled={!fu.name.trim()} onClick={() => {
          setFollowUps([{ id: Date.now() + '', name: fu.name.trim(), channel: fu.channel, contactedAt: today(), dueAt: fu.dueAt, status: 'waiting', note: '' }, ...followUps]);
          setFu({ ...fu, name: '' });
        }}>Track follow-up</Button>
        <ul className="mt-3 space-y-2">
          {sortedFu.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className={f.due ? 'font-bold text-amber-300' : ''}>
                {`${f.due ? 'Due now — ' : ''}${displayName(cleanInline(f.name))} · ${plainLabel(f.channel)} · follow up ${formatDate(f.dueAt)} · ${plainLabel(f.status)}`}
              </span>
              {(['replied', 'closed', 'no_reply'] as const).map((status) => (
                <Button key={status} variant="ghost" onClick={() => setFollowUps(followUps.map((x) => x.id === f.id ? { ...x, status } : x))}>
                  {status === 'no_reply' ? 'No reply' : status[0].toUpperCase() + status.slice(1)}
                </Button>
              ))}
              <Button variant="ghost" onClick={() => confirm('Delete this follow-up?') && setFollowUps(followUps.filter((x) => x.id !== f.id))}>Delete</Button>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <h2 className="font-semibold">Proof and testimonials</h2>
        <p className="mt-1 text-sm text-mist-300">
          {`Real proof only. ${plural(publishable.length, 'item')} can be published.`}
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Customer name"><input placeholder="Who said it?" value={pr.name} onChange={(e) => setPr({ ...pr, name: e.target.value })} /></Field>
          <Field label="Kind">
            <select value={pr.kind} onChange={(e) => setPr({ ...pr, kind: e.target.value as ProofItem['kind'] })}>
              <option value="testimonial">Testimonial</option>
              <option value="case_study">Case study</option>
              <option value="result">Result</option>
            </select>
          </Field>
          <Field label="Their exact words"><textarea rows={2} placeholder="Their exact words, with permission" value={pr.quote} onChange={(e) => setPr({ ...pr, quote: e.target.value })} /></Field>
          <Field label="Real result (if any)"><input value={pr.result} onChange={(e) => setPr({ ...pr, result: e.target.value })} placeholder="e.g. Saved 5 hours a week" /></Field>
        </div>
        <label className="mt-3 flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={pr.permission} onChange={(e) => setPr({ ...pr, permission: e.target.checked })} />
          They gave permission to publish this
        </label>
        <Button disabled={!pr.name.trim() || !pr.quote.trim()} onClick={() => {
          setProof([{ id: Date.now() + '', ...pr, at: today() }, ...proof]);
          setPr({ name: '', quote: '', result: '', kind: 'testimonial', permission: false });
        }}>Save proof</Button>
        <ul className="mt-4 space-y-3">
          {proof.map((p) => (
            <li key={p.id} className="rounded-xl border border-navy-700 p-4 text-sm">
              <pre className="whitespace-pre-wrap font-sans">{caseStudyText(p, business?.name ?? '')}</pre>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button variant="ghost" disabled={!p.permission} onClick={() => navigator.clipboard?.writeText(caseStudyText(p, business?.name ?? ''))}>
                  Copy case study
                </Button>
                <Button variant="ghost" onClick={() => confirm('Delete this proof?') && setProof(proof.filter((x) => x.id !== p.id))}>Delete</Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
