// The study plan: what to do today, and whether the days left are enough.
//
// The order each day is fixed and explainable. Reviews that are due come first, because a
// skill about to be forgotten costs least to save now. Then any weak earlier skill that
// the next lesson rests on, then that lesson. Near the exam, mixed exam practice takes
// over, and every skill gets a last review timed to hold until exam day.
//
// A lesson that has been worked through but is not secure comes back after a gap. It does
// not hold up the next lesson unless it is too weak to build on. Many short-spaced tries
// at one skill are the usual sign of a student getting nowhere ("wheel-spinning", Beck and
// Gong 2013), and students who came back after longer gaps did better (Kai et al. 2018).
//
// The same rules are run forward day by day to see when the lessons will be finished.
// The forecast is for a typical run, with one return visit to each new lesson, and the page
// says that it is a forecast.
import { TRACK_CONTENT } from '../content/records';
import { recordOfTrack } from '../content/ids';
import type { RecordId, TrackId } from '../content/types';
import { DAY, MEMORY, PLAN } from './params';
import { type Learner, nextReview, standing } from './learner';
import { WEAK, weakPrerequisite, worksInSupport } from './diagnose';
import { type Memory, dueAt, recall, remembered } from './memory';
import { itemsAbout } from './items';
import { type SkillCode, ancestors, directPrerequisites, inTeachingOrder } from './skills';

export interface LessonProgress { track: TrackId; /** 0 not started, 1 to 7 the part to resume at, 8 worked through. */ beat: number; pressed: boolean }

export interface PlanInput {
  learner: Learner;
  now: number;
  /** null: no exam date set. */
  examAt: number | null;
  /** Minutes for each day of the week, Sunday first. */
  minutes: readonly number[];
  lessons: readonly LessonProgress[];
  /** Minutes already studied today. */
  spent?: number;
}

export type Block =
  | { kind: 'review'; skills: SkillCode[]; minutes: number }
  | { kind: 'refresh'; skill: SkillCode; forTrack: TrackId; minutes: number }
  | { kind: 'lesson'; track: TrackId; minutes: number; resume: boolean; finishes: boolean }
  | { kind: 'recheck'; track: TrackId; minutes: number }
  | { kind: 'exam'; record: RecordId; minutes: number };

export interface DayPlan { at: number; budget: number; blocks: Block[]; /** Reviews that were due but did not fit. */ waiting: number }

export const startOfDay = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
/** The same time of day n days on, across daylight saving changes. */
export const addDays = (t: number, n: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes()).getTime(); };
export const daysBetween = (a: number, b: number) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);

interface Job {
  minutes: number;
  started: boolean;
  /** Worked through but not secure: when to come back to it. null for a lesson still being learned. */
  recheckAt: number | null;
  /** Good enough already for the lessons that rest on it. */
  usable: boolean;
}

interface World {
  memory: Map<SkillCode, Memory>;
  /** Lessons still to finish. */
  left: Map<TrackId, Job>;
  refresh: Map<TrackId, SkillCode>;
  order: TrackId[];
  examTurn: number;
  /** A lesson has already been checked again today. The plan is worked out afresh after everything the student does. */
  rechecked: boolean;
}

function worldOf(i: PlanInput): World {
  const left: World['left'] = new Map();
  const refresh: World['refresh'] = new Map();
  for (const p of i.lessons) {
    const secure = standing(i.learner, p.track) === 'secure' || standing(i.learner, p.track) === 'gold';
    if (p.beat < 8 && !p.pressed) left.set(p.track, { minutes: TRACK_CONTENT[p.track].minutes * (1 - Math.max(0, p.beat - 1) / 7), started: p.beat > 0, recheckAt: null, usable: false });
    // Worked through, but the evidence does not (or no longer) says it is secure.
    else if (!secure) {
      // With no evidence at all (a lesson finished before evidence was kept), check it now.
      const recheckAt = nextReview(i.learner, p.track) ?? i.now;
      left.set(p.track, { minutes: PLAN.recheckMinutes, started: true, recheckAt, usable: worksInSupport(i.learner, p.track, i.now) >= WEAK });
    }
    if (left.has(p.track)) { const w = weakPrerequisite(i.learner, p.track, i.now); if (w) refresh.set(p.track, w.skill); }
  }
  // Practice after the exam check is a return visit.
  const rechecked = i.lessons.some((p) => (p.beat === 8 || p.pressed) && (i.learner.practised.get(p.track)?.at ?? 0) >= startOfDay(i.now));
  const memory = new Map([...i.learner.skills].flatMap(([k, s]): [SkillCode, Memory][] => (s.memory && itemsAbout(k).length ? [[k, s.memory]] : [])));
  return { memory, left, refresh, order: inTeachingOrder(i.lessons.map((p) => p.track)), examTurn: 0, rechecked };
}

