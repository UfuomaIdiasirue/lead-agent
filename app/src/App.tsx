import { Suspense, lazy, useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AppShell from './components/AppShell';
import { Spinner } from './components/ui';
import { useAuth } from './context/AuthContext';
import { useWorkspace } from './context/WorkspaceContext';
import { isSupabaseConfigured } from './lib/supabase';
import { LoginPage, SetupNeededPage, SignupPage } from './pages/AuthPages';
const DashboardPage = lazy(() => import('./pages/Dashboard'));
const LeadsPage = lazy(() => import('./pages/Leads'));
import { OnboardingBusinessPage, OnboardingWorkspacePage } from './pages/Onboarding';
const SearchesPage = lazy(() => import('./pages/Searches'));
const GrantsPage = lazy(() => import('./pages/Grants'));
const OpportunitiesPage = lazy(() => import('./pages/Opportunities'));
const OutreachPage = lazy(() => import('./pages/Outreach'));
const AnalyserPage = lazy(() => import('./pages/Analyser'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const GrowthPage = lazy(() => import('./pages/Growth'));
const PipelinePage = lazy(() => import('./pages/Pipeline'));
const PricingPage = lazy(() => import('./pages/Pricing'));
const IntegrationsPage = lazy(() => import('./pages/Integrations'));
const RevenuePage = lazy(() => import('./pages/Revenue'));
const SpecPage = lazy(() => import('./pages/Spec'));
const CopilotPage = lazy(() => import('./pages/Copilot'));
const BestieConnectPage = lazy(() => import('./pages/BestieConnect'));
const ToolsPage = lazy(() => import('./pages/Tools'));
const SocialPage = lazy(() => import('./pages/Social'));
const NewsPage = lazy(() => import('./pages/News'));
const ExtrasPage = lazy(() => import('./pages/Extras'));
const SellPage = lazy(() => import('./pages/Sell'));
const TrendsPage = lazy(() => import('./pages/Trends').then(m=>({default:m.TrendsPage})));
const CreditsPage = lazy(() => import('./pages/Trends').then(m=>({default:m.CreditsPage})));
const SprintPage = lazy(() => import('./pages/Sprint'));
const JobsPage = lazy(() => import('./pages/Jobs'));
const PredictionsPage = lazy(() => import('./pages/Predictions'));

/** Skeleton while a lazy route chunk loads (fast first paint). */
function PageSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-label="Loading page">
      <div className="h-8 w-56 animate-pulse rounded-lg bg-navy-800" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl bg-navy-800" />
        ))}
      </div>
      <div className="h-48 animate-pulse rounded-2xl bg-navy-800" />
    </div>
  );
}

/** Requires a signed-in user; sends everyone else to /login. */
function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner label="Checking your session…" />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

/** Requires at least one workspace; new users go to onboarding. */
function RequireWorkspace({ children }: { children: ReactNode }) {
  const { workspaces, loading } = useWorkspace();
  if (loading) return <Spinner label="Loading your previous workspaces…" />;
  if (workspaces.length === 0) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
}

