import { useEffect, useState } from 'react';
import { useWorkspace } from '../context/WorkspaceContext';
import { fetchWebsiteDraft, draftFromPastedText, type IcpDraft } from '../lib/icpExtract';
import { requireSupabase } from '../lib/supabase';
import { errorMessage } from '../lib/errors';
import { cleanInline } from '../lib/markdown';
import { Button, Card, Field } from './ui';
import SuggestedSearches from './SuggestedSearches';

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
  useEffect(()=>{ if(biz?.website_url && !url) setUrl(biz.website_url); },[biz?.website_url]); // eslint-disable-line
  async function analyse(){
    if(!url.trim()){setNote('Type your company website first, for example bestieconnect.com');return;}
    setBusy(true);setNote('Reading your website now… finding what you do, who it is for, and keywords.');
    try{const d=await fetchWebsiteDraft(url);setDraft(d);setNote('Done. Check this is true, edit in Settings if needed, then save setup and run a recommended search.');}
    catch(e){setNote(`${errorMessage(e,'Could not read that website.')} Paste the main website text below instead.`);setShowPaste(true);}
    finally{setBusy(false);}
  }
  async function save(){
    if(!current||!draft)return; setSaving(true);setNote('Saving your setup…');
    const payload={workspace_id:current.id,name:draft.name||biz?.name||current.name,website_url:draft.website||url,description:draft.description||null,keywords:draft.keywords,competitors:draft.competitors,icp:{...(biz?.icp??{}),who_uses:draft.whoUses||undefined,who_pays:draft.whoPays||undefined,who_decides:draft.whoDecides||undefined,pains:draft.pains||undefined,geographies:draft.geographies||undefined,notes:`Website analysed by user. ${draft.sourceNote}`}};
    try{
      const q=biz?requireSupabase().from('businesses').update(payload).eq('id',biz.id):requireSupabase().from('businesses').insert(payload);
      const {data,error}=await q.select('*').single(); if(error||!data)throw error??new Error('Save returned nothing');
      addBusiness(data); await refresh(current.id); setNote('Saved. Now tap Run this search below — recommended searches use this setup.');
    }catch(e){setNote(errorMessage(e,'Could not save setup.'));} finally{setSaving(false);}
  }
  const shown=draft??(biz?{name:biz.name,website:biz.website_url??'',description:biz.description??'',keywords:biz.keywords,competitors:biz.competitors,whoUses:biz.icp?.who_uses??'',whoPays:biz.icp?.who_pays??'',whoDecides:biz.icp?.who_decides??'',pains:biz.icp?.pains??'',geographies:biz.icp?.geographies??'',evidence:[],sourceNote:'Saved setup'}:null);
  return <Card className="border-teal-500/50 bg-teal-500/5">
    <p className="text-xs font-bold uppercase tracking-wide text-teal-glow">Start here</p>
    <h2 className="mt-1 text-2xl font-bold">Type your company website. Lead Agent will learn what you do.</h2>
    <p className="mt-1 text-sm text-mist-300">1. Type website. 2. Press Analyse. 3. Check what it found and keywords. 4. Save setup. 5. Run a recommended search.</p>
    <form className="mt-4 flex flex-wrap gap-3" onSubmit={e=>{e.preventDefault();void analyse();}}>
      <div className="min-w-64 flex-1"><Field label="Your company website"><input value={url} onChange={e=>setUrl(e.target.value)} placeholder="bestieconnect.com" /></Field></div>
      <div className="self-end"><Button type="submit" disabled={busy}>{busy?'Analysing website…':'Analyse my website'}</Button></div>
    </form>
    {note?<p className="mt-3 text-sm" role="status" aria-live="polite">{cleanInline(note)}</p>:null}
    {showPaste?<div className="mt-3 space-y-2"><textarea rows={5} value={paste} onChange={e=>setPaste(e.target.value)} placeholder="Paste main text from your website…" aria-label="Paste website text"/><Button variant="ghost" disabled={paste.trim().length<80} onClick={()=>{setDraft(draftFromPastedText(paste,url));setNote('Done from pasted text. Check it, save setup, then run a recommended search.');}}>Analyse pasted text</Button></div>:null}
    {shown?<div className="mt-4 rounded-2xl border border-navy-700 p-4">
      <h3 className="font-bold">What Lead Agent found</h3>
      <p className="mt-2 text-sm"><strong>Company:</strong> {cleanInline(shown.name||'Not found')}</p>
      <p className="mt-1 text-sm"><strong>What you do:</strong> {cleanInline(shown.description||'Not clear from website — add one plain sentence in Settings.')}</p>
      {shown.whoUses?<p className="mt-1 text-sm"><strong>Who it is for:</strong> {cleanInline(shown.whoUses)}</p>:null}
      {shown.pains?<p className="mt-1 text-sm"><strong>Problems you solve:</strong> {cleanInline(shown.pains)}</p>:null}
      <p className="mt-3 text-sm font-semibold">Keywords</p>
      <div className="mt-1 flex flex-wrap gap-2">{shown.keywords.length?shown.keywords.map(k=><span key={k} className="rounded-full bg-teal-500/15 px-3 py-1 text-sm text-teal-glow">{cleanInline(k)}</span>):<span className="text-sm text-mist-400">No clear keywords found yet.</span>}</div>
      {draft?<Button className="mt-4" disabled={saving} onClick={save}>{saving?'Saving setup…':'Save this setup'}</Button>:null}
    </div>:null}
    {shown?<div className="mt-5"><SuggestedSearches business={{name:shown.name,description:shown.description,keywords:shown.keywords,competitors:shown.competitors,icp:{who_uses:shown.whoUses,who_pays:shown.whoPays,who_decides:shown.whoDecides,pains:shown.pains,geographies:shown.geographies}}} /></div>:null}
  </Card>;
}
