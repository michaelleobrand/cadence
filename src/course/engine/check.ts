// Checking what a student enters. The engine decides what is right; feedback text and
// the AI only ever build on these verdicts.
import { type Node, ParseError, compareRules, equivalent, evaluate, mentions, parse, readings, ruleBody, solveLinearInY, symbols, toText } from './expr';
import { compareSets, readPoint, readSet } from './answers';
import { UNFINISHED_NOTE, hasDecimal, hasLongDecimal, terminates, unfinished } from './form';
import { type Affine, type Step, compose, sameImage, sameMap, validStep } from './transform';
import type { Answer, Question, SlipId } from '../content/types';

export type Verdict =
  | { ok: true; note?: string }
  /** `also` lists other known mistakes that give exactly the same wrong answer. */
  | { ok: false; kind: 'slip'; slip: SlipId; also?: SlipId[]; note?: string }
  | { ok: false; kind: 'wrong'; note?: string }
  /** Not an attempt yet: unreadable, unfinished, or typed so it could mean two things. */
  | { ok: false; kind: 'unreadable'; note: string };

export type AnswerInput = string | { x: string; y: string } | Step[] | number;

/**
 * `carried` is a line that follows correctly from an earlier wrong line: the slip is
 * still there, but no new mistake was made.
 */
export type LineStatus = 'final' | 'stage' | 'slip' | 'carried' | 'wrong' | 'unreadable';
export interface LineVerdict { status: LineStatus; stage?: number; slip?: SlipId; also?: SlipId[]; note?: string }

type RuleAnswer = Extract<Answer, { kind: 'rule' }>;

const PREFIXED = /^\s*(y'?|[fg]\s*['′]?\s*\(\s*x\s*\)|dy\s*\/\s*dx)\s*=/i;

/** Every way the typed line could be meant, the strict reading first. */
function readRule(typed: string): { nodes: Node[] } | { error: string } {
  const text = typed.replace(/X/g, 'x');
  try {
    // An equation such as y − 3 = 2(x − 1): solve it for y.
    if ((text.match(/=/g) ?? []).length === 1 && !PREFIXED.test(text)) {
      const solved = solveLinearInY(text);
      if (solved) return { nodes: [solved] };
    }
    const nodes = readings(ruleBody(text));
    const extra = [...symbols(nodes[0])].filter((s) => s !== 'x');
    if (extra.length) return { error: `Use x as the only letter${extra.includes('y') ? ' (write the rule as y = …)' : ''}.` };
    return { nodes };
  } catch (e) {
    return { error: e instanceof ParseError ? e.message : 'I could not read that line.' };
  }
}

/** The message for a line that is right under one reading but not the one Cadence took. */
const askForBrackets = (read: Node, meant: Node) =>
  `That can be read two ways. I read it as ${toText(read)}. If you mean ${toText(meant)}, add brackets to show it.`;

/** Check one line of working against the stages of a rule question. */
export function checkRuleLine(a: RuleAnswer, text: string): LineVerdict {
  const r = readRule(text);
  if ('error' in r) return { status: 'unreadable', note: r.error };
  const v = checkRuleNode(a, r.nodes[0]);
  if (v.status !== 'wrong' && v.status !== 'slip') return v;
  // Never mark a line wrong because of how the typing was read: if another fair reading
  // is right, ask for brackets instead.
  const meant = r.nodes.slice(1).find((n) => { const s = checkRuleNode(a, n).status; return s === 'final' || s === 'stage'; });
  if (meant) return { status: 'unreadable', note: askForBrackets(r.nodes[0], meant) };
  // The right values with a different natural domain, such as ln(x²) for 2ln(x), is a
  // matter of how it is written. Ask, rather than mark it wrong without a reason.
  return v.status === 'wrong' && compareRules(r.nodes[0], a.target) === 'domain' ? { status: 'unreadable', note: DOMAIN_NOTE } : v;
}

const DOMAIN_NOTE = 'This has the right values, but it is not defined for the same x values as the answer. Write it so that it is.';

/** Check an already-parsed line of working. */
export function checkRuleNode(a: RuleAnswer, node: Node): LineVerdict {
  if (equivalent(node, a.target)) return { status: 'final' };
  for (let i = a.stages.length - 1; i >= 0; i--) {
    if (equivalent(node, a.stages[i].node)) return { status: 'stage', stage: i, note: a.stages[i].note };
  }
  for (const s of a.slips) if (equivalent(node, s.node)) return { status: 'slip', slip: s.slip, ...(s.also?.length ? { also: s.also } : {}) };
  return { status: 'wrong' };
}

/**
 * Check a line in the light of the lines before it. A line that is just an earlier wrong
 * line rewritten is reported as `carried`, not as a second mistake.
 */
