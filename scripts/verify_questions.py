#!/usr/bin/env python3
"""Independent check of Cadence's generated maths questions with SymPy.

The course engine (TypeScript) builds every question and already checks its own answers.
This script does not trust it: it re-reads each question's claims from the exported bank
and recomputes them symbolically with SymPy, a separate computer algebra system.

    npm run verify:maths            # export the bank, then run this
    python3 scripts/verify_questions.py path/to/bank.json [--report docs/methods/verification-report.md]

Checks per claim kind:
  derivative      d/dx f equals the stated answer; every listed slip differs from it
  derivative-at   f'(a) equals the stated exact value; slip values differ
  line            the tangent/normal at x = a equals the stated line; slips differ
  line-intercept  the line's intercept on the stated axis equals the value
  gradient-points f'(x) = m at each stated x, and there are no other real solutions in the domain
  identity        lhs and rhs are identical
  number-equation the value is the one real solution
  composite       f(g(x)) equals the answer
  line-through    the line through a point with a gradient
  image           the steps, applied here one by one, give the stated rule; slips differ
  image-of-mapping, image-point, mapping, mapping-to-rule   the same, from or to a mapping
  sequence        the steps take the parent graph to the rule printed in the question
  sequence-choice exactly one listed sequence does, and it is the one marked right
  range, domain   recomputed from the rule on its natural domain
  asymptotes      from limits
With --shard i/n, only every n-th question is checked, so shards can run side by side.
Exit status is 1 if any claim fails, so CI can gate on it.
"""
import json
import random
import re
import sys
from collections import Counter, defaultdict

import sympy as sp

x = sp.Symbol('x', real=True)
FUNCS = {'sqrt': sp.sqrt, 'cbrt': lambda u: sp.real_root(u, 3), 'sin': sp.sin, 'cos': sp.cos, 'tan': sp.tan,
         'ln': sp.log, 'log': sp.log, 'exp': sp.exp, 'abs': sp.Abs,
         # "The graph of y = f(x)": f stands for any function, so it is checked with one that
         # has no symmetry, for which only the right transformation gives the right rule.
         'Fgen': lambda u: u**5 + 2 * u**2 + 3 * u + 7}
WORDS = sorted(list(FUNCS) + ['pi', 'inf'], key=len, reverse=True)
TOKEN = re.compile(r'\s*(?:(\d+\.?\d*|\.\d+)|([A-Za-z])|(.))')


def tokens(src: str):
    s = (src.replace('−', '-').replace('×', '*').replace('·', '*').replace('÷', '/').replace('π', 'pi')
         .replace('√', 'sqrt').replace('²', '^2').replace('³', '^3'))
    s = re.sub(r'log_?e(?=[\s(]|$)', 'ln', s)
    i, out = 0, []
    while i < len(s):
        if s[i].isspace():
            i += 1
            continue
        word = next((w for w in WORDS if s.startswith(w, i)), None)
        if word:
            out.append(('fn' if word in FUNCS else 'const', word))
            i += len(word)
            continue
        m = TOKEN.match(s, i)
        num, letter, op = m.groups()
        if num:
            out.append(('num', num))
        elif letter:
            out.append(('var', letter))
        else:
            out.append(('op', op))
        i = m.end()
    return out


def to_python(src: str) -> str:
    """Course notation to a Python expression, with the same implicit multiplication rules as the app."""
    toks = tokens(src)
    out, closing = [], False
    for j, (k, v) in enumerate(toks):
        if j > 0:
            pk, pv = toks[j - 1]
            left = pk in ('num', 'var', 'const') or (pk == 'op' and pv == ')')
            right = k in ('num', 'var', 'const', 'fn') or (k == 'op' and v == '(')
            if left and right and not (pk == 'num' and k == 'num'):
                out.append('*')
        if k == 'op':
            out.append('**' if v == '^' else v)
        elif k == 'var':
            out.append('E' if v == 'e' else v)
        elif k == 'const':
            out.append('pi' if v == 'pi' else 'oo')
        elif k == 'fn' and toks[j + 1:j + 2] != [('op', '(')]:
            # "sqrtx": the course prints a root over a single letter without brackets.
            out.append(f'{v}(')
            closing = True
            continue
        else:
            out.append(v)
        if closing:
            out.append(')')
            closing = False
    return ''.join(out)


