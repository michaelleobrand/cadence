// Record 6: Differentiation (Cambridge Ch 9, Jacaranda Topic 5). The pilot for the
// course-wide standard: four tracks with the same seven beats as Transformations, and
// every question built by a template whose answer is checked against the engine's own
// differentiator when it is generated. Wrong answers come from the same differentiator
// run with one rule misapplied, so each slip is named exactly. Every question also
// carries curriculum metadata and claims that scripts/verify_questions.py re-checks
// independently with SymPy.
import { type Node, equivalent, evaluate, parse } from '../engine/expr';
import { type Bug, buggyDerivatives, derivative } from '../engine/calculus';
import { X, add, mul, num, paren, ratText, sub, tex } from '../engine/build';
import { type Rng, rng, shuffled, choiceQuestion } from './gen';
import { SKILL_BY_ID } from './curriculum';
import type { DifferentiationTrackId, Question, QuestionMeta, SlipId, Template, TrackContent, WorkedStep, Wrong } from './types';
import { type Tag, questionMeta } from './meta';
import { addWrong } from './wrongAnswers';

const id = (t: string, seed: number) => `${t}-${seed}`;

// ================================================================ writing maths as course text

/** One term: a coefficient times a body, written the way a student would ("3x^2", "-e^(2x)", "x^3/2", "4/x^2"). */

/** p/q in lowest terms, as course text: "3/4", "-2", "1". */
function frac(p: number, q: number): string {
  const g = (a: number, b: number): number => (b === 0 ? Math.abs(a) : g(b, a % b));
  const d = g(p, q) * Math.sign(q);
  const [n, m] = [p / d, q / d];
  return m === 1 ? String(n) : `${n}/${m}`;
}

function term(c: number, body: string): string {
  if (body === '') return ratText(c);
  const f = ratText(Math.abs(c));
  const sign = c < 0 ? '-' : '';
  if (body.startsWith('1/')) {
    const den = body.slice(2);
    const [p, q] = f.includes('/') ? f.split('/') : [f, '1'];
    return q === '1' ? `${sign}${p}/${den}` : `${sign}${p}/(${q}${den})`;
  }
  if (f === '1') return `${sign}${body}`;
  if (f.includes('/')) {
    const [p, q] = f.split('/');
    return `${sign}${p === '1' ? '' : p}${body}/${q}`;
  }
  return `${sign}${f}${body}`;
}

/** A sum of terms with tidy signs: "3x^2 - 2e^(2x) + 1". Zero terms are left out. */
export function sum(terms: [number, string][]): string {
  let out = '';
  for (const [c, body] of terms) {
    if (Math.abs(c) < 1e-12) continue;
    const t = term(c, body);
    if (!out) out = t;
    else out += t.startsWith('-') ? ` - ${t.slice(1)}` : ` + ${t}`;
  }
  return out || '0';
}

/** x^n written plainly: "x", "x^3", "x^(-2)", "x^(1/2)". */
const xp = (n: number) => (n === 1 ? 'x' : n === 0 ? '' : Number.isInteger(n) && n > 0 ? `x^${n}` : `x^(${ratText(n)})`);
/** kx inside a function: "x", "3x", "-2x". */
const kx = (k: number) => (k === 1 ? 'x' : k === -1 ? '-x' : `${ratText(k)}x`);
/** ax + b, tidy. */
export const lin = (a: number, b: number) => sum([[a, 'x'], [b, '']]);

// Exact values in the first rotation, as rational × √surd, for evaluating trig derivatives without a calculator.
type Exact = [number, number];
const EXACT: { angle: string; half?: string; value: number; sin: Exact; cos: Exact }[] = [
  { angle: 'pi/6', half: 'pi/12', value: Math.PI / 6, sin: [1 / 2, 1], cos: [1 / 2, 3] },
  { angle: 'pi/4', half: 'pi/8', value: Math.PI / 4, sin: [1 / 2, 2], cos: [1 / 2, 2] },
  { angle: 'pi/3', half: 'pi/6', value: Math.PI / 3, sin: [1 / 2, 3], cos: [1 / 2, 1] },
  { angle: 'pi/2', half: 'pi/4', value: Math.PI / 2, sin: [1, 1], cos: [0, 1] },
  { angle: '2pi/3', value: (2 * Math.PI) / 3, sin: [1 / 2, 3], cos: [-1 / 2, 1] },
  { angle: 'pi', value: Math.PI, sin: [0, 1], cos: [-1, 1] },
];
/** c × an exact value, as tidy course text: "-3sqrt(3)/2", "1/2", "0". */
const exactText = (c: number, [q, surd]: Exact) => term(c * q, surd === 1 ? '' : `sqrt(${surd})`);
const exactValue = (c: number, [q, surd]: Exact) => c * q * Math.sqrt(surd);

/** A number as an expression node (no exponent notation, so tiny rounding never breaks parsing). */
const numNode = (v: number): Node => num(Math.abs(v) < 1e-12 ? 0 : v);
/** y = y0 + g(x − a), as a tree. */
const lineNode = (g: number, a: number, y0: number): Node => add(numNode(y0), mul(numNode(g), paren(sub(X, numNode(a))), false));
/** "x - 2", "x + 3", "x" for the line through x = a. */
const xMinusText = (aText: string, a: number) => (Math.abs(a) < 1e-12 ? 'x' : aText.startsWith('-') ? `x + ${aText.slice(1)}` : `x - ${aText}`);
/** (base)^k, leaving out a power of 1. */
/** A number written after a multiplication sign. A negative one needs brackets: 5 × (-3), never 5 × -3. */
const timesText = (v: number) => (v < 0 ? `(${ratText(v)})` : ratText(v));

const powText = (base: string, k: number) => (k === 1 ? `(${base})` : `(${base})^${k}`);

// ================================================================ metadata

const meta = (skill: string, o: Omit<Tag, 'skill'>): QuestionMeta => questionMeta({ skill, ...o });

// ================================================================ builders

interface Base {
  id: string;
  template: string;
  track: DifferentiationTrackId;
  hints: [string, string];
  solution: WorkedStep[];
  meta: QuestionMeta;
  exam?: 1 | 2;
  marks?: number;
  marking?: string[];
}

/** "Find f′(x)": the answer must equal the engine's derivative of f, or generation fails loudly. */
export function derivQ(o: Base & { f: string; answer: string; prompt?: string; bugs?: Bug[]; rewrite?: string }): Question {
  const f = parse(o.f);
  const target = parse(o.answer);
  if (!equivalent(target, derivative(f))) throw new Error(`${o.template}: ${o.answer} is not the derivative of ${o.f}`);
  const slips: Wrong<{ node: Node }>[] = [];
  for (const b of buggyDerivatives(f, o.bugs)) {
    if (equivalent(b.node, target) || equivalent(b.node, f)) continue;
    addWrong(slips, { slip: b.slip, node: b.node }, (s) => equivalent(s.node, b.node));
  }
  // Rewriting f in index form first is a correct line of working, not a wrong answer.
  const stages = o.rewrite && !equivalent(f, target) ? [{ node: f, note: 'rewriting f(x) first', lhs: 'f(x)' }] : [];
  const marks = o.marks ?? 1;
  return {
    id: o.id, template: o.template, track: o.track, exam: o.exam ?? 1,
    prompt: o.prompt ?? `Find $f'(x)$ where $f(x) = ${o.f}$.`,
    answer: { kind: 'rule', target, stages, slips, lhs: "f'(x)" },
    hints: o.hints, solution: o.solution, marks, marking: o.marking ?? (marks === 2 ? ['Method: correct use of the derivative rules', 'Answer: a correct derivative'] : undefined),
    meta: o.meta,
    verify: { kind: 'derivative', f: o.f, answer: o.answer, slips: slips.map((s) => ({ slip: s.slip, expr: tex(s.node) })) },
  };
}

/** "Find f′(a)" exactly. The value is checked against the derivative at generation time. */
function slopeQ(o: Base & { f: string; a: string; value: string; prompt: string; bugs?: Bug[] }): Question {
  const f = parse(o.f);
  const a = evaluate(parse(o.a));
  const target = evaluate(parse(o.value));
  const truth = evaluate(derivative(f), { x: a });
  if (!(Math.abs(truth - target) < 1e-9)) throw new Error(`${o.template}: f'(${o.a}) is ${truth}, not ${o.value}`);
  const slips: Wrong<{ value: number }>[] = [];
  for (const b of buggyDerivatives(f, o.bugs)) {
    const raw = evaluate(b.node, { x: a });
    const v = Math.abs(raw) < 1e-12 ? 0 : raw;
    if (!Number.isFinite(v) || Math.abs(v - target) < 1e-9) continue;
    addWrong(slips, { slip: b.slip, value: v }, (s) => Math.abs(s.value - v) < 1e-9);
  }
  const marks = o.marks ?? 1;
  return {
    id: o.id, template: o.template, track: o.track, exam: o.exam ?? 1,
    prompt: o.prompt,
    answer: { kind: 'number', target, slips, exact: o.value },
    hints: o.hints, solution: o.solution, marks, marking: o.marking,
    meta: o.meta,
    verify: { kind: 'derivative-at', f: o.f, a: o.a, value: o.value, slips: slips.map((s) => ({ slip: s.slip, value: String(s.value) })) },
  };
}

/** "Find x where the gradient is m" (one solution in the stated domain). */
function solveQ(o: Base & { f: string; m: string; x: string; prompt: string; slips?: { slip: SlipId; value: number }[]; domain?: [string, string] }): Question {
  const f = parse(o.f);
  const x = evaluate(parse(o.x));
  const m = evaluate(parse(o.m));
  const slope = evaluate(derivative(f), { x });
  if (!(Math.abs(slope - m) < 1e-9)) throw new Error(`${o.template}: f'(${o.x}) = ${slope}, not ${o.m}`);
  const slips = (o.slips ?? []).filter((s) => Number.isFinite(s.value) && Math.abs(s.value - x) > 1e-9);
  return {
    id: o.id, template: o.template, track: o.track, exam: o.exam ?? 1,
    prompt: o.prompt,
    answer: { kind: 'number', target: x, slips, exact: o.x },
    hints: o.hints, solution: o.solution, marks: o.marks ?? 1, marking: o.marking,
    meta: o.meta,
    verify: { kind: 'gradient-points', f: o.f, m: o.m, xs: [o.x], domain: o.domain },
  };
}

