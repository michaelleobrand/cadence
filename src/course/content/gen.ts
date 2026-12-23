// Question builders. A question starts from a parent graph and a sequence of steps; the
// engine computes the answer, the lines of working, the worked solution and the wrong
// answers each known slip would produce (by mutating one step at a time). Nothing here
// is typed in by hand, so content can't drift out of step with the maths.
import type { Node } from '../engine/expr';
import { equivalent } from '../engine/expr';
import { FAMILIES, type FamilyId, tex, ratText } from '../engine/build';
import {
  type Affine, type Step, compose, describeStep, genericImageNode, imageFn, imageNode, imageRange,
  mapPoint, sameImage, sameMap, standardSteps,
} from '../engine/transform';
import type { SetValue } from '../engine/answers';
import type { Answer, ClaimMap, ClaimStep, FamilyOrGeneric, Question, SlipId, TrackId, WorkedStep, Wrong } from './types';
import { addWrong } from './wrongAnswers';

// ---------------------------------------------------------------- random values

export interface Rng { next(): number; int(lo: number, hi: number): number; pick<T>(xs: readonly T[]): T; sign(): 1 | -1 }

export function rng(seed: number): Rng {
  let a = (seed * 2654435761) >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (xs) => xs[Math.floor(next() * xs.length)],
    sign: () => (next() < 0.5 ? -1 : 1),
  };
}

/** A non-zero integer in [-max, max]. */
export const nz = (r: Rng, max: number) => r.sign() * r.int(1, max);

// ---------------------------------------------------------------- text helpers

export const parentRule = (family: FamilyOrGeneric) => (family === 'generic' ? 'y = f(x)' : FAMILIES[family].rule);
export const imageOf = (family: FamilyOrGeneric, m: Affine): Node => (family === 'generic' ? genericImageNode(m) : imageNode(family, m));
export const ruleText = (n: Node) => `y = ${tex(n)}`;
export const pointText = ([x, y]: [number, number]) => `(${ratText(x)}, ${ratText(y)})`;

/** VCAA-style sequence wording: "…, followed by …". */
export function describeSeq(steps: Step[]): string {
  return steps.map(describeStep).join(', followed by ');
}

export function mappingText(m: Affine): string {
  const part = (a: number, v: string, b: number) => {
    let core = a === 1 ? v : a === -1 ? `-${v}` : Number.isInteger(a) ? `${a}${v}` : ratText(a).startsWith('1/') ? `${v}/${ratText(a).slice(2)}` : ratText(a).startsWith('-1/') ? `-${v}/${ratText(a).slice(3)}` : `(${ratText(a)})${v}`;
    if (b !== 0) core += b > 0 ? ` + ${ratText(b)}` : ` - ${ratText(-b)}`;
    return core;
  };
  return `(x, y) → (${part(m.p, 'x', m.q)}, ${part(m.r, 'y', m.s)})`;
}

const WHY: Record<string, string> = {
  'translate-x': 'Inside the bracket the sign works backwards: right is x − h, left is x + h.',
  'translate-y': 'Outside the function, signs mean what they say.',
  'dilate-x-axis': 'From the x-axis means up and down: multiply the whole function by the factor.',
  'dilate-y-axis': 'From the y-axis means sideways: replace x with x divided by the factor.',
  'reflect-x-axis': 'Flip up and down: a minus in front of the whole function.',
  'reflect-y-axis': 'Flip left and right: replace x with −x.',
};

export function whyFor(st: Step): string {
  if (st.kind === 'translate') return WHY[`translate-${st.axis}`];
  if (st.kind === 'dilate') return WHY[`dilate-${st.from}`];
  return WHY[`reflect-${st.in}`];
}

// ---------------------------------------------------------------- slips by mutation

