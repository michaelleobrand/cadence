import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { reset, rpc, signIn, sleep, type Identity } from './helpers';

let A: Identity; let B: Identity; let C: Identity;
const channels: { who: Identity; ch: RealtimeChannel }[] = [];

async function subscribe(who: Identity, topic: string): Promise<{ status: string; events: any[]; ch: RealtimeChannel }> {
  await who.client.realtime.setAuth();
  const events: any[] = [];
  const ch = who.client.channel(topic, { config: { private: true } });
  ch.on('broadcast', { event: 'nudge' }, ({ payload }) => events.push(payload));
  const status = await new Promise<string>((resolve) => {
    const t = setTimeout(() => resolve('TIMEOUT'), 15_000);
    ch.subscribe((s) => { if (s !== 'CLOSED') { clearTimeout(t); resolve(s); } });
  });
  channels.push({ who, ch });
  return { status, events, ch };
}

beforeAll(async () => {
  [A, B, C] = await Promise.all([signIn('alpha'), signIn('bravo'), signIn('charlie')]);
  await reset(A, [B, C]); await reset(B, [A, C]); await reset(C, [A, B]);
});
afterAll(async () => { for (const { who, ch } of channels) await who.client.removeChannel(ch); });

describe('private realtime channels', () => {
  it('delivers content-free nudges to the right user only', async () => {
    const mine = await subscribe(B, `user:${B.id}`);
    expect(mine.status).toBe('SUBSCRIBED');
    await rpc(A, 'send_friend_request', { p_username: 'test_bravo' });
    for (let i = 0; i < 30 && mine.events.length === 0; i++) await sleep(300);
    expect(mine.events[0]).toEqual({ kind: 'requests' });   // no names, ids or study data
  });
  it('refuses to let one student listen to another’s channel', async () => {
    const snoop = await subscribe(C, `user:${B.id}`);
    expect(snoop.status).not.toBe('SUBSCRIBED');
  });
  it('studying status reaches friends in real time (via nudge + privacy-filtered read)', async () => {
    const req = (await rpc(B, 'get_friend_requests')).incoming.find((r: any) => r.username === 'test_alpha');
    await rpc(B, 'respond_friend_request', { p_request_id: req.id, p_accept: true });
    await B.client.from('privacy_settings').update({ share_online: true, share_studying: true }).eq('user_id', B.id);
    const aChan = await subscribe(A, `user:${A.id}`);
    expect(aChan.status).toBe('SUBSCRIBED');
    aChan.events.length = 0;
    await rpc(B, 'heartbeat', { p_tab_id: 'tab-rt-bravo-01', p_status: 'studying' });
    for (let i = 0; i < 30 && !aChan.events.some((e) => e.kind === 'presence'); i++) await sleep(300);
    expect(aChan.events.some((e) => e.kind === 'presence')).toBe(true);
    const fb = (await rpc<any[]>(A, 'get_friends')).find((f) => f.user_id === B.id);
    expect(fb.status).toBe('studying');
    await rpc(B, 'go_offline', { p_tab_id: 'tab-rt-bravo-01' });
  });
  it('room channels admit members only', async () => {
    const room = await rpc(A, 'create_room', { p_title: 'RT room', p_planned_seconds: 300, p_invitees: [B.id] });
    const member = await subscribe(B, `room:${room.room_id}`);
    expect(member.status).toBe('SUBSCRIBED');
    const outsider = await subscribe(C, `room:${room.room_id}`);
    expect(outsider.status).not.toBe('SUBSCRIBED');
    await rpc(A, 'leave_room', { p_room_id: room.room_id });
  });
});
