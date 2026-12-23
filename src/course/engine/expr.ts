// A small maths language for VCE Methods: parse what students type (and what the course
// writes), evaluate it, compare two expressions as functions, and print them back.
// It deliberately covers school notation only: numbers, x and y, + − × ÷ and powers,
// implicit multiplication (2x, 3(x − 1)), roots, |x|, a few functions, a generic f(x),
// and, for display, coordinates, intervals, equations and mapping arrows.

export type BinOp = '+' | '-' | '*' | '/' | '^';
export type RelOp = '=' | '<' | '>' | '≤' | '≥' | '→' | '≠';

export type Node =
  | { t: 'num'; v: number }
  | { t: 'sym'; name: string }
  | { t: 'neg'; a: Node }
  | { t: 'bin'; op: BinOp; a: Node; b: Node; implicit?: boolean }
  | { t: 'call'; fn: string; args: Node[] }
  | { t: 'group'; open: '(' | '['; close: ')' | ']'; items: Node[] }
  | { t: 'rel'; op: RelOp; a: Node; b: Node };

export class ParseError extends Error {
  constructor(message: string, readonly pos: number) {
    super(message);
  }
}

/** Functions students may type. `f` and `g` stand for any function. */
export const KNOWN_FUNCTIONS = ['sqrt', 'cbrt', 'abs', 'sin', 'cos', 'tan', 'sec', 'cosec', 'cot', 'ln', 'log', 'exp'] as const;
const CIRCULAR = ['sin', 'cos', 'tan', 'sec', 'cosec', 'cot'];
/** Functions written as a name, where a power after the bracket is easy to misread. */
const NAMED = [...CIRCULAR, 'ln', 'log'];
const GENERIC_FUNCTIONS = ['f', 'g'];
const WORDS = [...KNOWN_FUNCTIONS, 'infinity', 'inf', 'pi'].sort((a, b) => b.length - a.length);

type Tok =
  | { k: 'num'; v: number; p: number }
  | { k: 'id'; v: string; p: number }
  | { k: 'op'; v: string; p: number };

const VULGAR: Record<string, string> = { '½': '1/2', '¼': '1/4', '¾': '3/4', '⅓': '1/3', '⅔': '2/3' };
const SUPERSCRIPTS = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/** Turn typed or pasted maths into plain ASCII-ish text the tokenizer understands. */
export function normalise(input: string): string {
  return input
    .replace(/[−–—]/g, '-')
    .replace(/[×·⋅∙]/g, '*')
    .replace(/[÷⁄∕]/g, '/')
    .replace(/[⁻⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (run) => {
      const n = [...run].map((c) => (c === '⁻' ? '-' : SUPERSCRIPTS.indexOf(c))).join('');
      return n.startsWith('-') ? `^(${n})` : `^${n} `;
    })
    // 2½ is two and a half, not 2 × ½.
    .replace(/(\d+)?\s*([½¼¾⅓⅔])/g, (_, whole: string | undefined, c: string) => `(${whole ? `${whole}+` : ''}${VULGAR[c]})`)
    .replace(/csc/gi, 'cosec')
    .replace(/√/g, 'sqrt')
    .replace(/∛/g, 'cbrt')
    .replace(/π/g, 'pi')
    .replace(/∞/g, 'inf')
    .replace(/->/g, '→')
    .replace(/<=/g, '≤')
    .replace(/>=/g, '≥')
    .replace(/!=/g, '≠')
    .replace(/\*\*/g, '^')
    .replace(/′/g, "'")
    .replace(/ℝ/g, 'R')
    // VCE writes the natural log as log_e; students type loge or log_e.
    .replace(/log_?e(?=[\s(]|$)/g, 'ln');
}

function tokenize(src: string): Tok[] {
  const s = normalise(src);
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ' ' || c === '\t' || c === '\n') { i++; continue; }
    if (/[0-9.]/.test(c)) {
      const m = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
      if (!m) throw new ParseError('Unexpected "."', i);
      out.push({ k: 'num', v: Number(m[1]), p: i });
      i += m[1].length;
      continue;
    }
    if (/[a-zA-Z]/.test(c)) {
      const rest = s.slice(i);
      const word = WORDS.find((w) => rest.toLowerCase().startsWith(w));
      if (word) {
        out.push({ k: 'id', v: word === 'infinity' ? 'inf' : word, p: i });
        i += word.length;
        continue;
      }
      let name = c;
      i++;
      while (s[i] === "'") { name += "'"; i++; }
      out.push({ k: 'id', v: name, p: i - name.length });
      continue;
    }
    if ('+-*/^()[],=<>≤≥→≠|{}\\_'.includes(c)) {
      out.push({ k: 'op', v: c, p: i });
      i++;
      continue;
    }
    throw new ParseError(`I can't read "${c}"`, i);
  }
  return out;
}

