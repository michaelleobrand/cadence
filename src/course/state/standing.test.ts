import { describe, expect, it } from 'vitest';
import { TRACK_ORDER } from '../content/ids';
import type { TrackId } from '../content/types';
import type { AnswerEvent } from '../learning/events';
import { itemById } from '../learning/items';
import { learnerFrom, nextReview } from '../learning/learner';
import { DAY, EXAM_PERIOD_2027 } from '../learning/params';
import { type CourseAction, type CourseState, courseReducer, initialCourse } from './course';
import { dueReplay, dueTracks, isPressed, lessonProgress, planInput, spentToday, trackState } from './standing';

const T0 = new Date(2027, 1, 1, 16).getTime();
let n = 0;
const event = (item: string, at: number, o: Partial<AnswerEvent> = {}): AnswerEvent => { n += 1; return { id: `e${String(n).padStart(5, '0')}`, at, track: itemById(item)!.home, item, seed: n, mode: 'exam', score: 1, hints: 0, seconds: 90, ...o }; };
const play = (...actions: CourseAction[]): CourseState => actions.reduce(courseReducer, initialCourse());
const answers = (items: string[], at: number, o: Partial<AnswerEvent> = {}): CourseAction[] => items.map((i, k) => ({ type: 'answer', event: event(i, at + k * 60_000, o) }));
const finish = (track: TrackId, now: number, pass = true): CourseAction => ({ type: 'exam', track, got: 3, of: 3, confidence: 3, now, prove: false, pass });
const look = (s: CourseState, now: number, track: TrackId = 'chain-rule') => trackState(s, learnerFrom(s.events), track, now);
const CHAIN = ['c2-exam1', 'c2-exam2', 'c3-root', 'c4-nested', 'c5-slope', 'c3-root'];

describe('the state of a track', () => {
  const done = play(...answers(CHAIN, T0), finish('chain-rule', T0 + 10 * 60_000));
  const due = nextReview(learnerFrom(done.events), 'chain-rule')!;
  it('goes from new, to playing, to pressed, to due for a replay', () => {
    expect(look(initialCourse(), T0)).toBe('new');
    expect(look(play({ type: 'beat', track: 'chain-rule', beat: 3, now: T0 }), T0)).toBe('playing');
    expect(look(done, T0 + 3_600_000)).toBe('pressed');
    expect(look(done, due)).toBe('dusty');
  });
  it('is never pressed by being worked through alone', () => {
    const s = play(...answers(['c1-linear', 'c2-trans'], T0, { mode: 'practice', score: 0 }), finish('chain-rule', T0, false));
    expect(look(s, T0)).toBe('returning');
    expect(isPressed(look(s, T0))).toBe(false);
  });
  it('comes back after a gap when it is left before the exam check, and good answers then press it', () => {
    const left = play({ type: 'beat', track: 'chain-rule', beat: 7, now: T0 }, ...answers(['c1-linear', 'c2-trans'], T0, { mode: 'practice', score: 0 }), { type: 'leave', track: 'chain-rule', now: T0 + 300_000 });
    expect(look(left, T0 + 300_000)).toBe('returning');
    expect(left.lessons['chain-rule'].exam).toBeUndefined();
    // Nothing was right, so there is no memory to time it from. It still waits a day.
    expect(dueTracks(left, learnerFrom(left.events), T0 + 3_600_000)).toEqual([]);
    expect(dueTracks(left, learnerFrom(left.events), T0 + DAY + 3_600_000)).toEqual(['chain-rule']);
    expect(look([...answers([...CHAIN, ...CHAIN], T0 + DAY, { mode: 'practice' })].reduce(courseReducer, left), T0 + DAY + 3_600_000)).toBe('pressed');
  });
  it('is not pressed by good answers alone, before the track has been worked through', () => {
    expect(look(play({ type: 'beat', track: 'chain-rule', beat: 4, now: T0 }, ...answers(CHAIN, T0)), T0)).toBe('playing');
  });
  it('is pressed by later answers, with no second exam check', () => {
    const s = play(finish('chain-rule', T0, false), ...answers(CHAIN, T0 + 2 * DAY, { mode: 'replay' }));
    expect(look(s, T0 + 2 * DAY + 3_600_000)).toBe('pressed');
  });
  it('turns gold only after holding up over a week or more', () => {
    // The same number of right answers each time; only the spacing differs.
    const start: CourseAction[] = [...answers(['c1-linear', 'c2-trans', 'c3-root', 'c4-nested'], T0 - 3_600_000, { mode: 'practice' }), ...answers(CHAIN, T0), finish('chain-rule', T0)];
    const replays = (...days: number[]) => look(play(...start, ...days.flatMap((d) => answers(['c4-nested'], T0 + d * DAY, { mode: 'replay' }))), T0 + days.at(-1)! * DAY + 3_600_000);
    expect(replays(2, 3, 4)).toBe('pressed');
    expect(replays(2, 10, 18)).toBe('gold');
  });
  it('asks for a replay, not a restart, if a pressed track slips', () => {
    const s = play(...answers(CHAIN, T0), finish('chain-rule', T0), ...answers([...CHAIN, ...CHAIN], T0 + DAY, { mode: 'practice', score: 0 }));
    expect(look(s, T0 + DAY + 3_600_000)).toBe('dusty');
  });
});