/** Tangent or normal at x = a, answered as y = mx + c (any equivalent line, including point-gradient form). */
function lineQ(o: Base & { f: string; a: number; aText?: string; line: 'tangent' | 'normal'; prompt: string; bugs?: Bug[]; answer?: string }): Question {
  const f = parse(o.f);
  const fp = derivative(f);
  const a = o.a;
  const y0 = evaluate(f, { x: a });
  const m = evaluate(fp, { x: a });
  if (!Number.isFinite(y0) || !Number.isFinite(m)) throw new Error(`${o.template}: undefined at x = ${a}`);
  if (o.line === 'normal' && Math.abs(m) < 1e-12) throw new Error(`${o.template}: horizontal tangent, vertical normal`);
  const grad = o.line === 'tangent' ? m : -1 / m;
  const answer = o.answer ?? sum([[grad, 'x'], [y0 - grad * a, '']]);
  const target = parse(answer);
  const lineThrough = (g: number, yv = y0) => lineNode(g, a, yv);
  if (!equivalent(target, lineThrough(grad))) throw new Error(`${o.template}: line text is wrong`);
  const cands: { slip: SlipId; node: Node }[] = [];
  // Wrong derivative carried into the line.
  for (const b of buggyDerivatives(f, o.bugs)) {
    const mb = evaluate(b.node, { x: a });
    if (Number.isFinite(mb) && Math.abs(mb - m) > 1e-9 && (o.line === 'tangent' || Math.abs(mb) > 1e-9)) cands.push({ slip: b.slip, node: lineThrough(o.line === 'tangent' ? mb : -1 / mb) });
  }
  // Line mistakes.
  cands.push({ slip: 'tangent-gradient-function', node: add(numNode(y0), mul(paren(fp), paren(sub(X, numNode(a))), false)) });
  if (Math.abs(m - y0) > 1e-9) cands.push({ slip: 'tangent-point', node: lineThrough(grad, m) });
  if (o.line === 'normal') {
    cands.push({ slip: 'tangent-for-normal', node: lineThrough(m) });
    cands.push({ slip: 'normal-perpendicular', node: lineThrough(-m) });
    cands.push({ slip: 'normal-reciprocal', node: lineThrough(1 / m) });
  }
  const slips: Wrong<{ node: Node }>[] = [];
  for (const c of cands) if (!equivalent(c.node, target)) addWrong(slips, c, (s) => equivalent(s.node, c.node));
  const marks = o.marks ?? 1;
  return {
    id: o.id, template: o.template, track: o.track, exam: o.exam ?? 1,
    prompt: o.prompt,
    answer: { kind: 'rule', target, stages: [], slips, lhs: 'y' },
    hints: o.hints, solution: o.solution, marks,
    marking: o.marking ?? (marks === 2 ? ['Method: the gradient at the point', 'Answer: the equation of the line'] : undefined),
    meta: o.meta,
    verify: { kind: 'line', f: o.f, a: o.aText ?? String(a), line: o.line, answer, slips: slips.map((s) => ({ slip: s.slip, expr: tex(s.node) })) },
  };
}

const pickN = <T,>(r: Rng, xs: readonly T[], n: number): T[] => shuffled(r, [...xs]).slice(0, n);

// ================================================================ track 1: derivatives of the standard functions

const D1: DifferentiationTrackId = 'derivative-toolkit';

const preIndex: Template = (seed) => {
  const r = rng(seed);
  const a = r.int(2, 9);
  const n = r.int(2, 4);
  const root = r.next() < 0.5;
  const prompt = root ? `Write $${a}/sqrt(x)$ in the form $${a}x^n$. What is n?` : `Write $${a}/x^${n}$ in the form $${a}x^k$. What is k?`;
  const target = root ? -0.5 : -n;
  return {
    id: id('d1-pre-index', seed), template: 'd1-pre-index', track: D1, exam: 1, prompt,
    answer: { kind: 'number', target, slips: [{ slip: 'power-up', value: -target }], exact: ratText(target) },
    hints: ['Dividing by a power is the same as multiplying by the negative power.', root ? '$sqrt(x) = x^(1/2)$, so dividing by it gives a negative index.' : `$1/x^${n} = x^(-${n})$.`],
    solution: [{ step: root ? `$${a}/sqrt(x) = ${a}x^(-1/2)$, so $n = -1/2$.` : `$${a}/x^${n} = ${a}x^(-${n})$, so $k = -${n}$.`, why: 'Index laws: $1/x^m = x^(-m)$ and $sqrt(x) = x^(1/2)$.' }],
    marks: 1,
    meta: meta('index-laws', { sub: 'Index form before differentiating', d: 1, pre: [], min: 1 }),
    verify: { kind: 'identity', lhs: root ? `${a}/sqrt(x)` : `${a}/x^${n}`, rhs: `${a}x^(${ratText(target)})` },
  };
};

const preExact: Template = (seed) => {
  const r = rng(seed);
  const e = r.pick(EXACT.slice(0, 5));
  const fn = r.pick(['sin', 'cos'] as const);
  const v = fn === 'sin' ? e.sin : e.cos;
  const value = exactText(1, v);
  return {
    id: id('d1-pre-exact', seed), template: 'd1-pre-exact', track: D1, exam: 1,
    prompt: `Find the exact value of $${fn}(${e.angle})$.`,
    answer: { kind: 'number', target: exactValue(1, v), slips: [], exact: value },
    hints: ['Picture the unit circle, or the special triangles.', 'Cosine is the x-coordinate on the unit circle; sine is the y-coordinate.'],
    solution: [{ step: `$${fn}(${e.angle}) = ${value}$.`, why: 'An exact value from the unit circle.' }],
    marks: 1,
    meta: meta('exact-values', { sub: 'Exact values', d: 1, pre: [], min: 1 }),
    verify: { kind: 'identity', lhs: `${fn}(${e.angle})`, rhs: value },
  };
};

const d1Power: Template = (seed) => {
  const r = rng(seed);
  const a = r.sign() * r.int(2, 6);
  const n = r.pick([2, 3, 4, 5, 6, -1, -2, -3]);
  const fText = n > 0 ? term(a, xp(n)) : term(a, `1/${n === -1 ? 'x' : `x^${-n}`}`);
  const ans = n - 1 > 0 ? term(a * n, xp(n - 1)) : term(a * n, `1/x^${1 - n}`);
  return derivQ({
    id: id('d1-power', seed), template: 'd1-power', track: D1, f: fText, answer: ans, rewrite: n < 0 ? 'yes' : undefined,
    hints: [n < 0 ? 'Write it as a power of x first: dividing by $x^m$ is multiplying by $x^(-m)$.' : 'Bring the power down in front, then lower the power by one.', `$d/dx(x^n) = n x^(n - 1)$, with $n = ${n}$. The coefficient ${a} just multiplies.`],
    solution: [
      ...(n < 0 ? [{ step: `$f(x) = ${term(a, xp(n))}$`, why: 'Index form, so the power rule applies.' }] : []),
      { step: `$f'(x) = ${a} × ${n < 0 ? `(${n}x^(${n - 1}))` : `${n}x^(${n - 1})`}$`, why: 'Power rule: multiply by the index, then subtract one from it.', deeper: 'The power rule comes from first principles: $(x + h)^n$ expands to $x^n + n x^(n - 1)h$ plus terms in $h^2$ and higher. Divide the change by h and let h shrink: only $n x^(n - 1)$ survives.' },
      { step: `$f'(x) = ${ans}$`, why: n < 0 ? 'Back to fraction form, as answers are usually written.' : 'Tidy up the coefficient.' },
    ],
    meta: meta(D1, { sub: 'Power rule', d: 1, pre: ['polynomial-derivatives'], min: 1 }),
    bugs: ['power-up', 'power-coefficient'],
  });
};

const d1Roots: Template = (seed) => {
  const r = rng(seed);
  const a = 2 * r.int(1, 4);
  const b = r.sign() * r.int(1, 5);
  const fText = sum([[a, 'sqrt(x)'], [b, '1/x']]);
  const ans = sum([[a / 2, '1/sqrt(x)'], [-b, '1/x^2']]);
  return derivQ({
    id: id('d1-roots', seed), template: 'd1-roots', track: D1, f: fText, answer: ans, rewrite: 'yes',
    hints: ['Rewrite each term as a power of x before you differentiate.', `$sqrt(x) = x^(1/2)$ and $1/x = x^(-1)$. Now use the power rule on each term.`],
    solution: [
      { step: `$f(x) = ${sum([[a, 'x^(1/2)'], [b, 'x^(-1)']])}$`, why: 'Index form: the power rule only works on powers of x.' },
      { step: `$f'(x) = ${sum([[a / 2, 'x^(-1/2)'], [-b, 'x^(-2)']])}$`, why: 'Power rule on each term: $1/2 - 1 = -1/2$ and $-1 - 1 = -2$.', deeper: 'A negative index lowers by one too: $-1 - 1 = -2$, further from zero. Students who write $x^0$ here have added instead of subtracted.' },
      { step: `$f'(x) = ${ans}$`, why: 'Back to roots and fractions.' },
    ],
    meta: meta(D1, { sub: 'Roots and reciprocals', obj: 2, d: 2, pre: ['index-laws'], min: 2 }),
    bugs: ['power-up', 'power-coefficient'],
  });
};

type Std = 'exp' | 'sin' | 'cos' | 'ln' | 'tan';
const STD_FAMILY: Record<Std, { f: (c: number, k: number) => string; d: (c: number, k: number) => [number, string]; rule: string }> = {
  exp: { f: (c, k) => term(c, `e^(${kx(k)})`), d: (c, k) => [c * k, `e^(${kx(k)})`], rule: '$d/dx(e^(kx)) = k e^(kx)$' },
  sin: { f: (c, k) => term(c, `sin(${kx(k)})`), d: (c, k) => [c * k, `cos(${kx(k)})`], rule: '$d/dx(sin(kx)) = k cos(kx)$' },
  cos: { f: (c, k) => term(c, `cos(${kx(k)})`), d: (c, k) => [-c * k, `sin(${kx(k)})`], rule: '$d/dx(cos(kx)) = -k sin(kx)$' },
  ln: { f: (c, k) => term(c, `ln(${kx(k)})`), d: (c) => [c, '1/x'], rule: '$d/dx(ln(kx)) = 1/x$' },
  tan: { f: (c, k) => term(c, `tan(${kx(k)})`), d: (c, k) => [c * k, `1/cos(${kx(k)})^2`], rule: '$d/dx(tan(kx)) = k/cos(kx)^2$' },
};

function stdPair(seed: number, template: string, level: 2 | 3): Question {
  const r = rng(seed);
  const fams = pickN<Std>(r, level === 2 ? ['exp', 'sin', 'cos', 'ln'] : ['exp', 'sin', 'cos', 'ln', 'tan'], 2);
  const parts = fams.map((fam) => {
    const c = r.sign() * r.int(1, 4);
    const k = fam === 'ln' ? r.int(2, 5) : fam === 'exp' ? r.pick([2, 3, -2]) : r.pick([2, 3, 4]);
    return { fam, c, k };
  });
  const fText = sum(parts.map((p) => [1, STD_FAMILY[p.fam].f(p.c, p.k)] as [number, string]));
  const ans = sum(parts.map((p) => STD_FAMILY[p.fam].d(p.c, p.k)));
  return derivQ({
    id: id(template, seed), template, track: D1, f: fText, answer: ans,
    hints: ['Differentiate one term at a time: the derivative of a sum is the sum of the derivatives.', `The rules you need: ${parts.map((p) => STD_FAMILY[p.fam].rule).join(' and ')}.`],
    solution: [
      ...parts.map((p) => ({ step: `$d/dx(${STD_FAMILY[p.fam].f(p.c, p.k)}) = ${term(...STD_FAMILY[p.fam].d(p.c, p.k))}$`, why: p.fam === 'ln' ? 'The k cancels: $ln(kx) = ln(k) + ln(x)$, and $ln(k)$ is a constant.' : p.fam === 'cos' ? 'Cosine differentiates to minus sine, and the inner k comes out in front.' : 'The inner k comes out in front.', deeper: p.fam === 'exp' ? '$e^x$ is the one function that is its own gradient function; that is how e is defined. Stretching it by $1/k$ horizontally makes it k times as steep.' : undefined })),
      { step: `$f'(x) = ${ans}$`, why: 'Add the derivatives of the terms.' },
    ],
    meta: meta(D1, { sub: 'Exponential, logarithmic and circular functions', d: level, pre: [], min: 2 }),
    bugs: ['omit-inner', 'trig-sign', 'log-k', 'exp-power', 'power-coefficient'],
  });
}

