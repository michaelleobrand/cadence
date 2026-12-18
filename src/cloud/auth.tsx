import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { isAuthError, type Session } from '@supabase/supabase-js';
import { CLOUD_ENABLED, fetchAuthSettings, supabase } from './client';
import { api, type Summary } from './api';
import { CloudError } from './errors';
import { ACCOUNT_EXISTS, AUTH_UNREACHABLE, CONFIRMED_ELSEWHERE, GOOGLE_NOT_READY, authErrorMessage, authErrorStatus, isAuthOutage } from './authErrors';
import { reportAuthOutage, type AuthAction } from '../observability/sentry';

export type AuthStatus = 'disabled' | 'loading' | 'guest' | 'needs-profile' | 'ready';

/** What happened to an email link or Google sign-in the student just came back from, shown on the sign-in page. */
export interface AuthNotice { text: string; tone: 'info' | 'error' }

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
  notice: AuthNotice | null;
  clearNotice: () => void;
}

const Ctx = createContext<AuthCtx | null>(null);

function redirectBase(): string {
  return window.location.origin;
}

/** Throws an Error whose message students can read, and reports server failures to Sentry. */
function fail(action: AuthAction, e: unknown): never {
  if (isAuthOutage(e)) reportAuthOutage(action, authErrorStatus(e), isAuthError(e) ? e.name : 'Error');
  throw new Error(authErrorMessage(e));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(CLOUD_ENABLED);
  const [recovering, setRecovering] = useState(false);
  const [notice, setNotice] = useState<AuthNotice | null>(null);
  // Stable, so the sign-in page can clear the note when it unmounts without clearing it on every render.
  const clearNotice = useCallback(() => setNotice(null), []);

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

  // Coming back from an email link or Google: supabase-js reads the result from the address when
  // it starts, and keeps any failure to itself. initialize() hands back that first result.
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void supabase.auth.initialize().then(({ error }) => {
      if (!alive) return;
      if (error) {
        if (isAuthOutage(error)) reportAuthOutage('email-link', authErrorStatus(error), error.name);
        setNotice({ text: authErrorMessage(error), tone: 'error' });
        return;
      }
      // A `code` that supabase-js left in place belongs to a sign-up started in another browser:
      // the email is confirmed, but only that browser can finish signing in. The reset page
      // explains this for password links itself.
      const url = new URL(window.location.href);
      if (url.searchParams.has('code') && url.pathname !== '/reset-password') {
        setNotice({ text: CONFIRMED_ELSEWHERE, tone: 'info' });
      }
    });
    return () => { alive = false; };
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
      notice, clearNotice,
      async signInWithPassword(email, password) {
        const { error } = await supabase!.auth.signInWithPassword({ email: email.trim(), password });
        if (error) fail('sign-in', error);
      },
      async signUp(email, password) {
        const { data, error } = await supabase!.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: `${redirectBase()}/` } });
        if (error) fail('sign-up', error);
        // While emails must be confirmed, an address that already has an account gets a stand-in
        // user with no identities back, and no email is sent. Say so instead of "check your email".
        if (!data.session && data.user?.identities?.length === 0) throw new Error(ACCOUNT_EXISTS);
        return { needsConfirmation: !data.session };
      },
      async signInWithGoogle() {
        // signInWithOAuth leaves the page for the server's Google step at once, so a server that is
        // down or has Google switched off would show the student a raw error page. Check first.
        const check = await fetchAuthSettings();
        if (!check.ok) {
          reportAuthOutage('google', check.status, 'AuthSettingsUnavailable');
          throw new Error(AUTH_UNREACHABLE);
        }
        if (!check.settings.external?.google) throw new Error(GOOGLE_NOT_READY);
        const { error } = await supabase!.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${redirectBase()}/` } });
        if (error) fail('google', error);
      },
      async sendPasswordReset(email) {
        const { error } = await supabase!.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${redirectBase()}/reset-password` });
        if (error) fail('password-reset', error);
      },
      async updatePassword(password) {
        const { error } = await supabase!.auth.updateUser({ password });
        if (error) fail('new-password', error);
        setRecovering(false);
      },
      async signOut(scope = 'local') {
        const { error } = await supabase!.auth.signOut({ scope });
        if (error && scope !== 'local') throw new Error(error.message);
        if (scope !== 'others') { setSession(null); setSummary(null); }
      },
    };
  }, [loading, session, summary, userId, refresh, recovering, notice, clearNotice]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth outside AuthProvider');
  return c;
}

/**
 * Takes the student to the sign-in page when an email link or Google sign-in they came back from
 * needs explaining. Replacing the history entry also drops the error or code from the address.
 * Lives inside the router.
 */
export function AuthNoticeRedirect() {
  const { notice } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (notice) navigate('/signin', { replace: true });
  }, [notice, navigate]);
  return null;
}

/** Signed in with a finished profile. */
export function useSignedIn(): boolean {
  return useAuth().status === 'ready';
}
