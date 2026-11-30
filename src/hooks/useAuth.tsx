import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { checkAuthorised } from '@/services/auth';

type AuthStatus = 'loading' | 'signed_out' | 'unauthorised' | 'ready';

interface AuthValue {
  status: AuthStatus;
  session: Session | null;
  email: string | null;
  /** Database error from the authorisation check, if it failed rather than returning "no". */
  authError?: string | null;
}

const AuthContext = createContext<AuthValue>({ status: 'loading', session: null, email: null });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [status, setStatus] = useState<AuthStatus>(isSupabaseConfigured ? 'loading' : 'signed_out');

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;

    const evaluate = async (s: Session | null) => {
      if (cancelled) return;
      setSession(s);
      if (!s) {
        setStatus('signed_out');
        return;
      }
      try {
        const ok = await checkAuthorised(s.user.id);
        if (!cancelled) {
          setAuthError(null);
          setStatus(ok ? 'ready' : 'unauthorised');
        }
      } catch (e) {
        if (!cancelled) {
          const msg = (e as { message?: string; code?: string })?.message ?? String(e);
          const code = (e as { code?: string })?.code;
          setAuthError(code ? `${code}: ${msg}` : msg);
          setStatus('unauthorised');
        }
      }
    };

    supabase.auth.getSession().then(({ data }) => evaluate(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      // Token refreshes do not need a new authorisation check.
      if (event === 'TOKEN_REFRESHED') {
        setSession(s);
        return;
      }
      // Defer to avoid calling Supabase inside the auth callback.
      setTimeout(() => void evaluate(s), 0);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, []);

  return <AuthContext.Provider value={{ status, session, email: session?.user.email ?? null, authError }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
