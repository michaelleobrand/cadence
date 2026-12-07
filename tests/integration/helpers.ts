import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export const URL = process.env.VITE_SUPABASE_URL!;
export const KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY!;
const PASSWORD = process.env.CADENCE_TEST_PASSWORD!;

export interface Identity { name: string; email: string; username: string; client: SupabaseClient; id: string }

export function anonClient(): SupabaseClient {
  return createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Each identity gets its own client and session, like separate browsers. */
export async function signIn(name: string): Promise<Identity> {
  const email = `cadence.test.${name}@example.com`;
  const client = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw new Error(`sign in ${name}: ${error.message}`);
  return { name, email, username: `test_${name}`, client, id: data.user!.id };
}

export async function rpc<T = any>(who: Identity | SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const c = 'client' in who ? who.client : who;
  const { data, error } = await c.rpc(fn, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code, pg: error });
  return data as T;
}

export async function rpcError(who: Identity | SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<string> {
  const c = 'client' in who ? who.client : who;
  const { error } = await c.rpc(fn, args);
  if (!error) throw new Error(`${fn} unexpectedly succeeded`);
  return error.message;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function uuid(): string { return crypto.randomUUID(); }

/** Bring an identity back to a known state: onboarded, private, no relationships with the others. */
export async function reset(me: Identity, others: Identity[]) {
  await rpc(me, 'save_profile', { p_username: me.username, p_display_name: `Test ${me.name}`, p_avatar_key: 'avatar-2', p_confirm_age: true }).catch(async (e) => {
    if (!String(e.message).includes('rate_limited')) throw e;
  });
  for (const o of others) {
    await rpc(me, 'unblock_user', { p_user_id: o.id });
    await rpc(me, 'remove_friend', { p_user_id: o.id });
  }
  const reqs = await rpc(me, 'get_friend_requests');
  for (const r of reqs.outgoing) await rpc(me, 'cancel_friend_request', { p_request_id: r.id });
  for (const r of reqs.incoming) await rpc(me, 'respond_friend_request', { p_request_id: r.id, p_accept: false });
  for (const room of await rpc<any[]>(me, 'get_my_rooms')) {
    if (room.status === 'lobby' || room.status === 'running') await rpc(me, 'leave_room', { p_room_id: room.id }).catch(() => {});
  }
  await me.client.from('privacy_settings').update({
    share_online: false, share_studying: false, share_weekly_minutes: false, share_streak: false,
    share_records: false, show_on_leaderboard: false, allow_friend_requests: true, allow_room_invites: true,
  }).eq('user_id', me.id);
  const active = (await rpc(me, 'get_my_summary')).active_session;
  if (active) await rpc(me, 'end_session', { p_id: active.id, p_reason: 'stopped' });
}