const PREC: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 4 };
const UNARY = 3;

/**
 * Typed maths loses the layout that paper keeps, so some lines can be read two ways.
 * With no options set, the parser uses the strict calculator reading. Each option turns
 * on the other reading a student may have meant; `readings` uses them to find out
 * whether a "wrong" line is really a line Cadence misread.
 */
interface Reading {
  /** e^2x as e^(2x), not (e^2)x. */
  looseIndex?: boolean;
  /** 1/2x as 1/(2x), not (1/2)x. */
  looseSlash?: boolean;
  /** sin x/2 as sin(x/2), not sin(x)/2. */
  argTakesSlash?: boolean;
  /** sin x(x + 1) as sin(x(x + 1)), not sin(x)(x + 1). */
  argTakesBracket?: boolean;
  /** √2x as √2 x, not √(2x). */
  tightRoot?: boolean;
  /** x^1/2 as x^(1/2), not (x^1)/2. */
  indexTakesSlash?: boolean;
  /** cos(3x + 1)^2 as cos((3x + 1)^2), not (cos(3x + 1))^2. On paper it can mean either. */
  argTakesPower?: boolean;
}

class Parser {
  private i = 0;
  private absDepth = 0;
  constructor(private readonly toks: Tok[], private readonly display: boolean, private readonly reading: Reading = {}) {}

  private peek(): Tok | undefined { return this.toks[this.i]; }
  private next(): Tok | undefined { return this.toks[this.i++]; }
  private isOp(v: string, t = this.peek()) { return !!t && t.k === 'op' && t.v === v; }
  private pos() { return this.peek()?.p ?? (this.toks.at(-1)?.p ?? 0) + 1; }
  private expect(v: string) {
    if (!this.isOp(v)) throw new ParseError(`Expected "${v}"`, this.pos());
    this.i++;
  }
  done() { return this.i >= this.toks.length; }

  parseTop(): Node {
    const n = this.display ? this.parseArrow() : this.parseExpr(0);
    if (!this.done()) throw new ParseError('Something extra at the end', this.pos());
    return n;
  }

  private parseArrow(): Node {
    let a = this.parseRel();
    while (this.isOp('→')) { this.i++; a = { t: 'rel', op: '→', a, b: this.parseRel() }; }
    return a;
  }

  private parseRel(): Node {
    let a = this.parseExpr(0);
    for (;;) {
      const t = this.peek();
      if (t && t.k === 'op' && ['=', '<', '>', '≤', '≥', '≠'].includes(t.v)) {
        this.i++;
        a = { t: 'rel', op: t.v as RelOp, a, b: this.parseExpr(0) };
      } else return a;
    }
  }

  private startsPrimary(t: Tok | undefined): boolean {
    if (!t) return false;
    if (t.k === 'num' || t.k === 'id') return true;
    if (t.k === 'op' && (t.v === '(' || t.v === '[' || t.v === '{' || t.v === '\\')) return t.v === '(';
    if (t.k === 'op' && t.v === '|') return this.absDepth === 0;
    return false;
  }

