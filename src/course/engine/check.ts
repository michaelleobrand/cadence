// Checking what a student enters. The engine decides what is right; feedback text and
// the AI only ever build on these verdicts.
import { type Node, ParseError, equivalent, evaluate, mentions, parse, parseRule, solveLinearInY, symbols } from './expr';
import { compareSets, readPoint, readSet } from './answers';
import { type Affine, type Step, compose, sameImage, sameMap, validStep } from './transform';
import type { Answer, Question, SlipId } from '../content/types';

export type Verdict =
  | { ok: true; note?: string }
  | { ok: false; kind: 'slip'; slip: SlipId; note?: string }
  | { ok: false; kind: 'wrong'; note?: string }
  | { ok: false; kind: 'unreadable'; note: string };

export type AnswerInput = string | { x: string; y: string } | Step[] | number;

export type LineStatus = 'final' | 'stage' | 'slip' | 'wrong' | 'unreadable';
export interface LineVerdict { status: LineStatus; stage?: number; slip?: SlipId; note?: string }

type RuleAnswer = Extract<Answer, { kind: 'rule' }>;

function readRule(text: string): { node: ReturnType<typeof parse> } | { error: string } {
  try {
    // An equation such as y − 3 = 2(x − 1): solve it for y.
    if ((text.match(/=/g) ?? []).length === 1 && !/^\s*(y'?|[fg]\s*['′]?\s*\(\s*x\s*\)|dy\s*\/\s*dx)\s*=/i.test(text)) {
      const solved = solveLinearInY(text);
      if (solved) return { node: solved };
    }
    const node = parseRule(text);
    const extra = [...symbols(node)].filter((s) => s !== 'x');
    if (extra.length) return { error: `Use x as the only letter${extra.includes('y') ? ' (write the rule as y = …)' : ''}.` };
    return { node };
  } catch (e) {
    return { error: e instanceof ParseError ? e.message : 'I could not read that line.' };
  }
}

/** Check one line of working against the stages of a rule question. */
export function checkRuleLine(a: RuleAnswer, text: string): LineVerdict {
  const r = readRule(text);
  if ('error' in r) return { status: 'unreadable', note: r.error };
  return checkRuleNode(a, r.node);
}

/** Check an already-parsed line of working. */
export function checkRuleNode(a: RuleAnswer, node: Node): LineVerdict {
  const r = { node };
  if (equivalent(r.node, a.target)) return { status: 'final' };
  for (let i = a.stages.length - 1; i >= 0; i--) {
    if (equivalent(r.node, a.stages[i].node)) return { status: 'stage', stage: i, note: a.stages[i].note };
  }
  for (const s of a.slips) if (equivalent(r.node, s.node)) return { status: 'slip', slip: s.slip };
  return { status: 'wrong' };
}

function linearCoeffs(text: string, v: 'x' | 'y'): { a: number; b: number } | { error: string } {
  try {
    const node = parse(text);
    const other = v === 'x' ? 'y' : 'x';
    if (mentions(node, other)) return { error: `The ${v === 'x' ? 'first' : 'second'} coordinate should only use ${v}.` };
    const at = (t: number) => evaluate(node, { [v]: t });
    const b = at(0);
    const a = at(1) - b;
    if (![b, a].every(Number.isFinite) || Math.abs(at(2) - (2 * a + b)) > 1e-9 || Math.abs(at(-3) - (-3 * a + b)) > 1e-9) {
      return { error: 'Each coordinate should be a simple expression like 2x + 3.' };
    }
    return { a, b };
  } catch (e) {
    return { error: e instanceof ParseError ? e.message : 'I could not read that.' };
  }
}