def S(src: str):
    env = {'x': x, 'E': sp.E, 'pi': sp.pi, 'oo': sp.oo, 'Rational': sp.Rational, **FUNCS}
    # Decimals in course text are exact fractions to SymPy.
    py = re.sub(r'(\d+\.\d+)', lambda m: f'Rational("{m.group(1)}")', to_python(src))
    py = re.sub(r'(?<![\w.])(\d+)(?![\w.("])', r'Rational(\1)', py)
    return eval(py, {'__builtins__': {}}, env)  # noqa: S307 - input is the app's own generated bank


def same(a, b) -> tuple[bool, str]:
    """Symbolic equality, with a numeric cross-check where simplification gives up."""
    try:
        if sp.simplify(a - b) == 0:
            return True, 'symbolic'
    except Exception:  # noqa: BLE001
        pass
    rnd = random.Random(7)
    agree = 0
    for _ in range(80):
        # Wide enough to reach where a shifted square root or logarithm starts to exist.
        xv = sp.Rational(rnd.randint(-2500, 2500), 100)
        try:
            va, vb = complex(a.subs(x, xv).evalf(30)), complex(b.subs(x, xv).evalf(30))
        except Exception:  # noqa: BLE001
            continue
        real_a, real_b = abs(va.imag) <= 1e-12, abs(vb.imag) <= 1e-12
        if real_a != real_b:
            # One graph exists here and the other does not, as with sqrt(x) and sqrt(-x).
            return False, 'differs'
        if not real_a:
            continue
        if abs(va - vb) > 1e-9 * max(1, abs(va)):
            return False, 'differs'
        agree += 1
    return (agree >= 10, 'numeric' if agree >= 10 else 'undetermined')


def G(src: str):
    return S(re.sub(r'(?<![A-Za-z])f(?=\()', 'Fgen', src))


def step_on_rule(f, s):
    if s['kind'] == 'translate':
        by = S(s['by'])
        return f.subs(x, x - by) if s['axis'] == 'x' else f + by
    if s['kind'] == 'dilate':
        k = S(s['factor'])
        return k * f if s['from'] == 'x-axis' else f.subs(x, x / k)
    return -f if s['in'] == 'x-axis' else f.subs(x, -x)


def step_on_point(p, s):
    px, py = p
    if s['kind'] == 'translate':
        by = S(s['by'])
        return (px + by, py) if s['axis'] == 'x' else (px, py + by)
    if s['kind'] == 'dilate':
        k = S(s['factor'])
        return (px, py * k) if s['from'] == 'x-axis' else (px * k, py)
    return (px, -py) if s['in'] == 'x-axis' else (-px, py)


def run_steps(start, steps, one):
    for s in steps:
        start = one(start, s)
    return start


def map_on_rule(f, m):
    p, q, r, s = (S(m[k]) for k in 'pqrs')
    return r * f.subs(x, (x - q) / p) + s


def read_set(text: str):
    text = text.strip()
    if text == 'R':
        return sp.S.Reals
    m = re.fullmatch(r'R \\ \{(.*)\}', text)
    if m:
        return sp.S.Reals - sp.FiniteSet(*[S(v) for v in m.group(1).split(',')])
    lo, hi = text[1:-1].split(',')
    return sp.Interval(S(lo), S(hi), text[0] == '(', text[-1] == ')')


def differs(a, b) -> bool:
    ok, how = same(a, b)
    return not ok and how == 'differs'


def line_of(f, a, which):
    y0, m = f.subs(x, a), sp.diff(f, x).subs(x, a)
    g = m if which == 'tangent' else -1 / m
    return sp.simplify(y0 + g * (x - a))