const d1Std: Template = (seed) => stdPair(seed, 'd1-std', 2);
const d1StdHard: Template = (seed) => stdPair(seed, 'd1-std-hard', 3);

const d1Eval: Template = (seed) => {
  const r = rng(seed);
  const fn = r.pick(['sin', 'cos'] as const);
  const k = r.pick([1, 2]);
  const c = r.sign() * r.int(1, 4);
  const e = r.pick(EXACT.filter((x) => k === 1 || x.half));
  // Evaluate at x = angle / k, so the inside is a standard angle.
  const aText = k === 1 ? e.angle : e.half!;
  const fText = STD_FAMILY[fn].f(c, k);
  const [dc, body] = STD_FAMILY[fn].d(c, k);
  const outer = body.startsWith('cos') ? 'cos' : 'sin';
  const ex = outer === 'cos' ? e.cos : e.sin;
  const value = exactText(dc, ex);
  return slopeQ({
    id: id('d1-eval', seed), template: 'd1-eval', track: D1, f: fText, a: aText, value,
    prompt: `Let $f(x) = ${fText}$. Find the exact value of $f'(${aText})$.`,
    hints: ['Differentiate first, then substitute. Substituting first gives a number, and the derivative of a number is 0.', `$f'(x) = ${term(dc, body)}$. Now put in $x = ${aText}$.`],
    solution: [
      { step: `$f'(x) = ${term(dc, body)}$`, why: fn === 'cos' ? 'Cosine differentiates to minus sine; the inner k comes out in front.' : 'Sine differentiates to cosine; the inner k comes out in front.' },
      { step: `$f'(${aText}) = ${ratText(dc)} × ${outer}(${e.angle})$`, why: k === 1 ? 'Substitute.' : `Inside the function, $${k} × ${aText} = ${e.angle}$, a standard angle.` },
      { step: `$f'(${aText}) = ${value}$`, why: `$${outer}(${e.angle}) = ${exactText(1, ex)}$. Give the exact answer: Exam 1 does not accept decimals.` },
    ],
    meta: meta(D1, { sub: 'Gradient at a point', obj: 1, d: 3, pre: ['exact-values'], min: 2 }),
    bugs: ['omit-inner', 'trig-sign'],
  });
};

const d1Solve: Template = (seed) => {
  const r = rng(seed);
  const k = r.pick([2, 3]);
  const c = r.pick([2, 3, 5]);
  const fText = `e^(${k}x)`;
  return solveQ({
    id: id('d1-solve', seed), template: 'd1-solve', track: D1, f: fText, m: String(k * c), x: `ln(${c})/${k}`,
    prompt: `Find the exact value of x for which the gradient of $y = ${fText}$ is ${k * c}.`,
    slips: [{ slip: 'omit-inner', value: Math.log(k * c) / k }],
    hints: ['The gradient is the derivative. Set it equal to the given number.', `$dy/dx = ${k}e^(${k}x)$, so solve $${k}e^(${k}x) = ${k * c}$.`],
    solution: [
      { step: `$dy/dx = ${k}e^(${k}x)$`, why: 'The inner derivative, ' + k + ', comes out in front.' },
      { step: `$${k}e^(${k}x) = ${k * c}$, so $e^(${k}x) = ${c}$`, why: 'Divide both sides by ' + k + '.' },
      { step: `$${k}x = ln(${c})$, so $x = ln(${c})/${k}$`, why: 'Take the natural log of both sides.' },
    ],
    meta: meta(D1, { sub: 'Points with a given gradient', obj: 1, d: 3, pre: ['exponential-equations'], min: 3 }),
  });
};

const d1Exam1: Template = (seed) => {
  const r = rng(seed);
  const a = r.sign() * r.int(2, 4);
  const b = r.int(2, 6);
  const k = r.pick([2, 3, -2]);
  const c = r.int(1, 3);
  const fText = sum([[a, 'x^3'], [-b, '1/x'], [c, `e^(${kx(k)})`]]);
  const ans = sum([[3 * a, 'x^2'], [b, '1/x^2'], [c * k, `e^(${kx(k)})`]]);
  return derivQ({
    id: id('d1-exam1', seed), template: 'd1-exam1', track: D1, f: fText, answer: ans, marks: 2, rewrite: 'yes',
    prompt: `Let $f(x) = ${fText}$. Find $f'(x)$.`,
    hints: ['Three terms, three rules.', 'Rewrite $1/x$ as $x^(-1)$, and remember the inner derivative of the exponential.'],
    solution: [
      { step: `$f(x) = ${sum([[a, 'x^3'], [-b, 'x^(-1)'], [c, `e^(${kx(k)})`]])}$`, why: 'Index form for the reciprocal.' },
      { step: `$f'(x) = ${sum([[3 * a, 'x^2'], [b, 'x^(-2)'], [c * k, `e^(${kx(k)})`]])}$`, why: 'Power rule twice, then $d/dx(e^(kx)) = k e^(kx)$.' },
      { step: `$f'(x) = ${ans}$`, why: 'Fraction form.' },
    ],
    meta: meta(D1, { sub: 'Mixed standard derivatives', d: 3, pre: ['index-laws'], min: 3 }),
    marking: ['Method: at least two terms differentiated correctly', 'Answer: all three terms correct'],
  });
};

const d1Exam2: Template = (seed) => {
  const q = d1Eval(seed + 17);
  return { ...q, id: id('d1-exam2', seed), template: 'd1-exam2', meta: { ...q.meta!, difficulty: 3 } };
};

// ================================================================ track 2: chain rule

const D2: DifferentiationTrackId = 'chain-rule';

const c1Linear: Template = (seed) => {
  const r = rng(seed);
  const a = r.pick([2, 3, 4, 5, -2, -3]);
  const b = r.sign() * r.int(1, 7);
  const n = r.pick([3, 4, 5, 6, -1, -2]);
  const inner = lin(a, b);
  const fText = n > 0 ? `(${inner})^${n}` : n === -1 ? `1/(${inner})` : `1/(${inner})^${-n}`;
  const ans = n - 1 > 0 ? term(n * a, `(${inner})^${n - 1}`) : term(n * a, `1/(${inner})^${1 - n}`);
  return derivQ({
    id: id('c1-linear', seed), template: 'c1-linear', track: D2, f: fText, answer: ans,
    hints: [`Let $u = ${inner}$. Then $y = ${n > 0 ? `u^${n}` : `u^(${n})`}$. Differentiate each.`, `$dy/du = ${n}u^(${n - 1})$ and $du/dx = ${a}$. Multiply them.`],
    solution: [
      { step: `Let $u = ${inner}$, so $y = u^(${n})$.`, why: 'Name the inner function.' },
      { step: `$dy/du = ${n}u^(${n - 1})$ and $du/dx = ${a}$`, why: 'Differentiate the outer and the inner functions separately.' },
      { step: `$dy/dx = ${n}(${inner})^(${n - 1}) × ${timesText(a)} = ${ans}$`, why: 'Chain rule: multiply, then put $u$ back.', deeper: `The inside changes ${Math.abs(a)} times as fast as x${a < 0 ? ', in the opposite direction' : ''}, so every change in the outer function is multiplied by ${a}.` },
    ],
    meta: meta(D2, { sub: 'Linear inner functions', obj: 1, d: 2, pre: ['derivative-toolkit', 'composite'], min: 2 }),
    bugs: ['omit-inner', 'power-up', 'power-coefficient'],
  });
};

const c2Trans: Template = (seed) => {
  const r = rng(seed);
  const a = r.int(1, 3);
  const b = r.int(1, 5);
  const kind = r.pick(['exp', 'sin', 'cos', 'ln'] as const);
  const inner = sum([[a, 'x^2'], [kind === 'ln' ? b : 0, '']]);
  const fText = kind === 'exp' ? `e^(${inner})` : `${kind}(${inner})`;
  const ans = kind === 'exp' ? term(2 * a, `xe^(${inner})`) : kind === 'sin' ? term(2 * a, `xcos(${inner})`) : kind === 'cos' ? term(-2 * a, `xsin(${inner})`) : `${term(2 * a, 'x')}/(${inner})`;
  return derivQ({
    id: id('c2-trans', seed), template: 'c2-trans', track: D2, f: fText, answer: ans,
    hints: [`What is inside? Let $u = ${inner}$.`, `$du/dx = ${term(2 * a, 'x')}$. Differentiate the outer function, keep $u$ inside it, then multiply by $du/dx$.`],
    solution: [
      { step: `Let $u = ${inner}$, so $du/dx = ${term(2 * a, 'x')}$.`, why: 'The inner function and its derivative.' },
      { step: kind === 'exp' ? '$d/du(e^u) = e^u$' : kind === 'sin' ? '$d/du(sin(u)) = cos(u)$' : kind === 'cos' ? '$d/du(cos(u)) = -sin(u)$' : '$d/du(ln(u)) = 1/u$', why: 'The outer function, differentiated with u left alone inside it.' },
      { step: `$f'(x) = ${ans}$`, why: 'Multiply by the inner derivative.', deeper: kind === 'ln' ? 'This is the pattern $d/dx(ln(g(x))) = g′(x)/g(x)$: derivative of the inside over the inside.' : 'The inside stays exactly as it was. The inner derivative appears once, as a multiplier.' },
    ],
    meta: meta(D2, { sub: 'Exponential, log and circular outer functions', obj: 1, d: 2, pre: ['derivative-toolkit', 'composite'], min: 2 }),
    bugs: ['omit-inner', 'inner-differentiated', 'trig-sign', 'exp-power'],
  });
};

const c3Root: Template = (seed) => {
  const r = rng(seed);
  const a = r.int(1, 4);
  const b = r.int(1, 9);
  const inner = sum([[a, 'x^2'], [b, '']]);
  const fText = `sqrt(${inner})`;
  const ans = `${term(a, 'x')}/sqrt(${inner})`;
  return derivQ({
    id: id('c3-root', seed), template: 'c3-root', track: D2, f: fText, answer: ans, rewrite: 'yes',
    hints: [`Write it as a power: $(${inner})^(1/2)$.`, `Outer: $u^(1/2)$ gives $1/2 u^(-1/2)$. Inner: $du/dx = ${term(2 * a, 'x')}$.`],
    solution: [
      { step: `$f(x) = (${inner})^(1/2)$`, why: 'A root is a power.' },
      { step: `$f'(x) = 1/2 (${inner})^(-1/2) × ${term(2 * a, 'x')}$`, why: 'Chain rule: power rule on the outside, times the inner derivative.' },
      { step: `$f'(x) = ${ans}$`, why: 'The 2 cancels, and a negative half power is one over a square root.' },
    ],
    meta: meta(D2, { sub: 'Roots of functions', obj: 1, d: 3, pre: ['index-laws', 'composite'], min: 3 }),
    bugs: ['omit-inner', 'power-up', 'power-coefficient'],
  });
};

