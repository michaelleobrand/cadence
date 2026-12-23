// The promises the answer checker makes to a student:
//   1. correct maths in standard notation is accepted,
//   2. typing that can be read two ways is queried, never marked wrong,
//   3. restating the question is not an answer,
//   4. a wrong line carried forward is one mistake, not two.
import { describe, expect, it } from 'vitest';
import type { Answer, Question } from '../content/types';
import { ALL_TEMPLATES as DIFF } from '../content/differentiation';
import { ALL_TEMPLATES as TRANS } from '../content/transformations';
import { rng } from '../content/gen';
import { checkAnswer, checkNextLine, checkRuleLine, markAnswer, type LineVerdict } from './check';
import { type Node, equivalent, evaluate, parse, readings, toText } from './expr';
import { compareSets, readSet } from './answers';
import { unfinished } from './form';

const rule = (target: string, extra: Partial<Extract<Answer, { kind: 'rule' }>> = {}) =>
  ({ kind: 'rule' as const, target: parse(target), stages: [], slips: [], ...extra });
const status = (target: string, typed: string) => checkRuleLine(rule(target), typed).status;

describe('standard notation is read as it is on paper', () => {
  it.each([
    ['sin(x)cos(x)', 'sin x cos x'],
    ['2sin(x)cos(x)', '2 sin x cos x'],
    ['sin(2x)cos(3x)', 'sin 2x cos 3x'],
    ['cos(x)^2', 'cos^2 x'],
    ['cos(3x)^2', 'cos²3x'],
    ['1/cos(x)^2', 'sec^2(x)'],
    ['1/cos(2x)^2', 'sec(2x)^2'],
    ['1/sin(x)', 'cosec x'],
    ['cos(x)/sin(x)', 'cot(x)'],
    ['ln(x)/ln(2)', 'log_2(x)'],
    ['3ln(x)/ln(10)', '3log_{10}(x)'],
    ['ln(x)', 'log_e(x)'],
    ['x^(-2)', 'x⁻²'],
    ['x^4', 'x⁴'],
    ['x^2sin(x) + 1', 'x^2 sin x + 1'],
    ['sin(-x)', 'sin -x'],
    ['sin(2(x + 1))', 'sin 2(x + 1)'],
    ['sin(x)/x', 'sin x / x'],
    ['cos(x)*sin(x)', 'cos x * sin x'],
  ])('%s can be typed as %s', (target, typed) => {
    expect(status(target, typed)).toBe('final');
  });

  it('explains notation that is not in the course instead of misreading it', () => {
    const v = checkRuleLine(rule('sin(x)'), 'sin^-1(x)');
    expect(v.status).toBe('unreadable');
    expect(v.note).toContain('sin(x)^2');
  });
});

