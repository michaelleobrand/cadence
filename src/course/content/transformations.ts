// Record 2: Transformations (Cambridge Ch 3, Jacaranda 3.3). Four tracks, each with the
// same seven beats. Questions are templates with random values: Remix, replays and the
// Checkpoint never repeat a question exactly, and every answer is computed by the engine.
import type { Node } from '../engine/expr';
import { FAMILIES, type FamilyId, X, add, call, linear, mul, neg, rat, ratText, sub, tex } from '../engine/build';
import { type Affine, type Step, compose, mapPoint, sameImage, shortStep } from '../engine/transform';
import {
  type Rng, cap, choiceQuestion, claimMap, claimStep, describeSeq, imageOf, mappingQuestion, mappingText, nz, parentRule, pointQuestion,
  pointText, rangeQuestion, rng, ruleFromMapping, ruleFromSteps, ruleText, setTextFor, shuffled, stepsFromRule, stepsSolution,
} from './gen';
import { type Tag, taggedFrom } from './meta';
import type { FamilyOrGeneric, Question, SlipId, Template, TrackContent, TrackId } from './types';

const tr = (axis: 'x' | 'y', by: number): Step => ({ kind: 'translate', axis, by });
const dil = (from: 'x-axis' | 'y-axis', factor: number): Step => ({ kind: 'dilate', from, factor });
const ref = (axis: 'x-axis' | 'y-axis'): Step => ({ kind: 'reflect', in: axis });

const FACTORS = [2, 3, 1 / 2, 1 / 3] as const;
const id = (t: string, seed: number) => `${t}-${seed}`;

/** y = A·F(n x + c) + k with the inside left unfactorised, as exam questions write it. */
export function expandedImage(family: FamilyOrGeneric, m: Affine): Node {
  const n = 1 / m.p;
  const u = linear(n, X, -m.q / m.p);
  const core = family === 'generic' ? call('f', u) : FAMILIES[family].at(u);
  return vertical(core, m.r, m.s);
}

function vertical(core: Node, r: number, s: number): Node {
  let out = core;
  if (r === -1) out = neg(core);
  else if (r !== 1) {
    out = mul(rat(Math.abs(r)), core);
    if (r < 0) out = neg(out);
  }
  if (s === 0) return out;
  return s > 0 ? add(out, rat(s)) : sub(out, rat(-s));
}

/** Everyday wording for early practice: "3 units right, followed by 2 units down". */
const everyday = (steps: Step[]) => steps.map(shortStep).join(', then ');

/** Multiple choice built from the engine's own slips: the right answer plus wrong ones it computed. */
function choiceFrom(q: Question, r: Rng, fmt: (v: unknown) => string, extras: unknown[] = []): Question {
  const a = q.answer;
  let right: unknown;
  let wrong: { v: unknown; slip?: SlipId }[] = [];
  if (a.kind === 'point') { right = a.target; wrong = a.slips.map((s) => ({ v: s.point, slip: s.slip })); }
  else if (a.kind === 'range') { right = a.target; wrong = a.slips.map((s) => ({ v: s.set, slip: s.slip })); }
  else throw new Error('choiceFrom: unsupported answer');
  const seen = new Set([fmt(right)]);
  const opts: { text: string; right: boolean; slip?: SlipId }[] = [{ text: fmt(right), right: true }];
  for (const w of [...wrong, ...extras.map((v): { v: unknown; slip?: SlipId } => ({ v }))]) {
    const t = fmt(w.v);
    if (seen.has(t) || opts.length >= 5) continue;
    seen.add(t);
    opts.push({ text: t, right: false, slip: w.slip });
  }
  return choiceQuestion({ id: q.id, template: q.template, track: q.track, exam: 2, prompt: q.prompt, graph: q.graph, options: shuffled(r, opts), hints: q.hints, solution: q.solution, verify: q.verify });
}

const ptOpt = (v: unknown) => `$${pointText(v as [number, number])}$`;
const setOpt = (v: unknown) => `$${setTextFor(v as Parameters<typeof setTextFor>[0])}$`;

// ================================================================ what each question assesses
//
// Reviewed by hand. `pre` names only skills whose weakness would plausibly make a student
// get this question wrong; the learner model shares the blame for a mistake among them.

const TAGS: Record<string, Tag> = {
  'pre-eval': { skill: 'function-notation', sub: 'Evaluating f(x − h)', d: 1, pre: [], min: 1 },
  'pre-asym': { skill: 'power-functions', sub: 'Asymptotes of 1/x', d: 1, pre: [], min: 1 },

  't1-rule-easy': { skill: 'translations', sub: 'Image rule, everyday wording', d: 1, pre: [], min: 1 },
  't1-rule': { skill: 'translations', sub: 'Image rule, exam wording', d: 2, pre: [], min: 1 },
  't1-point': { skill: 'translations', sub: 'Image of a point', d: 1, pre: [], min: 1 },
  't1-describe': { skill: 'translations', sub: 'Naming the translations', d: 2, pre: [], min: 1 },
  't1-mapping': { skill: 'translations', sub: 'Writing the mapping', d: 2, pre: [], min: 1 },
  't1-range': { skill: 'translations', sub: 'Range of the image', d: 3, pre: ['domain-range'], min: 1 },
  't1-generic': { skill: 'translations', sub: 'Image of y = f(x)', d: 3, pre: ['function-notation'], min: 1 },
  't1-asym': { skill: 'translations', sub: 'Asymptotes of the image', d: 2, pre: ['power-functions'], tech: 'either', min: 1 },
  't1-exam1': { skill: 'translations', sub: 'Image rule', d: 3, pre: [], min: 2 },
  't1-exam2': { skill: 'translations', sub: 'Image of a point', d: 2, pre: [], tech: 'either', min: 1 },

  't2-rule-easy': { skill: 'dilations', sub: 'Image rule, one step given', d: 1, pre: [], min: 1 },
  't2-rule': { skill: 'dilations', sub: 'Image rule', d: 2, pre: [], min: 1 },
  't2-point': { skill: 'dilations', sub: 'Image of a point', d: 1, pre: [], min: 1 },
  't2-which': { skill: 'dilations', sub: 'Matching a dilation to its rule', d: 2, pre: ['function-notation'], tech: 'either', min: 1 },
  't2-mapping': { skill: 'dilations', sub: 'Writing the mapping', d: 2, pre: [], min: 1 },
  't2-describe': { skill: 'dilations', sub: 'Naming the dilations and reflections', d: 3, pre: [], min: 2 },
  't2-generic': { skill: 'dilations', sub: 'Image of y = f(x)', d: 3, pre: ['function-notation'], min: 1 },
  't2-exam1': { skill: 'dilations', sub: 'Image rule', d: 3, pre: [], min: 2 },
  't2-exam2': { skill: 'dilations', sub: 'Image of a point', d: 2, pre: [], tech: 'either', min: 1 },

  't3-rule-easy': { skill: 'combining', sub: 'Image rule, one step given', d: 2, pre: ['translations', 'dilations'], min: 2 },
  't3-mapping': { skill: 'combining', sub: 'Writing the mapping', d: 2, pre: ['translations', 'dilations'], min: 2 },
  't3-from-mapping': { skill: 'combining', sub: 'Image rule from a mapping', d: 3, pre: ['algebra-basics'], min: 2 },
  't3-point': { skill: 'combining', sub: 'Image of a point', d: 2, pre: ['translations', 'dilations'], min: 1 },
  't3-describe': { skill: 'combining', sub: 'Describing a sequence', d: 3, pre: ['translations', 'dilations'], min: 2 },
  't3-generic': { skill: 'combining', sub: 'Image of y = f(x)', d: 3, pre: ['function-notation'], min: 1 },
  't3-order': { skill: 'combining', sub: 'Order of steps', d: 3, pre: ['translations', 'dilations'], tech: 'either', min: 2 },
  't3-exam1': { skill: 'combining', sub: 'Image rule from a mapping', d: 3, pre: ['algebra-basics'], min: 2 },
  't3-exam2': { skill: 'combining', sub: 'Order of steps', d: 3, pre: ['translations', 'dilations'], tech: 'either', min: 2 },

  't4-describe-easy': { skill: 'backwards', sub: 'Describing a sequence, factorised for you', d: 2, pre: ['combining'], min: 2 },
  't4-translation': { skill: 'backwards', sub: 'Reading the translation', d: 2, pre: ['algebra-basics'], min: 1 },
  't4-range': { skill: 'backwards', sub: 'Range from a rule', d: 3, pre: ['domain-range'], min: 1 },
  't4-range-recip': { skill: 'backwards', sub: 'Range from a rule', d: 3, pre: ['domain-range'], min: 1 },
  't4-describe-neg': { skill: 'backwards', sub: 'Describing a sequence with a negative inside', d: 4, pre: ['combining', 'algebra-basics'], min: 3 },
  't4-mapping': { skill: 'backwards', sub: 'Mapping from a rule', d: 4, pre: ['combining', 'algebra-basics'], min: 2 },
  't4-exam1': { skill: 'backwards', sub: 'Describing a sequence', d: 3, pre: ['combining', 'algebra-basics'], min: 3 },
  't4-exam2': { skill: 'backwards', sub: 'Range from a rule', d: 3, pre: ['domain-range'], tech: 'either', min: 1 },
};
const tagged = taggedFrom(TAGS);