const c4Nested: Template = (seed) => {
  const r = rng(seed);
  const k = r.pick([2, 3]);
  const kind = r.pick(['sin-exp', 'exp-sin', 'ln-cos'] as const);
  let fText: string;
  let ans: string;
  let steps: WorkedStep[];
  if (kind === 'sin-exp') {
    fText = `sin(e^(${k}x))`;
    ans = `${k}e^(${k}x)cos(e^(${k}x))`;
    steps = [
      { step: `Inner: $u = e^(${k}x)$, $du/dx = ${k}e^(${k}x)$`, why: 'The inner function is itself a chain rule derivative.' },
      { step: `$f'(x) = cos(e^(${k}x)) × ${k}e^(${k}x)$`, why: 'Outer derivative with the inside untouched, times the inner derivative.' },
    ];
  } else if (kind === 'exp-sin') {
    fText = `e^(sin(${k}x))`;
    ans = `${k}cos(${k}x)e^(sin(${k}x))`;
    steps = [
      { step: `Inner: $u = sin(${k}x)$, $du/dx = ${k}cos(${k}x)$`, why: 'Two layers inside: the k comes from the innermost.' },
      { step: `$f'(x) = e^(sin(${k}x)) × ${k}cos(${k}x)$`, why: 'The exponential keeps its own shape.' },
    ];
  } else {
    fText = `ln(cos(${k}x))`;
    ans = `-${k}tan(${k}x)`;
    steps = [
      { step: `Inner: $u = cos(${k}x)$, $du/dx = -${k}sin(${k}x)$`, why: 'Cosine differentiates to minus sine.' },
      { step: `$f'(x) = (-${k}sin(${k}x))/cos(${k}x)$`, why: 'Derivative of the inside over the inside.' },
    ];
  }
  return derivQ({
    id: id('c4-nested', seed), template: 'c4-nested', track: D2, f: fText, answer: ans,
    hints: ['Work from the outside in. What is the outermost function?', `${steps[0].step}`],
    solution: [...steps, { step: `$f'(x) = ${ans}$`, why: kind === 'ln-cos' ? `$sin(${k}x)/cos(${k}x) = tan(${k}x)$.` : 'Tidy: numbers and simpler factors first.' }],
    meta: meta(D2, { sub: 'Nested functions', obj: 1, d: 4, pre: ['derivative-toolkit', 'composite'], min: 3 }),
    bugs: ['omit-inner', 'inner-differentiated', 'trig-sign'],
  });
};

const c5Slope: Template = (seed) => {
  const r = rng(seed);
  const a = r.pick([2, 3, 4]);
  // Choose b so that a·c + b is a perfect square at x = c.
  const c = r.int(1, 3);
  const s = r.int(2, 4);
  const b = s * s - a * c;
  const fText = `sqrt(${lin(a, b)})`;
  return slopeQ({
    id: id('c5-slope', seed), template: 'c5-slope', track: D2, f: fText, a: String(c), value: frac(a, 2 * s),
    prompt: `Let $f(x) = ${fText}$. Find $f'(${c})$.`,
    hints: ['Differentiate first using the chain rule, then substitute.', `$f'(x) = ${a}/(2sqrt(${lin(a, b)}))$`],
    solution: [
      { step: `$f'(x) = 1/2 (${lin(a, b)})^(-1/2) × ${a} = ${a}/(2sqrt(${lin(a, b)}))$`, why: 'Chain rule with a linear inside.' },
      { step: `$f'(${c}) = ${a}/(2sqrt(${s * s})) = ${frac(a, 2 * s)}$`, why: `At $x = ${c}$ the inside is ${s * s}, a perfect square.` },
    ],
    meta: meta(D2, { sub: 'Gradient at a point', obj: 1, d: 3, pre: ['index-laws', 'composite'], min: 2 }),
    bugs: ['omit-inner', 'power-up', 'power-coefficient'],
  });
};

const c2Exam1: Template = (seed) => {
  const r = rng(seed);
  const a = r.int(1, 3);
  const b = r.sign() * r.int(1, 4);
  const n = r.pick([3, 4, 5]);
  const inner = sum([[a, 'x^2'], [b, '']]);
  const fText = `(${inner})^${n}`;
  const ans = term(2 * a * n, `x(${inner})^${n - 1}`);
  return derivQ({
    id: id('c2-exam1', seed), template: 'c2-exam1', track: D2, f: fText, answer: ans, marks: 2,
    prompt: `Differentiate $${fText}$ with respect to x.`,
    hints: ['Name the inside.', `Inner derivative: $${term(2 * a, 'x')}$.`],
    solution: [
      { step: `$dy/dx = ${n}(${inner})^${n - 1} × ${term(2 * a, 'x')}$`, why: 'Chain rule, with $y = ' + fText + '$.' },
      { step: `$dy/dx = ${ans}$`, why: 'Collect the numbers.' },
    ],
    meta: meta(D2, { sub: 'Polynomial inner functions', obj: 1, d: 3, pre: ['polynomial-derivatives', 'composite'], min: 2 }),
    bugs: ['omit-inner', 'power-up', 'power-coefficient'],
    marking: ['Method: outer derivative times an inner derivative', 'Answer: a correct derivative'],
  });
};

const c2Exam2: Template = (seed) => {
  const r = rng(seed);
  const a = r.int(1, 3);
  const b = r.int(1, 4);
  const c = r.int(1, 2);
  const inner = sum([[a, 'x^2'], [b, '']]);
  const fText = `ln(${inner})`;
  return slopeQ({
    id: id('c2-exam2', seed), template: 'c2-exam2', track: D2, f: fText, a: String(c), value: frac(2 * a * c, a * c * c + b),
    prompt: `Let $f(x) = ${fText}$. Find $f'(${c})$.`,
    hints: ['Derivative of the inside over the inside.', `$f'(x) = ${term(2 * a, 'x')}/(${inner})$`],
    solution: [
      { step: `$f'(x) = ${term(2 * a, 'x')}/(${inner})$`, why: 'Chain rule with log_e on the outside.' },
      { step: `$f'(${c}) = ${2 * a * c}/${a * c * c + b} = ${frac(2 * a * c, a * c * c + b)}$`, why: 'Substitute.' },
    ],
    meta: meta(D2, { sub: 'Gradient at a point', obj: 1, d: 3, pre: ['derivative-toolkit', 'composite'], min: 2 }),
    bugs: ['omit-inner', 'log-k'],
  });
};

// ================================================================ track 3: product and quotient rules

const D3: DifferentiationTrackId = 'product-quotient';

const p1ExpProduct: Template = (seed) => {
  const r = rng(seed);
  const n = r.pick([1, 2, 3]);
  const k = r.pick([2, 3, -1, -2]);
  const fText = `${xp(n)}e^(${kx(k)})`;
  // d/dx x^n e^(kx) = x^(n−1) e^(kx) (n + kx)
  const ans = `${n > 1 ? xp(n - 1) : ''}e^(${kx(k)})(${lin(k, n)})`;
  return derivQ({
    id: id('p1-exp', seed), template: 'p1-exp', track: D3, f: fText, answer: ans,
    hints: [`It is a product: $u = ${xp(n)}$ and $v = e^(${kx(k)})$.`, `$u' = ${term(n, xp(n - 1))}$ and $v' = ${term(k, `e^(${kx(k)})`)}$. Then $u'v + uv'$.`],
    solution: [
      { step: `$u = ${xp(n)}$, $v = e^(${kx(k)})$`, why: 'Name the two factors.' },
      { step: `$u' = ${term(n, xp(n - 1))}$, $v' = ${term(k, `e^(${kx(k)})`)}$`, why: 'Differentiate each (chain rule for v).' },
      { step: `$f'(x) = ${term(n, xp(n - 1))}e^(${kx(k)}) + ${term(k, `${xp(n)}e^(${kx(k)})`)}$`.replace('+ -', '- '), why: 'Product rule: $u′v + uv′$.', deeper: 'Each factor takes a turn changing while the other is held fixed, and the two contributions add. Multiplying the derivatives would ignore how big each factor is.' },
      { step: `$f'(x) = ${ans}$`, why: 'Factorise: ready for solving $f′(x) = 0$, since $e^(kx)$ is never zero.' },
    ],
    meta: meta(D3, { sub: 'Product rule', d: 2, pre: ['derivative-toolkit'], min: 2 }),
    bugs: ['product-of-derivatives', 'omit-inner', 'power-coefficient'],
  });
};

const p2TrigProduct: Template = (seed) => {
  const r = rng(seed);
  const n = r.pick([1, 2, 3]);
  const k = r.pick([1, 2, 3]);
  const fn = r.pick(['sin', 'cos'] as const);
  const fText = `${xp(n)}${fn}(${kx(k)})`;
  const ans = fn === 'sin'
    ? sum([[n, `${xp(n - 1)}sin(${kx(k)})`], [k, `${xp(n)}cos(${kx(k)})`]])
    : sum([[n, `${xp(n - 1)}cos(${kx(k)})`], [-k, `${xp(n)}sin(${kx(k)})`]]);
  return derivQ({
    id: id('p2-trig', seed), template: 'p2-trig', track: D3, f: fText, answer: ans,
    hints: [`Product rule with $u = ${xp(n)}$ and $v = ${fn}(${kx(k)})$.`, `$v' = ${fn === 'sin' ? term(k, `cos(${kx(k)})`) : term(-k, `sin(${kx(k)})`)}$.`],
    solution: [
      { step: `$u' = ${term(n, xp(n - 1))}$, $v' = ${fn === 'sin' ? term(k, `cos(${kx(k)})`) : term(-k, `sin(${kx(k)})`)}$`, why: 'Differentiate each factor.' },
      { step: `$f'(x) = ${ans}$`, why: 'Product rule: $u′v + uv′$.' },
    ],
    meta: meta(D3, { sub: 'Product rule', d: 2, pre: ['derivative-toolkit'], min: 2 }),
    bugs: ['product-of-derivatives', 'trig-sign', 'omit-inner'],
  });
};

const p3Quotient: Template = (seed) => {
  const r = rng(seed);
  const a = r.int(1, 4), b = r.sign() * r.int(1, 5), c = r.int(1, 3);
  let d = r.sign() * r.int(1, 5);
  while (a * d - b * c === 0 || d === 0) d += 1;
  const top = lin(a, b);
  const bottom = lin(c, d);
  const fText = `(${top})/(${bottom})`;
  const ans = `${a * d - b * c}/(${bottom})^2`;
  return derivQ({
    id: id('p3-quot', seed), template: 'p3-quot', track: D3, f: fText, answer: ans,
    hints: ['Quotient rule: $(u′v - uv′)/v^2$. Top first.', `$u = ${top}$, $u′ = ${a}$; $v = ${bottom}$, $v′ = ${c}$.`],
    solution: [
      { step: `$u' = ${a}$, $v' = ${c}$`, why: 'Both linear.' },
      { step: `$f'(x) = (${a}(${bottom}) - ${c}(${top}))/(${bottom})^2$`.replace('- -', '+ '), why: 'Quotient rule, with the derivative of the top first.' },
      { step: `$f'(x) = ${ans}$`, why: 'The x terms cancel in the numerator.', deeper: `Expanding: $${a}(${bottom}) - ${c}(${top}) = ${a * d - b * c}$. A constant numerator means the graph never has a stationary point: it is a hyperbola.` },
    ],
    meta: meta(D3, { sub: 'Quotient rule', d: 2, pre: ['polynomial-derivatives', 'algebra-basics'], min: 3 }),
    bugs: ['quotient-order', 'quotient-square', 'product-of-derivatives'],
  });
};