/** Each way a student typically mis-applies one step, as a changed sequence. */
export function mutations(steps: Step[]): { slip: SlipId; steps: Step[]; at: number }[] {
  const out: { slip: SlipId; steps: Step[]; at: number }[] = [];
  const swap = (i: number, ns: Step, slip: SlipId) => out.push({ slip, at: i, steps: steps.map((s, j) => (j === i ? ns : s)) });
  steps.forEach((st, i) => {
    if (st.kind === 'translate') swap(i, { ...st, by: -st.by }, st.axis === 'x' ? 'inside-sign' : 'vertical-sign');
    if (st.kind === 'dilate' && st.from === 'y-axis') {
      swap(i, { ...st, factor: 1 / st.factor }, 'dilation-reciprocal');
      swap(i, { ...st, from: 'x-axis' }, 'dilation-axis');
    }
    if (st.kind === 'dilate' && st.from === 'x-axis') swap(i, { ...st, from: 'y-axis' }, 'dilation-axis');
    if (st.kind === 'reflect') swap(i, { kind: 'reflect', in: st.in === 'x-axis' ? 'y-axis' : 'x-axis' }, 'reflection-axis');
  });
  const tx = steps.findIndex((s) => s.kind === 'translate' && s.axis === 'x');
  const ty = steps.findIndex((s) => s.kind === 'translate' && s.axis === 'y');
  if (tx >= 0 && ty >= 0) {
    const a = steps[tx] as Extract<Step, { kind: 'translate' }>;
    const b = steps[ty] as Extract<Step, { kind: 'translate' }>;
    if (a.by !== b.by) out.push({ slip: 'xy-swap', at: Math.min(tx, ty), steps: steps.map((s, j) => (j === tx ? { ...a, by: b.by } : j === ty ? { ...b, by: a.by } : s)) });
  }
  if (steps.length >= 2) {
    const reversed = [...steps].reverse();
    if (!steps.every((s, i) => JSON.stringify(s) === JSON.stringify(reversed[i]))) out.push({ slip: 'order', at: 0, steps: reversed });
  }
  steps.forEach((st, i) => {
    if (st.kind === 'translate' && steps.length > 1) out.push({ slip: 'missed-translation', at: i, steps: steps.filter((_, j) => j !== i) });
  });
  return out;
}

/** Wrong maps from slips that are about reading or substituting, not about one step. */
export function derivedSlipMaps(m: Affine): { slip: SlipId; map: Affine }[] {
  const out: { slip: SlipId; map: Affine }[] = [];
  if (m.q !== 0 && Math.abs(m.p) !== 1) out.push({ slip: 'factorise-inside', map: { ...m, q: m.q / m.p } });
  if (m.q !== 0 && m.p !== 1) out.push({ slip: 'dropped-brackets', map: { ...m, q: m.p * m.q } });
  if (m.p !== 1 || m.q !== 0) out.push({ slip: 'mapping-swap', map: { ...m, p: 1 / m.p, q: -m.q / m.p } });
  return out;
}

const PRIORITY_DEFAULT: SlipId[] = ['inside-sign', 'vertical-sign', 'dilation-reciprocal', 'dilation-axis', 'reflection-axis', 'order', 'dropped-brackets', 'factorise-inside', 'xy-swap', 'missed-translation', 'mapping-swap'];

/** Distinct wrong maps, in priority order, none landing on the right graph. */
export function slipMaps(family: FamilyOrGeneric, steps: Step[] | null, target: Affine, priority: SlipId[] = PRIORITY_DEFAULT, extra: SlipId[] = []): Wrong<{ map: Affine }>[] {
  const all: { slip: SlipId; map: Affine }[] = [];
  if (steps) for (const mu of mutations(steps)) all.push({ slip: mu.slip, map: compose(mu.steps) });
  for (const d of derivedSlipMaps(target)) if (extra.includes(d.slip)) all.push(d);
  const rank = (s: SlipId) => { const i = priority.indexOf(s); return i < 0 ? 99 : i; };
  all.sort((a, b) => rank(a.slip) - rank(b.slip));
  const fam = family;
  const kept: Wrong<{ map: Affine }>[] = [];
  for (const c of all) {
    if (!priority.includes(c.slip) && !extra.includes(c.slip)) continue;
    if (sameImage(fam, c.map, target)) continue;
    addWrong(kept, c, (k) => sameImage(fam, k.map, c.map));
  }
  return kept;
}

