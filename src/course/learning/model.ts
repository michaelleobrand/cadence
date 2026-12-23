// Proficiency: one joint bell-curve belief over every skill at once.
//
//   P(right) = g + (1 - g - e) * product over skills k of [ R_k * sigmoid(theta_k - b_k) ]
//
// g is the chance of guessing, e of a careless error, R_k the chance skill k is recalled
// today, theta_k the ability and b_k how hard the question makes that skill work. The
// product says every skill is needed (a "noisy-AND"), which is what makes diagnosis
// possible: after a wrong answer, blame falls mostly on the skill least likely to have
// worked.
//
// Belief is a mean and a covariance, not a separate curve per skill. The covariance is
// what lets evidence about one skill speak about another. If a chain-rule question goes
// wrong, either the chain rule or the composite functions under it may be at fault; when
// a direct question then shows composites are fine, the chain rule takes the blame it had
// been sharing. A first version kept a separate curve per skill, and seven misses in a row
// still left a skill "secure", because each miss was excused afresh.
//
// Each answer is one step of Bayes' rule, computed on a grid over just the skills the
// question used, summarised as a bell curve, and passed on to the other skills through
// the covariance ("assumed density filtering"). model.test.ts checks whole sequences of
// answers against the exact posterior.
import { CARELESS } from './params';
import type { SkillCode } from './skills';

export interface Belief { mu: number; v: number }

/** Joint belief over a fixed list of skills. `cov` is row by row. */
export interface Field { ids: readonly SkillCode[]; mean: Float64Array; cov: Float64Array }

/** One skill's part in a question. */
export interface Part { skill: SkillCode; b: number; recall: number }

export const sigmoid = (t: number) => 1 / (1 + Math.exp(-t));

/** Evenly spaced points under a standard bell curve. For smooth functions this is as accurate as Gauss-Hermite, and simpler. */
const points = (n: number, span: number) => {
  const z = Array.from({ length: n }, (_, i) => -span + (2 * span * i) / (n - 1));
  const w = z.map((x) => Math.exp((-x * x) / 2));
  const s = w.reduce((a, b) => a + b);
  return { z, w: w.map((x) => x / s) };
};
const FINE = points(41, 4);
const GRID = points(11, 3.75);

/** Average of f over a belief about one skill. */
export function expected(b: Belief, f: (theta: number) => number): number {
  const sd = Math.sqrt(b.v);
  return FINE.z.reduce((s, z, i) => s + FINE.w[i] * f(b.mu + sd * z), 0);
}

/** Chance the student's ability is above a level. */
export const chanceAbove = (b: Belief, level: number) => 1 - normalCdf((level - b.mu) / Math.sqrt(b.v));

/** Standard normal distribution function (Abramowitz and Stegun 26.2.17, error below 7.5e-8). */
export function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = 0.3989422804014327 * Math.exp((-z * z) / 2) * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z >= 0 ? 1 - tail : tail;
}

/**
 * The belief before any evidence. Skills are not independent: a student who is strong in
 * one is more likely to be strong in the next. `shared` is that correlation.
 */
export function startField(ids: readonly SkillCode[], prior: (id: SkillCode) => Belief, shared: number): Field {
  const p = ids.map(prior);
  const n = ids.length;
  const cov = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) cov[i * n + j] = i === j ? p[i].v : shared * Math.sqrt(p[i].v * p[j].v);
  return { ids, mean: Float64Array.from(p, (x) => x.mu), cov };
}

export function beliefIn(f: Field, skill: SkillCode): Belief {
  const i = f.ids.indexOf(skill);
  return { mu: f.mean[i], v: f.cov[i * f.ids.length + i] };
}

/** Lower-triangular square root of a small covariance. */
function cholesky(a: number[][]): number[][] {
  const n = a.length;
  const l = a.map(() => Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = a[i][j];
    for (let k = 0; k < j; k++) s -= l[i][k] * l[j][k];
    l[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-9)) : s / l[j][j];
  }
  return l;
}

