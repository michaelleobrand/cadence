// The question bank as plain data: every template of every playable record, generated
// over a range of seeds, with its metadata and the claims an independent computer algebra
// system re-checks (scripts/verify_questions.py). Used by tests and by `npm run verify:maths`.
import type { Question, RecordId } from './types';
import { ALL_TEMPLATES as DIFFERENTIATION } from './differentiation';
import { tex } from '../engine/build';

export interface BankEntry {
  id: string;
  record: RecordId;
  template: string;
  track: string;
  exam: 1 | 2;
  marks: number;
  prompt: string;
  answer: { kind: Question['answer']['kind']; text: string };
  meta: Question['meta'];
  verify: Question['verify'] | null;
}

function answerOf(q: Question): string {
  const a = q.answer;
  switch (a.kind) {
    case 'rule': return tex(a.target);
    case 'number': return a.exact ?? String(a.target);
    case 'choice': return a.options[a.correct];
    default: return '';
  }
}

/** Records whose templates carry verification claims. Transformations is checked by its own engine tests. */
export const VERIFIED_RECORDS: Partial<Record<RecordId, Record<string, (seed: number) => Question>>> = {
  differentiation: DIFFERENTIATION,
};

export function buildBank(seeds: number[]): BankEntry[] {
  const out: BankEntry[] = [];
  for (const [record, templates] of Object.entries(VERIFIED_RECORDS) as [RecordId, Record<string, (seed: number) => Question>][]) {
    for (const make of Object.values(templates)) {
      for (const seed of seeds) {
        const q = make(seed);
        out.push({
          id: q.id, record, template: q.template, track: q.track, exam: q.exam, marks: q.marks, prompt: q.prompt,
          answer: { kind: q.answer.kind, text: answerOf(q) }, meta: q.meta, verify: q.verify ?? null,
        });
      }
    }
  }
  return out;
}
