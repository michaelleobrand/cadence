// The study plan: what to do today, and whether the days left are enough.
//
// The order each day is fixed and explainable. Reviews that are due come first, because a
// skill about to be forgotten costs least to save now. Then any weak earlier skill that
// the next lesson rests on, then that lesson. Near the exam, mixed exam practice takes
// over, and every skill gets a last review timed to hold until exam day.
//
// The same rules are run forward day by day to see when the lessons will be finished.
// That projection assumes reviews go well, so it is a best case, and the page says so.
import { TRACK_CONTENT } from '../content/records';
import { recordOfTrack } from '../content/ids';
import type { RecordId, TrackId } from '../content/types';
import { DAY, MEMORY, PLAN } from './params';
import { type Learner, standing } from './learner';
import { weakPrerequisite } from './diagnose';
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

interface World {
  memory: Map<SkillCode, Memory>;
  /** Minutes of each lesson still to do; finished lessons are absent. */
  left: Map<TrackId, { minutes: number; recheck: boolean; started: boolean }>;
  refresh: Map<TrackId, SkillCode>;
  order: TrackId[];
  examTurn: number;
}

function worldOf(i: PlanInput): World {
  const left: World['left'] = new Map();
  const refresh: World['refresh'] = new Map();
  for (const p of i.lessons) {
    const secure = standing(i.learner, p.track) === 'secure' || standing(i.learner, p.track) === 'gold';
    if (p.beat < 8 && !p.pressed) left.set(p.track, { minutes: TRACK_CONTENT[p.track].minutes * (1 - Math.max(0, p.beat - 1) / 7), recheck: false, started: p.beat > 0 });
    // Worked through, but the evidence does not (or no longer) says it is secure.
    else if (!secure && i.learner.skills.has(p.track)) left.set(p.track, { minutes: PLAN.recheckMinutes, recheck: true, started: true });
    if (left.has(p.track)) { const w = weakPrerequisite(i.learner, p.track, i.now); if (w) refresh.set(p.track, w.skill); }
  }
  const memory = new Map([...i.learner.skills].flatMap(([k, s]): [SkillCode, Memory][] => (s.memory && itemsAbout(k).length ? [[k, s.memory]] : [])));
  return { memory, left, refresh, order: inTeachingOrder(i.lessons.map((p) => p.track)), examTurn: 0 };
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

/** Lessons whose own prerequisite lessons are done, started ones first, then in teaching order. */
function nextLesson(w: World): TrackId | null {
  const ready = w.order.filter((t) => w.left.has(t) && !directPrerequisites(t).some((p) => w.left.has(p as TrackId)));
  return ready.find((t) => w.left.get(t)!.recheck) ?? ready.find((t) => w.left.get(t)!.started) ?? ready[0] ?? null;
}

function planDay(w: World, at: number, budget: number, examAt: number | null): DayPlan {
  const blocks: Block[] = [];
  let left = budget;
  const revising = examAt !== null && daysBetween(at, examAt) <= PLAN.revisionDays;

  // ---- reviews: the most faded first. An earlier skill used by another review today comes along with it.
  const due = [...w.memory].filter(([, m]) => wantsReview(m, at, examAt)).sort((a, b) => recall(a[1], at) - recall(b[1], at) || (a[0] < b[0] ? -1 : 1)).map(([k]) => k);
  const needed = due.filter((k) => !due.some((other) => other !== k && ancestors(other).get(k) === 1 && itemsAbout(other).some((i) => i.supports.includes(k))));
  const share = w.left.size && !revising ? PLAN.reviewShare : 1;
  const fit = Math.floor((left * share) / PLAN.reviewMinutes + 1e-9);
  const reviewing = needed.slice(0, budget > 0 ? Math.max(1, fit) : 0);
  if (reviewing.length) {
    blocks.push({ kind: 'review', skills: reviewing, minutes: Math.min(left, Math.ceil(reviewing.length * PLAN.reviewMinutes)) });
    left -= blocks[0].minutes;
    for (const k of reviewing) {
      w.memory.set(k, remembered(w.memory.get(k)!, at));
      for (const s of due) if (s !== k && !reviewing.includes(s) && ancestors(k).has(s)) w.memory.set(s, remembered(w.memory.get(s)!, at, MEMORY.supportCredit));
    }
  }

  // ---- lessons
  for (let track = nextLesson(w); track && left > 0; track = nextLesson(w)) {
    const job = w.left.get(track)!;
    const weak = w.refresh.get(track);
    if (weak && left >= PLAN.refreshMinutes) {
      blocks.push({ kind: 'refresh', skill: weak, forTrack: track, minutes: PLAN.refreshMinutes });
      left -= PLAN.refreshMinutes;
      w.refresh.delete(track);
      w.memory.set(weak, remembered(w.memory.get(weak) ?? null, at));
    }
    const minutes = Math.min(left, Math.ceil(job.minutes));
    // Too little time to start something new, unless this is all the time there is today.
    if (minutes <= 0 || (minutes < Math.min(PLAN.lessonBlock, Math.ceil(job.minutes)) && blocks.length > 0)) break;
    const finishes = minutes >= Math.ceil(job.minutes);
    blocks.push(job.recheck ? { kind: 'recheck', track, minutes } : { kind: 'lesson', track, minutes, resume: job.started, finishes });
    left -= minutes;
    if (finishes) { w.left.delete(track); w.memory.set(track, remembered(w.memory.get(track) ?? null, at)); }
    else { w.left.set(track, { ...job, minutes: job.minutes - minutes, started: true }); break; }
  }

  // ---- mixed exam practice, once the lessons are done or the exam is close
  const records = [...new Set(w.order.filter((t) => w.memory.has(t)).map(recordOfTrack))];
  if (left > 0 && left >= Math.min(PLAN.examBlock, budget) && records.length && (revising || !w.left.size)) {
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
    const budget = Math.max(0, i.minutes[new Date(at).getDay()] - (d === 0 ? i.spent ?? 0 : 0));
    out.push(planDay(w, at, budget, i.examAt));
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
      planDay(w, at, Math.max(0, minutes[new Date(at).getDay()] - (d === 0 ? i.spent ?? 0 : 0)), i.examAt);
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
