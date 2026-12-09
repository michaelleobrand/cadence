import { beforeAll, describe, expect, it } from 'vitest';
import { anonClient, reset, rpc, rpcError, signIn, sleep, uuid, type Identity } from './helpers';

let A: Identity; let B: Identity; let C: Identity;

beforeAll(async () => {
  [A, B, C] = await Promise.all([signIn('alpha'), signIn('bravo'), signIn('charlie')]);
  await reset(A, [B, C]); await reset(B, [A, C]); await reset(C, [A, B]);
});

describe('unauthenticated clients', () => {
  const anon = anonClient();
  const tables = ['profiles', 'user_preferences', 'privacy_settings', 'friend_requests', 'friendships', 'blocks', 'friend_invites',
    'reports', 'moderation_actions', 'study_rooms', 'study_room_members', 'study_sessions', 'vinyl_records', 'user_items', 'coin_ledger', 'presence'];
  it.each(tables)('cannot read %s', async (t) => {
    const { data, error } = await anon.from(t).select('*').limit(5);
    // Either refused outright or an empty result: never rows.
    expect(error != null || (data ?? []).length === 0).toBe(true);
  });
  it('can read only the public store catalogue', async () => {
    const { data, error } = await anon.from('store_items').select('id,price');
    expect(error).toBeNull();
    expect(data!.length).toBeGreaterThan(5);
  });
  it.each(['get_friends', 'get_my_summary', 'export_my_data', 'send_friend_request', 'heartbeat', 'start_session', 'delete_my_account'])('cannot call %s', async (fn) => {
    const { error } = await anon.rpc(fn, {});
    expect(error).not.toBeNull();
  });
  it('cannot write anything', async () => {
    const { error } = await anon.from('friendships').insert({ user_low: '00000000-0000-0000-0000-000000000001', user_high: '00000000-0000-0000-0000-000000000002' });
    expect(error).not.toBeNull();
  });
});

describe('profiles and onboarding', () => {
  it('stores usernames case-insensitively and rejects duplicates', async () => {
    const r = await rpc(A, 'username_available', { p_username: 'TEST_BRAVO' });
    expect(r).toEqual({ available: false, reason: 'taken' });
    expect(await rpcError(A, 'save_profile', { p_username: 'Test_Bravo', p_display_name: 'x', p_avatar_key: 'avatar-1' })).toBe('username_taken');
    expect(await rpcError(A, 'save_profile', { p_username: 'admin', p_display_name: 'x', p_avatar_key: 'avatar-1' })).toBe('username_reserved');
    expect(await rpcError(A, 'save_profile', { p_username: 'ab', p_display_name: 'x', p_avatar_key: 'avatar-1' })).toBe('invalid_username');
    expect(await rpcError(A, 'save_profile', { p_username: 'test_alpha', p_display_name: '<b>x</b>', p_avatar_key: 'avatar-1' })).toBe('invalid_display_name');
    expect(await rpcError(A, 'save_profile', { p_username: 'test_alpha', p_display_name: 'x', p_avatar_key: 'https://evil.example/x.png' })).toBe('invalid_avatar');
  });
  it('lets a user read only their own profile row', async () => {
    const { data } = await C.client.from('profiles').select('id,username');
    expect(data).toHaveLength(1);
    expect(data![0].id).toBe(C.id);
  });
  it('never exposes email addresses in social reads', async () => {
    const own = await rpc(A, 'get_my_summary');
    expect(JSON.stringify(own)).not.toContain('@example.com');
  });
  it('privacy is off by default for new accounts', async () => {
    const { data } = await A.client.from('privacy_settings').select('*').single();
    expect(data).toMatchObject({ share_online: false, share_studying: false, share_weekly_minutes: false, share_streak: false, share_records: false, show_on_leaderboard: false });
  });
});

