// Differentiation on the engine's own expression trees. The same differentiator also
// runs with one "buggy rule" switched on, so every common slip (the inner derivative
// left out, the wrong sign on cos, multiplying derivatives for a product …) has an exact
// wrong answer the checker can recognise and name. This is the classic bug-library
// approach to diagnosing errors, applied to the rules VCE students actually misuse.
import type { Node } from './expr';
import { evaluate, mentions } from './expr';
import type { SlipId } from '../content/types';

/** The rule mistakes the differentiator can make on purpose. */
export type Bug = Extract<SlipId,
  | 'power-up' | 'power-coefficient' | 'trig-sign' | 'log-k' | 'exp-power' | 'omit-inner'
  | 'inner-differentiated' | 'product-of-derivatives' | 'quotient-order' | 'quotient-square'>;

export const BUGS: Bug[] = [
  'power-up', 'power-coefficient', 'trig-sign', 'log-k', 'exp-power', 'omit-inner',
  'inner-differentiated', 'product-of-derivatives', 'quotient-order', 'quotient-square',
];

export class CalculusError extends Error {}

// ---------------------------------------------------------------- tidy constructors

const N = (v: number): Node => (v < 0 ? { t: 'neg', a: { t: 'num', v: -v } } : { t: 'num', v });
const numVal = (n: Node): number | null => {
  const s = unwrap(n);
  if (s.t === 'num') return s.v;
  if (s.t === 'neg') { const v = numVal(s.a); return v === null ? null : -v; }
  return null;
};

export function unwrap(n: Node): Node {
  return n.t === 'group' && n.open === '(' && n.close === ')' && n.items.length === 1 ? unwrap(n.items[0]) : n;
}

const isConst = (n: Node) => !mentions(n, 'x');

function sAdd(a: Node, b: Node): Node {
  const va = numVal(a);
  const vb = numVal(b);
  if (va === 0) return b;
  if (vb === 0) return a;
  if (va !== null && vb !== null) return N(va + vb);
  const ub = unwrap(b);
  if (ub.t === 'neg') return { t: 'bin', op: '-', a, b: ub.a };
  return { t: 'bin', op: '+', a, b };
}

function sSub(a: Node, b: Node): Node {
  const vb = numVal(b);
  if (vb !== null) return sAdd(a, N(-vb));
  if (numVal(a) === 0) return sNeg(b);
  const ub = unwrap(b);
  if (ub.t === 'neg') return { t: 'bin', op: '+', a, b: ub.a };
  return { t: 'bin', op: '-', a, b };
}

function sNeg(a: Node): Node {
  const v = numVal(a);
  if (v !== null) return N(-v);
  const u = unwrap(a);
  if (u.t === 'neg') return u.a;
  return { t: 'neg', a };
}

function sMul(a: Node, b: Node): Node {
  const va = numVal(a);
  const vb = numVal(b);
  if (va === 0 || vb === 0) return N(0);
  if (va === 1) return b;
  if (vb === 1) return a;
  if (va === -1) return sNeg(b);
  if (vb === -1) return sNeg(a);
  if (va !== null && vb !== null) return N(va * vb);
  // Keep numbers at the front: 3 × (x stuff), and fold 2 × (3 × u) into 6u.
  if (vb !== null) return sMul(b, a);
  const ub = unwrap(b);
  if (va !== null && ub.t === 'bin' && ub.op === '*' && numVal(ub.a) !== null) return sMul(N(va * numVal(ub.a)!), ub.b);
  if (va !== null && va < 0) return sNeg(sMul(N(-va), b));
  const ua = unwrap(a);
  if (ua.t === 'neg') return sNeg(sMul(ua.a, b));
  if (ub.t === 'neg') return sNeg(sMul(a, ub.a));
  return { t: 'bin', op: '*', a, b, implicit: true };
}

function sDiv(a: Node, b: Node): Node {
  const vb = numVal(b);
  if (vb === 1) return a;
  if (numVal(a) === 0) return N(0);
  return { t: 'bin', op: '/', a, b };
}

function sPow(a: Node, n: number): Node {
  if (n === 1) return a;
  if (n === 0) return N(1);
  return { t: 'bin', op: '^', a, b: N(n) };
}

const call = (fn: string, u: Node): Node => ({ t: 'call', fn, args: [u] });
const E: Node = { t: 'sym', name: 'e' };
const X: Node = { t: 'sym', name: 'x' };

/** Is u exactly k·x for a constant k (so log_e(u) = log_e(k) + log_e(x))? */
function linearThroughOrigin(u: Node): number | null {
  if (!mentions(u, 'x')) return null;
  const at = (x: number) => evaluate(u, { x });
  const k = at(1);
  if (!Number.isFinite(k) || Math.abs(at(0)) > 1e-12) return null;
  for (const x of [-2.5, 0.7, 3.1]) if (Math.abs(at(x) - k * x) > 1e-9) return null;
  return k;
}

// ---------------------------------------------------------------- differentiation

/**
 * d/dx of an expression in x. With `bug` set, one rule is applied the way students
 * commonly misapply it, everywhere it occurs. Throws CalculusError for anything outside
 * Methods (such as a variable base raised to a variable power).
 */
