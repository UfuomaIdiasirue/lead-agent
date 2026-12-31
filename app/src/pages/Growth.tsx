import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { friendlyError } from '../lib/friendlyError';
import { cleanInline } from '../lib/markdown';
import { currencyForCountry, formatNumber, plainLabel, plural } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { growthShareSummary, shareHtml } from '../lib/shareReport';
import { downloadText, exportFilename } from '../lib/s4';
import { Link } from 'react-router-dom';
import { Button, Card, EmptyState, ErrorNote, Spinner, NoWorkspace } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { errorMessage } from '../lib/errors';
import {
  LAUNCH_CHANNELS, dailyActions, funnelCounts, growthProgress, launchChecklist,
  nextBestActions, plainSourceName, postDrafts, readGrowth, sourceRoi,
  type Campaign, type GrowthState,
} from '../lib/growth';
import { requireSupabase } from '../lib/supabase';
import { dedupeLeads } from '../lib/cardFormats';
import { LEAD_STAGES, type Business, type Lead } from '../lib/types';

const num = (v: string) => Math.max(0, Number(v) || 0);
const SYMBOLS: Record<string, string> = { NGN: '₦', USD: '$', GBP: '£', EUR: '€', GHS: 'GH₵', KES: 'KSh', ZAR: 'R', CAD: 'CA$', AUD: 'A$' };
/** Plain source name: Exa MCP / exa-mcp / Brave all read "Web search". */
const plainSource = (source: string): string =>
  /^(exa|brave)([-_ ]?(mcp|api))?$/i.test(source.trim()) ? 'Web search' : plainSourceName(source);
/** Plain text: casing, "(s)" grammar, "closes in 0 days". */
const plainText = (v: string | null | undefined): string => cleanInline(String(v ?? ''))
  .replace(/\bExa\s+(mcp|api)\b/gi, 'web search')
  .replace(/\bAi\b/g, 'AI').replace(/\bSaa s\b/g, 'SaaS').replace(/\bHr\b/g, 'HR')
  .replace(/(\d+)\s+(\w+)\(s\)/g, (_m, n: string, w: string) => plural(Number(n), w))
  .replace(/\bcloses in 0 days\b/gi, 'closes today')
  .replace(/\b[be]stieconnect\b/gi, 'BestieConnect');

