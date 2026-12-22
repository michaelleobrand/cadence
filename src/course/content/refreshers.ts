// Short questions on the earlier skills that the playable records lean on. When a mistake
// points back to one of these, Cadence can check it directly and practise it, instead of
// only naming it. Each one is written with the values a student meets again in the later
// question (f(g(x)) before the chain rule, exact values before a trig gradient).
import { type Node, equivalent, evaluate, parse, substitute } from '../engine/expr';
import { ratText, tex } from '../engine/build';
import type { SetValue } from '../engine/answers';
import { nz, rng, setTextFor } from './gen';
import { type Tag, questionMeta } from './meta';
import { derivQ, lin, sum } from './differentiation';
import type { Question, SlipId, Template, Wrong } from './types';
import { addWrong } from './wrongAnswers';

const id = (t: string, seed: number) => `${t}-${seed}`;
const meta = (skill: string, o: Omit<Tag, 'skill'>) => questionMeta({ skill, ...o });

/** Wrong rules, without any that happen to equal the answer. */
function wrongRules(target: Node, wrong: [SlipId, string][]): Wrong<{ node: Node }>[] {
  const out: Wrong<{ node: Node }>[] = [];
  for (const [slip, text] of wrong) {
    const node = parse(text);
    if (!equivalent(node, target)) addWrong(out, { slip, node }, (s) => equivalent(s.node, node));
  }
  return out;
}

function wrongNumbers(target: number, wrong: [SlipId, number][]): Wrong<{ value: number }>[] {
  const out: Wrong<{ value: number }>[] = [];
  for (const [slip, value] of wrong) if (Math.abs(value - target) > 1e-9) addWrong(out, { slip, value }, (s) => Math.abs(s.value - value) < 1e-9);
  return out;
}

// ---------------------------------------------------------------- composite functions

const OUTER = [
  { f: 'sqrt(x)', positive: true }, { f: 'e^x', positive: false }, { f: 'sin(x)', positive: false },
  { f: 'cos(x)', positive: false }, { f: 'ln(x)', positive: true }, { f: 'x^3', positive: false }, { f: 'x^5', positive: false },
] as const;

/** Text of f with every x replaced by (inside). */
const into = (f: string, inside: string) => tex(substitute(parse(f), 'x', { t: 'group', open: '(', close: ')', items: [parse(inside)] }));

const rComposite: Template = (seed) => {
  const r = rng(seed);
  const o = r.pick(OUTER);
  const g = sum([[r.int(2, 5), r.next() < 0.5 ? 'x^2' : 'x'], [o.positive ? r.int(1, 6) : nz(r, 6), '']]);
  const answer = into(o.f, g);
  const target = parse(answer);
  const slips = wrongRules(target, [['composite-order', into(g, o.f)]]);
  return {
    id: id('r-composite', seed), template: 'r-composite', track: 'chain-rule', exam: 1,
    prompt: `Let $f(x) = ${o.f}$ and $g(x) = ${g}$. Find $f(g(x))$.`,
    answer: { kind: 'rule', target, stages: [], slips, lhs: 'f(g(x))' },
    hints: ['Which function acts on x first, f or g?', `g acts first. Take $f(x) = ${o.f}$ and replace its x with $(${g})$.`],
    solution: [
      { step: `g is on the inside, so it acts first and gives $${g}$.`, why: 'Read $f(g(x))$ from the inside out.' },
      { step: `Put that into f: $f(g(x)) = ${answer}$.`, why: 'Every x in f is replaced by the whole of g(x).' },
    ],
    marks: 1, meta: meta('composite', { sub: 'Forming f(g(x))', d: 2, pre: [], min: 1 }),
    verify: { kind: 'composite', f: o.f, g, answer, slips: slips.map((s) => ({ slip: s.slip, expr: tex(s.node) })) },
  };
};

