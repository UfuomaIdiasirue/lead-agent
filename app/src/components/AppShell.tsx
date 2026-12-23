import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { CreateWorkspaceForm } from './forms';
import { Button, Card, Logo } from './ui';

const NAV = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/leads', label: 'Leads', end: false },
  { to: '/searches', label: 'Searches', end: false },
  { to: '/grants', label: 'Grant Radar', end: false },
  { to: '/opportunities', label: 'Opportunity Radar', end: false },
  { to: '/outreach', label: 'Outreach drafts', end: false },
  { to: '/analyser', label: 'Website analyser', end: false },
  { to: '/growth', label: 'Growth', end: false },
  { to: '/pipeline', label: 'Pipeline', end: false },
  { to: '/revenue', label: 'Revenue', end: false },
  { to: '/integrations', label: 'Integrations', end: false },
  { to: '/pricing', label: 'Pricing', end: false },
  { to: '/settings', label: 'Settings', end: false },
];

export default function AppShell() {
  const { user, signOut } = useAuth();
  const { workspaces, current, currentRole, selectWorkspace, refresh, addWorkspace, error: wsError } = useWorkspace();
  const [showNewWorkspace, setShowNewWorkspace] = useState(false);
  const navigate = useNavigate();

  async function handleSignOut() {
    await signOut();
    navigate('/login');
  }

  return (
    <div className="min-h-screen lg:flex">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-teal-500 focus:px-4 focus:py-2 focus:font-semibold focus:text-navy-950">Skip to main content</a>
      <aside className="border-b border-navy-700 bg-navy-900/60 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between px-4 py-4">
          <Logo />
        </div>

        <div className="px-4 pb-3">
          {wsError ? <p className="mb-2 rounded-lg border border-red-900 bg-red-950/40 px-2 py-1 text-xs text-red-200" role="alert">{wsError}</p> : null}
          <label htmlFor="workspace-switcher">Workspace</label>
          <select
            id="workspace-switcher"
            value={current?.id ?? ''}
            onChange={(e) => selectWorkspace(e.target.value)}
          >
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-xs capitalize text-mist-400">
              {currentRole ? `Your role: ${currentRole}` : ''}
            </span>
            <button
              type="button"
              className="min-h-8 rounded px-1 text-xs font-semibold text-teal-glow hover:underline" aria-expanded={showNewWorkspace}
              onClick={() => setShowNewWorkspace((v) => !v)}
            >
              + New workspace
            </button>
          </div>
          {showNewWorkspace ? (
            <Card className="mt-3 p-4">
              <CreateWorkspaceForm
                onCreated={async (ws) => {
                  setShowNewWorkspace(false);
                  addWorkspace(ws);
                  await refresh(ws.id);
                  navigate('/onboarding/business');
                }}
              />
            </Card>
          ) : null}
        </div>

        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-col lg:overflow-visible" aria-label="Main">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'bg-navy-700 text-mist-100'
                    : 'text-mist-300 hover:bg-navy-800 hover:text-mist-100'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto hidden px-4 py-4 lg:block">
          <p className="truncate text-xs text-mist-400">{user?.email}</p>
          <Button variant="ghost" className="mt-2 w-full" onClick={handleSignOut}>
            Log out
          </Button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="flex items-center justify-between border-b border-navy-700 px-4 py-3 lg:hidden">
          <span className="truncate text-sm text-mist-300">{user?.email}</span>
          <Button variant="ghost" onClick={handleSignOut}>Log out</Button>
        </header>
        <main id="main-content" className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