const p4QuotientT: Template = (seed) => {
  const r = rng(seed);
  const kind = r.pick(['exp', 'ln'] as const);
  const k = r.pick([1, 2, 3]);
  const fText = kind === 'exp' ? `e^(${kx(k)})/x` : 'ln(x)/x';
  const ans = kind === 'exp' ? `e^(${kx(k)})(${lin(k, -1)})/x^2` : '(1 - ln(x))/x^2';
  return derivQ({
    id: id('p4-quot', seed), template: 'p4-quot', track: D3, f: fText, answer: ans,
    hints: ['Quotient rule with $v = x$.', kind === 'exp' ? `$u′ = ${term(k, `e^(${kx(k)})`)}$, $v′ = 1$.` : '$u′ = 1/x$, $v′ = 1$.'],
    solution: kind === 'exp'
      ? [
        { step: `$f'(x) = (${term(k, `e^(${kx(k)})`)} × x - e^(${kx(k)}) × 1)/x^2$`, why: 'Quotient rule.' },
        { step: `$f'(x) = ${ans}$`, why: 'Take out the common factor $e^(kx)$.' },
      ]
      : [
        { step: "$f'(x) = (1/x × x - ln(x) × 1)/x^2$", why: 'Quotient rule.' },
        { step: `$f'(x) = ${ans}$`, why: '$1/x × x = 1$.', deeper: 'This is zero when $ln(x) = 1$, at $x = e$: the maximum of $ln(x)/x$, a classic exam result.' },
      ],
    meta: meta(D3, { sub: 'Quotient rule with transcendental functions', obj: 1, d: 3, pre: ['derivative-toolkit'], min: 3 }),
    bugs: ['quotient-order', 'quotient-square', 'product-of-derivatives', 'omit-inner'],
  });
};

const p5ProductChain: Template = (seed) => {
  const r = rng(seed);
  const a = r.pick([1, 2, 3]);
  const b = r.sign() * r.int(1, 4);
  const n = r.pick([2, 3, 4]);
  const inner = lin(a, b);
  const fText = `x(${inner})^${n}`;
  const ans = `${powText(inner, n - 1)}(${lin((n + 1) * a, b)})`;
  return derivQ({
    id: id('p5-prodchain', seed), template: 'p5-prodchain', track: D3, f: fText, answer: ans,
    hints: [`Product rule, with the chain rule for $v = (${inner})^${n}$.`, `$v′ = ${term(n * a, powText(inner, n - 1))}$. Then take out the common factor $${powText(inner, n - 1)}$.`],
    solution: [
      { step: `$f'(x) = (${inner})^${n} + x × ${term(n * a, powText(inner, n - 1))}$`, why: 'Product rule, with the chain rule inside it.' },
      { step: `$f'(x) = ${ans}$`, why: `Take out $${powText(inner, n - 1)}$ and collect what is left: $${inner} + ${term(n * a, 'x')} = ${lin((n + 1) * a, b)}$.` },
    ],
    meta: meta(D3, { sub: 'Product and chain rules together', obj: 1, d: 4, pre: ['chain-rule', 'algebra-basics'], min: 4 }),
    bugs: ['product-of-derivatives', 'omit-inner', 'power-coefficient'],
  });
};

const p6Stationary: Template = (seed) => {
  const r = rng(seed);
  const k = r.pick([2, 3, 4, 5]);
  const fText = `xe^(-${k}x)`;
  return solveQ({
    id: id('p6-stat', seed), template: 'p6-stat', track: D3, f: fText, m: '0', x: `1/${k}`,
    prompt: `Find the value of x for which $f'(x) = 0$, where $f(x) = ${fText}$.`,
    slips: [{ slip: 'omit-inner', value: -1 }],
    hints: ['Product rule, then factorise.', `$f'(x) = e^(-${k}x)(1 - ${k}x)$. When can that be zero?`],
    solution: [
      { step: `$f'(x) = e^(-${k}x) - ${k}xe^(-${k}x)$`, why: 'Product rule, with the chain rule giving the $-' + k + '$.' },
      { step: `$f'(x) = e^(-${k}x)(1 - ${k}x)$`, why: 'Factorise.' },
      { step: `$e^(-${k}x) > 0$, so $1 - ${k}x = 0$ and $x = 1/${k}$`, why: 'An exponential is never zero, so only the other factor can be.' },
    ],
    meta: meta(D3, { sub: 'Setting a product-rule derivative to zero', obj: 1, d: 4, pre: ['derivative-toolkit', 'algebra-basics'], min: 3 }),
  });
};

const p3Exam1: Template = (seed) => {
  const q = p4QuotientT(seed + 5);
  return { ...q, id: id('p3-exam1', seed), template: 'p3-exam1', marks: 2, marking: ['Method: quotient rule with u, v, u′ and v′ correct', 'Answer: correct derivative'], prompt: q.prompt.replace('Find', 'Differentiate to find') };
};

const p3Exam2: Template = (seed) => {
  const r = rng(seed);
  const k = r.pick([1, 2, 3]);
  const c = r.int(1, 3);
  const fn = r.pick(['sin', 'cos'] as const);
  const fText = `${term(c, 'x^2')}${fn}(${kx(k)})`;
  // cos: f'(π/k) = 2c(π/k)cos(π) − ck(π/k)²sin(π) = −2cπ/k.  sin: f'(π/(2k)) = 2c(π/(2k))·1 + ck(π/(2k))²·0 = cπ/k.
  const aText = fn === 'cos' ? (k === 1 ? 'pi' : `pi/${k}`) : `pi/${2 * k}`;
  const value = term(fn === 'cos' ? (-2 * c) / k : c / k, 'pi');
  const fp = fn === 'cos' ? sum([[2 * c, `xcos(${kx(k)})`], [-c * k, `x^2sin(${kx(k)})`]]) : sum([[2 * c, `xsin(${kx(k)})`], [c * k, `x^2cos(${kx(k)})`]]);
  return slopeQ({
    id: id('p3-exam2', seed), template: 'p3-exam2', track: D3, f: fText, a: aText, value,
    prompt: `Let $f(x) = ${fText}$. Find $f'(${aText})$.`,
    hints: ['Product rule first, then substitute.', `$f'(x) = ${fp}$`],
    solution: [
      { step: `$f'(x) = ${fp}$`, why: 'Product rule, with the chain rule on the circular function.' },
      { step: `At $x = ${aText}$ the inside is $${fn === 'cos' ? 'pi' : 'pi/2'}$, where $${fn === 'cos' ? 'cos(pi) = -1$ and $sin(pi) = 0' : 'sin(pi/2) = 1$ and $cos(pi/2) = 0'}$.`, why: 'One of the two terms vanishes.' },
      { step: `$f'(${aText}) = ${value}$`, why: 'An exact answer in terms of π.' },
    ],
    meta: meta(D3, { sub: 'Product rule at a point', d: 3, pre: ['derivative-toolkit', 'exact-values'], min: 2 }),
    bugs: ['product-of-derivatives', 'trig-sign', 'omit-inner'],
  });
};

// ================================================================ track 4: tangents and normals

const D4: DifferentiationTrackId = 'tangents-normals';

const lineHints = (line: 'tangent' | 'normal'): [string, string] => [
  'You need a point and a gradient. The point comes from f, the gradient from f′.',
  line === 'tangent' ? 'Find $f(a)$ and $f′(a)$, then use $y - f(a) = f′(a)(x - a)$.' : 'Find the tangent gradient $f′(a)$ first; the normal gradient is $-1/f′(a)$.',
];

function lineSolution(fText: string, fpText: string, a: number, aText: string, line: 'tangent' | 'normal'): WorkedStep[] {
  const f = parse(fText);
  const y0 = evaluate(f, { x: a });
  const m = evaluate(derivative(f), { x: a });
  const g = line === 'tangent' ? m : -1 / m;
  return [
    { step: `Point: $f(${aText}) = ${ratText(y0)}$, so the line passes through $(${aText}, ${ratText(y0)})$.`, why: 'The point comes from f.' },
    { step: `$f'(x) = ${fpText}$, so $f'(${aText}) = ${ratText(m)}$.`, why: 'The gradient of the tangent is the derivative at the point.' },
    ...(line === 'normal' ? [{ step: `Normal gradient: $-1/${ratText(m).startsWith('-') ? `(${ratText(m)})` : ratText(m)} = ${ratText(g)}$`, why: 'Perpendicular gradients multiply to −1.' }] : []),
    { step: `$y ${y0 < 0 ? '+' : '-'} ${ratText(Math.abs(y0))} = ${ratText(g)}(${xMinusText(aText, a)})$`, why: 'Point-gradient form.' },
    { step: `$y = ${sum([[g, 'x'], [y0 - g * a, '']])}$`, why: 'Rearrange to $y = mx + c$.' },
  ];
}

const t1Tangent: Template = (seed) => {
  const r = rng(seed);
  const b = r.sign() * r.int(1, 5);
  const c = r.sign() * r.int(0, 6);
  const a = r.sign() * r.int(1, 3);
  const fText = sum([[1, 'x^2'], [b, 'x'], [c, '']]);
  const fp = lin(2, b);
  return lineQ({
    id: id('t1-tangent', seed), template: 't1-tangent', track: D4, f: fText, a, line: 'tangent',
    prompt: `Find the equation of the tangent to $y = ${fText}$ at the point where $x = ${a}$.`,
    hints: lineHints('tangent'), solution: lineSolution(fText, fp, a, String(a), 'tangent'),
    meta: meta(D4, { sub: 'Tangent to a polynomial', d: 2, pre: ['polynomial-derivatives', 'coordinate-geometry'], min: 3 }),
    bugs: ['power-coefficient'],
  });
};

const t2Normal: Template = (seed) => {
  const r = rng(seed);
  const a = r.sign();
  // y = x^3 + bx at x = ±1: f'(a) = 3 + b, kept non-zero and small so the normal has tidy fractions.
  const b = r.pick([-4, -2, -1, 1, 2, 3, 4]);
  const fText = sum([[1, 'x^3'], [b, 'x']]);
  return lineQ({
    id: id('t2-normal', seed), template: 't2-normal', track: D4, f: fText, a, line: 'normal',
    prompt: `Find the equation of the normal to $y = ${fText}$ at the point where $x = ${a}$.`,
    hints: lineHints('normal'), solution: lineSolution(fText, sum([[3, 'x^2'], [b, '']]), a, String(a), 'normal'),
    meta: meta(D4, { sub: 'Normal to a polynomial', obj: 1, d: 3, pre: ['polynomial-derivatives', 'coordinate-geometry'], min: 3 }),
    bugs: ['power-coefficient'],
  });
};

