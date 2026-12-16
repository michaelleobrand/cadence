import { useEffect, useState } from 'react';
import { useAppState, useDispatch } from '../state/store';
import { elapsedMs, isDue, progress, remainingMs } from './timerCore';
import { cancelScheduledChime, chimeRang, clearChime, playChime, scheduleChime } from './chime';
import { useOwnsSessionAudio } from '../audio/sessionAudio';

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
  const { timer, settings } = useAppState();
  const dispatch = useDispatch();
  const now = useNow(timer.status === 'running', 500);
  // With Cadence open in several tabs, only one rings the chime.
  const ownsAudio = useOwnsSessionAudio();
  const chimes = ownsAudio && settings.sound;
  // Book the chime on the audio clock as soon as an interval runs, so it rings on time
  // even if this tab is in the background and its timers are slowed down.
  useEffect(() => {
    if (timer.status === 'running' && timer.runStartedAt != null && chimes) {
      scheduleChime(timer.sessionId, timer.runStartedAt + timer.durationMs - timer.accumulatedMs, settings.volume);
    } else cancelScheduledChime();
  }, [now, timer.status, timer.sessionId, timer.runStartedAt, timer.durationMs, timer.accumulatedMs, chimes, settings.volume]);
  useEffect(() => {
    if (isDue(timer, now)) {
      if (chimes && !chimeRang(timer.sessionId)) playChime(settings.volume);
      clearChime(timer.sessionId);
      dispatch({ type: 'timer/complete', sessionId: timer.sessionId, now: Date.now() });
    }
  }, [now, timer, chimes, settings.volume, dispatch]);
  useEffect(() => {
    const base = 'Cadence';
    if (timer.status === 'running' || timer.status === 'paused') {
      const mins = Math.ceil(remainingMs(timer, now) / 60_000);
      document.title = `${timer.status === 'paused' ? 'Paused' : `${mins} min left`} · ${base}`;
    } else document.title = base;
  }, [timer, now]);
  return null;
}
