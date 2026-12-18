import { useEffect, useState } from 'react';
import { useAppState, useDispatch } from '../state/store';
import { elapsedMs, isDue, progress, remainingMs } from './timerCore';
import { cancelScheduledChime, chimeBooked, clearChime, playChime, scheduleChime } from './chime';
import { useOwnsSessionAudio } from '../audio/sessionAudio';
import { isReducedMotion } from '../state/selectors';

/**
 * The Focus turntable registers while mounted: there the completion chime waits until the
 * arm has lifted and settled on its rest, so the sound lands at the end of the motion.
 */
let focusStage = 0;
export function useFocusStageMarker(): void {
  useEffect(() => { focusStage++; return () => { focusStage--; }; }, []);
}
/** True while the Focus turntable is on screen (its tonearm makes the start/pause sounds). */
export function focusStageActive(): boolean {
  return focusStage > 0;
}
/** Seconds from the countdown reaching zero to the arm settling on its rest (lift + swing + lower). */
export const COMPLETION_SETTLE_SEC = 1.4;

/** First record, and every tenth after it, are milestones worth a slightly fuller reveal. */
export function isMilestoneRecord(count: number): boolean {
  return count === 1 || (count > 0 && count % 10 === 0);
}

const TICK_EVENT = 'cadence:tick';
/**
 * Asks every live timer view (and the root TimerEngine) to re-read the clock now.
 * The floating study companion calls this from its own, visible window so the
 * engine notices a finished interval promptly even while this tab is throttled
 * in the background. It never changes time: values are still derived from timestamps.
 */
export function nudgeTimers(): void {
  window.dispatchEvent(new Event(TICK_EVENT));
}

/** Re-renders on an interval while active. Values are derived from timestamps. */
export function useNow(active: boolean, intervalMs = 250): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    const onVis = () => setNow(Date.now());
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener(TICK_EVENT, onVis);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVis); window.removeEventListener(TICK_EVENT, onVis); };
  }, [active, intervalMs]);
  return now;
}

/** Live view of the shared timer. */
export function useTimerView() {
  const { timer } = useAppState();
  const now = useNow(timer.status === 'running');
  return {
    timer,
    now,
    elapsed: elapsedMs(timer, now),
    remaining: remainingMs(timer, now),
    progress: progress(timer, now),
  };
}

/**
 * Mounted once at the app root so sessions complete (and are awarded once)
 * whichever page is open, including right after a reload.
 */
export function TimerEngine() {
  const state = useAppState();
  const { timer, settings } = state;
  const reduce = isReducedMotion(state);
  const dispatch = useDispatch();
  const now = useNow(timer.status === 'running', 500);
  // With Cadence open in several tabs, only one rings the chime.
  const ownsAudio = useOwnsSessionAudio();
  const chimes = ownsAudio && settings.sound;
  // On the Focus screen the chime waits for the tonearm to settle on its rest.
  const settleMs = focusStage > 0 && !reduce ? COMPLETION_SETTLE_SEC * 1000 : 0;
  // Book the chime on the audio clock as soon as an interval runs, so it rings on time
  // even if this tab is in the background and its timers are slowed down.
  useEffect(() => {
    if (timer.status === 'running' && timer.runStartedAt != null && chimes) {
      scheduleChime(timer.sessionId, timer.runStartedAt + timer.durationMs - timer.accumulatedMs + settleMs, settings.volume);
    } else cancelScheduledChime();
  }, [now, timer.status, timer.sessionId, timer.runStartedAt, timer.durationMs, timer.accumulatedMs, chimes, settings.volume, settleMs]);
  useEffect(() => {
    if (isDue(timer, now)) {
      if (chimes && !chimeBooked(timer.sessionId)) playChime(settings.volume, settleMs / 1000);
      clearChime(timer.sessionId);
      dispatch({ type: 'timer/complete', sessionId: timer.sessionId, now: Date.now() });
    }
  }, [now, timer, chimes, settings.volume, settleMs, dispatch]);
  useEffect(() => {
    const base = 'Cadence';
    if (timer.status === 'running' || timer.status === 'paused') {
      const mins = Math.ceil(remainingMs(timer, now) / 60_000);
      document.title = `${timer.status === 'paused' ? 'Paused' : `${mins} min left`} · ${base}`;
    } else document.title = base;
  }, [timer, now]);
  return null;
}