describe('friend request lifecycle', () => {
  it('prevents self-friending and hides unknown usernames', async () => {
    expect((await rpc(A, 'send_friend_request', { p_username: 'test_alpha' })).status).toBe('self');
    expect((await rpc(A, 'send_friend_request', { p_username: 'nobody_here_123' })).status).toBe('not_found');
  });
  it('send, see, cancel', async () => {
    expect((await rpc(A, 'send_friend_request', { p_username: 'TEST_bravo' })).status).toBe('sent');
    expect((await rpc(A, 'send_friend_request', { p_username: 'test_bravo' })).status).toBe('already_pending');
    const inB = await rpc(B, 'get_friend_requests');
    expect(inB.incoming.map((r: any) => r.username)).toContain('test_alpha');
    expect(JSON.stringify(inB)).not.toContain('@');
    const outA = await rpc(A, 'get_friend_requests');
    const id = outA.outgoing.find((r: any) => r.username === 'test_bravo').id;
    // C cannot see or act on someone else's request.
    const { data: cSees } = await C.client.from('friend_requests').select('id').eq('id', id);
    expect(cSees).toHaveLength(0);
    expect(await rpcError(C, 'respond_friend_request', { p_request_id: id, p_accept: true })).toBe('request_not_found');
    expect(await rpcError(B, 'cancel_friend_request', { p_request_id: id })).toBe('request_not_found');
    expect((await rpc(A, 'cancel_friend_request', { p_request_id: id })).status).toBe('cancelled');
  });
  it('decline, then accept, and no duplicate friendships', async () => {
    await rpc(A, 'send_friend_request', { p_username: 'test_bravo' });
    let req = (await rpc(B, 'get_friend_requests')).incoming.find((r: any) => r.username === 'test_alpha');
    expect((await rpc(B, 'respond_friend_request', { p_request_id: req.id, p_accept: false })).status).toBe('declined');
    await rpc(A, 'send_friend_request', { p_username: 'test_bravo' });
    req = (await rpc(B, 'get_friend_requests')).incoming.find((r: any) => r.username === 'test_alpha');
    expect((await rpc(B, 'respond_friend_request', { p_request_id: req.id, p_accept: true })).status).toBe('accepted');
    expect((await rpc(A, 'send_friend_request', { p_username: 'test_bravo' })).status).toBe('already_friends');
    const { data } = await A.client.from('friendships').select('*');
    expect(data).toHaveLength(1);
  });
  it('mutual requests become a friendship', async () => {
    await rpc(B, 'send_friend_request', { p_username: 'test_charlie' });
    expect((await rpc(C, 'send_friend_request', { p_username: 'test_bravo' })).status).toBe('accepted');
  });
  it('direct table writes are refused', async () => {
    const { error: e1 } = await C.client.from('friendships').insert({ user_low: [A.id, C.id].sort()[0], user_high: [A.id, C.id].sort()[1] });
    expect(e1).not.toBeNull();
    const { error: e2 } = await C.client.from('friend_requests').insert({ sender_id: C.id, recipient_id: A.id });
    expect(e2).not.toBeNull();
    const { error: e3 } = await C.client.from('profiles').update({ username: 'hijack' }).eq('id', C.id);
    expect(e3).not.toBeNull();
    const { error: e4 } = await C.client.from('user_preferences').update({ equipped_theme: 'theme-tokyo-dusk' }).eq('user_id', C.id);
    expect(e4).not.toBeNull();
    const { error: e5 } = await C.client.from('coin_ledger').insert({ user_id: C.id, delta: 1000, reason: 'adjustment' });
    expect(e5).not.toBeNull();
    // Updating someone else's privacy silently matches nothing.
    await C.client.from('privacy_settings').update({ share_online: true }).eq('user_id', A.id);
    const { data } = await A.client.from('privacy_settings').select('share_online').single();
    expect(data!.share_online).toBe(false);
  });
  it('internal helper functions are not callable', async () => {
    const { error } = await A.client.rpc('are_friends', { a: A.id, b: B.id });
    expect(error).not.toBeNull();
    const { error: e2 } = await A.client.schema('private' as any).rpc('rate_limit', { p_action: 'x', p_max: 1, p_window: '1 hour' });
    expect(e2).not.toBeNull();
  });
});

