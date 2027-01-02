import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, Field, copyText } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { useSyncedState } from '../lib/useSyncedState';
import { requireSupabase as requireDb } from '../lib/supabase';
import { bcCall } from '../lib/bestieconnectClient';
import {
  MCP_SCOPES, OPPORTUNITY_SOURCES, REVIEW_SOURCES, aiVisibilityTrend, billingReadiness,
  classifyCommunityPaste, githubChanges, learningPreview, mcpRateLimit, mcpTokenLabel,
  parseOpportunityPaste, parseSeoCsv, planLimit, reminderDue, reviewLabel, socialQueueGate,
  type AiVisibilityRecord, type GithubSnapshot, type SocialQueueItem,
} from '../lib/fixAll';
import {
  COMMUNITY_SETUP_CHECKLIST, HOSTED_DEPLOY_CHECKLIST, SOCIAL_APPROVAL_CHECKLIST, bestieStatusReturn,
  bestieTestTask, checkoutEnabled, dedupeAlerts, generateDeadlineReminders, hostedHealth,
  importOpportunities, mailboxHealth, ownEmailTestDraft, removeSocialQueueItem, socialOAuthState, transitionSocial,
  type SocialStatus,
} from '../lib/continueBuild';

interface State {
  alerts: { email: boolean; telegram: boolean; browser: boolean; competitor: boolean };
  deadlines: { name: string; date: string }[];
  github: GithubSnapshot[]; aiRows: AiVisibilityRecord[];
  learning: { optIn: boolean; cohort: number };
  mcp: { label: string; scopes: string[]; revoked: boolean } | null;
  seoRows: ReturnType<typeof parseSeoCsv>; reviews: { source: string; text: string; label: string }[];
  opportunities: ReturnType<typeof parseOpportunityPaste>[];
  community: { source: string; text: string; label: string }[];
  social: SocialQueueItem[]; billing: { proPrice: string; agencyPrice: string; provider: string; keysSaved: boolean };
  email: { mailboxConnected: boolean; approved: boolean; sent: boolean; replySeen: boolean; optOutSeen: boolean };
  bestie: { privacyApproved: boolean; addressConfirmed: boolean; apiReady: boolean; testTaskDone: boolean };
}
const DEFAULT: State = { alerts: { email: false, telegram: false, browser: false, competitor: false }, deadlines: [], github: [], aiRows: [],
  learning: { optIn: false, cohort: 0 }, mcp: null, seoRows: [], reviews: [], opportunities: [], community: [], social: [],
  billing: { proPrice: '', agencyPrice: '', provider: '', keysSaved: false },
  email: { mailboxConnected: false, approved: false, sent: false, replySeen: false, optOutSeen: false },
  bestie: { privacyApproved: false, addressConfirmed: false, apiReady: false, testTaskDone: false } };

