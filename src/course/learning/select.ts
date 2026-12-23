// Choosing the next question. Every choice is a score with named reasons, is the same
// for the same history, and comes back with the reason, so it can be shown and tested.
import { TRACK_CONTENT } from '../content/records';
import { RECORD_TRACKS } from '../content/ids';
import type { RecordId, SlipId, TrackId } from '../content/types';
import { DIAGNOSTIC, EXAM_CHECK, MASTERY, PRACTICE, SELECT } from './params';
import { type Item, allItems, itemById, itemsAbout, supportsOfLesson } from './items';
import { type Learner, judge, partsOf, predict, recallNow, stateOf } from './learner';
import { RECOGNITION_SURE, STRONG, recognitionGap, suspect, weakPrerequisite, worksInSupport } from './diagnose';
import { activeSuspicions } from './misconceptions';
import { beliefIn, update } from './model';
import type { SkillCode } from './skills';

export type Reason =
  | { code: 'probe'; slip: SlipId }
  | { code: 'check'; skill: SkillCode; forTrack: TrackId }
  | { code: 'refresh'; skill: SkillCode; forTrack: TrackId }
  | { code: 'review'; skill: SkillCode }
  | { code: 'write'; skill: SkillCode }
  | { code: 'level'; chance: number }
  | { code: 'measure'; skill: SkillCode }
  | { code: 'mixed'; skill: SkillCode }
  | { code: 'exam' };

export interface Pick { item: Item; seed: number; reason: Reason; chance: number }