  parseExpr(min: number): Node {
    let left = this.parsePrefix();
    for (;;) {
      const t = this.peek();
      if (t && t.k === 'op' && t.v in PREC) {
        const p = PREC[t.v];
        if (p < min) break;
        this.i++;
        let right = this.parseExpr(t.v === '^' ? p : p + 1);
        if (t.v === '^' && this.reading.indexTakesSlash && this.isOp('/') && this.toks[this.i + 1]?.k === 'num' && !symbols(right).size) {
          this.i++;
          right = { t: 'bin', op: '/', a: right, b: this.parsePrefix() };
        }
        const loose = (t.v === '^' && this.reading.looseIndex) || (t.v === '/' && this.reading.looseSlash);
        while (loose && this.startsPrimary(this.peek())) right = { t: 'bin', op: '*', a: right, b: this.parseExpr(PREC['*'] + 1), implicit: true };
        left = { t: 'bin', op: t.v as BinOp, a: left, b: right };
        continue;
      }
      // Implicit multiplication: 2x, 3(x - 1), x sqrt(x), (x + 1)(x - 1).
      if (PREC['*'] >= min && this.startsPrimary(t) && !(t!.k === 'num' && left.t === 'num')) {
        const right = this.parseExpr(PREC['*'] + 1);
        left = { t: 'bin', op: '*', a: left, b: right, implicit: true };
        continue;
      }
      break;
    }
    return left;
  }