export default function SetupCentrePage() {
  const { user } = useAuth(); const { current } = useWorkspace();
  const [s, setS, syncStatus] = useSyncedState<State>('la-setup-centre', 'setupCentre', DEFAULT);
  const [msg, setMsg] = useState(''); const [deadlineName, setDeadlineName] = useState(''); const [deadlineDate, setDeadlineDate] = useState('');
  const [repo, setRepo] = useState(''); const [aiQuery, setAiQuery] = useState(''); const [aiPlatform, setAiPlatform] = useState('Manual check');
  const [tokenOnce, setTokenOnce] = useState(''); const [seoText, setSeoText] = useState(''); const [reviewText, setReviewText] = useState('');
  const [oppText, setOppText] = useState(''); const [communityText, setCommunityText] = useState(''); const [socialText, setSocialText] = useState('');
  const [socialPlatform, setSocialPlatform] = useState('LinkedIn');
  const [alertInbox, setAlertInbox] = useState<{ id: string; title: string; channel: string; status: string; created_at: string }[]>([]);
  const [alertInboxNote, setAlertInboxNote] = useState('');
  const [tgToken, setTgToken] = useState(''); const [tgChatId, setTgChatId] = useState('');
  const [tgStatus, setTgStatus] = useState<{ connected: boolean; botUsername?: string; chatIdMasked?: string; setupPending?: boolean } | null>(null);
  const [tgBusy, setTgBusy] = useState(''); const [tgApproveTest, setTgApproveTest] = useState(false);
  const [emailStatus, setEmailStatus] = useState<{connected:boolean;fromEmail?:string|null}|null>(null);
  const [bestieStatus, setBestieStatus] = useState<{connected:boolean;company?:string|null;tasks?:number}|null>(null);
  async function invokeTelegram(body: Record<string, unknown>) {
    const { data, error } = await requireDb().functions.invoke('telegram-alerts', { body });
    if (error) {
      const ctx = (error as { context?: Response }).context;
      const detail = ctx ? await ctx.clone().json().catch(() => null) : null;
      throw new Error(detail?.error ?? 'Telegram setup could not be reached. One owner setup step may still be needed.');
    }
    if (data?.error) throw new Error(String(data.error));
    return data;
  }
  async function refreshTelegram() {
    try { setTgStatus(await invokeTelegram({ action: 'status' })); }
    catch { setTgStatus({ connected: false, setupPending: true }); }
  }
  useEffect(() => { void refreshTelegram(); }, []);
  useEffect(() => { (async () => {
    try { const { data, error } = await requireDb().functions.invoke('send-email', { body: { action: 'status' } });
      if (!error && data && !data.error) setEmailStatus({ connected: Boolean(data.connected), fromEmail: data.fromEmail ?? null });
    } catch { /* status stays unknown, shown plainly below */ }
  })(); }, []);
  useEffect(() => { if (!current?.id) return; (async () => {
    try { const raw = await bcCall<{connected?:boolean;company?:string|null}>(current.id, 'status');
      let tasks: number | undefined;
      if (raw.connected) { try { const r = await bcCall<{tasks?:unknown[]}>(current.id, 'tasks'); tasks = r.tasks?.length ?? 0; } catch { tasks = undefined; } }
      setBestieStatus({ connected: Boolean(raw.connected), company: raw.company ?? null, tasks });
    } catch { setBestieStatus({ connected: false }); }
  })(); }, [current?.id]);
  async function connectTelegram() {
    setTgBusy('connect');
    try {
      const data = await invokeTelegram({ action: 'connect', token: tgToken.trim(), chatId: tgChatId.trim() });
      setTgToken(''); setTgChatId('');
      setMsg(`Telegram connected${data?.botUsername ? ` (@${data.botUsername})` : ''}. The token is saved encrypted and will not be shown again. Tick Telegram reminders above to receive alerts.`);
      await refreshTelegram();
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Could not connect Telegram. Check the token and try again.'); }
    finally { setTgBusy(''); }
  }
  async function testTelegram() {
    setTgBusy('test');
    try {
      const data = await invokeTelegram({ action: 'test', approved: tgApproveTest });
      setMsg(data?.note ?? 'Test message sent. Check Telegram.');
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Test message failed.'); }
    finally { setTgBusy(''); }
  }
  async function disconnectTelegram() {
    setTgBusy('disconnect');
    try { await invokeTelegram({ action: 'disconnect' }); setMsg('Telegram disconnected. No more Telegram alerts will be sent.'); await refreshTelegram(); }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Could not disconnect Telegram.'); }
    finally { setTgBusy(''); }
  }
  useEffect(() => {
    if (!current?.id) return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await requireDb().from('alert_queue')
          .select('id, title, channel, status, created_at')
          .eq('workspace_id', current.id)
          .in('status', ['queued', 'sent', 'failed'])
          .order('created_at', { ascending: false }).limit(20);
        if (cancelled) return;
        if (error) { setAlertInboxNote('Alerts inbox is not switched on yet. Deadline choices above still save.'); return; }
        const rows = data ?? [];
        setAlertInbox(rows);
        setAlertInboxNote(rows.length ? '' : 'No queued alerts yet. Due reminders appear here after the daily run.');
        // Browser channel: show each queued browser alert once on this device.
        if ('Notification' in window && Notification.permission === 'granted') {
          for (const row of rows.filter((r) => r.channel === 'browser' && r.status === 'queued')) {
            const key = `lead-agent:alert-shown:${row.id}`;
            if (!localStorage.getItem(key)) {
              new Notification('Lead Agent reminder', { body: row.title });
              localStorage.setItem(key, '1');
            }
          }
        }
      } catch { if (!cancelled) setAlertInboxNote('Alerts inbox could not load. Deadline choices above still save.'); }
    })();
    return () => { cancelled = true; };
  }, [current?.id]);
  async function markAlertSeen(id: string) {
    const { error } = await requireDb().from('alert_queue').update({ status: 'seen' }).eq('id', id);
    if (error) { setMsg('Could not mark that alert seen. Try again.'); return; }
    setAlertInbox((rows) => rows.filter((r) => r.id !== id));
    setMsg('Alert marked seen.');
  }
  const patch = (p: Partial<State>) => setS({ ...s, ...p });
  const trend = useMemo(() => aiVisibilityTrend(s.aiRows), [s.aiRows]);
  const learn = learningPreview({ ...s.learning, categories: ['sales leads', 'grants', 'jobs'] });
  const bill = billingReadiness(s.billing);
  const alertPreview = dedupeAlerts(generateDeadlineReminders(s.deadlines, new Date(),
    { email: s.alerts.email, telegram: Boolean(s.alerts.telegram), browser: s.alerts.browser, mailboxConnected: Boolean(emailStatus?.connected), telegramConnected: Boolean(tgStatus?.connected) }));
  const checkout = checkoutEnabled({ ...s.billing, ownerTurnedOn: false });
  const mailbox = mailboxHealth({ connected: Boolean(emailStatus?.connected), lastTestOk: s.email.sent,
    replySeen: s.email.replySeen, optOutSeen: s.email.optOutSeen });
  const hosted = hostedHealth({ tokenHashSet: Boolean(s.mcp && !s.mcp.revoked), workspaces: current ? 1 : 0, scopes: s.mcp?.scopes ?? [] });
  const setupItems: [string, boolean][] = [
    ['Resume builder', true],
    ['Telegram alerts connected', Boolean(tgStatus?.connected)],
    ['Email mailbox connected', Boolean(emailStatus?.connected)],
    ['Direct social posting approval', false],
    ['Hosted other-agent access deployed', false],
    ['BestieConnect live sync tested', Boolean(bestieStatus?.connected && (bestieStatus.tasks ?? 0) > 0)],
    ['Search Console / paid search data connected', s.seoRows.length > 0],
  ];
  const setupDone = setupItems.filter(([, done]) => done).length;
  const setupLeft = setupItems.length - setupDone;
  const setupPct = Math.round((setupDone / setupItems.length) * 100);

  async function checkGithub() {
    const clean = repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
    if (!/^[\w.-]+\/[\w.-]+$/.test(clean)) { setMsg('Type a GitHub project like owner/name.'); return; }
    setMsg('Checking GitHub project…');
    try {
      const [r, rel] = await Promise.all([
        fetch(`https://api.github.com/repos/${clean}`).then((x) => { if (!x.ok) throw new Error('not found'); return x.json(); }),
        fetch(`https://api.github.com/repos/${clean}/releases/latest`).then((x) => x.ok ? x.json() : null).catch(() => null),
      ]);
      const snap: GithubSnapshot = { repo: clean, stars: r.stargazers_count ?? 0, forks: r.forks_count ?? 0,
        openIssues: r.open_issues_count ?? 0, latestRelease: rel?.tag_name ?? '', checkedAt: new Date().toISOString() };
      const prev = [...s.github].reverse().find((x) => x.repo === clean) ?? null;
      patch({ github: [...s.github, snap].slice(-100) });
      setMsg(githubChanges(prev, snap).join(' '));
    } catch { setMsg('Could not read that GitHub project. Check owner/name and try again.'); }
  }
  function createToken() {
    const bytes = new Uint8Array(24); crypto.getRandomValues(bytes);
    const token = `la_${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
    setTokenOnce(token); patch({ mcp: { label: mcpTokenLabel(token), scopes: ['Read leads', 'Read grants'], revoked: false } });
    setMsg('Token created. Copy it now; only the last 4 characters are kept here. Hosted use still needs server setup.');
  }

  return <div className="space-y-6">
    <header><h1>Finish setup</h1><p className="mt-1 max-w-3xl text-sm text-mist-300">
      Every remaining setup in one place. Ready items work now. Setup-needed items say exactly what is missing. Nothing sends, posts or charges without your approval.</p>
      <p className="mt-1 text-xs text-mist-400">{syncStatus} · Workspace: {current?.name ?? 'not stated'}</p>
      {msg ? <p role="status" className="mt-3 rounded-xl border border-teal-800 bg-teal-950/40 px-4 py-3 text-sm">{msg}</p> : null}
      <p className="mt-3 rounded-xl border border-navy-700 px-4 py-3 text-sm" role="status">
        <strong>Setup progress: {setupPct}%</strong> — {setupDone} of {setupItems.length} ready
        {setupLeft ? <>, {setupLeft} still need setup: {setupItems.filter(([, done]) => !done).map(([name]) => name).join(', ')}.</> : '. All listed setup is ready.'} Parked by your choice, not counted: billing (free early access, no billing yet) and own domain (ignored for now).
      </p>
    </header>

    <Card><h2>Resume builder for job applications</h2>
      <p className="mt-1 text-sm text-mist-300">Ready now in Job Finder. Add your true profile resume once, paste each job description or link, check matched keywords and gaps, download PDF, Word or text, and save and select one resume per job before applying. Nothing is invented.</p>
      <a className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950" href="/jobs">Build a resume for a job</a>
    </Card>

    <Card><h2>Alerts and deadline reminders</h2>
      <p className="mt-1 text-sm text-mist-300">Choose reminders 30, 14, 7 and 1 day before a deadline. Daily reminders are running now, once a day at 07:05 Lagos time. Email goes only to your own connected mailbox when Email reminders is ticked. Telegram goes only to your connected bot chat when Telegram reminders is ticked. Without a connected channel, alerts wait here in the inbox, or as a browser reminder when ticked and allowed. There is no phone push.</p>
      <div className="mt-3 flex flex-wrap gap-4">
        {([['email','Email reminders'],['telegram','Telegram reminders'],['browser','Browser reminders'],['competitor','High-priority competitor changes']] as const).map(([k,label]) =>
          <label key={k} className="check-row"><input type="checkbox" checked={Boolean(s.alerts[k])} onChange={(e) => patch({ alerts: { ...s.alerts, [k]: e.target.checked } })} />{label}</label>)}
        <Button variant="ghost" onClick={async () => { if (!('Notification' in window)) setMsg('This browser does not support notifications.'); else setMsg(`Browser notification permission: ${await Notification.requestPermission()}.`); }}>Allow browser reminders</Button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3"><Field label="Deadline name"><input value={deadlineName} onChange={(e)=>setDeadlineName(e.target.value)} /></Field>
      <Field label="Deadline date"><input type="date" value={deadlineDate} onChange={(e)=>setDeadlineDate(e.target.value)} /></Field>
      <div className="flex items-end"><Button onClick={() => { if (deadlineName && deadlineDate) { patch({ deadlines: [...s.deadlines, { name: deadlineName, date: deadlineDate }] }); setMsg('Deadline saved.'); } }}>Save deadline</Button></div></div>
      <ul className="mt-3 space-y-1 text-sm">{s.deadlines.map((d,i)=><li key={i}>{d.name} — {d.date}{reminderDue(d.date) ? ` · Reminder due: ${reminderDue(d.date)} day(s) left` : ''}</li>)}</ul>
      <h3 className="mt-4 font-semibold">Alerts inbox</h3>
      {alertInboxNote ? <p className="mt-1 text-sm text-mist-400">{alertInboxNote}</p> : null}
      <ul className="mt-2 space-y-2 text-sm">{alertInbox.map((a)=><li key={a.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-navy-700 p-3">
        <span className="min-w-0 flex-1">{a.title}<br /><span className="text-mist-400">{a.channel === 'email' ? 'Email' : a.channel === 'telegram' ? 'Telegram' : a.channel === 'browser' ? 'Browser reminder' : 'Inbox'} · {a.status === 'sent' ? (a.channel === 'telegram' ? 'sent to your Telegram' : 'sent to your mailbox') : a.status === 'failed' ? 'sending failed, kept here' : 'waiting'} · {a.created_at.slice(0,10)}</span></span>
        <Button variant="ghost" onClick={() => void markAlertSeen(a.id)}>Mark seen</Button></li>)}</ul>
    </Card>

    <Card><h2>Telegram alerts</h2>
      <p className="mt-1 text-sm text-mist-300">Connect your own Telegram bot so deadline and competitor reminders can arrive in Telegram. First open your bot in Telegram and press <strong>Start</strong>. Then paste the BotFather token here. The token is saved encrypted, is never shown again, and never goes in chat. Chat ID can stay blank: Lead Agent finds it from your Start message.</p>
      {tgStatus?.connected ? <p className="mt-2 text-sm">Connected{tgStatus.botUsername ? <> to <strong>@{tgStatus.botUsername}</strong></> : null}{tgStatus.chatIdMasked ? <> · chat {tgStatus.chatIdMasked}</> : null}. Tick <strong>Telegram reminders</strong> above to receive alerts.</p>
      : <p className="mt-2 text-sm text-mist-400">{tgStatus?.setupPending ? 'Setup needed: one owner setup step is still needed before Telegram can connect.' : 'Not connected yet.'}</p>}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Bot token from BotFather"><input type="password" autoComplete="off" value={tgToken} onChange={(e)=>setTgToken(e.target.value)} placeholder="Paste token here, never in chat" /></Field>
        <Field label="Chat ID (optional)"><input inputMode="numeric" value={tgChatId} onChange={(e)=>setTgChatId(e.target.value)} placeholder="Leave blank to find it for you" /></Field>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button onClick={() => void connectTelegram()} disabled={tgBusy !== '' || !tgToken.trim()}>{tgBusy === 'connect' ? 'Connecting…' : tgStatus?.connected ? 'Reconnect Telegram' : 'Connect Telegram'}</Button>
        {tgStatus?.connected ? <Button variant="danger" onClick={() => void disconnectTelegram()} disabled={tgBusy !== ''}>Disconnect</Button> : null}
      </div>
      <label className="check-row mt-3"><input type="checkbox" checked={tgApproveTest} onChange={(e)=>setTgApproveTest(e.target.checked)} />I approve one test message to my Telegram chat</label>
      <Button variant="ghost" className="mt-2" onClick={() => void testTelegram()} disabled={tgBusy !== '' || !tgStatus?.connected || !tgApproveTest}>{tgBusy === 'test' ? 'Sending test…' : 'Send test message'}</Button>
    </Card>

    <Card><h2>GitHub project monitoring</h2><p className="mt-1 text-sm text-mist-300">Save a snapshot, check again weekly or any time, and see stars, issues and release changes in your alerts.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]"><Field label="GitHub project"><input value={repo} onChange={(e)=>setRepo(e.target.value)} placeholder="owner/name" /></Field>
      <div className="flex items-end"><Button onClick={checkGithub}>Check and save snapshot</Button></div></div>
      <ul className="mt-3 space-y-1 text-sm">{[...s.github].reverse().slice(0,8).map((g,i)=><li key={i}>{g.repo}: {g.stars} stars · {g.openIssues} open issues · release {g.latestRelease || 'not stated'} · checked {g.checkedAt.slice(0,10)}</li>)}</ul>
    </Card>

    <Card><h2>AI visibility tracking</h2><p className="mt-1 text-sm text-mist-300">Record sampled checks by query, platform and date. Automated provider checks stay setup-needed until a permitted provider is connected; no result is invented.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3"><Field label="Question people ask"><input value={aiQuery} onChange={(e)=>setAiQuery(e.target.value)} /></Field>
      <Field label="Platform"><input value={aiPlatform} onChange={(e)=>setAiPlatform(e.target.value)} /></Field>
      <div className="flex flex-wrap items-end gap-2"><Button onClick={() => aiQuery && patch({ aiRows: [...s.aiRows, { query: aiQuery, platform: aiPlatform, date: new Date().toISOString().slice(0,10), mentioned: true, position: 'not stated', source: 'manual' }] })}>Record mentioned</Button>
      <Button variant="ghost" onClick={() => aiQuery && patch({ aiRows: [...s.aiRows, { query: aiQuery, platform: aiPlatform, date: new Date().toISOString().slice(0,10), mentioned: false, position: 'not stated', source: 'manual' }] })}>Record not mentioned</Button></div></div>
      <p className="mt-3 text-sm">Trend: mentioned in {trend.mentioned} of {trend.total} checks ({trend.rate}%).</p>
    </Card>

    <Card><h2>Learning across workspaces</h2><p className="mt-1 text-sm text-mist-300">{learn.note}</p>
      <label className="check-row mt-2"><input type="checkbox" checked={s.learning.optIn} onChange={(e)=>patch({learning:{...s.learning,optIn:e.target.checked}})} />Share aggregate counts only</label>
      <p className="mt-2 text-sm">Preview shared: {learn.shared.length ? learn.shared.join('; ') : 'nothing yet'}.</p>
      <p className="text-sm text-mist-400">Never shared: {learn.neverShared.join(', ')}.</p>
      <Button variant="ghost" className="mt-2" onClick={() => { patch({ learning: { optIn: false, cohort: s.learning.cohort } }); setMsg('Withdrawn. Nothing more will be shared.'); }}>Withdraw</Button>
    </Card>

    <Card><h2>Use Lead Agent from another agent</h2>
      <p className="mt-1 text-sm text-mist-300">Create a workspace token with clear permission scopes and a rate limit. Hosted use is setup-needed until the server endpoint is deployed and verified.</p>
      <p className="mt-2 text-sm">Scopes: {MCP_SCOPES.join(', ')}. Limit: {mcpRateLimit(s.mcp?.scopes.length ?? 2)} requests per minute.</p>
      <div className="mt-3 flex flex-wrap gap-2"><Button onClick={createToken}>Create token</Button>
      {s.mcp && !s.mcp.revoked ? <Button variant="danger" onClick={() => { patch({ mcp: { ...s.mcp!, revoked: true } }); setTokenOnce(''); setMsg('Token revoked.'); }}>Revoke token {s.mcp.label}</Button> : null}
      <Button variant="ghost" onClick={async () => setMsg(await copyText(JSON.stringify({ server: 'Setup needed: hosted Lead Agent endpoint', workspace: current?.id ?? 'not stated', token: tokenOnce || 'paste token you copied' }, null, 2)) ? 'Config copied.' : 'Copy failed. Select and copy manually.')}>Copy config</Button></div>
      {tokenOnce ? <p className="mt-3 break-all rounded-xl bg-navy-950 p-3 text-sm">{tokenOnce}</p> : null}
    </Card>

    <Card><h2>Search data: Search Console, Analytics and paid tools</h2>
      <p className="mt-1 text-sm text-mist-300">Connect owner Google accounts in secure setup, or paste a Search Console CSV export below. Exact Google search volume is paid-tool data; it is labelled not stated until Semrush or Ahrefs access is bought and connected.</p>
      <Field label="Paste CSV export"><textarea rows={4} value={seoText} onChange={(e)=>setSeoText(e.target.value)} placeholder="Query,Clicks,Impressions,Position" /></Field>
      <Button className="mt-2" onClick={() => { const rows = parseSeoCsv(seoText); patch({ seoRows: rows }); setMsg(rows.length ? `${rows.length} search rows imported.` : 'No rows found. Check the CSV headings.'); }}>Import search rows</Button>
      <ul className="mt-3 space-y-1 text-sm">{s.seoRows.slice(0,10).map((r,i)=><li key={i}>{r.query}: {r.clicks} clicks · {r.impressions} impressions · position {r.position} · volume {r.volume}</li>)}</ul>
    </Card>

    <Card><h2>Review sources and unhappy-user mining</h2>
      <p className="mt-1 text-sm text-mist-300">Official routes are ready. Direct feeds need each platform account, approval or paid access where stated.</p>
      <div className="mt-2 flex flex-wrap gap-2">{REVIEW_SOURCES.map(([name,url])=><a key={name} className="rounded-lg border border-navy-600 px-3 py-2 text-sm" href={url} target="_blank" rel="noreferrer">{name} setup ↗</a>)}</div>
      <Field label="Paste a public review"><textarea rows={3} value={reviewText} onChange={(e)=>setReviewText(e.target.value)} /></Field>
      <Button className="mt-2" onClick={() => reviewText && patch({ reviews: [...s.reviews, { source: 'Pasted review', text: reviewText, label: reviewLabel(reviewText) }] })}>Label review</Button>
      <ul className="mt-3 space-y-1 text-sm">{s.reviews.slice(-5).map((r,i)=><li key={i}><strong>{r.label}:</strong> {r.text.slice(0,140)}</li>)}</ul>
    </Card>

    <Card><h2>Opportunity sources</h2>
      <p className="mt-1 text-sm text-mist-300">Open the official source, then paste the listing here to extract deadline, countries and who can apply. Public pages only.</p>
      <div className="mt-2 flex flex-wrap gap-2">{OPPORTUNITY_SOURCES.map(([name,url])=><a key={name} className="rounded-lg border border-navy-600 px-3 py-2 text-sm" href={url} target="_blank" rel="noreferrer">{name} ↗</a>)}</div>
      <Field label="Paste opportunity listing"><textarea rows={4} value={oppText} onChange={(e)=>setOppText(e.target.value)} /></Field>
      <Button className="mt-2" onClick={() => oppText && patch({ opportunities: [...s.opportunities, parseOpportunityPaste(oppText)] })}>Extract details</Button>
      <ul className="mt-3 space-y-2 text-sm">{s.opportunities.slice(-5).map((o,i)=><li key={i}>{o.title}<br />Deadline: {o.deadline} · Countries: {o.countries} · Who can apply: {o.who}</li>)}</ul>
    </Card>

    <Card><h2>Telegram, Reddit and classifieds</h2>
      <p className="mt-1 text-sm text-mist-300">Telegram alerts connect in the Telegram alerts card above. For finding leads in public Telegram channels, list only public channels you may read. Reddit needs app approval. Craigslist and classifieds stay paste-import only where automation is restricted.</p>
      <Field label="Paste a public post or advert"><textarea rows={3} value={communityText} onChange={(e)=>setCommunityText(e.target.value)} /></Field>
      <Button className="mt-2" onClick={() => communityText && patch({ community: [...s.community, { source: 'Paste import', text: communityText, label: classifyCommunityPaste(communityText) }] })}>Classify post</Button>
      <ul className="mt-3 space-y-1 text-sm">{s.community.slice(-5).map((c,i)=><li key={i}><strong>{c.label}:</strong> {c.text.slice(0,140)}</li>)}</ul>
    </Card>

    <Card><h2>Direct social posting</h2>
      <p className="mt-1 text-sm text-mist-300">X, LinkedIn and Facebook direct posting need platform approval and your connected account. Until then, approve here and copy-post yourself. Nothing posts automatically.</p>
      <div className="grid gap-3 sm:grid-cols-[180px_1fr]"><Field label="Platform"><select value={socialPlatform} onChange={(e)=>setSocialPlatform(e.target.value)}><option>LinkedIn</option><option>X</option><option>Facebook</option></select></Field>
      <Field label="Post text"><textarea rows={3} value={socialText} onChange={(e)=>setSocialText(e.target.value)} /></Field></div>
      <Button className="mt-2" onClick={() => socialText && patch({ social: [...s.social, { platform: socialPlatform, text: socialText, approved: false, status: 'Draft' }] })}>Add to queue</Button>
      <ul className="mt-3 space-y-3 text-sm">{s.social.map((item,i)=><li key={i} className="rounded-xl border border-navy-700 p-3"><strong>{item.platform}</strong>: {item.text}
        <p className="mt-1 text-mist-400">{socialQueueGate(item, false)}</p>
        <label className="check-row"><input type="checkbox" checked={item.approved} onChange={(e)=>patch({social:s.social.map((x,j)=>j===i?{...x,approved:e.target.checked,status:e.target.checked?'Approved':'Draft'}:x)})} />I approve this exact post</label>
        <Button variant="ghost" onClick={async()=>setMsg(await copyText(item.text)?'Post copied. Paste it on the platform yourself.':'Copy failed.')}>Copy post</Button>
        <Button variant="ghost" onClick={() => { const next = transitionSocial((item.status.toLowerCase() as SocialStatus) || 'draft', 'queue', { connected: false, approved: item.approved });
          patch({ social: s.social.map((x,j)=>j===i?{...x,status:next.status}:x) }); setMsg(next.note); }}>Queue post</Button>
        <Button variant="danger" onClick={() => { patch({ social: removeSocialQueueItem(s.social, i) }); setMsg('Removed from queue. Nothing was posted.'); }}>Remove from queue</Button><span className="ml-2 text-mist-400">Status: {item.status}</span></li>)}</ul>
    </Card>

    <Card><h2>Billing setup — parked</h2><p className="mt-1 text-sm text-mist-300">Parked by your choice: free early access, no billing yet. This is not counted in setup progress.</p><p className="mt-1 text-sm text-mist-300">{bill.note} {planLimit('Early access', 0, null).note}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Field label="Pro price (owner sets)"><input value={s.billing.proPrice} onChange={(e)=>patch({billing:{...s.billing,proPrice:e.target.value}})} placeholder="Blank for now" /></Field>
        <Field label="Agency price (owner sets)"><input value={s.billing.agencyPrice} onChange={(e)=>patch({billing:{...s.billing,agencyPrice:e.target.value}})} placeholder="Blank for now" /></Field>
        <Field label="Payment provider"><select value={s.billing.provider} onChange={(e)=>patch({billing:{...s.billing,provider:e.target.value}})}><option value="">Choose later</option><option>Flutterwave</option><option>Stripe</option></select></Field>
      </div>
      <label className="check-row mt-2"><input type="checkbox" checked={s.billing.keysSaved} onChange={(e)=>patch({billing:{...s.billing,keysSaved:e.target.checked}})} />Payment keys saved in secure setup</label>
      <p className="text-sm"><Link className="text-teal-glow underline" to="/pricing">Open Pricing</Link></p>
    </Card>

    <Card><h2>Domain, Privacy and Terms</h2>
      <p className="mt-1 text-sm text-mist-300">Privacy and Terms live inside this app. Own domain is parked by your choice and ignored for now; it is not counted in setup progress.</p>
      <p className="mt-2 flex gap-4 text-sm"><Link className="text-teal-glow underline" to="/privacy">Privacy</Link><Link className="text-teal-glow underline" to="/terms">Terms</Link></p>
    </Card>

    <Card><h2>Email sending</h2><p className="mt-1 text-sm text-mist-300">{emailStatus === null ? 'Checking your connected mailbox…' : emailStatus.connected ? `Connected and verified: ${emailStatus.fromEmail ?? 'your mailbox'}. Approved emails send from this mailbox. Send a test to yourself any time in Connected accounts.` : 'Not connected yet. Connect your mailbox in Connected accounts, then send a test to yourself.'}</p>
      <p className="text-sm"><Link className="text-teal-glow underline" to="/integrations">Open Connected accounts</Link></p>
    </Card>

    <Card><h2>BestieConnect live sync</h2><p className="mt-1 text-sm text-mist-300">{bestieStatus === null ? 'Checking the BestieConnect connection…' : bestieStatus.connected ? `Connected and verified${bestieStatus.company ? ` to ${bestieStatus.company}` : ''}. Lead tasks found: ${bestieStatus.tasks ?? 'not stated'}. ${((bestieStatus.tasks ?? 0) > 0) ? 'Live sync has returned task status.' : 'Send one clearly labelled test lead and create a task to prove live sync end to end.'}` : 'Not connected yet. Open BestieConnect, click Connect, sign in there and click Allow. Then send one clearly labelled test lead.'} Moods, Burnout Watch, attendance, goals and non-lead tasks never leave BestieConnect.</p>
      <p className="text-sm"><Link className="text-teal-glow underline" to="/bestieconnect">Open BestieConnect</Link></p>
    </Card>

    <Card><h2>Next build slices: what is ready, what needs setup</h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-mist-300">
        <li>Use Lead Agent from another agent: {hosted.note} Still needed: finish the server side so it can read leads/grants and create approve-first drafts, deploy it securely, then test allowed and blocked access.</li>
        <li>Reminders preview: {alertPreview.length ? alertPreview.map((a) => `${a.title} (${a.channel}, ${a.status})`).join('; ') : 'no reminder due today. Daily reminders run at 07:05 Lagos time; email needs your opt-in and a connected mailbox, otherwise alerts wait in the inbox above.'}</li>
        <li>Direct social posting: still needs each platform app, posting permission, secure account connection and one approved test post per platform. Until then approve and copy-post yourself. Connections: {['LinkedIn', 'X', 'Facebook'].map((p) => socialOAuthState(p, { appApproved: false, accountConnected: false }).note).join(' ')}</li>
        <li>Billing: {checkout.note} Payment checks are ready in secure setup; no charge can happen while prices are blank.</li>
        <li>Imports: opportunity, review and Analytics CSV/paste parsers dedupe rows and label unstated facts. Imported here so far: {importOpportunities('Setup centre', oppText || 'Title\n').length && oppText ? 'preview ready above' : 'paste a listing above'}.</li>
        <li>Community intake: approved public channels only, buyer-intent check, alerts inbox. No message is sent.</li>
        <li>Email verification: {mailbox.note} Test draft: {ownEmailTestDraft(user?.email ?? '').subject} to your own email only.</li>
        <li>BestieConnect test harness: {bestieStatusReturn(bestieTestTask('sample lead'), 'done').note}</li>
        <li>Account deletion: export, shared-workspace check and typed DELETE are checked before deletion. Account deletion setup is done; export, shared-workspace check and typed DELETE still protect every deletion.</li>
      </ul>
      <details className="mt-3 text-sm"><summary>Setup and approval checklists</summary>
        <p className="mt-2"><strong>Hosted access:</strong> {HOSTED_DEPLOY_CHECKLIST.join(' ')}</p>
        <p className="mt-2"><strong>Social posting:</strong> {SOCIAL_APPROVAL_CHECKLIST.join(' ')}</p>
        <p className="mt-2"><strong>Community intake:</strong> {COMMUNITY_SETUP_CHECKLIST.join(' ')}</p>
      </details>
    </Card>

    <Card><h2>Account and phone</h2>
      <p className="mt-1 text-sm text-mist-300">Delete your account in Settings after exporting. Phone layout is built for 390px width: one column, large tap targets, tables scroll sideways inside their card.</p>
      <p className="mt-2 text-sm"><Link className="text-teal-glow underline" to="/settings">Open Settings</Link></p>
    </Card>
  </div>;
}
