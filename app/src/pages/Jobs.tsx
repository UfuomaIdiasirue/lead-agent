import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, Field } from '../components/ui';
import { cleanInline } from '../lib/markdown';
import { parseResume, buildResume, boardMatches, annotationMatches, applicationPack } from '../lib/jobFinder';
import {
  JOB_PORTALS, ANNOTATION_SITES, freshJobQueries, jobScamCheck,
  applicationSummary, followUpDue, nigeriaLabel,
  type AnnotationStatus, type ApplicationItem,
} from '../lib/jobsPortals';

function useLocal<T>(k: string, v: T) {
  const [x, setX] = useState<T>(() => { try { return JSON.parse(localStorage.getItem(k) || '') ?? v; } catch { return v; } });
  useEffect(() => localStorage.setItem(k, JSON.stringify(x)), [k, x]);
  return [x, setX] as const;
}
const linkBtn = 'inline-flex min-h-11 items-center rounded-xl bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950';
const ghostBtn = 'inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-4 py-2 text-sm font-semibold';

export default function JobsPage() {
  const [role, setRole] = useState('customer support');
  const [small, setSmall] = useState(true);
  const [filter, setFilter] = useState<AnnotationStatus | 'all'>('all');
  const [portalFilter, setPortalFilter] = useState('all');
  const [scamText, setScamText] = useState('');
  const [apps, setApps] = useLocal<ApplicationItem[]>('la-applications', []);
  const [resumeText, setResumeText] = useLocal('la-resume-text', '');
  const [company, setCompany] = useState('');
  const [jobText, setJobText] = useState('');
  const [approved, setApproved] = useState(false);
  const profile = useMemo(() => parseResume(resumeText), [resumeText]);
  const builtResume = useMemo(() => buildResume(profile, role), [profile, role]);
  const matches = useMemo(() => boardMatches(role, profile.skills), [role, profile.skills]);
  const annMatches = useMemo(() => annotationMatches(profile.skills).slice(0, 8), [profile.skills]);
  const pack = useMemo(() => applicationPack(profile, role, company, jobText), [profile, role, company, jobText]);
  function downloadText(name: string, text: string) { const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([text],{type:'text/plain'})); a.download=name; a.click(); }
  async function uploadResume(file: File | undefined) { if (!file) return; if (/text|markdown/.test(file.type) || /\.(txt|md)$/i.test(file.name)) setResumeText(await file.text()); else alert('For PDF/Word, open it, copy the text, and paste below. Plain text files upload directly.'); }
  const queries = freshJobQueries(role, { small });
  const scam = useMemo(() => jobScamCheck(scamText), [scamText]);
  const summary = applicationSummary(apps);
  const today = new Date().toISOString().slice(0, 10);
  const sites = ANNOTATION_SITES.filter(a => filter === 'all' || a.status === filter);
  const portals = JOB_PORTALS.filter(p => portalFilter === 'all' || p.kind === portalFilter || (portalFilter === 'nigeria' && p.nigeria === 'yes'));

  function track(name: string, url: string, kind: 'job' | 'annotation') {
    if (apps.some(a => a.name === name)) return;
    setApps([{ id: `${Date.now()}`, name, url, kind, stage: 'saved', date: today, note: '' }, ...apps]);
  }
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Job Finder — get hired, get paid</h1>
        <p className="mt-1 text-sm text-mist-300">
          Add your resume, say the job you want, and Lead Agent matches boards, builds your resume, and prepares each application. You approve every application before submitting — nothing is sent without you.
        </p>
      </header>


      <Card>
        <h2 className="font-semibold">1. Your resume — upload or paste</h2>
        <p className="mt-1 text-sm text-mist-300">Saved only in this browser. We read your skills to match jobs. Check every line is true.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Job you want"><input value={role} onChange={e => setRole(e.target.value)} placeholder="customer support, HR manager, data annotation…" /></Field>
          <Field label="Upload resume (.txt)"><input type="file" accept=".txt,.md,text/plain" onChange={e => uploadResume(e.target.files?.[0])} /></Field>
        </div>
        <div className="mt-4"><Field label="Or paste resume text"><textarea rows={7} value={resumeText} onChange={e => setResumeText(e.target.value)} placeholder="Paste your resume here…" /></Field></div>
        {resumeText ? <div className="mt-4 rounded-xl border border-navy-700 p-4 text-sm">
          <p><strong>{profile.name || 'Name not found'}</strong>{profile.headline ? ` — ${profile.headline}` : ''}</p>
          <p className="mt-1 text-mist-300">Skills found: {profile.skills.join(', ') || 'none yet — add tools like Zendesk, WordPress, Shopify'} {profile.years ? `· ${profile.years}` : ''}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => downloadText('resume.txt', builtResume)}>Download improved resume</Button>
            <Button variant="ghost" onClick={() => navigator.clipboard?.writeText(builtResume)}>Copy resume</Button>
            <Button variant="ghost" onClick={() => confirm('Delete saved resume text?') && setResumeText('')}>Delete resume</Button>
          </div>
          <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-xl bg-navy-800 p-3 text-xs">{builtResume}</pre>
        </div> : <p className="mt-3 text-sm text-mist-400">No resume yet? Paste what you have — even rough notes — and we will build a clean one.</p>}
      </Card>

      <Card>
        <h2 className="font-semibold">2. Best boards for you — fresh, small and big</h2>
        <p className="mt-1 text-sm text-mist-300">Wellfound, Upwork, YC, LinkedIn, remote boards and company career pages. Run search finds fresh public listings; open board to apply there.</p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {matches.map(m => <div key={m.name} className="rounded-xl border border-navy-700 p-4">
            <p className="font-semibold">{m.name} <span className="text-xs text-teal-glow">{m.group} · match {m.score}</span></p>
            <p className="mt-1 text-sm text-mist-300">{m.why}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link className={linkBtn} to={`/searches?goal=${encodeURIComponent(m.query)}`}>Find fresh jobs</Link>
              <a className={ghostBtn} href={m.url} target="_blank" rel="noreferrer">Open board</a>
              <button type="button" className={ghostBtn} onClick={() => track(m.name, m.url, 'job')}>Track</button>
            </div>
          </div>)}
        </div>
        <h3 className="mt-6 font-semibold">Data annotation companies to register — best matches first</h3>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {annMatches.map(a => <div key={a.name} className="rounded-xl bg-navy-800 p-4 text-sm">
            <p className="font-semibold">{a.name} <span className="text-xs text-teal-glow">match {a.score} · {a.status.replace('-',' ')}</span></p>
            <p className="mt-1 text-mist-300">{a.bestFor}. Pay advertised: {a.pay}</p>
            <div className="mt-2 flex flex-wrap gap-2"><a className={linkBtn} href={a.url} target="_blank" rel="noreferrer">Register / apply</a><button type="button" className={ghostBtn} onClick={() => track(a.name, a.url, 'annotation')}>Track</button></div>
          </div>)}
        </div>
      </Card>

      <Card>
        <h2 className="font-semibold">3. Prepare application — you approve, then submit</h2>
        <p className="mt-1 text-sm text-mist-300">Paste one job post. We write the cover letter and answers from your true resume. Nothing submits automatically.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Company"><input value={company} onChange={e => setCompany(e.target.value)} placeholder="Company name" /></Field>
          <Field label="Role"><input value={role} onChange={e => setRole(e.target.value)} /></Field>
        </div>
        <div className="mt-4"><Field label="Paste job post"><textarea rows={5} value={jobText} onChange={e => setJobText(e.target.value)} placeholder="Paste the job description…" /></Field></div>
        <pre className="mt-4 whitespace-pre-wrap rounded-xl bg-navy-800 p-4 text-sm">{pack.cover}</pre>
        <div className="mt-3 space-y-2 text-sm">{pack.answers.map(([q,a]) => <p key={q}><strong>{q}</strong> {a}</p>)}</div>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-mist-300">{pack.checklist.map(c => <li key={c}>{c}</li>)}</ul>
        <label className="check-row mt-4"><input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)} /> I checked this is true and I approve this application</label>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button disabled={!approved} onClick={() => navigator.clipboard?.writeText(pack.cover)}>Copy approved cover letter</Button>
          <Button variant="ghost" disabled={!approved || !company} onClick={() => { track(company, '#', 'job'); setApps(prev => prev.map(a => a.name===company ? {...a, stage:'applied', date:today} : a)); }}>Mark applied after I submit</Button>
        </div>
        {!approved ? <p className="mt-2 text-sm text-mist-400">Tick approve above to unlock copy. Then submit yourself on the official page.</p> : null}
      </Card>

      <Card>
        <h2 className="font-semibold">Fresh job search — career pages first</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Role you want"><input value={role} onChange={e => setRole(e.target.value)} placeholder="customer support, HR manager…" /></Field>
          <label className="check-row self-end"><input type="checkbox" checked={small} onChange={e => setSmall(e.target.checked)} /> Prefer small companies</label>
        </div>
        <ul className="mt-4 space-y-2 text-sm">
          {queries.map(q => (
            <li key={q.label} className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{q.label}:</span><span className="text-mist-300">{q.query}</span>
              <Link className="font-semibold text-teal-glow hover:underline" to={`/searches?goal=${encodeURIComponent(q.query)}`}>Run search</Link>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-mist-400">Tip: apply on the company career page when you can, and paste your Upwork/LinkedIn profile link there. Only apply when location says Worldwide, Anywhere, Africa, EMEA or Nigeria.</p>
      </Card>

      <Card>
        <h2 className="font-semibold">Job application portals</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {[['all','All'],['nigeria','Nigeria yes'],['africa-board','Africa boards'],['remote-board','Remote boards'],['startup','Startups'],['ats-search','Career pages'],['freelance','Freelance'],['nigeria-board','Nigeria boards']].map(([v, l]) => (
            <Button key={v} variant={portalFilter === v ? 'primary' : 'ghost'} onClick={() => setPortalFilter(v)}>{l}</Button>
          ))}
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {portals.map(p => (
            <div key={p.name} className="rounded-xl border border-navy-700 p-4">
              <p className="font-semibold">{cleanInline(p.name)} <span className="text-xs font-semibold text-teal-glow">{nigeriaLabel(p.nigeria)}</span></p>
              <p className="mt-1 text-sm">{p.bestFor}</p>
              <p className="mt-1 text-sm text-mist-300">{p.tip}</p>
              <p className="mt-1 text-xs text-mist-400">Freshness: {p.fresh}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a className={linkBtn} href={p.url} target="_blank" rel="noreferrer">Open portal</a>
                <button type="button" className={ghostBtn} onClick={() => track(p.name, p.url, 'job')}>Track</button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <h2 className="font-semibold">Data annotation and AI-training sites</h2>
        <p className="mt-1 text-sm text-mist-300">Including new and growing platforms. Real platforms never charge you to join. Expect an unpaid assessment first at most of them.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {([['all','All'],['open','Open now'],['new-growing','New / growing'],['watch','Watch / upcoming'],['closed-nigeria','Closed in Nigeria']] as [AnnotationStatus | 'all', string][]).map(([v, l]) => (
            <Button key={v} variant={filter === v ? 'primary' : 'ghost'} onClick={() => setFilter(v)}>{l}</Button>
          ))}
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {sites.map(a => (
            <div key={a.name} className="rounded-xl border border-navy-700 p-4">
              <p className="font-semibold">{cleanInline(a.name)} <span className="text-xs text-mist-400">by {a.by}</span>{' '}
                <span className="text-xs font-semibold text-teal-glow">{a.status.replace('-', ' ')} · {nigeriaLabel(a.nigeria)}</span></p>
              <p className="mt-1 text-sm"><strong>Pay (advertised):</strong> {a.pay}</p>
              <p className="text-sm"><strong>Payout:</strong> {a.payout}</p>
              <p className="text-sm"><strong>Getting in:</strong> {a.entry}</p>
              <p className="text-sm"><strong>Best for:</strong> {a.bestFor}</p>
              {a.warning ? <p className="mt-1 text-sm text-amber-200">{a.warning}</p> : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <a className={linkBtn} href={a.url} target="_blank" rel="noreferrer">Official site — apply / verify</a>
                <button type="button" className={ghostBtn} onClick={() => track(a.name, a.url, 'annotation')}>Track</button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <h2 className="font-semibold">Scam checker — paste any job offer</h2>
        <div className="mt-3"><Field label="Offer text"><textarea rows={4} value={scamText} onChange={e => setScamText(e.target.value)} placeholder="Paste the message you received…" /></Field></div>
        {scamText ? (
          <div className="mt-3 text-sm">
            <p className="font-semibold">Risk: {scam.risk}</p>
            {scam.flags.length ? <ul className="mt-1 list-disc space-y-1 pl-5">{scam.flags.map(f => <li key={f}>{f}</li>)}</ul>
              : <p className="mt-1 text-mist-300">No red flags found. Still apply only on the official site and never pay a fee.</p>}
          </div>
        ) : null}
      </Card>

      <Card>
        <h2 className="font-semibold">Your applications tracker</h2>
        <p className="mt-1 text-sm text-mist-300">{summary.note} Saved in this browser.</p>
        <ul className="mt-3 space-y-3">
          {apps.map(a => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 text-sm">
              <a className="font-semibold text-teal-glow hover:underline" href={a.url} target="_blank" rel="noreferrer">{cleanInline(a.name)}</a>
              <span className="text-mist-400">{a.kind} · {a.date}{followUpDue(a, today) ? ' · follow up now' : ''}</span>
              <select aria-label={`Stage for ${a.name}`} value={a.stage} onChange={e => setApps(apps.map(x => x.id === a.id ? { ...x, stage: e.target.value as ApplicationItem['stage'], date: today } : x))}>
                {['saved','applied','assessment','interview','offer','rejected'].map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <Button variant="ghost" onClick={() => confirm('Delete this tracked application?') && setApps(apps.filter(x => x.id !== a.id))}>Delete</Button>
            </li>
          ))}
          {apps.length === 0 ? <li className="text-sm text-mist-400">Nothing tracked yet — tap Track on any portal or site above.</li> : null}
        </ul>
      </Card>
    </div>
  );
}
