// The learner model: everything Cadence believes about a student, worked out from the
// evidence log and nothing else.
import { SKILL_BY_ID } from '../content/curriculum';
import { isTrackId } from '../content/ids';
import { DAILY_NOISE, DAY, HINTED_WEIGHT, LEARNING_NOISE, MASTERY, MAX_HINTS_FOR_EVIDENCE, MEMORY, PRIOR, SUPPORT_B } from './params';
import { type AnswerEvent, inOrder, isRight, isTest, isUnaided } from './events';
import { type Item, itemById, slipsOf } from './items';
import { type Belief, type Part, chanceAbove, chanceRight, update } from './model';
import { type Memory, dueAt, missed, recall, remembered } from './memory';
import { type Suspicion, gotRight, levelOf, sawSlip, skillBehind } from './misconceptions';
import type { SkillCode } from './skills';
import type { SlipId } from '../content/types';

/** The latest unaided answer to one question type. */
export interface ItemRecord { at: number; right: boolean; seeds: number[] }

export interface SkillState {
  belief: Belief;
  /** Last answer that said anything about this skill. */
  at: number;
  memory: Memory | null;
  /** Full-weight answers where this was the skill being asked about, and how many were right. */
  asked: number;
  right: number;
  /** Total share of blame for wrong answers where it was only a supporting skill. */
  blamed: number;
  secureAt: number | null;
  goldAt: number | null;
}

export interface Learner {
  skills: ReadonlyMap<SkillCode, SkillState>;
  suspicions: ReadonlyMap<SlipId, Suspicion>;
  items: ReadonlyMap<string, ItemRecord>;
  /** Written and choice answers per skill, for telling recognising from producing. */
  formats: ReadonlyMap<SkillCode, { choice: Tally; written: Tally }>;
  /** Surprising one-off misses by a student who can do the skill, newest last. */
  careless: { at: number; skill: SkillCode; item: string }[];
  /** Question types most recently seen, newest last. */
  recent: string[];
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

const fresh = (skill: SkillCode): SkillState => ({ belief: prior(skill), at: 0, memory: null, asked: 0, right: 0, blamed: 0, secureAt: null, goldAt: null });

export const emptyLearner = (): Learner => ({
  skills: new Map(), suspicions: new Map(), items: new Map(), formats: new Map(), careless: [], recent: [], count: 0, unknown: 0,
});

export const stateOf = (l: Learner, skill: SkillCode): SkillState => l.skills.get(skill) ?? fresh(skill);

/** Belief now: a little looser for every day the skill has not been used. */
export function beliefNow(l: Learner, skill: SkillCode, now: number): Belief {
  const s = stateOf(l, skill);
  if (!s.at) return s.belief;
  const start = prior(skill).v;
  const days = Math.max(0, now - s.at) / DAY;
  return { mu: s.belief.mu, v: s.belief.v >= start ? s.belief.v : Math.min(start, s.belief.v + DAILY_NOISE * days) };
}

export const recallNow = (l: Learner, skill: SkillCode, now: number) => recall(stateOf(l, skill).memory, now);

function partsOf(l: Learner, item: Item, now: number, extra: SkillCode[] = []): { skills: SkillCode[]; parts: Part[] } {
  const skills = [item.target, ...item.supports, ...extra];
  return { skills, parts: skills.map((k, i) => ({ belief: beliefNow(l, k, now), b: i === 0 ? item.b : SUPPORT_B, recall: recallNow(l, k, now) })) };
}

/** Chance this student gets this question right now, first time and without help. */
export const predict = (l: Learner, item: Item, now: number) => chanceRight(partsOf(l, item, now).parts, item.guess);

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
  if (weight === 0) return { ...l, recent, items, count: l.count + 1 };

  // ---- which skills this answer is about. A written slip names the skill that failed, so
  // the blame goes there; a wrong choice may be a guess, so it is shared out as usual.
  const slips = e.slip ? [...new Set([e.slip, ...(e.also ?? [])])] : [];
  const owners = [...new Set(slips.map((s) => skillBehind(s, item)))];
  const named = !right && !item.choice && owners.length === 1 ? owners[0] : null;
  const { skills, parts } = partsOf(l, item, now, named && named !== item.target && !item.supports.includes(named) ? [named] : []);
  const noise = isTest(e.mode) ? LEARNING_NOISE.test : LEARNING_NOISE.practice;
  const all = update(parts, item.guess, e.score, weight, noise);
  const at = named ? skills.indexOf(named) : -1;
  const focus = named ? update([parts[at]], item.guess, e.score, weight, noise) : null;

