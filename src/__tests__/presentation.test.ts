import { describe, expect, it } from 'vitest';
import { INTERRUPTION_GRACE_MS, interruptionPauseAt, isCompact, nextPresentation, pauseOnClose, sessionGone, type Presentation, type PresentationEvent } from '../compact/presentation';
import { reducer } from '../state/reducer';
import { createSeedState } from '../state/seed';
import { elapsedMs } from '../timer/timerCore';

const T0 = new Date(2026, 11, 7, 10, 0, 0).getTime();
const run = (p: Presentation, ...events: PresentationEvent['type'][]) => events.reduce((acc, type) => nextPresentation(acc, { type } as PresentationEvent), p);

describe('presentation state machine', () => {
  it('opens compact as a floating window, or falls back in-app', () => {
    expect(run('immersive', 'requestCompact')).toBe('openingCompact');
    expect(run('immersive', 'requestCompact', 'pipOpened')).toBe('compactPip');
    expect(run('immersive', 'requestCompact', 'pipFailed')).toBe('compactInApp');
  });
  it('ignores repeated requests while one is in flight or showing', () => {
    expect(run('immersive', 'requestCompact', 'requestCompact')).toBe('openingCompact');
    expect(run('compactPip', 'requestCompact')).toBe('compactPip');
    // the in-app card may retry a floating window from a fresh click
    expect(run('compactInApp', 'requestCompact', 'pipOpened')).toBe('compactPip');
  });
  it('returns through an intentional state, and close goes straight back', () => {
    expect(run('compactPip', 'expand')).toBe('returning');
    expect(run('compactPip', 'expand', 'closed')).toBe('returning'); // expand's own window close is not a dismissal
    expect(run('compactPip', 'expand', 'returned')).toBe('immersive');
    expect(run('compactInApp', 'closed')).toBe('immersive');
    expect(run('compactPip', 'sessionEnded')).toBe('immersive');
    expect(run('immersive', 'expand', 'returned', 'closed')).toBe('immersive');
  });
  it('knows which states are compact', () => {
    expect(isCompact('compactPip') && isCompact('compactInApp')).toBe(true);
    expect(isCompact('openingCompact') || isCompact('returning') || isCompact('immersive')).toBe(false);
  });
});

describe('interruption and close rules', () => {
  const running = () => {
    const s = createSeedState(new Date(T0));
    return reducer(s, { type: 'timer/start', now: T0 }).timer;
  };
  const base = { presentation: 'immersive' as Presentation, onFocusScreen: true };

  it('pauses only after the grace period, backdated to when the student left', () => {
    const t = running();
    const left = T0 + 60_000;
    expect(interruptionPauseAt({ ...base, timer: t, hiddenSince: left, now: left + INTERRUPTION_GRACE_MS - 1 })).toBeNull();
    expect(interruptionPauseAt({ ...base, timer: t, hiddenSince: left, now: left + INTERRUPTION_GRACE_MS })).toBe(left);
  });
  it('never pauses an intentional compact transition, other pages, breaks or room timers', () => {
    const t = running();
    const args = { timer: t, hiddenSince: T0 + 1000, now: T0 + 60_000 };
    for (const p of ['openingCompact', 'compactPip', 'compactInApp', 'returning'] as Presentation[]) {
      expect(interruptionPauseAt({ ...args, presentation: p, onFocusScreen: true })).toBeNull();
    }
    expect(interruptionPauseAt({ ...args, presentation: 'immersive', onFocusScreen: false })).toBeNull();
    expect(interruptionPauseAt({ ...base, ...args, timer: { ...t, phase: 'shortBreak' } })).toBeNull();
    expect(interruptionPauseAt({ ...base, ...args, timer: { ...t, roomId: 'room-1' } })).toBeNull();
  });
  it('does not pause a session that auto-started while the student was away', () => {
    const t = running();
    expect(interruptionPauseAt({ ...base, timer: t, hiddenSince: T0 - 10_000, now: T0 + 60_000 })).toBeNull();
  });
  it('closing compact pauses active focus only', () => {
    const t = running();
    expect(pauseOnClose(t)).toBe(true);
    expect(pauseOnClose({ ...t, phase: 'longBreak' })).toBe(false);
    expect(pauseOnClose({ ...t, status: 'paused' })).toBe(false);
  });
  it('treats stop and reset as the session going away, but not a phase change', () => {
    const t = running();
    expect(sessionGone(t)).toBe(false);
    expect(sessionGone({ ...t, status: 'idle', lastOutcome: 'stopped' })).toBe(true);
    expect(sessionGone({ ...t, status: 'idle', lastOutcome: null })).toBe(true);
    expect(sessionGone({ ...t, status: 'idle', lastOutcome: 'completed' })).toBe(false);
  });
});

describe('one session across presentations', () => {
  it('keeps the same session id and timestamp-based time through compact pause/resume', () => {
    let s = createSeedState(new Date(T0));
    s = { ...s, settings: { ...s.settings, demoDuration: false } };
    s = reducer(s, { type: 'timer/start', now: T0 });
    const id = s.timer.sessionId;
    // Interruption pause backdated to when they left, then resume from compact.
    s = reducer(s, { type: 'timer/pause', now: T0 + 10 * 60_000 });
    s = reducer(s, { type: 'timer/pause', now: T0 + 11 * 60_000 }); // a second pause changes nothing
    expect(elapsedMs(s.timer, T0 + 30 * 60_000)).toBe(10 * 60_000);
    s = reducer(s, { type: 'timer/resume', now: T0 + 20 * 60_000 });
    expect(s.timer.sessionId).toBe(id);
    expect(elapsedMs(s.timer, T0 + 25 * 60_000)).toBe(15 * 60_000);
  });
  it('awards a completed session exactly once even if completion is reported twice', () => {
    let s = createSeedState(new Date(T0));
    s = { ...s, settings: { ...s.settings, demoDuration: false, autoStart: false } };
    s = reducer(s, { type: 'timer/start', now: T0 });
    const id = s.timer.sessionId;
    const records = s.records.length, coins = s.store.coins;
    const done = T0 + s.timer.durationMs;
    s = reducer(s, { type: 'timer/complete', sessionId: id, now: done });
    s = reducer(s, { type: 'timer/complete', sessionId: id, now: done + 500 });
    expect(s.records.length).toBe(records + 1);
    expect(s.store.coins).toBe(coins + 20);
  });
  it('a stop from compact awards nothing', () => {
    let s = createSeedState(new Date(T0));
    s = reducer(s, { type: 'timer/start', now: T0 });
    const records = s.records.length, coins = s.store.coins;
    s = reducer(s, { type: 'timer/stop' });
    expect(s.records.length).toBe(records);
    expect(s.store.coins).toBe(coins);
    expect(sessionGone(s.timer)).toBe(true);
  });
});