describe('privacy-controlled friend data', () => {
  it('hides status and stats until shared', async () => {
    await rpc(B, 'heartbeat', { p_tab_id: 'tab-test-bravo-1', p_status: 'studying' });
    const fb = (await rpc<any[]>(A, 'get_friends')).find((f) => f.user_id === B.id);
    expect(fb.status).toBeNull();
    expect(fb.weekly_minutes).toBeNull();
    expect(fb.streak).toBeNull();
    expect(fb.recent_records).toBeNull();
    const { data } = await A.client.from('presence').select('*').eq('user_id', B.id);
    expect(data).toHaveLength(0);
  });
  it('online only, then studying, follow the toggles', async () => {
    await B.client.from('privacy_settings').update({ share_online: true }).eq('user_id', B.id);
    let fb = (await rpc<any[]>(A, 'get_friends')).find((f) => f.user_id === B.id);
    expect(fb.status).toBe('online');           // studying is hidden without share_studying
    expect(fb.studying_since).toBeNull();
    await B.client.from('privacy_settings').update({ share_studying: true, share_weekly_minutes: true, share_streak: true, share_records: true }).eq('user_id', B.id);
    fb = (await rpc<any[]>(A, 'get_friends')).find((f) => f.user_id === B.id);
    expect(fb.status).toBe('studying');
    expect(fb.studying_since).not.toBeNull();
    expect(typeof fb.weekly_minutes).toBe('number');
    expect(typeof fb.streak).toBe('number');
  });
  it('unrelated users see nothing, even with sharing on', async () => {
    const cFriends = await rpc<any[]>(C, 'get_friends');
    expect(cFriends.map((f) => f.user_id)).not.toContain(A.id);
    const { data } = await C.client.from('presence').select('*').eq('user_id', A.id);
    expect(data).toHaveLength(0);
    const { data: s } = await C.client.from('study_sessions').select('id').eq('user_id', B.id);
    expect(s).toHaveLength(0);
    const { data: r } = await C.client.from('vinyl_records').select('id').eq('user_id', B.id);
    expect(r).toHaveLength(0);
  });
  it('going offline is reflected', async () => {
    await rpc(B, 'go_offline', { p_tab_id: 'tab-test-bravo-1' });
    const fb = (await rpc<any[]>(A, 'get_friends')).find((f) => f.user_id === B.id);
    expect(fb.status).toBe('offline');
  });
  it('multiple tabs: studying in any tab wins, closing one keeps the other', async () => {
    await rpc(B, 'heartbeat', { p_tab_id: 'tab-test-bravo-1', p_status: 'online' });
    await rpc(B, 'heartbeat', { p_tab_id: 'tab-test-bravo-2', p_status: 'studying' });
    let fb = (await rpc<any[]>(A, 'get_friends')).find((f) => f.user_id === B.id);
    expect(fb.status).toBe('studying');
    await rpc(B, 'go_offline', { p_tab_id: 'tab-test-bravo-2' });
    fb = (await rpc<any[]>(A, 'get_friends')).find((f) => f.user_id === B.id);
    expect(fb.status).toBe('online');
    await rpc(B, 'go_offline', { p_tab_id: 'tab-test-bravo-1' });
  });
});

