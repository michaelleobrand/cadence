import { addDays, todayISO } from './dates';
import { createSeedState } from './seed';
import type { AppState, Friend, PlanEvent, SessionLog, Settings, StudyRoom, VinylRecord } from './types';
import { idleTimer, newId, pause, phaseDurationMs, start } from '../timer/timerCore';

export type Action =
  | { type: 'timer/start'; now: number }
  | { type: 'timer/pause'; now: number }
  | { type: 'timer/resume'; now: number }
  | { type: 'timer/stop' }
  | { type: 'timer/skip'; now: number }
  | { type: 'timer/complete'; sessionId: string; now: number }
  | { type: 'timer/dismiss' }
  | { type: 'settings/update'; patch: Partial<Settings> }
  | { type: 'event/toggle'; id: string }
  | { type: 'event/add'; event: Omit<PlanEvent, 'id' | 'done'> }
  | { type: 'event/update'; id: string; patch: Partial<PlanEvent> }
  | { type: 'event/delete'; id: string }
  | { type: 'plan/toggle'; id: string }
  | { type: 'plan/goal'; goal: string }
  | { type: 'friend/add'; name: string }
  | { type: 'room/create'; room: Omit<StudyRoom, 'id' | 'createdAt'> }
  | { type: 'room/delete'; id: string }
  | { type: 'store/buy'; id: string; price: number }
  | { type: 'store/equip'; id: string; slot: 'theme' | 'record' | 'profile' }
  | { type: 'course/answer'; qid: string; answer: string }
  | { type: 'course/completeLesson' }
  | { type: 'notifications/read' }
  | { type: 'reset' }
  /** Another tab saved newer state. */
  | { type: 'state/replace'; state: AppState }
  /** Server-confirmed account data replaces the local copy (signed-in only). */
  | { type: 'cloud/hydrate'; data: CloudHydrate }
  /** Join a shared study room: focus runs to the room's server-timed end. */
  | { type: 'timer/startShared'; sessionId: string; roomId: string; durationMs: number; runStartedAt: number }
  /** Sign-out: forget account data on this device and return to the guest prototype. */
  | { type: 'cloud/signedOut' };

export interface CloudHydrate {
  studentName?: string;
  records?: VinylRecord[];
  sessionLog?: SessionLog[];
  streak?: number;
  lastStudyDate?: string | null;
  coins?: number;
  owned?: string[];
  equipped?: AppState['store']['equipped'];
  settings?: Partial<Settings>;
}

const RECORD_TITLES = ['Practice Sets', 'Chain Rule', 'Mixed Questions', 'Review', 'Derivatives', 'Antiderivatives', 'Probability', 'Functions'];
const LABEL_COLORS = ['#e9c98f', '#d9a46f', '#c98c6c', '#b9b07f', '#e3b98a'];

/** Interface preferences that belong to the device rather than an account. */
function pickDeviceSettings(s: Settings): Partial<Settings> {
  return {
    reduceMotion: s.reduceMotion,
    paperTexture: s.paperTexture,
    sidebarPinned: s.sidebarPinned,
    sound: s.sound,
    volume: s.volume,
    uiSounds: s.uiSounds,
    ambience: s.ambience,
    ambienceVolume: s.ambienceVolume,
  };
}

/** Reacts to timer changes that affect which length is planned while idle. */
function syncIdleDuration(state: AppState): AppState {
  const t = state.timer;
  if (t.status !== 'idle') return state;
  return { ...state, timer: { ...t, durationMs: phaseDurationMs(t.phase, state.settings) } };
}

function awardFocusSession(state: AppState, now: number): AppState {
  const t = state.timer;
  if (state.awardedSessionIds.includes(t.sessionId)) return state;
  const today = todayISO(new Date(now));
  const plannedSeconds = Math.round(t.durationMs / 1000);
  const demo = plannedSeconds < 300;
  const minutes = demo ? Math.round(t.durationMs / 60_000) : Math.max(1, Math.round(t.durationMs / 60_000));
  const n = state.records.length;
  const record: VinylRecord = {
    id: newId('r'),
    sessionId: t.sessionId,
    earnedAt: now,
    minutes,
    title: `Side ${n % 2 ? 'B' : 'A'} · ${RECORD_TITLES[n % RECORD_TITLES.length]}`,
    labelColor: LABEL_COLORS[n % LABEL_COLORS.length],
    plannedSeconds,
    startedAt: t.firstStartedAt ?? now - t.durationMs,
    demo,
  };
  let streak = state.streak;
  let lastStudyDate = state.lastStudyDate;
  // Demo-length sessions never extend the streak.
  if (!demo && state.lastStudyDate !== today) {
    streak = state.lastStudyDate === addDays(today, -1) ? streak + 1 : 1;
    lastStudyDate = today;
  }
  return {
    ...state,
    records: [...state.records, record],
    sessionLog: [...state.sessionLog, { date: today, minutes, demo }],
    awardedSessionIds: [...state.awardedSessionIds.slice(-50), t.sessionId],
    streak,
    lastStudyDate,
    // Guest coins are local demo coins. Signed-in balances come from the server ledger.
    store: { ...state.store, coins: state.store.coins + (demo ? 0 : 20) },
  };
}

