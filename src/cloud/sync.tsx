import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL, supabase } from './client';
import { api, updateOwnRow, type Summary } from './api';
import { useAuth } from './auth';
import { CloudError, friendlyError } from './errors';
import { loadOps, loadSync, pushOp, removeOp, replaceOp, setSync, withLock, type OutboxOp } from './outbox';
import { useAppState, useDispatch } from '../state/store';
import type { AppState, Settings, VinylRecord } from '../state/types';
import type { CloudHydrate } from '../state/reducer';
import { useToast } from '../components/toast';
import { elapsedMs } from '../timer/timerCore';

export type NudgeKind = 'friends' | 'presence' | 'activity' | 'requests' | 'rooms' | 'all';
type Listener = (kind: NudgeKind) => void;

interface CloudCtx {
  /** Signed in with a profile and syncing. */
  active: boolean;
  online: boolean;
  pending: number;
  /** server time - local time, in ms. */
  clockOffset: number;
  onNudge: (fn: Listener) => () => void;
  flush: () => void;
}

const Ctx = createContext<CloudCtx>({ active: false, online: true, pending: 0, clockOffset: 0, onNudge: () => () => {}, flush: () => {} });
export const useCloud = () => useContext(Ctx);

const TAB_ID = (() => {
  try {
    const k = 'cadence.tab';
    let id = sessionStorage.getItem(k);
    if (!id) { id = `tab-${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`; sessionStorage.setItem(k, id); }
    return id;
  } catch { return `tab-${Math.random().toString(36).slice(2, 14)}`; }
})();

const importKey = (uid: string) => `cadence.import.${uid}`;

/** Guest records that are genuine study: not seeded samples, not demo-length, not already in an account. */
export function importableRecords(records: VinylRecord[]): VinylRecord[] {
  return records.filter((r) => !r.sessionId.startsWith('seed-') && !r.id.startsWith('r-seed-') && !r.cloud
    && !r.demo && (r.plannedSeconds == null || r.plannedSeconds >= 300) && r.minutes >= 5);
}

export function loadImportState(uid: string): { decided: boolean; candidates: { ref: string; minutes: number; earned_at: number }[] } {
  try { return JSON.parse(localStorage.getItem(importKey(uid)) ?? '') ; } catch { return { decided: false, candidates: [] }; }
}
export function saveImportState(uid: string, v: { decided: boolean; candidates: { ref: string; minutes: number; earned_at: number }[] }) {
  try { localStorage.setItem(importKey(uid), JSON.stringify(v)); } catch { /* ignore */ }
}

const UI_KEYS = ['language', 'autoStart', 'sound', 'volume', 'uiSounds', 'ambience', 'ambienceVolume', 'musicSource', 'musicLink', 'musicTitle', 'demoDuration', 'reduceMotion', 'paperTexture', 'sidebarPinned', 'notifyReminders', 'notifyFriends', 'notifyTests'] as const;

function prefsFromSettings(s: Settings) {
  const ui: Record<string, unknown> = {};
  for (const k of UI_KEYS) ui[k] = s[k];
  return {
    time_zone: s.timeZone, week_start: s.weekStart, focus_minutes: s.focusMinutes, short_break_minutes: s.shortBreakMinutes,
    long_break_minutes: s.longBreakMinutes, long_break_every: s.longBreakEvery, weekly_goal: s.weeklyGoal, ui,
  };
}

function settingsFromPrefs(p: Summary['preferences']): Partial<Settings> {
  const out: Partial<Settings> = {
    timeZone: p.time_zone, weekStart: p.week_start, focusMinutes: p.focus_minutes, shortBreakMinutes: p.short_break_minutes,
    longBreakMinutes: p.long_break_minutes, longBreakEvery: p.long_break_every, weeklyGoal: p.weekly_goal,
  };
  const ui = (p.ui ?? {}) as Record<string, unknown>;
  for (const k of UI_KEYS) if (k in ui) (out as Record<string, unknown>)[k] = ui[k];
  return out;
}

