import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cleanInline } from '../lib/markdown';
import { displayName, formatDateTime, plural } from '../lib/format';
import { salesGate } from '../lib/salesFocus';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, ErrorNote, Spinner, NoWorkspace } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { errorMessage } from '../lib/errors';
import {
  DRAFT_EXPORT_COLUMNS, STATUS_LABELS, canCopy, canMarkSent, dailyCounts, draftExportRows,
  draftPlaceholders, generateDraft, liveDraftsForLead, normalizeDraftStatus,
  type DraftChannel, type DraftStatus, type Tone,
} from '../lib/outreach';
import {
  downloadText, exportFilename, isDoNotContact, toCsv, type DncRow,
} from '../lib/s4';
import { requireSupabase } from '../lib/supabase';
import type { Business, Evidence, Lead } from '../lib/types';
import ListEmailSender from '../components/ListEmailSender';
import { plainDatesInText } from '../lib/grantCountries';

interface Draft {
  id: string; workspace_id: string; lead_id: string; channel: DraftChannel;
  subject: string | null; body: string; status: DraftStatus;
  created_by: string; approved_by: string | null; approved_at: string | null;
  created_at: string; updated_at: string;
}

/** A saved draft with [placeholders] can never show as Approved, be
 *  copied or be marked sent, whatever status was stored. */
const hasPlaceholders = (body: string) => draftPlaceholders(body).length > 0;
const effectiveStatus = (d: Draft): DraftStatus => normalizeDraftStatus(d.status, d.body);
/** No repeated linkedin.com in names or draft text. */
const dedupeLinkedIn = (text: string): string => String(text ?? '')
  .replace(/(https?:\/\/(?:www\.)?linkedin\.com[^\s]*)(?:[\s·|,-]+\1)+/gi, '$1')
  .replace(/\blinkedin\.com(?:[\s·|,-]+linkedin\.com)+\b/gi, 'linkedin.com');
const leadDisplayName = (name: string): string => {
  const cleaned = dedupeLinkedIn(cleanInline(name)).trim();
  if (!cleaned || /^linkedin\.com$/i.test(cleaned)) return 'LinkedIn lead (name not stated)';
  return displayName(cleaned);
};
const CHANNEL_LABELS: Record<string, string> = {
  email: 'Email', other_manual: 'Short DM (manual)',
  linkedin_manual: 'LinkedIn DM (manual)', x_manual: 'X DM (manual)',
};