/** A small, well-mixed hash, so the "random" seed of a question depends only on the history. */
export function mix(...xs: (string | number)[]): number {
  let h = 2166136261;
  for (const c of xs.join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h ^= h >>> 13; h = Math.imul(h, 1540483477); h ^= h >>> 15;
  return (h >>> 0) % 1_000_000 + 1;
}

/** A version of the question this student has not had recently. */
export function seedFor(l: Learner, item: Item): number {
  const used = new Set(l.items.get(item.id)?.seeds ?? []);
  for (let i = 0; ; i++) { const s = mix(item.id, l.count, i); if (!used.has(s) || i > 40) return s; }
}

/** Highest at the target chance. The long tails matter: far from the target, closer must still beat further. */
const fit = (chance: number) => 1 / (1 + ((chance - SELECT.target) / SELECT.spread) ** 2);

/** 1 for a type not seen lately, down to 0.15 for the one just answered. */
function freshness(l: Learner, item: Item): number {
  const back = [...l.recent].reverse().indexOf(item.id);
  return back < 0 ? 1 : 1 - SELECT.repeat * SELECT.repeatFade ** back;
}

export interface Scored { item: Item; score: number; chance: number; probe: SlipId | null }

/** Scores questions for practice. Exposed so tests can see every factor's effect. */
export function scoreForPractice(l: Learner, items: readonly Item[], now: number): Scored[] {
  const active = activeSuspicions(l.suspicions);
  return items.map((item) => {
    const chance = predict(l, item, now);
    const f = l.formats.get(item.target);
    const recogniser = !!f && recognitionGap(f.choice, f.written) >= RECOGNITION_SURE;
    let score = fit(chance) * freshness(l, item) * (l.items.has(item.id) ? 1 : SELECT.unseen);
    if (item.choice) score *= recogniser ? SELECT.choice ** 2 : SELECT.choice;
    const probe = active.filter((a) => (item.catches.get(a.slip) ?? 0) >= 0.5)[0];
    if (probe) score *= 1 + (SELECT.probe - 1) * probe.x.p;
    if (item.variety < 4 && l.items.has(item.id)) score *= 0.3;
    return { item, score, chance, probe: probe?.slip ?? null };
  }).sort((a, b) => b.score - a.score || mix(a.item.id, l.count) - mix(b.item.id, l.count));
}

const practiceItems = (track: TrackId) => itemsAbout(track).filter((i) => !i.examOnly);

/**
 * The next practice question for a lesson. Two things come before the lesson itself, and
 * neither takes two questions in a row. If later misses keep pointing at an earlier
 * skill, ask about that skill directly to find out. If an earlier skill is known to be
 * failing, practise it, because working on the lesson on top of it would mostly rehearse
 * the failure.
 */
export function choosePractice(l: Learner, track: TrackId, now: number): Pick {
  const last = itemById(l.recent.at(-1) ?? '');
  const from = (skill: SkillCode, code: 'check' | 'refresh'): Pick | null => {
    if (last?.target === skill) return null;
    const best = scoreForPractice(l, itemsAbout(skill).filter((i) => !i.examOnly), now)[0];
    return best ? { item: best.item, seed: seedFor(l, best.item), chance: best.chance, reason: { code, skill, forTrack: track } } : null;
  };
  const doubt = suspect(l, track, now);
  const checking = doubt && from(doubt, 'check');
  if (checking) return checking;
  const weak = weakPrerequisite(l, track, now) ?? recovering(l, track, now);
  const refreshing = weak && from(weak.skill, 'refresh');
  if (refreshing) return refreshing;
  const best = scoreForPractice(l, practiceItems(track), now)[0];
  const f = l.formats.get(track);
  const reason: Reason = best.probe ? { code: 'probe', slip: best.probe }
    : f && !best.item.choice && recognitionGap(f.choice, f.written) >= RECOGNITION_SURE ? { code: 'write', skill: track }
      : { code: 'level', chance: best.chance };
  return { item: best.item, seed: seedFor(l, best.item), chance: best.chance, reason };
}

/** An earlier skill being refreshed right now carries on until it is clearly working, not just past the line. */
function recovering(l: Learner, track: TrackId, now: number): { skill: SkillCode } | null {
  for (const id of l.recent.slice(-3).reverse()) {
    const skill = itemById(id)?.target;
    if (skill && skill !== track && supportsOfLesson(track).includes(skill) && stateOf(l, skill).asked > stateOf(l, skill).right && worksInSupport(l, skill, now) < STRONG) return { skill };
  }
  return null;
}

/**
 * One question to review a skill: written if possible, hard enough to need recalling, and
 * a type not used last time. If the skill has only been shown on one kind of question so
 * far, a kind not yet answered right comes first.
 */
export function chooseReview(l: Learner, skill: SkillCode, now: number): Pick {
  const pool = itemsAbout(skill);
  const last = l.recent.at(-1);
  const unshown = judge(l, skill).missing.includes('variety') ? pool.filter((i) => !l.items.get(i.id)?.right) : [];
  const written = pool.filter((i) => !i.choice && i.level >= 2);
  const from = [unshown.filter((i) => !i.choice && i.id !== last), unshown.filter((i) => i.id !== last), written.filter((i) => i.id !== last), written, pool].find((p) => p.length)!;
  const best = scoreForPractice(l, from, now)[0];
  return { item: best.item, seed: seedFor(l, best.item), chance: best.chance, reason: { code: 'review', skill } };
}

/**
 * Mixed exam practice: an exam-level question from whichever finished lesson has the most
 * to gain, never the same lesson twice in a row. Most to gain means least likely to be
 * right today, counting both ability and forgetting.
 */
export function chooseMixed(l: Learner, tracks: readonly TrackId[], now: number): Pick {
  const last = itemById(l.recent.at(-1) ?? '')?.target;
  const pool = tracks.length > 1 ? tracks.filter((t) => t !== last) : tracks;
  const exam = (t: TrackId) => itemsAbout(t).filter((i) => i.level >= MASTERY.writtenLevel);
  const today = (t: TrackId) => exam(t).reduce((s, i) => s + predict(l, i, now), 0) / exam(t).length;
  const track = [...pool].sort((a, b) => today(a) - today(b) || mix(a, l.count) - mix(b, l.count))[0];
  const best = [...exam(track)].sort((a, b) => freshness(l, b) - freshness(l, a) || mix(a.id, l.count) - mix(b.id, l.count))[0];
  return { item: best, seed: seedFor(l, best), chance: predict(l, best, now), reason: { code: 'mixed', skill: track } };
}

/**
 * Has this practice session done its job? The first time through a lesson, that is when
 * the exam check is more likely than not to go well. Coming back to a lesson already
 * worked through, it is when the lesson is secure: unaided practice counts as evidence,
 * so there is no second exam check, whose feedback would only come at the end.
 *
 * `done` is this visit's count. The limits are for the whole lesson, so a student who
 * practises in short visits is not sent round again each day.
 */
export function practiceEnough(l: Learner, track: TrackId, done: number, again = false): boolean {
  if (done < PRACTICE.minAgain) return false;
  if (again) return done >= PRACTICE.maxAgain || judge(l, track).secure;
  const all = Math.max(done, l.practised.get(track)?.n ?? 0);
  return all >= PRACTICE.max || (all >= PRACTICE.min && judge(l, track).sure >= PRACTICE.ready);
}

/** Mixes skills so the same one never comes twice in a row when it can be avoided: choosing the method is part of the practice. */
export function interleave<T>(groups: readonly T[][]): T[] {
  const left = groups.map((g) => [...g]).filter((g) => g.length);
  const out: T[] = [];
  let last = -1;
  while (left.some((g) => g.length)) {
    let best = -1;
    left.forEach((g, i) => { if (g.length && i !== last && (best < 0 || g.length > left[best].length)) best = i; });
    if (best < 0) best = last;
    out.push(left[best].shift()!);
    last = best;
  }
  return out;
}

// ---------------------------------------------------------------- exam check

/**
 * Is the exam check worth sitting today, or is the lesson better left for another day?
 * With no answers yet, the check is how to find out. The student can always choose to sit it.
 */
export const worthTesting = (l: Learner, track: TrackId): boolean => stateOf(l, track).asked === 0 || judge(l, track).sure >= EXAM_CHECK.from;

export type ExamStep = { done: false; pick: Pick } | { done: true; pass: boolean; sure: number; missing: ReturnType<typeof judge>['missing'] };

/** One question already answered in this check. */
export interface Asked { item: string; right: boolean }

/**
 * The exam check for a lesson: exam questions, one at a time, until Cadence is sure either
 * way. `answered` is what this check has asked so far. A fixed two-question test passes a
 * student who is right 40% of the time more often than not within three tries; this one
 * uses everything known about the student, and asks more only when it matters. A miss
 * always earns one more question before a pass, so nobody passes on a failed paper.
 */
export function nextInExam(l: Learner, track: TrackId, answered: readonly Asked[], now: number, limits: { min: number; max: number } = EXAM_CHECK): ExamStep {
  const j = judge(l, track);
  const asked = answered.map((x) => x.item);
  const n = asked.length;
  const misses = answered.filter((x) => !x.right).length;
  // Nobody is sent away as not ready while every answer has been right.
  const hopeless = misses > 0 && j.sure <= MASTERY.notYet;
  if (n >= limits.min && ((j.secure && n >= limits.min + misses) || hopeless || n >= limits.max)) return { done: true, pass: j.secure && n >= limits.min + misses, sure: j.sure, missing: j.missing };
  const own = TRACK_CONTENT[track].exam.map((m) => itemById(m(1).template)!);
  const more = itemsAbout(track).filter((i) => !i.examOnly && !i.choice && i.level >= MASTERY.writtenLevel);
  const next = own.find((i) => !asked.includes(i.id))
    ?? [...more].sort((a, b) => asked.filter((x) => x === a.id).length - asked.filter((x) => x === b.id).length || freshness(l, b) - freshness(l, a) || (a.id < b.id ? -1 : 1))[0]
    ?? own[n % own.length];
  return { done: false, pick: { item: next, seed: seedFor(l, next), chance: predict(l, next, now), reason: { code: 'exam' } } };
}

// ---------------------------------------------------------------- finding a starting point

/** How much one answer is expected to shrink what is unknown about these skills. */
export function expectedGain(l: Learner, item: Item, skills: ReadonlySet<SkillCode>, now: number): number {
  const p = predict(l, item, now);
  const parts = partsOf(l, item, now);
  const v = (f: typeof l.field) => [...skills].reduce((s, k) => s + beliefIn(f, k).v, 0);
  const after = [1, 0].map((score) => v(update(l.field, parts, item.guess, score, 1).field));
  return v(l.field) - p * after[0] - (1 - p) * after[1];
}

export type DiagnosticStep = { done: false; pick: Pick } | { done: true };

/**
 * The Soundcheck: the question expected to teach Cadence most about this record's lessons,
 * one at a time. It stops early when every lesson is settled either way.
 */
export function nextInDiagnostic(l: Learner, record: RecordId, asked: readonly string[], now: number): DiagnosticStep {
  const lessons = RECORD_TRACKS[record];
  if (asked.length >= DIAGNOSTIC.max) return { done: true };
  const open = lessons.filter((t) => { const s = judge(l, t).sure; return s > 0.1 && s < MASTERY.sure; });
  if (asked.length >= DIAGNOSTIC.min && !open.length) return { done: true };
  const want = new Set<SkillCode>(open.length ? open : lessons);
  const pool = allItems().filter((i) => want.has(i.target) && !asked.includes(i.id) && i.minutes <= 3);
  const best = pool.map((item) => ({ item, gain: expectedGain(l, item, want, now) * (item.choice ? SELECT.choice : 1) }))
    .sort((a, b) => b.gain - a.gain || (a.item.id < b.item.id ? -1 : 1))[0];
  if (!best) return { done: true };
  return { done: false, pick: { item: best.item, seed: seedFor(l, best.item), chance: predict(l, best.item, now), reason: { code: 'measure', skill: best.item.target } } };
}

// ---------------------------------------------------------------- replays

export const REPLAY_MAX = 6;

/** What a replay asks: one question for each skill that is due, the most faded first. Different skills each time, so the topics are mixed. */
export function replaySkills(l: Learner, due: readonly SkillCode[], now: number, max = REPLAY_MAX): SkillCode[] {
  return [...new Set(due)].filter((k) => itemsAbout(k).length > 0).sort((a, b) => recallNow(l, a, now) - recallNow(l, b, now) || (a < b ? -1 : 1)).slice(0, max);
}
