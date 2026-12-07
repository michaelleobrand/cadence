import { supabase } from './client';
import { CloudError } from './errors';

export type FriendStatus = 'online' | 'studying' | 'break' | 'offline' | null;

export interface PublicProfile { user_id: string; username: string; display_name: string; avatar_key: string }
export interface FriendRecord { title: string; minutes: number; earned_at: string }
export interface FriendView extends PublicProfile {
  friends_since: string;
  status: FriendStatus;            // null = hidden by their privacy settings
  studying_since: string | null;
  last_seen_at: string | null;
  weekly_minutes: number | null;
  streak: number | null;
  recent_records: FriendRecord[] | null;
}
export interface FriendRequests {
  incoming: (PublicProfile & { id: string; created_at: string })[];
  outgoing: { id: string; created_at: string; username: string }[];
  invites: { id: string; created_at: string; expires_at: string }[];
}
export interface LeaderboardEntry extends PublicProfile { minutes: number; is_me: boolean; opted_in: boolean }
export interface RoomMember extends Partial<PublicProfile> { state: 'invited' | 'joined' | 'completed'; is_host: boolean; is_me: boolean; hidden?: boolean }
export interface RoomView {
  id: string; title: string; planned_seconds: number; status: 'lobby' | 'running' | 'ended' | 'cancelled';
  starts_at: string | null; ends_at: string | null; created_at: string; is_host: boolean; host: PublicProfile;
  my_state: 'invited' | 'joined' | 'completed'; my_session_id: string | null; members: RoomMember[]; server_now: string;
}
export interface ServerSession {
  id: string; status: 'active' | 'completed' | 'stopped' | 'abandoned'; source: 'live' | 'offline' | 'imported';
  planned_seconds: number; is_demo: boolean; started_at: string; completed_at: string | null; verified: boolean;
  room_id: string | null; credited_seconds: number;
}
export interface ServerRecord { id: string; session_id: string; title: string; label_color: string; minutes: number; is_demo: boolean; earned_at: string }
export interface Summary {
  profile: { id: string; username: string | null; display_name: string | null; avatar_key: string; onboarded_at: string | null; created_at: string };
  preferences: Record<string, unknown> & {
    time_zone: string; week_start: 'monday' | 'sunday'; focus_minutes: number; short_break_minutes: number; long_break_minutes: number;
    long_break_every: number; weekly_goal: number; ui: Record<string, unknown>;
    equipped_theme: string | null; equipped_record: string | null; equipped_profile: string | null;
  };
  privacy: PrivacySettings;
  coins: number; streak: number; last_study_date: string | null; week_start: string; week_minutes_verified: number;
  records: ServerRecord[];
  session_log: { date: string; minutes: number; session_id: string; source: string; is_demo: boolean }[];
  owned: string[]; active_session: ServerSession | null; server_now: string;
}
export interface PrivacySettings {
  share_online: boolean; share_studying: boolean; share_weekly_minutes: boolean; share_streak: boolean;
  share_records: boolean; show_on_leaderboard: boolean; allow_friend_requests: boolean; allow_room_invites: boolean;
}
export type ReportReason = 'harassment' | 'inappropriate_name' | 'inappropriate_avatar' | 'spam' | 'impersonation' | 'safety_concern' | 'other';

function isNetworkFailure(err: { message?: string; code?: string; status?: number } | null | undefined): boolean {
  if (!err) return false;
  const m = (err.message ?? '').toLowerCase();
  return !err.code && (m.includes('failed to fetch') || m.includes('networkerror') || m.includes('fetch failed') || m.includes('load failed') || m.includes('network request failed') || m.includes('aborted'));
}