/**
 * Is this skill worth reviewing on this day? Either its recall is about to drop below the
 * target, or the exam is near enough that a review now would last until exam day while
 * leaving it would not.
 */
export function wantsReview(m: Memory, at: number, examAt: number | null): boolean {
  if (dueAt(m) < startOfDay(at) + DAY) return true;
  if (examAt === null || at >= examAt || recall(m, examAt) >= MEMORY.target) return false;
  return remembered(m, at).s * DAY >= examAt - at;
}

/**
 * Skills to review on a day, the most faded first. An earlier skill that another review
 * uses anyway comes along with it and needs no question of its own.
 */
export function dueReviews(memory: Iterable<readonly [SkillCode, Memory]>, at: number, examAt: number | null): { due: SkillCode[]; needed: SkillCode[] } {
  const due = [...memory].filter(([, m]) => wantsReview(m, at, examAt)).sort((a, b) => recall(a[1], at) - recall(b[1], at) || (a[0] < b[0] ? -1 : 1)).map(([k]) => k);
  return { due, needed: due.filter((k) => !due.some((other) => other !== k && ancestors(other).get(k) === 1 && itemsAbout(other).some((i) => i.supports.includes(k)))) };
}

/**
 * The next lesson to work on: one that is due to be checked again (one a day while there
 * is new work), then one already started, then the next in teaching order. A lesson waits
 * for the lessons it rests on until they are at least good enough to use.
 */
function nextLesson(w: World, at: number, oneOnly: boolean): TrackId | null {
  const holds = (p: SkillCode) => { const j = w.left.get(p as TrackId); return !!j && !j.usable; };
  const open = w.order.filter((t) => w.left.has(t) && !directPrerequisites(t).some(holds));
  const again = open.filter((t) => w.left.get(t)!.recheckAt !== null).sort((a, b) => w.left.get(a)!.recheckAt! - w.left.get(b)!.recheckAt!);
  const fresh = open.filter((t) => w.left.get(t)!.recheckAt === null);
  const due = again.filter((t) => w.left.get(t)!.recheckAt! < startOfDay(at) + DAY);
  if (due.length && !(oneOnly && fresh.length)) return due[0];
  // With nothing new to go on with, a lesson that is holding others up need not wait for its day.
  return fresh.find((t) => w.left.get(t)!.started) ?? fresh[0] ?? again.find((t) => !w.left.get(t)!.usable) ?? null;
}