  const next = new Map(l.skills);
  skills.forEach((k, i) => {
    const s = stateOf(l, k);
    if (focus && i !== at) {
      // Another skill was shown to be the one that failed. The rest were used, and nothing more is known.
      next.set(k, { ...s, belief: parts[i].belief, at: now });
      return;
    }
    const target = i === 0;
    // Loosening never makes Cadence less sure than it was before it had met the student.
    const { mu, v } = focus ? focus.beliefs[0] : all.beliefs[i];
    const belief = { mu, v: Math.min(v, prior(k).v) };
    let memory = s.memory;
    if (right && unaided) memory = remembered(memory, now, (target ? 1 : MEMORY.supportCredit) * weight);
    else if (!right) memory = missed(memory, now, focus ? focus.forgot[0] : all.forgot[i]);
    next.set(k, {
      ...s, belief, memory, at: now,
      asked: s.asked + (target && weight === 1 ? 1 : 0),
      right: s.right + (target && weight === 1 && right ? 1 : 0),
      blamed: s.blamed + (!right && (focus || !target) ? (focus ? 1 : all.blame[i]) : 0),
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
  const careless = !right && wasSecure && !slipIsHabit && all.expected >= SURPRISE
    ? [...l.careless, { at: now, skill: item.target, item: item.id }].slice(-20) : l.careless;

  const out: Learner = { skills: next, suspicions, items, formats, careless, recent, count: l.count + 1, unknown: l.unknown };
  // ---- secure and gold are moments, so they are fixed as the log is read
  for (const k of skills) {
    const s = next.get(k)!;
    const ok = judge(out, k, now);
    const gap = l.skills.get(k)?.at ? now - l.skills.get(k)!.at : 0;
    const secureAt = s.secureAt === null ? (ok.secure ? now : null) : ok.sure < 0.5 ? null : s.secureAt;
    const goldNow = right && unaided && k === item.target && s.secureAt !== null && gap >= MASTERY.goldDays * DAY
      && chanceAbove(s.belief, MASTERY.goldThreshold) >= MASTERY.sure;
    next.set(k, { ...s, secureAt, goldAt: secureAt === null ? null : s.goldAt ?? (goldNow ? now : null) });
  }
  return out;
}

export const learnerFrom = (events: readonly AnswerEvent[]): Learner => inOrder(events).reduce(step, emptyLearner());

// ---------------------------------------------------------------- mastery

export interface Judgement {
  /** Chance the student is right at least 70% of the time on routine exam questions. */
  sure: number;
  secure: boolean;
  /** What is still missing, for telling the student. */
  missing: ('evidence' | 'variety' | 'written' | 'misconception')[];
}

/** Is this skill secure? Being sure is not enough: the evidence must also be varied, and written. */
export function judge(l: Learner, skill: SkillCode, now: number): Judgement {
  const sure = chanceAbove(beliefNow(l, skill, now), MASTERY.threshold);
  const good = [...l.items].filter(([id, r]) => r.right && itemById(id)?.target === skill).map(([id]) => itemById(id)!);
  const missing: Judgement['missing'] = [];
  if (sure < MASTERY.sure) missing.push('evidence');
  if (good.length < MASTERY.templates) missing.push('variety');
  // Earlier skills are checked with short written questions, so only lessons need exam level.
  if (!good.some((i) => !i.choice && (i.level >= MASTERY.writtenLevel || !isTrackId(skill)))) missing.push('written');
  if ([...l.suspicions].some(([slip, x]) => levelOf(x) === 'pattern' && itemById(x.item) && skillBehind(slip, itemById(x.item)!) === skill)) missing.push('misconception');
  return { sure, secure: missing.length === 0, missing };
}

export type Standing = 'not-seen' | 'learning' | 'secure' | 'gold';
export function standing(l: Learner, skill: SkillCode): Standing {
  const s = l.skills.get(skill);
  if (!s) return 'not-seen';
  return s.goldAt !== null ? 'gold' : s.secureAt !== null ? 'secure' : 'learning';
}

/** When a skill should next be reviewed, once there is something to remember. */
export const nextReview = (l: Learner, skill: SkillCode): number | null => {
  const m = l.skills.get(skill)?.memory;
  return m ? dueAt(m) : null;
};
