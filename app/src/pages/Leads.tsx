import { useEffect, useState } from 'react';
import { EmptyState, ErrorNote, Spinner } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { requireSupabase } from '../lib/supabase';
import { LEAD_STAGES, type Lead } from '../lib/types';

export default function LeadsPage() {
  const { current } = useWorkspace();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    setLoading(true);
    requireSupabase()
      .from('leads')
      .select('*')
      .eq('workspace_id', current.id)
      .is('deleted_at', null)
      .order('score', { ascending: false, nullsFirst: false })
      .then(({ data, error: qErr }) => {
        if (cancelled) return;
        if (qErr) setError(qErr.message);
        else setLeads((data ?? []) as Lead[]);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [current]);

  if (!current) return null;

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-2xl font-bold">Leads board</h1>
        <p className="mt-1 text-sm text-mist-300">
          Every lead must carry quoted evidence, a source link and a date —
          no evidence, no lead. Discovery arrives in S1; the board is real and
          will fill from your searches.
        </p>
      </header>
      <ErrorNote message={error} />
      {loading ? (
        <Spinner label="Loading leads…" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {LEAD_STAGES.map((stage) => {
            const inStage = leads.filter((l) => l.stage === stage.value);
            return (
              <section key={stage.value} className="rounded-2xl border border-navy-700 bg-navy-900/50 p-3">
                <h2 className="mb-3 flex items-center justify-between px-1 text-sm font-semibold uppercase tracking-wide text-mist-300">
                  {stage.label}
                  <span className="rounded-full bg-navy-700 px-2 py-0.5 text-xs">{inStage.length}</span>
                </h2>
                {inStage.length === 0 ? (
                  <EmptyState title="Empty" body="Leads in this stage will appear here." />
                ) : (
                  <ul className="space-y-2">
                    {inStage.map((lead) => (
                      <li key={lead.id} className="rounded-xl border border-navy-700 bg-navy-900 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-medium">{lead.name}</p>
                          {lead.score !== null ? (
                            <span className="rounded-full bg-teal-950 px-2 py-0.5 text-xs font-semibold text-teal-glow">
                              {lead.score}/100
                            </span>
                          ) : null}
                        </div>
                        <p className="mt-1 text-xs capitalize text-mist-400">
                          {[lead.kind, lead.classification?.replaceAll('_', ' '), lead.country]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        {lead.website_url ? (
                          <a
                            href={lead.website_url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 block truncate text-xs text-teal-glow hover:underline"
                          >
                            {lead.website_url}
                          </a>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
