// Answers as course text: the verified one, and what a student entered.
import type { AnswerInput } from '../engine/check';
import { type Step, standardSteps } from '../engine/transform';
import { describeSeq, mappingText, pointText, ruleText, setTextFor } from './gen';
import type { Question } from './types';

/** The verified answer. */
export function answerText(q: Question): string {
  const a = q.answer;
  switch (a.kind) {
    case 'rule': return a.lhs ? `${a.lhs} = ${ruleText(a.target).slice(4)}` : ruleText(a.target);
    case 'point': return pointText(a.target);
    case 'range': return setTextFor(a.target);
    case 'mapping': return mappingText(a.target);
    case 'steps': return describeSeq(standardSteps(a.target));
    case 'choice': return a.options[a.correct];
    case 'number': return a.exact ?? String(a.target);
  }
}

export function inputText(q: Question, input: AnswerInput): string {
  if (q.answer.kind === 'steps') return Array.isArray(input) && input.length ? describeSeq(input as Step[]) : '(no steps)';
  if (q.answer.kind === 'choice') return q.answer.options[Number(input)] ?? '';
  if (q.answer.kind === 'mapping') { const m = input as { x: string; y: string }; return `(x, y) → (${m.x}, ${m.y})`; }
  return String(input);
}
