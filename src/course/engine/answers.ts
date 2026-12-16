// Reading the answer formats that carry notation marks in VCE Methods: coordinates,
// intervals and sets of real numbers. Exam reports single these out every year
// (brackets, endpoint order, round brackets at infinity), so the readers keep enough
// detail to say exactly what is wrong.
import { ParseError, evaluate, normalise, parse } from './expr';

export interface Interval { lo: number; hi: number; loClosed: boolean; hiClosed: boolean }
export type SetValue =
  | ({ kind: 'interval' } & Interval)
  | { kind: 'reals' }
  | { kind: 'realsExcept'; points: number[] };

export type Read<T> = { ok: true; value: T } | { ok: false; message: string };

function splitTopLevel(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = '';
  for (const c of s) {
    if (c === '(' || c === '[' || c === '{') depth++;
    if (c === ')' || c === ']' || c === '}') depth--;
    if (c === ',' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += c;
  }
  parts.push(cur);
  return parts.map((p) => p.trim());
}

function value(text: string): number {
  const n = parse(text);
  return evaluate(n, {});
}

function readNumber(text: string): Read<number> {
  try {
    const v = value(text);
    if (Number.isNaN(v)) return { ok: false, message: `I can't work out "${text}" as a number.` };
    return { ok: true, value: v };
  } catch (e) {
    return { ok: false, message: e instanceof ParseError ? e.message : 'That number is not readable.' };
  }
}

export interface PointRead { x: number; y: number; brackets: 'round' | 'square' | 'none' }

/** "(3, −2)". Square brackets or none are read, but flagged: coordinates take round brackets. */
export function readPoint(input: string): Read<PointRead> {
  const s = normalise(input).trim();
  if (!s) return { ok: false, message: 'Type a point first, like (3, -2).' };
  let brackets: PointRead['brackets'] = 'none';
  let inner = s;
  if (s.startsWith('(') && s.endsWith(')')) { brackets = 'round'; inner = s.slice(1, -1); }
  else if (s.startsWith('[') && s.endsWith(']')) { brackets = 'square'; inner = s.slice(1, -1); }
  const parts = splitTopLevel(inner);
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { ok: false, message: 'A point needs two coordinates separated by a comma, like (3, -2).' };
  const x = readNumber(parts[0]);
  if (!x.ok) return x;
  const y = readNumber(parts[1]);
  if (!y.ok) return y;
  if (!Number.isFinite(x.value) || !Number.isFinite(y.value)) return { ok: false, message: 'Coordinates must be numbers.' };
  return { ok: true, value: { x: x.value, y: y.value, brackets } };
}

/** "[2, ∞)", "(−∞, 3]", "R", "R \ {1}". Reversed endpoints are read so they can be named. */
export function readSet(input: string): Read<SetValue> {
  const s = normalise(input).trim();
  if (!s) return { ok: false, message: 'Type a range first, like [2, ∞).' };
  if (/^(r|all real numbers|\(\s*-\s*inf\s*,\s*inf\s*\))$/i.test(s)) return { ok: true, value: { kind: 'reals' } };
  const except = /^r\s*\\\s*\{(.+)\}$/i.exec(s);
  if (except) {
    const pts: number[] = [];
    for (const part of splitTopLevel(except[1])) {
      const r = readNumber(part);
      if (!r.ok) return r;
      pts.push(r.value);
    }
    return { ok: true, value: { kind: 'realsExcept', points: pts } };
  }
  if (/[≤≥<>]/.test(s)) return { ok: false, message: 'Write it in interval notation, such as [3, ∞) or (−∞, 2).' };
  const open = s[0];
  const close = s.at(-1);
  if ((open !== '[' && open !== '(') || (close !== ']' && close !== ')')) {
    return { ok: false, message: 'Use interval notation: a bracket, two endpoints and a closing bracket, like (−∞, 2].' };
  }
  const parts = splitTopLevel(s.slice(1, -1));
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { ok: false, message: 'An interval needs two endpoints separated by a comma.' };
  const lo = readNumber(parts[0]);
  if (!lo.ok) return lo;
  const hi = readNumber(parts[1]);
  if (!hi.ok) return hi;
  return { ok: true, value: { kind: 'interval', lo: lo.value, hi: hi.value, loClosed: open === '[', hiClosed: close === ']' } };
}

const near = (a: number, b: number) => (a === b) || Math.abs(a - b) < 1e-9;

export type SetCompare = 'same' | 'brackets' | 'order' | 'infinityBracket' | 'different';

/** Compare a student's set with the target, naming notation slips separately from wrong values. */
export function compareSets(student: SetValue, target: SetValue): SetCompare {
  if (student.kind !== target.kind) {
    // (−∞, ∞) typed as an interval is the same as R.
    if (student.kind === 'interval' && target.kind === 'reals' && student.lo === -Infinity && student.hi === Infinity) {
      return student.loClosed || student.hiClosed ? 'infinityBracket' : 'same';
    }
    return 'different';
  }
  if (student.kind === 'reals') return 'same';
  if (student.kind === 'realsExcept' && target.kind === 'realsExcept') {
    const a = [...student.points].sort((x, y) => x - y);
    const b = [...target.points].sort((x, y) => x - y);
    return a.length === b.length && a.every((v, i) => near(v, b[i])) ? 'same' : 'different';
  }
  if (student.kind === 'interval' && target.kind === 'interval') {
    if (near(student.lo, target.hi) && near(student.hi, target.lo) && !near(target.lo, target.hi)) return 'order';
    if (!near(student.lo, target.lo) || !near(student.hi, target.hi)) return 'different';
    if ((!Number.isFinite(student.lo) && student.loClosed) || (!Number.isFinite(student.hi) && student.hiClosed)) return 'infinityBracket';
    if (student.loClosed !== target.loClosed || student.hiClosed !== target.hiClosed) return 'brackets';
    return 'same';
  }
  return 'different';
}

/** Course text for a set, for $…$ maths or plain display: [0, inf), R, R \ {2}. */
export function setText(v: SetValue): string {
  if (v.kind === 'reals') return 'R';
  if (v.kind === 'realsExcept') return `R \\ {${v.points.map(fmt).join(', ')}}`;
  return `${v.loClosed ? '[' : '('}${fmt(v.lo)}, ${fmt(v.hi)}${v.hiClosed ? ']' : ')'}`;
}

function fmt(v: number): string {
  if (v === Infinity) return 'inf';
  if (v === -Infinity) return '-inf';
  for (let q = 1; q <= 12; q++) {
    const p = Math.round(v * q);
    if (Math.abs(v * q - p) < 1e-9) return q === 1 ? String(p) : `${p}/${q}`;
  }
  return String(+v.toFixed(4));
}
