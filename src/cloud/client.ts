import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { IS_ARTIFACT } from '../router';

// Only the public project URL and publishable (anon) key are ever bundled.
// The service-role key must never appear in frontend code or VITE_ variables.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as string | undefined;

/** Cloud features need a configured project. The Claude artifact preview cannot reach the network. */
export const CLOUD_ENABLED = Boolean(url && key) && !IS_ARTIFACT;
export const SUPABASE_URL = url ?? '';
export const SUPABASE_KEY = key ?? '';

export const supabase: SupabaseClient | null = CLOUD_ENABLED
  ? createClient(url!, key!, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'cadence.auth' },
      realtime: { params: { eventsPerSecond: 5 } },
    })
  : null;

/** The public part of the project's Auth settings (GET /auth/v1/settings). */
export interface AuthSettings {
  /** Sign-in methods that are turned on, such as `email` and `google`. */
  external?: Record<string, boolean>;
  disable_signup?: boolean;
  mailer_autoconfirm?: boolean;
}

export type AuthSettingsResult = { ok: true; settings: AuthSettings } | { ok: false; status: number };

/**
 * Reads which sign-in methods the project has turned on. Used before sending a student to Google,
 * so a method that isn't set up shows a message here instead of a raw error page from the server.
 * `status` is 0 when no reply arrived.
 */
export async function fetchAuthSettings(timeoutMs = 8000): Promise<AuthSettingsResult> {
  if (!CLOUD_ENABLED) return { ok: false, status: 0 };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key! }, signal: ctrl.signal });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, settings: (await res.json()) as AuthSettings };
  } catch {
    return { ok: false, status: 0 };
  } finally {
    clearTimeout(timer);
  }
}
