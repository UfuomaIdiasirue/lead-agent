import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { errorMessage } from '../lib/errors';
import { Link } from 'react-router-dom';
import { Button, Card, EmptyState, ErrorNote, Field, Spinner } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { SOURCES, planQueries, type SearchPlan, type SourceKey } from '../lib/discovery';
import { runDiscovery, type RunSummary } from '../lib/runDiscovery';
import { requireSupabase } from '../lib/supabase';
import { SEARCH_MODES, type Search, type SearchMode } from '../lib/types';

export default function SearchesPage() {
  const { current, businesses } = useWorkspace();
  const [searches, setSearches] = useState<Search[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [goal, setGoal] = useState('');
  const [mode, setMode] = useState<SearchMode>('users');
  const [geography, setGeography] = useState('');
  const [businessId, setBusinessId] = useState<string>('');
  const [selectedSources, setSelectedSources] = useState<SourceKey[]>(SOURCES.map((s) => s.key));
  const [editedQueries, setEditedQueries] = useState<string | null>(null);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [summary, setSummary] = useState<RunSummary | null>(null);
  const [progress, setProgress] = useState<string[]>([]);

  const business = businesses.find((b) => b.id === businessId) ?? businesses[0] ?? null;

  const plan: SearchPlan | null = useMemo(() => {
    if (!goal.trim()) return null;
    const base = planQueries({
      goal, mode, geography,
      businessKeywords: business?.keywords ?? [],
      sources: selectedSources,
    });
    if (editedQueries !== null) {
      base.queries = editedQueries.split('\n').map((q) => q.trim()).filter(Boolean).slice(0, 6);
    }
    return base;
  }, [goal, mode, geography, business, selectedSources, editedQueries]);

  const load = useCallback(async () => {
    if (!current) return;
    setLoading(true);
    const { data, error: qErr } = await requireSupabase()
      .from('searches').select('*')
      .eq('workspace_id', current.id)
      .order('created_at', { ascending: false });
    if (qErr) setError(qErr.message);
    else setSearches((data ?? []) as Search[]);
    setLoading(false);
  }, [current]);

  useEffect(() => { void load(); }, [load]);
  if (!current) return null;

  async function execute(search: Search, runPlan: SearchPlan) {
    if (!current) return;
    setRunningId(search.id);
    setError(null);
    setSummary(null);
    setProgress(['Starting discovery…']);
    try {
      const result = await runDiscovery({
        workspaceId: current.id,
        businessId: search.business_id,
        searchId: search.id,
        mode: search.mode,
        plan: runPlan,
        onProgress: (step) => setProgress((prev) => [...prev, step]),
      });
      setSummary(result);
    } catch (e) {
      setError(errorMessage(e, 'Discovery run failed.'));
    } finally {
      setRunningId(null);
      await load();
    }
  }

  async function saveAndRun(e: FormEvent) {
    e.preventDefault();
    if (!current || !plan || plan.queries.length === 0 || selectedSources.length === 0) return;
    setError(null);
    setProgress(['Saving search…']);
    const { data, error: insErr } = await requireSupabase()
      .from('searches')
      .insert({
        workspace_id: current.id,
        business_id: business?.id ?? null,
        goal_text: goal.trim(),
        mode,
        status: 'draft',
        is_saved: true,
        plan: plan as unknown as Record<string, unknown>,
      })
      .select('*')
      .single();
    if (insErr || !data) {
      setError(`Could not save search: ${insErr?.message ?? 'unknown error'}`);
      setProgress([]);
      return;
    }
    await execute(data as Search, plan);
  }

  async function rerun(search: Search) {
    const saved = search.plan as unknown as SearchPlan;
    const runPlan: SearchPlan =
      saved && Array.isArray(saved.queries) && saved.queries.length
        ? saved
        : planQueries({ goal: search.goal_text, mode: search.mode, businessKeywords: business?.keywords ?? [] });
    await execute(search, runPlan);
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Searches</h1>
        <p className="mt-1 text-sm text-mist-300">
          Describe who you are looking for in plain words. Lead Agent builds a
          query plan you can edit, runs it against free public sources, and
          saves only leads with quoted evidence, a source link and a date.
          Nothing is sent to anyone.
        </p>
      </header>

      {summary ? (
        <Card className="border-teal-800">
          <h2 className="font-semibold text-teal-glow">
            Run {summary.status}: {summary.newLeads} new lead{summary.newLeads === 1 ? '' : 's'}
            {summary.updatedLeads ? `, ${summary.updatedLeads} already known (merged)` : ''}
          </h2>
          <p className="mt-1 text-sm text-mist-300">
            Checked {summary.found} public posts, kept {summary.kept} that match your goal.
            {summary.saveErrors > 0
              ? ` ${summary.saveErrors} save error(s) — first: ${summary.firstSaveError}`
              : ''}
            {summary.kept === 0
              ? ' No matches this time — next action: make the goal sharper (audience + problem + place), check business keywords, or turn more sources on.'
              : ' See them on the leads board, best score first.'}
            {summary.weakLeads > 0
              ? ` ${summary.weakLeads} are weak matches (labelled in their evidence) — strong matches were scarce.`
              : ''}
            {summary.newLeads === 0 && summary.kept > 0 && summary.saveErrors > 0
              ? ' Leads were found but could not be saved — see the save error above; this is a database permission issue, not an empty market.'
              : ''}
          </p>
          <ul className="mt-2 space-y-1 text-xs text-mist-400">
            {Object.entries(summary.perSource).map(([key, s]) => (
              <li key={key}>
                {SOURCES.find((x) => x.key === key)?.label ?? key}: {s.found} found
                {s.error ? ` — failed (${s.error}); other sources still ran` : ''}
              </li>
            ))}
          </ul>
          <Link to="/leads" className="mt-3 inline-block text-sm font-semibold text-teal-glow hover:underline">
            Open leads board →
          </Link>
        </Card>
      ) : null}

      <Card>
        <h2 className="mb-3 font-semibold">New search</h2>
        <form onSubmit={saveAndRun} className="space-y-4">
          <ErrorNote message={error} />
          <Field
            label="Who are you looking for?"
            hint="Example: developers asking for MCP agent security tools. Or: HR managers asking for staff-wellbeing tools."
          >
            <textarea
              required rows={2} value={goal} maxLength={500}
              onChange={(e) => { setGoal(e.target.value); setEditedQueries(null); }}
              placeholder="Describe the target in plain words…"
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Mode">
              <select value={mode} onChange={(e) => setMode(e.target.value as SearchMode)}>
                {SEARCH_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </Field>
            <Field label="Geography (optional)">
              <input value={geography} onChange={(e) => setGeography(e.target.value)} placeholder="e.g. Nigeria" />
            </Field>
            <Field label="Business">
              <select value={businessId} onChange={(e) => setBusinessId(e.target.value)}>
                <option value="">{businesses[0] ? `${businesses[0].name} (default)` : 'No business yet'}</option>
                {businesses.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
            </Field>
          </div>

          <fieldset>
            <legend className="text-sm font-medium">Free public sources</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {SOURCES.map((s) => (
                <label key={s.key} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1 w-auto"
                    checked={selectedSources.includes(s.key)}
                    onChange={(e) =>
                      setSelectedSources((prev) =>
                        e.target.checked ? [...prev, s.key] : prev.filter((k) => k !== s.key),
                      )}
                  />
                  <span>{s.label} <span className="text-mist-400">— {s.note}</span></span>
                </label>
              ))}
            </div>
          </fieldset>

          {plan && plan.warnings.length > 0 ? (
            <div className="rounded-lg border border-amber-900 bg-amber-950/40 px-3 py-2 text-sm text-amber-200" role="alert">
              {plan.warnings.map((w, i) => <p key={i}>{w}</p>)}
              {plan.tooVague ? (
                <p className="mt-1">
                  Tip: add a business with keywords in{' '}
                  <Link to="/settings" className="font-semibold underline">Settings</Link>{' '}
                  (or use “Draft from website”), then run again — discovery will use those keywords.
                </p>
              ) : null}
            </div>
          ) : null}
          {plan && !plan.tooVague ? (
            <Field
              label="Query plan (edit before running)"
              hint={`Keywords: ${plan.keywords.join(', ') || 'none extracted'}. One query per line, max 6.`}
            >
              <textarea
                rows={plan.queries.length}
                value={editedQueries ?? plan.queries.join('\n')}
                onChange={(e) => setEditedQueries(e.target.value)}
              />
            </Field>
          ) : null}

          <Button type="submit" disabled={runningId !== null || !goal.trim() || selectedSources.length === 0 || (plan?.tooVague ?? false)}>
            {runningId ? 'Running discovery…' : 'Run discovery now'}
          </Button>
          {progress.length > 0 ? (
            <div className="rounded-lg border border-navy-700 bg-navy-950/40 p-3" aria-live="polite">
              <p className="text-xs font-semibold text-teal-glow">
                {runningId ? 'Discovery progress' : 'Last run'}
              </p>
              <ul className="mt-1 space-y-0.5 text-xs text-mist-300">
                {progress.map((step, i) => <li key={i}>• {step}</li>)}
              </ul>
            </div>
          ) : null}
        </form>
      </Card>

      {loading ? (
        <Spinner label="Loading searches…" />
      ) : searches.length === 0 ? (
        <EmptyState
          title="No searches yet"
          body="Run your first search above. Re-running a saved search merges new evidence into existing leads instead of duplicating them."
        />
      ) : (
        <ul className="space-y-3">
          {searches.map((s) => (
            <li key={s.id}>
              <Card className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-medium">{s.goal_text}</p>
                  <span className="rounded-full bg-navy-700 px-2 py-0.5 text-xs capitalize">{s.status}</span>
                </div>
                <p className="mt-1 text-xs text-mist-400">
                  {SEARCH_MODES.find((m) => m.value === s.mode)?.label ?? s.mode}
                  {s.last_run_at
                    ? ` · last run ${new Date(s.last_run_at).toLocaleString()}`
                    : ' · not run yet'}
                </p>
                <Button
                  variant="ghost" className="mt-3"
                  disabled={runningId !== null}
                  onClick={() => void rerun(s)}
                >
                  {runningId === s.id ? 'Running…' : 'Run again'}
                </Button>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