describe('study sessions and rewards', () => {
  it('rejects early completion and verifies against server time, exactly once', async () => {
    const id = uuid();
    const start = await rpc(A, 'start_session', { p_id: id, p_planned_seconds: 10 });
    expect(start.session.status).toBe('active');
    expect(start.session.is_demo).toBe(true);
    // Refresh / second tab: same id is idempotent.
    const again = await rpc(A, 'start_session', { p_id: id, p_planned_seconds: 10 });
    expect(again.idempotent).toBe(true);
    const early = await rpc(A, 'complete_session', { p_id: id });
    expect(early.status).toBe('too_early');
    await sleep(5_500);
    const [r1, r2] = await Promise.all([rpc(A, 'complete_session', { p_id: id }), rpc(A, 'complete_session', { p_id: id })]);
    expect([r1.status, r2.status].sort()).toEqual(['already_completed', 'completed']);
    expect((r1.coins_awarded ?? 0) + (r2.coins_awarded ?? 0)).toBe(0); // demo length earns nothing
    const { data: recs } = await A.client.from('vinyl_records').select('id').eq('session_id', id);
    expect(recs).toHaveLength(1);
  });
  it('ignores client-supplied durations and blocks other users', async () => {
    const id = uuid();
    await rpc(A, 'start_session', { p_id: id, p_planned_seconds: 600 });
    expect(await rpcError(B, 'complete_session', { p_id: id })).toBe('invalid_session');
    expect(await rpcError(B, 'start_session', { p_id: id, p_planned_seconds: 10 })).toBe('invalid_session');
    // Claiming an early finish time does not help.
    const r = await rpc(A, 'complete_session', { p_id: id, p_client_completed_at: new Date(Date.now() + 3_600_000).toISOString() });
    expect(r.status).toBe('too_early');
    await rpc(A, 'end_session', { p_id: id, p_reason: 'stopped' });
    expect((await rpc(A, 'complete_session', { p_id: id })).status).toBe('not_active');
    expect(await rpcError(A, 'start_session', { p_id: uuid(), p_planned_seconds: 999_999 })).toBe('invalid_duration');
  });
  it('only one active session per student (multiple tabs/devices)', async () => {
    const s1 = uuid(); const s2 = uuid();
    await rpc(A, 'start_session', { p_id: s1, p_planned_seconds: 900 });
    await rpc(A, 'start_session', { p_id: s2, p_planned_seconds: 900 });
    const { data } = await A.client.from('study_sessions').select('id,status').in('id', [s1, s2]);
    const byId = Object.fromEntries(data!.map((d) => [d.id, d.status]));
    expect(byId[s1]).toBe('abandoned');
    expect(byId[s2]).toBe('active');
    await rpc(A, 'end_session', { p_id: s2, p_reason: 'stopped' });
  });
  it('offline reconciliation: plausible, unverified, no coins, no overlaps', async () => {
    const end = Date.now() - 60_000 * (60 + Math.floor(Math.random() * 600));
    const start = end - 25 * 60_000;
    const id = uuid();
    const r = await rpc(A, 'record_offline_session', { p_id: id, p_planned_seconds: 1500, p_client_started_at: new Date(start).toISOString(), p_client_completed_at: new Date(end).toISOString() });
    expect(r.status).toBe('completed');
    expect(r.session.verified).toBe(false);
    expect(r.coins_awarded).toBe(0);
    const dup = await rpc(A, 'record_offline_session', { p_id: id, p_planned_seconds: 1500, p_client_started_at: new Date(start).toISOString(), p_client_completed_at: new Date(end).toISOString() });
    expect(dup.status).toBe('already_completed');
    const overlap = await rpc(A, 'record_offline_session', { p_id: uuid(), p_planned_seconds: 1500, p_client_started_at: new Date(start + 60_000).toISOString(), p_client_completed_at: new Date(end + 60_000).toISOString() });
    expect(overlap).toMatchObject({ status: 'rejected', reason: 'overlap' });
    const short = await rpc(A, 'record_offline_session', { p_id: uuid(), p_planned_seconds: 1500, p_client_started_at: new Date(Date.now() - 60_000).toISOString(), p_client_completed_at: new Date().toISOString() });
    expect(short).toMatchObject({ status: 'rejected', reason: 'too_short' });
    const future = await rpc(A, 'record_offline_session', { p_id: uuid(), p_planned_seconds: 1500, p_client_started_at: new Date(Date.now() + 3_600_000).toISOString(), p_client_completed_at: new Date(Date.now() + 5_400_000).toISOString() });
    expect(future).toMatchObject({ status: 'rejected', reason: 'future' });
  });
  it('imports genuine guest history once, skipping demo and seeded entries', async () => {
    const ref = `s-test-${Date.now()}`;
    const items = [
      { ref, minutes: 45, earned_at: Date.now() - 3 * 86_400_000 },
      { ref: 'seed-1', minutes: 45, earned_at: Date.now() - 86_400_000 },
      { ref: `s-demo-${Date.now()}`, minutes: 0, earned_at: Date.now() - 86_400_000 },
      { ref: `s-bad-${Date.now()}`, minutes: 45, earned_at: Date.now() + 86_400_000 },
    ];
    const r1 = await rpc(C, 'import_local_history', { p_items: items });
    expect(r1).toEqual({ imported: 1, skipped: 3 });
    const r2 = await rpc(C, 'import_local_history', { p_items: items });
    expect(r2).toEqual({ imported: 0, skipped: 4 });
    const { data } = await C.client.from('study_sessions').select('source,verified').eq('client_ref', ref);
    expect(data).toEqual([{ source: 'imported', verified: false }]);
  });
  it('coin balance cannot be spent beyond the ledger', async () => {
    const s = await rpc(C, 'get_my_summary');
    const r = await rpc(C, 'purchase_item', { p_item_id: 'theme-tokyo-dusk' });
    if (s.coins < 300) expect(r.status).toBe('insufficient');
    expect(await rpcError(C, 'equip_item', { p_item_id: 'theme-winter-library' })).toBe('not_owned');
    expect((await rpc(C, 'equip_item', { p_item_id: 'theme-classic' })).status).toBe('equipped');
  });
  it('demo, offline and imported sessions never reach the leaderboard', async () => {
    await A.client.from('privacy_settings').update({ show_on_leaderboard: true }).eq('user_id', A.id);
    const lb = await rpc(B, 'get_leaderboard');
    const a = lb.entries.find((e: any) => e.user_id === A.id);
    const { data } = await A.client.from('study_sessions').select('credited_seconds').eq('status', 'completed').eq('verified', true).eq('is_demo', false).gte('completed_at', lb.week_start);
    const verified = Math.floor((data ?? []).reduce((x, d) => x + d.credited_seconds, 0) / 60);
    expect(a.minutes).toBe(verified);
  });
});

