// The learner model: everything Cadence believes about a student, worked out from the
// evidence log and nothing else.
import { SKILL_BY_ID } from '../content/curriculum';
import { isTrackId } from '../content/ids';
import { DAILY_NOISE, DAY, HINTED_WEIGHT, LEARNING_GAIN, LEARNING_NOISE, MASTERY, MAX_HINTS_FOR_EVIDENCE, MEMORY, PRIOR, SHARED_ABILITY, SUPPORT_B } from './params';
import { type AnswerEvent, inOrder, isRight, isTest, isUnaided } from './events';
import { type Item, itemById, itemsAbout, slipsOf, trackedSkills } from './items';
import { type Belief, type Field, type Part, beliefIn, chanceAble, chanceRight, lift, loosen, startField, update } from './model';
import { type Memory, dueAt, missed, recall, remembered } from './memory';
import { type Suspicion, gotRight, levelOf, sawSlip, skillBehind } from './misconceptions';
import type { SkillCode } from './skills';
import type { SlipId, TrackId } from '../content/types';

/** The latest unaided answer to one question type. */
export interface ItemRecord { at: number; right: boolean; seeds: number[] }

export interface SkillState {
  /** Last answer that said anything about this skill. */
  at: number;
  memory: Memory | null;
  /** Full-weight answers where this was the skill being asked about, and how many were right. */
  asked: number;
  right: number;
  /** Total share of blame for wrong answers where it was only a supporting skill. */
  blamed: number;
  /** The part of that blame which has built up since the skill was last asked about directly. */
  suspect: number;
  /**
   * The unbroken run of exam-level test answers on this skill, as the chance that a student
   * who gets only half of them right would have managed it. 1 when there is no run.
   */
  luck: number;
  /** When it became secure. null while it is not, even if it once was. */
  secureAt: number | null;
  /** The first time it was ever secure. */
  firstSecureAt: number | null;
  goldAt: number | null;
}

export interface Learner {
  /** Ability in every skill, held together so evidence about one informs the others. */
  field: Field;
  /** Skills some answer has said something about directly. */
  skills: ReadonlyMap<SkillCode, SkillState>;
  suspicions: ReadonlyMap<SlipId, Suspicion>;
  items: ReadonlyMap<string, ItemRecord>;
  /** Written and choice answers per skill, for telling recognising from producing. */
  formats: ReadonlyMap<SkillCode, { choice: Tally; written: Tally }>;
  /** Surprising one-off misses by a student who can do the skill, newest last. */
  careless: { at: number; skill: SkillCode; item: string }[];
  /** Question types most recently seen, newest last. */
  recent: string[];
  /** Practice questions done in each lesson since its last exam check, over however many visits, and when the last one was. */
  practised: ReadonlyMap<TrackId, { n: number; at: number }>;
  count: number;
  /** Log entries that name a question type this version does not have. */
  unknown: number;
}
/** A miss is called careless only when Cadence expected a right answer at least this strongly. */
const SURPRISE = 0.7;
export interface Tally { right: number; total: number; guess: number }

export function prior(skill: SkillCode): Belief {
  if (isTrackId(skill)) return { ...PRIOR.lesson };
  return { ...(SKILL_BY_ID[skill]?.unit === '1/2' ? PRIOR.earlier : PRIOR.course) };
}

const fresh = (): SkillState => ({ at: 0, memory: null, asked: 0, right: 0, blamed: 0, suspect: 0, luck: 1, secureAt: null, firstSecureAt: null, goldAt: null });

export const emptyLearner = (): Learner => ({
  field: startField(trackedSkills(), prior, SHARED_ABILITY),
  skills: new Map(), suspicions: new Map(), items: new Map(), formats: new Map(), careless: [], recent: [], practised: new Map(), count: 0, unknown: 0,
});

export const stateOf = (l: Learner, skill: SkillCode): SkillState => l.skills.get(skill) ?? fresh();

/** Belief now: a little looser for every day the skill has not been used. */
const settled = (l: Learner, skills: readonly SkillCode[], now: number): Field => loosen(l.field,
  new Map(skills.map((k) => { const { at } = stateOf(l, k); return [k, at ? (DAILY_NOISE * Math.max(0, now - at)) / DAY : 0]; })), (k) => prior(k).v);

export function beliefNow(l: Learner, skill: SkillCode, now: number): Belief {
  if (!l.field.ids.includes(skill)) return prior(skill);
  const { mu, v } = beliefIn(l.field, skill);
  const { at } = stateOf(l, skill);
  return { mu, v: at ? Math.max(v, Math.min(prior(skill).v, v + (DAILY_NOISE * Math.max(0, now - at)) / DAY)) : v };
}

export const recallNow = (l: Learner, skill: SkillCode, now: number) => recall(stateOf(l, skill).memory, now);

export function partsOf(l: Learner, item: Item, now: number, extra: SkillCode[] = []): Part[] {
  return [item.target, ...item.supports, ...extra].map((skill, i) => ({ skill, b: i === 0 ? item.b : SUPPORT_B, recall: recallNow(l, skill, now) }));
}

