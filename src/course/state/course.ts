// A student's course, as saved. The answers are a log that only grows; what Cadence
// believes about the student is worked out from it (learning/learner.ts) and never saved,
// so the two cannot disagree. The rest is what cannot be worked out: where they are up to
// in each lesson, their own notes, set results and study plan settings.
//
// Pure functions only. standing.ts says what it adds up to, save.ts reads and writes, and
// CourseProvider.tsx connects it to React.
import type { RecordId, TrackId } from '../content/types';
import { TRACK_ORDER } from '../content/ids';
import { type AnswerEvent, inOrder } from '../learning/events';
import { DAY, EXAM_PERIOD_2027 } from '../learning/params';

export { DAY };

export interface LessonState {
  /** 0 not started, 1 to 7 the part to resume at. */
  beat: number;
  /** Worked through to the end at least once, or proved. */
  done: boolean;
  /** When `beat` or `done` last changed. */
  at: number;
  startedAt?: number;
  /** Finished under the old rules, before Cadence kept evidence. It is checked again as a replay. */
  oldPressAt?: number;
  provedIt?: boolean;
  exam?: { got: number; of: number; at: number; confidence: number };
  /** The student's own explanation from Teach it back: their liner note. */
  note?: string;
  noteAt?: number;
}

export interface SetResult { at: number; got: number; of: number; perTrack: Partial<Record<TrackId, { got: number; of: number }>> }
export interface RecordSets { soundcheck?: SetResult; checkpoint?: SetResult & { passed: boolean; best: number } }

export interface PlanSettings {
  examAt: number | null;
  /** Minutes for each day of the week, Sunday first. */
  minutes: number[];
}

export interface CourseState {
  v: 2;
  /** Goes up when the student resets. A save with a higher one replaces, never merges. */
  epoch: number;
  events: AnswerEvent[];
  lessons: Record<TrackId, LessonState>;
  sets: Partial<Record<RecordId, RecordSets>>;
  settings: {
    at: number;
    plan: PlanSettings;
    /** Demo tool: days added to the clock, to see dust and replays. */
    offsetDays: number;
    /** Start the record player when a track starts. */
    withFocus: boolean;
  };
}

export const emptyLesson = (): LessonState => ({ beat: 0, done: false, at: 0 });

export const defaultPlan = (): PlanSettings => ({
  examAt: new Date(EXAM_PERIOD_2027.y, EXAM_PERIOD_2027.m - 1, EXAM_PERIOD_2027.d, 9).getTime(),
  minutes: [20, 20, 20, 20, 20, 0, 20],
});

export function initialCourse(): CourseState {
  return {
    v: 2, epoch: 0, events: [],
    lessons: Object.fromEntries(TRACK_ORDER.map((id) => [id, emptyLesson()])) as Record<TrackId, LessonState>,
    sets: {},
    settings: { at: 0, plan: defaultPlan(), offsetDays: 0, withFocus: true },
  };
}

export type CourseAction =
  | { type: 'answer'; event: AnswerEvent }
  | { type: 'beat'; track: TrackId; beat: number; now: number }
  | { type: 'note'; track: TrackId; note: string; now: number }
  | { type: 'exam'; track: TrackId; got: number; of: number; confidence: number; now: number; prove: boolean; pass: boolean }
  /** Worked through, but not ready for the exam check today. It comes back after a gap. */
  | { type: 'leave'; track: TrackId; now: number }
  | { type: 'soundcheck'; record: RecordId; result: SetResult }
  | { type: 'checkpoint'; record: RecordId; result: SetResult; pass: number }
  | { type: 'plan'; plan: PlanSettings; now: number }
  | { type: 'jump'; days: number; now: number }
  | { type: 'withFocus'; on: boolean; now: number }
  | { type: 'reset' };

const patch = (s: CourseState, id: TrackId, p: Partial<LessonState>): CourseState => ({ ...s, lessons: { ...s.lessons, [id]: { ...s.lessons[id], ...p } } });

/** A change is always later than the one it replaces, even if the device's clock has been put back. */
const after = (now: number, last = 0) => Math.max(now, last + 1);

export function courseReducer(s: CourseState, a: CourseAction): CourseState {
  switch (a.type) {
    case 'answer': {
      if (s.events.some((e) => e.id === a.event.id)) return s;
      // The log is always in one fixed order, so it reads the same after a reload.
      return { ...s, events: inOrder([...s.events, a.event]) };
    }
    case 'beat':
      return patch(s, a.track, { beat: Math.max(0, Math.min(7, a.beat)), at: after(a.now, s.lessons[a.track].at), startedAt: s.lessons[a.track].startedAt ?? a.now });
    case 'note':
      return patch(s, a.track, { note: a.note, noteAt: after(a.now, s.lessons[a.track].noteAt) });
    case 'exam': {
      const exam = { got: a.got, of: a.of, at: a.now, confidence: a.confidence };
      // Missing a Prove it leaves the lesson to be worked through. The exam check at the
      // end of a lesson finishes it either way: if it did not go well, it comes back.
      if (a.prove && !a.pass) return patch(s, a.track, { exam });
      const l = s.lessons[a.track];
      return patch(s, a.track, { exam, done: true, beat: 0, at: after(a.now, l.at), startedAt: l.startedAt ?? a.now, provedIt: (l.done ? l.provedIt : a.prove) || undefined });
    }
    case 'leave':
      return patch(s, a.track, { done: true, beat: 0, at: after(a.now, s.lessons[a.track].at), startedAt: s.lessons[a.track].startedAt ?? a.now });
    case 'soundcheck':
      return { ...s, sets: { ...s.sets, [a.record]: { ...s.sets[a.record], soundcheck: a.result } } };
    case 'checkpoint': {
      const before = s.sets[a.record]?.checkpoint;
      const passed = a.result.got >= a.result.of * a.pass || !!before?.passed;
      return { ...s, sets: { ...s.sets, [a.record]: { ...s.sets[a.record], checkpoint: { ...a.result, passed, best: Math.max(before?.best ?? 0, a.result.got) } } } };
    }
    case 'plan':
      return { ...s, settings: { ...s.settings, plan: a.plan, at: after(a.now, s.settings.at) } };
    case 'jump':
      return { ...s, settings: { ...s.settings, offsetDays: s.settings.offsetDays + a.days, at: after(a.now, s.settings.at) } };
    case 'withFocus':
      return { ...s, settings: { ...s.settings, withFocus: a.on, at: after(a.now, s.settings.at) } };
    case 'reset': {
      const blank = initialCourse();
      return { ...blank, epoch: s.epoch + 1, settings: { ...blank.settings, plan: s.settings.plan, withFocus: s.settings.withFocus, at: s.settings.at } };
    }
  }
}