describe('invite links', () => {
  it('creates a single-use link that works once and only for others', async () => {
    const inv = await rpc(A, 'create_invite');
    expect(inv.token).toHaveLength(32);
    const { data: stored, error: readErr } = await A.client.from('friend_invites')
      .select('id,inviter_id,created_at,expires_at,max_uses,use_count,revoked_at').eq('id', inv.id).single();
    expect(readErr).toBeNull();
    expect(stored!.inviter_id).toBe(A.id);
    // The token hash is not readable by clients: asking for it, directly or through *, is refused.
    const { error: hashErr } = await A.client.from('friend_invites').select('token_hash').eq('id', inv.id);
    expect(hashErr).not.toBeNull();
    const { error: starErr } = await A.client.from('friend_invites').select('*').eq('id', inv.id);
    expect(starErr).not.toBeNull();
    expect((await rpc(A, 'redeem_invite', { p_token: inv.token })).status).toBe('own_invite');
    expect((await rpc(C, 'redeem_invite', { p_token: 'x'.repeat(32) })).status).toBe('invalid');
    const ok = await rpc(C, 'redeem_invite', { p_token: inv.token });
    expect(ok.status).toBe('friends');
    expect(ok.friend.username).toBe('test_alpha');
    expect(JSON.stringify(ok)).not.toContain('@example.com');
    expect((await rpc(B, 'redeem_invite', { p_token: inv.token })).status).toBe('invalid'); // used up
  });
  it('revoked links stop working', async () => {
    const inv = await rpc(B, 'create_invite');
    await rpc(B, 'revoke_invite', { p_invite_id: inv.id });
    expect((await rpc(A, 'redeem_invite', { p_token: inv.token })).status).toBe('invalid');
  });
});

describe('blocking and reporting', () => {
  it('blocking removes the friendship and silences all contact', async () => {
    expect((await rpc<any[]>(A, 'get_friends')).map((f) => f.user_id)).toContain(C.id);
    await rpc(A, 'block_user', { p_user_id: C.id });
    expect((await rpc<any[]>(A, 'get_friends')).map((f) => f.user_id)).not.toContain(C.id);
    expect((await rpc<any[]>(C, 'get_friends')).map((f) => f.user_id)).not.toContain(A.id);
    expect((await rpc(C, 'send_friend_request', { p_username: 'test_alpha' })).status).toBe('not_found');
    expect((await rpc(A, 'send_friend_request', { p_username: 'test_charlie' })).status).toBe('not_found');
    const inv = await rpc(A, 'create_invite');
    expect((await rpc(C, 'redeem_invite', { p_token: inv.token })).status).toBe('invalid');
    await rpc(A, 'revoke_invite', { p_invite_id: inv.id });
    const { data: cSeesBlock } = await C.client.from('blocks').select('*');
    expect(cSeesBlock).toHaveLength(0);           // the blocked person can't see the block
    expect((await rpc<any[]>(A, 'get_blocked_users')).map((b) => b.user_id)).toContain(C.id);
  });
  it('reports need a real interaction and stay private', async () => {
    const r = await rpc(A, 'report_user', { p_user_id: C.id, p_reason: 'inappropriate_name', p_details: 'test report, please ignore' });
    expect(r.report_id).toBeTruthy();
    expect(await rpcError(A, 'report_user', { p_user_id: uuid(), p_reason: 'spam' })).toBe('invalid_user');
    const { data: mine } = await A.client.from('reports').select('id,reason,status');
    expect(mine!.map((x) => x.id)).toContain(r.report_id);
    const { error: noteErr } = await A.client.from('reports').select('resolution_note');
    expect(noteErr).not.toBeNull();             // moderator notes are not readable
    const { data: theirs } = await C.client.from('reports').select('id');
    expect(theirs!.map((x) => x.id)).not.toContain(r.report_id);
    const { data: mod } = await A.client.from('moderation_actions').select('*');
    expect(mod ?? []).toHaveLength(0);
  });
  it('unblocking restores the ability to connect (but not the friendship)', async () => {
    await rpc(A, 'unblock_user', { p_user_id: C.id });
    expect((await rpc<any[]>(A, 'get_friends')).map((f) => f.user_id)).not.toContain(C.id);
  });
});

