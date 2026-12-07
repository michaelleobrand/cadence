import { describe, expect, it } from 'vitest';
import { elapsedMs, formatClock, idleTimer, pause, remainingMs, start } from '../timer/timerCore';
import { reducer } from '../state/reducer';
import { createSeedState, defaultSettings } from '../state/seed';

const T0 = new Date(2026, 11, 5, 10, 0, 0).getTime();

describe('timer core', () => {
  it('derives elapsed time from timestamps and freezes while paused', () => {
    let t = start(idleTimer(defaultSettings), T0);
    expect(elapsedMs(t, T0 + 5_000)).toBe(5_000);
    t = pause(t, T0 + 5_000);
    expect(elapsedMs(t, T0 + 60_000)).toBe(5_000);
    t = start(t, T0 + 60_000);
    expect(elapsedMs(t, T0 + 62_000)).toBe(7_000);
    expect(remainingMs(t, T0 + 62_000)).toBe(45 * 60_000 - 7_000);
  });
  it('formats the clock', () => {
    expect(formatClock(45 * 60_000)).toBe('45:00');
    expect(formatClock(9_100)).toBe('00:10');
    expect(formatClock(90 * 60_000)).toBe('1:30:00');
  });
});

describe('session reducer', () => {
  const seeded = () => {
    const s = createSeedState(new Date(T0));
    return { ...s, settings: { ...s.settings, demoDuration: true } };
  };

  it('awards a completed focus session exactly once and starts a break', () => {
    let s = reducer(seeded(), { type: 'settings/update', patch: {} });
    s = reducer(s, { type: 'timer/start', now: T0 });
    const id = s.timer.sessionId;
    const records = s.records.length;
    s = reducer(s, { type: 'timer/complete', sessionId: id, now: T0 + 10_000 });
    expect(s.records.length).toBe(records + 1);
    expect(s.timer.phase).toBe('shortBreak');
    const again = reducer(s, { type: 'timer/complete', sessionId: id, now: T0 + 11_000 });
    expect(again.records.length).toBe(records + 1);
  });

  it('never awards a stopped or skipped session', () => {
    let s = reducer(seeded(), { type: 'timer/start', now: T0 });
    const records = s.records.length;
    s = reducer(s, { type: 'timer/stop' });
    expect(s.records.length).toBe(records);
    expect(s.timer.status).toBe('idle');
    s = reducer(s, { type: 'timer/start', now: T0 });
    s = reducer(s, { type: 'timer/skip', now: T0 + 3_000 });
    expect(s.records.length).toBe(records);
    expect(s.timer.phase).toBe('shortBreak');
  });

  it('uses the focus length from settings', () => {
    let s = createSeedState(new Date(T0));
    s = reducer(s, { type: 'settings/update', patch: { focusMinutes: 25 } });
    expect(s.timer.durationMs).toBe(25 * 60_000);
  });
});
