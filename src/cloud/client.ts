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