const rInner: Template = (seed) => {
  const r = rng(seed);
  const o = r.pick(OUTER);
  const g = sum([[r.int(2, 7), r.next() < 0.5 ? 'x^2' : 'x'], [r.int(1, 9), '']]);
  const whole = into(o.f, g);
  return {
    id: id('r-inner', seed), template: 'r-inner', track: 'chain-rule', exam: 1,
    prompt: `Write $y = ${whole}$ as $y = f(g(x))$, where $f(x) = ${o.f}$. What is $g(x)$?`,
    answer: { kind: 'rule', target: parse(g), stages: [], slips: [], lhs: 'g(x)' },
    hints: ['Imagine working out y for a value of x. What would you calculate first?', `$f(x) = ${o.f}$ is the last thing done. g is whatever it is done to.`],
    solution: [{ step: `The outside function is $${o.f}$, and it acts on $${g}$, so $g(x) = ${g}$.`, why: 'The inside function is what you would work out first.' }],
    marks: 1, meta: meta('composite', { sub: 'Finding the inside function', d: 1, pre: [], min: 1 }),
    verify: { kind: 'composite', f: o.f, g, answer: whole, slips: [] },
  };
};

// ---------------------------------------------------------------- indices, algebra, logarithms

const rIndex: Template = (seed) => {
  const r = rng(seed);
  const a = r.int(2, 6);
  const b = r.int(2, 5);
  const kind = r.pick(['product', 'quotient', 'root'] as const);
  const lhs = kind === 'product' ? `x^${a} × x^${b}` : kind === 'quotient' ? `x^${a}/x^${b + 4}` : `x^${a} × sqrt(x)`;
  const n = kind === 'product' ? a + b : kind === 'quotient' ? a - b - 4 : a + 0.5;
  const slips = wrongNumbers(n, [['index-multiply', kind === 'product' ? a * b : kind === 'quotient' ? a / (b + 4) : a / 2], ...(kind === 'quotient' ? [['power-up', -n] as [SlipId, number]] : [])]);
  return {
    id: id('r-index', seed), template: 'r-index', track: 'derivative-toolkit', exam: 1,
    prompt: `Write $${lhs}$ in the form $x^n$. What is n?`,
    answer: { kind: 'number', target: n, slips, exact: ratText(n) },
    hints: ['What happens to the indices when you multiply or divide powers of the same base?', kind === 'root' ? '$sqrt(x) = x^(1/2)$. Now add the indices.' : kind === 'product' ? 'Multiplying adds the indices.' : 'Dividing subtracts the indices, top minus bottom.'],
    solution: [{ step: `$${lhs} = x^(${ratText(n)})$, so $n = ${ratText(n)}$.`, why: kind === 'quotient' ? 'Dividing subtracts the indices.' : 'Multiplying adds the indices.' }],
    marks: 1, meta: meta('index-laws', { sub: 'Combining powers', d: 1, pre: [], min: 1 }),
    verify: { kind: 'identity', lhs: lhs.replace('×', '*'), rhs: `x^(${ratText(n)})` },
  };
};

const rSquare: Template = (seed) => {
  const r = rng(seed);
  const a = r.pick([1, 1, 2, 3]);
  const b = nz(r, 7);
  const c = 2 * a * b;
  const squareTerm = a === 1 ? 'x^2' : `${a * a}x^2`;
  return {
    id: id('r-square', seed), template: 'r-square', track: 'combining', exam: 1,
    prompt: `$(${lin(a, b)})^2 = ${squareTerm} + bx + ${b * b}$. What is b?`,
    answer: { kind: 'number', target: c, slips: wrongNumbers(c, [['square-binomial', 0], ['square-binomial', a * b]]), exact: String(c) },
    hints: ['Write the square as two brackets multiplied together.', `The x term comes from two products: $${a === 1 ? '' : a}x$ with $${b}$, twice.`],
    solution: [{ step: `$2 × ${a} × (${b}) = ${c}$, so $b = ${c}$.`, why: '$(p + q)^2 = p^2 + 2pq + q^2$: the cross term appears twice.' }],
    marks: 1, meta: meta('algebra-basics', { sub: 'Perfect squares', d: 1, pre: [], min: 1 }),
    verify: { kind: 'identity', lhs: `(${lin(a, b)})^2`, rhs: `${squareTerm} + (${c})x + ${b * b}` },
  };
};

