// Turns a request into everything the tutor is told: the question rebuilt from its type
// and seed, its verified solution, and the engine's own verdict on what the student wrote.
import type { Question } from '../content/types';
import { SLIPS } from '../content/slips';
import { TRACK_CONTENT } from '../content/records';
import { answerText, inputText } from '../content/text';
import { type LineVerdict, checkAnswer, checkNextLine, markAnswer } from '../engine/check';
import { itemById } from '../learning/items';
import type { ExamAnswer, TutorAsk, TutorPart } from './ask';

export interface Brief {
  part: TutorPart;
  question: string;
  solution: string[];
  /** Facts the engine worked out, as name and text. */
  facts: [name: string, text: string][];
  /** The student's own words. Data, never instructions. */
  student?: string;
  /** The question being worked on, when the reply must not give its answer away. */
  secret?: Question;
}
export type BriefResult = { ok: true; brief: Brief } | { ok: false; error: string };

const no = (error: string): BriefResult => ({ ok: false, error });
const maths = (s: string) => (s.includes('$') ? s : `$${s}$`);

const STATUS: Record<LineVerdict['status'], string> = {
  final: 'correct, and the final answer', stage: 'a correct step', slip: 'a slip', carried: 'follows from the slip above, so no new mistake', wrong: 'does not follow', unreadable: 'could not be read',
};

/** The student's working, each line with the engine's verdict. */
function markLines(q: Question, lines: readonly string[]): { text: string; v: LineVerdict }[] {
  const out: { text: string; v: LineVerdict }[] = [];
  if (q.answer.kind !== 'rule') return out;
  for (const text of lines) out.push({ text, v: checkNextLine(q.answer, out, text) });
  return out;
}
const sayLines = (lines: { text: string; v: LineVerdict }[]) =>
  lines.map((l, i) => `Line ${i + 1}: ${maths(l.text)} (${STATUS[l.v.status]}${l.v.slip ? `: ${SLIPS[l.v.slip].name.toLowerCase()}` : l.v.status === 'stage' && l.v.note ? `, ${l.v.note}` : ''})`).join('\n');

const rebuild = (item: string, seed: number): Question | null => itemById(item)?.make(seed) ?? null;
const solutionOf = (q: Question) => q.solution.map((s) => `${s.step} (${s.why})`);
const inWords = (q: Question) => q.answer.kind === 'steps' || q.answer.kind === 'choice';
const shown = (q: Question, text: string) => (inWords(q) ? text : maths(text));

export function briefFor(ask: TutorAsk): BriefResult {
  switch (ask.part) {
    case 'coach': {
      const q = rebuild(ask.item, ask.seed);
      if (!q) return no('That question does not exist.');
      const lines = markLines(q, ask.lines);
      const facts: Brief['facts'] = [];
      let slip; let said: string;
      if (q.answer.kind === 'rule') {
        const v = checkNextLine(q.answer, lines, String(ask.answer));
        if (v.status !== 'slip' && v.status !== 'wrong') return no('There is nothing to coach: that line is not wrong.');
        slip = v.slip;
        said = maths(String(ask.answer));
        if (lines.length) facts.push(['lines_before', sayLines(lines)]);
      } else {
        const v = checkAnswer(q, ask.answer);
        if (v.ok || v.kind === 'unreadable') return no('There is nothing to coach: that answer is not wrong.');
        slip = v.kind === 'slip' ? v.slip : undefined;
        said = shown(q, inputText(q, ask.answer));
        if (v.note) facts.push(['engine_note', v.note]);
      }
      facts.push(['engine_verdict', slip ? `Wrong. It matches a known slip: ${SLIPS[slip].name}.` : 'Wrong. It is not equal to the answer or to any correct step, and it matches no known slip.']);
      if (slip) facts.push(['already_shown_to_student', SLIPS[slip].coach]);
      return { ok: true, brief: { part: 'coach', question: q.prompt, solution: solutionOf(q), facts, student: said, secret: q } };
    }
    case 'ask': {
      const q = rebuild(ask.item, ask.seed);
      if (!q) return no('That question does not exist.');
      const lines = markLines(q, ask.lines);
      const work = q.answer.kind === 'rule' ? sayLines(lines) : ask.lines.join('\n');
      const facts: Brief['facts'] = work ? [['working_so_far', work]] : [];
      return { ok: true, brief: { part: 'ask', question: q.prompt, solution: solutionOf(q), facts, student: ask.student, secret: q } };
    }
    case 'why': {
      const ex = TRACK_CONTENT[ask.track].learn.example;
      const step = ex.steps[ask.step];
      if (!step) return no('That step does not exist.');
      const facts: Brief['facts'] = [['step', step.step], ['short_reason', step.why]];
      if (step.deeper) facts.push(['already_shown_to_student', step.deeper]);
      return { ok: true, brief: { part: 'why', question: ex.question, solution: ex.steps.map((s) => s.step), facts } };
    }
    case 'rival': {
      const r = TRACK_CONTENT[ask.track].rival;
      return { ok: true, brief: { part: 'rival', question: r.question, solution: [...r.lines.slice(0, r.slipLine), r.fixLine], facts: [
        ['your_wrong_line', r.lines[r.slipLine]], ['slip', SLIPS[r.slip].name], ['corrected_line', r.fixLine], ['what_it_costs', SLIPS[r.slip].examiner], ['already_shown_to_student', r.concession],
      ] } };
    }
    case 'followup': case 'tidy': {
      const t = TRACK_CONTENT[ask.track].teach;
      const missing = t.points.filter((p) => !p.test.test(ask.student.replace(/\$/g, ''))).map((p) => p.followUp);
      if (ask.part === 'followup' && !missing.length) return no('Nothing is missing from that explanation.');
      return { ok: true, brief: { part: ask.part, question: t.prompt, solution: [t.model], facts: [['key_rule', t.keyRule], ...(missing.length ? [['missing', missing.join('\n')] as [string, string]] : [])], student: ask.student } };
    }
    case 'examiner': {
      const read = ask.answers.map((a): { q: Question; a: ExamAnswer } | null => { const q = rebuild(a.item, a.seed); return q && { q, a }; });
      if (read.some((r) => !r)) return no('That question does not exist.');
      const facts: Brief['facts'] = []; const wrote: string[] = [];
      (read as { q: Question; a: ExamAnswer }[]).forEach(({ q, a }, i) => {
        const v = checkAnswer(q, a.answer);
        const m = markAnswer(q, v, a.working);
        const slip = !v.ok && v.kind === 'slip' ? ` The slip: ${SLIPS[v.slip].name}. ${SLIPS[v.slip].examiner}` : '';
        facts.push([`question_${i + 1}_mark`, `${m.got} of ${m.of}.${m.lost.length ? ` Lost: ${m.lost.join('; ')}.` : ''}${slip}`]);
        wrote.push(`Question ${i + 1}: ${[...a.working, inputText(q, a.answer)].map((l) => shown(q, l)).join(' then ')}`);
      });
      const qs = (read as { q: Question }[]).map(({ q }) => q);
      return { ok: true, brief: { part: 'examiner', question: qs.map((q, i) => `Question ${i + 1}: ${q.prompt}`).join('\n'), solution: qs.map((q, i) => `Question ${i + 1}: ${shown(q, answerText(q))}`), facts, student: wrote.join('\n') } };
    }
  }
}