// ================================================================ prerequisites (warm-ups for track 1)

const preEval = tagged((seed) => {
  const r = rng(seed);
  const h = r.int(1, 4);
  const x = r.int(h + 1, h + 4);
  const v = (x - h) ** 2;
  return {
    id: id('pre-eval', seed), template: 'pre-eval', track: 'translations', exam: 1,
    prompt: `If $f(x) = x^2$, find $f(x - ${h})$ when $x = ${x}$.`,
    answer: { kind: 'number', target: v, slips: [{ slip: 'inside-sign', value: (x + h) ** 2 }, { slip: 'xy-swap', value: x * x - h }] },
    hints: ['Work out the input first: what is $x - ' + h + '$ when $x = ' + x + '$?', `The input is $${x} - ${h} = ${x - h}$. Now square it.`],
    solution: [{ step: `Input: $${x} - ${h} = ${x - h}$.`, why: 'f acts on whatever is in the bracket.' }, { step: `$f(${x - h}) = ${x - h}^2 = ${v}$.`, why: 'Then apply the rule.' }],
    marks: 1,
    verify: { kind: 'identity', lhs: `(${x} - ${h})^2`, rhs: String(v) },
  };
});

const preAsymptote = tagged((seed) => {
  const r = rng(seed);
  return choiceQuestion({
    id: id('pre-asym', seed), template: 'pre-asym', track: 'translations', exam: 1,
    prompt: 'What are the asymptotes of $y = 1/x$?',
    options: shuffled(r, [
      { text: '$x = 0$ and $y = 0$', right: true },
      { text: '$x = 1$ and $y = 1$', right: false },
      { text: '$y = x$ only', right: false },
      { text: 'It has no asymptotes', right: false },
    ]),
    hints: ['Which x-value can you never put into $1/x$?', 'You can never divide by zero, and $1/x$ is never exactly zero.'],
    solution: [{ step: '$x = 0$ is not allowed, and $1/x$ never equals 0.', why: 'So the graph approaches both axes without touching them.' }],
    verify: { kind: 'asymptotes', rule: '1/x', x: '0', y: '0' },
  });
});

// ================================================================ track 1: translations

const T1: TrackId = 'translations';
const T1_FAMS: FamilyId[] = ['square', 'cube', 'sqrt', 'recip'];

const t1RuleEveryday = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick(T1_FAMS);
  const steps = [tr('x', nz(r, 4)), tr('y', nz(r, 5))];
  return ruleFromSteps({ id: id('t1-rule-easy', seed), template: 't1-rule-easy', track: T1, family, steps, faded: true, prompt: `The graph of $${parentRule(family)}$ is moved ${everyday(steps)}. Find the rule of the image.` });
});

const t1Rule = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick(T1_FAMS);
  return ruleFromSteps({ id: id('t1-rule', seed), template: 't1-rule', track: T1, family, steps: [tr('x', nz(r, 4)), tr('y', nz(r, 5))] });
});

const t1Point = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick(T1_FAMS);
  const pt = FAMILIES[family].point;
  const steps = [tr('x', nz(r, 4)), tr('y', nz(r, 5))];
  return pointQuestion({ id: id('t1-point', seed), template: 't1-point', track: T1, family, steps, point: pt, prompt: `The point $${pointText(pt)}$ lies on $${parentRule(family)}$. Find its image under the translation $${mappingText(compose(steps))}$.` });
});

const t1Describe = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['sqrt', 'recip', 'cube']);
  const m: Affine = { p: 1, q: nz(r, 4), r: 1, s: nz(r, 5) };
  return stepsFromRule({ id: id('t1-describe', seed), template: 't1-describe', track: T1, family, map: m, prompt: `Describe the translations that map $${parentRule(family)}$ onto $${ruleText(imageOf(family, m))}$.` });
});

const t1Mapping = tagged((seed) => {
  const r = rng(seed);
  return mappingQuestion({ id: id('t1-mapping', seed), template: 't1-mapping', track: T1, steps: [tr('x', nz(r, 4)), tr('y', nz(r, 5))] });
});

const t1Range = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['recip', 'sqrt', 'recip2']);
  let q = nz(r, 4);
  let s = nz(r, 5);
  if (q === s) s = -s;
  if (q === s) q += 1;
  return rangeQuestion({ id: id('t1-range', seed), template: 't1-range', track: T1, family, map: { p: 1, q, r: 1, s } });
});

const t1Generic = tagged((seed) => {
  const r = rng(seed);
  return ruleFromMapping({ id: id('t1-generic', seed), template: 't1-generic', track: T1, family: 'generic', map: { p: 1, q: nz(r, 4), r: 1, s: nz(r, 5) } });
});