export function checkNextLine(a: RuleAnswer, before: { text: string; v: LineVerdict }[], text: string): LineVerdict {
  const v = checkRuleLine(a, text);
  if (v.status !== 'wrong' && v.status !== 'slip') return v;
  const r = readRule(text);
  if ('error' in r) return v;
  for (const line of [...before].reverse()) {
    if (line.v.status !== 'wrong' && line.v.status !== 'slip' && line.v.status !== 'carried') continue;
    const prev = readRule(line.text);
    if ('nodes' in prev && equivalent(prev.nodes[0], r.nodes[0])) return { status: 'carried', slip: line.v.slip, also: line.v.also };
  }
  return v;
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

/** A named mistake, with any others that give the same answer. */
const named = (s: { slip: SlipId; also?: SlipId[] }, note?: string): Verdict =>
  ({ ok: false, kind: 'slip', slip: s.slip, ...(s.also?.length ? { also: s.also } : {}), ...(note ? { note } : {}) });

function checkNumber(a: Extract<Answer, { kind: 'number' }>, text: string): Verdict {
  let nodes: Node[];
  try {
    const body = /^\s*[a-z]\s*=(.*)$/i.exec(text)?.[1] ?? text;
    nodes = readings(body);
  } catch (e) {
    return { ok: false, kind: 'unreadable', note: e instanceof ParseError ? e.message : 'Type a number.' };
  }
  const val = evaluate(nodes[0]);
  if (Number.isNaN(val)) return { ok: false, kind: 'unreadable', note: symbols(nodes[0]).size ? 'The answer should be a number, with no letters except π and e.' : "That doesn't work out to a number." };
  const undone = unfinished(nodes[0]);
  if (undone) return { ok: false, kind: 'unreadable', note: UNFINISHED_NOTE[undone] };
  if (near(val, a.target) && (terminates(a.target) || !hasLongDecimal(text))) return { ok: true };
  const meant = nodes.slice(1).find((n) => near(evaluate(n), a.target) && !unfinished(n));
  if (meant) return { ok: false, kind: 'unreadable', note: askForBrackets(nodes[0], meant) };
  const s = a.slips.find((x) => near(x.value, val));
  if (s) return named(s);
  // A rounded decimal of the right value: say so, because Exam 1 wants exact answers.
  if (hasDecimal(text) && !terminates(a.target) && Math.abs(val - a.target) < 0.006 * Math.max(1, Math.abs(a.target))) {
    return { ok: false, kind: 'wrong', note: 'That is a rounded decimal. Give the exact value, such as sqrt(3)/2 or ln(2).' };
  }
  return { ok: false, kind: 'wrong' };
}

export function checkAnswer(q: Question, input: AnswerInput): Verdict {
  const a = q.answer;
  switch (a.kind) {
    case 'rule': {
      const v = checkRuleLine(a, String(input));
      if (v.status === 'final') return { ok: true };
      if (v.status === 'unreadable') return { ok: false, kind: 'unreadable', note: v.note! };
      if (v.status === 'slip') return named({ slip: v.slip!, also: v.also });
      if (v.status === 'stage') return { ok: false, kind: 'wrong', note: `That is right ${v.note}, but there are more steps to apply.` };
      return { ok: false, kind: 'wrong' };
    }
    case 'number': return checkNumber(a, String(input));
    case 'point': {
      const r = readPoint(String(input));
      if (!r.ok) return { ok: false, kind: 'unreadable', note: r.message };
      const { x, y, brackets } = r.value;
      const right = near(x, a.target[0]) && near(y, a.target[1]);
      if (right && brackets !== 'round') return { ok: false, kind: 'slip', slip: 'point-brackets', note: 'Your numbers are right.' };
      if (right) return { ok: true };
      const s = a.slips.find((p) => near(p.point[0], x) && near(p.point[1], y));
      if (s) return named(s);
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
      return s ? named(s) : { ok: false, kind: 'wrong' };
    }
    case 'mapping': {
      const m = readMapping(input as { x: string; y: string });
      if ('error' in m) return { ok: false, kind: 'unreadable', note: m.error };
      if (sameMap(m, a.target)) return { ok: true };
      const s = a.slips.find((x) => sameMap(x.map, m));
      return s ? named(s) : { ok: false, kind: 'wrong' };
    }
    case 'steps': {
      const steps = input as Step[];
      if (!steps.length) return { ok: false, kind: 'unreadable', note: 'Add at least one transformation.' };
      const bad = steps.find((st) => !validStep(st));
      if (bad) return { ok: false, kind: 'unreadable', note: bad.kind === 'dilate' ? 'A dilation factor has to be a positive number.' : 'A translation needs a distance that is not zero.' };
      const m = compose(steps);
      if (sameImage(a.family, m, a.target)) return { ok: true };
      const s = a.slips.find((x) => sameImage(a.family, x.map, m));
      return s ? named(s) : { ok: false, kind: 'wrong' };
    }
    case 'choice': {
      const i = Number(input);
      if (i === a.correct) return { ok: true };
      const slip = a.slips[i];
      return slip ? { ok: false, kind: 'slip', slip } : { ok: false, kind: 'wrong' };
    }
  }
}

/** Mistakes that replace the method itself, so no method mark survives them. */
const WRONG_METHOD: ReadonlySet<SlipId> = new Set(['product-of-derivatives', 'mapping-swap', 'tangent-gradient-function']);

/**
 * Exam marks. Full marks if the answer is right. On a question with a method mark, that
 * mark is kept when the working shows a correct step, or when the answer matches a single
 * known slip in an otherwise correct method. Working never lowers a mark.
 */
export function markAnswer(q: Question, v: Verdict, working: string[] = []): { got: number; of: number; lost: string[] } {
  if (v.ok) return { got: q.marks, of: q.marks, lost: [] };
  const a = q.answer;
  const shown = a.kind === 'rule' && working.some((line) => { const s = checkRuleLine(a, line).status; return s === 'stage' || s === 'final'; });
  const oneSlip = v.kind === 'slip' && !WRONG_METHOD.has(v.slip);
  if (q.marks >= 2 && (shown || oneSlip)) return { got: q.marks - 1, of: q.marks, lost: [q.marking?.[1] ?? 'Answer mark'] };
  return { got: 0, of: q.marks, lost: q.marking ?? ['Answer mark'] };
}