/** Calls back with every grid point: its weight, and theta for each part. */
function overGrid(f: Field, at: readonly number[], visit: (w: number, theta: number[]) => void): void {
  const n = f.ids.length;
  const l = cholesky(at.map((i) => at.map((j) => f.cov[i * n + j])));
  const z = at.map(() => 0);
  const theta = at.map(() => 0);
  const go = (d: number, w: number) => {
    if (d === at.length) { visit(w, theta); return; }
    for (let i = 0; i < GRID.z.length; i++) {
      z[d] = GRID.z[i];
      let t = f.mean[at[d]];
      for (let k = 0; k <= d; k++) t += l[d][k] * z[k];
      theta[d] = t;
      go(d + 1, w * GRID.w[i]);
    }
  };
  go(0, 1);
}

const positions = (f: Field, parts: readonly Part[]) => parts.map((p) => {
  const i = f.ids.indexOf(p.skill);
  if (i < 0) throw new Error(`the model does not track ${p.skill}`);
  return i;
});

export function chanceRight(f: Field, parts: readonly Part[], guess: number): number {
  let all = 0;
  overGrid(f, positions(f, parts), (w, th) => { let x = w; for (let k = 0; k < parts.length; k++) x *= parts[k].recall * sigmoid(th[k] - parts[k].b); all += x; });
  return guess + (1 - guess - CARELESS) * all;
}

/**
 * Chance that the student is able to get a question like this right at least `share` of
 * the time, forgetting and careless slips aside. It is about the whole question, with the
 * skills it leans on, because that is what an exam asks for, and because right answers
 * settle the product of the skills long before they settle each one.
 */
export function chanceAble(f: Field, parts: readonly Part[], share: number): number {
  const [target, ...rest] = parts;
  const n = f.ids.length;
  const at = positions(f, [...rest, target]);
  const d = at.length - 1;
  const l = cholesky(at.map((i) => at.map((j) => f.cov[i * n + j])));
  let out = 0;
  const z = Array<number>(d).fill(0);
  const go = (k: number, w: number, works: number) => {
    if (k < d) {
      for (let i = 0; i < GRID.z.length; i++) {
        z[k] = GRID.z[i];
        let t = f.mean[at[k]];
        for (let j = 0; j <= k; j++) t += l[k][j] * z[j];
        go(k + 1, w * GRID.w[i], works * sigmoid(t - rest[k].b));
      }
      return;
    }
    // Given the other skills, the target must reach this level. Its curve there is known exactly.
    const need = share / works;
    if (need >= 1) return;
    let mu = f.mean[at[d]];
    for (let j = 0; j < d; j++) mu += l[d][j] * z[j];
    out += w * (1 - normalCdf((target.b + Math.log(need / (1 - need)) - mu) / l[d][d]));
  };
  go(0, 1, 1);
  return out;
}

export interface Update {
  field: Field;
  /** For a wrong answer: the chance that each part failed. They can add to more than 1. */
  blame: number[];
  /** For a wrong answer: the chance that each part could have been done but was forgotten. */
  forgot: number[];
  /** The chance of a right answer before it was given. */
  expected: number;
}

/**
 * Bayes' rule for one answer. `score` is the share of marks (1 right, 0 wrong), and
 * `weight` shrinks evidence that is worth less than a full unaided answer.
 */