const t1Asymptotes = tagged((seed) => {
  const r = rng(seed);
  const h = nz(r, 4);
  let k = nz(r, 5);
  if (Math.abs(k) === Math.abs(h)) k = k > 0 ? k + 1 : k - 1;
  const image = imageOf('recip', { p: 1, q: h, r: 1, s: k });
  const rule = ruleText(image);
  return choiceQuestion({
    id: id('t1-asym', seed), template: 't1-asym', track: T1, exam: 2,
    prompt: `What are the asymptotes of $${rule}$?`,
    options: shuffled(r, [
      { text: `$x = ${h}$ and $y = ${k}$`, right: true },
      { text: `$x = ${-h}$ and $y = ${k}$`, right: false, slip: 'inside-sign' },
      { text: `$x = ${h}$ and $y = ${-k}$`, right: false, slip: 'vertical-sign' },
      { text: `$x = ${k}$ and $y = ${h}$`, right: false, slip: 'xy-swap' },
    ]),
    hints: ['The asymptotes of $y = 1/x$ are $x = 0$ and $y = 0$. They move with the graph.', 'Read the horizontal translation from inside the bracket (backwards) and the vertical one from outside (forwards).'],
    solution: [{ step: `$${rule}$ is $y = 1/x$ moved ${shortStep(tr('x', h)).replace(/\$/g, '')} and ${shortStep(tr('y', k)).replace(/\$/g, '')}.`, why: 'Inside works backwards, outside works forwards.' }, { step: `So the asymptotes are $x = ${h}$ and $y = ${k}$.`, why: 'The asymptotes move by the same translation as the graph.' }],
    verify: { kind: 'asymptotes', rule: tex(image), x: String(h), y: String(k) },
  });
});

const t1Exam1 = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['sqrt', 'cube', 'recip']);
  return ruleFromSteps({ id: id('t1-exam1', seed), template: 't1-exam1', track: T1, family, steps: [tr('x', nz(r, 4)), tr('y', nz(r, 5))], marks: 2, exam: 1 });
});

const t1Exam2 = tagged((seed) => {
  const r = rng(seed);
  const pt: [number, number] = [nz(r, 4), nz(r, 4)];
  const steps = [tr('x', nz(r, 4)), tr('y', nz(r, 5))];
  const base = pointQuestion({ id: id('t1-exam2', seed), template: 't1-exam2', track: T1, family: 'generic', steps, point: pt, prompt: `The point $${pointText(pt)}$ lies on the graph of $y = f(x)$. Under the translation $${mappingText(compose(steps))}$, its image is:` });
  return choiceFrom(base, r, ptOpt, [[pt[0] + 1, pt[1] - 1], [pt[1], pt[0]]]);
});

// ================================================================ track 2: dilations and reflections

const T2: TrackId = 'dilations';

function dilationPair(r: Rng, family: FamilyId): Step[] {
  const from = r.pick<'x-axis' | 'y-axis'>(['x-axis', 'y-axis']);
  const factor = r.pick(FACTORS);
  // Reflections that leave the graph unchanged (y-axis for x², 1/x²) would make the step invisible.
  const symmetric = family === 'square' || family === 'recip2';
  const axis = symmetric ? 'x-axis' : r.pick<'x-axis' | 'y-axis'>(['x-axis', 'y-axis']);
  return [dil(from, factor), ref(axis)];
}

const t2RuleFaded = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['sqrt', 'square', 'recip']);
  return ruleFromSteps({ id: id('t2-rule-easy', seed), template: 't2-rule-easy', track: T2, family, steps: dilationPair(r, family), faded: true });
});

const t2Point = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['square', 'sqrt', 'cube']);
  const pt: [number, number] = family === 'square' ? [2, 4] : family === 'sqrt' ? [4, 2] : [2, 8];
  const steps = [dil(r.pick(['x-axis', 'y-axis'] as const), r.pick([2, 3, 1 / 2]))];
  return pointQuestion({ id: id('t2-point', seed), template: 't2-point', track: T2, family, steps, point: pt, prompt: `The point $${pointText(pt)}$ lies on $${parentRule(family)}$. Find its image under ${describeSeq(steps)}.` });
});

const t2Mapping = tagged((seed) => {
  const r = rng(seed);
  return mappingQuestion({ id: id('t2-mapping', seed), template: 't2-mapping', track: T2, steps: [dil(r.pick(['x-axis', 'y-axis'] as const), r.pick(FACTORS)), ref(r.pick(['x-axis', 'y-axis'] as const))] });
});

const t2Rule = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['recip2', 'recip', 'sqrt', 'cube']);
  return ruleFromSteps({ id: id('t2-rule', seed), template: 't2-rule', track: T2, family, steps: [dil('y-axis', r.pick(FACTORS)), ref(family === 'recip2' ? 'x-axis' : r.pick(['x-axis', 'y-axis'] as const))] });
});

const t2Describe = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['sqrt', 'recip']);
  const m: Affine = { p: r.sign() * r.pick([1, 2, 3]), q: 0, r: r.sign() * r.pick([2, 3]), s: 0 };
  return stepsFromRule({ id: id('t2-describe', seed), template: 't2-describe', track: T2, family, map: m });
});

const t2Generic = tagged((seed) => {
  const r = rng(seed);
  return ruleFromSteps({ id: id('t2-generic', seed), template: 't2-generic', track: T2, family: 'generic', steps: [dil('y-axis', r.pick([2, 3, 1 / 2])), ref(r.pick(['x-axis', 'y-axis'] as const))] });
});

const t2Which = tagged((seed) => {
  const r = rng(seed);
  const b = r.pick([2, 3, 4]);
  return choiceQuestion({
    id: id('t2-which', seed), template: 't2-which', track: T2, exam: 2,
    prompt: `Which rule is the image of $y = f(x)$ under a dilation by a factor of $${b}$ from the $y$-axis?`,
    options: shuffled(r, [
      { text: `$y = f(x/${b})$`, right: true },
      { text: `$y = f(${b}x)$`, right: false, slip: 'dilation-reciprocal' },
      { text: `$y = ${b}f(x)$`, right: false, slip: 'dilation-axis' },
      { text: `$y = f(x)/${b}$`, right: false, slip: 'dilation-axis' },
    ]),
    hints: ['"From the y-axis" means the graph stretches sideways. Does that change x or y?', `Every x-coordinate is multiplied by ${b}, so the inside works backwards: x becomes x/${b}.`],
    solution: [{ step: `A point $(a, b)$ goes to $(${b}a, b)$.`, why: 'Sideways stretch: x-coordinates multiply.' }, { step: `So $y = f(x/${b})$.`, why: `At the new x, the input must be x/${b} to give the old y-value.` }],
    verify: { kind: 'image', f: 'f(x)', steps: [claimStep(dil('y-axis', b))], answer: `f(x/${b})`, slips: [{ slip: 'dilation-reciprocal', expr: `f(${b}x)` }, { slip: 'dilation-axis', expr: `${b}f(x)` }, { slip: 'dilation-axis', expr: `f(x)/${b}` }] },
  });
});

const t2Exam1 = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['square', 'sqrt', 'recip']);
  return ruleFromSteps({ id: id('t2-exam1', seed), template: 't2-exam1', track: T2, family, steps: [dil('y-axis', r.pick(FACTORS)), ref('x-axis')], marks: 2, exam: 1, priority: ['dilation-reciprocal', 'dilation-axis', 'reflection-axis', 'order'] });
});

const t2Exam2 = tagged((seed) => {
  const r = rng(seed);
  const pt: [number, number] = [r.int(1, 4), r.int(2, 6)];
  const a = r.pick([2, 3, 4]);
  const base = pointQuestion({ id: id('t2-exam2', seed), template: 't2-exam2', track: T2, family: 'generic', steps: [dil('x-axis', a)], point: pt, prompt: `The point $${pointText(pt)}$ lies on $y = f(x)$. The graph is dilated by a factor of $${a}$ from the $x$-axis. Which point lies on the image?` });
  return choiceFrom(base, r, ptOpt, [[pt[0] * a, pt[1] * a], [pt[0], pt[1] / a], [pt[0] / a, pt[1]]]);
});