export function derivative(n: Node, bug?: Bug): Node {
  const d = (m: Node) => derivative(m, bug);
  const chain = (outer: Node, u: Node, innerBug = true): Node => {
    if (bug === 'omit-inner') return outer;
    if (innerBug && bug === 'inner-differentiated' && mentions(u, 'x') && unwrap(u).t !== 'sym') return sMul(substituteX(outer, u, d(u)), d(u));
    return sMul(d(u), outer);
  };
  switch (n.t) {
    case 'num': return N(0);
    case 'sym': return n.name === 'x' ? N(1) : N(0);
    case 'group':
      if (n.items.length === 1 && n.open === '(') return d(n.items[0]);
      throw new CalculusError('Cannot differentiate a list or interval.');
    case 'neg': return sNeg(d(n.a));
    case 'rel': throw new CalculusError('Cannot differentiate an equation.');
    case 'bin': {
      const { a, b } = n;
      switch (n.op) {
        case '+': return sAdd(d(a), d(b));
        case '-': return sSub(d(a), d(b));
        case '*': {
          if (isConst(a)) return sMul(a, d(b));
          if (isConst(b)) return sMul(b, d(a));
          if (bug === 'product-of-derivatives') return sMul(d(a), d(b));
          return sAdd(sMul(d(a), b), sMul(a, d(b)));
        }
        case '/': {
          if (isConst(b)) return sDiv(d(a), b);
          if (isConst(a)) {
            // k / v: a quotient all the same, so the quotient-rule slips apply here too.
            const num = sNeg(sMul(a, d(b)));
            if (bug === 'quotient-order') return sDiv(sNeg(num), sPow(b, 2));
            if (bug === 'quotient-square') return sDiv(num, b);
            return sDiv(num, sPow(b, 2));
          }
          const top = bug === 'quotient-order' ? sSub(sMul(a, d(b)), sMul(d(a), b)) : sSub(sMul(d(a), b), sMul(a, d(b)));
          if (bug === 'product-of-derivatives') return sDiv(d(a), d(b));
          return sDiv(top, bug === 'quotient-square' ? b : sPow(b, 2));
        }
        case '^': {
          const ua = unwrap(a);
          if (ua.t === 'sym' && ua.name === 'e') {
            if (!mentions(b, 'x')) return N(0);
            if (bug === 'exp-power') return sMul(b, { t: 'bin', op: '^', a: E, b: sSub(b, N(1)) });
            return chain(n, b);
          }
          if (mentions(b, 'x')) throw new CalculusError('A variable index needs a base of e in Methods.');
          if (!mentions(a, 'x')) return N(0);
          const k = evaluate(b);
          if (!Number.isFinite(k)) throw new CalculusError('The index must be a number.');
          const lowered = bug === 'power-up' ? k + 1 : k - 1;
          const coef = bug === 'power-coefficient' ? 1 : k;
          return chain(sMul(N(coef), sPow(a, lowered)), a, false);
        }
      }
      throw new CalculusError('Unknown operation.');
    }
    case 'call': {
      const u = n.args[0];
      if (!mentions(u, 'x')) return N(0);
      switch (n.fn) {
        case 'sqrt': return derivative({ t: 'bin', op: '^', a: u, b: N(0.5) }, bug);
        case 'cbrt': return derivative({ t: 'bin', op: '^', a: u, b: { t: 'bin', op: '/', a: N(1), b: N(3) } }, bug);
        case 'sin': return chain(bug === 'trig-sign' ? sNeg(call('cos', u)) : call('cos', u), u);
        case 'cos': return chain(bug === 'trig-sign' ? call('sin', u) : sNeg(call('sin', u)), u);
        case 'tan': return chain(sDiv(N(1), sPow(call('cos', u), 2)), u);
        case 'exp': return bug === 'exp-power' ? sMul(u, call('exp', sSub(u, N(1)))) : chain(n, u);
        case 'ln': case 'log': {
          if (bug === 'log-k') {
            const k = linearThroughOrigin(u);
            if (k !== null && k !== 1) return sDiv(N(k), X);
          }
          return chain(sDiv(N(1), u), u);
        }
      }
      throw new CalculusError(`Cannot differentiate ${n.fn} in Methods.`);
    }
  }
}

/** Replace every occurrence of the inner expression `u` inside `outer` with `by`. */
function substituteX(outer: Node, u: Node, by: Node): Node {
  const same = (p: Node, q: Node) => JSON.stringify(unwrap(p)) === JSON.stringify(unwrap(q));
  const go = (m: Node): Node => {
    if (same(m, u)) return { t: 'group', open: '(', close: ')', items: [by] };
    switch (m.t) {
      case 'neg': return { ...m, a: go(m.a) };
      case 'bin': return { ...m, a: go(m.a), b: go(m.b) };
      case 'call': return { ...m, args: m.args.map(go) };
      case 'group': return { ...m, items: m.items.map(go) };
      case 'rel': return { ...m, a: go(m.a), b: go(m.b) };
      default: return m;
    }
  };
  return go(outer);
}

/** Every distinct slip answer for f′, keyed by the slip that produces it. */
export function buggyDerivatives(f: Node, bugs: Bug[] = BUGS): { slip: Bug; node: Node }[] {
  const out: { slip: Bug; node: Node }[] = [];
  for (const bug of bugs) {
    try { out.push({ slip: bug, node: derivative(f, bug) }); } catch { /* the bug does not apply */ }
  }
  return out;
}

/** f′(a) as a number. */
export function slopeAt(f: Node, a: number): number {
  return evaluate(derivative(f), { x: a });
}

export { X as xNode };