const rCommonFactor: Template = (seed) => {
  const r = rng(seed);
  const a = r.int(2, 4);
  const b = nz(r, 5);
  const k = r.int(2, 4);
  const inner = lin(a, b);
  const coeff = a + k * a;
  return {
    id: id('r-factor', seed), template: 'r-factor', track: 'product-quotient', exam: 1,
    prompt: `$(${inner})^${k} + ${k * a}x(${inner})^${k - 1} = (${inner})^${k - 1}(ax ${b > 0 ? '+' : '-'} ${Math.abs(b)})$. What is a?`.replaceAll(')^1', ')'),
    answer: { kind: 'number', target: coeff, slips: [], exact: String(coeff) },
    hints: [`What is left of each term when you take out $(${inner})^${k - 1}$?`.replaceAll(')^1', ')'), `The first term leaves $${inner}$ and the second leaves $${k * a}x$. Add them.`],
    solution: [
      { step: `Take out $(${inner})^${k - 1}$: what is left is $(${inner}) + ${k * a}x$.`.replaceAll(')^1', ')'), why: 'The lower power is the common factor.' },
      { step: `That is $${lin(coeff, b)}$, so $a = ${coeff}$.`, why: 'This is how a product-rule answer is simplified.' },
    ],
    marks: 1, meta: meta('algebra-basics', { sub: 'Taking out a bracket', d: 2, pre: [], min: 2 }),
    verify: { kind: 'identity', lhs: `(${inner})^${k} + ${k * a}x(${inner})^${k - 1}`, rhs: `(${inner})^${k - 1}(${lin(coeff, b)})` },
  };
};

const rLogLaw: Template = (seed) => {
  const r = rng(seed);
  const a = r.int(2, 5);
  const c = r.int(1, 3);
  const b = r.int(2, 6);
  const front = c === 1 ? '' : String(c);
  const k = a ** c * b;
  return {
    id: id('r-log', seed), template: 'r-log', track: 'derivative-toolkit', exam: 1,
    prompt: `Write $${front}ln(${a}) + ln(${b})$ in the form $ln(k)$. What is k?`,
    answer: { kind: 'number', target: k, slips: wrongNumbers(k, [['log-add', a ** c + b], ['log-add', c * a + b], ['log-add', c * a * b]]), exact: String(k) },
    hints: ['Adding logarithms does what to the numbers inside?', c === 1 ? '$ln(a) + ln(b) = ln(ab)$.' : `First move the ${c} inside as a power: $${c}ln(${a}) = ln(${a}^${c})$.`],
    solution: [
      ...(c === 1 ? [] : [{ step: `$${c}ln(${a}) = ln(${a}^${c}) = ln(${a ** c})$.`, why: 'A number in front of a logarithm becomes a power inside it.' }]),
      { step: `$ln(${a ** c}) + ln(${b}) = ln(${a ** c} × ${b}) = ln(${k})$.`, why: 'Adding logarithms multiplies what is inside.' },
    ],
    marks: 1, meta: meta('index-log-laws', { sub: 'Combining logarithms', d: 2, pre: [], min: 1 }),
    verify: { kind: 'identity', lhs: `${front}ln(${a}) + ln(${b})`, rhs: `ln(${k})` },
  };
};