def check(entry):
    v = entry['verify']
    problems, notes = [], []
    if v is None:
        return ['no verification claim'], notes, 'unverified'
    kind = v['kind']
    method = 'symbolic'
    if kind == 'derivative':
        f, ans = S(v['f']), S(v['answer'])
        ok, method = same(sp.diff(f, x), ans)
        if not ok:
            problems.append(f"d/dx {v['f']} is {sp.simplify(sp.diff(f, x))}, not {v['answer']}")
        for s in v['slips']:
            if not differs(S(s['expr']), ans):
                problems.append(f"slip {s['slip']} ({s['expr']}) is not distinguishable from the answer")
    elif kind == 'derivative-at':
        f, a, val = S(v['f']), S(v['a']), S(v['value'])
        got = sp.simplify(sp.diff(f, x).subs(x, a))
        if sp.simplify(got - val) != 0:
            problems.append(f"f'({v['a']}) is {got}, not {v['value']}")
        for s in v['slips']:
            if sp.simplify(S(s['value']) - val) == 0:
                problems.append(f"slip {s['slip']} gives the right value")
    elif kind == 'line':
        f, a, ans = S(v['f']), S(v['a']), S(v['answer'])
        expect = line_of(f, a, v['line'])
        ok, method = same(expect, ans)
        if not ok:
            problems.append(f"{v['line']} at x = {v['a']} is y = {expect}, not {v['answer']}")
        for s in v['slips']:
            if not differs(S(s['expr']), ans):
                problems.append(f"slip {s['slip']} is not distinguishable from the answer")
    elif kind == 'line-intercept':
        f, a, val = S(v['f']), S(v['a']), S(v['value'])
        line = line_of(f, a, v['line'])
        got = sp.solve(sp.Eq(line, 0), x)[0] if v['axis'] == 'x' else line.subs(x, 0)
        if sp.simplify(got - val) != 0:
            problems.append(f"{v['axis']}-intercept is {got}, not {v['value']}")
    elif kind == 'gradient-points':
        f, m = S(v['f']), S(v['m'])
        fp = sp.diff(f, x)
        for xs in v['xs']:
            if sp.simplify(fp.subs(x, S(xs)) - m) != 0:
                problems.append(f"f'({xs}) = {sp.simplify(fp.subs(x, S(xs)))}, not {v['m']}")
        lo, hi = (S(v['domain'][0]), S(v['domain'][1])) if v.get('domain') else (-sp.oo, sp.oo)
        sols = sp.solveset(sp.Eq(fp, m), x, domain=sp.Interval(lo, hi))
        if isinstance(sols, sp.FiniteSet):
            extra = [s for s in sols if all(sp.simplify(s - S(t)) != 0 for t in v['xs'])]
            if extra:
                problems.append(f"not well-posed: other solutions {extra}")
        else:
            notes.append(f'solution set not finite or not found: {sols}')
            method = 'partial'
    elif kind == 'number-equation':
        z, val = S(v['zero']), S(v['value'])
        sols = sp.solveset(sp.Eq(z, 0), x, domain=sp.S.Reals)
        if not isinstance(sols, sp.FiniteSet) or len(sols) != 1 or sp.simplify(list(sols)[0] - val) != 0:
            problems.append(f"{v['zero']} = 0 has solutions {sols}, not {v['value']}")
    elif kind in ('composite', 'line-through', 'image', 'image-of-mapping'):
        if kind == 'composite':
            expect = S(v['f']).subs(x, S(v['g']))
        elif kind == 'line-through':
            expect = S(v['gradient']) * (x - S(v['point'][0])) + S(v['point'][1])
        elif kind == 'image':
            expect = run_steps(G(v['f']), v['steps'], step_on_rule)
        else:
            expect = map_on_rule(G(v['f']), v['map'])
        ans = G(v['answer'])
        ok, method = same(expect, ans)
        if not ok:
            problems.append(f"expected {expect}, not {v['answer']}")
        for s in v['slips']:
            if not differs(G(s['expr']), ans):
                problems.append(f"slip {s['slip']} ({s['expr']}) is not distinguishable from the answer")
    elif kind == 'image-point':
        expect = run_steps(tuple(S(c) for c in v['point']), v['steps'], step_on_point)
        if expect != tuple(S(c) for c in v['answer']):
            problems.append(f"the image is {expect}, not {v['answer']}")
        for s in v['slips']:
            if tuple(S(c) for c in s['point']) == expect:
                problems.append(f"slip {s['slip']} gives the right point")
    elif kind == 'mapping':
        gx, gy = sp.symbols('gx gy')
        expect = run_steps((gx, gy), v['steps'], step_on_point)
        as_point = lambda m: (S(m['p']) * gx + S(m['q']), S(m['r']) * gy + S(m['s']))
        equal = lambda a, b: all(sp.expand(i - j) == 0 for i, j in zip(a, b))
        if not equal(expect, as_point(v['answer'])):
            problems.append(f"the mapping is {expect}, not {v['answer']}")
        for s in v['slips']:
            if equal(expect, as_point(s['map'])):
                problems.append(f"slip {s['slip']} is the right mapping")
    elif kind == 'mapping-to-rule':
        rule = G(v['rule'])
        ok, method = same(map_on_rule(G(v['f']), v['answer']), rule)
        if not ok:
            problems.append(f"{v['answer']} does not give {v['rule']}")
        for s in v['slips']:
            if not differs(map_on_rule(G(v['f']), s['map']), rule):
                problems.append(f"slip {s['slip']} also gives the rule")
    elif kind == 'sequence':
        ok, method = same(run_steps(G(v['f']), v['steps'], step_on_rule), G(v['rule']))
        if not ok:
            problems.append(f"the steps do not give {v['rule']}")
    elif kind == 'sequence-choice':
        right = [i for i, o in enumerate(v['options']) if not differs(run_steps(G(v['f']), o, step_on_rule), G(v['rule']))]
        if right != [v['correct']]:
            problems.append(f"options {right} give the rule, but {v['correct']} is marked right")
    elif kind in ('range', 'domain'):
        f = S(v['rule'])
        dom = sp.calculus.util.continuous_domain(f, x, sp.S.Reals)
        got = sp.calculus.util.function_range(f, x, dom) if kind == 'range' else dom
        if got != read_set(v['set']):
            problems.append(f"the {kind} of {v['rule']} is {got}, not {v['set']}")
    elif kind == 'asymptotes':
        f, a, b = S(v['rule']), S(v['x']), S(v['y'])
        blows = {abs(sp.limit(f, x, a, d)) for d in '+-'} == {sp.oo}
        flat = {sp.limit(f, x, e) for e in (sp.oo, -sp.oo)} == {b}
        only = sp.calculus.util.continuous_domain(f, x, sp.S.Reals) == sp.S.Reals - sp.FiniteSet(a)
        if not (blows and flat and only):
            problems.append(f"the asymptotes of {v['rule']} are not x = {v['x']}, y = {v['y']}")
    elif kind == 'identity':
        ok, method = same(S(v['lhs']), S(v['rhs']))
        if not ok:
            problems.append(f"{v['lhs']} is not {v['rhs']}")
    else:
        problems.append(f'unknown claim kind {kind}')
    return problems, notes, method


