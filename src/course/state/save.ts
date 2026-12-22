// Reading, checking and combining saved courses.
//
// Three rules. Nothing on disk is trusted: every field is checked, bad answers are left
// out and counted, and everything else in the save is kept. Nothing is thrown away: a
// save that cannot be read at all is put aside, not overwritten. And saves are combined,
// not replaced: two tabs, or an old copy, give the same result in either order.
import type { RecordId, SlipId, TrackId } from '../content/types';
import { SLIPS } from '../content/slips';
import { RECORD_IDS, TRACK_ORDER, isTrackId } from '../content/ids';
import { type AnswerEvent, EVENT_MODES, inOrder, mergeEvents } from '../learning/events';
import { OLD_KEY, courseKey } from './key';
import { type CourseState, type LessonState, type RecordSets, type SetResult, defaultPlan, emptyLesson, initialCourse } from './course';

type Loose = Record<string, unknown>;
const isObject = (x: unknown): x is Loose => typeof x === 'object' && x !== null && !Array.isArray(x);
const number = (x: unknown, lo: number, hi: number): number | undefined => (typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? x : undefined);
const whole = (x: unknown, lo: number, hi: number): number | undefined => { const n = number(x, lo, hi); return n !== undefined && Number.isInteger(n) ? n : undefined; };
/** A time between 2000 and 2100, in milliseconds. */
const time = (x: unknown) => number(x, 946_684_800_000, 4_102_444_800_000);
const isSlip = (x: unknown): x is SlipId => typeof x === 'string' && Object.hasOwn(SLIPS, x);
const drop = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** Longest answer kept with a log entry. */
export const MAX_RESPONSE = 400;
const MAX_NOTE = 5000;

/** One log entry, or null if any part that matters is missing or impossible. */
export function readEvent(x: unknown): AnswerEvent | null {
  if (!isObject(x)) return null;
  const at = time(x.at); const seed = whole(x.seed, -1e9, 1e10); const score = number(x.score, 0, 1); const hints = whole(x.hints, 0, 4);
  if (typeof x.id !== 'string' || !x.id || x.id.length > 80 || typeof x.item !== 'string' || !x.item || x.item.length > 80) return null;
  if (at === undefined || seed === undefined || score === undefined || hints === undefined) return null;
  if (typeof x.track !== 'string' || !isTrackId(x.track)) return null;
  const mode = EVENT_MODES.find((m) => m === x.mode);
  if (!mode) return null;
  const also = Array.isArray(x.also) ? x.also.filter(isSlip) : [];
  return drop<AnswerEvent>({
    id: x.id, at, track: x.track, item: x.item, seed, mode, score, hints,
    opened: x.opened === true ? true : undefined,
    response: typeof x.response === 'string' ? x.response.slice(0, MAX_RESPONSE) : undefined,
    slip: isSlip(x.slip) ? x.slip : undefined,
    also: also.length ? also : undefined,
    seconds: number(x.seconds, 0, 86_400),
    confidence: whole(x.confidence, 1, 4) as AnswerEvent['confidence'],
    demo: x.demo === true ? true : undefined,
  });
}

function readLesson(x: unknown): LessonState {
  if (!isObject(x)) return emptyLesson();
  const e = isObject(x.exam) ? x.exam : null;
  const of = e ? whole(e.of, 1, 100) : undefined;
  const got = e && of ? whole(e.got, 0, of) : undefined;
  const at = e ? time(e.at) : undefined;
  return drop<LessonState>({
    beat: whole(x.beat, 0, 7) ?? 0, done: x.done === true, at: time(x.at) ?? 0,
    startedAt: time(x.startedAt), oldPressAt: time(x.oldPressAt), provedIt: x.provedIt === true ? true : undefined,
    exam: of !== undefined && got !== undefined && at !== undefined ? { got, of, at, confidence: whole(e!.confidence, 0, 4) ?? 0 } : undefined,
    note: typeof x.note === 'string' ? x.note.slice(0, MAX_NOTE) : undefined, noteAt: time(x.noteAt),
  });
}

function readResult(x: unknown): SetResult | undefined {
  if (!isObject(x)) return undefined;
  const at = time(x.at); const of = whole(x.of, 1, 200); const got = of ? whole(x.got, 0, of) : undefined;
  if (at === undefined || of === undefined || got === undefined) return undefined;
  const perTrack: SetResult['perTrack'] = {};
  if (isObject(x.perTrack)) for (const [k, v] of Object.entries(x.perTrack)) {
    if (!isTrackId(k) || !isObject(v)) continue;
    const o = whole(v.of, 0, 100); const g = o !== undefined ? whole(v.got, 0, o) : undefined;
    if (o !== undefined && g !== undefined) perTrack[k] = { got: g, of: o };
  }
  return { at, got, of, perTrack };
}

