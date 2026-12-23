import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatDateTime } from '../lib/format';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, ErrorNote, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { errorMessage } from '../lib/errors';
import {
  DRAFT_EXPORT_COLUMNS, STATUS_LABELS, canCopy, canMarkSent, dailyCounts, draftExportRows,
  generateDraft, liveDraftsForLead,
  type DraftChannel, type DraftStatus, type Tone,
} from '../lib/outreach';
import {
  downloadText, exportFilename, isDoNotContact, toCsv, type DncRow,
} from '../lib/s4';
import { requireSupabase } from '../lib/supabase';
import type { Business, Evidence, Lead } from '../lib/types';

interface Draft {
  id: string; workspace_id: string; lead_id: string; channel: DraftChannel;
  subject: string | null; body: string; status: DraftStatus;
  created_by: string; approved_by: string | null; approved_at: string | null;
  created_at: string; updated_at: string;
}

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
  const [businessId, setBusinessId] = useState('');
  const [tone, setTone] = useState<Tone>('friendly');
  const [channel, setChannel] = useState<DraftChannel>('email');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [edits, setEdits] = useState<Record<string, { subject: string; body: string }>>({});

  const load = useCallback(async () => {
    if (!current) return;
    setLoading(true);
    const db = requireSupabase();
    const [leadRes, bizRes, draftRes, dncRes, profileRes] = await Promise.all([
      db.from('leads').select('*').eq('workspace_id', current.id).is('deleted_at', null)
        .order('score', { ascending: false, nullsFirst: false }).limit(200),
      db.from('businesses').select('*').eq('workspace_id', current.id).order('created_at'),
      db.from('outreach_drafts').select('*').eq('workspace_id', current.id)
        .order('created_at', { ascending: false }).limit(100),
      db.from('do_not_contact').select('match_type, value').eq('workspace_id', current.id),
      user ? db.from('profiles').select('display_name').eq('id', user.id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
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
        .eq('workspace_id', current.id).in('lead_id', list.map((l) => l.id));
      const grouped: Record<string, Evidence[]> = {};
      for (const row of (ev ?? []) as Evidence[]) (grouped[row.lead_id] ??= []).push(row);
      setEvidence(grouped);
    }
    setLoading(false);
  }, [current, user]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!leadId && leads.length) setLeadId(leads[0].id);
    if (!businessId && businesses.length) setBusinessId(businesses[0].id);
  }, [leads, businesses, leadId, businessId]);

  const lead = leads.find((l) => l.id === leadId);
  const business = businesses.find((b) => b.id === businessId)
    ?? businesses.find((b) => b.id === lead?.business_id);
  const blocked = lead ? isDoNotContact(lead, dnc) : false;
  const duplicates = lead ? liveDraftsForLead(drafts, lead.id) : [];
  const counts = useMemo(() => dailyCounts(drafts), [drafts]);
  const leadNames = useMemo(
    () => Object.fromEntries(leads.map((l) => [l.id, l.name])), [leads]);
  const visibleDrafts = drafts.filter((d) => !statusFilter || d.status === statusFilter);

  if (!current) return null;

  function generate() {
    if (!lead || blocked) return;
    const ev = evidence[lead.id]?.[0];
    const d = generateDraft({
      leadName: lead.name, evidenceQuote: ev?.quote, evidenceUrl: ev?.url,
      businessName: business?.name, businessDescription: business?.description,
      keywords: business?.keywords, senderName, tone, channel,
    });
    setSubject(d.subject ?? '');
    setBody(d.body);
    setNotice('Draft generated from the lead evidence only. Edit it, replace [Name], then save. Nothing has been sent.');
  }

  async function saveDraft() {
    if (!lead || blocked || !body.trim()) return;
    const { error: insErr } = await requireSupabase().from('outreach_drafts').insert({
      workspace_id: current!.id, lead_id: lead.id, channel,
      subject: channel === 'email' ? subject.trim() || null : null,
      body: body.trim(), status: 'draft', created_by: 'user',
    });
    if (insErr) { setError(errorMessage(insErr, 'Something went wrong.')); return; }
    setNotice('Draft saved. It still needs your approval before you can copy or mark it sent.');
    setBody(''); setSubject('');
    await load();
  }

  async function updateDraft(draft: Draft, patch: Partial<Draft>, msg: string) {
    const { error: upErr } = await requireSupabase()
      .from('outreach_drafts').update(patch).eq('id', draft.id);
    if (upErr) { setError(errorMessage(upErr, 'Something went wrong.')); return; }
    setNotice(msg);
    await load();
  }

  async function saveEdit(draft: Draft) {
    const e = edits[draft.id];
    if (!e || !e.body.trim()) return;
    // Editing an approved draft sends it back for re-approval.
    await updateDraft(draft, {
      subject: draft.channel === 'email' ? e.subject.trim() || null : null,
      body: e.body.trim(),
      ...(draft.status === 'approved'
        ? { status: 'draft' as DraftStatus, approved_by: null, approved_at: null } : {}),
    }, draft.status === 'approved'
      ? 'Edited — back to Draft, approve again before sending.'
      : 'Draft updated.');
  }

  async function copyDraft(draft: Draft) {
    if (!canCopy(draft.status)) return;
    const text = draft.subject ? `Subject: ${draft.subject}\n\n${draft.body}` : draft.body;
    try {
      await navigator.clipboard.writeText(text);
      setNotice('Copied. You send it yourself — Lead Agent never sends outreach.');
    } catch {
      setError('Copy failed — select the text and copy manually.');
    }
  }

  async function markSent(draft: Draft) {
    if (!canMarkSent(draft.status)) return;
    const db = requireSupabase();
    const { error: dErr } = await db.from('outreach_drafts')
      .update({ status: 'sent_manually' }).eq('id', draft.id);
    if (dErr) { setError(errorMessage(dErr, 'Something went wrong.')); return; }
    const { error: lErr } = await db.from('leads')
      .update({ stage: 'sent' }).eq('id', draft.lead_id);
    setNotice(lErr ? errorMessage(lErr, 'Something went wrong.')
      : 'Marked sent manually. Lead moved to Sent stage.');
    await load();
  }

  function exportDrafts() {
    const rows = draftExportRows(visibleDrafts, leadNames);
    downloadText(exportFilename('outreach-drafts', 'csv'),
      toCsv(rows as unknown as Record<string, string>[], DRAFT_EXPORT_COLUMNS as string[]),
      'text/csv');
    setNotice(`Exported ${rows.length} drafts as CSV.`);
  }

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-bold">Outreach drafts</h1>
        <p className="mt-1 text-sm text-mist-300">
          Drafts only — <strong>you send it yourself</strong>. Lead Agent never sends
          email or DMs, never guesses personal contacts, and every draft needs your
          explicit approval before copy / mark-sent unlock.
        </p>
      </header>
      <ErrorNote message={error} />
      {notice ? (
        <p className="rounded-lg border border-teal-800 bg-teal-950/40 px-3 py-2 text-sm text-teal-100">{notice}</p>
      ) : null}
      {counts.warning ? (
        <p className="rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-sm text-amber-100">
          ⚠️ {counts.warning}
        </p>
      ) : null}
      <p className="text-xs text-mist-400">
        Today: {counts.createdToday} drafts created · {counts.approvedToday} approved.
      </p>

      {loading ? <Spinner label="Loading outreach…" /> : leads.length === 0 ? (
        <EmptyState title="No leads yet"
          body="Run a search first — drafts are generated from a lead's evidence." />
      ) : (
        <>
          <section className="space-y-3 rounded-2xl border border-navy-700 bg-navy-900/50 p-4">
            <h2 className="font-semibold">New draft</h2>
            <div className="flex flex-wrap gap-3">
              <label className="text-sm">Lead
                <select value={leadId} onChange={(e) => setLeadId(e.target.value)} className="block max-w-xs">
                  {leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>
              </label>
              <label className="text-sm">Business
                <select value={business?.id ?? ''} onChange={(e) => setBusinessId(e.target.value)} className="block">
                  {businesses.length === 0 ? <option value="">No business saved</option> : null}
                  {businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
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
                🚫 This lead is on your do-not-contact list. Drafts are blocked for it.
              </p>
            ) : null}
            {!blocked && duplicates.length > 0 ? (
              <p className="text-sm text-amber-200">
                ⚠️ {duplicates.length} live draft(s) already exist for this lead — check below before creating another.
              </p>
            ) : null}
            <Button disabled={blocked || !lead} onClick={generate}>Generate draft</Button>
            {body ? (
              <div className="space-y-2">
                {channel === 'email' ? (
                  <input value={subject} onChange={(e) => setSubject(e.target.value)}
                    placeholder="Subject" className="w-full" aria-label="Subject" />
                ) : null}
                <textarea value={body} onChange={(e) => setBody(e.target.value)}
                  rows={10} className="w-full" aria-label="Draft body" />
                <Button disabled={blocked} onClick={() => void saveDraft()}>Save draft</Button>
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
                  <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                ))}
              </select>
              <Button variant="ghost" disabled={visibleDrafts.length === 0} onClick={exportDrafts}>
                Export drafts CSV
              </Button>
            </div>
            {visibleDrafts.length === 0 ? (
              <p className="text-sm text-mist-400">No drafts yet. Generate one above.</p>
            ) : visibleDrafts.map((draft) => {
              const e = edits[draft.id] ?? { subject: draft.subject ?? '', body: draft.body };
              const dirty = e.body !== draft.body || e.subject !== (draft.subject ?? '');
              return (
                <article key={draft.id} className="space-y-2 rounded-2xl border border-navy-700 bg-navy-900/50 p-4">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <strong>{leadNames[draft.lead_id] ?? 'Lead'}</strong>
                    <span className="rounded-full bg-navy-700 px-2 py-0.5 text-xs">
                      {STATUS_LABELS[draft.status]}
                    </span>
                    <span className="text-xs text-mist-400">
                      {draft.channel.replaceAll('_', ' ')} · {formatDateTime(draft.created_at)}
                    </span>
                  </div>
                  {draft.channel === 'email' ? (
                    <input value={e.subject} aria-label="Subject"
                      onChange={(ev) => setEdits({ ...edits, [draft.id]: { ...e, subject: ev.target.value } })}
                      className="w-full" />
                  ) : null}
                  <textarea value={e.body} rows={7} className="w-full" aria-label="Draft body"
                    onChange={(ev) => setEdits({ ...edits, [draft.id]: { ...e, body: ev.target.value } })} />
                  <div className="flex flex-wrap gap-2">
                    <Button variant="ghost" disabled={!dirty} onClick={() => void saveEdit(draft)}>Save edit</Button>
                    {draft.status === 'draft' ? (
                      <Button onClick={() => void updateDraft(draft, {
                        status: 'approved', approved_by: user?.id ?? null,
                        approved_at: new Date().toISOString(),
                      }, 'Approved. Copy it and send it yourself.')}>Approve</Button>
                    ) : null}
                    {draft.status !== 'discarded' && draft.status !== 'sent_manually' ? (
                      <Button variant="danger" onClick={() => void updateDraft(draft,
                        { status: 'discarded' }, 'Draft rejected.')}>Reject</Button>
                    ) : null}
                    <Button variant="ghost" disabled={!canCopy(draft.status)}
                      title={canCopy(draft.status) ? '' : 'Approve first'}
                      onClick={() => void copyDraft(draft)}>
                      {canCopy(draft.status) ? 'Copy' : 'Copy (approve first)'}
                    </Button>
                    {draft.status === 'approved' ? (
                      <Button variant="ghost" onClick={() => void markSent(draft)}>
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