export function readMapping(input: { x: string; y: string }): Affine | { error: string } {
  if (!input.x.trim() || !input.y.trim()) return { error: 'Fill in both coordinates.' };
  const x = linearCoeffs(input.x, 'x');
  if ('error' in x) return x;
  const y = linearCoeffs(input.y, 'y');
  if ('error' in y) return y;
  return { p: x.a, q: x.b, r: y.a, s: y.b };
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

export function checkAnswer(q: Question, input: AnswerInput): Verdict {
  const a = q.answer;
  switch (a.kind) {
    case 'rule': {
      const v = checkRuleLine(a, String(input));
      if (v.status === 'final') return { ok: true };
      if (v.status === 'unreadable') return { ok: false, kind: 'unreadable', note: v.note! };
      if (v.status === 'slip') return { ok: false, kind: 'slip', slip: v.slip! };
      if (v.status === 'stage') return { ok: false, kind: 'wrong', note: `That is right ${v.note}, but there are more steps to apply.` };
      return { ok: false, kind: 'wrong' };
    }
    case 'number': {
      try {
        const val = evaluate(parse(String(input)));
        if (near(val, a.target)) return { ok: true };
        const s = a.slips.find((x) => near(x.value, val));
        if (s) return { ok: false, kind: 'slip', slip: s.slip };
        // A rounded decimal of the right value: say so, because Exam 1 wants exact answers.
        if (/\d\.\d/.test(String(input)) && Math.abs(val - a.target) < 0.006 * Math.max(1, Math.abs(a.target))) {
          return { ok: false, kind: 'wrong', note: 'That looks like a rounded decimal. Give the exact value, such as sqrt(3)/2 or ln(2).' };
        }
        return { ok: false, kind: 'wrong' };
      } catch (e) {
        return { ok: false, kind: 'unreadable', note: e instanceof ParseError ? e.message : 'Type a number.' };
      }
    }
    case 'point': {
      const r = readPoint(String(input));
      if (!r.ok) return { ok: false, kind: 'unreadable', note: r.message };
      const { x, y, brackets } = r.value;
      const right = near(x, a.target[0]) && near(y, a.target[1]);
      if (right && brackets !== 'round') return { ok: false, kind: 'slip', slip: 'point-brackets', note: 'Your numbers are right.' };
      if (right) return { ok: true };
      const s = a.slips.find((p) => near(p.point[0], x) && near(p.point[1], y));
      if (s) return { ok: false, kind: 'slip', slip: s.slip };
      if (near(x, a.target[1]) && near(y, a.target[0])) return { ok: false, kind: 'wrong', note: 'The coordinates look swapped: x comes first.' };
      return { ok: false, kind: 'wrong' };
    }
    case 'range': {
      const r = readSet(String(input));
      if (!r.ok) return { ok: false, kind: 'unreadable', note: r.message };
      const c = compareSets(r.value, a.target);
      if (c === 'same') return { ok: true };
      if (c === 'brackets') return { ok: false, kind: 'slip', slip: 'interval-brackets', note: 'Your endpoints are right.' };
      if (c === 'order') return { ok: false, kind: 'slip', slip: 'interval-order' };
      if (c === 'infinityBracket') return { ok: false, kind: 'slip', slip: 'infinity-bracket', note: 'Your endpoints are right.' };
      const s = a.slips.find((x) => compareSets(r.value, x.set) === 'same');
      return s ? { ok: false, kind: 'slip', slip: s.slip } : { ok: false, kind: 'wrong' };
    }
    case 'mapping': {
      const m = readMapping(input as { x: string; y: string });
      if ('error' in m) return { ok: false, kind: 'unreadable', note: m.error };
      if (sameMap(m, a.target)) return { ok: true };
      const s = a.slips.find((x) => sameMap(x.map, m));
      return s ? { ok: false, kind: 'slip', slip: s.slip } : { ok: false, kind: 'wrong' };
    }
    case 'steps': {
      const steps = input as Step[];
      if (!steps.length) return { ok: false, kind: 'unreadable', note: 'Add at least one transformation.' };
      const bad = steps.find((st) => !validStep(st));
      if (bad) return { ok: false, kind: 'unreadable', note: bad.kind === 'dilate' ? 'A dilation factor has to be a positive number.' : 'A translation needs a distance that is not zero.' };
      const m = compose(steps);
      if (sameImage(a.family, m, a.target)) return { ok: true };
      const s = a.slips.find((x) => sameImage(a.family, x.map, m));
      return s ? { ok: false, kind: 'slip', slip: s.slip } : { ok: false, kind: 'wrong' };
    }
    case 'choice': {
      const i = Number(input);
      if (i === a.correct) return { ok: true };
      const slip = a.slips[i];
      return slip ? { ok: false, kind: 'slip', slip } : { ok: false, kind: 'wrong' };
    }
  }
}

/** Exam marks: full marks if right; on a two-mark question, one method mark for a single known slip. */
export function markAnswer(q: Question, v: Verdict): { got: number; of: number; lost: string[] } {
  if (v.ok) return { got: q.marks, of: q.marks, lost: [] };
  if (q.marks >= 2 && v.kind === 'slip') return { got: q.marks - 1, of: q.marks, lost: [q.marking?.[1] ?? 'Answer mark'] };
  return { got: 0, of: q.marks, lost: q.marking ?? ['Answer mark'] };
}