describe('typing with two fair readings is queried, not marked wrong', () => {
  it.each([
    ['x e^(2x)', 'xe^2x'],
    ['1/(2x)', '1/2x'],
    ['3e^(-2x)', '3e^-2x'],
    ['sqrt(2)x', '√2x'],
    ['sin(x/2)', 'sin x/2'],
    ['1/(2sqrt(x))', '1/2√x'],
    ['3cos((3x + 1)^2)', '3cos(3x + 1)^2'],
    ['sqrt(x)', 'x^1/2'],
    ['x^(-1/2)/2', '1/2x^-1/2'],
  ])('%s typed as %s asks for brackets', (target, typed) => {
    const v = checkRuleLine(rule(target), typed);
    expect(v.status).toBe('unreadable');
    expect(v.note).toContain('two ways');
  });

  it('says which way it read a power after a function', () => {
    const { note } = checkRuleLine(rule('cos((3x + 1)^2)'), 'cos(3x + 1)^2');
    expect(note).toContain('(cos(3x + 1))^2');
    expect(note).toContain('cos((3x + 1)^2)');
    // cos(x)^2 is not a natural way to write cos(x²), so that stays wrong.
    expect(status('cos(x^2)', 'cos(x)^2')).toBe('wrong');
  });

  it('asks for a rewrite when only the domain differs, and names the reason', () => {
    for (const typed of ['x ln(x^2) + x', '2x ln|x| + x']) {
      const v = checkRuleLine(rule('2x ln(x) + x'), typed);
      expect(v.status).toBe('unreadable');
      expect(v.note).toContain('not defined for the same x values');
    }
    expect(status('2ln(x)', 'ln(x^2) + 1')).toBe('wrong');
  });

  it('accepts a capital X', () => expect(status('2x - 1', 'Y = 2X - 1')).toBe('final'));

  it('accepts the strict reading without asking', () => {
    expect(status('x/2', '1/2x')).toBe('final');
    expect(status('sqrt(2x)', '√2x')).toBe('final');
  });

  it('still marks a line wrong when no reading is right', () => {
    expect(status('1/(3x)', '1/2x')).toBe('wrong');
  });

  it('does the same for exact values', () => {
    const q = { ...DIFF.preExact(1), answer: { kind: 'number', target: Math.sin(Math.PI / 4) / 2, slips: [], exact: 'sqrt(2)/4' } } as Question;
    expect(checkAnswer(q, 'sqrt2/4').ok).toBe(true);
    const half = { ...q, answer: { kind: 'number', target: 1 / (2 * Math.PI), slips: [], exact: '1/(2pi)' } } as Question;
    const v = checkAnswer(half, '1/2pi');
    expect(!v.ok && v.kind).toBe('unreadable');
  });

  it('reads 2½ as two and a half', () => {
    expect(evaluate(parse('2½'))).toBe(2.5);
    expect(evaluate(parse('½'))).toBe(0.5);
    expect(status('5x/2', '2½x')).toBe('final');
  });

  it('lists the strict reading first', () => {
    expect(toText(readings('1/2x')[0])).toBe('(1/2)x');
    expect(readings('3x + 1')).toHaveLength(1);
  });
});

describe('a value has to be finished', () => {
  it.each(['sin(pi/4)', '-2cos(pi/4)', '(4 - 2)^2', '2 + 3/4', '2*3', '2^3', 'sqrt(9)', 'ln(1)', 'ln(e^2)', 'e^0', 'e^(ln(2))', '4 - 6', '-(2 - 5)'])('%s is unfinished', (text) => {
    expect(unfinished(parse(text))).not.toBeNull();
  });
  it.each(['4', '-7', '3/4', '-3/4', '6/4', '0.5', 'sqrt(2)/2', '-3sqrt(3)/2', 'sqrt(8)', 'ln(3)/2', 'ln(3/2)', 'e^2', '3e^(-1)', '2pi', 'pi/6', '1 + sqrt(2)', '2^(1/2)', '1/sqrt(2)', '2ln(2) - 1', 'e^(1/2)/2'])('%s is finished', (text) => {
    expect(unfinished(parse(text))).toBeNull();
  });

  it('refuses the question typed back, with a message that does not say whether it is right', () => {
    const q = DIFF.preExact(3);
    const echo = /\$(.+)\$/.exec(q.prompt)![1];
    const right = checkAnswer(q, echo);
    const wrong = checkAnswer(q, 'cos(pi/7)');
    expect(right).toEqual(wrong);
    expect(!right.ok && right.kind).toBe('unreadable');
  });

  it('refuses unfinished coordinates and endpoints too', () => {
    expect(checkAnswer(TRANS.t1Point(1), '(1 + 2, 4)').ok).toBe(false);
    expect(readSet('[1 + 1, ∞)').ok).toBe(false);
  });

  it('does not accept a long decimal as an exact surd', () => {
    const q = { ...DIFF.preExact(1), answer: { kind: 'number', target: Math.SQRT1_2, slips: [], exact: 'sqrt(2)/2' } } as Question;
    const v = checkAnswer(q, '0.70710678119');
    expect(v.ok).toBe(false);
    expect(!v.ok && v.note).toContain('exact');
    expect(checkAnswer({ ...q, answer: { kind: 'number', target: 0.5, slips: [], exact: '1/2' } } as Question, '0.5').ok).toBe(true);
  });

  it.each([
    [1.5 * Math.PI, '1.5π'], [Math.sqrt(3) / 2, '0.5√3'], [Math.sqrt(3) / 2, '√0.75'], [Math.log(2) / 2, '0.5ln(2)'],
    [Math.exp(-1.5), 'e^(-1.5)'], [2 * Math.E, '2.0e'], [Math.SQRT2 / 4, '¼√2'],
  ])('accepts a decimal inside an exact value: %d typed as %s', (target, typed) => {
    const q = { ...DIFF.preExact(1), answer: { kind: 'number', target, slips: [], exact: '' } } as Question;
    expect(checkAnswer(q, typed)).toEqual({ ok: true });
    const rounded = checkAnswer(q, target.toFixed(3));
    expect(!rounded.ok && rounded.note).toContain('exact');
  });

  it('accepts every number question’s own exact answer, over many versions', () => {
    for (const make of [...Object.values(DIFF), ...Object.values(TRANS)]) {
      for (let seed = 1; seed <= 60; seed++) {
        const q = make(seed);
        if (q.answer.kind !== 'number') continue;
        const text = q.answer.exact ?? String(q.answer.target);
        expect(checkAnswer(q, text), `${q.id}: ${text}`).toEqual({ ok: true });
      }
    }
  });
});