function toHydrate(s: Summary, local: AppState, keepLocal: VinylRecord[]): CloudHydrate {
  const serverIds = new Set(s.records.map((r) => r.session_id));
  const records: VinylRecord[] = s.records.map((r) => ({
    id: r.id, sessionId: r.session_id, earnedAt: Date.parse(r.earned_at), minutes: r.minutes, title: r.title,
    labelColor: r.label_color, demo: r.is_demo, cloud: 'synced',
  }));
  const pendingLocal = keepLocal.filter((r) => !serverIds.has(r.sessionId)).map((r) => ({ ...r, cloud: 'pending' as const }));
  const pendingLog = pendingLocal.map((r) => ({ date: new Date(r.earnedAt).toLocaleDateString('en-CA'), minutes: r.minutes, demo: r.demo }));
  return {
    studentName: s.profile.display_name ?? s.profile.username ?? local.studentName,
    records: [...records, ...pendingLocal].sort((a, b) => a.earnedAt - b.earnedAt),
    sessionLog: [...s.session_log.map((l) => ({ date: l.date, minutes: l.minutes, demo: l.is_demo })), ...pendingLog],
    streak: s.streak,
    lastStudyDate: s.last_study_date,
    coins: s.coins,
    owned: s.owned,
    equipped: {
      theme: s.preferences.equipped_theme ?? undefined,
      record: s.preferences.equipped_record ?? undefined,
      profile: s.preferences.equipped_profile ?? undefined,
    },
    settings: settingsFromPrefs(s.preferences),
  };
}

