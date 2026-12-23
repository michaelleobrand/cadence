// Is a typed value finished? Exam 1 asks for exact, evaluated answers, so restating the
// question ("sin(π/4)") or leaving sums undone ("(4 − 2)^2") earns nothing, even though
// it has the right value.
//
// The check looks only at how the value is written, never at whether it is right, so its
// message can be shown in an exam check without giving anything away. It is deliberately
// lenient about surds and fractions that could be tidier (√8, 6/4): VCAA accepts them.
import { type Node, evaluate } from './expr';

export type Unfinished = 'trig' | 'arithmetic' | 'log';

export const UNFINISHED_NOTE: Record<Unfinished, string> = {
  trig: 'Work it out: give the exact value, with no sin, cos or tan left in it.',
  arithmetic: 'Finish the arithmetic: give one simplified value.',
  log: 'Simplify the logarithm or power of e first.',
};

const strip = (n: Node): Node => (n.t === 'group' && n.items.length === 1 && n.open === '(' ? strip(n.items[0]) : n);

const isInteger = (n: Node): boolean => {
  const m = strip(n);
  return (m.t === 'num' && Number.isInteger(m.v)) || (m.t === 'neg' && isInteger(m.a));
};

/** Built only from numbers and + − × ÷ and whole powers. */
function isRational(n: Node): boolean {
  const m = strip(n);
  switch (m.t) {
    case 'num': return true;
    case 'neg': return isRational(m.a);
    case 'bin': return isRational(m.a) && isRational(m.b) && (m.op !== '^' || Number.isInteger(evaluate(m.b)));
    default: return false;
  }
}

/** A single number, or one fraction of two numbers. */
function isSingleRational(n: Node): boolean {
  const m = strip(n);
  if (m.t === 'num') return true;
  if (m.t === 'neg') return isSingleRational(m.a);
  return m.t === 'bin' && m.op === '/' && isInteger(m.a) && isInteger(m.b);
}

/** The first thing left undone in a value, or null when it is finished. */
export function unfinished(n: Node): Unfinished | null {
  const m = strip(n);
  if (isRational(m)) return isSingleRational(m) ? null : 'arithmetic';
  switch (m.t) {
    case 'neg': return unfinished(m.a);
    case 'call': {
      if (['sin', 'cos', 'tan', 'sec', 'cosec', 'cot'].includes(m.fn)) return 'trig';
      const u = strip(m.args[0]);
      const inner = unfinished(u);
      if (inner) return inner;
      const v = evaluate(u);
      if ((m.fn === 'sqrt' || m.fn === 'cbrt') && Number.isInteger(v)) {
        const root = m.fn === 'sqrt' ? Math.sqrt(v) : Math.cbrt(v);
        return Math.abs(root - Math.round(root)) < 1e-12 ? 'arithmetic' : null;
      }
      if (m.fn === 'ln' || m.fn === 'log') return isWholePowerOfE(u) ? 'log' : null;
      if (m.fn === 'abs') return 'arithmetic';
      return null;
    }
    case 'bin': {
      const base = strip(m.a);
      if (m.op === '^' && base.t === 'sym' && base.name === 'e') {
        const k = strip(m.b);
        if (k.t === 'num' && k.v === 0) return 'log';
        if (k.t === 'call' && (k.fn === 'ln' || k.fn === 'log')) return 'log';
      }
      return unfinished(m.a) ?? unfinished(m.b);
    }
    default: return null;
  }
}

/** log_e of 1, e, e², 1/e and so on is a whole number, so it should be written as one. */
function isWholePowerOfE(u: Node): boolean {
  const k = Math.log(evaluate(u));
  return Number.isFinite(k) && Math.abs(k - Math.round(k)) < 1e-12;
}

/** Does the text use a decimal? Used to tell a rounded value from an exact one. */
export const hasDecimal = (text: string) => /\d\.\d|(^|\D)\.\d/.test(text);

/**
 * Does the text use a decimal with more than four places? A shorter one that agrees with
 * an exact value to nine places cannot be a rounding of it: 1.5π and √0.75 are exact.
 */
export const hasLongDecimal = (text: string) => /\.\d{5,}/.test(text);

/** Can this value be written exactly with a few decimal places (0.5, −1.25)? */
export const terminates = (v: number) => Math.abs(v * 1e4 - Math.round(v * 1e4)) < 1e-9;