// ---------------------------------------------------------------- worked solutions

function checkRow(family: FamilyOrGeneric, m: Affine): WorkedStep | null {
  if (family === 'generic') return null;
  const fam = FAMILIES[family];
  const [px, py] = fam.point;
  const [ix, iy] = mapPoint(m, [px, py]);
  const val = imageFn(family, m)(ix);
  if (!Number.isFinite(val) || Math.abs(val - iy) > 1e-9) return null;
  return {
    step: `Check: $${pointText([px, py])}$ moves to $${pointText([ix, iy])}$, and the rule gives $y = ${ratText(iy)}$ at $x = ${ratText(ix)}$.`,
    why: 'Tracking one point catches most slips in seconds.',
  };
}

export function stepsSolution(family: FamilyOrGeneric, steps: Step[]): WorkedStep[] {
  const rows: WorkedStep[] = [{ step: `Start with $${parentRule(family)}$.`, why: 'Write down the rule you are transforming.' }];
  steps.forEach((st, i) => {
    const node = imageOf(family, compose(steps.slice(0, i + 1)));
    rows.push({ step: `${cap(describeStep(st))}: $${ruleText(node)}$`, why: whyFor(st) });
  });
  const check = checkRow(family, compose(steps));
  if (check) rows.push(check);
  return rows;
}

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------------------------------------------------------------- claims for the independent check

/** The parent rule's right-hand side, such as "sqrt(x)" or "f(x)". */
const parentText = (family: FamilyOrGeneric) => parentRule(family).replace(/^y = /, '');
export const claimStep = (s: Step): ClaimStep =>
  s.kind === 'translate' ? { ...s, by: ratText(s.by) } : s.kind === 'dilate' ? { ...s, factor: ratText(s.factor) } : { ...s };
export const claimMap = (m: Affine): ClaimMap => ({ p: ratText(m.p), q: ratText(m.q), r: ratText(m.r), s: ratText(m.s) });
const claimPoint = (p: [number, number]): [string, string] => [ratText(p[0]), ratText(p[1])];

// ---------------------------------------------------------------- builders

interface Base { id: string; template: string; track: TrackId; exam?: 1 | 2; marks?: number }

/** Every order of a short list. */
function orders<T>(xs: T[]): T[][] {
  return xs.length <= 1 ? [xs] : xs.flatMap((x, i) => orders([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest]));
}

/**
 * The correct lines on the way to the image rule. Steps that can be swapped without
 * changing the graph (such as a move across and a move up) give more than one correct
 * path, and a student may take any of them.
 */
function partWay(family: FamilyOrGeneric, steps: Step[], target: Affine): { node: Node; note: string }[] {
  const out: { node: Node; note: string }[] = [];
  for (const path of orders(steps)) {
    if (!sameMap(compose(path), target)) continue;
    path.slice(0, -1).forEach((st, i) => {
      const node = imageOf(family, compose(path.slice(0, i + 1)));
      if (!out.some((s) => equivalent(s.node, node))) out.push({ node, note: `after ${shortNote(st)}` });
    });
  }
  return out;
}

