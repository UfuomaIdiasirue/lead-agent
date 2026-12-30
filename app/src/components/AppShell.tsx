import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { CreateWorkspaceForm } from './forms';
import { Button, Card, Logo } from './ui';
import { cleanInline } from '../lib/markdown';
import PageErrorBoundary from './PageErrorBoundary';

export const PUBLIC_HOMEPAGE_URL = 'https://ufuomaidiasirue.github.io/lead-agent/';
const MAIN_NAV = [
  { to: '/', label: 'Homepage', end: true },
  { to: '/guide', label: 'How it works', end: false },
  { to: '/searches', label: 'Find customers', end: false },
  { to: '/leads', label: 'Leads', end: false },
  { to: '/pipeline', label: 'Sales pipeline', end: false },
  { to: '/jobs', label: 'Job Finder', end: false },
  { to: '/applied', label: 'Applied', end: false },
  { to: '/sell', label: 'Sell + pitch deck', end: false },
];
const MORE_GROUPS: { heading: string; items: { to: string; label: string; end: boolean }[] }[] = [
  { heading: 'Money', items: [
    { to: '/grants', label: 'Grants', end: false },
    { to: '/opportunities', label: 'Investors and more', end: false },
    { to: '/revenue', label: 'Revenue', end: false },
    { to: '/growth', label: 'Growth targets', end: false },
    { to: '/credits', label: 'Free credits', end: false },
    { to: '/sprint', label: '7-Day Customer Sprint', end: false },
  ]},
  { heading: 'Reach out', items: [
    { to: '/outreach', label: 'Messages to approve', end: false },
    { to: '/social', label: 'Social calendar', end: false },
    { to: '/adverts', label: 'Adverts Board', end: false },
    { to: '/news', label: 'News', end: false },
    { to: '/predictions', label: 'Predictions', end: false },
    { to: '/trending', label: 'Trending', end: false },
    { to: '/tools', label: 'Tools', end: false },
  ]},
  { heading: 'Improve and setup', items: [
    { to: '/analyser', label: 'Website check', end: false },
    { to: '/spec', label: 'Feature ideas', end: false },
    { to: '/copilot', label: 'Ask Lead Agent AI', end: false },
    { to: '/integrations', label: 'Connected accounts', end: false },
    { to: '/bestieconnect', label: 'BestieConnect', end: false },
    { to: '/pricing', label: 'Pricing', end: false },
    { to: '/extras', label: 'Setup and extras', end: false },
    { to: '/settings', label: 'Settings', end: false },
  ]},
];
function NavItem({item}:{item:{to:string;label:string;end:boolean}}) {
  return <NavLink to={item.to} end={item.end} className={({isActive,isPending})=>`flex min-h-11 ${isPending?'opacity-60':''}  items-center rounded-xl px-3 py-2 text-[15px] font-medium transition ${isActive?'bg-teal-500/12 font-semibold text-teal-glow shadow-[inset_3px_0_0_#2dd4bf]':'text-mist-300 hover:bg-navy-800/70 hover:text-mist-100'}`}>{({isPending})=>(<>{item.label}{isPending?' …':''}</>)}</NavLink>;
}