describe('what is due', () => {
  it('leaves out tracks still being played, and lists unproven ones only when their gap has passed', () => {
    const s = play(finish('chain-rule', T0, false), ...answers(['c1-linear'], T0, { mode: 'practice', score: 0 }), { type: 'beat', track: 'translations', beat: 4, now: T0 }, ...answers(['t1-rule'], T0, { mode: 'practice' }));
    const l = learnerFrom(s.events);
    const back = nextReview(l, 'chain-rule') ?? T0;
    expect(dueTracks(s, l, back + 30 * DAY)).toEqual(['chain-rule']);
    // A replay is one question each, so an unproven track gets its own practice instead.
    expect(dueReplay(s, l, back + 30 * DAY)).not.toContain('chain-rule');
    expect(dueReplay(s, l, back + 30 * DAY)).not.toContain('translations');
  });
  it('includes earlier skills, and nothing before its day', () => {
    const s = play(...answers(['r-line', 'r-line'], T0, { mode: 'refresher', track: 'tangents-normals' }));
    const l = learnerFrom(s.events);
    expect(dueReplay(s, l, T0 + 3_600_000)).toEqual([]);
    expect(dueReplay(s, l, nextReview(l, 'coordinate-geometry')!)).toContain('coordinate-geometry');
  });
});

describe('what the planner is told', () => {
  it('covers every track, with finished ones marked as worked through', () => {
    const s = play(finish('chain-rule', T0, false), { type: 'beat', track: 'translations', beat: 4, now: T0 });
    const p = lessonProgress(s, learnerFrom(s.events));
    expect(p.map((x) => x.track)).toEqual(TRACK_ORDER);
    expect(p.find((x) => x.track === 'chain-rule')).toMatchObject({ beat: 8, pressed: false });
    expect(p.find((x) => x.track === 'translations')).toMatchObject({ beat: 4, pressed: false });
  });
  it('counts only today’s time, and does not take a question left open for an hour as an hour of work', () => {
    const s = play(...answers(['c1-linear'], T0 - DAY), ...answers(['c2-trans'], T0, { seconds: 120 }), ...answers(['c3-root'], T0 + 60_000, { seconds: 3600 }));
    expect(spentToday(s, T0 + 3_600_000)).toBe(12);
  });
  it('plans for the 2027 exams unless told otherwise', () => {
    const s = initialCourse();
    const at = new Date(planInput(s, learnerFrom([]), T0).examAt!);
    expect([at.getFullYear(), at.getMonth() + 1, at.getDate()]).toEqual([EXAM_PERIOD_2027.y, EXAM_PERIOD_2027.m, EXAM_PERIOD_2027.d]);
  });
});
