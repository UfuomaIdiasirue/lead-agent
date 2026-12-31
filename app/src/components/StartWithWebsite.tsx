import { useEffect, useRef, useState } from 'react';
import { useWorkspace } from '../context/WorkspaceContext';
import { fetchWebsiteDraft, draftFromPastedText, draftFromManual, draftFromSavedProfile, parseManualKeywords, profileMatchesWebsite, type IcpDraft } from '../lib/icpExtract';
import { requireSupabase } from '../lib/supabase';
import { errorMessage } from '../lib/errors';
import { cleanInline } from '../lib/markdown';
import { Button, Card, Field } from './ui';
import SuggestedSearches from './SuggestedSearches';
import { companyNameFromDomain, displayKeyword, displayName as libDisplayName, sentenceCase } from '../lib/format';

/** Display casing only — the saved name is never renamed. */
const displayName = (v: string | null | undefined): string => libDisplayName(cleanInline(String(v ?? '')));
/** Analyse results must read like plain words, never raw page labels
 *  ("Title: …", "URL: …", "Source: …") copied from the fetched page. */
const cleanAnalyseText = (v: string | null | undefined): string => sentenceCase(cleanInline(
  String(v ?? '')
    .split(/\r?\n/)
    .filter((line) => !/^\s*(title|url|source|published( time)?|markdown content|warning)\s*:/i.test(line))
    .join(' ')
    .replace(/\b(title|url|source)\s*:\s*\S+/gi, ' ')
    .replace(/\bN\/A\b/gi, 'not stated')
    .replace(/\s+/g, ' ')
    .trim(),
));