export function update(f: Field, parts: readonly Part[], guess: number, score: number, weight: number): Update {
  const at = positions(f, parts);
  const d = at.length;
  const span = 1 - guess - CARELESS;
  let total = 0; let right = 0;
  const m = Array<number>(d).fill(0);
  const mm = at.map(() => Array<number>(d).fill(0));
  const failed = Array<number>(d).fill(0);
  const forgot = Array<number>(d).fill(0);
  overGrid(f, at, (w, th) => {
    let all = 1;
    for (let k = 0; k < d; k++) all *= parts[k].recall * sigmoid(th[k] - parts[k].b);
    const pr = guess + span * all;
    right += w * pr;
    for (let k = 0; k < d; k++) {
      const able = sigmoid(th[k] - parts[k].b);
      failed[k] += w * (1 - parts[k].recall * able);
      forgot[k] += w * (1 - parts[k].recall) * able;
    }
    const q = w * Math.exp(weight * (score * Math.log(pr) + (1 - score) * Math.log(1 - pr)));
    total += q;
    for (let k = 0; k < d; k++) { m[k] += q * th[k]; for (let j = 0; j <= k; j++) mm[k][j] += q * th[k] * th[j]; }
  });
  // New mean and covariance of the skills in the question.
  const dm = m.map((x, k) => x / total - f.mean[at[k]]);
  const n = f.ids.length;
  const post = at.map((_, k) => at.map((__, j) => { const [a, b] = k >= j ? [k, j] : [j, k]; return mm[a][b] / total - (m[a] / total) * (m[b] / total); }));
  const change = post.map((row, k) => row.map((x, j) => x - f.cov[at[k] * n + at[j]]));
  // Every other skill moves by its regression on these ones: gain = Cov(all, parts) Cov(parts)^-1.
  const inv = invert(at.map((i) => at.map((j) => f.cov[i * n + j])));
  const gain = Array.from({ length: n }, (_, i) => at.map((__, j) => at.reduce((s, c, k) => s + f.cov[i * n + c] * inv[k][j], 0)));
  const mean = Float64Array.from(f.mean, (x, i) => x + gain[i].reduce((s, g, k) => s + g * dm[k], 0));
  const cov = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    const row = change[0].map((_, j) => gain[i].reduce((s, g, k) => s + g * change[k][j], 0));
    for (let j = 0; j <= i; j++) { const x = f.cov[i * n + j] + row.reduce((s, r, k) => s + r * gain[j][k], 0); cov[i * n + j] = x; cov[j * n + i] = x; }
  }
  const field = { ids: f.ids, mean, cov };
  for (const i of at) resize(field, i, Math.max(0.05, cov[i * n + i]));
  return { field, blame: failed.map((x) => Math.min(1, (x * (1 - guess)) / (1 - right))), forgot: forgot.map((x) => Math.min(1, (x * (1 - guess)) / (1 - right))), expected: right };
}

/** Inverse of a small positive-definite matrix. */
function invert(a: number[][]): number[][] {
  const n = a.length;
  const m = a.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    const p = m[c][c];
    for (let j = 0; j < 2 * n; j++) m[c][j] /= p;
    for (let r = 0; r < n; r++) if (r !== c) { const x = m[r][c]; for (let j = 0; j < 2 * n; j++) m[r][j] -= x * m[c][j]; }
  }
  return m.map((row) => row.slice(n));
}

/** Sets one skill's variance, scaling its covariances to match so the whole stays valid. */
function resize(f: Field, i: number, v: number): void {
  const n = f.ids.length;
  const now = f.cov[i * n + i];
  if (now === v) return;
  const s = Math.sqrt(v / now);
  for (let j = 0; j < n; j++) if (j !== i) { f.cov[i * n + j] *= s; f.cov[j * n + i] *= s; }
  f.cov[i * n + i] = v;
}

/** Loosens belief about some skills by adding variance, never past a limit. Returns a copy. */
export function loosen(f: Field, by: ReadonlyMap<SkillCode, number>, limit: (id: SkillCode) => number): Field {
  const out: Field = { ids: f.ids, mean: Float64Array.from(f.mean), cov: Float64Array.from(f.cov) };
  const n = f.ids.length;
  for (const [id, extra] of by) {
    const i = f.ids.indexOf(id);
    if (i < 0) continue;
    const v = f.cov[i * n + i];
    if (v > limit(id)) resize(out, i, limit(id));
    else if (extra > 0) out.cov[i * n + i] = Math.min(limit(id), v + extra);
  }
  return out;
}

/** Moves the belief about one skill up or down, leaving its certainty alone. Returns a copy. */
export function lift(f: Field, skill: SkillCode, by: number): Field {
  if (!by) return f;
  const mean = Float64Array.from(f.mean);
  mean[f.ids.indexOf(skill)] += by;
  return { ...f, mean };
}
