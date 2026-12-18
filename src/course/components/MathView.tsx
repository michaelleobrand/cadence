// Maths as it looks on paper: italic letters, stacked fractions, radicals with a bar,
// superscripts. Renders the engine's own trees, so what students see is exactly what
// the engine checks.
import { Fragment, type ReactNode } from 'react';
import { type Node, parseDisplay, parseRule } from '../engine/expr';

const PREC: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 9, '^': 4 };

function prec(n: Node): number {
  if (n.t === 'bin') return PREC[n.op];
  if (n.t === 'neg') return 3;
  if (n.t === 'rel') return 0;
  return 9;
}

const strip = (n: Node): Node => (n.t === 'group' && n.open === '(' && n.close === ')' && n.items.length === 1 ? strip(n.items[0]) : n);
const isFrac = (n: Node) => strip(n).t === 'bin' && (strip(n) as Extract<Node, { t: 'bin' }>).op === '/';

function numText(v: number): string {
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
  return (Number.isInteger(v) ? String(v) : String(+v.toFixed(6))).replace('-', '−');
}

function Sym({ name }: { name: string }) {
  if (name === 'R') return <span className="m-set">ℝ</span>;
  if (name === 'inf') return <>∞</>;
  if (name === 'pi') return <>π</>;
  if (name === '\\') return <span className="m-op">\</span>;
  const base = name.replace(/'/g, '');
  const primes = '′'.repeat(name.length - base.length);
  return <var>{base}{primes}</var>;
}

const Op = ({ children }: { children: ReactNode }) => <span className="m-op">{children}</span>;

function wrap(node: ReactNode, yes: boolean): ReactNode {
  return yes ? <>({node})</> : node;
}

export function renderNode(n: Node): ReactNode {
  switch (n.t) {
    case 'num': return numText(n.v);
    case 'sym': return <Sym name={n.name} />;
    case 'neg': return <>−{wrap(renderNode(n.a), prec(n.a) < 3 && n.a.t !== 'group')}</>;
    case 'group':
      return <>{n.open}{n.items.map((it, i) => <Fragment key={i}>{i > 0 && ', '}{renderNode(it)}</Fragment>)}{n.close}</>;
    case 'rel':
      return <>{renderNode(n.a)}<Op>{n.op === '≤' ? '≤' : n.op === '≥' ? '≥' : n.op}</Op>{renderNode(n.b)}</>;
    case 'call': {
      const arg = n.args[0];
      if (n.fn === 'sqrt') return <span className="m-sqrt"><span className="m-rad" aria-hidden="true">√</span><span className="m-radicand">{renderNode(strip(arg))}</span></span>;
      if (n.fn === 'abs') return <>|{renderNode(strip(arg))}|</>;
      if (n.fn === 'set') return <>{'{'}{n.args.map((it, i) => <Fragment key={i}>{i > 0 && ', '}{renderNode(it)}</Fragment>)}{'}'}</>;
      if (/^[fg]'*$/.test(n.fn)) return <><var>{n.fn.replace(/'/g, '′')}</var>({n.args.map((it, i) => <Fragment key={i}>{i > 0 && ', '}{renderNode(strip(it))}</Fragment>)})</>;
      // VCE writes the natural logarithm as log base e.
      if (n.fn === 'ln' || n.fn === 'log') return <><span className="m-fn">log</span><sub className="m-base">e</sub>({renderNode(strip(arg))})</>;
      if (n.fn === 'exp') return <><var>e</var><sup>{renderNode(strip(arg))}</sup></>;
      if (n.fn === 'cbrt') return <span className="m-sqrt"><sup className="m-index">3</sup><span className="m-rad" aria-hidden="true">√</span><span className="m-radicand">{renderNode(strip(arg))}</span></span>;
      return <><span className="m-fn">{n.fn}</span>({renderNode(strip(arg))})</>;
    }
    case 'bin': {
      const { op, a, b } = n;
      if (op === '/') {
        return <span className="m-frac"><span className="m-num">{renderNode(strip(a))}</span><span className="m-den">{renderNode(strip(b))}</span></span>;
      }
      if (op === '^') {
        const base = a.t === 'group' ? a : strip(a);
        const needs = (prec(base) < 9 || isFrac(base)) && base.t !== 'group';
        return <>{wrap(renderNode(base), needs)}<sup>{renderNode(strip(b))}</sup></>;
      }
      if (op === '*') {
        const left = renderNode(a);
        const right = wrap(renderNode(b), prec(b) < 2);
        const explicit = !n.implicit || (strip(b).t === 'num') || b.t === 'neg';
        return <>{wrap(left, prec(a) < 2)}{explicit ? <Op>×</Op> : null}{right}</>;
      }
      const sign = op === '+' ? '+' : '−';
      return <>{renderNode(a)}<Op>{sign}</Op>{wrap(renderNode(b), op === '-' && prec(b) <= 1)}</>;
    }
  }
}

export function MathView({ node, className = '' }: { node: Node; className?: string }) {
  return <span className={`m ${className}`}>{renderNode(node)}</span>;
}

const cache = new Map<string, Node | null>();

function parseCached(src: string): Node | null {
  if (cache.has(src)) return cache.get(src)!;
  let n: Node | null = null;
  try { n = parseDisplay(src); } catch { n = null; }
  if (cache.size > 2000) cache.clear();
  cache.set(src, n);
  return n;
}

/** One piece of course maths, like "y = (x - 3)^2" or "R \ {2}". */
export function TexMath({ src }: { src: string }) {
  const set = /^R\s*\\\s*\{(.+)\}$/.exec(src.trim());
  if (set) {
    const inner = parseCached(set[1]);
    return <span className="m"><span className="m-set">ℝ</span><Op>\</Op>{'{'}{inner ? renderNode(inner) : set[1]}{'}'}</span>;
  }
  const n = parseCached(src);
  if (!n) return <span className="m m-raw">{src}</span>;
  return <MathView node={n} />;
}

/** Text with $…$ maths and **bold**, as the course writes it. */
export function Rich({ text, as: Tag = 'span', className }: { text: string; as?: 'span' | 'p' | 'div' | 'li'; className?: string }) {
  const parts = text.split(/(\$[^$]+\$)/g);
  return (
    <Tag className={className}>
      {parts.map((part, i) => {
        if (part.startsWith('$') && part.endsWith('$') && part.length > 2) return <TexMath key={i} src={part.slice(1, -1)} />;
        const bits = part.split(/(\*\*[^*]+\*\*)/g);
        return <Fragment key={i}>{bits.map((b, j) => (b.startsWith('**') && b.endsWith('**') ? <strong key={j}>{b.slice(2, -2)}</strong> : b))}</Fragment>;
      })}
    </Tag>
  );
}

/** Live preview of what a student is typing. Quietly shows nothing until it parses. */
export function InputPreview({ value, kind, lhs }: { value: string; kind: 'rule' | 'expr' | 'display'; lhs?: string }) {
  if (!value.trim()) return null;
  let node: Node | null = null;
  try {
    if (kind === 'rule') node = parseRule(value);
    else node = parseDisplay(value);
  } catch { node = null; }
  if (!node) return <span className="math-preview is-pending" aria-hidden="true">…</span>;
  return (
    <span className="math-preview" aria-hidden="true">
      {kind === 'rule' && <>{lhs ? <TexMath src={lhs} /> : <var>y</var>}<Op>=</Op></>}
      <MathView node={node} />
    </span>
  );
}
