import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Button, Card, EmptyState, ErrorNote, Field, Spinner } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { requireSupabase } from '../lib/supabase';
import { SEARCH_MODES, type Search, type SearchMode } from '../lib/types';

export default function SearchesPage() {
  const { current, businesses } = useWorkspace();
  const [searches, setSearches] = useState<Search[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [goal, setGoal] = useState('');
  const [mode, setMode] = useState<SearchMode>('customers');
  const [businessId, setBusinessId] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!current) return;
    setLoading(true);
    const { data, error: qErr } = await requireSupabase()
      .from('searches')
      .select('*')
      .eq('workspace_id', current.id)
      .order('created_at', { ascending: false });
    if (qErr) setError(qErr.message);
    else setSearches((data ?? []) as Search[]);
    setLoading(false);
  }, [current]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!current) return null;

  async function saveDraft(e: FormEvent) {
    e.preventDefault();
    if (!current) return;
    setSaving(true);
    setError(null);
    const { error: insErr } = await requireSupabase().from('searches').insert({
      workspace_id: current.id,
      business_id: businessId || businesses[0]?.id || null,
      goal_text: goal.trim(),
      mode,
      status: 'draft',
      is_saved: true,
    });
    if (insErr) setError(insErr.message);
    else {
      setGoal('');
      await load();
    }
    setSaving(false);
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Searches</h1>
        <p className="mt-1 text-sm text-mist-300">
          Write who you are looking for in plain words. You can save goals now;
          running them against live sources switches on in S1 (free sources
          first: Hacker News, GitHub, Dev.to, Stack Exchange, Bluesky).
        </p>
      </header>

      <Card>
        <h2 className="mb-3 font-semibold">Save a search goal</h2>
        <form onSubmit={saveDraft} className="space-y-4">
          <ErrorNote message={error} />
          <Field
            label="Who are you looking for?"
            hint="Example: HR managers at Nigerian startups asking for staff-wellbeing tools."
          >
            <textarea
              required
              rows={2}
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="Describe the target in plain words…"
              maxLength={500}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Mode">
              <select value={mode} onChange={(e) => setMode(e.target.value as SearchMode)}>
                {SEARCH_MODES.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </Field>
            <Field label="Business">
              <select value={businessId} onChange={(e) => setBusinessId(e.target.value)}>
                <option value="">{businesses[0] ? `${businesses[0].name} (default)` : 'No business yet'}</option>
                {businesses.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </Field>
          </div>
          <Button type="submit" disabled={saving || !goal.trim()}>
            {saving ? 'Saving…' : 'Save search goal'}
          </Button>
        </form>
      </Card>

      {loading ? (
        <Spinner label="Loading searches…" />
      ) : searches.length === 0 ? (
        <EmptyState
          title="No saved searches yet"
          body="Save your first goal above. When S1 discovery lands, saved searches will run and surface only new, evidence-backed leads."
        />
      ) : (
        <ul className="space-y-3">
          {searches.map((s) => (
            <li key={s.id}>
              <Card className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-medium">{s.goal_text}</p>
                  <span className="rounded-full bg-navy-700 px-2 py-0.5 text-xs capitalize">
                    {s.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-mist-400">
                  {SEARCH_MODES.find((m) => m.value === s.mode)?.label ?? s.mode}
                  {' · saved '}
                  {new Date(s.created_at).toLocaleDateString()}
                  {s.last_run_at
                    ? ` · last run ${new Date(s.last_run_at).toLocaleDateString()}`
                    : ' · not run yet'}
                </p>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
