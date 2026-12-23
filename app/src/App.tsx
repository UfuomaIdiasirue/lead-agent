import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import AppShell from './components/AppShell';
import { Spinner } from './components/ui';
import { useAuth } from './context/AuthContext';
import { useWorkspace } from './context/WorkspaceContext';
import { isSupabaseConfigured } from './lib/supabase';
import { LoginPage, SetupNeededPage, SignupPage } from './pages/AuthPages';
import DashboardPage from './pages/Dashboard';
import LeadsPage from './pages/Leads';
import { OnboardingBusinessPage, OnboardingWorkspacePage } from './pages/Onboarding';
import SearchesPage from './pages/Searches';
import GrantsPage from './pages/Grants';
import OpportunitiesPage from './pages/Opportunities';
import OutreachPage from './pages/Outreach';
import AnalyserPage from './pages/Analyser';
import SettingsPage from './pages/Settings';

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
  if (loading) return <Spinner label="Loading your workspaces…" />;
  if (workspaces.length === 0) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
}

export default function App() {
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
        <Route index element={<DashboardPage />} />
        <Route path="/leads" element={<LeadsPage />} />
        <Route path="/searches" element={<SearchesPage />} />
        <Route path="/grants" element={<GrantsPage />} />
        <Route path="/opportunities" element={<OpportunitiesPage />} />
        <Route path="/outreach" element={<OutreachPage />} />
        <Route path="/analyser" element={<AnalyserPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
