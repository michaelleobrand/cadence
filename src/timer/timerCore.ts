// Pure, timestamp-based timer maths. No intervals are trusted for elapsed time:
// elapsed is always derived from Date.now() and banked segments, so ticks can
// drift, tabs can sleep and the page can reload without losing accuracy.
import type { Phase, Settings, TimerState } from '../state/types';

export const DEMO_FOCUS_MS = 10_000;

/** RFC 4122 v4 id; session ids double as server idempotency keys. */
export function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  const b = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = b.map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function newId(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function phaseDurationMs(phase: Phase, s: Settings): number {
  if (phase === 'focus') return s.demoDuration ? DEMO_FOCUS_MS : s.focusMinutes * 60_000;
  if (phase === 'shortBreak') return s.demoDuration ? 5_000 : s.shortBreakMinutes * 60_000;
  return s.demoDuration ? 8_000 : s.longBreakMinutes * 60_000;
}

export function idleTimer(s: Settings, cycle = 0, phase: Phase = 'focus'): TimerState {
  return {
    phase,
    status: 'idle',
    durationMs: phaseDurationMs(phase, s),
    accumulatedMs: 0,
    runStartedAt: null,
    sessionId: uuid(),
    cycle,
    lastOutcome: null,
    firstStartedAt: null,
    roomId: null,
  };
}

export function elapsedMs(t: TimerState, now: number): number {
  const live = t.status === 'running' && t.runStartedAt != null ? now - t.runStartedAt : 0;
  return Math.min(t.durationMs, Math.max(0, t.accumulatedMs + live));
}

export function remainingMs(t: TimerState, now: number): number {
  return Math.max(0, t.durationMs - elapsedMs(t, now));
}

export function progress(t: TimerState, now: number): number {
  return t.durationMs > 0 ? elapsedMs(t, now) / t.durationMs : 0;
}

export function isDue(t: TimerState, now: number): boolean {
  return t.status === 'running' && elapsedMs(t, now) >= t.durationMs;
}

export function start(t: TimerState, now: number): TimerState {
  if (t.status === 'running') return t;
  return { ...t, status: 'running', runStartedAt: now, lastOutcome: null, firstStartedAt: t.firstStartedAt ?? now };
}

export function pause(t: TimerState, now: number): TimerState {
  if (t.status !== 'running') return t;
  return { ...t, status: 'paused', accumulatedMs: elapsedMs(t, now), runStartedAt: null };
}

export function formatClock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export const phaseLabel: Record<Phase, string> = {
  focus: 'Focus Session',
  shortBreak: 'Short Break',
  longBreak: 'Long Break',
};
