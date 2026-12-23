// Two copies of the same simulated student work through the eight playable lessons with
// the same minutes a day. One follows the new engine. The other follows the rules the app
// had before (commit 865d66e): a three-step difficulty ladder, a two-question exam check
// that can be retried at once, and reviews after 2, 7 and 21 days.
import { TRACK_CONTENT, RECORD_CONTENT } from '../../content/records';
import { TRACK_ORDER, recordOfTrack } from '../../content/ids';
import type { SlipId, TrackId } from '../../content/types';
import { DAY } from '../params';
import type { AnswerEvent, EventMode } from '../events';
import { type Item, allItems, itemById } from '../items';
import { type Learner, emptyLearner, standing, step } from '../learner';
import { type Asked, type Pick, chooseMixed, choosePractice, chooseReview, nextInExam, practiceEnough, worthTesting } from '../select';
import { type LessonProgress, planDays } from '../plan';
import type { SkillCode } from '../skills';
import { type Random, type World, Student, random } from './student';

export interface Scenario { days: number; minutes: number; /** Days between the last study day and the exam. */ gap: number }
export interface Result {
  /** True chance of a right answer on the lessons' exam questions, on exam day. */
  exam: number;
  /** The same for the student's weakest lesson. An average can hide a lesson that was left behind. */
  weakest: number;
  /** Lessons called finished, and how many of those the student could not really do that day. */
  pressed: number;
  wrongly: number;
  questions: number;
  /** Study day on which each lesson was finished. */
  finishedOn: number[];
  /** Minutes by activity. */
  spent: Record<string, number>;
}

const START = new Date(2027, 1, 1, 16).getTime();
/** Reading and trying the lesson itself: the same for both engines. */
const LESSON_MINUTES = 8;
const EARLIER = ['function-notation', 'power-functions', 'domain-range', 'composite', 'index-laws', 'index-log-laws', 'exact-values', 'exponential-equations', 'coordinate-geometry', 'algebra-basics', 'polynomial-derivatives'];
const HABITS: SlipId[] = ['omit-inner', 'inside-sign', 'trig-sign', 'order', 'quotient-order', 'tangent-point', 'dilation-reciprocal', 'factorise-inside'];

/** One student of a varied class. The same seed gives the same student to both engines. */
export function newStudent(seed: number, world: Partial<World> = {}): Student {
  const r = random(seed * 977 + 13);
  const base = 0.7 + 0.8 * r.normal();
  const ability: Record<string, number> = {};
  for (const t of TRACK_ORDER) ability[t] = base - 1.6 + 0.4 * r.normal();
  for (const k of EARLIER) ability[k] = base + 0.6 + 0.5 * r.normal();
  // One student in three has a real gap from earlier years; half have a couple of firm bad habits.
  if (r.next() < 1 / 3) ability[r.pick(EARLIER)] = -1.8;
  const slips = r.next() < 0.5 ? [r.pick(HABITS), r.pick(HABITS)] : [];
  return new Student(random(seed), { ability, slips, rate: 0.12 + 0.12 * r.next(), world });
}

/** Being taught: a step up that is smaller when an earlier skill is missing. */
export function teach(s: Student, track: TrackId, now: number) {
  const supports = [...new Set(allItems().filter((i) => i.target === track).flatMap((i) => i.supports))];
  const ready = supports.length ? supports.reduce((x, k) => x + 1 / (1 + Math.exp(-1.3 * (s.able(k) + 0.8))), 0) / supports.length : 1;
  s.ability.set(track, s.able(track) + 1.2 * (0.3 + 0.7 * ready));
  s.memory.set(track, { tau: 14, at: now });
}

export const ableAt = (s: Student, track: TrackId, now: number) => {
  const items = allItems().filter((i) => i.target === track && !i.choice && i.level === 3);
  return items.reduce((x, i) => x + (s.chance(i, now) - i.guess) / (1 - i.guess - s.careless), 0) / items.length;
};
function examDay(s: Student, at: number): { exam: number; weakest: number } {
  const mean = (xs: number[]) => xs.reduce((x, y) => x + y, 0) / xs.length;
  const lessons = TRACK_ORDER.map((t) => TRACK_CONTENT[t].exam.map((e) => s.chance(itemById(e(1).template)!, at)));
  return { exam: mean(lessons.flat()), weakest: Math.min(...lessons.map(mean)) };
}

interface Clock { t: number; left: number; questions: number; spent: Record<string, number> }
const spend = (c: Clock, on: string, minutes: number) => { c.t += minutes * 60_000; c.left -= minutes; c.spent[on] = (c.spent[on] ?? 0) + minutes; };

