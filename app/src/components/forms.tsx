import { useState, type FormEvent } from 'react';
import { errorMessage } from '../lib/errors';
import { requireSupabase } from '../lib/supabase';
import { BUSINESS_MODELS, type Business, type BusinessModel, type Workspace } from '../lib/types';
import { Button, ErrorNote, Field } from './ui';

export function CreateWorkspaceForm({
  onCreated,
}: {
  onCreated: (ws: Workspace) => void;
}) {
  const [name, setName] = useState('');
  const [model, setModel] = useState<BusinessModel>('mixed');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const db = requireSupabase();
      const { data, error: rpcErr } = await db.rpc('create_workspace', {
        p_name: name.trim(),
        p_business_model: model,
      });
      if (!rpcErr && data) {
        onCreated(data as Workspace);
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
            <option key={m.value} value={m.value}>{m.label}</option>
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
          },
        })
        .select('*')
        .single();
      if (insErr) throw insErr;
      onCreated(data as Business);
    } catch (err) {
      setError(errorMessage(err, 'Could not save business.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <ErrorNote message={error} />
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
          <input value={form.competitors} onChange={set('competitors')} placeholder="Competitor A, Competitor B" />
        </Field>
      </div>
      <fieldset className="space-y-4 rounded-xl border border-navy-700 p-4">
        <legend className="px-1 text-sm font-semibold text-mist-200">
          Ideal customer profile (ICP) — fill what you know, edit later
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