  private parsePrefix(): Node {
    const t = this.next();
    if (!t) throw new ParseError('Unfinished: something is missing at the end', this.pos());
    if (t.k === 'num') return { t: 'num', v: t.v };
    if (t.k === 'op') {
      if (t.v === '-') return { t: 'neg', a: this.parseExpr(UNARY) };
      if (t.v === '+') return this.parseExpr(UNARY);
      if (t.v === '(' || t.v === '[') return this.parseGroup(t.v);
      if (t.v === '|') {
        this.absDepth++;
        const inner = this.parseExpr(0);
        this.absDepth--;
        this.expect('|');
        return { t: 'call', fn: 'abs', args: [inner] };
      }
      if (t.v === '{' && this.display) {
        const items = this.parseList();
        this.expect('}');
        return { t: 'call', fn: 'set', args: items };
      }
      if (t.v === '\\' && this.display) return { t: 'sym', name: '\\' };
      throw new ParseError(`Unexpected "${t.v}"`, t.p);
    }
    // identifiers
    const name = t.v;
    if (name === 'pi' || name === 'inf') return { t: 'sym', name };
    // In course text (display only), f′(a) and g′(x) are derivatives evaluated at a point.
    const generic = GENERIC_FUNCTIONS.includes(name) || (this.display && /^[fg]'+$/.test(name));
    const isFn = (KNOWN_FUNCTIONS as readonly string[]).includes(name) || generic;
    // log_2(x) and log_{10}(x): any base, written with the natural log underneath.
    if (name === 'log' && this.isOp('_')) {
      this.i++;
      const base = this.parseBase();
      const arg = this.isOp('(') ? this.parseBracketed() : this.parseBareArgument(false);
      return { t: 'group', open: '(', close: ')', items: [{ t: 'bin', op: '/', a: { t: 'call', fn: 'ln', args: [arg] }, b: { t: 'call', fn: 'ln', args: [base] } }] };
    }
    // cos^2(3x) and cos^2 3x mean (cos(3x))^2, as students and textbooks write it.
    if (CIRCULAR.includes(name) && this.isOp('^')) {
      const pw = this.toks[this.i + 1];
      if (pw?.k !== 'num') throw new ParseError(`Write a power of ${name} like ${name}(x)^2`, t.p);
      this.i += 2;
      const arg = this.isOp('(') ? this.parseBracketed() : this.parseBareArgument(false);
      return { t: 'bin', op: '^', a: { t: 'call', fn: name, args: [arg] }, b: { t: 'num', v: pw.v } };
    }
    if (isFn && this.isOp('(')) {
      this.i++;
      const args = this.parseList();
      this.expect(')');
      if (!generic && args.length !== 1) throw new ParseError(`${name} takes one input`, t.p);
      if (this.reading.argTakesPower && this.isOp('^') && NAMED.includes(name) && precOf(args[0]) < 9) {
        this.i++;
        args[0] = { t: 'bin', op: '^', a: wrap(args[0]), b: this.parseExpr(PREC['^']) };
      }
      return { t: 'call', fn: name, args };
    }
    if ((KNOWN_FUNCTIONS as readonly string[]).includes(name)) {
      return { t: 'call', fn: name, args: [this.parseBareArgument(name === 'sqrt' || name === 'cbrt')] };
    }
    return { t: 'sym', name };
  }

  private parseBracketed(): Node {
    this.expect('(');
    const inner = this.parseExpr(0);
    this.expect(')');
    return inner;
  }

  private parseBase(): Node {
    const t = this.next();
    if (t?.k === 'num') return { t: 'num', v: t.v };
    if (t?.k === 'op' && (t.v === '{' || t.v === '(')) {
      const base = this.parseExpr(0);
      this.expect(t.v === '{' ? '}' : ')');
      return base;
    }
    throw new ParseError('Write the base after log_, like log_2(x)', this.pos());
  }

  /**
   * The input of a function typed without brackets, as in sin 2x or √x. It takes the
   * numbers, letters and powers written straight after, and stops at the next function
   * name, so sin x cos x is sin(x)cos(x), as on paper.
   */
  private parseBareArgument(root: boolean): Node {
    if (this.isOp('-')) { this.i++; return { t: 'neg', a: this.parseBareArgument(root) }; }
    let left = this.parseExpr(UNARY);
    if (root && this.reading.tightRoot) return left;
    for (;;) {
      const t = this.peek();
      if (this.reading.argTakesSlash && this.isOp('/')) {
        this.i++;
        left = { t: 'bin', op: '/', a: left, b: this.parseExpr(PREC['*'] + 1) };
        continue;
      }
      if (!this.startsPrimary(t) || (t!.k === 'num' && left.t === 'num')) return left;
      const isFunction = t!.k === 'id' && ((KNOWN_FUNCTIONS as readonly string[]).includes(t!.v) || GENERIC_FUNCTIONS.includes(t!.v));
      if (isFunction || this.isOp('|')) return left;
      if (this.isOp('(') && symbols(left).size > 0 && !this.reading.argTakesBracket) return left;
      left = { t: 'bin', op: '*', a: left, b: this.parseExpr(PREC['*'] + 1), implicit: true };
    }
  }

  private parseList(): Node[] {
    const items = [this.parseExpr(0)];
    while (this.isOp(',')) { this.i++; items.push(this.parseExpr(0)); }
    return items;
  }

  private parseGroup(open: '(' | '['): Node {
    const items = this.parseList();
    const t = this.next();
    if (!t || t.k !== 'op' || (t.v !== ')' && t.v !== ']')) {
      throw new ParseError('A bracket is not closed', this.pos());
    }
    const close = t.v as ')' | ']';
    if (items.length === 1 && open === '(' && close === ')') return wrap(items[0]);
    if (items.length === 1 && !this.display) throw new ParseError('Square brackets are for intervals', t.p);
    return { t: 'group', open, close, items };
  }
}

/** Plain round brackets are kept as a marker so printing can respect what was typed. */
function wrap(n: Node): Node {
  return { t: 'group', open: '(', close: ')', items: [n] };
}

/** Parse an expression a student typed. Throws ParseError with a friendly message. */
export function parse(input: string): Node {
  const toks = tokenize(input);
  if (!toks.length) throw new ParseError('Type an answer first', 0);
  return new Parser(toks, false).parseTop();
}

/** Parse course notation for display: equations, coordinates, intervals, mappings. */
export function parseDisplay(input: string): Node {
  const toks = tokenize(input);
  if (!toks.length) throw new ParseError('Empty', 0);
  return new Parser(toks, true).parseTop();
}

const READING_FLAGS: (keyof Reading)[] = ['looseIndex', 'looseSlash', 'argTakesSlash', 'argTakesBracket', 'tightRoot', 'indexTakesSlash', 'argTakesPower'];

/**
 * Every way a typed expression could reasonably have been meant, the strict reading
 * first. Most input has exactly one.
 */
export function readings(input: string): Node[] {
  const toks = tokenize(input);
  const strict = parse(input);
  const seen = new Set([toText(strict)]);
  const out = [strict];
  for (let mask = 1; mask < 1 << READING_FLAGS.length; mask++) {
    const reading: Reading = {};
    READING_FLAGS.forEach((flag, i) => { if (mask & (1 << i)) reading[flag] = true; });
    let node: Node;
    try { node = new Parser(toks, false, reading).parseTop(); } catch { continue; }
    const text = toText(node);
    if (seen.has(text)) continue;
    seen.add(text);
    out.push(node);
  }
  return out;
}

export function tryParse(input: string): Node | null {
  try { return parse(input); } catch { return null; }
}

/** Strip a leading "y =", "f(x) =", "f′(x) =" or "dy/dx =" from an answer and return the right-hand side. */
export function parseRule(input: string): Node {
  return parse(ruleBody(input));
}

/** The right-hand side of a typed rule, as text. */
export function ruleBody(input: string): string {
  const trimmed = normalise(input).trim();
  const m = /^(y'?|[fg]\s*'?\s*\(\s*x\s*\)|dy\s*\/\s*dx)\s*=(.*)$/i.exec(trimmed);
  const body = m ? m[2] : trimmed;
  if (/=/.test(body)) throw new ParseError('Write it as y = …, with one equals sign', trimmed.indexOf('='));
  return body;
}

/** Replace a symbol by an expression. */
export function substitute(n: Node, name: string, by: Node): Node {
  switch (n.t) {
    case 'sym': return n.name === name ? { t: 'group', open: '(', close: ')', items: [by] } : n;
    case 'neg': return { ...n, a: substitute(n.a, name, by) };
    case 'bin': return { ...n, a: substitute(n.a, name, by), b: substitute(n.b, name, by) };
    case 'call': return { ...n, args: n.args.map((a) => substitute(a, name, by)) };
    case 'group': return { ...n, items: n.items.map((a) => substitute(a, name, by)) };
    case 'rel': return { ...n, a: substitute(n.a, name, by), b: substitute(n.b, name, by) };
    default: return n;
  }
}

/**
 * A line or curve written as any equation linear in y, such as y − 3 = 2(x − 1) or
 * 2y + x = 4, rewritten as y = …. Returns null if the equation is not linear in y.
 */
export function solveLinearInY(input: string): Node | null {
  let rel: Node;
  try { rel = parseDisplay(input); } catch { return null; }
  if (rel.t !== 'rel' || rel.op !== '=' || !mentions(rel, 'y')) return null;
  const g: Node = { t: 'bin', op: '-', a: rel.a, b: { t: 'group', open: '(', close: ')', items: [rel.b] } };
  const at = (yv: number): Node => substitute(g, 'y', { t: 'num', v: yv });
  const g0 = at(0);
  const slope: Node = { t: 'bin', op: '-', a: at(1), b: { t: 'group', open: '(', close: ')', items: [g0] } };
  for (const x of [-2.3, 0.4, 1.7, 3.9]) {
    const v0 = evaluate(g0, { x });
    const v1 = evaluate(at(1), { x });
    const v2 = evaluate(at(2), { x });
    if (![v0, v1, v2].every(Number.isFinite) || Math.abs(v1 - v0) < 1e-12) return null;
    if (Math.abs(v2 - v0 - 2 * (v1 - v0)) > 1e-9 * Math.max(1, Math.abs(v2))) return null;
  }
  return { t: 'neg', a: { t: 'group', open: '(', close: ')', items: [{ t: 'bin', op: '/', a: g0, b: slope }] } };
}

// ---------------------------------------------------------------- evaluation

export type Env = Record<string, number>;
export type Funcs = Partial<Record<'f' | 'g', (u: number) => number>>;

/** Odd roots of negatives are real in Methods: (-8)^(1/3) = -2. */
function realPow(a: number, b: number): number {
  const r = Math.pow(a, b);
  if (!Number.isNaN(r) || a >= 0) return r;
  for (let q = 1; q <= 9; q += 2) {
    const p = Math.round(b * q);
    if (Math.abs(b * q - p) < 1e-9) {
      const mag = Math.pow(-a, b);
      return Math.abs(p) % 2 === 1 ? -mag : mag;
    }
  }
  return NaN;
}

export function evaluate(n: Node, env: Env = {}, funcs: Funcs = {}): number {
  switch (n.t) {
    case 'num': return n.v;
    case 'sym':
      if (n.name === 'pi') return Math.PI;
      if (n.name === 'e' && !('e' in env)) return Math.E;
      if (n.name === 'inf') return Infinity;
      return n.name in env ? env[n.name] : NaN;
    case 'neg': return -evaluate(n.a, env, funcs);
    case 'group':
      return n.items.length === 1 && n.open === '(' ? evaluate(n.items[0], env, funcs) : NaN;
    case 'bin': {
      const a = evaluate(n.a, env, funcs);
      const b = evaluate(n.b, env, funcs);
      switch (n.op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return b === 0 ? NaN : a / b;
        case '^': return realPow(a, b);
      }
      return NaN;
    }
    case 'call': {
      const u = evaluate(n.args[0], env, funcs);
      switch (n.fn) {
        case 'sqrt': return u < 0 ? NaN : Math.sqrt(u);
        case 'cbrt': return Math.cbrt(u);
        case 'abs': return Math.abs(u);
        case 'sin': return Math.sin(u);
        case 'cos': return Math.cos(u);
        case 'tan': return Math.tan(u);
        case 'sec': return 1 / Math.cos(u);
        case 'cosec': return Math.sin(u) === 0 ? NaN : 1 / Math.sin(u);
        case 'cot': return Math.sin(u) === 0 ? NaN : Math.cos(u) / Math.sin(u);
        case 'ln': case 'log': return u <= 0 ? NaN : Math.log(u);
        case 'exp': return Math.exp(u);
        case 'f': case 'g': {
          const fn = funcs[n.fn as 'f' | 'g'];
          return fn ? fn(u) : NaN;
        }
      }
      return NaN;
    }
    case 'rel': return NaN;
  }
}

/** Does an expression mention a symbol (or a generic function)? */
export function mentions(n: Node, name: string): boolean {
  switch (n.t) {
    case 'num': return false;
    case 'sym': return n.name === name;
    case 'neg': return mentions(n.a, name);
    case 'bin': return mentions(n.a, name) || mentions(n.b, name);
    case 'call': return n.fn === name || n.args.some((a) => mentions(a, name));
    case 'group': return n.items.some((a) => mentions(a, name));
    case 'rel': return mentions(n.a, name) || mentions(n.b, name);
  }
}

/** Free symbols other than the constants pi and e. */
export function symbols(n: Node, out = new Set<string>()): Set<string> {
  switch (n.t) {
    case 'sym': if (n.name !== 'pi' && n.name !== 'inf' && n.name !== 'e') out.add(n.name); break;
    case 'neg': symbols(n.a, out); break;
    case 'bin': symbols(n.a, out); symbols(n.b, out); break;
    case 'call': n.args.forEach((a) => symbols(a, out)); break;
    case 'group': n.items.forEach((a) => symbols(a, out)); break;
    case 'rel': symbols(n.a, out); symbols(n.b, out); break;
    default: break;
  }
  return out;
}

// Stand-ins for "any function f": two unrelated, lopsided curves. If two rules agree for
// both at many random points, they agree for every f a Methods question could mean.
const TEST_FUNCS: Funcs[] = [
  { f: (u) => u * u * u - 2 * u + 1.3, g: (u) => Math.sin(u) + 0.2 * u },
  { f: (u) => Math.sin(1.7 * u) + 0.4 * u * u - 0.3 * u, g: (u) => u * u - 0.5 * u },
];

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const close = (a: number, b: number) => Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(a), Math.abs(b));