export function runNew(s: Student, sc: Scenario, watch?: (l: Learner, e: AnswerEvent) => void): Result {
  let l: Learner = emptyLearner();
  const lessons = new Map<TrackId, LessonProgress>(TRACK_ORDER.map((track) => [track, { track, beat: 0, pressed: false }]));
  const examAt = START + (sc.days + sc.gap) * DAY;
  const clock: Clock = { t: START, left: 0, questions: 0, spent: {} };
  let wrongly = 0; let id = 0;
  const finishedOn: number[] = [];
  const ask = (p: Pick, track: TrackId, mode: EventMode, feedback = true) => {
    spend(clock, mode === 'practice' ? p.reason.code : mode === 'refresher' ? p.reason.code : mode, p.item.minutes); clock.questions += 1; id += 1;
    const a = s.answer(p.item, p.seed, clock.t);
    s.learn(p.item, a, clock.t, feedback);
    const e: AnswerEvent = { id: String(id).padStart(6, '0'), at: clock.t, track, item: p.item.id, seed: p.seed, mode, score: a.score, hints: 0, slip: a.slip, also: a.also };
    l = step(l, e);
    watch?.(l, e);
    credit();
    return a.score === 1;
  };
  /** A lesson is finished when it has been worked through and the evidence, from any unaided work, says it is secure. */
  const credit = () => {
    for (const p of lessons.values()) if (p.beat === 8 && !p.pressed && ['secure', 'gold'].includes(standing(l, p.track))) { p.pressed = true; finishedOn.push(Math.round((clock.t - START) / DAY)); if (ableAt(s, p.track, clock.t) < 0.55) wrongly += 1; }
  };
  /** Practice, then the exam check. A lesson that does not pass is left for another day. */
  const work = (track: TrackId) => {
    const p = lessons.get(track)!;
    const again = p.beat === 8;
    if (p.beat === 0) { teach(s, track, clock.t); spend(clock, 'lesson', LESSON_MINUTES); p.beat = 4; }
    if (p.beat !== 7) for (let n = 0; clock.left > 0 && !practiceEnough(l, track, n, again); n++) ask(choosePractice(l, track, clock.t), track, 'practice');
    if (clock.left <= 0 || again) return;
    if (p.beat < 7 && !worthTesting(l, track)) { p.beat = 8; return; }
    p.beat = 7;
    const asked: Asked[] = [];
    for (;;) {
      const e = nextInExam(l, track, asked, clock.t);
      if (e.done) { p.beat = 8; credit(); return; }
      asked.push({ item: e.pick.item.id, right: ask(e.pick, track, 'exam', false) });
    }
  };
  const review = (k: SkillCode, mode: EventMode) => ask(chooseReview(l, k, clock.t), TRACK_ORDER.find((t) => t === k) ?? 'chain-rule', mode);
  for (let d = 0; d < sc.days; d++) {
    clock.t = START + d * DAY; clock.left = sc.minutes;
    // Do the first thing on today's plan, then ask for the plan again, until time is up.
    while (clock.left > 2) {
      const [today] = planDays({ learner: l, now: clock.t, examAt, minutes: Array(7).fill(clock.left), lessons: [...lessons.values()] }, 1);
      const b = today?.blocks[0];
      if (!b) break;
      if (b.kind === 'review') for (const k of b.skills) { if (clock.left > 0 && !review(k, 'replay') && clock.left > 0) review(k, 'replay'); }
      else if (b.kind === 'refresh') for (let i = 0; i < 4 && clock.left > 0; i++) review(b.skill, 'refresher');
      else if (b.kind === 'lesson' || b.kind === 'recheck') work(b.track);
      else for (let end = clock.left - b.minutes; clock.left > Math.max(0, end);) ask(chooseMixed(l, TRACK_ORDER.filter((t) => standing(l, t) !== 'not-seen'), clock.t), 'chain-rule', 'refresher');
    }
  }
  return { ...examDay(s, examAt), pressed: [...lessons.values()].filter((p) => p.pressed).length, wrongly, questions: clock.questions, finishedOn, spent: clock.spent };
}

/**
 * A sensible plan with no engine in it, as a fair opponent: teach each lesson, set five
 * questions on it, ask one question from every lesson so far, move on, and then keep mixing
 * lessons in turn. Nothing adapts to the student.
 */
export function runPlain(s: Student, sc: Scenario, r: Random): Result {
  const clock: Clock = { t: START, left: 0, questions: 0, spent: {} };
  const taught: TrackId[] = [];
  let queue: TrackId[] = [];
  let turn = 0;
  const finishedOn: number[] = [];
  const pool = (t: TrackId) => [...TRACK_CONTENT[t].practice.map((p) => p.make), ...TRACK_CONTENT[t].exam].map((make) => itemById(make(1).template)!);
  for (let d = 0; d < sc.days; d++) {
    clock.t = START + d * DAY; clock.left = sc.minutes;
    while (clock.left > 2) {
      const next = TRACK_ORDER[taught.length];
      if (!queue.length && next) {
        teach(s, next, clock.t); spend(clock, 'lesson', LESSON_MINUTES);
        taught.push(next); finishedOn.push(d);
        queue = [...Array<TrackId>(5).fill(next), ...taught];
        continue;
      }
      const item = r.pick(pool(queue.shift() ?? taught[turn++ % taught.length]));
      spend(clock, 'practice', item.minutes); clock.questions += 1;
      s.learn(item, s.answer(item, Math.floor(r.next() * 1e6), clock.t), clock.t);
    }
  }
  return { ...examDay(s, START + (sc.days + sc.gap) * DAY), pressed: 0, wrongly: 0, questions: clock.questions, finishedOn, spent: clock.spent };
}