export default function AppShell() {
  const { user, signOut } = useAuth();
  const { workspaces, allWorkspaces, current, currentRole, selectWorkspace, refresh, addWorkspace, error: wsError } = useWorkspace();
  const [showNewWorkspace, setShowNewWorkspace] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(()=>{ setMenuOpen(false); },[pathname]);
  const navigate = useNavigate();

  async function handleSignOut() {
    await signOut();
    navigate('/login');
  }

  return (
    <div className="min-h-screen lg:flex">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-teal-500 focus:px-4 focus:py-2 focus:font-semibold focus:text-navy-950">Skip to main content</a>
      {menuOpen ? <button type="button" aria-label="Close menu" className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={()=>setMenuOpen(false)} /> : null}
      <aside aria-label="Sidebar" className={`fixed inset-y-0 left-0 z-40 flex w-[min(20rem,88vw)] flex-col overflow-y-auto border-r border-navy-700 bg-[#081a29]/95 backdrop-blur transition-transform lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-[17rem] lg:shrink-0 lg:translate-x-0 ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between px-4 py-4">
          <Link to="/" aria-label="Lead Agent Homepage (inside the app)" title="Homepage (inside the app)" className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-glow" onClick={()=>setMenuOpen(false)}><Logo /></Link>
          <button type="button" className="min-h-11 rounded-lg border border-navy-600 px-3 text-sm lg:hidden" aria-label="Close menu" onClick={()=>setMenuOpen(false)}>Close</button>
        </div>

        <div className="px-4 pb-3">
          {wsError ? <p className="mb-2 rounded-lg border border-red-900 bg-red-950/40 px-2 py-1 text-xs text-red-200" role="alert">{cleanInline(wsError)}</p> : null}
          <label htmlFor="workspace-switcher">Workspace</label>
          <select
            id="workspace-switcher"
            value={current?.id ?? ''}
            onChange={(e) => selectWorkspace(e.target.value)}
          >
            {allWorkspaces.map((w) => { const dup=allWorkspaces.filter(x=>x.name===w.name).length>1; return <option key={w.id} value={w.id}>{cleanInline(w.name)}{dup?` (${allWorkspaces.filter(x=>x.name===w.name).indexOf(w)+1} of ${allWorkspaces.filter(x=>x.name===w.name).length})`:''}</option>; })}
          </select>
          <p className="mt-1 text-xs capitalize text-mist-400">
            {currentRole ? `Your role: ${currentRole}` : ''}
            {allWorkspaces.length > 1 ? ` · ${allWorkspaces.length} workspaces` : ''}
          </p>
          <Link to="/settings#delete-workspace" onClick={() => setMenuOpen(false)}
            className="mt-3 flex min-h-11 w-full items-center justify-center rounded-xl bg-red-600 px-3 py-2 text-center text-sm font-bold text-white hover:bg-red-500">
            Delete a workspace
          </Link>
          <button
            type="button"
            className="mt-2 min-h-11 w-full rounded-xl border border-navy-600 px-2 py-2 text-sm font-semibold text-teal-glow hover:bg-navy-800" aria-expanded={showNewWorkspace}
            onClick={() => setShowNewWorkspace((v) => !v)}
          >
            + New workspace
          </button>
          {showNewWorkspace ? (
            <Card className="mt-3 p-4">
              <CreateWorkspaceForm
                existingWorkspaces={workspaces}
                onUseExisting={(ws) => {
                  setShowNewWorkspace(false);
                  selectWorkspace(ws.id);
                  navigate('/');
                }}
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

        <nav className="flex flex-col gap-1 px-3 pb-4" aria-label="Main">
          <p className="px-3.5 pb-1.5 pt-1 text-[11px] font-bold uppercase tracking-[0.16em] text-mist-400/80">Main</p>
          {MAIN_NAV.map(item => <NavItem key={item.to} item={item} />)}
          <a href={PUBLIC_HOMEPAGE_URL} target="_blank" rel="noreferrer" onClick={()=>setMenuOpen(false)}
            aria-label="Public homepage (opens the public Lead Agent website in a new tab)"
            title="Public homepage — the public website, opens in a new tab"
            className="flex min-h-11 items-center justify-between gap-2 rounded-xl px-3 py-2 text-[15px] font-medium text-mist-300 transition hover:bg-navy-800/70 hover:text-mist-100">
            <span>Public homepage</span><span aria-hidden="true" className="text-xs text-mist-400">website ↗</span>
          </a>
          <p className="px-3 pb-1 text-xs text-mist-400">Homepage = inside this app. Public homepage = the public website anybody can see.</p>
          <details className="mt-3 rounded-xl border border-navy-700/60 px-1 py-1" open={MORE_GROUPS.some(g=>g.items.some(i=>pathname.startsWith(i.to)))}>
            <summary className="cursor-pointer rounded-lg px-3 py-2 text-sm font-semibold text-mist-200">More tools</summary>
            {MORE_GROUPS.map(group => (
              <div key={group.heading} className="mt-2">
                <p className="px-3.5 pb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-mist-400/80">{group.heading}</p>
                {group.items.map(item => <NavItem key={item.to} item={item} />)}
              </div>
            ))}
          </details>
        </nav>

        <div className="mt-auto px-4 py-4">
          <p className="truncate text-xs text-mist-400">{user?.email}</p>
          <Button variant="ghost" className="mt-2 w-full" onClick={handleSignOut}>
            Log out
          </Button>
          <p className="mt-2 flex gap-4 text-xs">
            <a className="inline-flex min-h-11 items-center text-mist-400 underline" href={`${PUBLIC_HOMEPAGE_URL}privacy.html`} target="_blank" rel="noreferrer">Privacy</a>
            <a className="inline-flex min-h-11 items-center text-mist-400 underline" href={`${PUBLIC_HOMEPAGE_URL}terms.html`} target="_blank" rel="noreferrer">Terms</a>
          </p>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 border-b border-navy-700/60 bg-navy-950/90 px-4 py-2 backdrop-blur-md lg:hidden">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <button type="button" className="min-h-11 rounded-lg border border-navy-600 px-3 text-sm font-semibold" aria-expanded={menuOpen} aria-label="Open menu" onClick={()=>setMenuOpen(true)}>☰ Menu</button>
            <Link to="/" aria-label="Lead Agent Homepage (inside the app)" title="Homepage (inside the app)" className="rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-glow"><Logo /></Link>
            <span className="ml-auto hidden min-w-0 truncate text-sm text-mist-300 min-[640px]:block">{cleanInline(current?.name ?? '')}</span>
          </div>
          <nav aria-label="Homepage links" className="mt-2 flex flex-wrap gap-2">
            <NavLink to="/" end aria-label="Homepage (inside the app)"
              className={({isActive})=>`inline-flex min-h-11 items-center rounded-xl px-4 py-2 text-sm font-semibold ${isActive?'bg-teal-500/15 text-teal-glow':'border border-navy-600 text-mist-200'}`}>
              Homepage
            </NavLink>
            <a href={PUBLIC_HOMEPAGE_URL} target="_blank" rel="noreferrer"
              aria-label="Public homepage (opens the public Lead Agent website in a new tab)"
              title="Public homepage — the public website, opens in a new tab"
              className="inline-flex min-h-11 items-center rounded-xl border border-navy-600 px-4 py-2 text-sm font-semibold text-mist-200">
              Public homepage ↗
            </a>
            <Link to="/settings#delete-workspace"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-red-600 px-4 py-2 text-sm font-bold text-white hover:bg-red-500">
              Delete a workspace
            </Link>
          </nav>
        </header>
        <main id="main-content" className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-8">
          <PageErrorBoundary key={pathname} resetKey={pathname}><Outlet key={`${pathname}:${current?.id ?? "none"}`} /></PageErrorBoundary>
        </main>
      </div>
    </div>
  );
}