describe('sets can be written as a union', () => {
  const target = { kind: 'realsExcept' as const, points: [2] };
  const compare = (s: string) => { const r = readSet(s); return r.ok ? compareSets(r.value, target) : r.message; };
  it('matches ℝ without a point', () => {
    expect(compare('(-∞, 2) ∪ (2, ∞)')).toBe('same');
    expect(compare('(2, inf) U (-inf, 2)')).toBe('same');
    expect(compare('(-∞,2)U(2,∞)')).toBe('same');
  });
  it('still names a bracket slip', () => {
    expect(compare('(-∞, 2] ∪ [2, ∞)')).toBe('brackets');
    expect(compare('(-∞, 1) ∪ (1, ∞)')).toBe('different');
  });
});

describe('lines of working', () => {
  const a = rule('10(2x + 1)^4', { slips: [{ slip: 'omit-inner', node: parse('5(2x + 1)^4') }] });
  const line = (before: string[], text: string) => {
    const lines: { text: string; v: LineVerdict }[] = [];
    for (const t of before) lines.push({ text: t, v: checkNextLine(a, lines, t) });
    return checkNextLine(a, lines, text);
  };
  it('reports a wrong line rewritten as carried, keeping the slip’s name', () => {
    expect(line(['5(2x + 1)^4'], '5(1 + 2x)^4')).toMatchObject({ status: 'carried', slip: 'omit-inner' });
    expect(line(['7x', '7x + 0'], '14x/2').status).toBe('carried');
  });
  it('sees a new mistake as new, and a recovery as right', () => {
    expect(line(['5(2x + 1)^4'], '9x').status).toBe('wrong');
    expect(line(['5(2x + 1)^4'], '10(2x + 1)^4').status).toBe('final');
  });
});

describe('marks', () => {
  const q = DIFF.p3Exam1(3);
  const a = q.answer as Extract<Answer, { kind: 'rule' }>;
  const slip = (id: string) => a.slips.find((s) => s.slip === id)!;
  it('keeps the method mark for one slip in a sound method, not for a wrong method', () => {
    expect(q.marks).toBe(2);
    expect(markAnswer(q, checkAnswer(q, toText(slip('quotient-order').node))).got).toBe(1);
    expect(markAnswer(q, { ok: false, kind: 'slip', slip: 'product-of-derivatives' }).got).toBe(0);
  });
  it('gives the method mark for correct working above a wrong answer', () => {
    const v = checkAnswer(q, '12345x');
    expect(markAnswer(q, v).got).toBe(0);
    expect(markAnswer(q, v, [toText(a.target)]).got).toBe(1);
    expect(markAnswer(q, v, ['3x', 'nonsense(']).got).toBe(0);
  });
});