/** "Find the rule of the image" for a described sequence. Lines of working are checked step by step. */
export function ruleFromSteps(o: Base & { family: FamilyOrGeneric; steps: Step[]; prompt?: string; faded?: boolean; priority?: SlipId[] }): Question {
  const target = compose(o.steps);
  const node = imageOf(o.family, target);
  const stages = partWay(o.family, o.steps, target);
  const slips: Wrong<{ node: Node }>[] = [];
  const priority = o.priority ?? PRIORITY_DEFAULT;
  const finals = slipMaps(o.family, o.steps, target, priority);
  for (const f of finals) {
    const n = imageOf(o.family, f.map);
    // A wrong final answer that equals a correct line part-way through is progress, not a slip.
    if (!stages.some((s) => equivalent(s.node, n))) slips.push({ slip: f.slip, also: f.also, node: n });
  }
  // Wrong lines part-way through: prefixes of each mutated sequence from the slip onwards.
  for (const mu of mutations(o.steps)) {
    if (!priority.includes(mu.slip)) continue;
    for (let k = mu.at + 1; k < mu.steps.length; k++) {
      const n = imageOf(o.family, compose(mu.steps.slice(0, k)));
      if (!equivalent(n, node) && !stages.some((s) => equivalent(s.node, n))) addWrong(slips, { slip: mu.slip, node: n }, (s) => equivalent(s.node, n));
    }
  }
  const first = o.steps[0];
  const marks = o.marks ?? 1;
  return {
    id: o.id,
    template: o.template,
    track: o.track,
    exam: o.exam ?? 1,
    prompt: o.prompt ?? `The graph of $${parentRule(o.family)}$ is transformed by ${describeSeq(o.steps)}. Find the rule of the image.`,
    graph: o.family === 'generic' ? undefined : { family: o.family, map: target },
    answer: { kind: 'rule', target: node, stages, slips },
    hints: [
      o.steps.length > 1 ? 'Do one step at a time, in the order given. What does the first step do to the rule?' : 'Is this change inside the function (with x) or outside (on the whole rule)?',
      `${o.steps.length > 1 ? 'First step: ' : ''}${o.steps.length > 1 ? describeStep(first) : cap(describeStep(first))}. ${whyFor(first)}`,
    ],
    solution: stepsSolution(o.family, o.steps),
    given: o.faded && o.steps.length > 1 ? [ruleText(stages[0].node)] : undefined,
    marks,
    marking: marks === 2 ? ['Method: a correct transformation applied to the rule', 'Answer: the image rule'] : undefined,
    verify: { kind: 'image', f: parentText(o.family), steps: o.steps.map(claimStep), answer: tex(node), slips: slips.map((x) => ({ slip: x.slip, expr: tex(x.node) })) },
  };
}

function shortNote(st: Step): string {
  if (st.kind === 'translate') return `the ${st.axis === 'x' ? 'horizontal' : 'vertical'} translation`;
  if (st.kind === 'dilate') return `the dilation from the ${st.from}`;
  return `the reflection in the ${st.in}`;
}

/** "Find the image of the point" under a sequence or a mapping. */
export function pointQuestion(o: Base & { family: FamilyId | 'generic'; steps: Step[]; point: [number, number]; prompt: string }): Question {
  const m = compose(o.steps);
  const target = mapPoint(m, o.point);
  const slips: Wrong<{ point: [number, number] }>[] = [];
  const inverse: [number, number] = [(o.point[0] - m.q) / m.p, (o.point[1] - m.s) / m.r];
  const cands: { slip: SlipId; point: [number, number] }[] = [
    { slip: 'point-direction', point: inverse },
    // For a point, moving the wrong way sideways or up and down is one misconception: the change was applied backwards.
    ...mutations(o.steps).map((mu) => ({ slip: mu.slip === 'inside-sign' || mu.slip === 'vertical-sign' ? 'point-direction' as SlipId : mu.slip, point: mapPoint(compose(mu.steps), o.point) })),
  ];
  for (const c of cands) {
    if (!samePt(c.point, target)) addWrong(slips, c, (s) => samePt(s.point, c.point));
  }
  return {
    id: o.id, template: o.template, track: o.track, exam: o.exam ?? 1,
    prompt: o.prompt,
    graph: o.family === 'generic' ? undefined : { family: o.family, map: m, points: [o.point] },
    answer: { kind: 'point', target, slips },
    hints: ['Follow the point through each change: what happens to its x-coordinate, and what happens to its y-coordinate?', `Mapping for these steps: $${mappingText(m)}$. Substitute the point.`],
    solution: [
      { step: `Write the mapping: $${mappingText(m)}$.`, why: 'Mapping notation says where every point goes.' },
      { step: `Substitute $${pointText(o.point)}$: the image is $${pointText(target)}$.`, why: 'Put the point in and read the image out. Coordinates take round brackets.' },
    ],
    marks: o.marks ?? 1,
    verify: { kind: 'image-point', point: claimPoint(o.point), steps: o.steps.map(claimStep), answer: claimPoint(target), slips: slips.map((x) => ({ slip: x.slip, point: claimPoint(x.point) })) },
  };
}