const t3Transcendental: Template = (seed) => {
  const r = rng(seed);
  const kind = r.pick(['exp', 'ln', 'sin'] as const);
  const k = r.pick([2, 3]);
  if (kind === 'exp') {
    const fText = `e^(${k}x)`;
    return lineQ({
      id: id('t3-trans', seed), template: 't3-trans', track: D4, f: fText, a: 0, line: 'tangent',
      prompt: `Find the equation of the tangent to $y = ${fText}$ at the point where it crosses the y-axis.`,
      hints: ['It crosses the y-axis where $x = 0$.', `$dy/dx = ${k}e^(${k}x)$, which is ${k} at $x = 0$.`],
      solution: lineSolution(fText, `${k}e^(${k}x)`, 0, '0', 'tangent'),
      meta: meta(D4, { sub: 'Tangents to exponential, log and circular graphs', d: 3, pre: ['derivative-toolkit', 'coordinate-geometry'], min: 3 }),
      bugs: ['omit-inner', 'exp-power'],
    });
  }
  if (kind === 'ln') {
    const fText = `${k}ln(x)`;
    return lineQ({
      id: id('t3-trans', seed), template: 't3-trans', track: D4, f: fText, a: 1, line: 'tangent',
      prompt: `Find the equation of the tangent to $y = ${fText}$ at its x-intercept.`,
      hints: ['$ln(x) = 0$ when $x = 1$.', `$dy/dx = ${k}/x$, which is ${k} at $x = 1$.`],
      solution: lineSolution(fText, `${k}/x`, 1, '1', 'tangent'),
      meta: meta(D4, { sub: 'Tangents to exponential, log and circular graphs', d: 3, pre: ['derivative-toolkit', 'coordinate-geometry'], min: 3 }),
    });
  }
  const fText = `sin(${k}x)`;
  return lineQ({
    id: id('t3-trans', seed), template: 't3-trans', track: D4, f: fText, a: Math.PI / k, aText: `pi/${k}`, line: 'tangent', answer: `-${k}x + pi`,
    prompt: `Find the equation of the tangent to $y = ${fText}$ at the point where $x = pi/${k}$.`,
    hints: [`At $x = pi/${k}$, $sin(pi) = 0$, so the point is $(pi/${k}, 0)$.`, `$dy/dx = ${k}cos(${k}x)$, and $cos(pi) = -1$.`],
    solution: [
      { step: `Point: $(pi/${k}, 0)$`, why: '$sin(pi) = 0$.' },
      { step: `$dy/dx = ${k}cos(${k}x)$, so the gradient is $${k}cos(pi) = -${k}$`, why: 'Chain rule, then an exact value.' },
      { step: `$y - 0 = -${k}(x - pi/${k})$`, why: 'Point-gradient form.' },
      { step: `$y = -${k}x + pi$`, why: 'Expand: $-' + k + ' × (-pi/' + k + ') = pi$.' },
    ],
    meta: meta(D4, { sub: 'Tangents to exponential, log and circular graphs', d: 3, pre: ['derivative-toolkit', 'exact-values'], min: 3 }),
    bugs: ['omit-inner', 'trig-sign'],
  });
};

const t4Parallel: Template = (seed) => {
  const r = rng(seed);
  const b = r.sign() * r.int(1, 5);
  const m = r.sign() * r.int(1, 7);
  const fText = sum([[1, 'x^2'], [b, 'x']]);
  const x = (m - b) / 2;
  return solveQ({
    id: id('t4-parallel', seed), template: 't4-parallel', track: D4, f: fText, m: String(m), x: ratText(x),
    prompt: `The tangent to $y = ${fText}$ at a point P is parallel to the line $y = ${sum([[m, 'x'], [r.int(1, 9), '']])}$. Find the x-coordinate of P.`,
    slips: [{ slip: 'power-coefficient', value: m - b }],
    hints: ['Parallel lines have the same gradient.', `Solve $dy/dx = ${m}$, where $dy/dx = ${lin(2, b)}$.`],
    solution: [
      { step: `$dy/dx = ${lin(2, b)}$`, why: 'The gradient of the tangent at any x.' },
      { step: `$${lin(2, b)} = ${m}$, so $x = ${ratText(x)}$`, why: 'Parallel means equal gradients.' },
    ],
    meta: meta(D4, { sub: 'Tangent with a given gradient', obj: 2, d: 3, pre: ['polynomial-derivatives', 'coordinate-geometry'], min: 2 }),
  });
};

const t5Intercept: Template = (seed) => {
  const r = rng(seed);
  // y = x^3 − c; the tangent at x = a meets the x-axis at a − f(a)/f′(a): one step of Newton's method.
  const a = r.pick([1, 2, -1, -2]);
  const c = r.int(1, 9);
  const fText = sum([[1, 'x^3'], [-c, '']]);
  const y0 = a ** 3 - c;
  const m = 3 * a * a;
  const x0 = a - y0 / m;
  return {
    id: id('t5-intercept', seed), template: 't5-intercept', track: D4, exam: 1,
    prompt: `The tangent to $y = ${fText}$ at $x = ${a}$ crosses the x-axis at Q. Find the x-coordinate of Q.`,
    // Using f′(a) as the y-coordinate puts the line through (a, m), which meets the axis at a − 1.
    answer: { kind: 'number', target: x0, slips: [{ slip: 'tangent-point' as SlipId, value: a - 1 }].filter((s) => Math.abs(s.value - x0) > 1e-9), exact: ratText(x0) },
    hints: ['Find the tangent first, then set $y = 0$.', `The tangent passes through $(${a}, ${y0})$ with gradient ${m}.`],
    solution: [
      { step: `$f(${a}) = ${y0}$ and $f'(${a}) = ${m}$`, why: 'Point from f, gradient from f′.' },
      { step: `Tangent: $y = ${sum([[m, 'x'], [y0 - m * a, '']])}$`, why: 'Point-gradient form, rearranged.' },
      { step: `Set $y = 0$: $x = ${ratText(x0)}$`, why: 'On the x-axis, y is 0.', deeper: "This is one step of Newton's method for solving $f(x) = 0$: the tangent's x-intercept is usually a better estimate of the root than the starting value. It comes back in Using derivatives." },
    ],
    marks: 1,
    meta: meta(D4, { sub: 'Using a tangent', obj: 2, d: 4, pre: ['polynomial-derivatives', 'coordinate-geometry'], min: 4 }),
    verify: { kind: 'line-intercept', f: fText, a: String(a), line: 'tangent', axis: 'x', value: ratText(x0) },
  };
};

const t6NormalIntercept: Template = (seed) => {
  const r = rng(seed);
  const a = r.pick([1, 2, 3, -1, -2]);
  // Normal to y = x² at x = a: gradient −1/(2a), meets the y-axis at a² + 1/2.
  const yInt = a * a + 0.5;
  return {
    id: id('t6-normal-int', seed), template: 't6-normal-int', track: D4, exam: 1,
    prompt: `The normal to $y = x^2$ at the point where $x = ${a}$ meets the y-axis at R. Find the y-coordinate of R.`,
    answer: { kind: 'number', target: yInt, slips: [{ slip: 'tangent-for-normal' as SlipId, value: -a * a }, { slip: 'normal-perpendicular' as SlipId, value: 3 * a * a }, { slip: 'normal-reciprocal' as SlipId, value: a * a - 0.5 }].filter((s) => Math.abs(s.value - yInt) > 1e-9), exact: ratText(yInt) },
    hints: ['Find the normal first, then set $x = 0$.', `The tangent gradient at $x = ${a}$ is ${2 * a}, so the normal gradient is $${ratText(-1 / (2 * a))}$.`],
    solution: [
      { step: `Point $(${a}, ${a * a})$, tangent gradient $${2 * a}$`, why: '$dy/dx = 2x$.' },
      { step: `Normal gradient: $${ratText(-1 / (2 * a))}$`, why: 'Negative reciprocal.' },
      { step: `Normal: $y = ${sum([[-1 / (2 * a), 'x'], [yInt, '']])}$`, why: `Through $(${a}, ${a * a})$: $${a * a} + ${ratText(1 / (2 * a))} × ${timesText(a)} = ${ratText(yInt)}$.`.replace('+ -', '- ') },
      { step: `At $x = 0$, $y = ${ratText(yInt)}$`, why: 'The y-intercept.', deeper: 'Whatever the point, the answer is $a^2 + 1/2$: the normal always meets the y-axis half a unit above the point\'s height.' },
    ],
    marks: 1,
    meta: meta(D4, { sub: 'Using a normal', obj: 1, d: 4, pre: ['polynomial-derivatives', 'coordinate-geometry'], min: 3 }),
    verify: { kind: 'line-intercept', f: 'x^2', a: String(a), line: 'normal', axis: 'y', value: ratText(yInt) },
  };
};

const t4Exam1: Template = (seed) => {
  const r = rng(seed);
  const k = r.pick([2, 3]);
  const c = r.int(1, 4);
  const fText = `${c === 1 ? "" : c}e^(${k}x) + x`;
  return lineQ({
    id: id('tn-exam1', seed), template: 'tn-exam1', track: D4, f: fText, a: 0, line: 'tangent', marks: 2,
    prompt: `Find the equation of the tangent to the graph of $y = ${fText}$ at the point where $x = 0$.`,
    hints: lineHints('tangent'), solution: lineSolution(fText, `${c * k}e^(${k}x) + 1`, 0, '0', 'tangent'),
    meta: meta(D4, { sub: 'Tangent equation', d: 3, pre: ['derivative-toolkit', 'coordinate-geometry'], min: 3 }),
    bugs: ['omit-inner', 'exp-power'],
  });
};

const t4Exam2: Template = (seed) => {
  const r = rng(seed);
  const a = r.pick([1, 2]);
  const b = r.pick([-3, -1, 2, 3]);
  const fText = sum([[1, 'x^2'], [b, 'x']]);
  return lineQ({
    id: id('tn-exam2', seed), template: 'tn-exam2', track: D4, f: fText, a, line: 'normal',
    prompt: `Find the equation of the normal to $y = ${fText}$ at the point where $x = ${a}$.`,
    hints: lineHints('normal'), solution: lineSolution(fText, lin(2, b), a, String(a), 'normal'),
    meta: meta(D4, { sub: 'Normal equation', obj: 1, d: 3, pre: ['polynomial-derivatives', 'coordinate-geometry'], min: 3 }),
  });
};

// A choice question for the first warm-up of track 4: the tangent at a point, by recognition.
const t0WhichGradient: Template = (seed) => {
  const r = rng(seed);
  const m = r.pick([2, 3, -2, 1 / 2]);
  return choiceQuestion({
    id: id('t0-perp', seed), template: 't0-perp', track: D4, exam: 1,
    prompt: `A line has gradient $${ratText(m)}$. What is the gradient of a line perpendicular to it?`,
    options: shuffled(r, [
      { text: `$${ratText(-1 / m)}$`, right: true },
      { text: `$${ratText(1 / m)}$`, right: false, slip: 'normal-reciprocal' as SlipId },
      { text: `$${ratText(-m)}$`, right: false, slip: 'normal-perpendicular' as SlipId },
      { text: `$${ratText(m)}$`, right: false },
    ]),
    hints: ['Perpendicular gradients multiply to −1.', `So the answer times $${ratText(m)}$ must be $-1$.`],
    solution: [{ step: `$${ratText(m)} × ${timesText(-1 / m)} = -1$`, why: 'Negative reciprocal.' }],
  });
};
const t0Perp: Template = (seed) => {
  const q = t0WhichGradient(seed);
  const a = q.answer as Extract<Question['answer'], { kind: 'choice' }>;
  const m = q.prompt.match(/gradient \$([^$]+)\$/)![1];
  return {
    ...q,
    meta: meta('coordinate-geometry', { sub: 'Perpendicular gradients', d: 1, pre: [], min: 1 }),
    verify: { kind: 'identity', lhs: `(${m})*(${a.options[a.correct].replace(/\$/g, '')})`, rhs: '-1' },
  };
};

// ================================================================ the four tracks

