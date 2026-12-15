// Builders for expression trees, nice rational numbers, and the function families the
// Transformations record uses. Generated questions are built from these, so every
// answer, slip and worked step comes from the same verified source.
import { type Node, toText } from './expr';

export const num = (v: number): Node => (v < 0 ? { t: 'neg', a: { t: 'num', v: -v } } : { t: 'num', v });
export const sym = (name: string): Node => ({ t: 'sym', name });
export const X = sym('x');
export const add = (a: Node, b: Node): Node => ({ t: 'bin', op: '+', a, b });
export const sub = (a: Node, b: Node): Node => ({ t: 'bin', op: '-', a, b });
export const mul = (a: Node, b: Node, implicit = true): Node => ({ t: 'bin', op: '*', a, b, implicit });
export const div = (a: Node, b: Node): Node => ({ t: 'bin', op: '/', a, b });
export const pow = (a: Node, b: Node): Node => ({ t: 'bin', op: '^', a, b });
export const neg = (a: Node): Node => ({ t: 'neg', a });
export const call = (fn: string, ...args: Node[]): Node => ({ t: 'call', fn, args });
export const paren = (a: Node): Node => ({ t: 'group', open: '(', close: ')', items: [a] });
export const eq = (a: Node, b: Node): Node => ({ t: 'rel', op: '=', a, b });

/** Find p/q (q ≤ 12) for a number, or null if it is not a simple fraction. */
export function asFraction(v: number): [number, number] | null {
  for (let q = 1; q <= 12; q++) {
    const p = Math.round(v * q);
    if (Math.abs(v * q - p) < 1e-9) return [p, q];
  }
  return null;
}

/** A number as a tidy tree: 3, −2, 1/2, −2/3. */
export function rat(v: number): Node {
  const f = asFraction(v);
  if (!f || f[1] === 1) return num(Math.round(v * 1e6) / 1e6);
  const [p, q] = f;
  const node = div(num(Math.abs(p)), num(q));
  return p < 0 ? neg(node) : node;
}

/** A number as course text for $…$ maths: "3", "-2", "1/2". */
export function ratText(v: number): string {
  const f = asFraction(v);
  if (!f) return String(+v.toFixed(4));
  return f[1] === 1 ? String(f[0]) : `${f[0]}/${f[1]}`;
}

/** Unicode words for a number in prose: "3", "−2", "½" style kept simple as "1/2". */
export function ratWords(v: number): string {
  return ratText(v).replace('-', '−');
}

/** x − h written the way a student would: x, x − 3, x + 2. */
export function xMinus(h: number, x: Node = X): Node {
  if (Math.abs(h) < 1e-12) return x;
  return h > 0 ? sub(x, rat(h)) : add(x, rat(-h));
}

/** a·t + b for mapping notation, tidy: 2x − 1, −y + 4, x/3. */
export function linear(a: number, t: Node, b: number): Node {
  let core: Node;
  if (a === 1) core = t;
  else if (a === -1) core = neg(t);
  else {
    const f = asFraction(Math.abs(a));
    if (f && f[0] === 1 && f[1] > 1) core = div(t, num(f[1]));
    else core = mul(rat(Math.abs(a)), t);
    if (a < 0) core = neg(core);
  }
  if (Math.abs(b) < 1e-12) return core;
  return b > 0 ? add(core, rat(b)) : sub(core, rat(-b));
}

// ---------------------------------------------------------------- families

export type FamilyId = 'square' | 'cube' | 'sqrt' | 'recip' | 'recip2';

export interface Family {
  id: FamilyId;
  /** The rule of the parent graph, as course text. */
  rule: string;
  /** Builds F(u) for an inner expression u. */
  at: (u: Node) => Node;
  f: (x: number) => number;
  /** Range of the parent function. */
  range: { lo: number; hi: number; loClosed: boolean; hiClosed: boolean } | 'reals' | 'realsExcept0';
  asymptotes: boolean;
  /** A memorable point on the parent graph, for point-tracking questions. */
  point: [number, number];
}

export const FAMILIES: Record<FamilyId, Family> = {
  square: { id: 'square', rule: 'y = x^2', at: (u) => pow(u, num(2)), f: (x) => x * x, range: { lo: 0, hi: Infinity, loClosed: true, hiClosed: false }, asymptotes: false, point: [1, 1] },
  cube: { id: 'cube', rule: 'y = x^3', at: (u) => pow(u, num(3)), f: (x) => x * x * x, range: 'reals', asymptotes: false, point: [1, 1] },
  sqrt: { id: 'sqrt', rule: 'y = sqrt(x)', at: (u) => call('sqrt', u), f: (x) => (x < 0 ? NaN : Math.sqrt(x)), range: { lo: 0, hi: Infinity, loClosed: true, hiClosed: false }, asymptotes: false, point: [4, 2] },
  recip: { id: 'recip', rule: 'y = 1/x', at: (u) => div(num(1), u), f: (x) => (x === 0 ? NaN : 1 / x), range: 'realsExcept0', asymptotes: true, point: [1, 1] },
  recip2: { id: 'recip2', rule: 'y = 1/x^2', at: (u) => div(num(1), pow(u, num(2))), f: (x) => (x === 0 ? NaN : 1 / (x * x)), range: { lo: 0, hi: Infinity, loClosed: false, hiClosed: false }, asymptotes: true, point: [1, 1] },
};

/** Text of a tree for embedding in $…$ course strings (round-trips through the parser). */
export function tex(n: Node): string {
  return toText(n).replace(/−/g, '-').replace(/√/g, 'sqrt').replace(/π/g, 'pi').replace(/∞/g, 'inf').replace(/×/g, '*').replace(/′/g, "'");
}
