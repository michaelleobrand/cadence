import { describe, expect, it } from 'vitest';
import { equivalent, equivalentText, parse, parseDisplay, parseRule, toText, evaluate } from './expr';
import { compareSets, readPoint, readSet } from './answers';
import { compose, describeStep, imageNode, imageRange, mapPoint, sameImage, standardSteps, type Step } from './transform';
import { tex } from './build';

const eqv = (a: string, b: string) => equivalentText(a, b);

describe('expression parser', () => {
  it('reads school notation, including implicit multiplication', () => {
    expect(evaluate(parse('2(x-1)^2+3'), { x: 4 })).toBe(21);
    expect(evaluate(parse('2x^2'), { x: 3 })).toBe(18);
    expect(evaluate(parse('-x^2'), { x: 3 })).toBe(-9);
    expect(evaluate(parse('1/(x+2)+3'), { x: 0 })).toBe(3.5);
    expect(evaluate(parse('√(x−1)'), { x: 10 })).toBe(3);
    expect(evaluate(parse('|x - 5|'), { x: 1 })).toBe(4);
    expect(evaluate(parse('(x+1)(x-1)'), { x: 3 })).toBe(8);
    expect(evaluate(parse('x²'), { x: 5 })).toBe(25);
    expect(evaluate(parse('-2sqrt(3(x-2))+1'), { x: 5 })).toBe(-5);
  });

  it('treats odd roots of negatives as real numbers', () => {
    expect(evaluate(parse('x^(1/3)'), { x: -8 })).toBeCloseTo(-2);
    expect(Number.isNaN(evaluate(parse('x^(1/2)'), { x: -4 }))).toBe(true);
  });

  it('strips y = from rules and refuses two equals signs', () => {
    expect(toText(parseRule('y = (x-3)^2'))).toBe('(x − 3)^2');
    expect(() => parseRule('y = x = 2')).toThrow();
  });

  it('gives a friendly error for unclosed brackets', () => {
    expect(() => parse('(x-1')).toThrow(/bracket/);
  });

  it('parses course display notation', () => {
    expect(() => parseDisplay('(x, y) -> (x + 3, y - 2)')).not.toThrow();
    expect(() => parseDisplay('[0, inf)')).not.toThrow();
    expect(() => parseDisplay("x' = 2x + 3")).not.toThrow();
    expect(() => parseDisplay('y = a f(x - h) + k')).not.toThrow();
  });
});

describe('equivalence', () => {
  it('accepts equal functions written differently', () => {
    expect(eqv('(x-3)^2+4', 'x^2-6x+13')).toBe(true);
    expect(eqv('-1/(4x^2)', '-1/(2x)^2')).toBe(true);
    expect(eqv('sqrt(x/3)', 'sqrt(x)/sqrt(3)')).toBe(true);
    expect(eqv('2f(3(x-1))+4', '2f(3x-3)+4')).toBe(true);
  });

  it('rejects the classic slips', () => {
    expect(eqv('(x+3)^2+4', '(x-3)^2+4')).toBe(false);
    expect(eqv('sqrt(2x)', 'sqrt(x/2)')).toBe(false);
    expect(eqv('2f(3x-6)', '2f(3(x-6))')).toBe(false);
  });

  it('counts a different domain as a different function', () => {
    expect(eqv('sqrt(x)^2', 'x')).toBe(false);
    expect(eqv('sqrt(x^2)', 'abs(x)')).toBe(true);
  });
});

