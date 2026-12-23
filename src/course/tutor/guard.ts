// Checks every reply before a student sees it. The prompt asks the model not to give the
// answer away or make maths up; this is what makes sure. A reply that fails is dropped
// and the student keeps the preset feedback, which was written and checked by hand.
import type { Question } from '../content/types';
import { checkAnswer, checkRuleLine } from '../engine/check';
import { equivalent, evaluate, symbols, tryParse } from '../engine/expr';
import { type Step, standardSteps } from '../engine/transform';
import { TUTOR_LIMITS } from './ask';
import type { Brief } from './brief';

export type Refusal = 'not-json' | 'empty' | 'too-long' | 'link' | 'gives-answer' | 'gives-step' | 'new-numbers' | 'false-maths' | 'format';
export type Checked = { ok: true; text: string } | { ok: false; reason: Refusal };

const tidy = (s: string) => s.replace(/[−–—]/g, '-').replace(/[×·]/g, '*').replace(/\s+/g, ' ');
export const squash = (s: string) => tidy(s).toLowerCase().replace(/\$/g, '').replace(/√\s*\(?/g, 'sqrt(').replace(/\s+/g, '').replace(/^y=/, '');

/** Is this word part of a formula rather than a sentence? */
const MATHY = /^(?=.*[\dxyeπ=+*/^()[\]√']|pi|inf)(?:sqrt|pi|infinity|inf|cbrt|sin|cos|tan|log_?e?|ln|exp|dy|dx|[\d.,xyeghfπ√=+\-*/^()[\]{}\\∞≤≥<>|→R'′])+[.,;:?]?$/;

/** The maths in a reply: whatever is between dollar signs, and any formula written without them. */
export function mathsIn(text: string): string[] {
  const out = [...text.matchAll(/\$([^$]+)\$/g)].map((m) => m[1]);
  let run: string[] = [];
  const flush = () => { const s = run.join(' ').replace(/[.,;:?]+$/, ''); if (/[\dxyπ]|pi/.test(s)) out.push(s); run = []; };
  for (const word of tidy(text.replace(/\$[^$]+\$/g, ' ¦ ')).split(' ')) {
    if (word === '-' ? run.length > 0 : MATHY.test(word)) { run.push(word); if (/[.;:?]$/.test(word)) flush(); } else flush();
  }
  flush();
  return out.map(tidy);
}

/** Splits at commas that are not inside brackets. */
function split(s: string, by: RegExp): string[] {
  const out: string[] = []; let depth = 0; let from = 0;
  for (let i = 0; i < s.length; i++) {
    if ('([{'.includes(s[i])) depth += 1; else if (')]}'.includes(s[i])) depth -= 1;
    else if (depth === 0 && by.test(s[i])) { out.push(s.slice(from, i)); from = i + 1; }
  }
  return [...out, s.slice(from)].map((p) => p.trim()).filter(Boolean);
}
/** The two sides, or more, of a statement. */
const sides = (s: string) => split(s, /=/);
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
/** Every bracketed pair in a piece of maths, at any depth. */
const pairs = (s: string) => {
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    if (!'(['.includes(s[i])) continue;
    let depth = 0;
    for (let j = i; j < s.length; j++) { if ('(['.includes(s[j])) depth += 1; else if (')]'.includes(s[j])) { depth -= 1; if (depth === 0) { const p = s.slice(i, j + 1); if (split(p.slice(1, -1), /,/).length === 2) out.push(p); break; } } }
  }
  return out;
};
const inner = (p: string) => split(p.slice(1, -1), /,/);

