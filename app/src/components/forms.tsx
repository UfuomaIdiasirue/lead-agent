import { useState, type FormEvent } from 'react';
import { cleanInline } from '../lib/markdown';
import { errorMessage } from '../lib/errors';
import { requireSupabase } from '../lib/supabase';
import { BUSINESS_MODELS, type Business, type BusinessModel, type Workspace } from '../lib/types';
import { draftFromPastedText, fetchWebsiteDraft, type IcpDraft } from '../lib/icpExtract';
import { Button, ErrorNote, Field } from './ui';
import SuggestedSearches from './SuggestedSearches';
import { findDuplicateWorkspace } from '../lib/workspaceChoice';

export function CreateWorkspaceForm({
  onCreated,
  existingWorkspaces = [],
  onUseExisting,
}: {
  onCreated: (ws: Workspace) => void;
  /** Previous workspaces, used to stop duplicates before creating. */
  existingWorkspaces?: Workspace[];
  onUseExisting?: (ws: Workspace) => void;
}) {
  const [name, setName] = useState('');
  const [model, setModel] = useState<BusinessModel>('mixed');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<Workspace | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setDuplicate(null);
    try {
      // No duplicates: if a previous workspace already has this name,
      // stop and offer to open that one instead of creating another.
      const known = findDuplicateWorkspace(existingWorkspaces, name);
      if (known) {
        setDuplicate(existingWorkspaces.find((w) => w.id === known.id) ?? null);
        return;
      }
      const db = requireSupabase();
      const { data: visible } = await db.from('workspaces').select('*').is('deleted_at', null);
      const fresh = findDuplicateWorkspace((visible ?? []) as Workspace[], name);
      if (fresh) {
        setDuplicate(((visible ?? []) as Workspace[]).find((w) => w.id === fresh.id) ?? null);
        return;
      }
      const { data, error: rpcErr } = await db.rpc('create_workspace', {
        p_name: name.trim(),
        p_business_model: model,
      });
      if (!rpcErr && data) {
        const ws = (Array.isArray(data) ? data[0] : data) as Workspace;
        // Read-back: prove the row is visible to this user before claiming saved.
        const { data: check, error: checkErr } = await db
          .from('workspaces').select('*').eq('id', ws.id).maybeSingle();
        if (checkErr || !check) {
          throw new Error(
            `Workspace was created but is not visible yet (${checkErr?.message ?? 'no row returned'}). ` +
            'Reload the page and try again.',
          );
        }
        onCreated(check as Workspace);
        return;
      }
      // Fallback: direct insert (RLS allows owner_id = auth.uid(); the
      // on_workspace_created trigger adds the owner membership). This keeps
      // workspace creation working even if the RPC is broken in the live DB.
      const { data: auth } = await db.auth.getUser();
      if (!auth.user) throw rpcErr ?? new Error('You must be signed in to create a workspace.');
      const slugBase =
        name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workspace';
      const slug = `${slugBase}-${Math.random().toString(36).slice(2, 8)}`;
      const { data: inserted, error: insErr } = await db
        .from('workspaces')
        .insert({ owner_id: auth.user.id, name: name.trim(), slug, business_model: model })
        .select('*')
        .single();
      if (insErr || !inserted) {
        throw new Error(
          `${errorMessage(insErr, 'Direct insert failed.')} (RPC error: ${errorMessage(rpcErr, 'unknown')})`,
        );
      }
      onCreated(inserted as Workspace);
    } catch (err) {
      setError(errorMessage(err, 'Could not create workspace.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <ErrorNote message={error} />
      {duplicate ? (
        <div role="alert" className="space-y-3 rounded-xl border border-amber-800 bg-amber-950/40 px-4 py-3 text-sm text-amber-100">
          <p>
            You already have a workspace called <strong>{cleanInline(duplicate.name)}</strong>.
            Opening that one keeps all your previous leads and searches together — no duplicate.
          </p>
          <div className="flex flex-wrap gap-2">
            {onUseExisting ? (
              <Button type="button" onClick={() => onUseExisting(duplicate)}>
                Use {cleanInline(duplicate.name)} instead
              </Button>
            ) : null}
            <Button type="button" variant="ghost" onClick={() => setDuplicate(null)}>
              Change the name
            </Button>
          </div>
        </div>
      ) : null}
      <Field label="Workspace name" hint="One workspace per business or project, e.g. BestieConnect or Staycai.">
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="BestieConnect"
          maxLength={80}
        />
      </Field>
      <Field label="Business model">
        <select value={model} onChange={(e) => setModel(e.target.value as BusinessModel)}>
          {BUSINESS_MODELS.map((m) => (
            <option key={m.value} value={m.value}>{cleanInline(String(m.label ?? ''))}</option>
          ))}
        </select>
      </Field>
      <Button type="submit" disabled={busy || !name.trim()}>
        {busy ? 'Creating…' : 'Create workspace'}
      </Button>
    </form>
  );
}

function splitList(value: string): string[] {
  return value.split(',').map((s) => s.trim()).filter(Boolean);
}

export function CreateBusinessForm({
  workspaceId,
  onCreated,
}: {
  workspaceId: string;
  onCreated: (b: Business) => void;
}) {
  const [form, setForm] = useState({
    name: '', website: '', description: '', keywords: '', competitors: '',
    whoUses: '', whoPays: '', whoDecides: '', pains: '', geographies: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftUrl, setDraftUrl] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [showPaste, setShowPaste] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [draft, setDraft] = useState<IcpDraft | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);

  function applyDraft(d: IcpDraft) {
    setDraft(d);
    setForm((f) => ({
      name: d.name || f.name,
      website: d.website || f.website,
      description: d.description || f.description,
      keywords: d.keywords.join(', ') || f.keywords,
      competitors: d.competitors.join(', ') || f.competitors,
      whoUses: d.whoUses || f.whoUses,
      whoPays: d.whoPays || f.whoPays,
      whoDecides: d.whoDecides || f.whoDecides,
      pains: d.pains || f.pains,
      geographies: d.geographies || f.geographies,
    }));
  }

  async function draftFromWebsite() {
    setDrafting(true); setDraftError(null);
    try { applyDraft(await fetchWebsiteDraft(draftUrl || form.website)); }
    catch (err) { setDraftError(errorMessage(err, 'Could not read that website.')); setShowPaste(true); }
    finally { setDrafting(false); }
  }

  const set = (key: keyof typeof form) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { data, error: insErr } = await requireSupabase()
        .from('businesses')
        .insert({
          workspace_id: workspaceId,
          name: form.name.trim(),
          website_url: form.website.trim() || null,
          description: form.description.trim() || null,
          keywords: splitList(form.keywords),
          competitors: splitList(form.competitors),
          icp: {
            who_uses: form.whoUses.trim() || undefined,
            who_pays: form.whoPays.trim() || undefined,
            who_decides: form.whoDecides.trim() || undefined,
            pains: form.pains.trim() || undefined,
            geographies: form.geographies.trim() || undefined,
            notes: draft
              ? `S2 website draft approved by user. ${draft.sourceNote} Evidence: ${draft.evidence.map((e) => `${e.field}: "${e.quote}"`).join(' | ')}`
              : undefined,
          },
        })
        .select('*')
        .single();
      if (insErr || !data) throw insErr ?? new Error('Business save returned no row.');
      const { data: check, error: checkErr } = await requireSupabase()
        .from('businesses').select('*').eq('id', (data as Business).id).maybeSingle();
      if (checkErr || !check) {
        throw new Error(
          `Business was saved but is not visible yet (${checkErr?.message ?? 'no row returned'}). Reload to check.`,
        );
      }
      onCreated(check as Business);
    } catch (err) {
      setError(errorMessage(err, 'Could not save business.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <ErrorNote message={error} />
      <fieldset className="space-y-3 rounded-xl border border-teal-900 bg-navy-950/40 p-4">
        <legend className="px-1 text-sm font-semibold text-teal-glow">
          Draft from your website (S2)
        </legend>
        <p className="text-xs text-mist-400">
          Paste your website and Lead Agent drafts your profile from words actually
          on the page, with evidence quotes. It is a <strong>draft</strong> — nothing is
          saved until you edit it below and press Save business.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            type="url" value={draftUrl} onChange={(e) => setDraftUrl(e.target.value)}
            placeholder="https://staycai.lifestyle" className="min-w-0 flex-1"
            aria-label="Website to draft from"
          />
          <Button type="button" disabled={drafting} onClick={draftFromWebsite}>
            {drafting ? 'Reading site…' : 'Draft from website'}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setShowPaste((v) => !v)}>
            Paste page text instead
          </Button>
        </div>
        <ErrorNote message={draftError} />
        {showPaste ? (
          <div className="space-y-2">
            <textarea
              rows={5} value={pasteText} onChange={(e) => setPasteText(e.target.value)}
              placeholder="Open your website, copy the main text, paste it here…"
              aria-label="Pasted website text"
            />
            <Button
              type="button" disabled={pasteText.trim().length < 80}
              onClick={() => { setDraftError(null); applyDraft(draftFromPastedText(pasteText, draftUrl.trim())); }}
            >
              Draft from pasted text
            </Button>
          </div>
        ) : null}
        {draft ? (
          <div className="space-y-2 rounded-lg border border-navy-700 p-3">
            <p className="text-xs font-semibold text-teal-glow">
              DRAFT — {cleanInline(String(draft.sourceNote ?? ''))}
            </p>
            <ul className="space-y-1 text-xs text-mist-300">
              {draft.evidence.map((e, i) => (
                <li key={i}><strong>{cleanInline(String(e.field ?? ''))}:</strong> “{e.quote}”</li>
              ))}
            </ul>
            <p className="text-xs text-mist-400">
              Blank fields mean the page did not say — fill them yourself. Edit everything
              below before saving.
            </p>
          </div>
        ) : null}
      </fieldset>
      {draft ? (
        <SuggestedSearches business={{
          name: form.name, description: form.description,
          keywords: splitList(form.keywords), competitors: splitList(form.competitors),
          icp: { who_uses: form.whoUses, who_pays: form.whoPays,
            who_decides: form.whoDecides, pains: form.pains, geographies: form.geographies },
        }} />
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Business / product name">
          <input required value={form.name} onChange={set('name')} placeholder="BestieConnect" maxLength={120} />
        </Field>
        <Field label="Website (optional)">
          <input type="url" value={form.website} onChange={set('website')} placeholder="https://example.com" />
        </Field>
      </div>
      <Field label="What does it do? (optional)" hint="One or two plain sentences. Discovery uses this to judge relevance.">
        <textarea rows={2} value={form.description} onChange={set('description')} placeholder="Team wellbeing and productivity platform for companies…" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Keywords (comma separated)">
          <input value={form.keywords} onChange={set('keywords')} placeholder="staff wellbeing, burnout, HR tools" />
        </Field>
        <Field label="Competitors (comma separated)">
          <input value={form.competitors} onChange={set('competitors')} placeholder="e.g. Competitor A, Competitor B — used for Competitor reviews search" />
        </Field>
      </div>
      <fieldset className="space-y-4 rounded-xl border border-navy-700 p-4">
        <legend className="px-1 text-sm font-semibold text-mist-200">
          Your ideal customer — fill what you know, edit later
        </legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Who uses it?">
            <input value={form.whoUses} onChange={set('whoUses')} placeholder="Employees, team leads" />
          </Field>
          <Field label="Who pays?">
            <input value={form.whoPays} onChange={set('whoPays')} placeholder="The company" />
          </Field>
          <Field label="Who decides?">
            <input value={form.whoDecides} onChange={set('whoDecides')} placeholder="HR manager, founder" />
          </Field>
        </div>
        <Field label="Pains they complain about">
          <textarea rows={2} value={form.pains} onChange={set('pains')} placeholder="Burnout, low morale, people quitting…" />
        </Field>
        <Field label="Geographies">
          <input value={form.geographies} onChange={set('geographies')} placeholder="Nigeria, remote-first companies" />
        </Field>
      </fieldset>
      <Button type="submit" disabled={busy || !form.name.trim()}>
        {busy ? 'Saving…' : 'Save business'}
      </Button>
    </form>
  );
}
