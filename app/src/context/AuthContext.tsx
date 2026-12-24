import {
  createContext, useContext, useEffect, useState, type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { requireSupabase, supabase } from '../lib/supabase';

interface AuthState {
  session: Session | null;
  user: User | null;
  loading: boolean;
  signUp: (email: string, password: string, displayName: string) => Promise<{ needsEmailConfirm: boolean }>;
  signIn: (email: string, password: string) => Promise<void>;
  signInWithMagicLink: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    let live = true;
    let sawAuthEvent = false;
    supabase.auth.getSession()
      .then(({ data }) => {
        // A newer auth event (sign-in/out) wins over this slower check.
        if (live && !sawAuthEvent) setSession(data.session);
      })
      .catch(() => { if (live && !sawAuthEvent) setSession(null); })
      .finally(() => { if (live) setLoading(false); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, s) => {
      sawAuthEvent = true;
      setSession(s);
      setLoading(false);
    });
    return () => { live = false; listener.subscription.unsubscribe(); };
  }, []);

  const value: AuthState = {
    session,
    user: session?.user ?? null,
    loading,
    async signUp(email, password, displayName) {
      const { data, error } = await requireSupabase().auth.signUp({
        email,
        password,
        options: {
          data: { display_name: displayName },
          emailRedirectTo: window.location.origin,
        },
      });
      if (error) throw error;
      return { needsEmailConfirm: !data.session };
    },
    async signIn(email, password) {
      const { error } = await requireSupabase().auth.signInWithPassword({ email, password });
      if (error) throw error;
    },
    async signInWithMagicLink(email) {
      const { error } = await requireSupabase().auth.signInWithOtp({
        email,
        options: { emailRedirectTo: window.location.origin },
      });
      if (error) throw error;
    },
    async signOut() {
      try {
        const { error } = await requireSupabase().auth.signOut();
        if (error) throw error;
      } finally {
        // Never keep showing the previous user after signing out.
        setSession(null);
        setLoading(false);
      }
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