export function CloudProvider({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const state = useAppState();
  const dispatch = useDispatch();
  const toast = useToast();
  const uid = auth.status === 'ready' ? auth.userId : null;
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const [pending, setPending] = useState(0);
  const [clockOffset, setClockOffset] = useState(0);
  const listeners = useRef(new Set<Listener>());
  const stateRef = useRef(state);
  stateRef.current = state;

  const emit = useCallback((k: NudgeKind) => { for (const l of listeners.current) l(k); }, []);
  const onNudge = useCallback((fn: Listener) => { listeners.current.add(fn); return () => { listeners.current.delete(fn); }; }, []);

  const noteServerTime = useCallback((serverNow: string | undefined, sentAt: number) => {
    if (!serverNow) return;
    const now = Date.now();
    setClockOffset(Date.parse(serverNow) - (sentAt + now) / 2);
  }, []);

  // --- connectivity ----------------------------------------------------------
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);

  // --- sign-out: account data leaves this device -----------------------------
  useEffect(() => {
    const k = 'cadence.lastAccount';
    try {
      if (uid) { localStorage.setItem(k, uid); return; }
      if (auth.status === 'guest' && localStorage.getItem(k)) {
        localStorage.removeItem(k);
        dispatch({ type: 'cloud/signedOut' });
      }
    } catch { /* storage unavailable */ }
  }, [uid, auth.status, dispatch]);

  // --- hydration from the server summary -------------------------------------
  const lastPushedPrefs = useRef('');
  useEffect(() => {
    if (!uid || !auth.summary) return;
    const s = stateRef.current;
    // Before replacing guest data, remember genuine local history the student may import.
    const imp = loadImportState(uid);
    if (!imp.decided && imp.candidates.length === 0) {
      const cands = importableRecords(s.records).map((r) => ({ ref: r.sessionId, minutes: r.minutes, earned_at: r.earnedAt }));
      saveImportState(uid, { decided: cands.length === 0, candidates: cands });
    }
    const sync = loadSync(uid);
    const ops = loadOps(uid);
    const keep = s.records.filter((r) => r.cloud === 'pending' || (sync[r.sessionId] && sync[r.sessionId] !== 'done' && sync[r.sessionId] !== 'local') || ops.some((o) => o.id === r.sessionId));
    const h = toHydrate(auth.summary, s, keep);
    lastPushedPrefs.current = JSON.stringify(prefsFromSettings({ ...s.settings, ...h.settings }));
    dispatch({ type: 'cloud/hydrate', data: h });
  }, [uid, auth.summary, dispatch]);

  // --- outbox ----------------------------------------------------------------
  const retryTimer = useRef<number | undefined>(undefined);
  const backoff = useRef(0);
  const flushRef = useRef<() => void>(() => {});

  const execOp = useCallback(async (u: string, op: OutboxOp): Promise<string | null> => {
    if (op.kind === 'end') {
      await api.endSession(op.id, op.reason).catch((e) => { if (e instanceof CloudError && e.code === 'invalid_session') return; throw e; });
      return null;
    }
    if (op.kind === 'complete') {
      const sent = Date.now();
      try {
        const r = await api.completeSession(op.id, op.at);
        noteServerTime(r.server_now, sent);
        if (r.status === 'too_early' && (r.remaining_seconds ?? 0) <= 60) throw new CloudError('network', true, 'retry shortly');
        if (r.status === 'completed') return r.coins_awarded ? `Session saved. +${r.coins_awarded} coins.` : 'Session saved to your account.';
        if (r.status === 'already_completed') return null;
        return 'This session couldn’t be verified, so it wasn’t added to your account.';
      } catch (e) {
        if (e instanceof CloudError && e.code === 'invalid_session') {
          // The start never reached the server: reconcile as an offline session instead.
          replaceOp(u, op, { kind: 'offline', id: op.id, planned: op.planned, startedAt: op.startedAt, completedAt: op.at });
          throw new CloudError('requeued', true);
        }
        throw e;
      }
    }
    const r = await api.recordOffline(op.id, op.planned, op.startedAt, op.completedAt);
    if (r.status === 'active') {
      replaceOp(u, op, { kind: 'complete', id: op.id, at: op.completedAt, planned: op.planned, startedAt: op.startedAt });
      throw new CloudError('requeued', true);
    }
    if (r.status === 'completed') return 'Offline session saved to your history. Coins are only earned for sessions timed online.';
    if (r.status === 'rejected') return 'An offline session couldn’t be added to your account.';
    return null;
  }, [noteServerTime]);

  const flush = useCallback(() => {
    if (!uid) return;
    window.clearTimeout(retryTimer.current);
    void withLock(`cadence-outbox-${uid}`, async () => {
      let changed = false;
      for (let guard = 0; guard < 50; guard++) {
        const ops = loadOps(uid);
        setPending(ops.length);
        if (!ops.length) break;
        const op = ops[0];
        try {
          const notice = await execOp(uid, op);
          removeOp(uid, op);
          setSync(uid, op.id, 'done');
          changed = true;
          backoff.current = 0;
          if (notice) toast(notice);
        } catch (e) {
          if (e instanceof CloudError && e.code === 'requeued') continue;
          if (e instanceof CloudError && e.network) {
            backoff.current = Math.min(backoff.current + 1, 5);
            const delay = [3, 6, 15, 30, 60, 90][backoff.current] * 1000;
            retryTimer.current = window.setTimeout(() => flushRef.current(), delay);
            break;
          }
          // A permanent refusal: drop the operation so the queue keeps moving.
          removeOp(uid, op);
          setSync(uid, op.id, 'done');
          toast(friendlyError(e));
        }
      }
      setPending(loadOps(uid).length);
      if (changed) await auth.refresh();
    });
  }, [uid, execOp, toast, auth]);
  flushRef.current = flush;

  useEffect(() => {
    if (!uid) return;
    flush();
    const onOnline = () => { backoff.current = 0; flush(); };
    window.addEventListener('online', onOnline);
    const onStorage = (e: StorageEvent) => { if (e.key === `cadence.outbox.${uid}`) setPending(loadOps(uid).length); };
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('storage', onStorage); window.clearTimeout(retryTimer.current); };
  }, [uid, flush]);

  // --- session lifecycle: mirror the local timer to the server -----------------
  const prevTimer = useRef(state.timer);
  useEffect(() => {
    const t = state.timer;
    const p = prevTimer.current;
    prevTimer.current = t;
    if (!uid) return;
    const sync = loadSync(uid);
    if (t.phase === 'focus' && t.status === 'running' && !sync[t.sessionId]) {
      const planned = Math.round(t.durationMs / 1000);
      // A timer already well under way (reconnected, or running from before sign-in)
      // cannot be verified against server time, so it reconciles as offline.
      if (!t.roomId && elapsedMs(t, Date.now()) > 5_000) {
        setSync(uid, t.sessionId, 'offline');
      } else {
        setSync(uid, t.sessionId, 'pending');
        const sent = Date.now();
        api.startSession(t.sessionId, planned, t.roomId).then((r) => {
          noteServerTime(r.server_now, sent);
          setSync(uid, t.sessionId, 'server');
        }).catch((e) => {
          setSync(uid, t.sessionId, e instanceof CloudError && e.network ? 'offline' : 'local');
          if (!(e instanceof CloudError && e.network)) toast(friendlyError(e));
        });
      }
    }
    if (p && p.phase === 'focus' && p.sessionId !== t.sessionId && (p.status === 'running' || p.status === 'paused')) {
      const completed = state.records.some((r) => r.sessionId === p.sessionId);
      const st = sync[p.sessionId];
      if (!completed && (st === 'server' || st === 'pending')) {
        pushOp(uid, { kind: 'end', id: p.sessionId, reason: t.lastOutcome === 'skipped' ? 'skipped' : 'stopped' });
        setSync(uid, p.sessionId, 'queued');
        flush();
      }
    }
  }, [state.timer, state.records, uid, flush, noteServerTime, toast]);

  // Completed locally: queue verification (online) or reconciliation (offline).
  useEffect(() => {
    if (!uid) return;
    const sync = loadSync(uid);
    let queued = false;
    for (const r of state.records) {
      const st = sync[r.sessionId];
      if (!st || st === 'queued' || st === 'done' || st === 'local') continue;
      const planned = r.plannedSeconds ?? r.minutes * 60;
      const startedAt = r.startedAt ?? r.earnedAt - planned * 1000;
      if (st === 'offline') pushOp(uid, { kind: 'offline', id: r.sessionId, planned, startedAt, completedAt: r.earnedAt });
      else pushOp(uid, { kind: 'complete', id: r.sessionId, at: r.earnedAt, planned, startedAt });
      setSync(uid, r.sessionId, 'queued');
      queued = true;
    }
    if (queued) flush();
  }, [state.records, uid, flush]);

  // --- preferences -------------------------------------------------------------
  useEffect(() => {
    if (!uid) return;
    const prefs = prefsFromSettings(state.settings);
    const json = JSON.stringify(prefs);
    if (json === lastPushedPrefs.current) return;
    const id = window.setTimeout(() => {
      updateOwnRow('user_preferences', uid, prefs).then(() => { lastPushedPrefs.current = json; }).catch(() => { /* retried on next change */ });
    }, 1200);
    return () => window.clearTimeout(id);
  }, [state.settings, uid]);

  // --- presence heartbeat --------------------------------------------------------
  const presenceStatus: 'online' | 'studying' | 'break' =
    state.timer.status === 'running' ? (state.timer.phase === 'focus' ? 'studying' : 'break') : 'online';
  useEffect(() => {
    if (!uid) return;
    let stopped = false;
    const beat = () => {
      const sent = Date.now();
      api.heartbeat(TAB_ID, presenceStatus).then((r) => { if (!stopped) noteServerTime(r.server_now, sent); }).catch(() => { /* offline: friends see us go stale */ });
    };
    beat();
    const id = window.setInterval(beat, 30_000);
    const onVis = () => { if (document.visibilityState === 'visible') beat(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { stopped = true; window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [uid, presenceStatus, noteServerTime, online]);

  // Tell the server this tab closed. keepalive lets the request outlive the page.
  useEffect(() => {
    if (!uid) return;
    const onHide = () => {
      const token = auth.session?.access_token;
      if (!token) return;
      try {
        void fetch(`${SUPABASE_URL}/rest/v1/rpc/go_offline`, {
          method: 'POST', keepalive: true,
          headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ p_tab_id: TAB_ID }),
        });
      } catch { /* best effort */ }
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, [uid, auth.session?.access_token]);

  // --- realtime: private, receive-only nudge channel ------------------------------
  useEffect(() => {
    const sb = supabase;
    if (!uid || !sb) return;
    let channel: RealtimeChannel | null = null;
    let cancelled = false;
    let wasSubscribed = false;
    (async () => {
      await sb.realtime.setAuth();
      if (cancelled) return;
      channel = sb.channel(`user:${uid}`, { config: { private: true } })
        .on('broadcast', { event: 'nudge' }, ({ payload }) => emit(((payload as { kind?: NudgeKind })?.kind ?? 'all')))
        .subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            // After a reconnect, anything may have changed while we were away.
            if (wasSubscribed) emit('all');
            wasSubscribed = true;
          }
        });
    })();
    // Fallback polling keeps presence fresh even if the socket is blocked.
    const poll = window.setInterval(() => emit('presence'), 60_000);
    return () => { cancelled = true; window.clearInterval(poll); if (channel) void sb.removeChannel(channel); };
  }, [uid, emit]);

  useEffect(() => { if (online && uid) emit('all'); }, [online, uid, emit]);

  const value = useMemo<CloudCtx>(() => ({ active: Boolean(uid), online, pending, clockOffset, onNudge, flush }), [uid, online, pending, clockOffset, onNudge, flush]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