function readSets(x: unknown): RecordSets | undefined {
  if (!isObject(x)) return undefined;
  const soundcheck = readResult(x.soundcheck);
  const c = readResult(x.checkpoint);
  const raw = x.checkpoint as Loose | undefined;
  return drop<RecordSets>({ soundcheck, checkpoint: c && { ...c, passed: raw!.passed === true, best: whole(raw!.best, 0, c.of) ?? c.got } });
}

export interface Read {
  state: CourseState;
  /** Answers that were damaged and had to be left out. */
  dropped: number;
  /** The save could not be read at all. */
  broken: boolean;
}

/** Reads a saved course of any version. Never throws. */
export function readSave(raw: string | null, now = Date.now()): Read {
  const fresh: Read = { state: initialCourse(), dropped: 0, broken: false };
  if (!raw) return fresh;
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return { ...fresh, broken: true }; }
  if (!isObject(data)) return { ...fresh, broken: true };
  if (data.v === 1) return fromV1(data, now);
  if (data.v !== 2) return { ...fresh, broken: true };
  const list = Array.isArray(data.events) ? data.events : [];
  const events = list.map(readEvent).filter((e) => e !== null);
  const lessons = isObject(data.lessons) ? data.lessons : {};
  const set = isObject(data.settings) ? data.settings : {};
  const plan = isObject(set.plan) ? set.plan : {};
  const usual = defaultPlan();
  const minutes = Array.isArray(plan.minutes) && plan.minutes.length === 7 ? plan.minutes.map((m, i) => number(m, 0, 600) ?? usual.minutes[i]) : usual.minutes;
  return {
    state: {
      v: 2, epoch: whole(data.epoch, 0, 1e6) ?? 0,
      events: mergeEvents(events, []),
      lessons: Object.fromEntries(TRACK_ORDER.map((id) => [id, readLesson(lessons[id])])) as CourseState['lessons'],
      sets: readAllSets(data.sets),
      settings: {
        at: time(set.at) ?? 0, offsetDays: number(set.offsetDays, 0, 3650) ?? 0, withFocus: set.withFocus !== false,
        plan: { examAt: plan.examAt === null ? null : time(plan.examAt) ?? usual.examAt, minutes },
      },
    },
    dropped: list.length - events.length, broken: false,
  };
}

function readAllSets(x: unknown): CourseState['sets'] {
  const out: CourseState['sets'] = {};
  if (isObject(x)) for (const r of RECORD_IDS) { const s = readSets(x[r]); if (s && Object.keys(s).length) out[r] = s; }
  return out;
}

/** Two question types had the same ids as two in Transformations. */
const RENAMED: Partial<Record<TrackId, Record<string, string>>> = { 'tangents-normals': { 't4-exam1': 'tn-exam1', 't4-exam2': 'tn-exam2' } };

/**
 * A save from the first version. Its attempts become log entries, so nothing learned is
 * lost, but they are read strictly: "right after some tries" was a miss first. A lesson
 * finished under the old two-question check keeps its place and comes back as a replay.
 */
function fromV1(data: Loose, now: number): Read {
  const state = initialCourse();
  const list = Array.isArray(data.attempts) ? data.attempts : [];
  let dropped = 0;
  const events = list.flatMap((a, i): AnswerEvent[] => {
    if (!isObject(a) || typeof a.template !== 'string' || typeof a.track !== 'string' || !isTrackId(a.track)) { dropped += 1; return []; }
    // Spotting the Rival's slip was logged as practice. It is not an answer to a question.
    if (a.template.startsWith('rival-')) return [];
    const hints = whole(a.hints, 0, 4) ?? 0;
    const e = readEvent({
      id: `v1-${a.at}-${i}`, at: a.at, track: a.track, item: RENAMED[a.track]?.[a.template] ?? a.template,
      // The seed was not kept. A different one each time, so no two count as the same question.
      seed: -(i + 1), mode: a.mode, hints, opened: hints >= 4,
      score: a.correct === true && (a.firstTry === true || hints > 0) ? 1 : 0,
      slip: a.slip, demo: typeof a.at === 'number' && a.at > now ? true : undefined,
    });
    if (!e) { dropped += 1; return []; }
    return [e];
  });
  const tracks = isObject(data.tracks) ? data.tracks : {};
  for (const id of TRACK_ORDER) {
    const t = tracks[id];
    if (!isObject(t)) continue;
    const beat = whole(t.beat, 0, 8) ?? 0;
    const pressedAt = time(t.pressedAt);
    const l = readLesson({ ...t, beat: beat === 8 ? 0 : beat, done: beat === 8 || pressedAt !== undefined, at: t.startedAt, oldPressAt: pressedAt });
    state.lessons[id] = l;
  }
  state.sets = readAllSets(data.sets);
  // Before there were two records, there was one Soundcheck and Checkpoint, for Transformations.
  if (!state.sets.transformations) { const s = readSets({ soundcheck: data.soundcheck, checkpoint: data.checkpoint }); if (s && Object.keys(s).length) state.sets.transformations = s; }
  state.settings.offsetDays = number(data.offsetDays, 0, 3650) ?? 0;
  state.settings.withFocus = data.withFocus !== false;
  return { state: { ...state, events: inOrder(events) }, dropped, broken: false };
}