describe('a wrong answer that two mistakes explain keeps both names', () => {
  const flat = (q: Question) => (q.answer.kind === 'choice' ? [] : q.answer.slips);
  it('happens in real questions, and the checker reports every name', () => {
    const q = Array.from({ length: 40 }, (_, i) => DIFF.c1Linear(i + 1)).find((x) => flat(x).some((s) => s.also?.length))!;
    const twin = (q.answer as Extract<Answer, { kind: 'rule' }>).slips.find((s) => s.also?.length)!;
    expect(checkAnswer(q, toText(twin.node))).toMatchObject({ kind: 'slip', slip: twin.slip, also: twin.also });
  });
  it('never lists the same wrong answer twice', () => {
    for (const make of [...Object.values(DIFF), ...Object.values(TRANS)]) for (let seed = 1; seed <= 15; seed++) {
      const a = make(seed).answer;
      if (a.kind === 'rule') a.slips.forEach((s, i) => a.slips.slice(i + 1).forEach((t) => expect(equivalent(s.node, t.node)).toBe(false)));
      if (a.kind === 'number') expect(new Set(a.slips.map((s) => s.value.toFixed(8))).size).toBe(a.slips.length);
    }
  });
});

describe('steps that can be swapped', () => {
  it('accepts either order of a move across and a move up as a correct line', () => {
    const q = TRANS.t1Rule(1);
    const a = q.answer as Extract<Answer, { kind: 'rule' }>;
    expect(a.stages).toHaveLength(2);
    for (const s of a.stages) expect(checkRuleLine(a, toText(s.node)).status).toBe('stage');
  });
});

describe('random expressions survive being printed and read again', () => {
  const r = rng(77);
  const make = (depth: number): Node => {
    const leaf = (): Node => (r.next() < 0.5 ? { t: 'sym', name: 'x' } : { t: 'num', v: r.int(1, 9) });
    if (depth === 0) return leaf();
    const sub = () => make(depth - 1);
    switch (r.int(0, 7)) {
      case 0: return { t: 'neg', a: sub() };
      case 1: return { t: 'bin', op: '+', a: sub(), b: sub() };
      case 2: return { t: 'bin', op: '-', a: sub(), b: sub() };
      case 3: return { t: 'bin', op: '*', a: sub(), b: sub(), implicit: r.next() < 0.5 };
      case 4: return { t: 'bin', op: '/', a: sub(), b: sub() };
      case 5: return { t: 'bin', op: '^', a: sub(), b: { t: 'num', v: r.int(2, 3) } };
      case 6: return { t: 'call', fn: r.pick(['sin', 'cos', 'exp', 'sqrt', 'abs', 'tan']), args: [sub()] };
      default: return leaf();
    }
  };
  it('keeps the same value at every test point', () => {
    let compared = 0;
    for (let i = 0; i < 1500; i++) {
      const n = make(3);
      const back = parse(toText(n));
      for (const x of [-2.3, -0.7, 0.4, 1.9, 5.2]) {
        const a = evaluate(n, { x });
        const b = evaluate(back, { x });
        if (!Number.isFinite(a) || Math.abs(a) > 1e12) continue;
        compared++;
        expect(Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a)), `${JSON.stringify(n)} printed as ${toText(n)}`).toBe(true);
      }
    }
    expect(compared).toBeGreaterThan(3000);
  });
  it('is equivalent to itself and not to itself plus one', () => {
    for (let i = 0; i < 200; i++) {
      const n = make(2);
      if (![-1.1, 0.3, 2.2, 4.1].every((x) => { const v = evaluate(n, { x }); return Number.isFinite(v) && Math.abs(v) < 1e5; })) continue;
      expect(equivalent(n, { t: 'bin', op: '+', a: n, b: { t: 'num', v: 1 } })).toBe(false);
    }
  });
});