const TITLES: Record<string, string> = {
  '/': 'Dashboard', '/leads': 'Leads', '/searches': 'Searches', '/grants': 'Grant Radar',
  '/opportunities': 'Opportunity Radar', '/outreach': 'Outreach drafts', '/analyser': 'Website analyser',
  '/growth': 'Growth', '/revenue': 'Revenue', '/integrations': 'Integrations', '/pipeline': 'Sales pipeline', '/copilot': 'Lead Agent AI', '/bestieconnect': 'BestieConnect integration', '/pricing': 'Pricing and early access', '/tools': 'Tools', '/social': 'Social media calendar', '/news': 'News for your workspace', '/extras': 'Setup and extras', '/sell': 'Sell', '/trending': 'Trending tracker', '/credits': 'Free credits finder', '/sprint': '7-Day Customer Sprint', '/jobs': 'Job Finder', '/predictions': 'Predictions', '/spec': 'Feature ideas from competitors', '/settings': 'Settings', '/login': 'Log in', '/signup': 'Create your account',
  '/onboarding': 'Your workspaces', '/onboarding/business': 'Add your business',
};
export default function App() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = `${TITLES[pathname] ?? 'Lead Agent'} · Lead Agent`;
  }, [pathname]);
  if (!isSupabaseConfigured) return <SetupNeededPage />;

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route
        path="/onboarding"
        element={
          <RequireAuth>
            <OnboardingWorkspacePage />
          </RequireAuth>
        }
      />
      <Route
        path="/onboarding/business"
        element={
          <RequireAuth>
            <RequireWorkspace>
              <OnboardingBusinessPage />
            </RequireWorkspace>
          </RequireAuth>
        }
      />
      <Route
        element={
          <RequireAuth>
            <RequireWorkspace>
              <AppShell />
            </RequireWorkspace>
          </RequireAuth>
        }
      >
        <Route index element={<Suspense fallback={<PageSkeleton />}><DashboardPage /></Suspense>} />
        <Route path="/leads" element={<Suspense fallback={<PageSkeleton />}><LeadsPage /></Suspense>} />
        <Route path="/searches" element={<Suspense fallback={<PageSkeleton />}><SearchesPage /></Suspense>} />
        <Route path="/grants" element={<Suspense fallback={<PageSkeleton />}><GrantsPage /></Suspense>} />
        <Route path="/opportunities" element={<Suspense fallback={<PageSkeleton />}><OpportunitiesPage /></Suspense>} />
        <Route path="/outreach" element={<Suspense fallback={<PageSkeleton />}><OutreachPage /></Suspense>} />
        <Route path="/analyser" element={<Suspense fallback={<PageSkeleton />}><AnalyserPage /></Suspense>} />
        <Route path="/growth" element={<Suspense fallback={<PageSkeleton />}><GrowthPage /></Suspense>} />
        <Route path="/pipeline" element={<Suspense fallback={<PageSkeleton />}><PipelinePage /></Suspense>} />
        <Route path="/revenue" element={<Suspense fallback={<PageSkeleton />}><RevenuePage /></Suspense>} />
        <Route path="/integrations" element={<Suspense fallback={<PageSkeleton />}><IntegrationsPage /></Suspense>} />
        <Route path="/copilot" element={<Suspense fallback={<PageSkeleton />}><CopilotPage /></Suspense>} />
        <Route path="/spec" element={<Suspense fallback={<PageSkeleton />}><SpecPage /></Suspense>} />
        <Route path="/bestieconnect" element={<Suspense fallback={<PageSkeleton />}><BestieConnectPage /></Suspense>} />
        <Route path="/social" element={<Suspense fallback={<PageSkeleton />}><SocialPage /></Suspense>} />
        <Route path="/news" element={<Suspense fallback={<PageSkeleton />}><NewsPage /></Suspense>} />
        <Route path="/extras" element={<Suspense fallback={<PageSkeleton />}><ExtrasPage /></Suspense>} />
        <Route path="/sell" element={<Suspense fallback={<PageSkeleton />}><SellPage /></Suspense>} />
        <Route path="/trending" element={<Suspense fallback={<PageSkeleton />}><TrendsPage /></Suspense>} />
        <Route path="/credits" element={<Suspense fallback={<PageSkeleton />}><CreditsPage /></Suspense>} />
        <Route path="/sprint" element={<Suspense fallback={<PageSkeleton />}><SprintPage /></Suspense>} />
        <Route path="/jobs" element={<Suspense fallback={<PageSkeleton />}><JobsPage /></Suspense>} />
        <Route path="/predictions" element={<Suspense fallback={<PageSkeleton />}><PredictionsPage /></Suspense>} />
        <Route path="/tools" element={<Suspense fallback={<PageSkeleton />}><ToolsPage /></Suspense>} />
        <Route path="/pricing" element={<Suspense fallback={<PageSkeleton />}><PricingPage /></Suspense>} />
        <Route path="/settings" element={<Suspense fallback={<PageSkeleton />}><SettingsPage /></Suspense>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