export function runLegacy(s: Student, sc: Scenario, r: Random): Result {
  const clock: Clock = { t: START, left: 0, questions: 0, spent: {} };
  const tracks = new Map(TRACK_ORDER.map((t) => [t, { taught: false, pressed: false, level: 1, stage: 0, due: Infinity, last: '' }]));
  const history: { track: TrackId; slip?: SlipId; item: string; right: boolean }[] = [];
  let wrongly = 0;
  const finishedOn: number[] = [];
  const ask = (item: Item, track: TrackId, feedback = true, on = feedback ? 'practice' : 'exam') => {
    spend(clock, on, item.minutes); clock.questions += 1;
    const a = s.answer(item, Math.floor(r.next() * 1e6), clock.t);
    s.learn(item, a, clock.t, feedback);
    history.push({ track, slip: a.slip, item: item.id, right: a.score === 1 });
    return a;
  };
  const openSlip = (track: TrackId): SlipId | null => {
    const mine = history.filter((h) => h.track === track);
    for (let i = mine.length - 1; i >= 0; i--) {
      const slip = mine[i].slip;
      if (slip && mine.slice(i + 1).filter((h) => h.right && itemById(h.item)!.catches.has(slip)).length < 2) return slip;
    }
    return null;
  };
  const practise = (track: TrackId) => {
    const st = tracks.get(track)!;
    const pool = TRACK_CONTENT[track].practice.map((p) => ({ level: p.level, item: itemById(p.make(1).template)! }));
    const slip = openSlip(track);
    let options = slip ? pool.filter((p) => Math.abs(p.level - st.level) <= 1 && p.item.catches.has(slip)) : [];
    for (let d = 0; !options.length; d++) options = pool.filter((p) => Math.abs(p.level - st.level) === d);
    const fresh = options.filter((p) => p.item.id !== st.last);
    const pick = r.pick(fresh.length ? fresh : options).item;
    st.last = pick.id;
    const right = ask(pick, track).score === 1;
    st.level = Math.max(1, Math.min(3, st.level + (right ? 1 : -1)));
    return right;
  };
  const work = (track: TrackId) => {
    const st = tracks.get(track)!;
    if (!st.taught) { teach(s, track, clock.t); spend(clock, 'lesson', LESSON_MINUTES); st.taught = true; }
    for (let round = 0; clock.left > 0 && !st.pressed; round++) {
      const run: boolean[] = [];
      if (round % 2 === 0) while (clock.left > 0 && run.length < 6 && !(run.length >= 4 && run.at(-1) && run.at(-2))) run.push(practise(track));
      if (clock.left <= 0) return;
      const marks = TRACK_CONTENT[track].exam.map((e) => itemById(e(1).template)!).reduce((x, i) => x + ask(i, track, false).score * i.marks, 0);
      if (marks >= 2) { if (ableAt(s, track, clock.t) < 0.55) wrongly += 1; st.pressed = true; finishedOn.push(Math.round((clock.t - START) / DAY)); st.due = clock.t + 2 * DAY; }
    }
  };
  for (let d = 0; d < sc.days; d++) {
    clock.t = START + d * DAY; clock.left = sc.minutes;
    const due = TRACK_ORDER.filter((t) => tracks.get(t)!.due <= clock.t).slice(0, 5);
    for (const t of due) {
      const st = tracks.get(t)!;
      let clean = true;
      for (let k = 0; k < (due.length >= 3 ? 1 : 2) && clock.left > 0; k++) clean = ask(itemById(r.pick(RECORD_CONTENT[recordOfTrack(t)].replayPool[t]!)(1).template)!, t, true, 'replay').score === 1 && clean;
      st.stage = clean ? Math.min(2, st.stage + 1) : 0;
      st.due = clock.t + [2, 7, 21][st.stage] * DAY;
    }
    for (const t of TRACK_ORDER) if (clock.left > 4 && !tracks.get(t)!.pressed) work(t);
    // The old app had nothing to offer here. Assume the student keeps practising anyway, which is generous.
    while (clock.left > 0 && TRACK_ORDER.every((t) => tracks.get(t)!.pressed)) practise(r.pick(TRACK_ORDER));
  }
  return { ...examDay(s, START + (sc.days + sc.gap) * DAY), pressed: [...tracks.values()].filter((t) => t.pressed).length, wrongly, questions: clock.questions, finishedOn, spent: clock.spent };
}