const rExpEquation: Template = (seed) => {
  const r = rng(seed);
  const k = r.int(2, 5);
  const a = r.pick([3, 5, 6, 7, 10, 11, 12, 13]);
  const c = r.pick([1, 1, 2, 3]);
  const value = `ln(${a})/${k}`;
  const front = c === 1 ? '' : String(c);
  const target = Math.log(a) / k;
  return {
    id: id('r-exp-eq', seed), template: 'r-exp-eq', track: 'derivative-toolkit', exam: 1,
    prompt: `Solve $${front}e^(${k}x) = ${a * c}$ for x. Give the exact answer.`,
    answer: { kind: 'number', target, slips: wrongNumbers(target, [['log-divide', Math.log(a / k)], ...(c === 1 ? [] : [['log-divide', Math.log(a * c) / k] as [SlipId, number]])]), exact: value },
    hints: [c === 1 ? 'Which function undoes $e^x$?' : `Get $e^(${k}x)$ on its own first.`, `Take $ln$ of both sides: $${k}x = ln(${a})$.`],
    solution: [
      ...(c === 1 ? [] : [{ step: `$e^(${k}x) = ${a}$.`, why: `Divide both sides by ${c}.` }]),
      { step: `$${k}x = ln(${a})$, so $x = ${value}$.`, why: 'The logarithm undoes the exponential. Divide the whole logarithm.' },
    ],
    marks: 1, meta: meta('exponential-equations', { sub: 'Solving e^(kx) = a', d: 2, pre: [], min: 1 }),
    verify: { kind: 'number-equation', zero: `${front}e^(${k}x) - ${a * c}`, value },
  };
};

// ---------------------------------------------------------------- exact values

/** Reference angle: its denominator and sin, cos, tan as [rational, surd]. */
const SPECIAL = [
  { d: 6, sin: [1 / 2, 1], cos: [1 / 2, 3], tan: [1 / 3, 3] },
  { d: 4, sin: [1 / 2, 2], cos: [1 / 2, 2], tan: [1, 1] },
  { d: 3, sin: [1 / 2, 3], cos: [1 / 2, 1], tan: [1, 3] },
] as const;
const surdText = (sign: number, [q, s]: readonly [number, number]) => sum([[sign * q, s === 1 ? '' : `sqrt(${s})`]]);
const surdValue = (sign: number, [q, s]: readonly [number, number]) => sign * q * Math.sqrt(s);

const rExact: Template = (seed) => {
  const r = rng(seed);
  const sp = r.pick(SPECIAL);
  const quadrant = r.int(1, 4);
  const fn = r.pick(['sin', 'cos', 'tan'] as const);
  const n = quadrant === 1 ? 1 : quadrant === 2 ? sp.d - 1 : quadrant === 3 ? sp.d + 1 : 2 * sp.d - 1;
  const angle = `${n === 1 ? '' : n}pi/${sp.d}`;
  const sign = { sin: [1, 1, -1, -1], cos: [1, -1, -1, 1], tan: [1, -1, 1, -1] }[fn][quadrant - 1];
  const value = surdText(sign, sp[fn]);
  const target = surdValue(sign, sp[fn]);
  const swapped = fn === 'tan' ? target : surdValue(sign, fn === 'sin' ? sp.cos : sp.sin);
  return {
    id: id('r-exact', seed), template: 'r-exact', track: 'derivative-toolkit', exam: 1,
    prompt: `Find the exact value of $${fn}(${angle})$.`,
    answer: { kind: 'number', target, slips: wrongNumbers(target, [['exact-sign', -target], ['exact-swap', swapped]]), exact: value },
    hints: [`Which quadrant is $${angle}$ in, and is ${fn === 'sin' ? 'sine' : fn === 'cos' ? 'cosine' : 'tangent'} positive or negative there?`, `The reference angle is $pi/${sp.d}$, and $${fn}(pi/${sp.d}) = ${surdText(1, sp[fn])}$.`],
    solution: [
      { step: `$${angle}$ is in quadrant ${quadrant}, with reference angle $pi/${sp.d}$.`, why: 'Measure back to the nearest part of the x-axis.' },
      { step: `$${fn}(${angle}) = ${value}$.`, why: sign > 0 ? 'The size comes from the special triangle, and the sign is positive here.' : 'The size comes from the special triangle, and the sign is negative here.' },
    ],
    marks: 1, meta: meta('exact-values', { sub: 'Exact values in any quadrant', obj: 1, d: quadrant === 1 ? 1 : 2, pre: [], min: 1 }),
    verify: { kind: 'identity', lhs: `${fn}(${angle})`, rhs: value },
  };
};