/** Calls a server function. Throws CloudError; `.network` marks connection failures (safe to retry). */
export async function rpc<T>(fn: string, args: Record<string, unknown> = {}, timeoutMs = 12_000): Promise<T> {
  if (!supabase) throw new CloudError('cloud_disabled');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new CloudError('network', true);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const { data, error } = await supabase.rpc(fn, args).abortSignal(ctrl.signal);
    if (error) {
      if (isNetworkFailure(error)) throw new CloudError('network', true, error.message);
      // Server functions raise short codes such as 'rate_limited' as the message.
      throw new CloudError(error.message || error.code || 'unknown', false, error.message);
    }
    return data as T;
  } catch (e) {
    if (e instanceof CloudError) throw e;
    throw new CloudError('network', true, e instanceof Error ? e.message : String(e));
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  summary: () => rpc<Summary>('get_my_summary'),
  usernameAvailable: (username: string) => rpc<{ available: boolean; reason?: string }>('username_available', { p_username: username }),
  saveProfile: (username: string, displayName: string, avatarKey: string, confirmAge: boolean) =>
    rpc<{ username: string }>('save_profile', { p_username: username, p_display_name: displayName, p_avatar_key: avatarKey, p_confirm_age: confirmAge }),

  friends: () => rpc<FriendView[]>('get_friends'),
  requests: () => rpc<FriendRequests>('get_friend_requests'),
  blocked: () => rpc<(PublicProfile & { blocked_at: string })[]>('get_blocked_users'),
  leaderboard: () => rpc<{ week_start: string; entries: LeaderboardEntry[] }>('get_leaderboard'),
  sendRequest: (username: string) => rpc<{ status: 'sent' | 'accepted' | 'already_friends' | 'already_pending' | 'not_found' | 'self' }>('send_friend_request', { p_username: username }),
  respondRequest: (id: string, accept: boolean) => rpc<{ status: string }>('respond_friend_request', { p_request_id: id, p_accept: accept }),
  cancelRequest: (id: string) => rpc<{ status: string }>('cancel_friend_request', { p_request_id: id }),
  removeFriend: (userId: string) => rpc<{ removed: boolean }>('remove_friend', { p_user_id: userId }),
  block: (userId: string) => rpc<{ blocked: boolean }>('block_user', { p_user_id: userId }),
  unblock: (userId: string) => rpc<{ unblocked: boolean }>('unblock_user', { p_user_id: userId }),
  report: (userId: string, reason: ReportReason, details: string, alsoBlock: boolean) =>
    rpc<{ report_id: string }>('report_user', { p_user_id: userId, p_reason: reason, p_details: details, p_also_block: alsoBlock }),
  createInvite: () => rpc<{ id: string; token: string; expires_at: string }>('create_invite'),
  revokeInvite: (id: string) => rpc<{ revoked: boolean }>('revoke_invite', { p_invite_id: id }),
  redeemInvite: (token: string) => rpc<{ status: 'friends' | 'already_friends' | 'invalid' | 'own_invite'; friend?: PublicProfile }>('redeem_invite', { p_token: token }),

  heartbeat: (tabId: string, status: 'online' | 'studying' | 'break') => rpc<{ server_now: string }>('heartbeat', { p_tab_id: tabId, p_status: status }, 8_000),
  goOffline: (tabId: string) => rpc<{ server_now: string }>('go_offline', { p_tab_id: tabId }),

  startSession: (id: string, plannedSeconds: number, roomId?: string | null) =>
    rpc<{ session: ServerSession; server_now: string }>('start_session', { p_id: id, p_planned_seconds: plannedSeconds, p_room_id: roomId ?? null }, 8_000),
  completeSession: (id: string, clientCompletedAt: number) =>
    rpc<{ status: 'completed' | 'already_completed' | 'too_early' | 'not_active' | 'overlap'; record?: ServerRecord; coins_awarded?: number; remaining_seconds?: number; server_now: string }>(
      'complete_session', { p_id: id, p_client_completed_at: new Date(clientCompletedAt).toISOString() }),
  endSession: (id: string, reason: 'stopped' | 'skipped') => rpc<{ status: string }>('end_session', { p_id: id, p_reason: reason }),
  recordOffline: (id: string, plannedSeconds: number, startedAt: number, completedAt: number) =>
    rpc<{ status: string; reason?: string; record?: ServerRecord }>('record_offline_session', {
      p_id: id, p_planned_seconds: plannedSeconds, p_client_started_at: new Date(startedAt).toISOString(), p_client_completed_at: new Date(completedAt).toISOString() }),
  importHistory: (items: { ref: string; minutes: number; earned_at: number }[]) => rpc<{ imported: number; skipped: number }>('import_local_history', { p_items: items }, 20_000),

  purchase: (itemId: string) => rpc<{ status: 'purchased' | 'owned' | 'insufficient'; balance?: number }>('purchase_item', { p_item_id: itemId }),
  equip: (itemId: string) => rpc<{ status: string }>('equip_item', { p_item_id: itemId }),

  rooms: () => rpc<RoomView[]>('get_my_rooms'),
  createRoom: (title: string, plannedSeconds: number, invitees: string[]) => rpc<{ room_id: string; invited: number }>('create_room', { p_title: title, p_planned_seconds: plannedSeconds, p_invitees: invitees }),
  respondRoom: (roomId: string, accept: boolean) => rpc<{ status: string }>('respond_room_invite', { p_room_id: roomId, p_accept: accept }),
  startRoom: (roomId: string) => rpc<{ status: string; starts_at: string; ends_at: string; server_now: string }>('start_room', { p_room_id: roomId }),
  leaveRoom: (roomId: string) => rpc<{ status: string }>('leave_room', { p_room_id: roomId }),

  exportData: () => rpc<Record<string, unknown>>('export_my_data', {}, 30_000),
  deleteAccount: () => rpc<{ deleted: boolean }>('delete_my_account'),
};

/** Direct, RLS-protected writes to the caller's own preference rows. */
export async function updateOwnRow(table: 'user_preferences' | 'privacy_settings', userId: string, patch: Record<string, unknown>): Promise<void> {
  if (!supabase) throw new CloudError('cloud_disabled');
  const { error } = await supabase.from(table).update(patch).eq('user_id', userId);
  if (error) throw new CloudError(isNetworkFailure(error) ? 'network' : error.message, isNetworkFailure(error), error.message);
}
