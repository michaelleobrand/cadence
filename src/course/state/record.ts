// Turning the first answer to a question into a log entry.
import { useCallback } from 'react';
import type { FirstAnswer } from '../components/QuestionCard';
import { markAnswer } from '../engine/check';
import type { Question, TrackId } from '../content/types';
import type { AnswerEvent, EventMode } from '../learning/events';
import { useCourseState } from './CourseProvider';
import { MAX_RESPONSE } from './save';

const newId = (at: number) => `${at.toString(36)}-${(globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)).slice(0, 18)}`;

export function answerEvent(q: Question, first: FirstAnswer, o: { at: number; seed: number; track: TrackId; mode: EventMode; confidence?: number; demo?: boolean }): AnswerEvent {
  const v = first.verdict;
  const m = markAnswer(q, v, first.working);
  const slip = !v.ok && v.kind === 'slip' ? v : null;
  return {
    id: newId(o.at), at: o.at, track: o.track, item: q.template, seed: o.seed, mode: o.mode,
    score: m.of ? m.got / m.of : v.ok ? 1 : 0, hints: first.hints, response: first.response.slice(0, MAX_RESPONSE), seconds: Math.max(0, first.seconds),
    ...(first.opened && { opened: true }), ...(slip && { slip: slip.slip }), ...(slip?.also?.length && { also: slip.also }),
    ...(o.confidence && { confidence: o.confidence as AnswerEvent['confidence'] }), ...(o.demo && { demo: true }),
  };
}

/** Records an answer in the course log, and gives back whether it was fully right. */
export function useRecordAnswer() {
  const { state, dispatch, now } = useCourseState();
  const demo = state.settings.offsetDays > 0;
  return useCallback((q: Question, first: FirstAnswer, o: { seed: number; track: TrackId; mode: EventMode; confidence?: number }): boolean => {
    const event = answerEvent(q, first, { ...o, at: now(), demo });
    dispatch({ type: 'answer', event });
    return event.score >= 1;
  }, [dispatch, now, demo]);
}