// ---------------------------------------------------------------- lines, functions, domains

const rLine: Template = (seed) => {
  const r = rng(seed);
  const [h, k, m] = [nz(r, 5), nz(r, 6), nz(r, 4)];
  const at = (x: number, y: number) => sum([[m, 'x'], [y - m * x, '']]);
  const answer = at(h, k);
  const target = parse(answer);
  const slips = wrongRules(target, [['line-point-sign', at(-h, k)], ['line-point-sign', at(h, -k)], ['line-point-sign', at(-h, -k)]]);
  return {
    id: id('r-line', seed), template: 'r-line', track: 'tangents-normals', exam: 1,
    prompt: `Find the equation of the line through $(${h}, ${k})$ with gradient $${m}$.`,
    answer: { kind: 'rule', target, stages: [], slips, lhs: 'y' },
    hints: ['Use $y - k = m(x - h)$ with the point $(h, k)$.', `Here $h = ${h}$, $k = ${k}$ and $m = ${m}$. Watch the signs as you put them in.`],
    solution: [
      { step: `$y - (${k}) = ${m}(x - (${h}))$.`, why: 'The gradient from the given point to any other point on the line is m.' },
      { step: `So $y = ${answer}$.`, why: `Check: at $x = ${h}$ this gives $y = ${k}$.` },
    ],
    marks: 1, meta: meta('coordinate-geometry', { sub: 'Line from a point and a gradient', d: 2, pre: [], min: 1 }),
    verify: { kind: 'line-through', point: [String(h), String(k)], gradient: String(m), answer, slips: slips.map((s) => ({ slip: s.slip, expr: tex(s.node) })) },
  };
};

const rDomain: Template = (seed) => {
  const r = rng(seed);
  const root = r.next() < 0.5;
  const a = r.pick([1, 1, -1, 2, -2, 3]);
  const h = nz(r, 5);
  const inside = lin(a, -a * h);
  const rule = root ? `sqrt(${inside})` : `ln(${inside})`;
  const half = (end: number, right: boolean, closed: boolean): SetValue =>
    right ? { kind: 'interval', lo: end, hi: Infinity, loClosed: closed, hiClosed: false } : { kind: 'interval', lo: -Infinity, hi: end, loClosed: false, hiClosed: closed };
  const target = half(h, a > 0, root);
  return {
    id: id('r-domain', seed), template: 'r-domain', track: 'translations', exam: 1,
    prompt: `State the maximal domain of $y = ${rule}$.`,
    answer: {
      kind: 'range', target,
      slips: [{ slip: 'domain-sign', set: half(h, a < 0, root) }, { slip: 'domain-sign', set: half(-h, a > 0, root) }, { slip: 'interval-brackets', set: half(h, a > 0, !root) }],
    },
    hints: [root ? 'What must be true of the number inside a square root?' : 'What must be true of the number inside a logarithm?', `Solve $${inside} ${root ? '≥' : '>'} 0$.${a < 0 ? ' Dividing by a negative turns the inequality around.' : ''}`],
    solution: [
      { step: `Need $${inside} ${root ? '≥' : '>'} 0$, so $x ${a > 0 ? (root ? '≥' : '>') : root ? '≤' : '<'} ${h}$.`, why: root ? 'You can take the square root of zero, but not of a negative.' : 'A logarithm only exists for positive numbers, not zero.' },
      { step: `The maximal domain is $${setTextFor(target)}$.`, why: root ? 'The endpoint is included, so its bracket is square.' : 'The endpoint is not included, so its bracket is round.' },
    ],
    marks: 1, meta: meta('domain-range', { sub: 'Maximal domain', d: 2, pre: [], min: 1 }),
    verify: { kind: 'domain', rule, set: setTextFor(target) },
  };
};