describe('answers with notation', () => {
  it('reads points and flags the bracket style', () => {
    const p = readPoint('(3, -2)');
    expect(p.ok && p.value).toEqual({ x: 3, y: -2, brackets: 'round' });
    const q = readPoint('3, 1/2');
    expect(q.ok && q.value.brackets).toBe('none');
    expect(readPoint('(3)').ok).toBe(false);
  });

  it('reads intervals and names notation slips', () => {
    const target = readSet('(-inf, 2]');
    expect(target.ok).toBe(true);
    if (!target.ok) return;
    const read = (s: string) => { const r = readSet(s); if (!r.ok) throw new Error(r.message); return r.value; };
    expect(compareSets(read('(−∞, 2]'), target.value)).toBe('same');
    expect(compareSets(read('(-inf, 2)'), target.value)).toBe('brackets');
    expect(compareSets(read('[-inf, 2]'), target.value)).toBe('infinityBracket');
    expect(compareSets(read('(2, -inf)'), target.value)).toBe('order');
    expect(compareSets(read('(-inf, 3]'), target.value)).toBe('different');
    expect(readSet('y <= 2').ok).toBe(false);
    expect(compareSets(read('R \\ {3}'), read('R\\{3}'))).toBe('same');
  });
});

describe('transformations', () => {
  const steps: Step[] = [
    { kind: 'dilate', from: 'y-axis', factor: 2 },
    { kind: 'reflect', in: 'x-axis' },
    { kind: 'translate', axis: 'x', by: 3 },
  ];

  it('composes steps in order', () => {
    const m = compose(steps);
    expect(m).toEqual({ p: 2, q: 3, r: -1, s: 0 });
    expect(mapPoint(m, [1, 1])).toEqual([5, -1]);
  });

  it('builds image rules that match a direct calculation', () => {
    const m = compose(steps);
    const rule = imageNode('square', m);
    expect(equivalent(rule, parse('-((x-3)/2)^2'))).toBe(true);
    expect(() => parse(tex(rule))).not.toThrow();
  });

  it('accepts any sequence that lands on the same graph', () => {
    const a = compose([{ kind: 'dilate', from: 'x-axis', factor: 4 }]);
    const b = compose([{ kind: 'dilate', from: 'y-axis', factor: 0.5 }]);
    expect(sameImage('square', a, b)).toBe(true);
    expect(sameImage('cube', a, b)).toBe(false);
    const c = compose([{ kind: 'translate', axis: 'x', by: 4 }, { kind: 'dilate', from: 'y-axis', factor: 0.5 }]);
    const d = compose([{ kind: 'dilate', from: 'y-axis', factor: 0.5 }, { kind: 'translate', axis: 'x', by: 2 }]);
    expect(sameImage('square', c, d)).toBe(true);
  });

  it('writes steps in VCAA wording', () => {
    expect(describeStep({ kind: 'dilate', from: 'y-axis', factor: 0.5 })).toBe('a dilation by a factor of $1/2$ from the $y$-axis');
    expect(describeStep({ kind: 'translate', axis: 'x', by: -1 })).toBe('a translation of $1$ unit in the negative direction of the $x$-axis');
  });

  it('finds ranges of transformed functions', () => {
    const m = compose(standardSteps({ p: 1 / 3, q: -1, r: -3, s: 2 }));
    expect(imageRange('sqrt', m)).toEqual({ lo: -Infinity, hi: 2, loClosed: false, hiClosed: true });
    expect(imageRange('recip2', { p: 1, q: 2, r: 2, s: -1 })).toEqual({ lo: -1, hi: Infinity, loClosed: false, hiClosed: false });
  });
});

describe('calculus notation students write', () => {
  it('reads cos^2(3x) and cos²(3x) as (cos(3x))^2', () => {
    expect(equivalent(parse('3/cos^2(3x)'), parse('3/(cos(3x))^2'))).toBe(true);
    expect(equivalent(parse('3/cos²(3x)'), parse('3/(cos(3x))^2'))).toBe(true);
    expect(equivalent(parse('sin^2(x) + cos^2(x)'), parse('1'))).toBe(true);
  });
  it('reads log_e and loge as the natural log', () => {
    expect(equivalent(parse('log_e(2)/2'), parse('ln(2)/2'))).toBe(true);
    expect(equivalent(parse('1/2 log_e(2)'), parse('ln(2)/2'))).toBe(true);
    expect(equivalent(parse('ln(sqrt(2))'), parse('ln(2)/2'))).toBe(true);
  });
});
