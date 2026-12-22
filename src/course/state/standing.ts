// What a saved course adds up to, once the evidence is read: the state of each track, what
// is due, and what the study planner needs to know.
import type { TrackId } from '../content/types';
import { TRACK_ORDER, isTrackId } from '../content/ids';
import { type Learner, nextReview, standing } from '../learning/learner';
import type { Memory } from '../learning/memory';
import { type LessonProgress, type PlanInput, dueReviews, startOfDay } from '../learning/plan';
import type { SkillCode } from '../learning/skills';
import type { CourseState, LessonState } from './course';

/**
 * new: not started. playing: part way through. returning: worked through, but the evidence
 * does not yet say it is secure. pressed: secure. dusty: due for a replay. gold: still
 * secure after a gap of a week or more.
 */
export type TrackState = 'new' | 'playing' | 'returning' | 'pressed' | 'dusty' | 'gold';

/** Has this lesson ever been shown to be secure? */
export const wasPressed = (l: LessonState, learner: Learner, track: TrackId): boolean => l.done && (!!l.oldPressAt || (learner.skills.get(track)?.firstSecureAt ?? null) !== null);

export function trackState(s: CourseState, learner: Learner, track: TrackId, now: number): TrackState {
  const l = s.lessons[track];
  if (!l.done) return l.beat > 0 ? 'playing' : 'new';
  const is = standing(learner, track);
  const secure = is === 'secure' || is === 'gold';
  if (!secure) return wasPressed(l, learner, track) ? 'dusty' : 'returning';
  const due = nextReview(learner, track);
  if (due !== null && now >= due) return 'dusty';
  return is === 'gold' ? 'gold' : 'pressed';
}

export const isPressed = (t: TrackState) => t === 'pressed' || t === 'gold' || t === 'dusty';

/** Lessons to bring back now: a replay is due, or the lesson was worked through and never proven. */
export function dueTracks(s: CourseState, learner: Learner, now: number, tracks: readonly TrackId[] = TRACK_ORDER): TrackId[] {
  return tracks.filter((id) => {
    const t = trackState(s, learner, id, now);
    return t === 'dusty' || (t === 'returning' && (nextReview(learner, id) ?? 0) <= now);
  });
}

/** What a replay should cover now: every skill whose review is due, earlier skills included, and any pressed track that has slipped. */
export function dueReplay(s: CourseState, learner: Learner, now: number): SkillCode[] {
  const dusty = TRACK_ORDER.filter((id) => trackState(s, learner, id, now) === 'dusty');
  const memory = [...learner.skills].flatMap(([k, x]): [SkillCode, Memory][] => {
    const lesson = isTrackId(k) ? s.lessons[k] : null;
    return x.memory && (!lesson || lesson.done) && !(lesson && trackState(s, learner, k as TrackId, now) === 'returning') ? [[k, x.memory]] : [];
  });
  // Reviews wanted only to last until the exam are left to the study plan.
  return [...new Set([...dusty, ...dueReviews(memory, now, null).needed.filter((k) => { const d = nextReview(learner, k); return d !== null && d <= now; })])];
}

export const lessonProgress = (s: CourseState, learner: Learner): LessonProgress[] =>
  TRACK_ORDER.map((track) => ({ track, beat: s.lessons[track].done ? 8 : s.lessons[track].beat, pressed: wasPressed(s.lessons[track], learner, track) }));

/** Minutes of questions answered today. One question left open counts for ten minutes at most. */
export function spentToday(s: CourseState, now: number): number {
  const from = startOfDay(now);
  return s.events.filter((e) => e.at >= from && e.at <= now).reduce((m, e) => m + Math.min(600, e.seconds ?? 60) / 60, 0);
}

export const planInput = (s: CourseState, learner: Learner, now: number): PlanInput => ({
  learner, now, examAt: s.settings.plan.examAt, minutes: s.settings.plan.minutes, lessons: lessonProgress(s, learner), spent: spentToday(s, now),
});
