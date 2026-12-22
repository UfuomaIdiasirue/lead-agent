import { useEffect, useState } from 'react';
import { errorMessage } from '../lib/errors';
import { Link } from 'react-router-dom';
import { Card, EmptyState, ErrorNote } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { requireSupabase } from '../lib/supabase';

interface Counts {
  leads: number;
  searches: number;
  members: number;
}

export default function DashboardPage() {
  const { current, businesses, error } = useWorkspace();
  const [counts, setCounts] = useState<Counts | null>(null);
  const [countError, setCountError] = useState<string | null>(null);

  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    const db = requireSupabase();
    const count = (table: string) =>
      db.from(table).select('id', { count: 'exact', head: true }).eq('workspace_id', current.id);
    Promise.all([count('leads'), count('searches'), count('workspace_members')])
      .then(([leads, searches, members]) => {
        if (cancelled) return;
        const firstError = leads.error ?? searches.error ?? members.error;
        if (firstError) setCountError(firstError.message);
        else {
          setCounts({
            leads: leads.count ?? 0,
            searches: searches.count ?? 0,
            members: members.count ?? 0,
          });
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) setCountError(errorMessage(e, 'Could not load counts.'));
      });
    return () => {
      cancelled = true;
    };
  }, [current]);

  if (!current) return null;

  const stats = [
    { label: 'Businesses', value: businesses.length, to: '/settings' },
    { label: 'Searches', value: counts?.searches, to: '/searches' },
    { label: 'Leads', value: counts?.leads, to: '/leads' },
    { label: 'Team members', value: counts?.members, to: '/settings' },
  ];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">{current.name}</h1>
        <p className="mt-1 text-sm text-mist-300">
          Describe a target in plain words; Lead Agent searches public sources and
          returns leads with quoted evidence, source links and dates.
        </p>
      </header>

      <ErrorNote message={error ?? countError} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <Link key={s.label} to={s.to}>
            <Card className="transition hover:border-teal-glow">
              <p className="text-3xl font-bold">{s.value ?? '–'}</p>
              <p className="mt-1 text-sm text-mist-400">{s.label}</p>
            </Card>
          </Link>
        ))}
      </div>

      {businesses.length === 0 ? (
        <Card>
          <h2 className="mb-2 font-semibold">Next step: add your business</h2>
          <p className="mb-3 text-sm text-mist-300">
            Discovery needs to know what you offer and who it is for. Add the
            business profile and ideal customer profile (ICP) for this workspace.
          </p>
          <Link
            to="/onboarding/business"
            className="inline-block rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-navy-950 hover:bg-teal-glow"
          >
            Add business
          </Link>
        </Card>
      ) : (
        <Card>
          <h2 className="mb-3 font-semibold">Your businesses</h2>
          <ul className="space-y-3">
            {businesses.map((b) => (
              <li key={b.id} className="rounded-xl border border-navy-700 p-3">
                <p className="font-medium">{b.name}</p>
                {b.description ? <p className="text-sm text-mist-300">{b.description}</p> : null}
                {b.keywords.length > 0 ? (
                  <p className="mt-1 text-xs text-mist-400">{b.keywords.join(' · ')}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <h2 className="mb-2 font-semibold">What happens next</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-mist-300">
          <li><strong className="text-mist-100">S1 — first real discovery (live):</strong> run a search in plain words; it checks free public sources (Hacker News, GitHub, Dev.to, Stack Overflow, Bluesky, Remote OK) and fills the leads board with evidence-backed results.</li>
          <li><strong className="text-mist-100">S2 — website onboarding:</strong> paste a website, get a drafted ICP to edit.</li>
          <li><strong className="text-mist-100">S3 — Grant Radar:</strong> curated, deadline-checked grant matches for this workspace.</li>
        </ol>
        {counts?.leads === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="No leads yet — and that's honest"
              body="Run a search to fill this board with real, evidence-backed leads. Nothing here is sample or invented data."
            />
          </div>
        ) : null}
      </Card>
    </div>
  );
}
