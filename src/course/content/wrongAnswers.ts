import type { SlipId } from './types';

/**
 * Adds a wrong answer to a question's list. When two different mistakes lead to the same
 * wrong answer, the entry keeps every name: from that answer alone nobody can tell which
 * mistake it was, and the learner model must not pretend otherwise.
 */
export function addWrong<T extends { slip: SlipId; also?: SlipId[] }>(list: T[], entry: T, same: (other: T) => boolean): void {
  const twin = list.find(same);
  if (!twin) { list.push(entry); return; }
  if (twin.slip !== entry.slip && !twin.also?.includes(entry.slip)) twin.also = [...(twin.also ?? []), entry.slip];
}
