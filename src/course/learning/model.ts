// Proficiency. Each skill has a bell-curve belief over log-odds ability. One answer
// updates every skill the question needed, at once.
//
//   P(right) = g + (1 - g - e) * product over skills k of [ R_k * sigmoid(theta_k - b_k) ]
//
// g is the chance of guessing, e of a careless error, R_k the chance skill k is recalled
// today, theta_k the ability and b_k how hard the question makes that skill work. The
// product says every skill is needed (a "noisy-AND"), which is what makes diagnosis
// possible: after a wrong answer, blame falls mostly on the skill least likely to have
// worked. After a right one, all of them gain.
//
// Belief is updated by Bayes' rule on a grid and then summarised as a bell curve again.
// Skills are updated one at a time from the same starting point, each averaging over the
// others ("mean field"). That is an approximation: model.test.ts compares it with the
// exact answer on a full grid.
import { CARELESS } from './params';

export interface Belief { mu: number; v: number }

/** One skill's part in a question. */
export interface Part { belief: Belief; b: number; recall: number }

export const sigmoid = (t: number) => 1 / (1 + Math.exp(-t));

const Z = Array.from({ length: 41 }, (_, i) => -4 + i * 0.2);
const W = (() => { const w = Z.map((z) => Math.exp(-z * z / 2)); const s = w.reduce((a, b) => a + b); return w.map((x) => x / s); })();

/** Average of f over a belief. */
export function expected(b: Belief, f: (theta: number) => number): number {
  const sd = Math.sqrt(b.v);
  let s = 0;
  for (let i = 0; i < Z.length; i++) s += W[i] * f(b.mu + sd * Z[i]);
  return s;
}

/** Chance the student's ability is above a level. */
export function chanceAbove(b: Belief, level: number): number {
  return 1 - normalCdf((level - b.mu) / Math.sqrt(b.v));
}

/** Standard normal distribution function (Abramowitz and Stegun 26.2.17, error below 7.5e-8). */
export function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = 0.3989422804014327 * Math.exp((-z * z) / 2) * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? 1 - tail : tail;
}

/** Chance each part works: recalled, and able. */
const works = (p: Part) => p.recall * expected(p.belief, (t) => sigmoid(t - p.b));

export function chanceRight(parts: readonly Part[], guess: number): number {
  return guess + (1 - guess - CARELESS) * parts.reduce((x, p) => x * works(p), 1);
}

export interface Update {
  beliefs: Belief[];
  /** For a wrong answer: the chance that each part failed. They can add to more than 1. */
  blame: number[];
  /** For a wrong answer: the chance that each part failed only because it was forgotten. */
  forgot: number[];
  /** For a wrong answer: the chance that everything worked and the slip was careless. */
  careless: number;
  /** The chance of a right answer before it was given. */
  expected: number;
}

/**
 * Bayes' rule for one answer. `score` is the share of marks (1 right, 0 wrong), and
 * `weight` shrinks evidence that is worth less than a full unaided answer.
 */
export function update(parts: readonly Part[], guess: number, score: number, weight: number, noise: number): Update {
  const w = parts.map(works);
  const all = w.reduce((x, y) => x * y, 1);
  const span = 1 - guess - CARELESS;
  const right = guess + span * all;
  const wrong = 1 - right;
  const beliefs = parts.map((p, k) => {
    const others = w.reduce((x, y, j) => (j === k ? x : x * y), 1) * p.recall;
    const sd = Math.sqrt(p.belief.v);
    let total = 0; let m1 = 0; let m2 = 0;
    for (let i = 0; i < Z.length; i++) {
      const theta = p.belief.mu + sd * Z[i];
      const pr = guess + span * others * sigmoid(theta - p.b);
      const like = Math.exp(weight * (score * Math.log(pr) + (1 - score) * Math.log(1 - pr)));
      const q = W[i] * like;
      total += q; m1 += q * theta; m2 += q * theta * theta;
    }
    const mu = m1 / total;
    return { mu, v: Math.max(0.05, m2 / total - mu * mu) + noise * weight };
  });
  const able = parts.map((p) => expected(p.belief, (t) => sigmoid(t - p.b)));
  return {
    beliefs,
    blame: w.map((x) => ((1 - x) * (1 - guess)) / wrong),
    forgot: parts.map((p, k) => ((1 - p.recall) * able[k] * (1 - guess)) / wrong),
    careless: (CARELESS * all) / wrong,
    expected: right,
  };
}
