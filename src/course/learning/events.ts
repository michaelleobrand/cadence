// The evidence log. One entry per question answered, written when the first answer is
// given and never changed. Everything Cadence believes about a student is worked out
// from this list, so a belief can always be traced to answers, recalculated when the
// model improves, and merged from two devices without double counting.
import type { SlipId, TrackId } from '../content/types';

export const EVENT_MODES = ['warmup', 'practice', 'exam', 'prove', 'replay', 'soundcheck', 'checkpoint', 'refresher'] as const;
export type EventMode = (typeof EVENT_MODES)[number];

/** Modes with no hints and no feedback until the end. */
export const isTest = (m: EventMode) => m === 'exam' || m === 'prove' || m === 'soundcheck' || m === 'checkpoint' || m === 'replay';

export interface AnswerEvent {
  /** Unique, made on the device. Two copies of an entry are the same entry. */
  id: string;
  at: number;
  /** The lesson it was answered in. */
  track: TrackId;
  /** Question type and seed: together they rebuild the exact question. */
  item: string;
  seed: number;
  mode: EventMode;
  /** Marks for the first answer, from 0 to 1. */
  score: number;
  /** Hints open when the first answer was given. */
  hints: number;
  /** The worked solution was opened first. */
  opened?: boolean;
  /** What was typed, so marking can be rechecked if the checker improves. */
  response?: string;
  slip?: SlipId;
  /** Other mistakes that give exactly the same wrong answer. */
  also?: SlipId[];
  seconds?: number;
  /** How sure the student said they were, 1 (not at all) to 4 (very). */
  confidence?: 1 | 2 | 3 | 4;
  /** Answered with the demo clock moved forward. Never synced. */
  demo?: boolean;
}

export const isRight = (e: Pick<AnswerEvent, 'score'>) => e.score >= 1;
export const isUnaided = (e: Pick<AnswerEvent, 'hints' | 'opened'>) => e.hints === 0 && !e.opened;

/** Oldest first; entries at the same moment keep a fixed order on every device. */
export const inOrder = (events: readonly AnswerEvent[]) => [...events].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** Two logs as one: the union by id, in order. The order of the arguments never matters. */
export function mergeEvents(a: readonly AnswerEvent[], b: readonly AnswerEvent[]): AnswerEvent[] {
  const byId = new Map<string, AnswerEvent>();
  // If two copies of one entry differ, one was damaged. Keep the same one on every device.
  for (const e of [...a, ...b]) {
    const had = byId.get(e.id);
    if (!had || JSON.stringify(e) < JSON.stringify(had)) byId.set(e.id, e);
  }
  return inOrder([...byId.values()]);
}