/** Does this text describe this transformation? */
function describes(text: string, st: Step): boolean {
  const n = (v: number) => { const a = Math.abs(v); const frac = [2, 3, 4, 5, 6, 8].map((d) => [Math.round(a * d), d]).find(([t, d]) => Math.abs(t / d - a) < 1e-9); return [String(a), ...(frac ? [`${frac[0]}/${frac[1]}`] : [])].map((x) => x.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('|'); };
  const t = tidy(text).toLowerCase().replace(/\$/g, '');
  if (st.kind === 'dilate') return new RegExp(`factor (of )?(${n(st.factor)})(?![\\d/.])[^.;]{0,30}${st.from}`).test(t);
  if (st.kind === 'reflect') return new RegExp(`reflect[^.;]{0,20}${st.in}`).test(t);
  const dir = st.axis === 'x' ? (st.by > 0 ? 'right|positive direction of the x' : 'left|negative direction of the x') : (st.by > 0 ? 'up|positive direction of the y' : 'down|negative direction of the y');
  return new RegExp(`(?<![\\d/.])(${n(st.by)})(?![\\d/.])( units?)?[^.;]{0,20}(${dir})`).test(t);
}

/** Plain enough to turn up in any explanation, so it only counts as the answer after an equals sign. */
const plain = (piece: string) => squash(piece).length < 3;

/** Does the reply state the answer, in any form? */
export function givesAnswer(q: Question, reply: string, known: string): boolean {
  const a = q.answer;
  const bits = mathsIn(reply);
  const seen = squash(known);
  const said = (piece: string) => { const s = squash(piece); return s.length > 0 && seen.includes(s); };
  /** Each side of each statement: the part it is in, the side, and whether something comes before it. */
  const claims = bits.flatMap((b) => split(b, /[,;]/).flatMap((part) => sides(part).map((side, i) => ({ part, side, after: i > 0 }))));
  /** Counts as giving it away unless the student can already see it, and not as the answer. */
  const fresh = (c: { part: string; side: string; after: boolean }, short: boolean) => (c.after ? !said(c.part) : !said(c.side) && !short) || offered(reply, c.side);
  switch (a.kind) {
    case 'rule':
      return claims.some((c) => isRule(a, c.side) && fresh(c, plain(c.side)));
    case 'number':
      return claims.some((c) => { const n = tryParse(c.side); return !!n && symbols(n).size === 0 && near(evaluate(n), a.target) && fresh(c, false) && !(/^x=/.test(squash(c.part)) && said(c.side)); });
    case 'point': {
      if (bits.some((b) => pairs(b).some((p) => !said(p) && checkAnswer(q, p).ok))) return true;
      const has = (v: 'x' | 'y', t: number) => bits.some((b) => split(b, /[,;]/).some((p) => { const s = sides(p); const n = s.length > 1 && s[0] === v ? tryParse(s.at(-1)!) : null; return !!n && symbols(n).size === 0 && near(evaluate(n), t); }));
      return has('x', a.target[0]) && has('y', a.target[1]);
    }
    case 'range':
    {
      const flat = tidy(reply).replace(/\$/g, '');
      const sets = [...bits.flatMap((b) => [b, ...sides(b)]), ...pairs(flat), ...(flat.match(/(?:\bR|ℝ) ?\\ ?\{[^}]*\}/g) ?? [])];
      return sets.some((p) => (!said(p) || offered(reply, p)) && checkAnswer(q, p).ok) || (checkAnswer(q, 'R').ok && /\ball real\b/i.test(flat)) || (checkAnswer(q, 'R').ok && offered(reply, 'R'));
    }
    case 'mapping':
      return bits.some((b) => pairs(b).some((p) => { const [x, y] = inner(p); return !said(p) && checkAnswer(q, { x, y }).ok; }));
    case 'steps':
      return standardSteps(a.target).every((st) => describes(reply, st));
    case 'choice': {
      if (new RegExp(`\\b(option|answer|choose|pick|choice)( is| should be|:)? \\(?${String.fromCharCode(65 + a.correct)}\\b`).test(reply)) return true;
      const right = a.options[a.correct];
      return (squash(right).length >= 4 && squash(reply).includes(squash(right)) && !said(right)) || offered(reply, right);
    }
  }
}
/**
 * Is this offered as the answer? Short answers such as 2 or 3x turn up in honest hints, so
 * they count only after words such as "it should be" or "you get".
 */
function offered(reply: string, piece: string): boolean {
  const flat = tidy(reply).replace(/\$/g, '');
  const p = tidy(piece).replace(/\$/g, '').trim().replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/ /g, ' ?');
  return new RegExp(`(\\b(be|is|it's|get|gets|gives|give|equals|makes|want|need|try|choose|pick|write|answer|about|maybe|option)( to| this| that)?:? |[=→] ?)\\(?${p}(?![\\d^*/x(]|\\.\\d| ?[-+*/^=])`, 'i').test(flat);
}
const isRule = (a: Extract<Question['answer'], { kind: 'rule' }>, s: string) => { const n = tryParse(s); return !!n && equivalent(n, a.target); };

