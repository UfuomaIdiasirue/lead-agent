import { Link } from 'react-router-dom';
import { AppliedList } from '../components/Applied';
import { Card, NoWorkspace } from '../components/ui';
import { useWorkspace } from '../context/WorkspaceContext';
import { useApplications } from '../lib/useApplications';
import { APPLIED_NOT_ON_MESSAGE } from '../lib/applications';

/** Grants, jobs and investors applied for, in one place. */
export default function AppliedPage() {
  const { current } = useWorkspace();
  const apps = useApplications(current?.id ?? null);
  if (!current) return <NoWorkspace />;
  return (
    <div className="space-y-6">
      <header>
        <h1>Applied</h1>
        <p className="mt-1 text-sm text-mist-300">
          Every grant, job and investor you applied for from <Link className="font-semibold text-teal-glow hover:underline" to="/grants">Grants</Link>, <Link className="font-semibold text-teal-glow hover:underline" to="/jobs">Job Finder</Link>, <Link className="font-semibold text-teal-glow hover:underline" to="/opportunities">Investors and more</Link> and <Link className="font-semibold text-teal-glow hover:underline" to="/leads">Leads</Link>.
        </p>
      </header>
      {apps.state === 'loading' ? <p className="text-sm text-mist-300" role="status">Loading…</p> : null}
      {/* Only shown when the list really is not switched on — an empty list is just empty. */}
      {apps.state === 'off' ? <Card><p className="text-sm">{APPLIED_NOT_ON_MESSAGE}</p></Card> : null}
      <AppliedList apps={apps} />
    </div>
  );
}