describe('shared study rooms', () => {
  it('invites only friends; outsiders cannot see the room', async () => {
    // A-B are friends, A-C are not.
    expect(await rpcError(A, 'create_room', { p_title: 'Only strangers', p_planned_seconds: 10, p_invitees: [C.id] })).toBe('no_eligible_invitees');
    const room = await rpc(A, 'create_room', { p_title: 'Methods sprint', p_planned_seconds: 10, p_invitees: [B.id, C.id] });
    expect(room.invited).toBe(1);
    const { data: cRoom } = await C.client.from('study_rooms').select('id').eq('id', room.room_id);
    expect(cRoom).toHaveLength(0);
    expect((await rpc<any[]>(C, 'get_my_rooms')).map((r) => r.id)).not.toContain(room.room_id);
    expect(await rpcError(C, 'respond_room_invite', { p_room_id: room.room_id, p_accept: true })).toBe('invite_not_found');
    expect(await rpcError(B, 'start_room', { p_room_id: room.room_id })).toBe('room_not_startable');

    await rpc(B, 'respond_room_invite', { p_room_id: room.room_id, p_accept: true });
    const started = await rpc(A, 'start_room', { p_room_id: room.room_id });
    expect(started.status).toBe('running');

    // Each member's own session is timed from the shared start and rewarded separately.
    const sa = uuid(); const sb = uuid();
    const ra = await rpc(A, 'start_session', { p_id: sa, p_planned_seconds: 9999, p_room_id: room.room_id });
    const rb = await rpc(B, 'start_session', { p_id: sb, p_planned_seconds: 9999, p_room_id: room.room_id });
    expect(ra.session.planned_seconds).toBeLessThanOrEqual(10);
    expect(rb.session.room_id).toBe(room.room_id);
    expect(await rpcError(C, 'start_session', { p_id: uuid(), p_planned_seconds: 10, p_room_id: room.room_id })).toBe('room_not_running');

    const view = (await rpc<any[]>(B, 'get_my_rooms')).find((r) => r.id === room.room_id);
    expect(view.members.filter((m: any) => m.state === 'joined')).toHaveLength(2);
    expect(JSON.stringify(view)).not.toContain('@example.com');

    await sleep(11_000);
    expect((await rpc(A, 'complete_session', { p_id: sa })).status).toBe('completed');
    expect((await rpc(B, 'complete_session', { p_id: sb })).status).toBe('completed');
    const after = (await rpc<any[]>(A, 'get_my_rooms')).find((r) => r.id === room.room_id);
    expect(after.members.filter((m: any) => m.state === 'completed')).toHaveLength(2);
  });
});

describe('data rights', () => {
  it('exports only the caller’s own data', async () => {
    const d = await rpc(B, 'export_my_data');
    expect(d.account.email).toBe(B.email);
    expect(Object.keys(d)).toEqual(expect.arrayContaining(['profile', 'preferences', 'privacy', 'study_sessions', 'records', 'coin_ledger', 'friends', 'blocked', 'reports_filed']));
    expect(JSON.stringify(d)).not.toContain(A.email);
    expect(JSON.stringify(d)).not.toContain(C.email);
  });
});
