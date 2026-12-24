import { useCallback, useEffect, useMemo, useState } from 'react';
import { cleanInline } from '../lib/markdown';
import { formatNumber, plural } from '../lib/format';
import { growthShareSummary, shareHtml } from '../lib/shareReport';
import { downloadText, exportFilename } from '../lib/s4';
import { Link } from 'react-router-dom';
import { Button, Card, EmptyState, ErrorNote, Spinner } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { errorMessage } from '../lib/errors';
import {
  LAUNCH_CHANNELS, dailyActions, funnelCounts, growthProgress, launchChecklist,
  nextBestActions, postDrafts, readGrowth, sourceRoi,
  type Campaign, type GrowthState,
} from '../lib/growth';
import { requireSupabase } from '../lib/supabase';
import { LEAD_STAGES, type Business, type Lead } from '../lib/types';

const num = (v: string) => Math.max(0, Number(v) || 0);

export default function GrowthPage() {
  const { current, businesses, refresh } = useWorkspace();
  const [bizId, setBizId] = useState('');
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draft, setDraft] = useState<GrowthState | null>(null);
  const [camp, setCamp] = useState({ name: '', audience: '', channel: '', goal: '' });

  const biz: Business | undefined = businesses.find((b) => b.id === bizId) ?? businesses[0];

  useEffect(() => { if (biz && bizId !== biz.id) setBizId(biz.id); }, [biz, bizId]);
  useEffect(() => { if (biz) setDraft(readGrowth(biz.icp)); }, [biz?.id]); // eslint-disable-line

  const load = useCallback(async () => {
    if (!current) return;
    setLoading(true);
    const { data, error: qErr } = await requireSupabase()
      .from('leads').select('*').eq('workspace_id', current.id).is('deleted_at', null).limit(500);
    if (qErr) setError(qErr.message); else setLeads((data ?? []) as Lead[]);
    setLoading(false);
  }, [current]);
  useEffect(() => { void load(); }, [load]);

  const bizLeads = useMemo(
    () => (biz ? leads.filter((l) => !l.business_id || l.business_id === biz.id) : leads),
    [leads, biz],
  );
  const savedGrowth = biz ? readGrowth(biz.icp) : null;
  const progress = savedGrowth ? growthProgress(savedGrowth, bizLeads) : null;
  const funnel = funnelCounts(bizLeads);
  const roi = sourceRoi(bizLeads);

  async function save(next: GrowthState, msg: string) {
    if (!biz) return;
    setDraft(next);
    const icp = { ...(biz.icp ?? {}), growth: next };
    const { error: upErr } = await requireSupabase()
      .from('businesses').update({ icp }).eq('id', biz.id);
    if (upErr) { setError(errorMessage(upErr, 'Could not save growth data.')); return; }
    const { data: check } = await requireSupabase()
      .from('businesses').select('icp').eq('id', biz.id).maybeSingle();
    const saved = readGrowth((check as { icp?: unknown } | null)?.icp);
    setNotice(JSON.stringify(saved) === JSON.stringify(next)
      ? `${msg} Saved.`
      : `${msg} Saved, but read-back differed — reload to check.`);
    await refresh(current?.id);
  }

  if (!current) return null;
  if (businesses.length === 0) {
    return (
      <div className="space-y-4">
        <h1>Growth targets</h1>
        <EmptyState title="Add a business first"
          body="Targets, campaigns and launch drafts are per business. Add one in Settings, then set your user, company and money target here." />
        <Link to="/settings" className="font-semibold text-teal-glow hover:underline">Go to Settings →</Link>
      </div>
    );
  }
  if (!biz || !draft || !progress) return <Spinner label="Loading growth…" />;

  const t = draft.target;
  const setTarget = (patch: Partial<typeof t>) =>
    setDraft({ ...draft, target: { ...t, ...patch } });
  const savedT = savedGrowth!.target;
  const hasTarget = savedT.users > 0 || savedT.companies > 0 || savedT.revenue > 0;
  const actions = nextBestActions({
    progress, funnel, roi, closingSoon: [], dueSearches: 0,
    hasTarget, hasBusiness: true,
  });
  const drafts = postDrafts(biz);

  function toggleDone(c: Campaign, itemId: string) {
    const done = c.done.includes(itemId) ? c.done.filter((d) => d !== itemId) : [...c.done, itemId];
    void save({ ...draft!, campaigns: draft!.campaigns.map((x) => (x.id === c.id ? { ...x, done } : x)) }, 'Checklist updated.');
  }
  function toggleApproved(c: Campaign, draftId: string) {
    const approvedDrafts = c.approvedDrafts.includes(draftId)
      ? c.approvedDrafts.filter((d) => d !== draftId) : [...c.approvedDrafts, draftId];
    void save({ ...draft!, campaigns: draft!.campaigns.map((x) => (x.id === c.id ? { ...x, approvedDrafts } : x)) },
      approvedDrafts.includes(draftId) ? 'Draft approved — you post it yourself, nothing auto-posts.' : 'Approval removed.');
  }

  return (
    <div className="space-y-6">
      <header>
        <h1>Growth targets</h1>
        <p className="mt-1 text-sm text-mist-300">
You set the target. We show the daily steps and which source brings users and money.
        </p>
      </header>
      <ErrorNote message={error} />
      {notice ? <p className="rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100">{cleanInline(notice ?? '')}</p> : null}

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">Business
          <select value={biz.id} onChange={(e) => setBizId(e.target.value)} className="block">
            {businesses.map((b) => <option key={b.id} value={b.id}>{cleanInline(String(b.name ?? ''))}</option>)}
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
              <Link to={a.href} className="font-semibold text-teal-glow hover:underline">{cleanInline(String(a.title ?? ''))}</Link>
              <p className="mt-1 text-mist-300">{cleanInline(String(a.detail ?? ''))}</p>
            </li>
          ))}
        </ol>
      </Card>

      <Card>
        <h2 className="font-semibold">Your target for {biz.name}</h2>
        <p className="mt-1 text-xs text-mist-400">
          You set these numbers yourself — Lead Agent does not preset any target. Nothing counts as your target until you press Save target. Individual users + companies + money, with a deadline you choose. Progress = your manual counts
          below plus conversions recorded on the leads board. Manual counts are labelled manual —
          Lead Agent never invents users or revenue.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm">Target individual users
            <input type="number" min={0} value={t.users || ''} placeholder="Leave blank until you decide" onChange={(e) => setTarget({ users: num(e.target.value) })} /></label>
          <label className="text-sm">Target companies
            <input type="number" min={0} value={t.companies || ''} placeholder="Leave blank until you decide" onChange={(e) => setTarget({ companies: num(e.target.value) })} /></label>
          <label className="text-sm">Money target
            <input type="number" min={0} value={t.revenue || ''} placeholder="Leave blank until you decide" onChange={(e) => setTarget({ revenue: num(e.target.value) })} /></label>
          <label className="text-sm">Currency
            <input value={t.currency} placeholder="Leave blank until you decide" onChange={(e) => setTarget({ currency: e.target.value.toUpperCase().slice(0, 3) })} /></label>
          <label className="text-sm">Deadline
            <input type="date" value={t.deadline} onChange={(e) => setTarget({ deadline: e.target.value })} /></label>
          <label className="text-sm">Users so far (manual count)
            <input type="number" min={0} value={t.manualUsers || ''} placeholder="Leave blank until you decide" onChange={(e) => setTarget({ manualUsers: num(e.target.value) })} /></label>
          <label className="text-sm">Companies so far (manual)
            <input type="number" min={0} value={t.manualCompanies || ''} placeholder="Leave blank until you decide" onChange={(e) => setTarget({ manualCompanies: num(e.target.value) })} /></label>
          <label className="text-sm">Revenue so far (manual)
            <input type="number" min={0} value={t.manualRevenue || ''} placeholder="Leave blank until you decide" onChange={(e) => setTarget({ manualRevenue: num(e.target.value) })} /></label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => void save(draft, 'Target saved.')}>Save target</Button>
          <Button variant="ghost" onClick={() => { void navigator.clipboard?.writeText(growthShareSummary({ business: biz.name, users: progress.users, companies: progress.companies, revenue: progress.revenue, currency: savedT.currency })); setNotice('Growth share summary copied. No leads or contact details included.'); }}>Copy share summary</Button>
          <Button variant="ghost" onClick={() => downloadText(exportFilename('growth-report', 'html'), shareHtml('Lead Agent growth report', growthShareSummary({ business: biz.name, users: progress.users, companies: progress.companies, revenue: progress.revenue, currency: savedT.currency })), 'text/html')}>Download shareable report</Button>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            { label: 'Individual users', have: progress.users, target: savedT.users, pct: progress.pctUsers, gap: progress.userGap,
              pace: progress.usersPerDay !== null ? `Need about ${progress.usersPerDay}/day` : '' },
            { label: 'Companies', have: progress.companies, target: savedT.companies, pct: progress.pctCompanies, gap: progress.companyGap,
              pace: progress.companiesPerWeek !== null ? `Need about ${progress.companiesPerWeek}/week` : '' },
            { label: savedT.currency ? `Money (${savedT.currency})` : 'Money', have: progress.revenue, target: savedT.revenue, pct: progress.pctRevenue, gap: progress.revenueGap,
              pace: progress.revenuePerWeek !== null ? `Need about ${progress.revenuePerWeek}/week` : '' },
          ].map((row) => (
            <div key={row.label} className="rounded-xl border border-navy-700 p-3">
              <p className="text-sm font-semibold">{cleanInline(String(row.label ?? ''))}</p>
              <p className="mt-1 text-2xl font-bold">{formatNumber(row.have)}<span className="text-sm text-mist-400"> / {row.target ? formatNumber(row.target) : 'no target'}</span></p>
              <div className="mt-2 h-2 rounded-full bg-navy-700" role="progressbar" aria-label={`${row.label} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={row.pct}>
                <div className="h-2 rounded-full bg-teal-500" style={{ width: `${row.pct}%` }} />
              </div>
              <p className="mt-1 text-xs text-mist-400">
                {row.target ? `${row.pct}% · ${formatNumber(row.gap)} to go` : 'No target set yet — you set it above and save'}
                {row.pace ? ` · ${row.pace}` : ''}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-sm text-mist-300">
          {progress.daysLeft === null ? 'No deadline set — add one to get a daily pace.'
            : progress.overdue ? `Deadline passed ${plural(Math.abs(progress.daysLeft), 'day')} ago — set a new one and keep going.`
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
            Record a conversion on any lead (Leads board → open lead → Record user/company + value)
            and it counts toward your target automatically.
          </p>
        </Card>
        <Card>
          <h2 className="font-semibold">Which source brings users and money</h2>
          {roi.length === 0 ? (
            <p className="mt-2 text-sm text-mist-400">No leads yet — run a search first.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {roi.slice(0, 8).map((r) => (
                <li key={r.source} className="rounded-lg border border-navy-700 px-3 py-2">
                  <strong>{cleanInline(String(r.source ?? ''))}</strong>
                  <span className="text-mist-300"> · {plural(r.leads, 'lead')} · {plural(r.customers, 'customer')} · {formatNumber(r.revenue)}{savedT.currency ? ` ${savedT.currency}` : ''} recorded</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-mist-400">Revenue is only what you recorded on converted leads. Double down on sources with customers, drop sources with none.</p>
        </Card>
      </div>

      <Card>
        <h2 className="font-semibold">Daily action list</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-mist-200">
          {dailyActions(progress, funnel).map((a) => <li key={a}>{cleanInline(a)}</li>)}
        </ul>
      </Card>

      <Card>
        <h2 className="font-semibold">Launch channels — where users already gather</h2>
        <p className="mt-1 text-xs text-mist-400">
          DevHunt search is live in Searches (tick “DevHunt tools”). Launching itself is always
          manual on the channel site — Lead Agent prepares the checklist and drafts, you post.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {LAUNCH_CHANNELS.map((c) => (
            <div key={c.key} className="rounded-xl border border-navy-700 p-3 text-sm">
              <p className="font-semibold">
                <a href={c.url} target="_blank" rel="noreferrer" className="text-teal-glow hover:underline">{cleanInline(String(c.label ?? ''))}</a>
                <span className="ml-2 rounded-full bg-navy-700 px-2 py-0.5 text-xs">{cleanInline(String(c.status ?? ''))}</span>
              </p>
              <p className="mt-1 text-mist-300">{cleanInline(String(c.audience ?? ''))} · {c.cost}</p>
              <p className="mt-1 text-mist-400">{cleanInline(String(c.note ?? ''))}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Link to={`/searches?goal=${encodeURIComponent(c.searchGoal)}&mode=customers&autorun=1`}
                  className="rounded-lg border border-teal-800 px-2 py-1 text-xs font-semibold text-teal-glow hover:bg-teal-950/40">
                  Search this angle
                </Link>
                <Button variant="ghost" className="px-2 py-1 text-xs"
                  onClick={() => setCamp({ ...camp, channel: c.key, name: `${biz.name} on ${c.label}` })}>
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
            <input value={camp.name} onChange={(e) => setCamp({ ...camp, name: e.target.value })} placeholder={`${biz.name} launch`} /></label>
          <label className="text-sm">Audience
            <input value={camp.audience} onChange={(e) => setCamp({ ...camp, audience: e.target.value })} placeholder={biz.icp?.who_uses ?? 'Who exactly?'} /></label>
          <label className="text-sm">Channel
            <select value={camp.channel} onChange={(e) => setCamp({ ...camp, channel: e.target.value })}>
              <option value="">Choose a channel</option>
              {LAUNCH_CHANNELS.map((c) => <option key={c.key} value={c.key}>{cleanInline(String(c.label ?? ''))}</option>)}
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
            void save({ ...draft, campaigns: [c, ...draft.campaigns] }, 'Campaign created.');
            setCamp({ name: '', audience: '', channel: '', goal: '' });
          }}>
          Create campaign
        </Button>

        {draft.campaigns.length === 0 ? (
          <p className="mt-4 text-sm text-mist-400">No campaigns yet. Start with one launch channel above.</p>
        ) : draft.campaigns.map((c) => {
          const items = launchChecklist(c.channel);
          const channel = LAUNCH_CHANNELS.find((x) => x.key === c.channel);
          return (
            <div key={c.id} className="mt-4 rounded-xl border border-navy-700 p-4">
              <p className="font-semibold">{cleanInline(String(c.name ?? ''))}
                <span className="ml-2 text-xs text-mist-400">
                  {channel?.label ?? c.channel}{c.audience ? ` · ${c.audience}` : ''}{c.goal ? ` · Goal: ${c.goal}` : ''}
                  {` · ${c.done.length}/${items.length} checklist done`}
                </span>
              </p>
              <ul className="mt-3 space-y-1 text-sm">
                {items.map((item) => (
                  <li key={item.id}>
                    <label className="flex cursor-pointer items-start gap-2">
                      <input type="checkbox" className="mt-1 w-auto"
                        checked={c.done.includes(item.id)} onChange={() => toggleDone(c, item.id)} />
                      <span className={c.done.includes(item.id) ? 'text-mist-500 line-through' : ''}>{cleanInline(String(item.label ?? ''))}</span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="mt-4 space-y-3">
                <p className="text-sm font-semibold">Post drafts — approve, copy, post yourself (never auto-post)</p>
                {drafts.map((d) => (
                  <div key={d.id} className="rounded-lg bg-navy-950/60 p-3 text-sm">
                    <p className="font-medium">{cleanInline(String(d.title ?? ''))} <span className="text-xs text-mist-400">· {d.channel}</span></p>
                    <p className="mt-1 whitespace-pre-line text-mist-300">{cleanInline(d.body)}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => toggleApproved(c, d.id)}>
                        {c.approvedDrafts.includes(d.id) ? 'Approved ✓ (tap to undo)' : 'Approve draft'}
                      </Button>
                      <Button variant="ghost" className="px-2 py-1 text-xs"
                        disabled={!c.approvedDrafts.includes(d.id)}
                        onClick={() => {
                          void navigator.clipboard.writeText(`${d.title}\n\n${d.body}`);
                          setNotice('Draft copied. Post it yourself on the channel — Lead Agent never auto-posts.');
                        }}>
                        Copy (after approval)
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
              <Button variant="danger" className="mt-3 px-2 py-1 text-xs"
                onClick={() => void save({ ...draft, campaigns: draft.campaigns.filter((x) => x.id !== c.id) }, 'Campaign deleted.')}>
                Delete campaign
              </Button>
            </div>
          );
        })}
      </Card>
    </div>
  );
}