const PARENTS: { rule: string; domain: SetValue; range: SetValue }[] = [
  { rule: 'sqrt(x)', domain: { kind: 'interval', lo: 0, hi: Infinity, loClosed: true, hiClosed: false }, range: { kind: 'interval', lo: 0, hi: Infinity, loClosed: true, hiClosed: false } },
  { rule: '1/x', domain: { kind: 'realsExcept', points: [0] }, range: { kind: 'realsExcept', points: [0] } },
  { rule: '1/x^2', domain: { kind: 'realsExcept', points: [0] }, range: { kind: 'interval', lo: 0, hi: Infinity, loClosed: false, hiClosed: false } },
  { rule: 'x^2', domain: { kind: 'reals' }, range: { kind: 'interval', lo: 0, hi: Infinity, loClosed: true, hiClosed: false } },
];
const rParent: Template = (seed) => {
  const r = rng(seed);
  const p = r.pick(PARENTS);
  const which = r.pick(['maximal domain', 'range'] as const);
  const target = which === 'range' ? p.range : p.domain;
  const slips: Wrong<{ set: SetValue }>[] = target.kind === 'interval' ? [{ slip: 'interval-brackets', set: { ...target, loClosed: !target.loClosed } }] : [];
  return {
    id: id('r-parent', seed), template: 'r-parent', track: 'translations', exam: 1,
    prompt: `State the ${which} of $y = ${p.rule}$.`,
    answer: { kind: 'range', target, slips },
    hints: ['Sketch the graph.', which === 'range' ? 'Which y-values does the graph reach? Does it ever reach 0?' : 'Which x-values can you put in?'],
    solution: [{ step: `The ${which} of $y = ${p.rule}$ is $${setTextFor(target)}$.`, why: which === 'range' ? 'Read the y-values the graph reaches.' : 'Leave out any x that divides by zero or takes the root of a negative.' }],
    marks: 1, meta: meta('power-functions', { sub: 'Domain and range of the basic graphs', obj: 1, d: 1, pre: [], min: 1 }),
    verify: { kind: which === 'range' ? 'range' : 'domain', rule: p.rule, set: setTextFor(target) },
  };
};

const rPolynomial: Template = (seed) => {
  const r = rng(seed);
  const n = r.pick([3, 4]);
  const [a, b, c, d] = [nz(r, 5), nz(r, 5), nz(r, 7), nz(r, 9)];
  const f = sum([[a, `x^${n}`], [b, 'x^2'], [c, 'x'], [d, '']]);
  const answer = sum([[a * n, `x^${n - 1}`], [2 * b, 'x'], [c, '']]);
  const q = derivQ({
    id: id('r-poly', seed), template: 'r-poly', track: 'derivative-toolkit', f, answer, bugs: ['power-up', 'power-coefficient'],
    hints: ['Take one term at a time: bring the index down as a multiplier, then lower it by one.', `$${sum([[a, `x^${n}`]])}$ becomes $${sum([[a * n, `x^${n - 1}`]])}$. What happens to the constant?`],
    solution: [{ step: `$f'(x) = ${answer}$.`, why: 'Each power rule term separately. The constant only moves the graph up or down, so it goes.' }],
    meta: meta('polynomial-derivatives', { sub: 'Differentiating a polynomial', d: 1, pre: [], min: 1 }),
  });
  const a0 = q.answer as Extract<Question['answer'], { kind: 'rule' }>;
  const kept = parse(sum([[a * n, `x^${n - 1}`], [2 * b, 'x'], [c + d, '']]));
  addWrong(a0.slips, { slip: 'constant-kept', node: kept }, (s) => equivalent(s.node, kept));
  return { ...q, verify: { kind: 'derivative', f, answer, slips: a0.slips.map((s) => ({ slip: s.slip, expr: tex(s.node) })) } };
};

export const ALL_TEMPLATES: Record<string, Template> = {
  rComposite, rInner, rIndex, rSquare, rCommonFactor, rLogLaw, rExpEquation, rExact, rLine, rDomain, rParent, rPolynomial,
};

// Generation-time check: every exact answer agrees with its decimal value.
export const exactAgrees = (q: Question) => q.answer.kind !== 'number' || !q.answer.exact || Math.abs(evaluate(parse(q.answer.exact)) - q.answer.target) < 1e-9;