// ================================================================ track 3: combining transformations

const T3: TrackId = 'combining';

const t3RuleFaded = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['sqrt', 'square', 'recip']);
  const steps = [dil(r.pick(['x-axis', 'y-axis'] as const), r.pick([2, 3, 1 / 2])), tr('x', nz(r, 3)), tr('y', nz(r, 4))];
  return ruleFromSteps({ id: id('t3-rule-easy', seed), template: 't3-rule-easy', track: T3, family, steps, faded: true, priority: ['order', 'inside-sign', 'vertical-sign', 'dilation-reciprocal', 'dilation-axis', 'xy-swap', 'missed-translation'] });
});

const t3Mapping = tagged((seed) => {
  const r = rng(seed);
  return mappingQuestion({ id: id('t3-mapping', seed), template: 't3-mapping', track: T3, steps: [dil(r.pick(['x-axis', 'y-axis'] as const), r.pick([2, 3, 1 / 2])), ref(r.pick(['x-axis', 'y-axis'] as const)), tr(r.pick(['x', 'y'] as const), nz(r, 4))] });
});

const t3FromMapping = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['cube', 'square', 'sqrt']);
  return ruleFromMapping({ id: id('t3-from-mapping', seed), template: 't3-from-mapping', track: T3, family, map: { p: r.pick([2, 3]), q: nz(r, 3), r: r.sign() * r.pick([1, 2, 3]), s: r.pick([0, nz(r, 4)]) } });
});

const t3Point = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['recip', 'square', 'sqrt']);
  const pt = FAMILIES[family].point;
  const steps = [ref(r.pick(['x-axis', 'y-axis'] as const)), dil(r.pick(['x-axis', 'y-axis'] as const), r.pick([2, 3])), tr('x', nz(r, 4))];
  return pointQuestion({ id: id('t3-point', seed), template: 't3-point', track: T3, family, steps, point: pt, prompt: `The point $${pointText(pt)}$ lies on $${parentRule(family)}$. Find its image under ${describeSeq(steps)}.` });
});

const t3Describe = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['square', 'sqrt', 'recip']);
  const m: Affine = { p: 1, q: nz(r, 3), r: r.sign() * r.pick([2, 3, 1 / 2]), s: nz(r, 4) };
  return stepsFromRule({ id: id('t3-describe', seed), template: 't3-describe', track: T3, family, map: m });
});

const t3Generic = tagged((seed) => {
  const r = rng(seed);
  return ruleFromSteps({ id: id('t3-generic', seed), template: 't3-generic', track: T3, family: 'generic', steps: [ref('y-axis'), tr('x', nz(r, 4))], priority: ['dropped-brackets', 'order', 'inside-sign', 'reflection-axis', 'missed-translation'] });
});

/** Which described sequence lands on the given graph? Distractors are checked to be wrong. */
function sequenceChoice(seed: number, template: string, exam: 1 | 2): Question {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['square', 'sqrt', 'cube']);
  const a = r.pick([2, 3, 4]);
  const h = nz(r, 3);
  const k = nz(r, 4);
  const right = [dil('x-axis', a), tr('x', h), tr('y', k)];
  const target = compose(right);
  const cands: { steps: Step[]; slip: SlipId }[] = [
    { steps: [tr('x', h), tr('y', k), dil('x-axis', a)], slip: 'order' },
    { steps: [dil('x-axis', a), tr('x', -h), tr('y', k)], slip: 'inside-sign' },
    { steps: [dil('y-axis', a), tr('x', h), tr('y', k)], slip: 'dilation-axis' },
    { steps: [dil('x-axis', a), tr('x', h)], slip: 'missed-translation' },
    { steps: [dil('x-axis', a), tr('x', k), tr('y', h)], slip: 'xy-swap' },
  ];
  const wrong = cands.filter((c) => !sameImage(family, compose(c.steps), target)).slice(0, 4);
  const image = imageOf(family, target);
  const rule = ruleText(image);
  const options = shuffled(r, [{ steps: right, right: true }, ...wrong.map((w) => ({ steps: w.steps, right: false, slip: w.slip }))] as { steps: Step[]; right: boolean; slip?: SlipId }[]);
  return choiceQuestion({
    id: id(template, seed), template, track: T3, exam,
    prompt: `Which sequence of transformations maps the graph of $${parentRule(family)}$ onto the graph of $${rule}$?`,
    options: options.map((x) => ({ text: cap(describeSeq(x.steps)), right: x.right, slip: x.slip })),
    hints: ['Read the rule: the factor in front, the number with x inside the bracket, and the constant at the end.', 'Check each option by applying its steps in order. Watch for a dilation that comes after a translation.'],
    solution: stepsSolution(family, right),
    verify: { kind: 'sequence-choice', f: parentRule(family).replace('y = ', ''), rule: tex(image), options: options.map((x) => x.steps.map(claimStep)), correct: options.findIndex((x) => x.right) },
  });
}

const t3Order = tagged((seed) => sequenceChoice(seed, 't3-order', 2));

const t3Exam1 = tagged((seed) => {
  const r = rng(seed);
  return ruleFromMapping({ id: id('t3-exam1', seed), template: 't3-exam1', track: T3, family: 'sqrt', map: { p: r.pick([2, 3]), q: nz(r, 3), r: r.pick([2, 3]), s: nz(r, 3) }, marks: 2, exam: 1 });
});

const t3Exam2 = tagged((seed) => sequenceChoice(seed, 't3-exam2', 2));

// ================================================================ track 4: reading a rule backwards

const T4: TrackId = 'backwards';

function backwardsMap(r: Rng, opts: { negInside?: boolean; vertical?: boolean } = {}): Affine {
  const n = r.pick([2, 3]) * (opts.negInside ? -1 : 1);
  const h = nz(r, 3);
  const a = opts.vertical ? r.sign() * r.pick([1, 2, 3]) : 1;
  const k = opts.vertical ? nz(r, 4) : r.pick([0, nz(r, 4)]);
  return { p: 1 / n, q: h, r: a, s: k };
}

const t4DescribeFaded = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['square', 'cube', 'sqrt']);
  const m = backwardsMap(r);
  const q = stepsFromRule({ id: id('t4-describe-easy', seed), template: 't4-describe-easy', track: T4, family, map: m, rule: expandedImage(family, m), prompt: `Describe a sequence of transformations that maps $${parentRule(family)}$ onto $${ruleText(expandedImage(family, m))}$.` });
  return { ...q, given: [ruleText(imageOf(family, m))] };
});