export default function GrowthPage() {
  const { current, businesses, refresh } = useWorkspace();
  const { user } = useAuth();
  const [bizId, setBizId] = useState('');
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState<GrowthState | null>(null);
  const [camp, setCamp] = useState({ name: '', audience: '', channel: '', goal: '' });

  const biz: Business | undefined = businesses.find((b) => b.id === bizId) ?? businesses[0];
  const latestRef = useRef<GrowthState | null>(null);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const loadGenRef = useRef(0);
  const workspaceRef = useRef<string | null>(null);
  workspaceRef.current = current?.id ?? null;

  useEffect(() => { if (biz && bizId !== biz.id) setBizId(biz.id); }, [biz, bizId]);
  useEffect(() => {
    if (biz) { const g = readGrowth(biz.icp); latestRef.current = g; setDraft(g); }
  }, [biz?.id]); // eslint-disable-line
  useEffect(() => { if (draft) latestRef.current = draft; }, [draft]);
  // Currency prefill: profile country first (Nigeria -> NGN), then the
  // business geography. Only fills a blank currency; never overwrites.
  useEffect(() => {
    const parts = String(biz?.icp?.geographies ?? '').split(/[,;/]/);
    const fromGeo = parts.map((p) => currencyForCountry(p)).find(Boolean)
      || (/\bnigeria\b/i.test(String(biz?.icp?.geographies ?? '')) ? 'NGN' : '');
    if (fromGeo) setDraft((d) => (d && !d.target.currency ? { ...d, target: { ...d.target, currency: fromGeo } } : d));
  }, [biz?.id, biz?.icp?.geographies]);
  useEffect(() => {
    if (!user) return;
    let live = true;
    requireSupabase().from('profiles').select('country').eq('id', user.id).maybeSingle()
      .then(({ data }) => {
        const cur = currencyForCountry(data?.country as string | undefined);
        if (live && cur) setDraft((d) => (d && !d.target.currency ? { ...d, target: { ...d.target, currency: cur } } : d));
      }, () => {});
    return () => { live = false; };
  }, [user]);

  const load = useCallback(async () => {
    if (!current) return;
    const gen = ++loadGenRef.current;
    const ws = current.id;
    setLoading(true);
    const { data, error: qErr } = await requireSupabase()
      .from('leads').select('*').eq('workspace_id', ws).is('deleted_at', null).limit(500);
    if (gen !== loadGenRef.current || workspaceRef.current !== ws) return;
    if (qErr) setError(friendlyError(qErr)); else setLeads((data ?? []) as Lead[]);
    setLoading(false);
  }, [current]);
  useEffect(() => { void load(); }, [load]);

  // Same deduped dataset for total, funnel and source counts, so
  // 300 in total can never sit beside source counts adding to 299.
  const bizLeads = useMemo(
    () => dedupeLeads(biz ? leads.filter((l) => !l.business_id || l.business_id === biz.id) : leads),
    [leads, biz],
  );
  const savedGrowth = biz ? readGrowth(biz.icp) : null;
  const progress = savedGrowth ? growthProgress(savedGrowth, bizLeads) : null;
  const funnel = funnelCounts(bizLeads);
  const roi = [...sourceRoi(bizLeads).reduce((acc, r) => {
    const label = plainSource(r.source);
    const prev = acc.get(label) ?? { source: label, leads: 0, customers: 0, revenue: 0 };
    acc.set(label, { source: label, leads: prev.leads + r.leads,
      customers: prev.customers + r.customers, revenue: prev.revenue + r.revenue });
    return acc;
  }, new Map<string, { source: string; leads: number; customers: number; revenue: number }>()).values()]
    .sort((a, b) => b.customers - a.customers || b.leads - a.leads);

  /** Serialized transform-save. The next state is computed from the
   * latest local state (rapid toggles cannot overwrite each other),
   * saves run one by one, and the icp object is re-read fresh right
   * before writing so only `growth` changes — Revenue or Settings
   * edits to other icp keys are never overwritten by a stale copy. */
  function save(transform: (prev: GrowthState) => GrowthState, msg: string) {
    if (!biz || !latestRef.current) return;
    const bizId = biz.id;
    const ws = current?.id;
    const next = transform(latestRef.current);
    latestRef.current = next;
    setDraft(next);
    saveChainRef.current = saveChainRef.current.then(async () => {
      const db = requireSupabase();
      const { data: freshRow, error: readErr } = await db
        .from('businesses').select('icp').eq('id', bizId).maybeSingle();
      if (readErr || !freshRow) {
        setError('Could not save growth data — nothing was overwritten. Check your connection and try again.');
        return;
      }
      const icp = { ...((freshRow.icp as Record<string, unknown> | null) ?? {}), growth: next };
      let q = db.from('businesses').update({ icp }).eq('id', bizId);
      if (ws) q = q.eq('workspace_id', ws);
      const { error: upErr } = await q;
      if (upErr) {
        setError(errorMessage(upErr, 'Could not save growth data.'));
        if (latestRef.current === next) {
          const back = readGrowth(freshRow.icp);
          latestRef.current = back; setDraft(back);
        }
        return;
      }
      const { data: check } = await db
        .from('businesses').select('icp').eq('id', bizId).maybeSingle();
      const saved = readGrowth((check as { icp?: unknown } | null)?.icp);
      setNotice(JSON.stringify(saved) === JSON.stringify(next)
        ? `${msg} Saved.`
        : `${msg} Saved, but read-back differed — reload to check.`);
      await refresh(ws);
    }).catch(() => setError('Could not save growth data.'));
  }

  if (!current) return <NoWorkspace />;
  if (businesses.length === 0) {
    return (
      <div className="space-y-4">
        <h1>Growth targets</h1>
        <EmptyState title="Add a business first"
          body="Add a business in Settings, then set your targets here." />
        <Link to="/settings" className="font-semibold text-teal-glow hover:underline">Go to Settings →</Link>
      </div>
    );
  }
  if (!biz || !draft || !progress) return <Spinner label="Loading growth…" />;

  const t = draft.target;
  const setTarget = (patch: Partial<typeof t>) =>
    setDraft({ ...draft, target: { ...t, ...patch } });
  const savedT = { ...savedGrowth!.target, currency: savedGrowth!.target.currency || draft.target.currency };
  const hasTarget = savedT.users > 0 || savedT.companies > 0 || savedT.revenue > 0;
  const actions = nextBestActions({
    progress, funnel, roi, closingSoon: [], dueSearches: 0,
    hasTarget, hasBusiness: true,
  });
  const drafts = postDrafts(biz);

  function toggleDone(c: Campaign, itemId: string) {
    const done = c.done.includes(itemId) ? c.done.filter((d) => d !== itemId) : [...c.done, itemId];
    save((prev) => ({ ...prev, campaigns: prev.campaigns.map((x) => (x.id === c.id ? { ...x, done } : x)) }), 'Checklist updated.');
  }
  function toggleApproved(c: Campaign, draftId: string) {
    const approvedDrafts = c.approvedDrafts.includes(draftId)
      ? c.approvedDrafts.filter((d) => d !== draftId) : [...c.approvedDrafts, draftId];
    save((prev) => ({ ...prev, campaigns: prev.campaigns.map((x) => (x.id === c.id ? { ...x, approvedDrafts } : x)) }),
      approvedDrafts.includes(draftId) ? 'Draft approved. Post it yourself.' : 'Approval removed.');
  }

  return (
    <div className="space-y-6">
      <header>
        <h1>Growth targets</h1>
        <p className="mt-1 text-sm text-mist-300">
Set your target. See daily steps and best sources.
        </p>
      </header>
      <ErrorNote message={error} />
      {notice ? <p className="rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100">{cleanInline(notice ?? '')}</p> : null}

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">Business
          <select value={biz.id} onChange={(e) => setBizId(e.target.value)} className="block">
            {businesses.map((b) => <option key={b.id} value={b.id}>{plainText(b.name)}</option>)}
          </select>
        </label>
        {loading ? <span className="text-sm text-mist-400">Loading leads…</span> : null}
      </div>

      <Card>
        <h2 className="font-semibold">Do these next</h2>
        <ol className="mt-3 space-y-2">
          {actions.map((a, i) => (
            <li key={a.title} className="rounded-xl border border-navy-700 p-3 text-sm">
              <span className="mr-2 font-bold text-teal-glow">{i + 1}.</span>
              <Link to={a.href} className="font-semibold text-teal-glow hover:underline">{plainText(a.title)}</Link>
              <p className="mt-1 text-mist-300">{plainText(a.detail)}</p>
            </li>
          ))}
        </ol>
      </Card>

      <Card>
        <h2 className="font-semibold">Your target for {plainText(biz.name)}</h2>
        <p className="mt-1 text-xs text-mist-400">
          You set these numbers. Progress counts your manual entries plus recorded conversions.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm">Target individual users
            <input type="number" min={0} value={t.users || ''} placeholder="Optional" onChange={(e) => setTarget({ users: num(e.target.value) })} /></label>
          <label className="text-sm">Target companies
            <input type="number" min={0} value={t.companies || ''} placeholder="Optional" onChange={(e) => setTarget({ companies: num(e.target.value) })} /></label>
          <label className="text-sm">Money target
            <input type="number" min={0} value={t.revenue || ''} placeholder="Optional" onChange={(e) => setTarget({ revenue: num(e.target.value) })} /></label>
          <label className="text-sm">Currency code (NGN for ₦)
            <input value={t.currency} placeholder="e.g. NGN" onChange={(e) => setTarget({ currency: e.target.value.toUpperCase().slice(0, 3) })} /></label>
          <label className="text-sm">Deadline
            <input type="date" value={t.deadline} onChange={(e) => setTarget({ deadline: e.target.value })} /></label>
          <label className="text-sm">Users so far (manual count)
            <input type="number" min={0} value={t.manualUsers || ''} placeholder="Optional" onChange={(e) => setTarget({ manualUsers: num(e.target.value) })} /></label>
          <label className="text-sm">Companies so far (manual)
            <input type="number" min={0} value={t.manualCompanies || ''} placeholder="Optional" onChange={(e) => setTarget({ manualCompanies: num(e.target.value) })} /></label>
          <label className="text-sm">Revenue so far (manual)
            <input type="number" min={0} value={t.manualRevenue || ''} placeholder="Optional" onChange={(e) => setTarget({ manualRevenue: num(e.target.value) })} /></label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => save((prev) => ({ ...prev, target: draft.target }), 'Target saved.')}>Save target</Button>
          <Button variant="ghost" onClick={() => { void navigator.clipboard?.writeText(growthShareSummary({ business: biz.name, users: progress.users, companies: progress.companies, revenue: progress.revenue, currency: savedT.currency })); setNotice('Share summary copied.'); }}>Copy share summary</Button>
          <Button variant="ghost" onClick={() => downloadText(exportFilename('growth-report', 'html'), shareHtml('Lead Agent growth report', growthShareSummary({ business: biz.name, users: progress.users, companies: progress.companies, revenue: progress.revenue, currency: savedT.currency })), 'text/html')}>Download shareable report</Button>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            { label: 'Individual users', have: progress.users, target: savedT.users, pct: progress.pctUsers, gap: progress.userGap,
              pace: progress.usersPerDay !== null ? `Need about ${progress.usersPerDay} per day` : '' },
            { label: 'Companies', have: progress.companies, target: savedT.companies, pct: progress.pctCompanies, gap: progress.companyGap,
              pace: progress.companiesPerWeek !== null ? `Need about ${progress.companiesPerWeek} per week` : '' },
            { label: savedT.currency ? `Money (${SYMBOLS[savedT.currency] ?? savedT.currency})` : 'Money (currency not stated)', have: progress.revenue, target: savedT.revenue, pct: progress.pctRevenue, gap: progress.revenueGap,
              pace: progress.revenuePerWeek !== null ? `Need about ${savedT.currency ? (SYMBOLS[savedT.currency] ?? '') : ''}${progress.revenuePerWeek} per week` : '' },
          ].map((row) => (
            <div key={row.label} className="rounded-xl border border-navy-700 p-3">
              <p className="text-sm font-semibold">{plainText(row.label)}</p>
              <p className="mt-1 text-2xl font-bold">{formatNumber(row.have)}<span className="text-sm text-mist-400"> / {row.target ? formatNumber(row.target) : 'no target'}</span></p>
              <div className="mt-2 h-2 rounded-full bg-navy-700" role="progressbar" aria-label={`${row.label} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={row.pct}>
                <div className="h-2 rounded-full bg-teal-500" style={{ width: `${row.pct}%` }} />
              </div>
              <p className="mt-1 text-xs text-mist-400">
                {row.target ? `${row.pct}% · ${formatNumber(row.gap)} to go` : 'No target set yet'}
                {row.pace ? ` · ${row.pace}` : ''}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm text-mist-300">
          {progress.daysLeft === null ? 'No deadline set.'
            : progress.overdue ? `Deadline passed ${plural(Math.abs(progress.daysLeft), 'day')} ago.`
            : progress.daysLeft === 0 ? 'Deadline is today.'
            : `${plural(progress.daysLeft, 'day')} left to hit the target.`}
        </p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Funnel — where leads are stuck</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {funnel.map((f) => (
              <li key={f.stage} className="flex items-center justify-between rounded-lg border border-navy-700 px-3 py-2">
                <span>{LEAD_STAGES.find((s) => s.value === f.stage)?.label}</span>
                <strong>{formatNumber(f.count)}</strong>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-mist-400">
            Record a conversion on a lead and it counts here.
          </p>
        </Card>
        <Card>
          <h2 className="font-semibold">Which source brings users and money</h2>
          {roi.length === 0 ? (
            <p className="mt-2 text-sm text-mist-400">No leads yet — run a search first.</p>
          ) : (
            <>
            <p className="mt-2 text-xs text-mist-400">
              {plural(bizLeads.length, 'lead')} in total. Source counts add up to {formatNumber(roi.reduce((sum, r) => sum + r.leads, 0))} because one lead can be found by more than one source, so it is counted under each source that found it.
            </p>
            <ul className="mt-3 space-y-2 text-sm">
              {roi.slice(0, 8).map((r) => (
                <li key={r.source} className="rounded-lg border border-navy-700 px-3 py-2">
                  <strong>{plainSource(r.source)}</strong>
                  <span className="text-mist-300">{` · ${plural(r.leads, 'lead')} · ${plural(r.customers, 'customer')} · ${savedT.currency ? `${SYMBOLS[savedT.currency] ?? `${savedT.currency} `}${formatNumber(r.revenue)}` : `${formatNumber(r.revenue)} (currency not stated)`} recorded`}</span>
                </li>
              ))}
            </ul>
            </>
          )}
          <p className="mt-2 text-xs text-mist-400">Only recorded revenue counts. Focus on sources with customers.</p>
        </Card>
      </div>

      <Card>
        <h2 className="font-semibold">Daily action list</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-mist-200">
          {dailyActions(progress, funnel).map((a) => <li key={a}>{plainText(a)}</li>)}
        </ul>
      </Card>

      <Card>
        <h2 className="font-semibold">Launch channels</h2>
        <p className="mt-1 text-xs text-mist-400">
          We prepare drafts and checklists. You post on the channel site.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {LAUNCH_CHANNELS.map((c) => (
            <div key={c.key} className="rounded-xl border border-navy-700 p-3 text-sm">
              <p className="font-semibold">
                <a href={c.url} target="_blank" rel="noreferrer" className="text-teal-glow hover:underline">{plainText(c.label)}</a>
                <span className="ml-2 rounded-full bg-navy-700 px-2 py-0.5 text-xs">{plainLabel(String(c.status ?? '')).replace('Live search', 'Search here').replace('Key needed', 'Setup needed').replace('Manual launch', 'Post yourself')}</span>
              </p>
              <p className="mt-1 text-mist-300">{plainText(c.audience)} · {plainText(c.cost)}</p>
              <p className="mt-1 text-mist-400">{plainText(c.note)}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Link to={`/searches?goal=${encodeURIComponent(c.searchGoal)}&mode=customers&autorun=1`}
                  className="rounded-lg border border-teal-800 px-2 py-1 text-xs font-semibold text-teal-glow hover:bg-teal-950/40">
                  Search this angle
                </Link>
                <Button variant="ghost" className="px-2 py-1 text-xs"
                  onClick={() => setCamp({ ...camp, channel: c.key, name: `${plainText(biz.name)} on ${plainText(c.label)}` })}>
                  Start campaign here
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <h2 className="font-semibold">Acquisition campaigns</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm">Campaign name
            <input value={camp.name} onChange={(e) => setCamp({ ...camp, name: e.target.value })} placeholder={`${plainText(biz.name)} launch`} /></label>
          <label className="text-sm">Audience
            <input value={camp.audience} onChange={(e) => setCamp({ ...camp, audience: e.target.value })} placeholder={biz.icp?.who_uses ?? 'Who exactly?'} /></label>
          <label className="text-sm">Channel
            <select value={camp.channel} onChange={(e) => setCamp({ ...camp, channel: e.target.value })}>
              <option value="">Choose a channel</option>
              {LAUNCH_CHANNELS.map((c) => <option key={c.key} value={c.key}>{plainText(c.label)}</option>)}
              <option value="outreach">Direct outreach</option>
              <option value="partnerships">Partnerships</option>
              <option value="communities">Communities</option>
            </select></label>
          <label className="text-sm">Goal
            <input value={camp.goal} onChange={(e) => setCamp({ ...camp, goal: e.target.value })} placeholder="Your goal — you set it" /></label>
        </div>
        <Button className="mt-3" disabled={!camp.name.trim() || !camp.channel}
          onClick={() => {
            const c: Campaign = {
              id: `c-${Date.now()}`, name: camp.name.trim(), audience: camp.audience.trim(),
              channel: camp.channel, goal: camp.goal.trim(),
              createdAt: new Date().toISOString(), done: [], approvedDrafts: [],
            };
            save((prev) => ({ ...prev, campaigns: [c, ...prev.campaigns] }), 'Campaign created.');
            setCamp({ name: '', audience: '', channel: '', goal: '' });
          }}>
          Create campaign
        </Button>

        {draft.campaigns.length === 0 ? (
          <p className="mt-4 text-sm text-mist-400">No campaigns yet.</p>
        ) : draft.campaigns.map((c) => {
          const items = launchChecklist(c.channel);
          const channel = LAUNCH_CHANNELS.find((x) => x.key === c.channel);
          return (
            <div key={c.id} className="mt-4 rounded-xl border border-navy-700 p-4">
              <p className="font-semibold">{plainText(c.name)}
                <span className="ml-2 text-xs text-mist-400">
                  {plainText(channel?.label ?? plainLabel(c.channel))}{c.audience ? ` · ${plainText(c.audience)}` : ''}{c.goal ? ` · Goal: ${plainText(c.goal)}` : ''}
                  {` · ${c.done.length}/${items.length} checklist done`}
                </span>
              </p>
              <ul className="mt-3 space-y-1 text-sm">
                {items.map((item) => (
                  <li key={item.id}>
                    <label className="flex cursor-pointer items-start gap-2">
                      <input type="checkbox" className="mt-1 w-auto"
                        checked={c.done.includes(item.id)} onChange={() => toggleDone(c, item.id)} />
                      <span className={c.done.includes(item.id) ? 'text-mist-500 line-through' : ''}>{plainText(item.label)}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="mt-4 space-y-3">
                <p className="text-sm font-semibold">Post drafts — approve, then post yourself</p>
                {drafts.map((d) => (
                  <div key={d.id} className="rounded-lg bg-navy-950/60 p-3 text-sm">
                    <p className="font-medium">{plainText(d.title)} <span className="text-xs text-mist-400">· {d.channel}</span></p>
                    <p className="mt-1 whitespace-pre-line text-mist-300">{plainText(d.body)}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => toggleApproved(c, d.id)}>
                        {c.approvedDrafts.includes(d.id) ? 'Approved ✓ (tap to undo)' : 'Approve draft'}
                      </Button>
                      <Button variant="ghost" className="px-2 py-1 text-xs"
                        disabled={!c.approvedDrafts.includes(d.id)}
                        onClick={() => {
                          void navigator.clipboard.writeText(`${plainText(d.title)}\n\n${plainText(d.body)}`);
                          setNotice('Draft copied. Post it yourself.');
                        }}>
                        Copy (after approval)
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
              <Button variant="danger" className="mt-3 px-2 py-1 text-xs"
                onClick={() => save((prev) => ({ ...prev, campaigns: prev.campaigns.filter((x) => x.id !== c.id) }), 'Campaign deleted.')}>
                Delete campaign
              </Button>
            </div>
          );
        })}
      </Card>
    </div>
  );
}
