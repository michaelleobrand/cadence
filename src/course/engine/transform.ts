// Transformations of graphs, as VCE Methods states them. Every dilation, reflection and
// translation in the study design maps (x, y) to (p·x + q, r·y + s), so a sequence of
// them composes into one such map. That gives exact answers for image rules, image
// points, mapping notation and "any valid sequence" checking.
import { type Node, equivalent } from './expr';
import { type Family, FAMILIES, type FamilyId, X, add, div, linear, mul, neg, num, paren, rat, ratText, sub, sym, xMinus, asFraction } from './build';

export type Step =
  | { kind: 'dilate'; from: 'x-axis' | 'y-axis'; factor: number }
  | { kind: 'reflect'; in: 'x-axis' | 'y-axis' }
  | { kind: 'translate'; axis: 'x' | 'y'; by: number };

/** x′ = p·x + q, y′ = r·y + s */
export interface Affine { p: number; q: number; r: number; s: number }

export const IDENTITY: Affine = { p: 1, q: 0, r: 1, s: 0 };

export function stepMap(st: Step): Affine {
  switch (st.kind) {
    case 'dilate': return st.from === 'x-axis' ? { p: 1, q: 0, r: st.factor, s: 0 } : { p: st.factor, q: 0, r: 1, s: 0 };
    case 'reflect': return st.in === 'x-axis' ? { p: 1, q: 0, r: -1, s: 0 } : { p: -1, q: 0, r: 1, s: 0 };
    case 'translate': return st.axis === 'x' ? { p: 1, q: st.by, r: 1, s: 0 } : { p: 1, q: 0, r: 1, s: st.by };
  }
}

/** Apply `first`, then `next`. (Never export a function called `then`: it makes the module a thenable.) */
export function followedBy(first: Affine, next: Affine): Affine {
  return { p: next.p * first.p, q: next.p * first.q + next.q, r: next.r * first.r, s: next.r * first.s + next.s };
}

