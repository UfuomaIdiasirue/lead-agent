import { Suspense, lazy, useEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import AppShell from './components/AppShell';
import { Spinner } from './components/ui';
import { useAuth } from './context/AuthContext';
import { useWorkspace } from './context/WorkspaceContext';
import { isSupabaseConfigured } from './lib/supabase';
import { LoginPage, NotFoundPage, SetupNeededPage, SignupPage } from './pages/AuthPages';
import { PrivacyPage, TermsPage } from './pages/Legal';
/** Lazy page load with one retry: after a new deploy an old tab can ask
 *  for a chunk that no longer exists — retry, then the error boundary
 *  shows a plain Reload message instead of a blank page. */
function lazyWithRetry<T extends { default: React.ComponentType }>(
  load: () => Promise<T>,
) {
  return lazy(() => load().catch(() =>
    new Promise<T>((resolve, reject) => {
      window.setTimeout(() => { load().then(resolve, (e) => {
        try { if (!sessionStorage.getItem('la-chunk-reload')) { sessionStorage.setItem('la-chunk-reload','1'); window.location.reload(); return; } } catch {}
        reject(e);
      }); }, 500);
    })));
}

// Route loaders are named so main pages can preload on idle / hover,
// instead of making the user wait after the click.
const loadDashboard = () => import('./pages/Dashboard');
const loadLeads = () => import('./pages/Leads');
const DashboardPage = lazyWithRetry(loadDashboard);
const LeadsPage = lazyWithRetry(loadLeads);
import { OnboardingBusinessPage, OnboardingWorkspacePage } from './pages/Onboarding';
const loadSearches = () => import('./pages/Searches');
const loadAiData = () => import('./pages/AiData');
const loadOutreach = () => import('./pages/Outreach');
const loadAnalyser = () => import('./pages/Analyser');
const loadSettings = () => import('./pages/Settings');
const loadPipeline = () => import('./pages/Pipeline');
const loadGuide = () => import('./pages/Guide');
const SearchesPage = lazyWithRetry(loadSearches);
const AiDataPage = lazyWithRetry(loadAiData);
const loadGrants=()=>import('./pages/Grants'); const GrantsPage=lazyWithRetry(loadGrants);
const loadOpportunities=()=>import('./pages/Opportunities'); const OpportunitiesPage=lazyWithRetry(loadOpportunities);
const OutreachPage = lazyWithRetry(loadOutreach);
const AnalyserPage = lazyWithRetry(loadAnalyser);
const SettingsPage = lazyWithRetry(loadSettings);
const loadGrowth=()=>import('./pages/Growth'); const GrowthPage=lazyWithRetry(loadGrowth);
const PipelinePage = lazyWithRetry(loadPipeline);
const loadPricing=()=>import('./pages/Pricing'); const PricingPage=lazyWithRetry(loadPricing);
const loadIntegrations=()=>import('./pages/Integrations'); const IntegrationsPage=lazyWithRetry(loadIntegrations);
const loadRevenue=()=>import('./pages/Revenue'); const RevenuePage=lazyWithRetry(loadRevenue);
const loadSpec=()=>import('./pages/Spec'); const SpecPage=lazyWithRetry(loadSpec);
const loadCopilot=()=>import('./pages/Copilot'); const CopilotPage=lazyWithRetry(loadCopilot);
const loadBestie=()=>import('./pages/BestieConnect'); const BestieConnectPage=lazyWithRetry(loadBestie);
const loadTools=()=>import('./pages/Tools'); const ToolsPage=lazyWithRetry(loadTools);
const loadSocial=()=>import('./pages/Social'); const SocialPage=lazyWithRetry(loadSocial);
const loadNews=()=>import('./pages/News'); const NewsPage=lazyWithRetry(loadNews);
const loadExtras=()=>import('./pages/Extras'); const ExtrasPage=lazyWithRetry(loadExtras);
const loadSell=()=>import('./pages/Sell'); const SellPage=lazyWithRetry(loadSell);
const TrendsPage = lazyWithRetry(() => import('./pages/Trends').then(m=>({default:m.TrendsPage})));
const CreditsPage = lazyWithRetry(() => import('./pages/Trends').then(m=>({default:m.CreditsPage})));
const loadSprint=()=>import('./pages/Sprint'); const SprintPage=lazyWithRetry(loadSprint);
const loadJobs=()=>import('./pages/Jobs'); const JobsPage=lazyWithRetry(loadJobs);
const loadApplied=()=>import('./pages/Applied'); const AppliedPage=lazyWithRetry(loadApplied);
const loadPredictions=()=>import('./pages/Predictions'); const PredictionsPage=lazyWithRetry(loadPredictions);
const GuidePage = lazyWithRetry(loadGuide);
const loadAdverts = () => import('./pages/Adverts');
const loadSetupCentre = () => import('./pages/SetupCentre'); const SetupCentrePage = lazyWithRetry(loadSetupCentre);
const AdvertsPage = lazyWithRetry(loadAdverts);

const PRELOAD: Record<string, () => Promise<unknown>> = {
  '/': loadDashboard, '/leads': loadLeads, '/searches': loadSearches, '/ai-data': loadAiData,
  '/outreach': loadOutreach, '/analyser': loadAnalyser,
  '/settings': loadSettings, '/pipeline': loadPipeline, '/guide': loadGuide, '/adverts': loadAdverts,
  '/grants': loadGrants, '/opportunities': loadOpportunities, '/growth': loadGrowth,
  '/pricing': loadPricing, '/integrations': loadIntegrations, '/revenue': loadRevenue,
  '/spec': loadSpec, '/copilot': loadCopilot, '/bestieconnect': loadBestie,
  '/tools': loadTools, '/social': loadSocial, '/news': loadNews, '/extras': loadExtras,
  '/sell': loadSell, '/sprint': loadSprint, '/jobs': loadJobs, '/applied': loadApplied, '/predictions': loadPredictions, '/setup-centre': loadSetupCentre,
};
function preloadPath(path: string) {
  const load = PRELOAD[path];
  if (load) void load().catch(() => { /* the click itself will retry */ });
}

/** Skeleton while a lazy route chunk loads (fast first paint). */
function PageSkeleton() {
  return (
    <div className="space-y-4" role="status" aria-live="polite" aria-label="Loading page">
      <p className="text-sm font-semibold text-mist-300">Loading this page...</p>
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
  const { workspaces, loading, error, refresh } = useWorkspace();
  if (loading && workspaces.length === 0) return <Spinner label="Loading your previous workspaces…" />;
  if (error && workspaces.length === 0) {
    return (
      <div className="mx-auto max-w-md space-y-4 px-4 py-16" role="alert">
        <h1 className="text-xl font-bold">Your workspaces could not load</h1>
        <p className="text-sm text-mist-300">{error}</p>
        <p className="text-sm text-mist-300">Nothing was created or deleted. Try again.</p>
        <button type="button" onClick={() => void refresh()}
          className="min-h-11 rounded-lg bg-teal-500 px-4 py-2 font-semibold text-navy-950">
          Try again
        </button>
      </div>
    );
  }
  if (workspaces.length === 0) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
}

const TITLES: Record<string, string> = {
  '/': 'Home — find customers and follow up', '/leads': 'Leads — people and chances to follow up', '/searches': 'Searches', '/ai-data': 'AI data', '/grants': 'Grant Radar', '/applied': 'Applied',
  '/opportunities': 'Opportunity Radar', '/outreach': 'Outreach drafts', '/analyser': 'Website analyser',
  '/growth': 'Growth', '/revenue': 'Revenue', '/integrations': 'Integrations', '/pipeline': 'Sales pipeline', '/copilot': 'Lead Agent AI', '/bestieconnect': 'BestieConnect integration', '/pricing': 'Pricing and early access', '/tools': 'Tools', '/social': 'Social media calendar', '/news': 'News for your workspace', '/extras': 'Setup and extras', '/sell': 'Sell', '/trending': 'Trending tracker', '/credits': 'Free credits finder', '/sprint': '7-Day Customer Sprint', '/jobs': 'Job Finder', '/predictions': 'Predictions', '/spec': 'Feature ideas from competitors', '/settings': 'Settings', '/guide': 'How Lead Agent works', '/adverts': 'Adverts Board — post your advert free', '/login': 'Log in', '/signup': 'Create your account',
  '/onboarding': 'Your workspaces', '/onboarding/business': 'Add your business', '/setup-centre': 'Finish setup', '/privacy': 'Privacy Policy', '/terms': 'Terms and Conditions',
};
export default function App() {
  const { pathname } = useLocation();
  const { current } = useWorkspace();
  useEffect(() => {
    document.title = pathname === '/'
      ? 'Lead Agent — Home: find customers and follow up'
      : `${TITLES[pathname] ?? 'Lead Agent'} · Lead Agent`;
    window.scrollTo({ top: 0 });
  }, [pathname]);
  // Preload the main pages when the browser is idle, so taps feel instant.
  useEffect(() => {
    const paths = Object.keys(PRELOAD);
    const timers: number[] = [];
    const run = () => paths.forEach((p, i) => {
      timers.push(window.setTimeout(() => preloadPath(p), i * 250));
    });
    const ric = (window as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback;
    if (ric) ric(run); else timers.push(window.setTimeout(run, 1200));
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);
  // Hovering or tabbing to a main link preloads that page right away.
  const preloadFromEvent = (e: { target: EventTarget | null }) => {
    const a = (e.target as HTMLElement | null)?.closest?.('a[href]');
    const href = a?.getAttribute('href');
    if (href) preloadPath(href.split(/[?#]/)[0]);
  };
  if (!isSupabaseConfigured) return <SetupNeededPage />;

  return (
    <div onMouseOverCapture={preloadFromEvent} onFocusCapture={preloadFromEvent}>
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/terms" element={<TermsPage />} />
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
              {/* Key by workspace: switching clears every page's old state. */}
              <AppShell key={current?.id ?? 'no-workspace'} />
            </RequireWorkspace>
          </RequireAuth>
        }
      >
        <Route index element={<Suspense fallback={<PageSkeleton />}><DashboardPage /></Suspense>} />
        <Route path="/leads" element={<Suspense fallback={<PageSkeleton />}><LeadsPage /></Suspense>} />
        <Route path="/searches" element={<Suspense fallback={<PageSkeleton />}><SearchesPage /></Suspense>} />
        <Route path="/ai-data" element={<Suspense fallback={<PageSkeleton />}><AiDataPage /></Suspense>} />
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
        <Route path="/applied" element={<Suspense fallback={<PageSkeleton />}><AppliedPage /></Suspense>} />
        <Route path="/jobs" element={<Suspense fallback={<PageSkeleton />}><JobsPage /></Suspense>} />
        <Route path="/predictions" element={<Suspense fallback={<PageSkeleton />}><PredictionsPage /></Suspense>} />
        <Route path="/tools" element={<Suspense fallback={<PageSkeleton />}><ToolsPage /></Suspense>} />
        <Route path="/pricing" element={<Suspense fallback={<PageSkeleton />}><PricingPage /></Suspense>} />
        <Route path="/guide" element={<Suspense fallback={<PageSkeleton />}><GuidePage /></Suspense>} />
        <Route path="/adverts" element={<Suspense fallback={<PageSkeleton />}><AdvertsPage /></Suspense>} />
        <Route path="/settings" element={<Suspense fallback={<PageSkeleton />}><SettingsPage /></Suspense>} />
        <Route path="/setup-centre" element={<Suspense fallback={<PageSkeleton />}><SetupCentrePage /></Suspense>} />
      </Route>
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
    </div>
  );
}