export interface EquivOptions {
  /** Variables to sample; others must not appear. Defaults to x. */
  vars?: string[];
  /** Sampling interval for every variable. */
  range?: [number, number];
}

/**
 * Two expressions are equivalent when they agree, as functions, wherever either is
 * defined, at many random points (and for both stand-ins for a generic f). A difference
 * in where they are defined counts as a difference: in Methods the domain is part of
 * the function.
 */
export const equivalent = (a: Node, b: Node, opts: EquivOptions = {}): boolean => compareRules(a, b, opts) === 'same';

/**
 * The same comparison, telling apart rules with different values from rules that only
 * differ in where they are defined, such as 2ln(x) and ln(x²).
 */
export function compareRules(a: Node, b: Node, opts: EquivOptions = {}): 'same' | 'domain' | 'different' {
  const vars = opts.vars ?? ['x'];
  // A narrow range first (where school graphs live), then a wide one for rules whose
  // domain starts far from the origin, such as √(x − 6).
  const ranges: [number, number][] = opts.range ? [opts.range] : [[-7.3, 7.9], [-41.3, 43.9]];
  const rand = seeded(20251214);
  const generic = mentions(a, 'f') || mentions(b, 'f') || mentions(a, 'g') || mentions(b, 'g');
  const funcsList = generic ? TEST_FUNCS : [{}];
  let both = 0;
  let sameDomain = true;
  for (const [lo, hi] of ranges) {
    for (const funcs of funcsList) {
      for (let i = 0; i < 48; i++) {
        const env: Env = {};
        for (const v of vars) env[v] = lo + (hi - lo) * rand();
        const va = evaluate(a, env, funcs);
        const vb = evaluate(b, env, funcs);
        const fa = Number.isFinite(va);
        const fb = Number.isFinite(vb);
        if (fa !== fb) {
          // Near a vertical asymptote both blow up; only a genuine domain difference counts.
          if (Math.abs(fa ? va : vb) > 1e6) continue;
          sameDomain = false;
          continue;
        }
        if (!fa) continue;
        if (!close(va, vb)) return 'different';
        both++;
      }
    }
    if (both >= 8) return sameDomain ? 'same' : 'domain';
  }
  return 'different';
}

