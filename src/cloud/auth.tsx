import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { CLOUD_ENABLED, supabase } from './client';
import { api, type Summary } from './api';
import { CloudError } from './errors';

export type AuthStatus = 'disabled' | 'loading' | 'guest' | 'needs-profile' | 'ready';

interface AuthCtx {
  status: AuthStatus;
  session: Session | null;
  userId: string | null;
  email: string | null;
  summary: Summary | null;
  /** Re-reads the account summary (profile, coins, records...). */
  refresh: () => Promise<Summary | null>;
  signInWithPassword: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<{ needsConfirmation: boolean }>;
  signInWithGoogle: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  signOut: (scope?: 'local' | 'global' | 'others') => Promise<void>;
  recovering: boolean;
}

const Ctx = createContext<AuthCtx | null>(null);

function redirectBase(): string {
  return window.location.origin;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(CLOUD_ENABLED);
  const [recovering, setRecovering] = useState(false);

  const refresh = useCallback(async () => {
    if (!supabase) return null;
    try {
      const s = await api.summary();
      setSummary(s);
      return s;
    } catch (e) {
      if (e instanceof CloudError && e.code === 'not_authenticated') setSummary(null);
      return null;
    }
  }, []);

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      if (!data.session) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      setSession(s);
      if (!s) { setSummary(null); setLoading(false); }
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  const userId = session?.user.id ?? null;
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    setLoading(true);
    // Retry gently: right after sign-up the profile row is created by a trigger.
    (async () => {
      for (let i = 0; i < 3 && alive; i++) {
        const s = await refresh();
        if (s) break;
        await new Promise((r) => setTimeout(r, 800 * (i + 1)));
      }
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, [userId, refresh]);

  const value = useMemo<AuthCtx>(() => {
    const status: AuthStatus = !CLOUD_ENABLED ? 'disabled'
      : loading ? 'loading'
      : !session ? 'guest'
      : !summary?.profile?.username ? 'needs-profile'
      : 'ready';
    return {
      status, session, userId, email: session?.user.email ?? null, summary, refresh, recovering,
      async signInWithPassword(email, password) {
        const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw new Error(error.message);
      },
      async signUp(email, password) {
        const { data, error } = await supabase!.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: `${redirectBase()}/` } });
        if (error) throw new Error(error.message);
        return { needsConfirmation: !data.session };
      },
      async signInWithGoogle() {
        const { error } = await supabase!.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${redirectBase()}/` } });
        if (error) throw new Error(error.message);
      },
      async sendPasswordReset(email) {
        const { error } = await supabase!.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${redirectBase()}/reset-password` });
        if (error) throw new Error(error.message);
      },
      async updatePassword(password) {
        const { error } = await supabase!.auth.updateUser({ password });
        if (error) throw new Error(error.message);
        setRecovering(false);
      },
      async signOut(scope = 'local') {
        const { error } = await supabase!.auth.signOut({ scope });
        if (error && scope !== 'local') throw new Error(error.message);
        if (scope !== 'others') { setSession(null); setSummary(null); }
      },
    };
  }, [loading, session, summary, userId, refresh, recovering]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}

/** Signed in with a finished profile. */
export function useSignedIn(): boolean {
  return useAuth().status === 'ready';
}