def main():
    args = sys.argv[1:]
    report = None
    if '--report' in args:
        i = args.index('--report')
        report = args[i + 1]
        del args[i:i + 2]
    shard, shards = 0, 1
    if '--shard' in args:
        i = args.index('--shard')
        shard, shards = (int(n) for n in args[i + 1].split('/'))
        del args[i:i + 2]
    path = args[0] if args else '.cache/question-bank.json'
    # Seeds often repeat a question exactly. Each different claim is worked out once.
    claims = sorted({json.dumps(e['verify'], sort_keys=True) for e in json.load(open(path))})[shard::shards]
    mine = set(claims)
    bank = [e for e in json.load(open(path)) if json.dumps(e['verify'], sort_keys=True) in mine]
    failures, methods, per_template, done = [], Counter(), defaultdict(lambda: [0, 0]), {}
    for entry in bank:
        key = json.dumps(entry['verify'], sort_keys=True)
        try:
            problems, notes, method = done.get(key) or check(entry)
        except Exception as e:  # noqa: BLE001
            problems, notes, method = [f'could not check: {e}'], [], 'error'
        done[key] = (problems, notes, method)
        methods[method] += 1
        per_template[entry['template']][0] += 1
        if problems:
            per_template[entry['template']][1] += 1
            failures.append((entry['id'], entry['prompt'], problems))
    print(f'Checked {len(bank)} generated questions ({len(done)} different) from {len(per_template)} templates with SymPy {sp.__version__}.')
    print('Methods: ' + ', '.join(f'{k} {v}' for k, v in methods.most_common()))
    for fid, prompt, probs in failures[:40]:
        print(f'FAIL {fid}: {prompt}')
        for p in probs:
            print(f'   - {p}')
    print(f'{len(failures)} failing questions.' if failures else 'All claims verified.')
    if report:
        lines = ['# Maths verification report', '', f'Generated by `scripts/verify_questions.py` with SymPy {sp.__version__}.', '',
                 f'- Questions checked: **{len(bank)}** (from {len(per_template)} templates)',
                 f'- Failing: **{len(failures)}**',
                 '- How each was confirmed: ' + ', '.join(f'{k} {v}' for k, v in methods.most_common()), '',
                 '| Template | Questions | Failing |', '| --- | --- | --- |']
        lines += [f'| `{t}` | {n} | {f} |' for t, (n, f) in sorted(per_template.items())]
        if failures:
            lines += ['', '## Failures', ''] + [f'- `{fid}`: {"; ".join(p)}' for fid, _, p in failures]
        open(report, 'w').write('\n'.join(lines) + '\n')
    sys.exit(1 if failures else 0)


if __name__ == '__main__':
    main()
