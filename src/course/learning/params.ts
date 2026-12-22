// Every number the learning engine depends on, in one place, with the reason for it.
//
// "Source" says where a value comes from: a published result, a requirement of the maths,
// or a judgement that only real students can improve. `docs/methods/LEARNING_ENGINE.md`
// repeats this table, and `sim/` measures how much the judgements matter.
import type { Difficulty } from '../content/types';

export const DAY = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------- questions

/**
 * Difficulty of each level in log-odds, on the same scale as proficiency: level 3 is the
 * standard of a routine exam question, and defines zero. Equal steps of 0.75 mean a
 * student who is right half the time at one level is right 68% of the time one level down.
 * Judgement, to be replaced by calibration once there are real answers.
 */
export const DIFFICULTY_LOGITS: Record<Difficulty, number> = { 1: -1.5, 2: -0.75, 3: 0, 4: 0.75, 5: 1.5 };

/** Chance of writing a right answer with no knowledge: small, because answers are typed. Judgement. */
export const WRITTEN_GUESS = 0.02;

/** Chance that a student who can do a question still gets it wrong. Judgement; 5 to 10% is usual in published models. */
export const CARELESS = 0.05;

/** A question uses its supporting skills at a routine level, whatever its own difficulty. Judgement. */
export const SUPPORT_B = DIFFICULTY_LOGITS[2];

// ---------------------------------------------------------------- what is assumed about a new student

/**
 * Starting belief about a skill: a bell curve over log-odds. Wide on purpose, so that a
 * few answers outweigh it. A lesson's own skill starts at "right about 40% of the time on
 * an exam question". Units 1 and 2 skills start higher, because a Units 3 and 4 student has
 * studied them, but no assumption is made that they stuck. Judgement.
 */
export const PRIOR = {
  lesson: { mu: -0.5, v: 2 },
  course: { mu: 0.25, v: 1.5 },
  earlier: { mu: 0.75, v: 1.5 },
} as const;

/** Evidence from an answer given after one or two hints. Three or more hints, or an opened solution, count for nothing. Judgement. */
export const HINTED_WEIGHT = 0.25;
export const MAX_HINTS_FOR_EVIDENCE = 2;

/**
 * Practice with feedback changes the student, so belief is loosened a little after each
 * question. Without this the model would trust the first week for ever. The mean is never
 * pushed up: only right answers do that.
 */
export const LEARNING_NOISE = { practice: 0.06, test: 0.02 } as const;
/** Belief also loosens slowly while a skill goes unused, never past where it started. */
export const DAILY_NOISE = 0.004;

// ---------------------------------------------------------------- remembering

/**
 * Chance a learned skill can still be recalled t days after it was last used:
 * R(t) = 1 / (1 + t / (9 S)), a power law. S ("stability") is the number of days for the
 * chance to fall to 90%. The form is the one used by the open FSRS scheduler; power laws
 * fit forgetting data better than exponentials (Wixted and Ebbesen, 1991).
 */
export const MEMORY = {
  /** Stability after the first unaided success, in days. Matches the first review at 2 days used before. Judgement. */
  first: 2,
  /** A success exactly when due multiplies stability by 2.5; sooner earns less, down to nothing for a repeat minutes later. */
  gain: 1.5,
  /** A success on an overdue skill is worth more, up to twice the gain. */
  maxOverdue: 2,
  /** If a miss was certainly forgetting, stability falls to this fraction. */
  lapse: 0.4,
  min: 1,
  max: 365,
  /** Review when the chance of recall has fallen to this. */
  target: 0.9,
  /** A skill used inside another question is practised too, but at an easier level. Judgement. */
  supportCredit: 0.5,
  /** After a miss, look again the next day, whatever the long-term estimate says. */
  retryDays: 1,
} as const;

// ---------------------------------------------------------------- mastery

export const MASTERY = {
  /**
   * Secure on the day means right at least 70% of the time on routine exam questions, and
   * gold means at least 80%, shown after a gap. The first bar is lower on purpose: piling
   * up more questions in one sitting adds little that lasts (Rohrer and Taylor, 2006), so
   * the climb from 70 to 80 is left to spaced reviews.
   */
  threshold: Math.log(0.7 / 0.3),
  goldThreshold: Math.log(0.8 / 0.2),
  /**
   * How sure Cadence must be before it says a skill is secure. Passing a student who is not
   * ready costs them every later lesson; one more short check costs minutes. Weighing the
   * first as four times as bad gives 4 / (4 + 1) = 0.8.
   */
  sure: 0.8,
  /** Below this, more questions are very unlikely to end in a pass today. */
  notYet: 0.2,
  /** Different question types that must have been answered right unaided. */
  templates: 2,
  /** At least one of them written, at exam level or above, so recognising answers is not enough. */
  writtenLevel: 3,
  /** Gold means still able to do it unaided after at least this many days. */
  goldDays: 7,
} as const;

/** The exam check keeps asking until it is sure either way, within these limits. */
export const EXAM_CHECK = { min: 2, max: 5 } as const;

// ---------------------------------------------------------------- misconceptions

export const MISCONCEPTION = {
  prior: 0.05,
  /** Chance of the tell-tale wrong answer when the misconception is there, and when it is not. Judgement. */
  shows: 0.7, chance: 0.03,
  /** The same for multiple choice, where any wrong option can be picked by guessing. */
  showsChoice: 0.6, chanceChoice: 0.12,
  /** At or above `pattern` it is treated as a habit. Below `clear` it is no longer mentioned. */
  pattern: 0.6, clear: 0.25,
} as const;

// ---------------------------------------------------------------- choosing questions

export const SELECT = {
  /** Aim for questions the student gets right about three times in four: hard enough to stretch, easy enough to keep going. Pelánek and colleagues; Wilson et al. 2019 put it near 85% for simple tasks. */
  target: 0.75,
  spread: 0.15,
  /** How strongly to avoid repeating a question type: the penalty fades over the next few questions. */
  repeat: 0.85, repeatFade: 0.5,
  /** Preference for written answers over multiple choice, since writing one is stronger evidence. */
  choice: 0.6,
  /** Preference for a question that can catch a suspected misconception. */
  probe: 2,
} as const;

export const DIAGNOSTIC = { min: 4, max: 10 } as const;