const t4Translation = tagged((seed) => {
  const r = rng(seed);
  const n = r.pick([2, 3, 4]);
  const h = nz(r, 3);
  const m: Affine = { p: 1 / n, q: h, r: 1, s: 0 };
  const rule = ruleText(expandedImage('cube', m));
  const dir = (v: number) => `${Math.abs(v)} ${Math.abs(v) === 1 ? 'unit' : 'units'} ${v > 0 ? 'right' : 'left'}`;
  return choiceQuestion({
    id: id('t4-translation', seed), template: 't4-translation', track: T4, exam: 1,
    prompt: `The graph of $${rule}$ is the image of $y = x^3$ under a dilation from the $y$-axis followed by a translation. The translation is:`,
    options: shuffled(r, [
      { text: dir(h), right: true },
      { text: dir(h * n), right: false, slip: 'factorise-inside' },
      { text: dir(-h), right: false, slip: 'inside-sign' },
      { text: dir(-h * n), right: false, slip: 'factorise-inside' },
    ]),
    hints: ['Factorise the inside so that x stands alone in a bracket.', `$${tex(linear(n, X, -n * h))} = ${n}(${tex(linear(1, X, -h))})$. Now read the translation.`],
    solution: [{ step: `$${tex(linear(n, X, -n * h))} = ${n}(${tex(linear(1, X, -h))})$`, why: 'Take the coefficient of x out first.' }, { step: `So the translation is ${dir(h)}.`, why: 'Inside the bracket, signs work backwards.' }],
    verify: { kind: 'sequence', f: 'x^3', rule: tex(expandedImage('cube', m)), steps: [claimStep(dil('y-axis', 1 / n)), claimStep(tr('x', h))] },
  });
});

const t4Range = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['sqrt', 'square']);
  return rangeQuestion({ id: id('t4-range', seed), template: 't4-range', track: T4, family, map: { p: 1, q: nz(r, 4), r: r.sign() * r.pick([2, 3]), s: nz(r, 5) } });
});

const t4RangeRecip = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['recip2', 'recip']);
  let q = nz(r, 3);
  const s = nz(r, 4);
  if (q === s) q = -q;
  return rangeQuestion({ id: id('t4-range-recip', seed), template: 't4-range-recip', track: T4, family, map: { p: 1, q, r: r.sign() * r.pick([1, 2]), s } });
});

const t4DescribeNeg = tagged((seed) => {
  const r = rng(seed);
  const m = backwardsMap(r, { negInside: true });
  return stepsFromRule({ id: id('t4-describe-neg', seed), template: 't4-describe-neg', track: T4, family: 'sqrt', map: m, rule: expandedImage('sqrt', m), prompt: `Describe a sequence of transformations that maps $y = sqrt(x)$ onto $${ruleText(expandedImage('sqrt', m))}$.` });
});

const t4Mapping = tagged((seed) => {
  const r = rng(seed);
  const m = backwardsMap(r, { vertical: true });
  const rule = ruleText(expandedImage('generic', m));
  const slips: { slip: SlipId; map: Affine }[] = [
    { slip: 'factorise-inside', map: { ...m, q: m.q / m.p } },
    { slip: 'dilation-reciprocal', map: { ...m, p: 1 / m.p } },
    { slip: 'inside-sign', map: { ...m, q: -m.q } },
    { slip: 'vertical-sign', map: { ...m, s: -m.s } },
  ];
  return {
    id: id('t4-mapping', seed), template: 't4-mapping', track: T4, exam: 1,
    prompt: `The graph of $y = f(x)$ is transformed to the graph of $${rule}$. Write the mapping.`,
    answer: { kind: 'mapping', target: m, slips },
    hints: ['Factorise the inside first, so x stands alone in a bracket.', `Inside: $${ruleText(imageOf('generic', m))}$. Undo the inside to get x′, and read y′ from the outside.`],
    solution: [
      { step: `Factorise: $${ruleText(imageOf('generic', m))}$.`, why: 'x must stand alone in the bracket before you read anything.' },
      { step: `Mapping: $${mappingText(m)}$.`, why: 'Inside works backwards (divide, then add the translation); outside works forwards.' },
    ],
    marks: 1,
    verify: { kind: 'mapping-to-rule', f: 'f(x)', rule: tex(expandedImage('generic', m)), answer: claimMap(m), slips: slips.map((x) => ({ slip: x.slip, map: claimMap(x.map) })) },
  };
});

const t4Exam1 = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['square', 'sqrt']);
  const m = backwardsMap(r, { vertical: true });
  return stepsFromRule({ id: id('t4-exam1', seed), template: 't4-exam1', track: T4, family, map: m, rule: expandedImage(family, m), marks: 2, exam: 1, prompt: `Describe a sequence of transformations that maps the graph of $${parentRule(family)}$ onto the graph of $${ruleText(expandedImage(family, m))}$.` });
});

const t4Exam2 = tagged((seed) => {
  const r = rng(seed);
  const family = r.pick<FamilyId>(['recip2', 'sqrt']);
  let q = nz(r, 3);
  const s = nz(r, 4);
  if (q === s) q = -q;
  const base = rangeQuestion({ id: id('t4-exam2', seed), template: 't4-exam2', track: T4, family, map: { p: 1, q, r: r.sign() * r.pick([2, 3]), s }, exam: 2 });
  return choiceFrom(base, r, setOpt, [{ kind: 'realsExcept', points: [s] }, { kind: 'reals' }]);
});

// ================================================================ the four tracks

