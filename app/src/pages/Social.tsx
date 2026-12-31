import { useEffect, useMemo, useState } from 'react';
import { useWorkspace } from '../context/WorkspaceContext';
import { Button, Card, EmptyState, Field } from '../components/ui';
import { cleanInline } from '../lib/markdown';
import { buildCopyPack } from '../lib/copyStudio';
import { formatDate, plainLabel, plural } from '../lib/format';
import {
  calendarCsv, generateCalendar, isPastDated, observancesBetween, pastDatedLabel,
  type CalendarPost, type SocialGoal,
} from '../lib/socialCalendar';

const PLATFORMS = ['LinkedIn', 'X', 'Instagram', 'Facebook', 'TikTok', 'YouTube'];
const GOALS: { value: SocialGoal; label: string }[] = [
  { value: 'growth', label: 'Grow followers' },
  { value: 'users', label: 'Get users' },
  { value: 'sales', label: 'Make sales' },
  { value: 'trust', label: 'Build trust' },
];

/** Saved posts from earlier versions: fix casing and repeated (UN). */
const cleanPost = (s: string) => cleanInline(s)
  .replace(/\b[be]stieconnect\b/gi, 'BestieConnect')
  .replace(/\bAi\b/g, 'AI').replace(/\bSaa s\b/g, 'SaaS').replace(/\bHr\b/g, 'HR')
  .replace(/(\d+)\s+(\w+)\(s\)/g, (_m, n: string, w: string) => plural(Number(n), w))
  .replace(/\bcloses in 0 days\b/gi, 'closes today')
  .replace(/\(UN\)\s*\(UN\)/g, '(UN)')
  .replace(/\s+—\s+UN$/, '');
