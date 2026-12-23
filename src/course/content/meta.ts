// Question metadata, built from the curriculum so a tag can never name a skill or an
// objective that does not exist.
import { SKILL_BY_ID } from './curriculum';
import type { Difficulty, Question, QuestionMeta, Template } from './types';

export interface Tag {
  /** The one skill a right or wrong answer is mainly evidence about. */
  skill: string;
  sub: string;
  /** Which of the skill's objectives it assesses. */
  obj?: number;
  d: Difficulty;
  /**
   * Other skills the student must also use to get it right. Kept to the one or two that
   * can really cause a wrong answer: each extra name spreads the blame for a mistake.
   */
  pre: string[];
  tech?: QuestionMeta['technology'];
  min: number;
}

export function questionMeta(t: Tag): QuestionMeta {
  const skill = SKILL_BY_ID[t.skill];
  if (!skill) throw new Error(`no such skill: ${t.skill}`);
  for (const p of t.pre) if (!SKILL_BY_ID[p]) throw new Error(`no such skill: ${p}`);
  const objective = skill.objectives[t.obj ?? 0];
  if (!objective) throw new Error(`${t.skill} has no objective ${t.obj}`);
  return { skill: t.skill, subtopic: t.sub, objective, difficulty: t.d, prerequisites: t.pre, technology: t.tech ?? 'free', minutes: t.min };
}

/** Adds each question's tag from a table keyed by template id. */
export const taggedFrom = (table: Record<string, Tag>) => (make: Template): Template => (seed) => {
  const q: Question = make(seed);
  const t = table[q.template];
  if (!t) throw new Error(`${q.template} has no tag`);
  return { ...q, meta: questionMeta(t) };
};