export const TRACKS: TrackContent[] = [
  {
    id: 'translations', record: 'transformations', number: 1, title: 'Translations', minutes: 18,
    idea: 'y = f(x − h) + k moves the graph h right and k up',
    canDo: 'Apply translations to the graph of a function, find the image rule, and use mapping notation.',
    skill: 'Translations of graphs: y = f(x − h) + k',
    traps: 'Moving the wrong way inside the bracket; sign errors in mapping notation',
    cambridge: '3A', jacaranda: '3.3',
    warmups: [preEval, preAsymptote],
    explore: {
      predict: { prompt: '$y = x^2$ becomes $y = (x - 3)^2$. Which way does the graph move?', options: ['3 units left', '3 units right', '3 units up', '3 units down'], correct: 1, reveal: 'It moves 3 units right. In $y = (x - 3)^2$, x has to be 3 bigger to give the same y-value as before, so every point slides 3 to the right.' },
      family: 'square', controls: ['h', 'k'], target: { p: 1, q: -2, r: 1, s: -1 },
      notice: 'The rule says $+ 2$ inside the bracket, and the graph sits 2 units left. Inside the bracket, signs work backwards. Outside, they mean what they say.',
    },
    learn: {
      keyIdea: 'Replacing x with x − h moves a graph h units right. Adding k to the whole rule moves it k units up. The sign inside the bracket works the opposite way to how it looks.',
      rule: 'y = f(x − h) + k: right h, up k. Mapping (x, y) → (x + h, y + k).',
      example: {
        question: 'The graph of $y = 1/x$ is translated 2 units left and 3 units up. Find the rule of the image and its asymptotes.',
        steps: [
          { step: 'Start with $y = 1/x$, asymptotes $x = 0$ and $y = 0$.', why: 'Know the parent before you move it.', deeper: 'Every transformation question starts from a parent graph. Writing its rule and its key features (here the two asymptotes) first gives you something concrete to move.' },
          { step: '2 units left: replace $x$ with $x + 2$, giving $y = 1/(x + 2)$.', why: 'Inside the bracket the sign works backwards.', deeper: 'At the new graph, x has to be 2 smaller to give the same value as before. The old asymptote at x = 0 now happens where x + 2 = 0, which is x = −2: that is 2 units left, even though the rule shows + 2.' },
          { step: '3 units up: add 3, giving $y = 1/(x + 2) + 3$.', why: 'Outside the function, signs mean what they say.', deeper: 'Adding 3 to the whole rule adds 3 to every y-value, so every point rises 3 units.' },
          { step: 'The asymptotes move too: $x = -2$ and $y = 3$.', why: 'Everything on the graph moves by the same translation.' },
          { step: 'Mapping: $(x, y) → (x - 2, y + 3)$.', why: 'The mapping says where each point goes, so its signs look the way they sound.' },
        ],
      },
    },
    practice: [
      { level: 1, make: t1RuleEveryday }, { level: 1, make: t1Point }, { level: 1, make: t1Asymptotes },
      { level: 2, make: t1Rule }, { level: 2, make: t1Mapping }, { level: 2, make: t1Describe },
      { level: 3, make: t1Range }, { level: 3, make: t1Generic },
    ],
    rival: {
      question: 'The graph of $y = 1/x$ is translated 2 units right and 1 unit down. Find the rule of the image and its asymptotes.',
      lines: ['Start with $y = 1/x$, asymptotes $x = 0$ and $y = 0$.', '2 units right: $y = 1/(x + 2)$.', '1 unit down: $y = 1/(x + 2) - 1$.', 'Asymptotes: $x = -2$ and $y = -1$.'],
      slipLine: 1, slip: 'inside-sign', options: ['inside-sign', 'vertical-sign', 'xy-swap'],
      concession: 'Fair. Right 2 means $x - 2$ inside the bracket, and I wrote $x + 2$. On the exam that costs the answer mark, and the asymptote $x = -2$ goes down with it.',
      fixLine: '2 units right: $y = 1/(x - 2)$, so the image is $y = 1/(x - 2) - 1$ with asymptotes $x = 2$ and $y = -1$.',
    },
    teach: {
      prompt: 'A classmate asks: "Why does $y = (x - 3)^2$ sit 3 units to the right of $y = x^2$, when it says minus?" Explain it in two or three sentences.',
      points: [
        { id: 'input', test: /(bigger|larger|greater|more|increase|add|\+ ?3|plus).{0,40}(x|input)|(x|input).{0,40}(bigger|larger|greater|more|increase|3 more)|x ?- ?3 ?= ?0|x ?= ?3|same (y|value|output|height)/i, followUp: 'Okay, but why right? It literally says minus 3. What does x have to be for $(x - 3)$ to equal 0?' },
        { id: 'right', test: /(move|moves|shift|shifts|slide|slides|goes|translat\w*).{0,30}right|right.{0,20}(3|three)|(3|three).{0,20}right/i, followUp: 'So which way does the whole graph move, and by how much?' },
        { id: 'point', test: /(vertex|turning point|\(3, ?0\)|minimum|bottom|x ?= ?3|point)/i, followUp: 'Can you give me one point that moved? Like where the turning point ends up?' },
      ],
      model: 'In $y = (x - 3)^2$, x has to be 3 bigger to give the same value as before: the old turning point at $x = 0$ now happens at $x = 3$. So every point moves 3 units right. Inside the bracket, the sign works the opposite way to how it looks.',
      keyRule: 'y = f(x − h) + k: right h, up k. Mapping (x, y) → (x + h, y + k).',
    },
    exam: [t1Exam1, t1Exam2],
  },
  {
    id: 'dilations', record: 'transformations', number: 2, title: 'Dilations and reflections', minutes: 18,
    idea: 'y = a f(x) and y = f(x/b); reflections y = −f(x) and y = f(−x)',
    canDo: 'Apply dilations from either axis and reflections in either axis, and find image rules and image points.',
    skill: 'Dilations from the axes and reflections in the axes',
    traps: 'Mixing up "from the x-axis" and "from the y-axis"; writing f(bx) for a factor of b',
    cambridge: '3B, 3C', jacaranda: '3.3',
    warmups: [t1RuleEveryday, t1Point],
    explore: {
      predict: { prompt: '$y = sqrt(x)$ becomes $y = sqrt(x/4)$. What happens to the graph?', options: ['It stretches sideways, away from the y-axis', 'It squashes towards the y-axis', 'It moves 4 units right', 'It stretches upwards, away from the x-axis'], correct: 0, reveal: 'It stretches away from the y-axis by a factor of 4: the point $(1, 1)$ moves to $(4, 1)$. Dividing x by 4 makes the graph 4 times wider.' },
      family: 'sqrt', controls: ['a', 'b', 'flipX', 'flipY'], target: { p: -1, q: 0, r: 2, s: 0 },
      notice: 'For $y = sqrt(x)$, a dilation by 4 from the y-axis gives exactly the same graph as a dilation by $1/2$ from the x-axis. Different steps can land on the same graph, and the exam accepts any sequence that does.',
    },
    learn: {
      keyIdea: '"From the x-axis" stretches up and down: y = a f(x). "From the y-axis" stretches sideways, and the inside works backwards: a factor of b gives y = f(x/b). A minus outside reflects in the x-axis; a minus with x reflects in the y-axis.',
      rule: 'Factor a from the x-axis: y = a f(x). Factor b from the y-axis: y = f(x/b). Reflect in x-axis: −f(x). Reflect in y-axis: f(−x).',
      example: {
        question: 'The graph of $y = sqrt(x)$ is dilated by a factor of 3 from the $y$-axis and then reflected in the $x$-axis. Find the rule of the image.',
        steps: [
          { step: 'Start with $y = sqrt(x)$.', why: 'Write down the parent.' },
          { step: 'Dilation by factor 3 from the $y$-axis: replace $x$ with $x/3$, giving $y = sqrt(x/3)$.', why: '"From the y-axis" is sideways, and the inside works backwards.', deeper: 'The point (1, 1) should move to (3, 1): three times as far from the y-axis. At x = 3 the rule √(x/3) gives √1 = 1, so it works. √(3x) would give 3 at x = 3, which squashes the graph instead.' },
          { step: 'Reflection in the $x$-axis: $y = -sqrt(x/3)$.', why: 'Flip up and down: a minus in front of the whole function.', deeper: 'Reflecting in the x-axis keeps every x-coordinate and changes the sign of every y-coordinate, so the whole rule is multiplied by −1.' },
          { step: 'Check: $(1, 1) → (3, 1) → (3, -1)$, and $-sqrt(3/3) = -1$.', why: 'Tracking one point catches most slips.' },
        ],
      },
    },
    practice: [
      { level: 1, make: t2RuleFaded }, { level: 1, make: t2Point }, { level: 1, make: t2Which },
      { level: 2, make: t2Mapping }, { level: 2, make: t2Rule },
      { level: 3, make: t2Describe }, { level: 3, make: t2Generic },
    ],
    rival: {
      question: 'The graph of $y = sqrt(x)$ is dilated by a factor of 2 from the $y$-axis, then reflected in the $x$-axis. Find the rule of the image.',
      lines: ['Start with $y = sqrt(x)$.', 'Dilate by factor 2 from the $y$-axis: $y = sqrt(2x)$.', 'Reflect in the $x$-axis: $y = -sqrt(2x)$.', 'So the image is $y = -sqrt(2x)$.'],
      slipLine: 1, slip: 'dilation-reciprocal', options: ['dilation-reciprocal', 'reflection-axis', 'dilation-axis'],
      concession: 'You got me. A factor of 2 from the $y$-axis means $x/2$, not $2x$. I squashed the graph instead of stretching it, and the answer mark goes with it.',
      fixLine: 'Dilate by factor 2 from the $y$-axis: $y = sqrt(x/2)$, so the image is $y = -sqrt(x/2)$.',
    },
    teach: {
      prompt: 'Your classmate says: "A dilation by a factor of 2 from the $y$-axis means $y = f(2x)$, because you multiply by 2." Explain their slip in two or three sentences.',
      points: [
        { id: 'sideways', test: /(sideways|horizontal|wider|width|left.{0,10}right|x.?(value|coordinate)s?.{0,20}(double|multipl|times|2)|away from the y)/i, followUp: 'Hang on, which way does a dilation from the y-axis stretch the graph: up and down, or sideways?' },
        { id: 'divide', test: /(x ?\/ ?2|x over 2|divid|halv|half|1\/2|backwards|opposite|inverse|reciprocal)/i, followUp: 'So if not $2x$, what goes inside the bracket instead?' },
        { id: 'check', test: /(\(.{1,6},.{1,6}\)|point|check|squash|narrow)/i, followUp: 'How could I check it with one point?' },
      ],
      model: 'A dilation from the $y$-axis stretches the graph sideways, so every x-coordinate doubles: $(1, 1)$ goes to $(2, 1)$. To get the old y-value at the new x, the rule needs $f(x/2)$. $f(2x)$ does the opposite: it squashes the graph to half its width.',
      keyRule: 'Factor b from the y-axis: f(x/b), never f(bx). Factor a from the x-axis: a f(x).',
    },
    exam: [t2Exam1, t2Exam2],
  },
  {
    id: 'combining', record: 'transformations', number: 3, title: 'Combining transformations', minutes: 20,
    idea: 'Order matters; mapping notation (x, y) → (bx + h, ay + k) gives the image rule',
    canDo: 'Apply a sequence of transformations in order, and find the image rule from mapping notation.',
    skill: 'Sequences of transformations and mapping notation',
    traps: 'Applying steps in a different order from the one described; dropped brackets',
    cambridge: '3D, 3I', jacaranda: '3.3',
    warmups: [t1Mapping, t2Point],
    explore: {
      predict: { prompt: 'Dilate $y = x^2$ by a factor of 2 from the $y$-axis, then translate it 3 units right. Is that the same graph as translating 3 units right first, then dilating?', options: ['Yes, the same graph', 'No, a different graph'], correct: 1, reveal: 'Different. A dilation after the translation also doubles the translation, so translating first lands the graph 6 units right instead of 3.' },
      family: 'square', controls: ['shift'], target: { p: 2, q: 3, r: 1, s: 0 }, lab: 'order',
      notice: 'Translating $1.5$ first and then dilating by 2 lands on the same graph, because the dilation doubles the $1.5$ to 3. Order matters, and the question\'s order is the one that counts.',
    },
    learn: {
      keyIdea: 'Do the steps in the order given. Mapping notation (x, y) → (bx + h, ay + k) carries the whole sequence at once. To get the image rule, make the original x and y the subject, then substitute: y = a f((x − h)/b) + k.',
      rule: '(x, y) → (bx + h, ay + k) gives y = a f((x − h)/b) + k. Brackets around x − h, always.',
      example: {
        question: 'The graph of $y = x^2$ is dilated by a factor of 2 from the $y$-axis, reflected in the $x$-axis, then translated 3 units right. Find the rule of the image.',
        steps: [
          { step: 'Mapping: $(x, y) → (2x + 3, -y)$.', why: 'Dilation: x → 2x. Reflection: y → −y. Then the translation adds 3 to the x-coordinate.', deeper: 'Build the mapping one step at a time. After the dilation, a point (x, y) is at (2x, y). The reflection sends it to (2x, −y). The translation then adds 3 to whatever the x-coordinate is, giving (2x + 3, −y).' },
          { step: "Write $x' = 2x + 3$ and $y' = -y$.", why: 'Name the image coordinates with dashes.' },
          { step: "Rearrange: $x = (x' - 3)/2$ and $y = -y'$.", why: 'Make the original coordinates the subject.', deeper: 'The original point (x, y) is on y = x². If you can write x and y in terms of the image point, you can substitute them into that rule.' },
          { step: "Substitute into $y = x^2$: $-y' = ((x' - 3)/2)^2$.", why: 'The original point satisfies the original rule.' },
          { step: 'So $y = -((x - 3)/2)^2$.', why: 'Drop the dashes. Expanding is optional; the brackets are not.' },
        ],
      },
    },
    practice: [
      { level: 1, make: t3RuleFaded }, { level: 1, make: t3Mapping },
      { level: 2, make: t3FromMapping }, { level: 2, make: t3Point }, { level: 2, make: t3Order },
      { level: 3, make: t3Describe }, { level: 3, make: t3Generic },
    ],
    rival: {
      question: 'The graph of $y = x^2$ is dilated by a factor of 2 from the $y$-axis, followed by a translation of 3 units in the positive direction of the $x$-axis. Find the rule of the image.',
      lines: ['Start with $y = x^2$.', 'Translate 3 units right: $y = (x - 3)^2$.', 'Dilate by factor 2 from the $y$-axis: $y = (x/2 - 3)^2$.', 'So the image is $y = (x/2 - 3)^2$.'],
      slipLine: 1, slip: 'order', options: ['order', 'inside-sign', 'dilation-axis'],
      concession: 'Busted. I did the translation first, so the dilation doubled it: my graph sits 6 units right, not 3. Same steps, wrong order, and the answer mark goes.',
      fixLine: 'Dilate first: $y = (x/2)^2$. Then 3 right, replacing x with $x - 3$: $y = ((x - 3)/2)^2$.',
    },
    teach: {
      prompt: 'Explain to a classmate why the order of transformations matters. Use a dilation and a translation as your example.',
      points: [
        { id: 'different', test: /(different|not the same|changes?|matters|another graph|ends? up)/i, followUp: 'Wait, so do the two orders actually give different graphs?' },
        { id: 'scaled', test: /(stretch|scale|doubl|multipl|times|twice).{0,60}(translat|shift|move|distance|3|6)|(translat|shift|move).{0,60}(stretch|scale|doubl|multipl|twice)/i, followUp: 'Why would the dilation change how far the graph moved?' },
        { id: 'numbers', test: /\d/, followUp: 'Can you show me with actual numbers?' },
      ],
      model: 'If you translate first and then dilate, the dilation stretches the translation too: 3 units right becomes 6 after a dilation by 2 from the $y$-axis. Dilating first and then translating moves the graph exactly 3. Same two steps, different order, different graph, and the order in the question is the one that counts.',
      keyRule: 'Apply steps in the order given. (x, y) → (bx + h, ay + k) gives y = a f((x − h)/b) + k.',
    },
    exam: [t3Exam1, t3Exam2],
  },
  {
    id: 'backwards', record: 'transformations', number: 4, title: 'Reading a rule backwards', minutes: 20,
    idea: 'Factor inside first: f(3x − 6) = f(3(x − 2)); ranges of transformed functions',
    canDo: 'Identify a sequence of transformations from a rule, and find the range of a transformed function.',
    skill: 'From y = f(x) to y = A f(n(x − h)) + k, with domain and range',
    traps: 'Missing the factorisation, missing a vertical translation, wrong range endpoints or brackets',
    cambridge: '3E, 3F, 3H', jacaranda: '3.3',
    warmups: [t2Rule, t3Mapping],
    explore: {
      predict: { prompt: 'Is $y = (2x - 6)^2$ the graph of $y = (2x)^2$ translated 6 units right?', options: ['Yes, 6 units right', 'No, 3 units right', 'No, 6 units left', 'No, 3 units left'], correct: 1, reveal: '3 units right. Factorise: $(2x - 6)^2 = (2(x - 3))^2$. The turning point is where $2x - 6 = 0$, which is at $x = 3$.' },
      family: 'square', controls: ['inner', 'shift'], target: { p: 1 / 3, q: 2, r: 1, s: 0 }, lab: 'factor',
      notice: 'With 3 in front of x, you needed $c = 6$ to put the turning point at $x = 2$. The translation is $c/3$, not c: factorise before you read it.',
    },
    learn: {
      keyIdea: 'Factorise the inside first, so x stands alone in a bracket: f(3x − 6) = f(3(x − 2)). Then read the inside backwards (a dilation by 1/3 from the y-axis, a translation 2 right) and the outside forwards. For the range, send the parent\'s range through y → ay + k.',
      rule: 'Factorise inside first: f(n x − c) = f(n(x − c/n)). Range: apply y → ay + k to the parent\'s range.',
      example: {
        question: 'Describe a sequence of transformations that maps $y = sqrt(x)$ onto $y = -2sqrt(3x - 6) + 1$, and state the range.',
        steps: [
          { step: 'Factorise inside: $y = -2sqrt(3(x - 2)) + 1$.', why: 'Without factorising, you would translate by 6 instead of 2.', deeper: 'The translation is the number that sits with x alone. In 3x − 6, the 3 is attached to x, so take it out: 3(x − 2). Now the bracket says x − 2: 2 units right.' },
          { step: 'Inside: dilation by factor $1/3$ from the $y$-axis, then translation 2 units right.', why: 'Inside works backwards: multiplying x by 3 squashes by 1/3.' },
          { step: 'Outside: dilation by factor 2 from the $x$-axis, reflection in the $x$-axis, translation 1 unit up.', why: 'Outside works forwards.' },
          { step: 'One valid order: both dilations, the reflection, then both translations.', why: 'Dilate and reflect first, and the translations are exactly the numbers in the rule.' },
          { step: 'Range: $sqrt(3(x - 2)) ≥ 0$, so $-2sqrt(3(x - 2)) ≤ 0$, so $y ≤ 1$. The range is $(-inf, 1]$.', why: 'Square bracket at 1 because the graph reaches it.', deeper: 'Follow the parent range [0, ∞) through y → −2y + 1. The 0 becomes 1, and the minus flips everything below it. Horizontal changes never affect the range.' },
        ],
      },
    },
    practice: [
      { level: 1, make: t4DescribeFaded }, { level: 1, make: t4Translation },
      { level: 2, make: t4Range }, { level: 2, make: t4RangeRecip },
      { level: 3, make: t4DescribeNeg }, { level: 3, make: t4Mapping },
    ],
    rival: {
      question: 'Describe a sequence of transformations that maps $y = x^2$ onto $y = (2x - 4)^2 - 1$.',
      lines: ['Inside: $2x$ means a dilation by factor $1/2$ from the $y$-axis.', 'Inside: $-4$ means a translation of 4 units right.', 'Outside: $-1$ means a translation of 1 unit down.', 'So: dilate by $1/2$ from the $y$-axis, then 4 right, then 1 down.'],
      slipLine: 1, slip: 'factorise-inside', options: ['factorise-inside', 'dilation-reciprocal', 'inside-sign'],
      concession: "Okay, that's on me. $(2x - 4)^2 = (2(x - 2))^2$, so after the dilation the translation is 2 units right, not 4. Examiners see that one constantly.",
      fixLine: 'Factorise first: $(2(x - 2))^2 - 1$. Dilate by $1/2$ from the $y$-axis, then 2 units right, then 1 unit down.',
    },
    teach: {
      prompt: 'Explain why $y = (2x - 6)^2$ is only 3 units right of $y = (2x)^2$, not 6.',
      points: [
        { id: 'factorise', test: /(factor|take out|taking out|2 ?\( ?x ?- ?3 ?\)|common factor|pull out)/i, followUp: 'Is there a way to rewrite $2x - 6$ so the translation is easier to see?' },
        { id: 'read', test: /(x ?- ?3|3 units|three units|3 right|three right|by 3|by three)/i, followUp: 'Once it is factorised, how far does it move, and which way?' },
        { id: 'check', test: /(vertex|turning point|x ?= ?3|\(3, ?0\)|zero|= ?0)/i, followUp: 'How could you check that with the turning point?' },
      ],
      model: 'Factorise the inside first: $(2x - 6)^2 = (2(x - 3))^2$. The translation is the number with x on its own, so it is 3 units right. Check: the turning point is where $2x - 6 = 0$, which is $x = 3$.',
      keyRule: 'Factorise inside first: f(n x − c) = f(n(x − c/n)). Range: apply y → ay + k to the parent range.',
    },
    exam: [t4Exam1, t4Exam2],
  },
];