/** Moves the timer to the next interval after a focus or break ends. */
function nextInterval(state: AppState, now: number, outcome: 'completed' | 'skipped'): AppState {
  const t = state.timer;
  const s = state.settings;
  if (t.phase === 'focus') {
    const cycle = outcome === 'completed' ? t.cycle + 1 : t.cycle;
    const phase = cycle >= s.longBreakEvery ? 'longBreak' : 'shortBreak';
    let next = idleTimer(s, phase === 'longBreak' ? 0 : cycle, phase);
    next = { ...next, lastOutcome: outcome };
    if (s.autoStart) next = { ...start(next, now), lastOutcome: outcome };
    return { ...state, timer: next };
  }
  // A break ended: back to a fresh focus interval, waiting for the student.
  let next = { ...idleTimer(s, t.cycle, 'focus'), lastOutcome: outcome };
  if (s.autoStart && outcome === 'completed') next = { ...start(next, now), lastOutcome: outcome };
  return { ...state, timer: next };
}

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'timer/start': {
      const fresh = state.timer.status === 'finished' ? idleTimer(state.settings, state.timer.cycle) : state.timer;
      const base = fresh.status === 'idle' ? { ...fresh, durationMs: phaseDurationMs(fresh.phase, state.settings) } : fresh;
      return { ...state, timer: start(base, action.now) };
    }
    case 'timer/pause':
      return { ...state, timer: pause(state.timer, action.now) };
    case 'timer/resume':
      return state.timer.status === 'paused' ? { ...state, timer: start(state.timer, action.now) } : state;
    case 'timer/stop':
      // Stopping early never awards a session.
      return { ...state, timer: { ...idleTimer(state.settings, state.timer.cycle), lastOutcome: 'stopped' } };
    case 'timer/skip':
      return nextInterval(state, action.now, 'skipped');
    case 'timer/complete': {
      const t = state.timer;
      if (t.sessionId !== action.sessionId || t.status !== 'running') return state;
      const awarded = t.phase === 'focus' ? awardFocusSession(state, action.now) : state;
      return nextInterval(awarded, action.now, 'completed');
    }
    case 'timer/dismiss':
      return { ...state, timer: { ...state.timer, lastOutcome: null } };
    case 'settings/update':
      return syncIdleDuration({ ...state, settings: { ...state.settings, ...action.patch } });
    case 'event/toggle':
      return { ...state, events: state.events.map((e) => (e.id === action.id ? { ...e, done: !e.done } : e)) };
    case 'event/add':
      return { ...state, events: [...state.events, { ...action.event, id: newId('e'), done: false }] };
    case 'event/update':
      return { ...state, events: state.events.map((e) => (e.id === action.id ? { ...e, ...action.patch } : e)) };
    case 'event/delete':
      return { ...state, events: state.events.filter((e) => e.id !== action.id) };
    case 'plan/toggle':
      return { ...state, sessionPlan: state.sessionPlan.map((p) => (p.id === action.id ? { ...p, done: !p.done } : p)) };
    case 'plan/goal':
      return { ...state, focusGoal: action.goal };
    case 'friend/add': {
      const friend: Friend = {
        id: newId('f'), name: action.name, presence: 'offline', statusText: 'Request pending (demo)',
        streak: 0, subject: 'Methods', progress: 0, addedLocally: true,
      };
      return { ...state, friends: [...state.friends, friend] };
    }
    case 'room/create':
      return { ...state, rooms: [{ ...action.room, id: newId('room'), createdAt: Date.now() }, ...state.rooms] };
    case 'room/delete':
      return { ...state, rooms: state.rooms.filter((r) => r.id !== action.id) };
    case 'store/buy': {
      if (state.store.owned.includes(action.id) || state.store.coins < action.price) return state;
      return { ...state, store: { ...state.store, coins: state.store.coins - action.price, owned: [...state.store.owned, action.id] } };
    }
    case 'store/equip':
      if (!state.store.owned.includes(action.id)) return state;
      return { ...state, store: { ...state.store, equipped: { ...state.store.equipped, [action.slot]: action.id } } };
    case 'course/answer':
      return { ...state, courses: { ...state.courses, lessonAnswers: { ...state.courses.lessonAnswers, [action.qid]: action.answer } } };
    case 'course/completeLesson':
      if (state.courses.lessonCompleted) return state;
      return { ...state, courses: { ...state.courses, lessonCompleted: true, methods: Math.min(100, state.courses.methods + 3) } };
    case 'notifications/read':
      return { ...state, notificationsRead: true };
    case 'reset':
      return createSeedState();
    case 'state/replace':
      return action.state;
    case 'cloud/hydrate': {
      const d = action.data;
      return syncIdleDuration({
        ...state,
        studentName: d.studentName ?? state.studentName,
        records: d.records ?? state.records,
        sessionLog: d.sessionLog ?? state.sessionLog,
        streak: d.streak ?? state.streak,
        lastStudyDate: d.lastStudyDate !== undefined ? d.lastStudyDate : state.lastStudyDate,
        settings: d.settings ? { ...state.settings, ...d.settings } : state.settings,
        store: {
          coins: d.coins ?? state.store.coins,
          owned: d.owned ?? state.store.owned,
          equipped: d.equipped ?? state.store.equipped,
        },
        friends: [],
        rooms: [],
      });
    }
    case 'cloud/signedOut': {
      const fresh = createSeedState();
      return { ...fresh, settings: { ...fresh.settings, ...pickDeviceSettings(state.settings) } };
    }
    case 'timer/startShared': {
      const base = idleTimer(state.settings, state.timer.phase === 'focus' ? state.timer.cycle : 0, 'focus');
      return {
        ...state,
        timer: { ...base, sessionId: action.sessionId, roomId: action.roomId, durationMs: action.durationMs,
          status: 'running', runStartedAt: action.runStartedAt, firstStartedAt: action.runStartedAt, accumulatedMs: 0 },
      };
    }
    default:
      return state;
  }
}