export default function OutreachPage() {
  const { current } = useWorkspace();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [evidence, setEvidence] = useState<Record<string, Evidence[]>>({});
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [dnc, setDnc] = useState<DncRow[]>([]);
  const [senderName, setSenderName] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [leadId, setLeadId] = useState(params.get('lead') ?? '');
  const leadParam = params.get('lead');
  const [paramLead, setParamLead] = useState<Lead | null>(null);
  useEffect(() => { if (leadParam) setLeadId(leadParam); }, [leadParam]);
  // Open in Messages preselects that lead (Chariti), even when she is
  // outside the first page of leads or not sales-eligible.
  useEffect(() => {
    if (!leadParam || !current || leads.some((l) => l.id === leadParam)) return;
    let live = true;
    void requireSupabase().from('leads').select('*')
      .eq('workspace_id', current.id).eq('id', leadParam).maybeSingle()
      .then(({ data }) => { if (live && data) setParamLead(data as Lead); }, () => {});
    return () => { live = false; };
  }, [leadParam, current, leads]);
  const [businessId, setBusinessId] = useState('');
  const [tone, setTone] = useState<Tone>('friendly');
  const [channel, setChannel] = useState<DraftChannel>('email');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [leadSearch, setLeadSearch] = useState('');
  const [edits, setEdits] = useState<Record<string, { subject: string; body: string }>>({});
  const [generatedFor, setGeneratedFor] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const busyRef = useRef(false);
  const loadGenRef = useRef(0);
  const workspaceRef = useRef<string | null>(null);
  workspaceRef.current = current?.id ?? null;

  const load = useCallback(async () => {
    if (!current) return;
    const gen = ++loadGenRef.current;
    const ws = current.id;
    const fresh = () => gen === loadGenRef.current && workspaceRef.current === ws;
    setLoading(true);
    const db = requireSupabase();
    const [leadRes, bizRes, draftRes, dncRes, profileRes] = await Promise.all([
      db.from('leads').select('*').eq('workspace_id', ws).is('deleted_at', null)
        .order('score', { ascending: false, nullsFirst: false }).limit(200),
      db.from('businesses').select('*').eq('workspace_id', ws).order('created_at'),
      db.from('outreach_drafts').select('*').eq('workspace_id', ws)
        .order('created_at', { ascending: false }).limit(100),
      db.from('do_not_contact').select('match_type, value').eq('workspace_id', ws),
      user ? db.from('profiles').select('display_name').eq('id', user.id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (!fresh()) return; // a newer load / workspace switch won
    const firstErr = leadRes.error ?? bizRes.error ?? draftRes.error ?? dncRes.error;
    if (firstErr) { setError(errorMessage(firstErr, 'Something went wrong.')); setLoading(false); return; }
    const list = (leadRes.data ?? []) as Lead[];
    setLeads(list);
    setBusinesses((bizRes.data ?? []) as Business[]);
    setDrafts((draftRes.data ?? []) as Draft[]);
    setDnc((dncRes.data ?? []) as DncRow[]);
    const dn = (profileRes.data as { display_name?: string } | null)?.display_name;
    if (dn) setSenderName(dn);
    if (list.length) {
      const { data: ev } = await db.from('evidence').select('*')
        .eq('workspace_id', ws).in('lead_id', list.map((l) => l.id));
      if (!fresh()) return;
      const grouped: Record<string, Evidence[]> = {};
      for (const row of (ev ?? []) as Evidence[]) (grouped[row.lead_id] ??= []).push(row);
      setEvidence(grouped);
    }
    setLoading(false);
  }, [current, user]);

  useEffect(() => { void load(); }, [load]);
  const prevWorkspaceRef = useRef<string | null>(null);
  useEffect(() => {
    const id = current?.id ?? null;
    if (prevWorkspaceRef.current && id && prevWorkspaceRef.current !== id) {
      setLeads([]); setDrafts([]); setBusinesses([]); setEvidence({}); setDnc([]);
      setEdits({}); setBody(''); setSubject(''); setGeneratedFor('');
      setLeadId(leadParam ?? ''); setBusinessId(''); setNotice(null); setError(null);
    }
    if (id) prevWorkspaceRef.current = id;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);
  // Sales leads only in the picker, through the same display-time gate
  // as Leads/Revenue: vendor, tender/RFP, crypto/coin/exchange, article,
  // grant, job, investor and news rows are out whatever their stored
  // score, classification or search mode says. Sorted by gated score.
  const offer = (businesses[0]?.keywords ?? []).slice(0, 3).join(' ');
  const gateByLead = useMemo(() => new Map(leads.map((l) => [
    l.id, salesGate(l, evidence[l.id] ?? [], offer),
  ])), [leads, evidence, offer]);
  const salesLeads = useMemo(() => leads
    .filter((l) => gateByLead.get(l.id)?.eligible)
    .sort((a, b) => (gateByLead.get(b.id)?.view.salesScore ?? 0)
      - (gateByLead.get(a.id)?.view.salesScore ?? 0)), [leads, gateByLead]);
  const shownLeads = useMemo(() => {
    const q = leadSearch.trim().toLowerCase();
    const matched = q ? salesLeads.filter((l) => l.name.toLowerCase().includes(q)) : salesLeads;
    const capped = matched.slice(0, 50);
    const selected = salesLeads.find((l) => l.id === leadId)
      ?? (paramLead?.id === leadId ? paramLead : leads.find((l) => l.id === leadId));
    return selected && !capped.some((l) => l.id === selected.id) ? [selected, ...capped] : capped;
  }, [salesLeads, leadSearch, leadId, paramLead, leads]);
  useEffect(() => {
    // Default to a sales lead (buyers first), never a grant/news item.
    // A linked lead (?lead=) is never overwritten by the default.
    if (!leadParam && salesLeads.length && !salesLeads.some((l) => l.id === leadId)) {
      setLeadId(salesLeads[0].id);
    }
    if (!leadParam && !salesLeads.length && leadId) setLeadId('');
    if (businesses.length && businessId && !businesses.some((b) => b.id === businessId)) setBusinessId(businesses[0].id);
    if (!businessId && businesses.length) setBusinessId(businesses[0].id);
  }, [leads, salesLeads, businesses, leadId, businessId, leadParam]);

  const lead = salesLeads.find((l) => l.id === leadId) ?? (paramLead?.id === leadId ? paramLead : undefined);
  const business = businesses.find((b) => b.id === businessId)
    ?? businesses.find((b) => b.id === lead?.business_id);
  const blocked = lead ? isDoNotContact(lead, dnc) : false;
  const duplicates = lead ? liveDraftsForLead(drafts, lead.id) : [];
  const counts = useMemo(() => dailyCounts(drafts), [drafts]);
  const leadNames = useMemo(
    () => Object.fromEntries(leads.map((l) => [l.id, leadDisplayName(l.name)])), [leads]);
  const visibleDrafts = drafts.filter((d) => !statusFilter || effectiveStatus(d) === statusFilter);
  const draftFingerprint = `${lead?.id ?? ''}|${channel}|${business?.id ?? ''}|${senderName}`;
  const staleGenerated = Boolean(body) && generatedFor !== '' && generatedFor !== draftFingerprint;

  if (!current) return <NoWorkspace />;

  function generate() {
    if (!lead || blocked) return;
    const ev = evidence[lead.id]?.[0];
    const d = generateDraft({
      leadName: lead.name,
      recipientName: lead.kind === 'person' && lead.name.trim().split(/\s+/).length <= 4 ? lead.name : null,
      evidenceQuote: ev?.quote, evidenceUrl: ev?.url,
      businessName: business?.name, businessDescription: business?.description,
      keywords: business?.keywords, senderName, tone, channel,
    });
    setSubject(d.subject ?? '');
    setBody(dedupeLinkedIn(d.body));
    setGeneratedFor(draftFingerprint);
    setNotice(draftPlaceholders(d.body).length ? `Draft ready. Fill ${draftPlaceholders(d.body).join(', ')} before approving. Nothing sent.` : 'Draft ready. Edit it, then save. Nothing sent.');
  }

  async function saveDraft() {
    if (!lead || blocked || !body.trim() || staleGenerated || busyRef.current) return;
    busyRef.current = true; setBusyId('new');
    try { await saveDraftLocked(); } finally { busyRef.current = false; setBusyId(null); }
  }
  async function saveDraftLocked() {
    if (!lead || blocked || !body.trim()) return;
    const { error: insErr } = await requireSupabase().from('outreach_drafts').insert({
      workspace_id: current!.id, lead_id: lead.id, channel,
      subject: channel === 'email' ? subject.trim() || null : null,
      body: body.trim(), status: 'draft', created_by: 'user',
    });
    if (insErr) { setError(errorMessage(insErr, 'Something went wrong.')); return; }
    setNotice('Draft saved. Approve it before sending.');
    setBody(''); setSubject(''); setGeneratedFor('');
    await load();
  }

  async function updateDraft(draft: Draft, patch: Partial<Draft>, msg: string): Promise<boolean> {
    if (busyRef.current) { setNotice('One change is already saving — wait a moment.'); return false; }
    busyRef.current = true; setBusyId(draft.id);
    try {
      // Workspace + updated_at guard: approving a stale copy (edited
      // elsewhere since this page loaded) must fail loudly, not approve
      // words the user is no longer looking at.
      const { data, error: upErr } = await requireSupabase()
        .from('outreach_drafts').update(patch)
        .eq('id', draft.id).eq('workspace_id', current!.id)
        .eq('updated_at', draft.updated_at).select('id');
      if (upErr) { setError(errorMessage(upErr, 'Something went wrong.')); return false; }
      if (!data?.length) {
        setError('This draft changed since you opened it. Reloading the newest version — check it, then approve again.');
        await load();
        return false;
      }
      setNotice(msg);
      await load();
      return true;
    } finally { busyRef.current = false; setBusyId(null); }
  }

  async function saveEdit(draft: Draft) {
    const e = edits[draft.id];
    if (!e || !e.body.trim()) return;
    // Editing an approved draft sends it back for re-approval.
    const ok = await updateDraft(draft, {
      subject: draft.channel === 'email' ? e.subject.trim() || null : null,
      body: e.body.trim(),
      ...(draft.status === 'approved'
        ? { status: 'draft' as DraftStatus, approved_by: null, approved_at: null } : {}),
    }, draft.status === 'approved'
      ? 'Edited. Approve again before sending.'
      : 'Draft updated.');
    if (ok) setEdits((prev) => { const next = { ...prev }; delete next[draft.id]; return next; });
  }

  async function copyDraft(draft: Draft) {
    if (!canCopy(effectiveStatus(draft)) || hasPlaceholders(draft.body)) return;
    const text = draft.subject ? `Subject: ${draft.subject}\n\n${draft.body}` : draft.body;
    try {
      await navigator.clipboard.writeText(text);
      setNotice('Copied. You send it yourself.');
    } catch {
      setError('Copy failed. Copy the text manually.');
    }
  }

  async function markSent(draft: Draft) {
    if (!canMarkSent(effectiveStatus(draft)) || hasPlaceholders(draft.body) || busyRef.current) return;
    busyRef.current = true; setBusyId(draft.id);
    try { await markSentLocked(draft); } finally { busyRef.current = false; setBusyId(null); }
  }
  async function markSentLocked(draft: Draft) {
    const db = requireSupabase();
    const { data, error: dErr } = await db.from('outreach_drafts')
      .update({ status: 'sent_manually' })
      .eq('id', draft.id).eq('workspace_id', current!.id)
      .eq('status', 'approved').eq('updated_at', draft.updated_at).select('id');
    if (dErr) { setError(errorMessage(dErr, 'Something went wrong.')); return; }
    if (!data?.length) {
      setError('This draft changed since you opened it. Reloading — check before marking sent.');
      await load(); return;
    }
    const { error: lErr } = await db.from('leads')
      .update({ stage: 'sent' }).eq('id', draft.lead_id).eq('workspace_id', current!.id);
    setNotice(lErr ? errorMessage(lErr, 'Something went wrong.')
      : 'Marked sent. Lead moved to Sent.');
    await load();
  }

  function exportDrafts() {
    const rows = draftExportRows(visibleDrafts.map((d) => ({ ...d, status: effectiveStatus(d) })), leadNames);
    downloadText(exportFilename('outreach-drafts', 'csv'),
      toCsv(rows as unknown as Record<string, string>[], DRAFT_EXPORT_COLUMNS as string[]),
      'text/csv');
    setNotice(`Exported ${plural(rows.length, 'draft')} as CSV.`);
  }

  return (
    <div className="space-y-4">
      <header>
        <h1>Messages to approve</h1>
        <p className="mt-1 text-sm text-mist-300">
Lead drafts: <strong>you approve each one, then you send it yourself.</strong> The own-list sender below is separate: it only sends to your permission contacts after you approve the exact preview once.
        </p>
      </header>
      <ErrorNote message={error} />
      {notice ? (
        <p className="rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100">{cleanInline(notice ?? '')}</p>
      ) : null}
      {counts.warning ? (
        <p className="rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-sm text-amber-100">
          ⚠️ {counts.warning}
        </p>
      ) : null}
      <ListEmailSender workspaceId={current?.id ?? null} businessName={businesses[0]?.name} senderName={senderName}
        doNotContact={dnc.map((d) => d.value)} />
      <p className="text-xs text-mist-400">
        {`Today: ${counts.createdToday} ${counts.createdToday === 1 ? 'draft' : 'drafts'} created · ${counts.approvedToday} approved.`}
      </p>

      {loading ? <Spinner label="Loading outreach…" /> : leads.length === 0 ? (
        <EmptyState title="No leads yet"
          body="Run a search first." />
      ) : (
        <>
          <section className="space-y-3 rounded-2xl border border-navy-700 bg-navy-900/50 p-4">
            <h2 className="font-semibold">New draft</h2>
            <div className="flex flex-wrap gap-3">
              <label className="text-sm">Find a sales lead
                <input value={leadSearch} onChange={(e) => setLeadSearch(e.target.value)}
                  placeholder="Type a name to search" className="block max-w-xs" />
              </label>
              <label className="text-sm">Lead
                <select value={leadId} onChange={(e) => setLeadId(e.target.value)} className="block max-w-xs">
                  {shownLeads.map((l) => { const g = gateByLead.get(l.id); return <option key={l.id} value={l.id}>{leadDisplayName(l.name)}{g ? ` · ${g.view.heat} ${g.view.salesScore}/100` : ''}</option>; })}
                </select>
                <span className="mt-1 block text-xs text-mist-400">
                  {salesLeads.length
                    ? `Showing ${shownLeads.length} of ${plural(salesLeads.length, 'sales lead')}. Grants, news, vendors and crypto finds are not listed here.`
                    : 'No sales leads yet — grants, news, vendors and crypto finds are not listed here.'}
                </span>
              </label>
              <label className="text-sm">Business
                <select value={business?.id ?? ''} onChange={(e) => setBusinessId(e.target.value)} className="block">
                  {businesses.length === 0 ? <option value="">No business saved</option> : null}
                  {businesses.map((b) => <option key={b.id} value={b.id}>{displayName(cleanInline(String(b.name ?? '')))}</option>)}
                </select>
              </label>
              <label className="text-sm">Channel
                <select value={channel} onChange={(e) => setChannel(e.target.value as DraftChannel)} className="block">
                  <option value="email">Email</option>
                  <option value="other_manual">Short DM (manual)</option>
                  <option value="linkedin_manual">LinkedIn DM (manual)</option>
                  <option value="x_manual">X DM (manual)</option>
                </select>
              </label>
              <label className="text-sm">Tone
                <select value={tone} onChange={(e) => setTone(e.target.value as Tone)} className="block">
                  <option value="friendly">Friendly</option>
                  <option value="professional">Professional</option>
                  <option value="short">Short</option>
                </select>
              </label>
              <label className="text-sm">Your name
                <input value={senderName} onChange={(e) => setSenderName(e.target.value)}
                  placeholder="[Your name]" className="block" />
              </label>
            </div>
            {blocked ? (
              <p className="rounded-lg border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-100">
                Do not contact this lead. Drafts are blocked.
              </p>
            ) : null}
            {!blocked && duplicates.length > 0 ? (
              <p className="text-sm text-amber-200">
                ⚠️ {duplicates.length} {duplicates.length === 1 ? 'draft already exists' : 'drafts already exist'} for this lead.
              </p>
            ) : null}
            <Button disabled={blocked || !lead} onClick={generate}>Generate draft</Button>
            {staleGenerated ? (
              <p className="rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-sm text-amber-100">
                You changed the lead, channel, business or your name after generating — this draft was written for the old choice. Press Generate draft again before saving.
              </p>
            ) : null}
            {body ? (
              <div className="space-y-2">
                {channel === 'email' ? (
                  <input value={subject} onChange={(e) => setSubject(e.target.value)}
                    placeholder="Subject" className="w-full" aria-label="Subject" />
                ) : null}
                <textarea value={body} onChange={(e) => setBody(e.target.value)}
                  rows={10} className="w-full" aria-label="Draft body" />
                <Button disabled={blocked || staleGenerated || busyId !== null} onClick={() => void saveDraft()}>{busyId === 'new' ? 'Saving…' : 'Save draft'}</Button>
              </div>
            ) : null}
          </section>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-semibold">Saved drafts ({visibleDrafts.length})</h2>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status">
                <option value="">All statuses</option>
                {(Object.keys(STATUS_LABELS) as DraftStatus[]).map((s) => (
                  <option key={s} value={s}>{STATUS_LABELS[s]} ({drafts.filter((d) => effectiveStatus(d) === s).length})</option>
                ))}
              </select>
              <Button variant="ghost" disabled={visibleDrafts.length === 0} onClick={exportDrafts}>
                Export drafts CSV
              </Button>
            </div>
            {visibleDrafts.length === 0 ? (
              statusFilter && drafts.length ? (
                <div className="space-y-2">
                  <p className="text-sm text-mist-400">
                    No drafts with status “{STATUS_LABELS[statusFilter as DraftStatus] ?? statusFilter}”.
                    You have {plural(drafts.length, 'saved draft')} in other statuses.
                  </p>
                  <Button variant="ghost" onClick={() => setStatusFilter('')}>Show all statuses</Button>
                </div>
              ) : (
                <p className="text-sm text-mist-400">No drafts yet. Generate one above.</p>
              )
            ) : visibleDrafts.map((draft) => {
              const e = edits[draft.id] ?? { subject: plainDatesInText(draft.subject ?? ''), body: plainDatesInText(draft.body) };
              const dirty = e.body !== draft.body || e.subject !== (draft.subject ?? '');
              const draftLead = leads.find((l) => l.id === draft.lead_id)
                ?? (paramLead?.id === draft.lead_id ? paramLead : undefined);
              const draftGate = draftLead ? salesGate(draftLead, evidence[draftLead.id] ?? [], offer) : null;
              const draftNotSales = Boolean(draftGate && !draftGate.eligible);
              const draftStatus: DraftStatus = draftNotSales && effectiveStatus(draft) !== 'discarded'
                ? 'draft' : effectiveStatus(draft);
              const draftBlocked = draftLead ? isDoNotContact(draftLead, dnc) : false;
              const placeholders = draftPlaceholders(e.body);
              const fillPlaceholders = () => {
                let next = e.body;
                if (senderName.trim()) next = next.replaceAll('[Your name]', senderName.trim());
                const bizName = (businesses.find((b) => b.id === draftLead?.business_id)?.name ?? businesses[0]?.name ?? '').replace(/bestieconnect/gi, 'BestieConnect');
                if (bizName) next = next.replaceAll('[Your business]', bizName);
                if (draftLead?.kind === 'person' && draftLead.name.trim().split(/\s+/).length <= 4)
                  next = next.replaceAll('[Name]', draftLead.name.trim().split(/\s+/)[0]);
                setEdits({ ...edits, [draft.id]: { ...e, body: next } });
              };
              const rowBusy = busyId !== null;
              return (
                <article key={draft.id} className="space-y-2 rounded-2xl border border-navy-700 bg-navy-900/50 p-4">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <strong>{leadNames[draft.lead_id] ?? 'Lead'}</strong>
                    <span className="rounded-full bg-navy-700 px-2 py-0.5 text-xs">
                      {placeholders.length
                        ? 'Draft — fill placeholders first'
                        : draftNotSales ? 'Draft — not a sales lead, cannot approve'
                        : draftStatus === 'approved' ? 'Approved earlier' : STATUS_LABELS[draftStatus]}
                    </span>
                    <span className="text-xs text-mist-400">
                      {CHANNEL_LABELS[draft.channel] ?? draft.channel} · {formatDateTime(draft.created_at)}
                    </span>
                  </div>
                  {draft.channel === 'email' ? (
                    <input value={e.subject} aria-label="Subject"
                      onChange={(ev) => setEdits({ ...edits, [draft.id]: { ...e, subject: ev.target.value } })}
                      className="w-full" />
                  ) : null}
                  <textarea value={e.body} rows={7} className="w-full" aria-label="Draft body"
                    onChange={(ev) => setEdits({ ...edits, [draft.id]: { ...e, body: ev.target.value } })} />
                  {placeholders.length ? (
                    <p className="text-sm text-amber-200">
                      Still to fill: {placeholders.join(', ')}. Fill these before approving — a message with brackets must not be sent, and cannot show as Approved.
                      {' '}<button type="button" className="font-semibold underline" onClick={fillPlaceholders}>Fill from my profile</button>
                    </p>
                  ) : null}
                  {dirty ? <p className="text-sm text-amber-200">Unsaved edit — save it first. Approve and Copy use the saved words only.</p> : null}
                  {draftBlocked ? <p className="text-sm text-red-200">This lead is on the do-not-contact list — approving, copying and sending are blocked.</p> : null}
                  {draftNotSales ? <p className="text-sm text-amber-200">Not a sales lead for this offer ({draftGate?.reasons[0] ?? 'kept out of Sales'}). This draft cannot be approved or marked sent.</p> : null}
                  <div className="flex flex-wrap gap-2">
                    <Button variant="ghost" disabled={!dirty || rowBusy} onClick={() => void saveEdit(draft)}>Save edit</Button>
                    {draftStatus === 'draft' ? (<>
                      <Button disabled={dirty || draftBlocked || draftNotSales || rowBusy || placeholders.length > 0}
                        title={placeholders.length ? `Fill ${placeholders.join(', ')} first` : ''}
                        onClick={() => void updateDraft(draft, {
                        status: 'approved', approved_by: user?.id ?? null,
                        approved_at: new Date().toISOString(),
                      }, 'Approved. Copy it and send it yourself.')}>Approve</Button>
                      {placeholders.length ? <span className="text-sm text-amber-200">Approve is blocked until you fill {placeholders.join(', ')}.</span> : null}
                    </>) : null}
                    {draftStatus !== 'discarded' && draftStatus !== 'sent_manually' ? (
                      <Button variant="danger" disabled={dirty || rowBusy} onClick={() => void updateDraft(draft,
                        { status: 'discarded' }, 'Draft rejected.')}>Reject</Button>
                    ) : null}
                    <Button variant="ghost" disabled={!canCopy(draftStatus) || dirty || draftBlocked || draftNotSales || placeholders.length > 0}
                      title={dirty ? 'Save your edit first' : placeholders.length ? 'Fill placeholders first' : canCopy(draftStatus) ? '' : 'Approve first'}
                      onClick={() => void copyDraft(draft)}>
                      {canCopy(draftStatus) && !placeholders.length ? 'Copy' : 'Copy (approve first)'}
                    </Button>
                    {draftStatus === 'approved' ? (
                      <Button variant="ghost" disabled={rowBusy} onClick={() => void updateDraft(draft,
                        { status: 'draft', approved_by: null, approved_at: null },
                        'Sent back to draft. Approve again when ready.')}>
                        Send back to draft
                      </Button>
                    ) : null}
                    {draftStatus === 'approved' && !draftNotSales ? (
                      <Button variant="ghost" disabled={dirty || draftBlocked || rowBusy} onClick={() => void markSent(draft)}>
                        Mark sent manually
                      </Button>
                    ) : null}
                  </div>
                </article>
              );
            })}
          </section>
        </>
      )}
      <Link to="/leads" className="inline-block text-sm font-semibold text-teal-glow hover:underline">
        ← Back to leads board
      </Link>
    </div>
  );
}
