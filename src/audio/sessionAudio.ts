// Cadence can be open in several tabs, and every tab follows the same timer. Left alone,
// each tab would ring the chime, play the soundscape and start the music, a fraction of a
// second apart. So a session's audio plays in one tab only: the tab where the session was
// last started or resumed. Tabs agree through a Web Lock, which the browser passes to a
// waiting tab when the tab holding it closes, so the session's audio carries on there.
import { useSyncExternalStore } from 'react';

const LOCK = 'cadence:session-audio';

type LockOptions = { steal?: boolean; signal?: AbortSignal };
type Locks = { request: (name: string, options: LockOptions, callback: () => Promise<void>) => Promise<void> };

function lockManager(): Locks | null {
  if (typeof navigator === 'undefined') return null;
  return (navigator as Navigator & { locks?: Locks }).locks ?? null;
}

// Where Web Locks are missing (or refused, as in a sandboxed frame) every tab plays.
let supported = lockManager() !== null;
let owner = !supported;
let joined = false;
let stealing = false;
let waiting: AbortController | null = null;
const listeners = new Set<() => void>();

function setOwner(value: boolean): void {
  if (owner === value) return;
  owner = value;
  listeners.forEach((l) => l());
}

function giveUp(): void {
  supported = false;
  setOwner(true);
}

function request(steal: boolean): void {
  const locks = lockManager();
  if (!locks || !supported) return;
  waiting?.abort();
  const wait = steal ? null : new AbortController();
  waiting = wait;
  try {
    locks.request(LOCK, wait ? { signal: wait.signal } : { steal: true }, () => {
      if (waiting === wait) waiting = null;
      if (steal) stealing = false;
      setOwner(true);
      // Held until another tab takes it, or this tab closes.
      return new Promise<void>(() => {});
    }).catch((e: unknown) => {
      if (steal) stealing = false;
      if (wait?.signal.aborted) return; // this tab stopped waiting to take the lock itself
      if ((e as { name?: string } | null)?.name !== 'AbortError') { giveUp(); return; }
      // Another tab took over: wait in line, to carry on if that tab closes.
      setOwner(false);
      request(false);
    });
  } catch {
    stealing = false;
    giveUp();
  }
}

/** Takes part: the first tab open plays session audio, and later tabs wait their turn. */
export function joinSessionAudio(): void {
  if (joined) return;
  joined = true;
  request(false);
}

/** The person started or resumed a session here, so this tab plays its audio from now on. */
export function claimSessionAudio(): void {
  if (!joined || owner || stealing || !supported) return;
  stealing = true;
  request(true);
}

export function ownsSessionAudio(): boolean {
  return owner;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Re-renders when this tab gains or loses the session's audio. */
export function useOwnsSessionAudio(): boolean {
  return useSyncExternalStore(subscribe, ownsSessionAudio, () => true);
}
