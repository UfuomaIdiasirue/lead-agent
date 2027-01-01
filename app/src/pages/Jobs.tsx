import { plainSearchName } from '../lib/format';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card, Field } from '../components/ui';
import { cleanInline } from '../lib/markdown';
import { AppliedList, ApplyButtons } from '../components/Applied';
import { useWorkspace } from '../context/WorkspaceContext';
import { jobKey, jobName, type Applyable } from '../lib/applications';
import { useApplications } from '../lib/useApplications';
import { parseResume, buildResume, boardMatches, annotationMatches, applicationPack, dedupeBoards, isClosedJob } from '../lib/jobFinder';
import {
  JOB_PORTALS, ANNOTATION_SITES, freshJobQueries, jobScamCheck,
  applicationSummary, followUpDue, nigeriaLabel,
  type AnnotationStatus, type ApplicationItem,
} from '../lib/jobsPortals';

import { useSyncedState } from '../lib/useSyncedState';
import { jobMatch } from '../lib/salesBoost';
import { extractResumeText, makeResumeVersion, upsertResumeVersion, type ResumeVersion } from '../lib/resumeParse';
import { buildTailoredResume, htmlToJobText, resumeDocxBytes, resumeFileBase, resumePdfBytes } from '../lib/resumeBuilder';
const asJob = (name: string, url: string): Applyable => ({ kind: 'job', itemKey: jobKey(name), title: name, funder: '', url: /^https?:\/\//.test(url) ? url : '' });
const linkBtn = 'inline-flex min-h-11 items-center rounded-xl bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950';
const ghostBtn = 'inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-4 py-2 text-sm font-semibold';

export default function JobsPage() {
  const { current } = useWorkspace();
  const applied = useApplications(current?.id ?? null);
  const [jobUrl, setJobUrl] = useState('');
  const [trackNote, setTrackNote] = useState('');
  const [role, setRole, roleStatus] = useSyncedState('la-resume-role', 'resumeRole', '');
  const [small, setSmall] = useState(true);
  const [filter, setFilter] = useState<AnnotationStatus | 'all'>('all');
  const [portalFilter, setPortalFilter] = useState('all');
  const [scamText, setScamText] = useState('');
  const [apps, setApps, appsStatus] = useSyncedState<ApplicationItem[]>('la-applications', 'applications', []);
  const [resumeText, setResumeText, resumeStatus] = useSyncedState('la-resume-text', 'resumeText', '');
  const [versions, setVersions] = useSyncedState<ResumeVersion[]>('la-resume-versions', 'resumeVersions', []);
  const [uploadNote, setUploadNote] = useState('');
  const [company, setCompany] = useState('');
  const [jobText, setJobText] = useState('');
  const [approved, setApproved] = useState(false);
  const [selectedId, setSelectedId] = useSyncedState('la-resume-selected', 'resumeSelectedId', '');
  const [tailoredText, setTailoredText] = useState('');
  const [linkNote, setLinkNote] = useState('');
  const profile = useMemo(() => parseResume(resumeText), [resumeText]);
  const builtResume = useMemo(() => buildResume(profile, role), [profile, role]);
  const matches = useMemo(() => boardMatches(role, profile.skills), [role, profile.skills]);
  const annMatches = useMemo(() => annotationMatches(profile.skills).slice(0, 8), [profile.skills]);
  const pack = useMemo(() => applicationPack(profile, role, company, jobText), [profile, role, company, jobText]);
  const match = useMemo(() => jobMatch(profile, jobText), [profile, jobText]);
  const tailored = useMemo(() => buildTailoredResume({ resumeText, role, company, jobText }), [resumeText, role, company, jobText]);
  const selectedResume = versions.find((v) => v.id === selectedId) ?? null;
  useEffect(() => { setTailoredText(tailored.text); setApproved(false); }, [tailored.text]);
  function downloadBlob(name: string, blob: Blob) { const a=document.createElement('a'); const url=URL.createObjectURL(blob); a.href=url; a.download=name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
  function downloadText(name: string, text: string) { downloadBlob(name, new Blob([text],{type:'text/plain'})); }
  function downloadResume(text: string, format: 'pdf' | 'docx' | 'txt', version?: ResumeVersion) {
    const base = resumeFileBase(profile.name, version?.role ?? role, version?.company ?? company);
    if (format === 'pdf') downloadBlob(`${base}.pdf`, new Blob([resumePdfBytes(text) as BlobPart], { type: 'application/pdf' }));
    else if (format === 'docx') downloadBlob(`${base}.docx`, new Blob([resumeDocxBytes(text) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    else downloadText(`${base}.txt`, text);
  }
  async function readJobLink() {
    if (!/^https?:\/\//i.test(jobUrl.trim())) { setLinkNote('Paste a full job link first, starting with https://'); return; }
    setLinkNote('Reading the job link…');
    try {
      const res = await fetch(jobUrl.trim());
      if (!res.ok) throw new Error('blocked');
      const text = htmlToJobText(await res.text());
      if (text.length < 120) throw new Error('empty');
      setJobText(text); setLinkNote('Job description read from the link. Check it below before building.');
    } catch { setLinkNote('That site would not let us read the link. Paste the job description below instead.'); }
  }
  function saveTailoredVersion() {
    const version = makeResumeVersion(role, tailoredText, new Date(), {
      company, jobUrl, matched: tailored.matched, gaps: tailored.gaps, score: tailored.score,
    });
    setVersions(upsertResumeVersion(versions, version));
    setSelectedId(version.id);
    setLinkNote(`Saved and selected the resume for ${company || role || 'this job'}.`);
  }
  async function uploadResume(file: File | undefined) {
    if (!file) return;
    setUploadNote(`Reading ${file.name} on this device…`);
    try {
      const { text, kind } = await extractResumeText(file);
      if (text.trim().length >= 40) { setResumeText(text); setUploadNote(`Read your ${kind.toUpperCase()} resume. Check the text below is correct.`); }
      else if (kind === 'doc') setUploadNote('Old .doc files cannot be read here. Save as .docx or PDF, or paste the text below.');
      else if (kind === 'pdf') setUploadNote('No text found in that PDF — it may be a scanned picture. Paste the text below instead.');
      else setUploadNote('Could not read that file. Paste the resume text below instead.');
    } catch { setUploadNote('Could not read that file. Paste the resume text below instead.'); }
  }
  const queries = freshJobQueries(role, { small });
  const scam = useMemo(() => jobScamCheck(scamText), [scamText]);
  const summary = applicationSummary(apps);
  const today = new Date().toISOString().slice(0, 10);
  const shownBoardNames = matches.map(m => m.name);
  const shownAnnotationNames = annMatches.map(a => a.name);
  const sites = dedupeBoards(
    ANNOTATION_SITES.filter(a => filter === 'all' || a.status === filter),
    filter === 'closed-nigeria' ? [] : shownAnnotationNames);
  const portals = dedupeBoards(
    JOB_PORTALS.filter(p => portalFilter === 'all' || p.kind === portalFilter || (portalFilter === 'nigeria' && p.nigeria === 'yes')),
    shownBoardNames);

  function track(name: string, url: string, kind: 'job' | 'annotation') {
    if (apps.some(a => a.name === name)) return;
    setApps([{ id: `${Date.now()}`, name, url, kind, stage: 'saved', date: today, note: '' }, ...apps]);
  }
  const thisJob = jobName(role, company);
  /** Keeps the follow-up tracker below in step with the Applied list. */
  function trackApplied(name: string, url: string, kind: 'job' | 'annotation') {
    setApps((prev) => (prev.some((a) => a.name === name)
      ? prev.map((a) => (a.name === name && a.stage === 'saved' ? { ...a, stage: 'applied' as const, date: today } : a))
      : [{ id: `${Date.now()}`, name, url: url || '#', kind, stage: 'applied' as const, date: today, note: '' }, ...prev]));
  }
  function moveJob(a: ApplicationItem, stage: ApplicationItem['stage']) {
    setApps(apps.map((x) => (x.id === a.id ? { ...x, stage, date: today } : x)));
    if (stage === 'saved' || a.stage !== 'saved' || applied.state !== 'ready') return;
    applied.record(asJob(a.name, a.url), 'applied')
      .then((isNew) => setTrackNote(isNew ? `${a.name} is now in Applied.` : `${a.name} was already in Applied.`))
      .catch(() => setTrackNote(`${a.name} could not be added to Applied. Try again.`));
  }
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Job Finder</h1>
        <p className="mt-1 text-sm text-mist-300">
          Add your true resume, paste a job description, and build a tailored resume before you apply. Nothing is invented. You approve every application.
        </p>
      </header>

      <AppliedList apps={applied} kinds={['job']} />

      <Card>
        <h2 className="font-semibold">1. Your profile resume — upload or paste</h2>
        <p className="mt-1 text-sm text-mist-300">PDF, Word or text. Read on this device only. {resumeStatus}. Check every line is true.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Job you want"><input value={role} onChange={e => setRole(e.target.value)} placeholder="customer support, HR manager, data annotation…" /></Field>
          <Field label="Upload resume (PDF, Word, text)"><input type="file" accept=".pdf,.docx,.doc,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" onChange={e => uploadResume(e.target.files?.[0])} /></Field>
        </div>
        {uploadNote ? <p className="mt-3 text-sm text-mist-300" role="status">{uploadNote}</p> : null}
        <div className="mt-4"><Field label="Or paste resume text"><textarea rows={7} value={resumeText} onChange={e => setResumeText(e.target.value)} placeholder="Paste your resume here…" /></Field></div>
        {resumeText ? <div className="mt-4 rounded-xl border border-navy-700 p-4 text-sm">
          <p><strong>{profile.name || 'Name not found'}</strong>{profile.headline ? ` — ${profile.headline}` : ''}</p>
          <p className="mt-1 text-mist-300">Skills found: {profile.skills.join(', ') || 'none yet'} {profile.years ? `· ${profile.years}` : ''}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={() => downloadResume(builtResume, 'pdf')}>Download PDF</Button><Button variant="ghost" onClick={() => downloadResume(builtResume, 'docx')}>Download Word</Button><Button variant="ghost" onClick={() => downloadResume(builtResume, 'txt')}>Download text</Button>
            <Button variant="ghost" onClick={() => navigator.clipboard?.writeText(builtResume)}>Copy resume</Button>
            <Button variant="ghost" onClick={() => confirm('Delete saved resume text?') && setResumeText('')}>Delete resume</Button>
          </div>
          <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-xl bg-navy-800 p-3 text-xs">{builtResume}</pre>
        </div> : <p className="mt-3 text-sm text-mist-400">No resume yet? Paste rough notes and we will tidy them.</p>}
      </Card>

      <Card>
        <h2 className="font-semibold">2. Build a resume for this job</h2>
        <p className="mt-1 text-sm text-mist-300">Paste the job description or read it from a link. We reorder and highlight only true facts from your profile resume. Keywords you do not have are shown as gaps, never added.</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Company"><input value={company} onChange={e => setCompany(e.target.value)} placeholder="Company name" /></Field>
          <Field label="Job title"><input value={role} onChange={e => setRole(e.target.value)} placeholder="Job title" /></Field>
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <div className="min-w-64 flex-1"><Field label="Link to the job post"><input type="url" value={jobUrl} onChange={e => setJobUrl(e.target.value)} placeholder="https://…" /></Field></div>
          <Button variant="ghost" onClick={() => void readJobLink()}>Read job link</Button>
        </div>
        {linkNote ? <p className="mt-2 text-sm text-mist-300" role="status">{linkNote}</p> : null}
        <div className="mt-4"><Field label="Paste job description"><textarea rows={7} value={jobText} onChange={e => setJobText(e.target.value)} placeholder="Paste the full job description…" /></Field></div>
        {jobText.trim() ? <div className="mt-4 rounded-xl border border-teal-500/40 bg-teal-500/10 p-4 text-sm">
          <p><strong>True keyword match: {tailored.score}%</strong></p>
          <p className="mt-1">Matched from your resume: {tailored.matched.join(', ') || 'none yet'}</p>
          {tailored.gaps.length ? <p className="mt-1 text-amber-200">Gaps — job asks, your resume does not show: {tailored.gaps.join(', ')}. Add to your profile only if true, then rebuild.</p> : null}
          {tailored.warnings.filter(w => !w.startsWith('Not shown')).map(w => <p key={w} className="mt-1 text-amber-200">{w}</p>)}
        </div> : <p className="mt-3 text-sm text-mist-400">Paste a job description to see matched keywords and gaps.</p>}
        <div className="mt-4"><Field label="Tailored resume — plain ATS format, check every line"><textarea rows={16} value={tailoredText} onChange={e => setTailoredText(e.target.value)} /></Field></div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button disabled={!resumeText.trim() || !jobText.trim()} onClick={saveTailoredVersion}>Save and select for this job</Button>
          <Button variant="ghost" disabled={!tailoredText.trim()} onClick={() => downloadResume(tailoredText, 'pdf')}>Download PDF</Button>
          <Button variant="ghost" disabled={!tailoredText.trim()} onClick={() => downloadResume(tailoredText, 'docx')}>Download Word</Button>
          <Button variant="ghost" disabled={!tailoredText.trim()} onClick={() => downloadResume(tailoredText, 'txt')}>Download text</Button>
          <Button variant="ghost" disabled={!tailoredText.trim()} onClick={() => navigator.clipboard?.writeText(tailoredText)}>Copy resume</Button>
        </div>
        <div className="mt-5">
          <p className="font-semibold">Saved resumes per job</p>
          <p className="mt-1 text-sm text-mist-300">Select one before applying. {roleStatus}.</p>
          <ul className="mt-3 space-y-2">
            {versions.map(v => <li key={v.id} className="rounded-xl bg-navy-800 p-3 text-sm">
              <p><strong>{v.role}</strong>{v.company ? ` at ${v.company}` : ''} <span className="text-mist-400">saved {v.createdAt}{typeof v.score === 'number' ? ` · true match ${v.score}%` : ''}{v.id === selectedId ? ' · selected for application' : ''}</span></p>
              {v.gaps?.length ? <p className="mt-1 text-amber-200">Gaps: {v.gaps.join(', ')}</p> : null}
              <div className="mt-2 flex flex-wrap gap-2">
                <Button variant={v.id === selectedId ? 'primary' : 'ghost'} onClick={() => { setSelectedId(v.id); setTailoredText(v.text); if (v.company) setCompany(v.company); setRole(v.role); if (v.jobUrl) setJobUrl(v.jobUrl); }}>{v.id === selectedId ? 'Selected' : 'Use for application'}</Button>
                <Button variant="ghost" onClick={() => downloadResume(v.text, 'pdf', v)}>PDF</Button>
                <Button variant="ghost" onClick={() => downloadResume(v.text, 'docx', v)}>Word</Button>
                <Button variant="ghost" onClick={() => downloadResume(v.text, 'txt', v)}>Text</Button>
                <Button variant="ghost" onClick={() => confirm(`Delete the ${v.role} resume?`) && setVersions(versions.filter(x => x.id !== v.id))}>Delete</Button>
              </div>
            </li>)}
            {versions.length === 0 ? <li className="text-sm text-mist-400">No saved job resumes yet.</li> : null}
          </ul>
        </div>
      </Card>

      <Card>
        <h2 className="font-semibold">3. Best boards for you</h2>
        <p className="mt-1 text-sm text-mist-300">Fresh public listings. Apply on the board or company page.</p>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {matches.map(m => <div key={m.name} className="rounded-xl border border-navy-700 p-4">
            <p className="font-semibold">{m.name} <span className="text-xs text-teal-glow">{m.group} · match {m.score}</span></p>
            <p className="mt-1 text-sm text-mist-300">{m.why}</p>
            <p className="mt-1 text-xs text-mist-400">Match {m.score}/100 — {m.reasons.join(' · ')}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link className={linkBtn} to={`/searches?goal=${encodeURIComponent(m.query)}&mode=jobs&autorun=1`}>Find fresh jobs</Link>
              <a className={ghostBtn} href={m.url} target="_blank" rel="noreferrer">Open board</a>
              <button type="button" className={ghostBtn} onClick={() => track(m.name, m.url, 'job')}>Track</button>
            </div>
          </div>)}
        </div>
        <h3 className="mt-6 font-semibold">Data annotation companies</h3>
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {annMatches.map(a => <div key={a.name} className="rounded-xl bg-navy-800 p-4 text-sm">
            <p className="font-semibold">{a.name} <span className="text-xs text-teal-glow">match {a.score}/100 · {isClosedJob(a) ? 'Closed' : a.status.replace('-',' ')}</span></p>
            <p className="mt-1 text-mist-300">{a.bestFor}. Pay advertised: {a.pay}</p>
            <p className="mt-1 text-xs text-mist-400">{a.reasons.join(' · ')}</p>
            {isClosedJob(a) ? <p className="mt-2 text-sm text-amber-200">Closed — do not register or apply.</p> : (
            <div className="mt-2 flex flex-wrap gap-2"><ApplyButtons item={asJob(a.name, a.url)} apps={applied} label="Register or apply" onApplied={() => trackApplied(a.name, a.url, 'annotation')} /><button type="button" className={ghostBtn} onClick={() => track(a.name, a.url, 'annotation')}>Track</button></div>)}
          </div>)}
        </div>
      </Card>

      <Card>
        <h2 className="font-semibold">4. Prepare application with selected resume</h2>
        <p className="mt-1 text-sm text-mist-300">Use the saved tailored resume above. Download it, upload it on the official job page, then approve and submit yourself.</p>
        {selectedResume ? <div className="mt-4 rounded-xl border border-teal-500/40 bg-teal-500/10 p-4 text-sm">
          <p><strong>Selected resume:</strong> {selectedResume.role}{selectedResume.company ? ` at ${selectedResume.company}` : ''}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => downloadResume(selectedResume.text, 'pdf', selectedResume)}>Download selected PDF</Button>
            <Button variant="ghost" onClick={() => downloadResume(selectedResume.text, 'docx', selectedResume)}>Download selected Word</Button>
            <Button variant="ghost" onClick={() => downloadResume(selectedResume.text, 'txt', selectedResume)}>Download selected text</Button>
          </div>
        </div> : <p className="mt-4 rounded-xl border border-amber-800 bg-amber-950/40 p-3 text-sm text-amber-100">Build, save and select a resume for this job first.</p>}
        {jobText.trim() ? <div className="mt-4 rounded-xl border border-teal-500/40 bg-teal-500/10 p-4 text-sm"><p><strong>Match: {match.score}%</strong> — {match.verdict}</p>{match.have.length ? <p className="mt-1">You have: {match.have.join(', ')}</p> : null}{match.missing.length ? <p className="mt-1 text-amber-200">Job asks, resume does not show: {match.missing.join(', ')} — add only if true.</p> : null}</div> : null}
        <pre className="mt-4 whitespace-pre-wrap rounded-xl bg-navy-800 p-4 text-sm">{pack.cover}</pre>
        <div className="mt-3 space-y-2 text-sm">{pack.answers.map(([q,a]) => <p key={q}><strong>{q}</strong> {a}</p>)}</div>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-mist-300">{pack.checklist.map(c => <li key={c}>{c}</li>)}</ul>
        <label className="check-row mt-4"><input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)} /> I checked the selected resume and application are true and I approve</label>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button disabled={!approved || !selectedResume} onClick={() => navigator.clipboard?.writeText(pack.cover)}>Copy approved cover letter</Button>
          {applied.state === 'off'
            ? <Button variant="ghost" disabled={!approved || !company || !selectedResume} onClick={() => trackApplied(thisJob, jobUrl, 'job')}>Mark applied after I submit</Button>
            : approved && company.trim() && selectedResume ? <ApplyButtons key={thisJob} item={asJob(thisJob, jobUrl.trim())} apps={applied} label="Open the job post" onApplied={() => trackApplied(thisJob, jobUrl.trim(), 'job')} />
            : <p className="self-center text-sm text-mist-400">Select a saved resume, add the company and tick approve to mark it as applied.</p>}
        </div>
        {!approved ? <p className="mt-2 text-sm text-mist-400">Tick approve to copy, then submit on the official page.</p> : null}
      </Card>

      <Card>
        <h2 className="font-semibold">Fresh job search</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Role you want"><input value={role} onChange={e => setRole(e.target.value)} placeholder="customer support, HR manager…" /></Field>
          <label className="check-row self-end"><input type="checkbox" checked={small} onChange={e => setSmall(e.target.checked)} /> Prefer small companies</label>
        </div>
        <ul className="mt-4 space-y-2 text-sm">
          {queries.map(q => (
            <li key={q.label} className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{q.label}:</span><span className="text-mist-400">Fresh remote roles, newest first.</span>
              <Link className="font-semibold text-teal-glow hover:underline" to={`/searches?goal=${encodeURIComponent(q.query)}&mode=jobs&autorun=1`}>Run search</Link>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-mist-400">Apply on the company career page where possible. Check the location includes Worldwide, Africa, EMEA or Nigeria.</p>
      </Card>

      <Card>
        <h2 className="font-semibold">Job application portals</h2>
        <p className="mt-1 text-sm text-mist-300">Boards already shown under “Best boards for you” are not repeated here.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {[['all','All'],['nigeria','Nigeria yes'],['africa-board','Africa boards'],['remote-board','Remote boards'],['startup','Startups'],['ats-search','Career pages'],['freelance','Freelance'],['nigeria-board','Nigeria boards']].map(([v, l]) => (
            <Button key={v} variant={portalFilter === v ? 'primary' : 'ghost'} onClick={() => setPortalFilter(v)}>{l}</Button>
          ))}
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {portals.map(p => (
            <div key={p.name} className="rounded-xl border border-navy-700 p-4">
              <p className="font-semibold">{cleanInline(p.name)} <span className="text-xs font-semibold text-teal-glow">{nigeriaLabel(p.nigeria)}</span></p>
              <p className="mt-1 text-sm">{plainSearchName(p.bestFor)}</p>
              <p className="mt-1 text-sm text-mist-300">{plainSearchName(p.tip)}</p>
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
        <p className="mt-1 text-sm text-mist-300">Real platforms never charge to join. Most start with an assessment. Sites already shown above are not repeated here; closed ones stay listed so you can spot scams.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {([['all','All'],['open','Open now'],['new-growing','New / growing'],['watch','Watch / upcoming'],['closed-nigeria','Closed in Nigeria']] as [AnnotationStatus | 'all', string][]).map(([v, l]) => (
            <Button key={v} variant={filter === v ? 'primary' : 'ghost'} onClick={() => setFilter(v)}>{l}</Button>
          ))}
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {sites.map(a => (
            <div key={a.name} className="rounded-xl border border-navy-700 p-4">
              <p className="font-semibold">{cleanInline(a.name)} <span className="text-xs text-mist-400">by {a.by}</span>{' '}
                <span className="text-xs font-semibold text-teal-glow">{isClosedJob(a) ? 'Closed' : a.status.replace('-', ' ')} · {nigeriaLabel(a.nigeria)}</span></p>
              <p className="mt-1 text-sm"><strong>Pay (advertised):</strong> {a.pay}</p>
              <p className="text-sm"><strong>Payout:</strong> {a.payout}</p>
              <p className="text-sm"><strong>Getting in:</strong> {a.entry}</p>
              <p className="text-sm"><strong>Best for:</strong> {a.bestFor}</p>
              {a.warning ? <p className="mt-1 text-sm text-amber-200">{a.warning}</p> : null}
              {isClosedJob(a) ? (
                <p className="mt-3 rounded-xl border border-amber-800 bg-amber-950/40 p-3 text-sm text-amber-100" role="status">
                  Closed{a.status === 'closed-nigeria' ? ' in Nigeria' : ''} — do not register, apply, or pay anyone for access.
                </p>
              ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                <ApplyButtons item={asJob(a.name, a.url)} apps={applied} label="Register or apply" onApplied={() => trackApplied(a.name, a.url, 'annotation')} />
                <button type="button" className={ghostBtn} onClick={() => track(a.name, a.url, 'annotation')}>Track</button>
              </div>)}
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
              : <p className="mt-1 text-mist-300">No red flags found. Apply only on the official site; never pay a fee.</p>}
          </div>
        ) : null}
      </Card>

      <Card>
        <h2 className="font-semibold">Your applications tracker</h2>
        <p className="mt-1 text-sm text-mist-300">{summary.note} {appsStatus}.</p>
        {trackNote ? <p className="mt-2 text-sm text-mist-300" role="status">{trackNote}</p> : null}
        <ul className="mt-3 space-y-3">
          {apps.map(a => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 text-sm">
              <a className="font-semibold text-teal-glow hover:underline" href={a.url} target="_blank" rel="noreferrer">{cleanInline(a.name)}</a>
              <span className="text-mist-400">{a.kind} · {a.date}{followUpDue(a, today) ? ' · follow up now' : ''}</span>
              <select aria-label={`Stage for ${a.name}`} value={a.stage} onChange={e => moveJob(a, e.target.value as ApplicationItem['stage'])}>
                {['saved','applied','assessment','interview','offer','rejected'].map(s => <option key={s} value={s}>{s}</option>)}
              </select>
              <Button variant="ghost" onClick={() => confirm('Delete this tracked application?') && setApps(apps.filter(x => x.id !== a.id))}>Delete</Button>
            </li>
          ))}
          {apps.length === 0 ? <li className="text-sm text-mist-400">Nothing tracked yet.</li> : null}
        </ul>
      </Card>
    </div>
  );
}