const samePt = (a: [number, number], b: [number, number]) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;

/** "Write the mapping" for a described sequence. */
export function mappingQuestion(o: Base & { steps: Step[]; family?: FamilyOrGeneric }): Question {
  const m = compose(o.steps);
  const slips = slipMaps('generic', o.steps, m, ['inside-sign', 'vertical-sign', 'dilation-reciprocal', 'dilation-axis', 'reflection-axis', 'order', 'xy-swap']);
  const inv: Affine = { p: 1 / m.p, q: -m.q / m.p, r: 1 / m.r, s: -m.s / m.r };
  if (!sameMap(inv, m)) addWrong(slips, { slip: 'point-direction', map: inv }, (s) => sameMap(s.map, inv));
  return {
    id: o.id, template: o.template, track: o.track, exam: o.exam ?? 1,
    prompt: `Write the mapping for ${describeSeq(o.steps)}.`,
    answer: { kind: 'mapping', target: m, slips },
    hints: ['Track a general point (x, y). What does each step do to x, and what does it do to y?', `${cap(describeStep(o.steps[0]))} sends (x, y) to $${mappingText(compose([o.steps[0]])).split('→ ')[1]}$. Keep going from there.`],
    solution: [
      ...o.steps.map((st, i) => ({ step: `${cap(describeStep(st))}: $${mappingText(compose(o.steps.slice(0, i + 1)))}$`, why: st.kind === 'translate' ? 'A translation adds to the coordinate.' : st.kind === 'dilate' ? 'A dilation multiplies the coordinate measured from that axis.' : 'A reflection changes the sign of one coordinate.' })),
    ],
    marks: o.marks ?? 1,
    verify: { kind: 'mapping', steps: o.steps.map(claimStep), answer: claimMap(m), slips: slips.map((x) => ({ slip: x.slip, map: claimMap(x.map) })) },
  };
}

/** "Find the rule of the image under this mapping". */
export function ruleFromMapping(o: Base & { family: FamilyOrGeneric; map: Affine }): Question {
  const m = o.map;
  const node = imageOf(o.family, m);
  const cands: { slip: SlipId; map: Affine }[] = [
    ...derivedSlipMaps(m).filter((d) => d.slip === 'mapping-swap' || d.slip === 'dropped-brackets'),
    ...(m.q !== 0 ? [{ slip: 'inside-sign' as SlipId, map: { ...m, q: -m.q } }] : []),
    ...(m.s !== 0 ? [{ slip: 'vertical-sign' as SlipId, map: { ...m, s: -m.s } }] : []),
  ];
  const kept: Wrong<{ node: Node }>[] = [];
  for (const c of cands) {
    const n = imageOf(o.family, c.map);
    if (!equivalent(n, node)) addWrong(kept, { slip: c.slip, node: n }, (k) => equivalent(k.node, n));
  }
  const xs = m.q === 0 ? (m.p === 1 ? 'x' : `x/${ratText(m.p)}`) : m.p === 1 ? `x ${m.q > 0 ? '-' : '+'} ${ratText(Math.abs(m.q))}` : `(x ${m.q > 0 ? '-' : '+'} ${ratText(Math.abs(m.q))})/${ratText(m.p)}`;
  const ys = m.s === 0 ? (m.r === 1 ? "y'" : `y'/${ratText(m.r)}`) : m.r === 1 ? `y' ${m.s > 0 ? '-' : '+'} ${ratText(Math.abs(m.s))}` : `(y' ${m.s > 0 ? '-' : '+'} ${ratText(Math.abs(m.s))})/${ratText(m.r)}`;
  const marks = o.marks ?? 1;
  return {
    id: o.id, template: o.template, track: o.track, exam: o.exam ?? 1,
    prompt: `Find the rule of the image of $${parentRule(o.family)}$ under the mapping $${mappingText(m)}$.`,
    graph: o.family === 'generic' ? undefined : { family: o.family, map: m },
    answer: { kind: 'rule', target: node, stages: [], slips: kept },
    hints: ["Call the image point (x′, y′). Rearrange each part of the mapping to make the original x and y the subject.", `From the mapping, $x = ${xs.replace(/x/g, "x'")}$. Substitute that, and y in terms of y′, into the original rule.`],
    solution: [
      { step: `Write $x' = ${linearText(m.p, 'x', m.q)}$ and $y' = ${linearText(m.r, 'y', m.s)}$.`, why: 'Name the image coordinates with dashes.' },
      { step: `Rearrange: $x = ${xs.replace(/x/g, "x'")}$ and $y = ${ys}$.`, why: 'Make the original coordinates the subject.' },
      { step: `Substitute into $${parentRule(o.family)}$ and drop the dashes: $${ruleText(node)}$.`, why: 'The original point satisfies the original rule. Keep the brackets.' },
    ],
    marks,
    marking: marks === 2 ? ['Method: the original x and y written in terms of the image coordinates', 'Answer: the image rule'] : undefined,
    verify: { kind: 'image-of-mapping', f: parentText(o.family), map: claimMap(m), answer: tex(node), slips: kept.map((x) => ({ slip: x.slip, expr: tex(x.node) })) },
  };
}