export default function StartWithWebsite() {
  const { current, businesses, addBusiness, refresh } = useWorkspace();
  const biz = businesses[0];
  const [url, setUrl] = useState('');
  const [draft, setDraft] = useState<IcpDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState('');
  const [paste, setPaste] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const [showManual, setShowManual] = useState(false);
  const [manual, setManual] = useState({ name: '', what: '', keywords: '', who: '' });
  const manualCount = parseManualKeywords(manual.keywords).length;
  useEffect(()=>{ if(biz?.website_url && !url) setUrl(biz.website_url); },[biz?.website_url]); // eslint-disable-line
  // Prefill the manual form from the saved profile so saved keywords are
  // there to edit, not a blank box. Once per business; user edits win.
  const prefilledFor = useRef<string>('');
  useEffect(()=>{
    if(!biz || prefilledFor.current===biz.id) return;
    prefilledFor.current=biz.id;
    setManual((m)=> (m.name||m.what||m.keywords||m.who) ? m : {
      name: biz.name ?? '', what: biz.description ?? '',
      keywords: (biz.keywords ?? []).join('\n'), who: biz.icp?.who_uses ?? '',
    });
  },[biz]);
  const savedProfile = biz ? {
    name: biz.name, website: biz.website_url, description: biz.description,
    keywords: biz.keywords, competitors: biz.competitors,
    whoUses: biz.icp?.who_uses, whoPays: biz.icp?.who_pays,
    whoDecides: biz.icp?.who_decides, pains: biz.icp?.pains,
    geographies: biz.icp?.geographies,
  } : null;
  async function analyse(){
    if(!url.trim()){setNote('Type your company website first, for example your-company.com');return;}
    setBusy(true);setNote('Reading your website now… finding what you do, who it is for, and keywords.');
    try{
      const d=await fetchWebsiteDraft(url, savedProfile);setDraft(d);
      setNote(d.sourceNote.includes('saved setup')
        ? 'We could not open that website just now, so this uses your saved setup below. Check it, then save setup and run a recommended search.'
        : 'Done. Check this is true, edit in Settings if needed, then save setup and run a recommended search.');
    }
    catch(e){
      // Own site that will not open: show saved setup as the found draft.
      if(savedProfile && profileMatchesWebsite(savedProfile,url)){
        setDraft(draftFromSavedProfile(savedProfile,savedProfile.website||url));
        setNote('We could not open that website just now, so this uses your saved setup below. Check it, then save setup and run a recommended search.');
        setBusy(false); return;
      }
      // Plain error, with manual keywords prefilled from the saved setup.
      setNote(errorMessage(e,'Could not read that website just now. Your saved keywords are filled in below — check them, or paste the main website text.'));
      setShowPaste(true); setShowManual(true);
      if(biz) setManual((m)=>({
        name: m.name||biz.name||'', what: m.what||biz.description||'',
        keywords: m.keywords||(biz.keywords??[]).join('\n'), who: m.who||biz.icp?.who_uses||'',
      }));
    }
    finally{setBusy(false);}
  }
  async function save(){
    if(!current||!draft)return; setSaving(true);setNote('Saving your setup…');
    const payload={workspace_id:current.id,name:shown?.name||draft.name||biz?.name||companyNameFromDomain(draft.website||url)||current.name,website_url:shown?.website||draft.website||url,description:shown?.description||draft.description||null,keywords:shownKeywords.length?shownKeywords:draft.keywords,competitors:draft.competitors,icp:{...(biz?.icp??{}),who_uses:shown?.whoUses||draft.whoUses||undefined,who_pays:draft.whoPays||undefined,who_decides:draft.whoDecides||undefined,pains:draft.pains||undefined,geographies:draft.geographies||undefined,notes:`Website analysed by user. ${draft.sourceNote}`}};
    try{
      const q=biz?requireSupabase().from('businesses').update(payload).eq('id',biz.id):requireSupabase().from('businesses').insert(payload);
      const {data,error}=await q.select('*').single(); if(error||!data)throw error??new Error('Save returned nothing');
      addBusiness(data); await refresh(current.id); setDraft(null); setNote('Saved. Now tap Run this search below — recommended searches use this setup.');
    }catch(e){setNote(errorMessage(e,'Could not save setup.'));} finally{setSaving(false);}
  }
  const savedDraft=biz?draftFromSavedProfile(savedProfile!,biz.website_url??''):null;
  const shown=draft?(savedDraft&&profileMatchesWebsite(savedProfile,draft.website||url)?{...draft,name:draft.name||savedDraft.name,website:savedDraft.website||draft.website,description:draft.description||savedDraft.description,whoUses:draft.whoUses||savedDraft.whoUses,keywords:[...new Set([...savedDraft.keywords,...draft.keywords])].slice(0,15)}:draft):savedDraft;
  const shownKeywords=[...new Map((shown?.keywords?.length?shown.keywords:(biz?.keywords??[])).map(k=>k.trim()).filter(Boolean).map(k=>[k.toLowerCase(),k] as const)).values()];
  return <Card className="border-teal-500/50 bg-teal-500/5">
    <p className="text-xs font-bold uppercase tracking-wide text-teal-glow">Start here</p>
    <h2 className="mt-1 text-2xl font-bold">Type your company website. Lead Agent will learn what you do.</h2>
    <p className="mt-1 text-sm text-mist-300">1. Type website. 2. Press Analyse. 3. Check what it found and keywords. 4. Save setup. 5. Run a recommended search.</p>
    <form className="mt-4 flex flex-wrap gap-3" onSubmit={e=>{e.preventDefault();void analyse();}}>
      <div className="min-w-64 flex-1"><Field label="Your company website"><input value={url} onChange={e=>setUrl(e.target.value)} placeholder="your-company.com" /></Field></div>
      <div className="self-end"><Button type="submit" disabled={busy}>{busy?'Analysing website…':'Analyse my website'}</Button></div>
    </form>
    {note?<p className="mt-3 text-sm" role="status" aria-live="polite">{cleanInline(note)}</p>:null}
    {showPaste?<div className="mt-3 space-y-2"><textarea rows={5} value={paste} onChange={e=>setPaste(e.target.value)} placeholder="Paste main text from your website…" aria-label="Paste website text"/><Button variant="ghost" disabled={paste.trim().length<80} onClick={()=>{setDraft(draftFromPastedText(paste,url));setNote('Done from pasted text. Check it, save setup, then run a recommended search.');}}>Analyse pasted text</Button></div>:null}
    <div className="mt-4 rounded-2xl border border-navy-700 p-4">
      <h3 className="font-bold">No website, or analyse was poor? Type it yourself</h3>
      {biz?.keywords?.length ? <p className="mt-1 text-sm text-teal-glow">Your saved keywords are already filled in below — edit them if needed.</p> : null}
      <p className="mt-1 text-sm text-mist-300">Type 10–15 keywords or features your company does — one per line. Example: employee burnout, staff wellbeing, workload tracking, HR dashboard… Lead Agent turns them into sales, company, people, grant and competitor searches.</p>
      {!showManual?<Button variant="ghost" className="mt-3" onClick={()=>setShowManual(true)}>Type my 10–15 keywords / features</Button>:
      <div className="mt-3 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Company name"><input value={manual.name} onChange={e=>setManual({...manual,name:e.target.value})} placeholder="e.g. Your company" /></Field>
          <Field label="Who is it for?"><input value={manual.who} onChange={e=>setManual({...manual,who:e.target.value})} placeholder="e.g. HR managers, remote teams" /></Field>
        </div>
        <Field label="What your company does (one plain sentence)"><input value={manual.what} onChange={e=>setManual({...manual,what:e.target.value})} placeholder="e.g. Helps companies prevent employee burnout" /></Field>
        <Field label={`Keywords / features — ${manualCount} of 10–15 typed`}>
          <textarea rows={8} value={manual.keywords} onChange={e=>setManual({...manual,keywords:e.target.value})}
            placeholder={'employee burnout\nstaff wellbeing\nworkload tracking\nHR dashboard\nremote team health\n...one per line, 10 to 15'} />
        </Field>
        <p className="text-sm" role="status">{manualCount<10?`Add ${10-manualCount} more keyword${10-manualCount===1?'':'s'} — 10 to 15 gives strong sales searches.`:manualCount<=15?'Good — that is enough. Press Use these keywords.':'Only the first 15 are used.'}</p>
        <Button disabled={manualCount<10} onClick={()=>{setDraft(draftFromManual({name:manual.name||biz?.name||current?.name||'',whatYouDo:manual.what,keywordsText:manual.keywords,whoFor:manual.who,website:url}));setNote('Done from your keywords. Check them below, save setup, then run a recommended sales search.');}}>Use these keywords</Button>
      </div>}
    </div>
    {shown?<div className="mt-4 rounded-2xl border border-navy-700 p-4">
      <h3 className="font-bold">What Lead Agent found</h3>
      <p className="mt-2 text-sm"><strong>Company:</strong> {displayName(shown.name)||displayName(biz?.name)||companyNameFromDomain(shown.website||url)||displayName(current?.name)||'Not stated'}</p>
      <p className="mt-1 text-sm"><strong>What you do:</strong> {cleanAnalyseText(shown.description)||cleanAnalyseText(biz?.description)||'Not stated — add one plain sentence in Settings.'}</p>
      {cleanAnalyseText(shown.whoUses||biz?.icp?.who_uses)?<p className="mt-1 text-sm"><strong>Who it is for:</strong> {cleanAnalyseText(shown.whoUses||biz?.icp?.who_uses)}</p>:null}
      {cleanAnalyseText(shown.pains)?<p className="mt-1 text-sm"><strong>Problems you solve:</strong> {cleanAnalyseText(shown.pains)}</p>:null}
      <p className="mt-3 text-sm font-semibold">Keywords ({shownKeywords.length}){draft?' — tap × to remove a wrong one':''}</p>
      <div className="mt-1 flex flex-wrap gap-2">{shownKeywords.length?shownKeywords.map(k=><span key={k} className="rounded-full bg-teal-500/15 px-3 py-1 text-sm text-teal-glow">{displayKeyword(k)}{draft?<button type="button" aria-label={`Remove keyword ${k}`} className="ml-1 font-bold" onClick={()=>setDraft({...draft,keywords:shownKeywords.filter(x=>x!==k)})}>×</button>:null}</span>):<span className="text-sm text-mist-400">No clear keywords found yet.</span>}</div>
      {draft?<Button className="mt-4" disabled={saving} onClick={save}>{saving?'Saving setup…':'Save this setup'}</Button>:null}
    </div>:null}
    {shown?<div className="mt-5"><SuggestedSearches business={{name:shown.name,description:shown.description,keywords:shown.keywords,competitors:shown.competitors,icp:{who_uses:shown.whoUses,who_pays:shown.whoPays,who_decides:shown.whoDecides,pains:shown.pains,geographies:shown.geographies}}} /></div>:null}
  </Card>;
}