export const TRACK_BY_ID = Object.fromEntries(TRACKS.map((t) => [t.id, t])) as Record<TrackId, TrackContent>;
export const TRACK_IDS = TRACKS.map((t) => t.id);

/** Soundcheck: one or two questions per track, AI off, to place the student. */
export const SOUNDCHECK: Template[] = [t1Rule, t1Point, t2Rule, t3FromMapping, t4DescribeFaded, t4Range];

/** Checkpoint: exam-style, AI off, timed. */
export const CHECKPOINT: Template[] = [t1Exam1, t2Exam1, t3Exam1, t3Order, t4Exam1, t4Exam2];
export const CHECKPOINT_MINUTES = 15;
export const CHECKPOINT_PASS = 0.75;

/** Replay pools: harder practice plus exam-style questions, per track. */
export const REPLAY_POOL: Partial<Record<TrackId, Template[]>> = {
  translations: [t1Rule, t1Point, t1Range, t1Generic, t1Exam1],
  dilations: [t2Rule, t2Mapping, t2Generic, t2Exam1],
  combining: [t3FromMapping, t3Point, t3Generic, t3Exam1],
  backwards: [t4Range, t4DescribeNeg, t4Mapping, t4Exam1],
};

/** Every template, for content tests. */
export const ALL_TEMPLATES: Record<string, Template> = {
  preEval, preAsymptote, t1RuleEveryday, t1Rule, t1Point, t1Describe, t1Mapping, t1Range, t1Generic, t1Asymptotes, t1Exam1, t1Exam2,
  t2RuleFaded, t2Point, t2Mapping, t2Rule, t2Describe, t2Generic, t2Which, t2Exam1, t2Exam2,
  t3RuleFaded, t3Mapping, t3FromMapping, t3Point, t3Describe, t3Generic, t3Order, t3Exam1, t3Exam2,
  t4DescribeFaded, t4Translation, t4Range, t4RangeRecip, t4DescribeNeg, t4Mapping, t4Exam1, t4Exam2,
};

export { ratText, mapPoint };