const CAMB = '9';
export const TRACKS: TrackContent[] = [
  {
    id: 'derivative-toolkit', record: 'differentiation', number: 1, title: 'Derivatives of the standard functions', minutes: 20,
    idea: "f′(x) is the gradient of f at every x, and each standard function has a gradient function you can write down",
    canDo: 'Differentiate powers, roots, exponentials, logarithms and circular functions, and evaluate gradients exactly.',
    skill: SKILL_BY_ID['derivative-toolkit'].title,
    traps: 'Raising a negative power instead of lowering it; the sign on the derivative of cos; keeping the k in log_e(kx)',
    cambridge: `${CAMB}A to 9E`, jacaranda: '5.2 to 5.4',
    warmups: [preIndex, preExact],
    explore: {
      kind: 'gradient',
      predict: { prompt: 'Imagine a tangent sliding along $y = sin(x)$, and plotting its gradient at each x. Which graph will the gradients trace out?', options: ['$y = sin(x)$ again', '$y = cos(x)$', '$y = -cos(x)$', 'A straight line'], correct: 1, reveal: 'They trace $y = cos(x)$. At $x = 0$ sine climbs at its steepest, gradient 1, which is $cos(0)$. At the peak, $x = pi/2$, the tangent is flat: gradient 0, which is $cos(pi/2)$.' },
      fn: 'sin(x)', derivative: 'cos(x)', view: { x: [-6.5, 6.5], y: [-1.6, 1.6], dy: [-1.6, 1.6] },
      task: 'Drag the point along the curve from left to right. Watch the gradient trace build underneath.',
      notice: 'Wherever sine is flat, the trace crosses zero; wherever sine climbs fastest, the trace peaks. The gradient function of $sin(x)$ is $cos(x)$, and that only works in radians.',
    },
    learn: {
      keyIdea: "The derivative $f′(x)$ gives the gradient of the tangent at every point. Five results cover every standard function, and the derivative of a sum is the sum of the derivatives. Rewrite roots and fractions as powers before you start.",
      rule: "$d/dx(x^n) = n x^(n - 1)$; $d/dx(e^(kx)) = k e^(kx)$; $d/dx(ln(kx)) = 1/x$; $d/dx(sin(kx)) = k cos(kx)$; $d/dx(cos(kx)) = -k sin(kx)$; $d/dx(tan(kx)) = k/cos(kx)^2$",
      example: {
        question: 'Find $f′(x)$ where $f(x) = 4sqrt(x) - 3/x^2 + 2e^(3x)$.',
        steps: [
          { step: '$f(x) = 4x^(1/2) - 3x^(-2) + 2e^(3x)$', why: 'Index form, so the power rule applies to the first two terms.', deeper: 'The power rule is a statement about $x^n$. A root or a fraction hides the index; writing it out first is what prevents the most common errors with these terms.' },
          { step: '$d/dx(4x^(1/2)) = 2x^(-1/2)$', why: 'Bring down $1/2$, then $1/2 - 1 = -1/2$.' },
          { step: '$d/dx(-3x^(-2)) = 6x^(-3)$', why: 'Bring down $-2$: $-3 × -2 = 6$. Then $-2 - 1 = -3$.', deeper: 'Lowering a negative index makes it more negative. Writing $x^(-1)$ here is the slip examiners see most with reciprocal powers.' },
          { step: '$d/dx(2e^(3x)) = 6e^(3x)$', why: 'The exponential keeps its shape; the inner 3 comes out in front.' },
          { step: '$f′(x) = 2/sqrt(x) + 6/x^3 + 6e^(3x)$', why: 'Add the terms, and write negative powers as fractions.' },
        ],
      },
    },
    practice: [
      { level: 1, make: d1Power }, { level: 1, make: d1Roots },
      { level: 2, make: d1Std }, { level: 2, make: d1StdHard },
      { level: 3, make: d1Eval }, { level: 3, make: d1Solve },
    ],
    rival: {
      question: 'Find $f′(pi/3)$ where $f(x) = 2cos(x) + 4x$.',
      lines: ["$f′(x) = 2sin(x) + 4$", "$f′(pi/3) = 2sin(pi/3) + 4$", "$f′(pi/3) = 2 × sqrt(3)/2 + 4 = sqrt(3) + 4$"],
      slipLine: 0, slip: 'trig-sign', options: ['trig-sign', 'omit-inner', 'power-coefficient'],
      concession: 'You got me. Cosine differentiates to minus sine, so the first line should be $f′(x) = -2sin(x) + 4$. That one sign costs the answer mark, and everything after it inherits the error.',
      fixLine: "$f′(x) = -2sin(x) + 4$, so $f′(pi/3) = -sqrt(3) + 4 = 4 - sqrt(3)$.",
    },
    teach: {
      prompt: 'A classmate wrote $d/dx(ln(5x)) = 5/x$. Explain in two or three sentences why the answer is $1/x$.',
      points: [
        { id: 'laws', test: /(ln ?\(?5\)? ?\+ ?ln ?\(?x|log.{0,12}(5|five).{0,12}\+|split|log law|product law|constant|shift)/i, followUp: 'Is there a log law that splits $ln(5x)$ into two pieces? What happens to the piece without x?' },
        { id: 'chain', test: /(chain|inner|inside|5 ?\/ ?\(?5x|cancel)/i, followUp: 'How does the chain rule handle the 5 inside? Does it cancel with anything?' },
        { id: 'result', test: /(1 ?\/ ?x|one over x|same (gradient|derivative|slope))/i, followUp: 'So what is the derivative, and how does it compare with the derivative of $ln(x)$?' },
      ],
      model: 'By the log laws $ln(5x) = ln(5) + ln(x)$, and $ln(5)$ is a constant, which differentiates to 0. So the derivative is $1/x$, the same as for $ln(x)$. The chain rule agrees: $5/(5x) = 1/x$, because the 5 cancels.',
      keyRule: 'd/dx log_e(kx) = 1/x: log_e(kx) is log_e(x) shifted up by log_e(k).',
    },
    exam: [d1Exam1, d1Exam2],
  },
  {
    id: 'chain-rule', record: 'differentiation', number: 2, title: 'Chain rule', minutes: 20,
    idea: 'differentiate the outside, keep the inside, multiply by the derivative of the inside',
    canDo: 'Differentiate composite functions, including powers, roots, exponentials, logarithms and circular functions of other functions.',
    skill: SKILL_BY_ID['chain-rule'].title,
    traps: 'Leaving out the inner derivative; changing the inside as well as multiplying',
    cambridge: '9F', jacaranda: '5.3',
    warmups: [d1Std, d1Roots],
    explore: {
      kind: 'gradient',
      predict: { prompt: 'At $x = 0$, $y = sin(x)$ has gradient 1. What is the gradient of $y = sin(3x)$ at $x = 0$?', options: ['1', '3', '1/3', '0'], correct: 1, reveal: 'It is 3. $sin(3x)$ squeezes sine horizontally by a factor of 3, so it climbs three times as steeply. That factor of 3 is the derivative of the inside, $3x$.' },
      fn: 'sin(3x)', derivative: '3cos(3x)', view: { x: [-3.2, 3.2], y: [-1.6, 1.6], dy: [-3.6, 3.6] },
      task: 'Trace the tangent along $y = sin(3x)$. Watch the height of the gradient trace: $cos(x)$ would only reach 1.',
      notice: 'The trace has the shape of $cos(3x)$ but is three times as tall. The chain rule says exactly that: $d/dx(sin(3x)) = 3cos(3x)$. The inside changes three times as fast as x.',
    },
    learn: {
      keyIdea: 'A composite function has an outer function applied to an inner one. Its rate of change is the outer rate (with the inside kept as it is) times the inner rate: $dy/dx = dy/du × du/dx$.',
      rule: "$d/dx(f(g(x))) = f′(g(x)) × g′(x)$; in particular $d/dx(ln(g(x))) = g′(x)/g(x)$",
      example: {
        question: 'Differentiate $y = (3x^2 - 1)^4$.',
        steps: [
          { step: 'Let $u = 3x^2 - 1$, so $y = u^4$.', why: 'Name the inner function: the thing being raised to the power.', deeper: 'Picking the inner function is the whole skill. Ask: what would I calculate first if I had a number for x? That is the inside.' },
          { step: '$dy/du = 4u^3$ and $du/dx = 6x$', why: 'Each piece is a simple derivative on its own.' },
          { step: '$dy/dx = 4u^3 × 6x$', why: 'Chain rule: multiply the rates.', deeper: 'If u changes 6x times as fast as x, and y changes $4u^3$ times as fast as u, then y changes $4u^3 × 6x$ times as fast as x. Rates multiply along a chain.' },
          { step: '$dy/dx = 24x(3x^2 - 1)^3$', why: 'Put u back, numbers in front.' },
        ],
      },
    },
    practice: [
      { level: 1, make: c1Linear }, { level: 1, make: c2Trans },
      { level: 2, make: c3Root }, { level: 2, make: c2Trans },
      { level: 3, make: c4Nested }, { level: 3, make: c5Slope },
    ],
    rival: {
      question: 'Differentiate $y = e^(x^2 + 1)$.',
      lines: ['Let $u = x^2 + 1$, so $y = e^u$.', '$dy/du = e^u$', '$dy/dx = e^(x^2 + 1)$'],
      slipLine: 2, slip: 'omit-inner', options: ['omit-inner', 'exp-power', 'inner-differentiated'],
      concession: 'Fair. I set up $u$ and then never used $du/dx$. The answer is $2xe^(x^2 + 1)$. Leaving out the inner derivative is the chain rule slip examiners mention most.',
      fixLine: '$dy/dx = e^u × du/dx = 2xe^(x^2 + 1)$',
    },
    teach: {
      prompt: 'Explain to a classmate why $d/dx((2x + 1)^5)$ is $10(2x + 1)^4$ and not $5(2x + 1)^4$.',
      points: [
        { id: 'inner', test: /(inside|inner|2x ?\+ ?1|u ?=)/i, followUp: 'Which part is the inside function here?' },
        { id: 'derivative', test: /(derivative of (the )?(inside|inner|2x)|du ?\/ ?dx|times (by )?2|multiply (by )?2|× ?2|\* ?2|factor of 2|twice)/i, followUp: 'What is the derivative of the inside, and what do you do with it?' },
        { id: 'rate', test: /(faster|rate|as fast|chain|changes)/i, followUp: 'Why does multiplying by it make sense? Think about how fast the inside changes compared with x.' },
      ],
      model: 'The inside, $2x + 1$, has derivative 2, so it changes twice as fast as x. The chain rule multiplies the outer derivative $5(2x + 1)^4$ by that inner derivative, giving $10(2x + 1)^4$.',
      keyRule: 'Chain rule: outer derivative (inside unchanged) × inner derivative.',
    },
    exam: [c2Exam1, c2Exam2],
  },
  {
    id: 'product-quotient', record: 'differentiation', number: 3, title: 'Product and quotient rules', minutes: 22,
    idea: "(uv)′ = u′v + uv′, and (u/v)′ = (u′v − uv′)/v²",
    canDo: 'Differentiate products and quotients, combine them with the chain rule, and factorise the result ready to solve f′(x) = 0.',
    skill: SKILL_BY_ID['product-quotient'].title,
    traps: 'Multiplying the derivatives; subtracting the quotient rule numerator the wrong way round; forgetting to square v',
    cambridge: '9G to 9H', jacaranda: '5.4',
    warmups: [c1Linear, d1Std],
    explore: {
      kind: 'gradient',
      predict: { prompt: 'Is the derivative of $x sin(x)$ simply $1 × cos(x) = cos(x)$, the product of the two derivatives?', options: ['Yes', 'No: at $x = pi/2$ the gradient is 1, but $cos(pi/2) = 0$', 'Only for small x', 'Only when x is positive'], correct: 1, reveal: 'No. Trace it: at $x = pi/2$ the curve still rises with gradient 1, but the product of derivatives, $cos(pi/2)$, would say it is flat. The true derivative is $sin(x) + x cos(x)$.' },
      fn: 'x sin(x)', derivative: 'sin(x) + x cos(x)', view: { x: [-6.5, 6.5], y: [-5, 3], dy: [-7, 7] },
      task: 'Trace the tangent along $y = x sin(x)$. Its gradient is plotted below.',
      notice: 'The trace matches $sin(x) + x cos(x)$: one term for each factor taking its turn to change. Multiplying the derivatives would have given $cos(x)$, which misses the curve completely.',
    },
    learn: {
      keyIdea: 'When two changing quantities are multiplied, each one changes the product while the other holds still, and the two effects add: $d/dx(uv) = u′v + uv′$. The quotient rule follows from it, and the order of its numerator matters.',
      rule: "$d/dx(uv) = u′v + uv′$; $d/dx(u/v) = (u′v - uv′)/v^2$, derivative of the top first",
      example: {
        question: 'Differentiate $y = x^2e^(3x)$, and find where $dy/dx = 0$.',
        steps: [
          { step: '$u = x^2$, $v = e^(3x)$; $u′ = 2x$, $v′ = 3e^(3x)$', why: 'Name the factors and differentiate each.' },
          { step: '$dy/dx = 2xe^(3x) + 3x^2e^(3x)$', why: 'Product rule.', deeper: 'Picture a rectangle with sides u and v. Grow both a little: the extra area is a strip $u′v$ along one side plus a strip $uv′$ along the other. That is the product rule.' },
          { step: '$dy/dx = xe^(3x)(2 + 3x)$', why: 'Factorise: this is the form you need to solve.' },
          { step: '$dy/dx = 0$ when $x = 0$ or $x = -2/3$', why: '$e^(3x)$ is never zero, so one of the other factors must be.' },
        ],
      },
    },
    practice: [
      { level: 1, make: p1ExpProduct }, { level: 1, make: p2TrigProduct },
      { level: 2, make: p3Quotient }, { level: 2, make: p4QuotientT },
      { level: 3, make: p5ProductChain }, { level: 3, make: p6Stationary },
    ],
    rival: {
      question: 'Differentiate $y = (2x + 1)/(x - 3)$.',
      lines: ['$u = 2x + 1$, $u′ = 2$; $v = x - 3$, $v′ = 1$', '$dy/dx = (1 × (2x + 1) - 2(x - 3))/(x - 3)^2$', '$dy/dx = 7/(x - 3)^2$'],
      slipLine: 1, slip: 'quotient-order', options: ['quotient-order', 'quotient-square', 'product-of-derivatives'],
      concession: 'You caught it. I wrote $uv′ - u′v$, which flips the sign. It should be $u′v - uv′$, giving $-7/(x - 3)^2$. The graph is decreasing on each branch, so a positive derivative should have looked wrong.',
      fixLine: '$dy/dx = (2(x - 3) - 1 × (2x + 1))/(x - 3)^2 = -7/(x - 3)^2$',
    },
    teach: {
      prompt: 'A classmate says the derivative of $x^2 × x^3$ is $2x × 3x^2 = 6x^3$. Explain what goes wrong, in two or three sentences.',
      points: [
        { id: 'check', test: /(x\^?5|x ?⁵|5x\^?4|5x⁴|multiply (them|it) out|expand|simplif)/i, followUp: 'What do you get if you multiply $x^2 × x^3$ out first and then differentiate?' },
        { id: 'rule', test: /(product rule|u'? ?v ?\+|u′v|uv'|uv′|each (one|factor|part)|both (terms|parts)|add)/i, followUp: 'So what is the right rule for a product, and how does it work?' },
        { id: 'not', test: /(not (the )?product of|can't multiply|cannot multiply|doesn't work|does not work|wrong|isn't|is not)/i, followUp: 'So is the derivative of a product the product of the derivatives?' },
      ],
      model: 'Multiplying out first gives $x^5$, whose derivative is $5x^4$, not $6x^3$, so multiplying the derivatives is wrong. The product rule gives $2x × x^3 + x^2 × 3x^2 = 5x^4$: each factor takes a turn being differentiated, and the results add.',
      keyRule: '(uv)′ = u′v + uv′; (u/v)′ = (u′v − uv′)/v², top first.',
    },
    exam: [p3Exam1, p3Exam2],
  },
  {
    id: 'tangents-normals', record: 'differentiation', number: 4, title: 'Tangents and normals', minutes: 20,
    idea: "the tangent at x = a passes through (a, f(a)) with gradient f′(a); the normal is perpendicular to it",
    canDo: 'Find equations of tangents and normals, and use them to find intercepts and points with a given gradient.',
    skill: SKILL_BY_ID['tangents-normals'].title,
    traps: 'Using f′(x) instead of f′(a) as the gradient; using −f′(a) or 1/f′(a) for the normal',
    cambridge: '9I', jacaranda: '6.2',
    warmups: [t0Perp, p1ExpProduct],
    explore: {
      kind: 'gradient',
      predict: { prompt: 'On $y = x^3 - 3x$, how many points have a horizontal tangent?', options: ['None', 'One', 'Two', 'Three'], correct: 2, reveal: 'Two: $f′(x) = 3x^2 - 3$ is zero at $x = -1$ and $x = 1$, the turning points.' },
      fn: 'x^3 - 3x', derivative: '3x^2 - 3', view: { x: [-2.6, 2.6], y: [-4, 4], dy: [-4, 10] },
      task: 'Drag the point to find each place where the tangent is horizontal. The tangent line is drawn as you go.',
      notice: 'The tangent is horizontal exactly where the gradient trace crosses zero, at $x = -1$ and $x = 1$. Every tangent line is just a point $(a, f(a))$ and a gradient $f′(a)$.',
    },
    learn: {
      keyIdea: "A tangent is a straight line, so it needs one point and one number for its gradient. The point is $(a, f(a))$ from the function; the gradient is $f′(a)$, the derivative evaluated at a. The normal shares the point and has gradient $-1/f′(a)$.",
      rule: "Tangent: $y - f(a) = f′(a)(x - a)$. Normal: $y - f(a) = -1/f′(a) × (x - a)$",
      example: {
        question: 'Find the equations of the tangent and the normal to $y = x^3 - 2x$ at $x = 1$.',
        steps: [
          { step: 'Point: $f(1) = 1 - 2 = -1$, so $(1, -1)$', why: 'The point comes from f, not from f′.' },
          { step: "$f′(x) = 3x^2 - 2$, so $f′(1) = 1$", why: 'The gradient is a number: substitute before writing the line.', deeper: 'Leaving $f′(x)$ in the equation gives a curve, not a line. Exam reports flag this every year; substituting a first prevents it.' },
          { step: 'Tangent: $y + 1 = 1(x - 1)$, so $y = x - 2$', why: 'Point-gradient form, then rearrange.' },
          { step: 'Normal gradient: $-1/1 = -1$', why: 'Perpendicular gradients multiply to −1.' },
          { step: 'Normal: $y + 1 = -(x - 1)$, so $y = -x$', why: 'Same point, new gradient.' },
        ],
      },
    },
    practice: [
      { level: 1, make: t1Tangent }, { level: 1, make: t3Transcendental },
      { level: 2, make: t2Normal }, { level: 2, make: t4Parallel },
      { level: 3, make: t5Intercept }, { level: 3, make: t6NormalIntercept },
    ],
    rival: {
      question: 'Find the equation of the normal to $y = x^2 + 1$ at $x = 2$.',
      lines: ['Point: $(2, 5)$', "$dy/dx = 2x$, so the gradient at $x = 2$ is 4", 'Normal gradient: $-4$', '$y - 5 = -4(x - 2)$, so $y = -4x + 13$'],
      slipLine: 2, slip: 'normal-perpendicular', options: ['normal-perpendicular', 'tangent-gradient-function', 'tangent-point'],
      concession: 'Got me. I changed the sign but forgot to flip it. Perpendicular gradients multiply to −1, so the normal gradient is $-1/4$, and the normal is $y = -x/4 + 11/2$.',
      fixLine: 'Normal gradient: $-1/4$, so $y - 5 = -1/4 (x - 2)$, giving $y = -x/4 + 11/2$.',
    },
    teach: {
      prompt: 'Explain to a classmate how to find the equation of a tangent to a curve at $x = a$, and why you substitute a into $f′(x)$ before writing the line.',
      points: [
        { id: 'point', test: /(point|f ?\(a\)|coordinate|y-value|y value|\(a, ?f)/i, followUp: 'What point does the tangent go through, and how do you get its y-coordinate?' },
        { id: 'gradient', test: /(gradient|slope|f'|f′|derivative)/i, followUp: 'Where does the gradient come from?' },
        { id: 'number', test: /(number|straight|line|constant|curve|not.{0,10}x|substitut|plug)/i, followUp: 'Why must the gradient be a number, not something with x in it?' },
      ],
      model: 'Find the point $(a, f(a))$ using the function, and the gradient $f′(a)$ using the derivative. Substitute a into $f′(x)$ first, because a straight line has one number as its gradient; leaving x in would make a curve. Then use $y - f(a) = f′(a)(x - a)$.',
      keyRule: 'Tangent: point (a, f(a)), gradient f′(a). Normal: same point, gradient −1/f′(a).',
    },
    exam: [t4Exam1, t4Exam2],
  },
];

export const TRACK_BY_ID = Object.fromEntries(TRACKS.map((t) => [t.id, t])) as Record<DifferentiationTrackId, TrackContent>;

export const SOUNDCHECK: Template[] = [d1Roots, d1Std, c1Linear, c2Trans, p3Quotient, t1Tangent];
export const CHECKPOINT: Template[] = [d1Exam1, d1Eval, c2Exam1, p4QuotientT, p6Stationary, t4Exam1];
export const CHECKPOINT_MINUTES = 18;
export const CHECKPOINT_PASS = 0.75;

export const REPLAY_POOL: Record<DifferentiationTrackId, Template[]> = {
  'derivative-toolkit': [d1Roots, d1StdHard, d1Eval, d1Solve, d1Exam1],
  'chain-rule': [c1Linear, c3Root, c4Nested, c5Slope, c2Exam1],
  'product-quotient': [p2TrigProduct, p3Quotient, p4QuotientT, p5ProductChain, p6Stationary],
  'tangents-normals': [t2Normal, t3Transcendental, t4Parallel, t5Intercept, t6NormalIntercept],
};

export const ALL_TEMPLATES: Record<string, Template> = {
  preIndex, preExact, d1Power, d1Roots, d1Std, d1StdHard, d1Eval, d1Solve, d1Exam1, d1Exam2,
  c1Linear, c2Trans, c3Root, c4Nested, c5Slope, c2Exam1, c2Exam2,
  p1ExpProduct, p2TrigProduct, p3Quotient, p4QuotientT, p5ProductChain, p6Stationary, p3Exam1, p3Exam2,
  t0Perp, t1Tangent, t2Normal, t3Transcendental, t4Parallel, t5Intercept, t6NormalIntercept, t4Exam1, t4Exam2,
};
