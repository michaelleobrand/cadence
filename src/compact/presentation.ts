// Pure rules for how the one study session is presented. Nothing here owns time:
// the timer engine and its reducer stay the single source of truth. This only
// decides which presentation is showing and when an interruption should pause.
import type { TimerState } from '../state/types';

/**
 * immersive      the normal Focus screen (full screen where the browser allows it)
 * openingCompact a compact request is in flight (intentional transition guard)
 * compactPip     the floating Document Picture-in-Picture window is showing
 * compactInApp   the in-page companion card is showing (no floating window available)
 * returning      going back to the Focus screen from compact (intentional transition)
 */
export type Presentation = 'immersive' | 'openingCompact' | 'compactPip' | 'compactInApp' | 'returning';

export type PresentationEvent =
  | { type: 'requestCompact' }
  | { type: 'pipOpened' }
  | { type: 'pipFailed' }
  | { type: 'expand' }
  | { type: 'returned' }
  | { type: 'closed' }
  | { type: 'sessionEnded' };

export function nextPresentation(p: Presentation, e: PresentationEvent): Presentation {
  switch (e.type) {
    case 'requestCompact':
      // From the Focus screen, or a retry from the in-app card. Repeated clicks are ignored.
      return p === 'immersive' || p === 'compactInApp' ? 'openingCompact' : p;
    case 'pipOpened':
      return p === 'openingCompact' ? 'compactPip' : p;
    case 'pipFailed':
      return p === 'openingCompact' ? 'compactInApp' : p;
    case 'expand':
      return p === 'compactPip' || p === 'compactInApp' ? 'returning' : p;
    case 'returned':
      return p === 'returning' ? 'immersive' : p;
    case 'closed':
      return p === 'compactPip' || p === 'compactInApp' || p === 'openingCompact' ? 'immersive' : p;
    case 'sessionEnded':
      return 'immersive';
  }
}

export const isCompact = (p: Presentation) => p === 'compactPip' || p === 'compactInApp';

/** Grace period before leaving the immersive Focus screen counts as an interruption. */
export const INTERRUPTION_GRACE_MS = 5_000;

/** A focus run that can be paused on the student's behalf (shared room timers are server-timed). */
function pausableFocus(t: TimerState): boolean {
  return t.phase === 'focus' && t.status === 'running' && !t.roomId;
}

/**
 * Leaving the immersive Focus screen (tab hidden) for longer than the grace period pauses
 * focus, backdated to the moment the student left. Only applies while the immersive
 * presentation is showing on the Focus screen, and only to a focus run that was already
 * going when they left: a session that auto-started while they were away is not paused.
 */
export function interruptionPauseAt(args: {
  presentation: Presentation;
  onFocusScreen: boolean;
  timer: TimerState;
  hiddenSince: number | null;
  now: number;
  graceMs?: number;
}): number | null {
  const { presentation, onFocusScreen, timer, hiddenSince, now, graceMs = INTERRUPTION_GRACE_MS } = args;
  if (presentation !== 'immersive' || !onFocusScreen || hiddenSince == null) return null;
  if (!pausableFocus(timer) || timer.runStartedAt == null || timer.runStartedAt > hiddenSince) return null;
  if (now - hiddenSince < graceMs) return null;
  return hiddenSince;
}

/**
 * Closing the compact companion (its X or the window's own close) dismisses the
 * presentation. During active focus it conservatively pauses; breaks carry on.
 */
export function pauseOnClose(t: TimerState): boolean {
  return pausableFocus(t);
}

/** The compact presentation has nothing to show once the session was stopped or reset. */
export function sessionGone(t: TimerState): boolean {
  return (t.status === 'idle' || t.status === 'finished') && t.lastOutcome !== 'completed' && t.lastOutcome !== 'skipped';
}

export function pipSupported(w: Window = window): boolean {
  const api = (w as Window & { documentPictureInPicture?: { requestWindow?: unknown } }).documentPictureInPicture;
  let topLevel = true;
  try { topLevel = w.top === w; } catch { topLevel = false; }
  return !!w.isSecureContext && typeof api?.requestWindow === 'function' && topLevel;
}