export function compose(steps: Step[]): Affine {
  return steps.reduce<Affine>((m, st) => followedBy(m, stepMap(st)), IDENTITY);
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
export const sameMap = (a: Affine, b: Affine) => near(a.p, b.p) && near(a.q, b.q) && near(a.r, b.r) && near(a.s, b.s);

export function mapPoint(m: Affine, [x, y]: [number, number]): [number, number] {
  return [m.p * x + m.q, m.r * y + m.s];
}

/** A valid step: dilation factors must be positive and translations non-zero. */
export function validStep(st: Step): boolean {
  if (st.kind === 'dilate') return Number.isFinite(st.factor) && st.factor > 0;
  if (st.kind === 'translate') return Number.isFinite(st.by) && st.by !== 0;
  return true;
}

// ---------------------------------------------------------------- wording

const unitWord = (v: number) => (near(Math.abs(v), 1) ? 'unit' : 'units');

/** VCAA wording with $…$ maths, e.g. "a dilation by a factor of $1/2$ from the $y$-axis". */
export function describeStep(st: Step): string {
  switch (st.kind) {
    case 'dilate': return `a dilation by a factor of $${ratText(st.factor)}$ from the $${st.from[0]}$-axis`;
    case 'reflect': return `a reflection in the $${st.in[0]}$-axis`;
    case 'translate': return `a translation of $${ratText(Math.abs(st.by))}$ ${unitWord(st.by)} in the ${st.by > 0 ? 'positive' : 'negative'} direction of the $${st.axis}$-axis`;
  }
}

/** Short everyday wording: "3 units right", "2 units down", "stretch ×2 from the x-axis". */
export function shortStep(st: Step): string {
  switch (st.kind) {
    case 'dilate': return `dilate by $${ratText(st.factor)}$ from the $${st.from[0]}$-axis`;
    case 'reflect': return `reflect in the $${st.in[0]}$-axis`;
    case 'translate': {
      const dir = st.axis === 'x' ? (st.by > 0 ? 'right' : 'left') : st.by > 0 ? 'up' : 'down';
      return `$${ratText(Math.abs(st.by))}$ ${unitWord(st.by)} ${dir}`;
    }
  }
}

export function describeSequence(steps: Step[]): string {
  const parts = steps.map(describeStep);
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')}, then ${parts.at(-1)}`;
}

// ---------------------------------------------------------------- rules

/** Inner expression (x − q)/p written as n(x − h): x − 3, 2(x + 1), (x − 4)/3, −(x − 1). */
export function innerNode(m: Affine, x: Node = X): Node {
  const n = 1 / m.p;
  const h = m.q;
  const base = xMinus(h, x);
  if (near(n, 1)) return base;
  if (near(n, -1)) return neg(h === 0 ? base : paren(base));
  const wrapped = h === 0 ? base : paren(base);
  const absN = Math.abs(n);
  const f = asFraction(absN);
  let core: Node;
  if (Number.isInteger(Math.round(absN * 1e9) / 1e9) && near(absN, Math.round(absN))) core = mul(num(Math.round(absN)), wrapped);
  else if (f && f[0] === 1) core = div(h === 0 ? x : paren(base), num(f[1]));
  else core = mul(rat(absN), wrapped);
  return n < 0 ? neg(core) : core;
}

/** The image of y = F(x) under the map: y = r·F((x − q)/p) + s, tidily printed. */
export function imageNode(family: Family | FamilyId, m: Affine): Node {
  const fam = typeof family === 'string' ? FAMILIES[family] : family;
  let core = fam.at(innerNode(m));
  if (near(m.r, -1)) core = neg(core);
  else if (!near(m.r, 1)) {
    const a = Math.abs(m.r);
    core = mul(rat(a), core);
    if (m.r < 0) core = neg(core);
  }
  if (near(m.s, 0)) return core;
  return m.s > 0 ? add(core, rat(m.s)) : sub(core, rat(-m.s));
}

/** The image of a generic y = f(x): y = a f(n(x − h)) + k. */
export function genericImageNode(m: Affine): Node {
  const generic: Family = { ...FAMILIES.cube, at: (u) => ({ t: 'call', fn: 'f', args: [u] }) };
  return imageNode(generic, m);
}

export function imageFn(family: Family | FamilyId, m: Affine): (x: number) => number {
  const fam = typeof family === 'string' ? FAMILIES[family] : family;
  return (x: number) => m.r * fam.f((x - m.q) / m.p) + m.s;
}

/** Mapping notation (x, y) → (p x + q, r y + s), as two tidy trees. */
export function mappingNodes(m: Affine): { x: Node; y: Node } {
  return { x: linear(m.p, sym('x'), m.q), y: linear(m.r, sym('y'), m.s) };
}

/**
 * Do two step sequences send the parent graph to the same image? This is the test for
 * "describe a sequence of transformations": any order or alternative that lands on the
 * same graph is right (y = 4x² is a dilation from the x-axis or from the y-axis).
 */
export function sameImage(family: FamilyId | 'generic', a: Affine, b: Affine): boolean {
  if (family === 'generic') return sameMap(a, b);
  return equivalent(imageNode(family, a), imageNode(family, b));
}

/** Every image of the parent's range under y → r·y + s, for range questions. */
export function imageRange(family: FamilyId, m: Affine): { lo: number; hi: number; loClosed: boolean; hiClosed: boolean } | 'reals' | { except: number } {
  const range = FAMILIES[family].range;
  if (range === 'reals') return 'reals';
  if (range === 'realsExcept0') return { except: m.s };
  const ends = [
    { v: m.r * range.lo + m.s, closed: range.loClosed },
    { v: m.r * range.hi + m.s, closed: range.hiClosed },
  ].map((e) => ({ v: Number.isNaN(e.v) ? 0 : e.v, closed: Number.isFinite(e.v) && e.closed }));
  const [a, b] = ends[0].v <= ends[1].v ? ends : [ends[1], ends[0]];
  return { lo: a.v, hi: b.v, loClosed: a.closed, hiClosed: b.closed };
}

/** Steps written out in the conventional order: dilations, reflections, translations. */
export function standardSteps(m: Affine): Step[] {
  const steps: Step[] = [];
  if (!near(Math.abs(m.r), 1)) steps.push({ kind: 'dilate', from: 'x-axis', factor: Math.abs(m.r) });
  if (!near(Math.abs(m.p), 1)) steps.push({ kind: 'dilate', from: 'y-axis', factor: Math.abs(m.p) });
  if (m.r < 0) steps.push({ kind: 'reflect', in: 'x-axis' });
  if (m.p < 0) steps.push({ kind: 'reflect', in: 'y-axis' });
  if (!near(m.q, 0)) steps.push({ kind: 'translate', axis: 'x', by: m.q });
  if (!near(m.s, 0)) steps.push({ kind: 'translate', axis: 'y', by: m.s });
  return steps;
}
