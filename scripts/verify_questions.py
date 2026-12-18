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
         'ln': sp.log, 'log': sp.log, 'exp': sp.exp, 'abs': sp.Abs}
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
    out = []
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
        else:
            out.append(v)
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
    for _ in range(60):
        xv = sp.Rational(rnd.randint(-700, 700), 100)
        try:
            va, vb = complex(a.subs(x, xv).evalf(30)), complex(b.subs(x, xv).evalf(30))
        except Exception:  # noqa: BLE001
            continue
        if abs(va.imag) > 1e-12 or abs(vb.imag) > 1e-12:
            continue
        if abs(va - vb) > 1e-9 * max(1, abs(va)):
            return False, 'differs'
        agree += 1
    return (agree >= 10, 'numeric' if agree >= 10 else 'undetermined')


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
    path = args[0] if args else '.cache/question-bank.json'
    bank = json.load(open(path))
    failures, methods, per_template = [], Counter(), defaultdict(lambda: [0, 0])
    for entry in bank:
        try:
            problems, notes, method = check(entry)
        except Exception as e:  # noqa: BLE001
            problems, notes, method = [f'could not check: {e}'], [], 'error'
        methods[method] += 1
        per_template[entry['template']][0] += 1
        if problems:
            per_template[entry['template']][1] += 1
            failures.append((entry['id'], entry['prompt'], problems))
    print(f'Checked {len(bank)} generated questions from {len(per_template)} templates with SymPy {sp.__version__}.')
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