/** Chance this student gets this question right now, first time and without help. */
export function predict(l: Learner, item: Item, now: number): number {
  const parts = partsOf(l, item, now);
  return chanceRight(settled(l, parts.map((p) => p.skill), now), parts, item.guess);
}

/** How much one answer counts. A right answer with help says little; a wrong one always counts in full. */
export function weightOf(e: AnswerEvent, seenBefore: boolean): number {
  if (!isRight(e) && e.score === 0) return e.opened ? 0 : 1;
  if (e.opened || e.hints > MAX_HINTS_FOR_EVIDENCE) return 0;
  const help = e.hints > 0 ? HINTED_WEIGHT : 1;
  // Getting the very same question right again may be memory of the answer.
  return seenBefore ? help * HINTED_WEIGHT : help;
}

export function step(l: Learner, e: AnswerEvent): Learner {
  const item = itemById(e.item);
  if (!item) return { ...l, unknown: l.unknown + 1 };
  const now = e.at;
  const record = l.items.get(item.id);
  const seenBefore = !!record && (item.variety === 1 || record.seeds.includes(e.seed));
  const weight = weightOf(e, seenBefore);
  const right = isRight(e);
  const unaided = isUnaided(e);
  const recent = [...l.recent, item.id].slice(-8);
  const items = new Map(l.items);
  items.set(item.id, { at: now, right: right && unaided, seeds: [...(record?.seeds ?? []), e.seed].slice(-30) });
  const practised = e.mode === 'practice' ? new Map(l.practised).set(e.track, { n: (l.practised.get(e.track)?.n ?? 0) + 1, at: now })
    : (e.mode === 'exam' || e.mode === 'prove') && l.practised.has(e.track) ? new Map([...l.practised].filter(([t]) => t !== e.track)) : l.practised;
  if (weight === 0) return { ...l, recent, items, practised, count: l.count + 1 };

  // ---- which skills this answer is about. A written slip names the skill that failed, so
  // the blame goes there; a wrong choice may be a guess, so it is shared out as usual.
  const slips = e.slip ? [...new Set([e.slip, ...(e.also ?? [])])] : [];
  const owners = [...new Set(slips.map((s) => skillBehind(s, item)))];
  const named = !right && !item.choice && owners.length === 1 ? owners[0] : null;
  const parts = partsOf(l, item, now, named && named !== item.target && !item.supports.includes(named) ? [named] : []);
  const skills = parts.map((p) => p.skill);
  const before = settled(l, skills, now);
  const at = named ? skills.indexOf(named) : -1;
  // With a named slip, the answer is evidence about that one skill. The covariance then
  // lifts any suspicion the others had been sharing.
  const using = named ? [parts[at]] : parts;
  const said = update(before, using, item.guess, e.score, weight);
  const surprise = named ? chanceRight(before, parts, item.guess) : said.expected;
  const kind = isTest(e.mode) ? 'test' : 'practice';
  const field = lift(loosen(said.field, new Map(skills.map((k) => [k, LEARNING_NOISE[kind] * weight])), (k) => prior(k).v), item.target, LEARNING_GAIN[kind] * weight);

  const next = new Map(l.skills);
  skills.forEach((k, i) => {
    const s = stateOf(l, k);
    // Another skill was shown to be the one that failed: this one was used, and no more is known.
    if (named && i !== at) { next.set(k, { ...s, at: now }); return; }
    const target = i === 0;
    const j = named ? 0 : i;
    const blame = right ? 0 : named ? 1 : target ? 0 : said.blame[i];
    let memory = s.memory;
    if (right && unaided) memory = remembered(memory, now, (target ? 1 : MEMORY.supportCredit) * weight);
    else if (!right) memory = missed(memory, now, said.forgot[j]);
    next.set(k, {
      ...s, memory, at: now,
      asked: s.asked + (target && weight === 1 ? 1 : 0),
      right: s.right + (target && weight === 1 && right ? 1 : 0),
      blamed: s.blamed + blame, suspect: target ? 0 : s.suspect + blame,
      luck: !right && (target || blame >= 0.5) ? 1
        : target && right && unaided && !seenBefore && kind === 'test' && (item.examOnly || item.level >= MASTERY.writtenLevel)
          ? s.luck * (item.guess + (1 - item.guess) * MASTERY.run.able) : s.luck,
    });
  });

  // ---- misconceptions
  let suspicions: Map<SlipId, Suspicion> = new Map(l.suspicions);
  if (!right && slips.length) suspicions = sawSlip(suspicions, slips, item, now);
  else if (right && unaided && [...suspicions.keys()].some((k) => item.catches.has(k))) suspicions = gotRight(suspicions, item, new Set(slipsOf(item.make(e.seed))));

  // ---- choice against written
  const formats = new Map(l.formats);
  if (unaided) {
    const f = formats.get(item.target) ?? { choice: { right: 0, total: 0, guess: 0 }, written: { right: 0, total: 0, guess: 0 } };
    const add = (t: Tally): Tally => ({ right: t.right + (right ? 1 : 0), total: t.total + 1, guess: t.guess + item.guess });
    formats.set(item.target, item.choice ? { ...f, choice: add(f.choice) } : { ...f, written: add(f.written) });
  }

  const wasSecure = stateOf(l, item.target).secureAt !== null;
  const slipIsHabit = slips.some((s) => levelOf(suspicions.get(s)!) === 'pattern');
  const careless = !right && wasSecure && !slipIsHabit && surprise >= SURPRISE
    ? [...l.careless, { at: now, skill: item.target, item: item.id }].slice(-20) : l.careless;

  const out: Learner = { field, skills: next, suspicions, items, formats, careless, recent, practised, count: l.count + 1, unknown: l.unknown };
  // ---- secure and gold are moments, so they are fixed as the log is read
  for (const k of skills) {
    const s = next.get(k)!;
    const ok = judge(out, k);
    const gap = l.skills.get(k)?.at ? now - l.skills.get(k)!.at : 0;
    // Only a wrong answer can take it away.
    const secureAt = s.secureAt === null ? (ok.secure ? now : null) : !right && ok.sure < 0.5 ? null : s.secureAt;
    const goldNow = right && unaided && k === item.target && s.secureAt !== null && gap >= MASTERY.goldDays * DAY
      && ableNow(out, k, MASTERY.goldAble) >= MASTERY.sure;
    next.set(k, { ...s, secureAt, firstSecureAt: s.firstSecureAt ?? secureAt, goldAt: secureAt === null ? null : s.goldAt ?? (goldNow ? now : null) });
  }
  return out;
}

