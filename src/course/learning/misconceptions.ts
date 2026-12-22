// Mistake diagnosis. A slip is one wrong answer. A misconception is the belief behind it,
// and one slip is not proof of one. Cadence keeps a probability for each, raised when the
// tell-tale wrong answer appears and lowered when the student gets right a question that
// would have caught it.
import type { SlipId } from '../content/types';
import { SLIPS } from '../content/slips';
import { MISCONCEPTION as M } from './params';
import type { Item } from './items';
import { type SkillCode, ancestors } from './skills';

export interface Suspicion {
  p: number;
  seen: number;
  lastAt: number;
  /** Where it last appeared. */
  item: string;
}
export type Suspicions = ReadonlyMap<SlipId, Suspicion>;

/** The skill each mistake belongs to. null: whichever skill the question is about. */
export const SLIP_SKILL: Record<SlipId, SkillCode | null> = {
  'inside-sign': 'translations', 'vertical-sign': 'translations', 'xy-swap': 'translations', 'missed-translation': 'translations',
  'dilation-axis': 'dilations', 'dilation-reciprocal': 'dilations', 'reflection-axis': 'dilations',
  order: 'combining', 'dropped-brackets': null, 'factorise-inside': 'backwards', 'mapping-swap': null,
  'point-direction': null, 'point-brackets': null,
  'interval-brackets': 'domain-range', 'interval-order': 'domain-range', 'infinity-bracket': 'domain-range',
  'range-direction': null, 'range-endpoint': null,
  'power-up': 'index-laws', 'power-coefficient': 'polynomial-derivatives',
  'trig-sign': 'derivative-toolkit', 'log-k': 'derivative-toolkit', 'exp-power': 'derivative-toolkit',
  'omit-inner': 'chain-rule', 'inner-differentiated': 'composite',
  'product-of-derivatives': 'product-quotient', 'quotient-order': 'product-quotient', 'quotient-square': 'product-quotient',
  'tangent-gradient-function': 'tangents-normals', 'tangent-point': 'tangents-normals', 'tangent-for-normal': 'tangents-normals',
  'normal-perpendicular': 'coordinate-geometry', 'normal-reciprocal': 'coordinate-geometry',
  'composite-order': 'composite', 'index-multiply': 'index-laws', 'line-point-sign': 'coordinate-geometry',
  'exact-sign': 'exact-values', 'exact-swap': 'exact-values', 'log-divide': 'exponential-equations', 'log-add': 'index-log-laws',
  'square-binomial': 'algebra-basics', 'domain-sign': 'domain-range', 'constant-kept': 'polynomial-derivatives',
};

/**
 * The skill a slip on this question points at: the slip's own skill if the question uses
 * it or it lies behind the question's skill, and otherwise the question's skill. (Leaving
 * out the inner derivative of ln(3x) is not evidence about a chain rule not yet taught.)
 */
export function skillBehind(slip: SlipId, item: Item): SkillCode {
  const owner = SLIP_SKILL[slip];
  if (!owner || owner === item.target) return item.target;
  return item.supports.includes(owner) || ancestors(item.target).has(owner) ? owner : item.target;
}

const start: Pick<Suspicion, 'p' | 'seen'> = { p: M.prior, seen: 0 };

/** The tell-tale wrong answer appeared. When several mistakes explain it, they share the suspicion. */
export function sawSlip(s: Suspicions, slips: readonly SlipId[], item: Item, at: number): Map<SlipId, Suspicion> {
  const out = new Map(s);
  const shows = item.choice ? M.showsChoice : M.shows;
  const chance = item.choice ? M.chanceChoice : M.chance;
  const priors = slips.map((id) => s.get(id)?.p ?? start.p);
  // Exact Bayes over every on/off combination of the (at most a few) candidate causes.
  let total = 0;
  const on = slips.map(() => 0);
  for (let mask = 0; mask < 1 << slips.length; mask++) {
    let prior = 1; let hidden = 1 - chance;
    slips.forEach((_, i) => { const active = (mask >> i) & 1; prior *= active ? priors[i] : 1 - priors[i]; if (active) hidden *= 1 - shows; });
    const joint = prior * (1 - hidden);
    total += joint;
    slips.forEach((_, i) => { if ((mask >> i) & 1) on[i] += joint; });
  }
  slips.forEach((id, i) => out.set(id, { p: on[i] / total, seen: (s.get(id)?.seen ?? 0) + (i === 0 ? 1 : 0), lastAt: at, item: item.id }));
  return out;
}

/** An unaided right answer. Only the mistakes this very question would have shown (`could`) become less likely. */
export function gotRight(s: Suspicions, item: Item, could: ReadonlySet<SlipId>): Map<SlipId, Suspicion> {
  const out = new Map(s);
  const shows = item.choice ? M.showsChoice : M.shows;
  const chance = item.choice ? M.chanceChoice : M.chance;
  for (const [id, x] of s) {
    if (!could.has(id)) continue;
    const ifHeld = 1 - shows;
    const ifNot = 1 - chance;
    out.set(id, { ...x, p: (x.p * ifHeld) / (x.p * ifHeld + (1 - x.p) * ifNot) });
  }
  return out;
}

export type SuspicionLevel = 'pattern' | 'watch' | 'clear';
export const levelOf = (x: Suspicion): SuspicionLevel => (x.p >= M.pattern ? 'pattern' : x.p >= M.clear ? 'watch' : 'clear');

/** Misconceptions still in play, strongest first. */
export function activeSuspicions(s: Suspicions): { slip: SlipId; level: 'pattern' | 'watch'; x: Suspicion }[] {
  return [...s].flatMap(([slip, x]) => { const level = levelOf(x); return level === 'clear' ? [] : [{ slip, level, x }]; })
    .sort((a, b) => b.x.p - a.x.p || b.x.lastAt - a.x.lastAt);
}

export const misconceptionOf = (slip: SlipId): string | undefined => SLIPS[slip].misconception;