function linearText(a: number, v: string, b: number): string {
  let core = a === 1 ? v : a === -1 ? `-${v}` : `${ratText(a)}${v}`;
  if (b !== 0) core += b > 0 ? ` + ${ratText(b)}` : ` - ${ratText(-b)}`;
  return core;
}

/** "Describe a sequence of transformations" from a parent to a given image rule. */
export function stepsFromRule(o: Base & { family: FamilyOrGeneric; map: Affine; prompt?: string; rule?: Node; faded?: boolean }): Question {
  const m = o.map;
  const node = imageOf(o.family, m);
  const std = standardSteps(m);
  const slips = slipMaps(o.family, std, m, ['factorise-inside', 'inside-sign', 'vertical-sign', 'dilation-reciprocal', 'dilation-axis', 'reflection-axis', 'missed-translation'], ['factorise-inside']);
  const marks = o.marks ?? 1;
  return {
    id: o.id, template: o.template, track: o.track, exam: o.exam ?? 1,
    prompt: o.prompt ?? `Describe a sequence of transformations that maps the graph of $${parentRule(o.family)}$ onto the graph of $${ruleText(node)}$.`,
    graph: o.family === 'generic' ? undefined : { family: o.family, map: m },
    answer: { kind: 'steps', family: o.family, target: m, slips },
    hints: ['Read the inside of the function first (changes to x, which work backwards), then the outside (changes to y, which work forwards).', Math.abs(m.p) !== 1 && m.q !== 0 ? 'Factorise the inside so x stands alone in a bracket, like 2(x − 3). The number with x is the translation.' : 'Write down each number in the rule and what it does: the factor in front, any minus sign, the number with x, and the constant at the end.'],
    solution: [
      { step: `Rule: $${ruleText(node)}$.`, why: Math.abs(m.p) !== 1 && m.q !== 0 ? 'The inside is already factorised, so x stands alone in its bracket.' : 'Read each number in turn.' },
      ...std.map((st) => ({ step: cap(describeStep(st)) + '.', why: whyFor(st) })),
      { step: 'Any order that lands on the same graph is also right.', why: 'Doing dilations and reflections first means the translations are exactly the numbers in the rule.' },
    ],
    marks,
    marking: marks === 2 ? ['Method: the dilations and reflections', 'Answer: a complete, correct sequence'] : undefined,
    verify: { kind: 'sequence', f: parentText(o.family), rule: tex(o.rule ?? node), steps: std.map(claimStep) },
  };
}