export const learnerFrom = (events: readonly AnswerEvent[]): Learner => inOrder(events).reduce(step, emptyLearner());

// ---------------------------------------------------------------- mastery

export interface Judgement {
  /** Chance the student can do routine exam questions on this skill often enough (`MASTERY.able`). */
  sure: number;
  secure: boolean;
  /** What is still missing, for telling the student. */
  missing: ('evidence' | 'variety' | 'written' | 'misconception')[];
}

/** The kinds of question a skill is judged on: its exam-level written ones, one for each set of skills they lean on. */
const standards = new Map<SkillCode, Item[]>();
function standardOf(skill: SkillCode): Item[] {
  let out = standards.get(skill);
  if (!out) {
    const all = itemsAbout(skill);
    const written = all.filter((i) => !i.choice && (!isTrackId(skill) || i.level === MASTERY.writtenLevel));
    out = [...new Map((written.length ? written : all).map((i) => [i.supports.join(), i])).values()];
    standards.set(skill, out);
  }
  return out;
}

/** Chance that routine exam questions on a skill can be done at least `share` of the time. */
export function ableNow(l: Learner, skill: SkillCode, share: number): number {
  const items = standardOf(skill);
  return items.reduce((s, i) => s + chanceAble(l.field, [i.target, ...i.supports].map((k, n) => ({ skill: k, b: n === 0 && isTrackId(skill) ? i.b : SUPPORT_B, recall: 1 })), share), 0) / items.length;
}

/**
 * Can practice on this skill show that a mistake has gone? A habit holds a lesson back
 * only then. An exam question can catch mistakes that a later lesson deals with, and
 * waiting here for those would never end.
 */
const practises = (skill: SkillCode, slip: SlipId) => itemsAbout(skill).some((i) => !i.examOnly && (i.catches.get(slip) ?? 0) >= 0.5);

/** Is this skill secure? Being sure is not enough: the evidence must also be varied, and written. */
export function judge(l: Learner, skill: SkillCode): Judgement {
  const sure = ableNow(l, skill, MASTERY.able);
  const good = [...l.items].filter(([id, r]) => r.right && itemById(id)?.target === skill).map(([id]) => itemById(id)!);
  const missing: Judgement['missing'] = [];
  if (sure < MASTERY.sure && stateOf(l, skill).luck > MASTERY.run.chance) missing.push('evidence');
  // Some earlier skills have only one kind of question so far, and nobody can do better than all of them.
  if (good.length < Math.min(MASTERY.templates, itemsAbout(skill).length)) missing.push('variety');
  // Earlier skills are checked with short written questions, so only lessons need exam level.
  if (!good.some((i) => !i.choice && (i.level >= MASTERY.writtenLevel || !isTrackId(skill)))) missing.push('written');
  if ([...l.suspicions].some(([slip, x]) => levelOf(x) === 'pattern' && itemById(x.item) && skillBehind(slip, itemById(x.item)!) === skill && practises(skill, slip))) missing.push('misconception');
  return { sure, secure: missing.length === 0, missing };
}

export type Standing = 'not-seen' | 'learning' | 'secure' | 'gold';
export function standing(l: Learner, skill: SkillCode): Standing {
  const s = l.skills.get(skill);
  if (!s) return 'not-seen';
  return s.goldAt !== null ? 'gold' : s.secureAt !== null ? 'secure' : 'learning';
}

/**
 * When a skill should next come back. With nothing right yet there is no memory to time it
 * from, so it is simply the next day. null when it has never been asked about.
 */
export const nextReview = (l: Learner, skill: SkillCode): number | null => {
  const s = l.skills.get(skill);
  return s?.memory ? dueAt(s.memory) : s?.asked ? s.at + MEMORY.retryDays * DAY : null;
};
