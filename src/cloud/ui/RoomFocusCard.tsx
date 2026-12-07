import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { supabase } from '../client';
import { useAuth } from '../auth';
import { useSocial } from '../social';
import { avatarArt } from '../avatars';
import { Avatar } from '../../components/ui';
import { useAppState } from '../../state/store';

/**
 * Live "here now" for a shared room, over a private Realtime channel that only
 * the room's members are authorised to join. Payloads carry only user ids.
 */
export function useRoomPresence(roomId: string | null | undefined): Set<string> {
  const auth = useAuth();
  const [here, setHere] = useState<Set<string>>(new Set());
  useEffect(() => {
    const sb = supabase;
    if (!sb || !roomId || !auth.userId) { setHere(new Set()); return; }
    let cancelled = false;
    const ch = sb.channel(`room:${roomId}`, { config: { private: true, presence: { key: auth.userId } } });
    ch.on('presence', { event: 'sync' }, () => {
      if (!cancelled) setHere(new Set(Object.keys(ch.presenceState())));
    });
    void sb.realtime.setAuth().then(() => {
      if (cancelled) return;
      ch.subscribe((status) => { if (status === 'SUBSCRIBED') void ch.track({ at: Date.now() }); });
    });
    return () => { cancelled = true; void sb.removeChannel(ch); };
  }, [roomId, auth.userId]);
  return here;
}

export function RoomFocusCard() {
  const { timer } = useAppState();
  const social = useSocial();
  const room = social.rooms.find((r) => r.id === timer.roomId);
  const here = useRoomPresence(room && room.status === 'running' ? room.id : null);
  if (!room) return null;
  const people = room.members.filter((m) => !m.hidden && m.state !== 'invited');
  const hidden = room.members.filter((m) => m.hidden && m.state !== 'invited').length;
  return (
    <section className="focus-card room-focus-card" aria-label="Studying together">
      <div className="focus-card-title">
        <Users aria-hidden="true" strokeWidth={1.7} />
        <h2>{room.title}</h2>
      </div>
      <ul className="room-focus-people">
        {people.map((m, i) => (
          <li key={m.user_id ?? i} title={m.state === 'completed' ? 'Finished' : m.user_id && here.has(m.user_id) ? 'Here now' : 'Away'}>
            <Avatar name={m.display_name ?? '?'} {...avatarArt(m.avatar_key)} size="sm" />
            <span>{m.is_me ? 'You' : m.display_name}</span>
            <span className={`here-dot ${m.state === 'completed' ? 'is-done' : m.user_id && here.has(m.user_id) ? 'is-here' : ''}`} aria-label={m.state === 'completed' ? 'finished' : m.user_id && here.has(m.user_id) ? 'here now' : 'away'} />
          </li>
        ))}
        {hidden > 0 && <li className="muted">+{hidden} more</li>}
      </ul>
    </section>
  );
}
