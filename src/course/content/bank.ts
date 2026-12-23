// The question bank as plain data: every template of every playable record, generated
// over a range of seeds, with its metadata and the claims an independent computer algebra
// system re-checks (scripts/verify_questions.py). Used by tests and by `npm run verify:maths`.
import type { Question, Template } from './types';
import { ALL_TEMPLATES as DIFFERENTIATION } from './differentiation';
import { ALL_TEMPLATES as TRANSFORMATIONS } from './transformations';
import { ALL_TEMPLATES as REFRESHERS } from './refreshers';
import { ratText, tex } from '../engine/build';
import { mappingText, setTextFor } from './gen';

export interface BankEntry {
  id: string;
  record: string;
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
    case 'point': return `(${ratText(a.target[0])}, ${ratText(a.target[1])})`;
    case 'range': return setTextFor(a.target);
    case 'mapping':
    case 'steps': return mappingText(a.target);
  }
}

/** Every template a student can meet, by where it belongs. */
export const SOURCES: Record<string, Record<string, Template>> = {
  transformations: TRANSFORMATIONS, differentiation: DIFFERENTIATION, refreshers: REFRESHERS,
};

export function buildBank(seeds: number[]): BankEntry[] {
  const out: BankEntry[] = [];
  for (const [record, templates] of Object.entries(SOURCES)) {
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
