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
 * few answers outweigh it. A lesson's own skill starts at "right about 60% of the time on
 * a routine exam question once it has been taught". Units 1 and 2 skills start higher,
 * because a Units 3 and 4 student has studied them, but not so high that evidence against
 * them is ignored. Judgement: docs/methods/LEARNING_ENGINE.md shows what other choices do.
 */
export const PRIOR = {
  lesson: { mu: 0.5, v: 3 },
  course: { mu: 1, v: 2 },
  earlier: { mu: 1.5, v: 2 },
} as const;

/**
 * How strongly skills go together before any evidence. A student who is strong in one
 * skill is likelier to be strong in the next, so early answers help pitch later lessons.
 * Being called secure still needs answers on the skill itself. Judgement.
 */
export const SHARED_ABILITY = 0.4;

/** Evidence from an answer given after one or two hints. Three or more hints, or an opened solution, count for nothing. Judgement. */
export const HINTED_WEIGHT = 0.25;
export const MAX_HINTS_FOR_EVIDENCE = 2;

/**
 * Practice with feedback changes the student, so after each question the belief moves too:
 * up by the usual gain, and looser, because nobody gains exactly the usual amount.
 * Without this the model trusts the first few answers for ever, and a student who
 * improved quickly was held back some 30 questions after being ready. Source: over 27
 * datasets students went from about 65% to 80% right in 7 to 8 tries, which is 0.1 in
 * log-odds a try (Koedinger et al., PNAS 2023). Nothing is added in a test, where the
 * feedback only comes at the end.
 */
export const LEARNING_GAIN = { practice: 0.1, test: 0 };
export const LEARNING_NOISE = { practice: 0.04, test: 0.015 };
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
   * Secure on the day means able to do about two in three routine exam questions, and gold
   * means four in five, shown after a gap. The first bar is lower on purpose: piling up
   * more questions in one sitting adds little that lasts (Rohrer and Taylor, 2006), so the
   * climb is left to spaced reviews.
   */
  able: 0.65,
  goldAble: 0.8,
  /**
   * How sure Cadence must be before it says so. Passing a student who is not ready costs
   * them in every later lesson; holding back one who is costs a few more questions.
   * Weighing the first as three times as bad gives 3 / (3 + 1) = 0.75.
   */
  sure: 0.75,
  /**
   * A straight run of exam-level answers, with nothing to help and nothing missed, settles
   * it whatever came before. The running estimate is slow to let go of early misses, and a
   * student who has since learned it should not be told otherwise after a perfect paper.
   * The run counts once a student right only `able` of the time would manage it less often
   * than `chance`: about six written answers in a row.
   */
  run: { able: 0.5, chance: 0.025 },
  /** Below this, more questions are very unlikely to end in a pass today. */
  notYet: 0.2,
  /** Different question types that must have been answered right unaided. */
  templates: 2,
  /** At least one of them written, at exam level or above, so recognising answers is not enough. */
  writtenLevel: 3,
  /** Gold means still able to do it unaided after at least this many days. */
  goldDays: 7,
} as const;

/**
 * The exam check keeps asking until it is sure either way, within these limits. `from` is
 * how sure Cadence must be that a lesson is ready before suggesting the check at all. It
 * costs at least two questions with no feedback, and a pass saves a return visit of two to
 * four with feedback, so below about one in three it is not worth sitting. In simulation,
 * sending everyone into it cost weaker students the most. Judgement.
 */
export const EXAM_CHECK = { min: 2, max: 6, from: 0.33 } as const;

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
  /**
   * Aim for questions the student gets right about three times in four. A compromise, not a
   * proven best: in an experiment aiming for 5, 20, 35 or 50% wrong, harder practice taught
   * more but easier practice kept more students going (Papoušek, Stanislav and Pelánek);
   * a simple learning model puts it at 85% right (Wilson et al., 2019).
   */
  target: 0.75,
  spread: 0.15,
  /** How strongly to avoid repeating a question type: the penalty fades over the next few questions. */
  repeat: 0.85, repeatFade: 0.5,
  /** Preference for written answers over multiple choice, since writing one is stronger evidence. */
  choice: 0.6,
  /** Preference for a question type not met yet: varied practice transfers better than more of the same. Judgement. */
  unseen: 1.4,
  /** Preference for a question that can catch a suspected misconception. */
  probe: 2,
  /** Ask about an earlier skill directly once later misses have put this much blame on it (1 = one miss that was surely its fault). */
  suspect: 1,
} as const;

/** A practice session: at least this many questions, and then the exam check once it is more likely than not to go well, or after `max`. Judgement. */
export const PRACTICE = { min: 4, max: 8, ready: 0.5, /** Coming back to a lesson already worked through. */ minAgain: 2, maxAgain: 4 } as const;

export const DIAGNOSTIC = { min: 4, max: 10 } as const;

// ---------------------------------------------------------------- planning

export const PLAN = {
  /** Reviewing one skill: one question of about two minutes, plus a second when the first is missed. */
  reviewMinutes: 2.5,
  /** Practising a weak earlier skill before the lesson that needs it. */
  refreshMinutes: 6,
  /** Coming back to a lesson that is not secure: two to four questions. Little and often did better in simulation than longer returns, as spacing research would suggest. */
  recheckMinutes: 8,
  /** While there are new lessons to learn, reviews take at most this share of a day, so a backlog cannot stop progress. Judgement. */
  reviewShare: 0.6,
  /** A new lesson is not started for less time than this. Judgement. */
  lessonBlock: 8,
  /** Mixed exam practice comes in blocks no shorter than this. */
  examBlock: 6,
  /** Days before the exam kept for mixed exam practice and a last review of everything. Judgement. */
  revisionDays: 21,
} as const;

/** VCAA's published 2027 written examination period starts on Tuesday 26 October 2027. The date of each exam comes out later. */
export const EXAM_PERIOD_2027 = { y: 2027, m: 10, d: 26 } as const;