/** Equivalence for two strings, treating unreadable input as "not equivalent". */
export function equivalentText(a: string, b: string, opts?: EquivOptions): boolean {
  const na = tryParse(a);
  const nb = tryParse(b);
  return !!na && !!nb && equivalent(na, nb, opts);
}

// ---------------------------------------------------------------- printing

function precOf(n: Node): number {
  if (n.t === 'bin') return PREC[n.op];
  if (n.t === 'neg') return UNARY;
  if (n.t === 'rel') return 0;
  return 9;
}

function numText(v: number): string {
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
  const s = Number.isInteger(v) ? String(v) : String(+v.toFixed(6));
  return s.replace('-', '−');
}

/** Unicode text, as a student would read it on paper: y = −2√(3(x − 2)) + 1. */
export function toText(n: Node): string {
  const sub = (c: Node, min: number) => (precOf(c) < min ? `(${toText(c)})` : toText(c));
  switch (n.t) {
    case 'num': return numText(n.v);
    case 'sym':
      if (n.name === 'pi') return 'π';
      if (n.name === 'inf') return '∞';
      if (n.name === 'R') return 'R';
      return n.name.replace(/'/g, '′');
    case 'neg': return `−${sub(n.a, UNARY + 1)}`;
    case 'group': return `${n.open}${n.items.map(toText).join(', ')}${n.close}`;
    case 'call':
      if (n.fn === 'abs') return `|${toText(n.args[0])}|`;
      if (n.fn === 'sqrt') return `√${atomic(n.args[0]) ? toText(n.args[0]) : `(${toText(n.args[0])})`}`;
      if (n.fn === 'set') return `{${n.args.map(toText).join(', ')}}`;
      return `${n.fn}(${n.args.map(toText).join(', ')})`;
    case 'rel': return `${toText(n.a)} ${n.op} ${toText(n.b)}`;
    case 'bin': {
      const p = PREC[n.op];
      // (cos(x))^2, never cos(x)^2, which on paper can also mean cos(x²).
      const base = n.a.t === 'call' && NAMED.includes(n.a.fn) ? `(${toText(n.a)})` : sub(n.a, p + 1);
      if (n.op === '^') return `${base}^${atomic(n.b) ? toText(n.b) : `(${toText(n.b)})`}`;
      if (n.op === '*' && n.implicit) {
        const left = n.a.t === 'bin' && n.a.op === '/' ? `(${toText(n.a)})` : sub(n.a, p);
        const right = sub(n.b, p + 1);
        // "4 × 3²", not "43²"; and √3 × (x + 1), which would otherwise read as √(3(x + 1)).
        return `${left}${/^[−\d]/.test(right) || endsInRoot(n.a) ? ' × ' : ''}${right}`;
      }
      const op = n.op === '*' ? ' × ' : n.op === '/' ? '/' : n.op === '-' ? ' − ' : ' + ';
      return `${sub(n.a, p)}${op}${sub(n.b, p + 1)}`;
    }
  }
}

function endsInRoot(n: Node): boolean {
  if (n.t === 'call') return n.fn === 'sqrt';
  if (n.t === 'neg') return endsInRoot(n.a);
  return n.t === 'bin' && endsInRoot(n.b);
}

function atomic(n: Node): boolean {
  return n.t === 'num' || n.t === 'sym' || (n.t === 'group' && n.items.length === 1) || n.t === 'call';
}

/** A compact ASCII form used to compare answers in feedback text (no spaces, - for minus). */
export function compact(input: string): string {
  return normalise(input).replace(/\s+/g, '').replace(/^y=/i, '').toLowerCase();
}