function planDay(w: World, at: number, minutes: number, spent: number, examAt: number | null): DayPlan {
  const budget = Math.max(0, minutes - spent);
  /** On a short day a little time is still worth using. The last minutes of a longer one are not worth starting something in. */
  const short = (block: number) => spent === 0 && minutes < block;
  const blocks: Block[] = [];
  let left = budget;
  const revising = examAt !== null && daysBetween(at, examAt) <= PLAN.revisionDays;

  // ---- reviews. A lesson that is not secure gets a proper recheck below instead.
  const { due, needed } = dueReviews([...w.memory].filter(([k]) => !w.left.has(k as TrackId)), at, examAt);
  const share = w.left.size && !revising ? PLAN.reviewShare : 1;
  const fit = Math.floor((left * share) / PLAN.reviewMinutes + 1e-9);
  // A short day still gets one review, but not the last few seconds of a finished one.
  const reviewing = needed.slice(0, left >= PLAN.reviewMinutes / 2 ? Math.max(1, fit) : 0);
  if (reviewing.length) {
    blocks.push({ kind: 'review', skills: reviewing, minutes: Math.min(left, Math.ceil(reviewing.length * PLAN.reviewMinutes)) });
    left -= blocks[0].minutes;
    for (const k of reviewing) {
      w.memory.set(k, remembered(w.memory.get(k)!, at));
      for (const s of due) if (s !== k && !reviewing.includes(s) && ancestors(k).has(s)) w.memory.set(s, remembered(w.memory.get(s)!, at, MEMORY.supportCredit));
    }
  }

  // ---- lessons
  let { rechecked } = w;
  w.rechecked = false;
  for (let track = nextLesson(w, at, rechecked && !revising); track && left > 0; track = nextLesson(w, at, rechecked && !revising)) {
    const job = w.left.get(track)!;
    const weak = w.refresh.get(track);
    if (weak && left >= PLAN.refreshMinutes) {
      blocks.push({ kind: 'refresh', skill: weak, forTrack: track, minutes: PLAN.refreshMinutes });
      left -= PLAN.refreshMinutes;
      w.refresh.delete(track);
      w.memory.set(weak, remembered(w.memory.get(weak) ?? null, at));
    }
    const time = Math.min(left, Math.ceil(job.minutes));
    // Too little time to start something, unless this is all the time there is today.
    if (time <= 0 || (time < Math.min(PLAN.lessonBlock, Math.ceil(job.minutes)) && (blocks.length > 0 || !short(PLAN.lessonBlock)))) break;
    const finishes = time >= Math.ceil(job.minutes);
    if (job.recheckAt !== null) rechecked = true;
    blocks.push(job.recheckAt !== null ? { kind: 'recheck', track, minutes: time } : { kind: 'lesson', track, minutes: time, resume: job.started, finishes });
    left -= time;
    if (finishes) {
      // Most new lessons need a return visit before they are secure, so the forecast allows
      // one. In simulation, leaving it out made the finishing date a third too early.
      if (job.recheckAt === null) w.left.set(track, { minutes: PLAN.recheckMinutes, started: true, recheckAt: addDays(at, MEMORY.first), usable: true });
      else w.left.delete(track);
      for (const [t, k] of w.refresh) if (k === track) w.refresh.delete(t);
      w.memory.set(track, remembered(w.memory.get(track) ?? null, at));
    } else { w.left.set(track, { ...job, minutes: job.minutes - time, started: true }); break; }
  }

  // ---- mixed exam practice, once the lessons are done or the exam is close
  const records = [...new Set(w.order.filter((t) => w.memory.has(t)).map(recordOfTrack))];
  if (left > 0 && (left >= PLAN.examBlock || (blocks.length === 0 && short(PLAN.examBlock))) && records.length && (revising || !nextLesson(w, at, rechecked && !revising))) {
    blocks.push({ kind: 'exam', record: records[w.examTurn % records.length], minutes: left });
    w.examTurn += 1;
  }
  return { at, budget, blocks, waiting: needed.length - reviewing.length };
}

/** Day-by-day plan from today. */
export function planDays(i: PlanInput, days: number): DayPlan[] {
  const w = worldOf(i);
  const out: DayPlan[] = [];
  for (let d = 0; d < days; d++) {
    const at = d === 0 ? i.now : addDays(i.now, d);
    if (i.examAt !== null && startOfDay(at) >= startOfDay(i.examAt)) break;
    out.push(planDay(w, at, i.minutes[new Date(at).getDay()], d === 0 ? i.spent ?? 0 : 0, i.examAt));
  }
  return out;
}

export interface Outlook {
  /** Lessons still to finish, and the day the last one should be done. null: not before the exam. */
  lessons: number;
  doneBy: number | null;
  /** True when there is an exam date and the lessons will not be done before revision should start. */
  tight: boolean;
  /** Average minutes a day that would be enough, when the current ones are not. null: no amount up to three hours is. */
  needed: number | null;
  daysLeft: number | null;
}

const HORIZON = 400;
const MOST = 180;

/** Runs the plan forward to the exam. */
export function outlook(i: PlanInput): Outlook {
  const finish = (minutes: readonly number[]): number | null => {
    const w = worldOf(i);
    if (!w.left.size) return i.now;
    for (let d = 0; d < HORIZON; d++) {
      const at = d === 0 ? i.now : addDays(i.now, d);
      if (i.examAt !== null && startOfDay(at) >= startOfDay(i.examAt)) return null;
      planDay(w, at, minutes[new Date(at).getDay()], d === 0 ? i.spent ?? 0 : 0, i.examAt);
      if (!w.left.size) return at;
    }
    return null;
  };
  const lessons = worldOf(i).left.size;
  const target = i.examAt === null ? null : addDays(i.examAt, -PLAN.revisionDays);
  const daysLeft = i.examAt === null ? null : Math.max(0, daysBetween(i.now, i.examAt));
  const doneBy = finish(i.minutes);
  const inTime = (t: number | null) => t !== null && (target === null || t <= Math.max(target, i.now));
  if (inTime(doneBy) || target === null) return { lessons, doneBy, tight: false, needed: null, daysLeft };
  // Smallest even daily amount that finishes in time.
  let lo = 1; let hi = MOST;
  if (!inTime(finish(Array(7).fill(MOST)))) return { lessons, doneBy, tight: true, needed: null, daysLeft };
  while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (inTime(finish(Array(7).fill(mid)))) hi = mid; else lo = mid + 1; }
  return { lessons, doneBy, tight: true, needed: lo, daysLeft };
}