/** "State the range" of a transformed function. */
export function rangeQuestion(o: Base & { family: FamilyId; map: Affine }): Question {
  const m = o.map;
  const node = imageOf(o.family, m);
  const r = imageRange(o.family, m);
  const target: SetValue = r === 'reals' ? { kind: 'reals' } : 'except' in r ? { kind: 'realsExcept', points: [r.except] } : { kind: 'interval', ...r };
  const slips: { slip: SlipId; set: SetValue }[] = [];
  if (target.kind === 'interval') {
    const flipped = imageRange(o.family, { ...m, r: -m.r });
    if (typeof flipped === 'object' && 'lo' in flipped) slips.push({ slip: 'range-direction', set: { kind: 'interval', ...flipped } });
    const finiteLo = Number.isFinite(target.lo);
    slips.push({ slip: 'interval-brackets', set: { ...target, loClosed: finiteLo ? !target.loClosed : target.loClosed, hiClosed: finiteLo ? target.hiClosed : !target.hiClosed } });
    if (m.q !== 0 && m.q !== m.s) {
      // Using the horizontal translation for the endpoint instead of the vertical one.
      const shift = m.q - m.s;
      slips.push({ slip: 'range-endpoint', set: { ...target, lo: target.lo + (finiteLo ? shift : 0), hi: target.hi + (finiteLo ? 0 : shift) } });
    }
  } else if (target.kind === 'realsExcept' && m.q !== m.s) {
    slips.push({ slip: 'range-endpoint', set: { kind: 'realsExcept', points: [m.q] } });
  }
  const parentRange = FAMILIES[o.family].range;
  const parentSet = parentRange === 'reals' ? 'R' : parentRange === 'realsExcept0' ? 'R \\ {0}' : `${parentRange.loClosed ? '[' : '('}${ratText(parentRange.lo)}, inf)`;
  return {
    id: o.id, template: o.template, track: o.track, exam: o.exam ?? 1,
    prompt: `State the range of $${ruleText(node)}$.`,
    graph: { family: o.family, map: m },
    answer: { kind: 'range', target, slips },
    hints: ['Only the vertical changes move the range: the factor in front, any minus sign, and the constant at the end.', `Start from the range of $${FAMILIES[o.family].rule}$, which is $${parentSet}$, and send each y-value through $y → ${linearText(m.r, 'y', m.s)}$.`],
    solution: [
      { step: `The range of $${FAMILIES[o.family].rule}$ is $${parentSet}$.`, why: 'Start from the parent graph.' },
      { step: `Vertically, $y → ${linearText(m.r, 'y', m.s)}$.`, why: m.r < 0 ? 'The minus sign flips the range over.' : 'Horizontal changes never move the range.' },
      { step: `So the range is $${setTextFor(target)}$.`, why: 'Square bracket if the endpoint is reached, round if not, and always round at ∞.' },
    ],
    marks: o.marks ?? 1,
    verify: { kind: 'range', rule: tex(node), set: setTextFor(target) },
  };
}

export function setTextFor(v: SetValue): string {
  if (v.kind === 'reals') return 'R';
  if (v.kind === 'realsExcept') return `R \\ {${v.points.map(ratText).join(', ')}}`;
  const f = (x: number) => (x === Infinity ? 'inf' : x === -Infinity ? '-inf' : ratText(x));
  const parts = v.kind === 'union' ? v.parts : [v];
  return parts.map((i) => `${i.loClosed ? '[' : '('}${f(i.lo)}, ${f(i.hi)}${i.hiClosed ? ']' : ')'}`).join(' ∪ ');
}

/** Multiple choice, with the engine confirming exactly one option is right. */
export function choiceQuestion(o: Base & { prompt: string; options: { text: string; right: boolean; slip?: SlipId }[]; hints: [string, string]; solution: WorkedStep[]; graph?: Question['graph']; verify?: Question['verify'] }): Question {
  const rights = o.options.filter((x) => x.right).length;
  if (rights !== 1) throw new Error(`${o.template}: ${rights} correct options`);
  return {
    id: o.id, template: o.template, track: o.track, exam: o.exam ?? 2,
    prompt: o.prompt,
    graph: o.graph,
    answer: { kind: 'choice', options: o.options.map((x) => x.text), correct: o.options.findIndex((x) => x.right), slips: o.options.map((x) => x.slip ?? null) },
    hints: o.hints,
    solution: o.solution,
    marks: o.marks ?? 1,
    verify: o.verify,
  };
}

/** Shuffle options deterministically. */
export function shuffled<T>(r: Rng, xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r.next() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export type { Answer };