/** The next correct line, written out in full, when the student has not got there. */
function givesStep(q: Question, reply: string, known: string): boolean {
  const a = q.answer;
  if (a.kind !== 'rule') return false;
  const seen = squash(known);
  return mathsIn(reply).some((b) => sides(b).slice(-1).some((s) => !seen.includes(squash(s)) && !!tryParse(s) && squash(s).length >= 5 && (sides(b).length > 1 || offered(reply, s)) && checkRuleLine(a, s).status === 'stage'));
}

const numbersIn = (s: string) => (tidy(s).match(/\d+(?:\.\d+)?/g) ?? []).map((n) => String(Number(n)));
const HELPLINES = ['1800', '55', '13', '11', '14', '000', '0'];

/**
 * An equation that is false, and that nobody but the tutor wrote. Both sides are worked
 * out: numbers must agree, and expressions in x must agree for every x unless the
 * equation is one to be solved, which it can only be if it was already there.
 */
function falseMaths(reply: string, known: string): boolean {
  const seen = squash(known);
  return mathsIn(reply).some((b) => split(b, /[,;]/).some((part) => {
    const ss = sides(part);
    for (let i = 1; i < ss.length; i++) {
      const [l, r] = [tryParse(ss[i - 1]), tryParse(ss[i])];
      if (!l || !r || /[a-z]'?\(x\)|dy|f\(|g\(/i.test(ss[i - 1])) continue;
      const [sl, sr] = [symbols(l), symbols(r)];
      if ([...sl, ...sr].some((s) => s !== 'x')) continue;
      // "x = 3" names a value to try. It claims nothing.
      if (/^x$/.test(ss[i - 1])) continue;
      if (seen.includes(squash(`${ss[i - 1]}=${ss[i]}`))) continue;
      if (!sl.size && !sr.size) {
        const [u, v] = [evaluate(l), evaluate(r)];
        // A rounded decimal is fair if it says so by being one.
        if (Number.isFinite(u) && Number.isFinite(v) && !near(u, v) && !(/\d\.\d/.test(ss[i]) && Math.abs(u - v) < 0.006 * Math.max(1, Math.abs(u)))) return true;
      } else if (!equivalent(l, r)) return true;
    }
    return false;
  }));
}

export function checkReply(brief: Brief, raw: unknown): Checked {
  let data: unknown = raw;
  if (typeof raw === 'string') try { data = JSON.parse(raw); } catch { return { ok: false, reason: 'not-json' }; }
  const text = typeof data === 'object' && data !== null && typeof (data as { text?: unknown }).text === 'string' ? (data as { text: string }).text.trim() : '';
  if (!text) return { ok: false, reason: 'empty' };
  if (text.length > TUTOR_LIMITS.reply) return { ok: false, reason: 'too-long' };
  if (/https?:|www\.|<\/?[a-z][^>]*>/i.test(text)) return { ok: false, reason: 'link' };
  if (/\\[a-z]+/i.test(text) || (text.match(/\$/g) ?? []).length % 2) return { ok: false, reason: 'format' };
  const known = [brief.question, ...brief.solution, ...brief.facts.map((f) => f[1]), brief.student ?? ''].join(' ¦ ');
  if (falseMaths(text, known)) return { ok: false, reason: 'false-maths' };
  if (brief.secret) {
    const q = brief.secret;
    // What the student can already see. The solution is not on their screen.
    const open = [q.prompt, ...brief.facts.map((f) => f[1]), brief.student ?? ''].join(' ¦ ');
    if (givesAnswer(q, text, open)) return { ok: false, reason: 'gives-answer' };
    if (givesStep(q, text, open)) return { ok: false, reason: 'gives-step' };
    const fine = new Set(['0', '1', '2', ...HELPLINES, ...numbersIn(known)]);
    if (numbersIn(text).some((n) => !fine.has(n))) return { ok: false, reason: 'new-numbers' };
  }
  return { ok: true, text };
}