const cleanTag = (s: string) => s.replace(/#bestieconnect/i, '#BestieConnect');

function download(name: string, content: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; a.click(); URL.revokeObjectURL(a.href);
}

export default function SocialPage() {
  const { businesses, current } = useWorkspace();
  const biz = businesses[0];
  const [goal, setGoal] = useState<SocialGoal>('users');
  const [months, setMonths] = useState<1 | 2 | 6>(1);
  const [perWeek, setPerWeek] = useState(5);
  const [platforms, setPlatforms] = useState<string[]>(['LinkedIn', 'X']);
  const [posts, setPosts] = useState<CalendarPost[]>([]);
  const [filter, setFilter] = useState('all');
  const [copied, setCopied] = useState('');
  const [offer,setOffer]=useState(''); const [audience,setAudience]=useState(''); const [pain,setPain]=useState(''); const [proof,setProof]=useState('');
  useEffect(()=>{ if(!biz) return;
    if(biz.description) setOffer(v=>v||biz.description!);
    if(biz.icp?.who_uses) setAudience(v=>v||biz.icp.who_uses!);
    if(biz.icp?.pains) setPain(v=>v||biz.icp.pains!);
  },[biz?.id]); // eslint-disable-line
  const pack=buildCopyPack({business:biz?.name??current?.name??'Your business',offer:offer||biz?.description||'',audience:audience||biz?.icp?.who_uses||'',pain:pain||biz?.icp?.pains||'',proof,website:biz?.website_url??undefined});
  const copyText=(s:string)=>{ if(!navigator.clipboard?.writeText){setCopied('Copy not available — copy by hand');return;} void navigator.clipboard.writeText(s).then(()=>setCopied(s.slice(0,40))).catch(()=>setCopied('Copy failed — copy by hand')); };

  const storeKey = `lead-agent-social-${current?.id ?? 'default'}`;
  useEffect(() => { try { const saved = localStorage.getItem(storeKey); setPosts(saved ? JSON.parse(saved) as CalendarPost[] : []); } catch { setPosts([]); } }, [storeKey]);
  useEffect(() => { try { localStorage.setItem(storeKey, JSON.stringify(posts)); } catch { /* storage full/blocked: calendar still works this visit */ } }, [posts, storeKey]);
  const upcoming = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const end = new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10);
    return observancesBetween(today, end).slice(0, 12);
  }, []);

  function build() {
    setPosts(generateCalendar({
      goal, months, postsPerWeek: perWeek, platforms,
      startISO: new Date().toISOString().slice(0, 10),
      businessName: biz?.name ?? current?.name ?? 'Your business',
      description: biz?.description ?? undefined,
      keywords: biz?.keywords ?? [],
      audience: biz?.icp?.who_uses, pains: biz?.icp?.pains,
      website: biz?.website_url ?? undefined,
    }));
  }
  const shown = posts.filter((p) => filter === 'all' || p.status === filter || p.platform === filter);
  const approved = posts.filter((p) => p.status === 'approved').length;
  const todayISO = new Date().toISOString().slice(0, 10);
  const oldCount = posts.filter((p) => isPastDated(p, todayISO)).length;

  return (
    <div className="space-y-6">
      <header>
        <h1>Social media calendar</h1>
        <p className="mt-1 max-w-2xl text-sm text-mist-300">
          Pick a goal and length. Approve each post, then post it yourself. Your calendar is saved on this device and will still be here when you return.
        </p>
      </header>

      <Card>
        <p className="mb-3 text-sm text-mist-300">Direct posting queue: approve exact posts in <a className="text-teal-glow underline" href="/setup-centre">Finish setup</a>. Platform approval is still needed, so copy-post remains the fallback.</p><h2 className="font-semibold">Copywriting studio</h2>
        <p className="mt-1 text-sm text-mist-300">Filled in from your business profile where we have it — edit anything that is not right. Empty boxes mean it is not in your profile yet; type it here. Edit the copy before posting, and approve before you post.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="What do you offer?" hint={biz?.description ? 'From your business profile — edit if needed.' : 'Not in your profile yet — type it here.'}><input value={offer} onChange={e=>setOffer(e.target.value)} placeholder="What you offer, in plain words" /></Field>
          <Field label="Who is it for?" hint={biz?.icp?.who_uses ? 'From your business profile — edit if needed.' : 'Not in your profile yet — type it here.'}><input value={audience} onChange={e=>setAudience(e.target.value)} placeholder="Who it is for, e.g. HR managers" /></Field>
          <Field label="Their pain" hint={biz?.icp?.pains ? 'From your business profile — edit if needed.' : 'Not in your profile yet — type it here.'}><input value={pain} onChange={e=>setPain(e.target.value)} placeholder="The problem they have" /></Field>
          <Field label="True proof (optional)" hint="Only if true — never invented."><input value={proof} onChange={e=>setProof(e.target.value)} placeholder="e.g. About 100 people use it" /></Field>
        </div>
        {([['Hooks',pack.hooks],['Captions',pack.captions],['Headlines',pack.headlines],['Call to action',pack.ctas]] as const).map(([label,items])=>(
          <div key={label} className="mt-4"><h3 className="text-sm font-semibold">{label}</h3><ul className="mt-2 space-y-2">{items.map(s=><li key={s} className="flex items-start justify-between gap-3 rounded-xl border border-navy-700 px-3 py-2 text-sm"><span>{cleanPost(s)}</span><button className="shrink-0 font-semibold text-teal-glow" onClick={()=>copyText(cleanPost(s))}>Copy</button></li>)}</ul></div>
        ))}
        <p className="mt-3 text-sm text-mist-300">{pack.hashtags.map(cleanTag).join(' ')}</p>
        {copied?<p className="mt-2 text-sm text-teal-glow">Copied: {copied}…</p>:null}
      </Card>

      <Card>
        <h2 className="font-semibold">1. What do you want?</h2>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Goal">
          {GOALS.map((g) => (
            <Button key={g.value} variant={goal === g.value ? 'primary' : 'ghost'} onClick={() => setGoal(g.value)}>{g.label}</Button>
          ))}
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <Field label="How long?">
            <select value={months} onChange={(e) => setMonths(Number(e.target.value) as 1 | 2 | 6)}>
              <option value={1}>1 month</option><option value={2}>2 months</option><option value={6}>6 months</option>
            </select>
          </Field>
          <Field label="Posts per week">
            <select value={perWeek} onChange={(e) => setPerWeek(Number(e.target.value))}>
              {[3, 5, 7, 10, 14].map((n) => <option key={n} value={n}>{n}{n === 7 ? ' (daily)' : n === 14 ? ' (twice daily)' : ''}</option>)}
            </select>
          </Field>
          <Field label="Business used">
            <input readOnly value={cleanPost(biz?.name ?? current?.name ?? 'Add a business in Settings')} aria-label="Business used" />
          </Field>
        </div>
        <fieldset className="mt-5">
          <legend className="text-sm font-medium text-mist-200">Platforms</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {PLATFORMS.map((p) => (
              <label key={p} className="check-row">
                <input type="checkbox" checked={platforms.includes(p)}
                  onChange={(e) => setPlatforms(e.target.checked ? [...platforms, p] : platforms.filter((x) => x !== p))} />
                <span>{p}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <Button className="mt-5" onClick={build} disabled={platforms.length === 0}>Build my calendar</Button>
        {!biz ? <p className="mt-2 text-sm text-mist-400">Add your business in Settings for matching posts.</p> : null}
      </Card>

      <Card>
        <h2 className="font-semibold">Coming days to plan around</h2>
        <p className="mt-1 text-sm text-mist-300">Holidays and special days. Confirm movable dates before posting.</p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {upcoming.map((o) => (
            <li key={`${o.date}-${o.name}`} className="rounded-xl border border-navy-700 px-3 py-2 text-sm">
              <strong>{formatDate(o.date)}</strong> · {cleanPost(o.name)} {o.name.endsWith(`(${o.region})`) ? null : <span className="text-mist-400">({cleanInline(o.region)})</span>}
              <span className="block text-mist-300">{cleanInline(o.tieIn)}</span>
            </li>
          ))}
        </ul>
      </Card>

      {posts.length === 0 ? (
        <EmptyState title="No calendar yet" body="Choose a goal and press Build my calendar." />
      ) : (
        <Card>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="font-semibold">2. Your posts ({plural(posts.length, 'post')}) · {approved} approved{oldCount ? ` · ${plural(oldCount, 'old draft')}` : ''}</h2>
            <select className="ml-auto w-auto" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter posts">
              <option value="all">All posts</option><option value="draft">Drafts</option>
              <option value="approved">Approved</option><option value="posted">Posted</option>
              {platforms.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <Button variant="ghost" onClick={() => download('social-calendar.csv', calendarCsv(posts), 'text/csv')}>Export CSV</Button>
            <Button variant="ghost" onClick={() => window.print()}>Print</Button>
          </div>
          <div className="mt-4 space-y-3">
            {shown.slice(0, 120).map((p) => (
              <article key={p.id} className="rounded-xl border border-navy-700 p-4">
                <p className="text-sm">
                  <strong>{formatDate(p.date)}</strong> · {p.platform} · {plainLabel(p.type)}
                  {isPastDated(p, todayISO) ? <span className="ml-2 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-300">{pastDatedLabel(p, todayISO)} — check the words still fit before posting</span> : null}
                  {p.observance ? <span className="ml-2 rounded-full bg-teal-500/15 px-2 py-0.5 text-xs font-semibold text-teal-glow">{cleanPost(p.observance)}</span> : null}
                  <span className="ml-2 text-xs uppercase tracking-wide text-mist-400">{plainLabel(p.status)}</span>
                </p>
                <p className="mt-2 text-sm font-medium">{cleanPost(p.idea)}</p>
                <p className="mt-1 text-sm text-mist-300">{cleanPost(p.caption)}</p>
                <p className="mt-1 text-sm text-mist-400">Picture: {cleanPost(p.pictureBrief)}</p>
                <p className="mt-1 text-sm text-teal-glow">{p.hashtags.map(cleanTag).join(' ')}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {p.status === 'draft' ? (
                    <Button onClick={() => setPosts(posts.map((x) => x.id === p.id ? { ...x, status: 'approved' } : x))}>Approve</Button>
                  ) : null}
                  <Button variant="ghost" disabled={p.status === 'draft'}
                    onClick={() => { navigator.clipboard?.writeText(`${cleanPost(p.caption)}\n${p.hashtags.map(cleanTag).join(' ')}`); setCopied(p.id); }}>
                    {copied === p.id ? 'Copied' : 'Copy caption'}
                  </Button>
                  {p.status === 'approved' ? (
                    <Button variant="ghost" onClick={() => {
                      if (isPastDated(p, todayISO)
                        && !window.confirm(`This post was for ${formatDate(p.date)}, which has passed. Only mark it posted if you really posted it. Continue?`)) return;
                      setPosts(posts.map((x) => x.id === p.id ? { ...x, status: 'posted' } : x));
                    }}>{isPastDated(p, todayISO) ? 'Mark posted (old date)' : 'Mark posted'}</Button>
                  ) : null}
                  <Button variant="danger" onClick={() => setPosts(posts.filter((x) => x.id !== p.id))}>Delete</Button>
                </div>
                {p.status === 'draft' ? <p className="mt-1 text-xs text-mist-400">Approve first, then post it yourself.</p> : null}
              </article>
            ))}
          </div>
          {shown.length > 120 ? <p className="mt-3 text-sm text-mist-400">Showing first 120. Export CSV for all.</p> : null}
        </Card>
      )}
    </div>
  );
}
