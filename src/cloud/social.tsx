import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, type FriendRequests, type FriendView, type LeaderboardEntry, type RoomView } from './api';
import { useCloud, type NudgeKind } from './sync';
import { useAppState, useDispatch } from '../state/store';
import { useToast } from '../components/toast';
import { uuid } from '../timer/timerCore';

interface SocialCtx {
  ready: boolean;
  friends: FriendView[];
  requests: FriendRequests;
  rooms: RoomView[];
  leaderboard: LeaderboardEntry[];
  refresh: (what?: NudgeKind | 'leaderboard') => Promise<void>;
  /** Join (or rejoin) a running room's synchronised timer. */
  joinRoomTimer: (room: RoomView) => void;
}

const EMPTY: FriendRequests = { incoming: [], outgoing: [], invites: [] };
const Ctx = createContext<SocialCtx>({ ready: false, friends: [], requests: EMPTY, rooms: [], leaderboard: [], refresh: async () => {}, joinRoomTimer: () => {} });
export const useSocial = () => useContext(Ctx);

export function SocialProvider({ children }: { children: ReactNode }) {
  const cloud = useCloud();
  const { timer } = useAppState();
  const dispatch = useDispatch();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [friends, setFriends] = useState<FriendView[]>([]);
  const [requests, setRequests] = useState<FriendRequests>(EMPTY);
  const [rooms, setRooms] = useState<RoomView[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async (what: NudgeKind | 'leaderboard' = 'all') => {
    if (!cloud.active) return;
    const jobs: Promise<unknown>[] = [];
    if (what === 'all' || what === 'friends' || what === 'presence' || what === 'activity') jobs.push(api.friends().then(setFriends));
    if (what === 'all' || what === 'requests' || what === 'friends') jobs.push(api.requests().then(setRequests));
    if (what === 'all' || what === 'rooms' || what === 'friends') jobs.push(api.rooms().then(setRooms));
    if (what === 'all' || what === 'leaderboard' || what === 'activity' || what === 'friends') jobs.push(api.leaderboard().then((l) => setLeaderboard(l.entries)));
    await Promise.allSettled(jobs);
    setReady(true);
  }, [cloud.active]);

  // Debounce bursts of nudges per kind.
  const timers = useRef<Record<string, number>>({});
  useEffect(() => {
    if (!cloud.active) { setFriends([]); setRequests(EMPTY); setRooms([]); setLeaderboard([]); setReady(false); return; }
    void refresh('all');
    return cloud.onNudge((kind) => {
      window.clearTimeout(timers.current[kind]);
      timers.current[kind] = window.setTimeout(() => void refresh(kind), 350);
    });
  }, [cloud.active, cloud.onNudge, refresh]);

  const joinRoomTimer = useCallback((room: RoomView) => {
    if (room.status !== 'running' || !room.starts_at || !room.ends_at) return;
    const localNow = Date.now();
    const serverNow = localNow + cloud.clockOffset;
    const startsAt = Date.parse(room.starts_at);
    const endsAt = Date.parse(room.ends_at);
    const startServer = Math.max(serverNow, startsAt);
    const durationMs = endsAt - startServer;
    if (durationMs < (room.planned_seconds < 300 ? 3_000 : 300_000)) { toast('This shared session is nearly over.'); return; }
    dispatch({ type: 'timer/startShared', sessionId: uuid(), roomId: room.id, durationMs, runStartedAt: startServer - cloud.clockOffset });
  }, [cloud.clockOffset, dispatch, toast]);

  // When the host starts a room you've joined, your timer starts with everyone else's.
  const autoJoined = useRef(new Set<string>());
  useEffect(() => {
    for (const r of rooms) {
      if (r.status !== 'running' || r.my_state !== 'joined' || r.my_session_id || autoJoined.current.has(r.id)) continue;
      if (timer.roomId === r.id) continue;
      const busy = timer.status === 'running' || timer.status === 'paused';
      autoJoined.current.add(r.id);
      if (busy) { toast(`“${r.title}” has started. Open Study Together to join when you’re ready.`); continue; }
      joinRoomTimer(r);
      toast(`“${r.title}” has started. Studying together now.`);
      if (location.pathname === '/friends') navigate('/focus');
    }
  }, [rooms, timer.roomId, timer.status, joinRoomTimer, toast, navigate, location.pathname]);

  const value = useMemo(() => ({ ready, friends, requests, rooms, leaderboard, refresh, joinRoomTimer }), [ready, friends, requests, rooms, leaderboard, refresh, joinRoomTimer]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Friends you can currently see as online, studying or on a break. */
export function onlineCount(friends: FriendView[]): number {
  return friends.filter((f) => f.status && f.status !== 'offline').length;
}