// ---------------------------------------------------------------- combining

const later = <T>(a: T | undefined, b: T | undefined, at: (x: T) => number): T | undefined => {
  if (a === undefined || b === undefined) return a ?? b;
  if (at(a) !== at(b)) return at(a) > at(b) ? a : b;
  return JSON.stringify(a) >= JSON.stringify(b) ? a : b;
};
const earliest = (a?: number, b?: number) => (a === undefined ? b : b === undefined ? a : Math.min(a, b));

function mergeLesson(a: LessonState, b: LessonState): LessonState {
  const place = later({ beat: a.beat, at: a.at }, { beat: b.beat, at: b.at }, (x) => x.at)!;
  const note = later(a.note === undefined ? undefined : { note: a.note, noteAt: a.noteAt }, b.note === undefined ? undefined : { note: b.note, noteAt: b.noteAt }, (x) => x.noteAt ?? 0);
  return drop<LessonState>({
    ...place, done: a.done || b.done, startedAt: earliest(a.startedAt, b.startedAt), oldPressAt: earliest(a.oldPressAt, b.oldPressAt),
    provedIt: a.provedIt || b.provedIt || undefined, exam: later(a.exam, b.exam, (x) => x.at), ...note,
  });
}

function mergeSets(a: RecordSets = {}, b: RecordSets = {}): RecordSets {
  // `passed` and `best` cover every try, so they are combined below and take no part in choosing the latest.
  const latest = (x?: SetResult): SetResult | undefined => x && { at: x.at, got: x.got, of: x.of, perTrack: x.perTrack };
  const c = later(latest(a.checkpoint), latest(b.checkpoint), (x) => x.at);
  return drop<RecordSets>({
    soundcheck: later(a.soundcheck, b.soundcheck, (x) => x.at),
    checkpoint: c && { ...c, passed: !!(a.checkpoint?.passed || b.checkpoint?.passed), best: Math.max(a.checkpoint?.best ?? 0, b.checkpoint?.best ?? 0) },
  });
}

/** Two saves of one student's course as one. The order of the arguments never matters. */
export function mergeCourse(a: CourseState, b: CourseState): CourseState {
  if (a.epoch !== b.epoch) return a.epoch > b.epoch ? a : b;
  const sets: CourseState['sets'] = {};
  for (const r of RECORD_IDS as RecordId[]) if (a.sets[r] || b.sets[r]) sets[r] = mergeSets(a.sets[r], b.sets[r]);
  return {
    v: 2, epoch: a.epoch, events: mergeEvents(a.events, b.events),
    lessons: Object.fromEntries(TRACK_ORDER.map((id) => [id, mergeLesson(a.lessons[id], b.lessons[id])])) as CourseState['lessons'],
    sets, settings: later(a.settings, b.settings, (x) => x.at)!,
  };
}

// ---------------------------------------------------------------- the device

/** What this needs from localStorage. */
export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Opens a student's course: this device's save, anything left by the first version, and guest work done before signing in. */
export function openCourse(store: Store, account: string | null, now = Date.now()): Read {
  const key = courseKey(account);
  const take = (k: string): Read => {
    const raw = store.getItem(k);
    const r = readSave(raw, now);
    // Put it aside before anything can write over it.
    if (raw && (r.broken || r.dropped)) store.setItem(`${k}.damaged`, raw);
    return r;
  };
  let out = take(key);
  const add = (r: Read) => { out = { state: mergeCourse({ ...r.state, epoch: out.state.epoch }, out.state), dropped: out.dropped + r.dropped, broken: out.broken || r.broken }; };
  const old = store.getItem(OLD_KEY);
  // Guest work moves into the first account that signs in, and is not left for the next.
  const guest = account ? store.getItem(courseKey(null)) : null;
  if (old) add(take(OLD_KEY));
  if (guest) add(take(courseKey(null)));
  if (old || guest) {
    store.setItem(key, JSON.stringify(out.state));
    if (old) { store.setItem(`${OLD_KEY}.kept`, old); store.removeItem(OLD_KEY); }
    if (guest) store.removeItem(courseKey(null));
  }
  return out;
}

/** Saves, first taking in anything another tab has written. Returns what is now on the device, or null if it could not be saved. */
export function saveCourse(store: Store, account: string | null, state: CourseState): CourseState | null {
  const key = courseKey(account);
  try {
    const raw = store.getItem(key);
    const there = raw ? readSave(raw) : null;
    const merged = there && !there.broken ? mergeCourse(state, there.state) : state;
    const json = JSON.stringify(merged);
    if (json !== raw) store.setItem(key, json);
    return merged;
  } catch { return null; }
}
