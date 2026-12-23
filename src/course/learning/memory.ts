// Remembering. Each skill carries a stability: the number of days until the chance of
// recalling it falls to 90%. Recalling something that was close to being forgotten makes
// it last much longer; repeating it minutes later adds almost nothing. That is the
// spacing effect, and it is why reviews are not simply counted.
import { DAY, MEMORY } from './params';

export interface Memory {
  /** Stability in days. */
  s: number;
  /** When the skill was last used. */
  at: number;
  /** The last use went wrong, so look again soon. */
  lapsed: boolean;
}

export function recall(m: Memory | null, now: number): number {
  if (!m) return 1;
  const days = Math.max(0, now - m.at) / DAY;
  return 1 / (1 + days / (9 * m.s));
}

const within = (s: number) => Math.min(MEMORY.max, Math.max(MEMORY.min, s));

/** After an unaided success. `credit` below 1 is for skills used only in support. */
export function remembered(m: Memory | null, now: number, credit = 1): Memory {
  if (!m) return { s: MEMORY.first, at: now, lapsed: false };
  const faded = (1 - recall(m, now)) / (1 - MEMORY.target);
  return { s: within(m.s * (1 + credit * MEMORY.gain * Math.min(MEMORY.maxOverdue, faded))), at: Math.max(now, m.at), lapsed: false };
}

/**
 * After a miss. `forgot` is the chance that the miss was forgetting rather than never
 * having been able to do it, or a careless slip. Only the forgetting shortens stability.
 */
export function missed(m: Memory | null, now: number, forgot: number): Memory | null {
  if (!m) return null;
  const p = Math.min(1, Math.max(0, forgot));
  return { s: within(m.s * (1 - p * (1 - MEMORY.lapse))), at: Math.max(now, m.at), lapsed: true };
}

/** When the next review is due: when recall falls to the target, or the day after a miss. */
export function dueAt(m: Memory): number {
  // R = 1 / (1 + t / 9S) = target  =>  t = 9S (1/target - 1), which is S when target = 0.9.
  const days = 9 * m.s * (1 / MEMORY.target - 1);
  return m.at + (m.lapsed ? Math.min(days, MEMORY.retryDays) : days) * DAY;
}
