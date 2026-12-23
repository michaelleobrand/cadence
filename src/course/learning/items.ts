// Every question type as the learner model sees it: which skill it is evidence about,
// which other skills it leans on, how hard it is, and how easily it can be guessed.
// This is the link between content and the model (a "Q-matrix"), built from each
// question's own metadata so the two cannot disagree.
import { ALL_TEMPLATES as TRANSFORMATIONS } from '../content/transformations';
import { ALL_TEMPLATES as DIFFERENTIATION } from '../content/differentiation';
import { ALL_TEMPLATES as REFRESHERS } from '../content/refreshers';
import { TRACK_CONTENT } from '../content/records';
import { TRACK_ORDER, isTrackId } from '../content/ids';
import type { Difficulty, Question, SlipId, Template, TrackId } from '../content/types';
import { DIFFICULTY_LOGITS, WRITTEN_GUESS } from './params';
import type { SkillCode } from './skills';

export interface Item {
  /** The template id, unique across the course. */
  id: string;
  make: Template;
  /** The lesson it is offered from. A refresher is offered from the lesson that needs it. */
  home: TrackId;
  /** The skill the answer is mainly evidence about. */
  target: SkillCode;
  /** Other skills that must also work for the answer to be right. */
  supports: SkillCode[];
  level: Difficulty;
  /** Difficulty on the same scale as proficiency (log-odds). */
  b: number;
  choice: boolean;
  /** Chance of a right answer with no knowledge. */
  guess: number;
  marks: number;
  minutes: number;
  /** Only used in exam checks, so a student never practises on the exact question type first. */
  examOnly: boolean;
  /** For each mistake its marker can name, how often a question of this type can catch it. */
  catches: ReadonlyMap<SlipId, number>;
  /** Different questions seen in a sample, up to the sample size: 1 means it never changes. */
  variety: number;
}

/** The mistakes one question's marker can name. */
export function slipsOf(q: Question): SlipId[] {
  const a = q.answer;
  if (a.kind === 'choice') return a.slips.filter((s): s is SlipId => s !== null);
  return a.slips.flatMap((s) => [s.slip, ...(s.also ?? [])]);
}

const SAMPLE = Array.from({ length: 24 }, (_, i) => i * 7 + 1);

function describe(make: Template, examOnly: Set<string>): Item {
  const qs = SAMPLE.map(make);
  const q = qs[0];
  if (!q.meta) throw new Error(`${q.template} has no metadata, so the learner model cannot use it`);
  const seen = new Map<SlipId, number>();
  for (const x of qs) for (const s of new Set(slipsOf(x))) seen.set(s, (seen.get(s) ?? 0) + 1);
  const choice = q.answer.kind === 'choice';
  return {
    id: q.template, make, home: q.track, target: q.meta.skill, supports: q.meta.prerequisites,
    level: q.meta.difficulty, b: DIFFICULTY_LOGITS[q.meta.difficulty],
    choice, guess: q.answer.kind === 'choice' ? 1 / q.answer.options.length : WRITTEN_GUESS,
    marks: q.marks, minutes: q.meta.minutes, examOnly: examOnly.has(q.template),
    catches: new Map([...seen].map(([s, n]) => [s, n / qs.length])),
    variety: new Set(qs.map((x) => x.prompt + JSON.stringify(x.answer.kind === 'choice' ? [...x.answer.options].sort() : ''))).size,
  };
}

let registry: Map<string, Item> | null = null;

function load(): Map<string, Item> {
  if (registry) return registry;
  const examOnly = new Set(TRACK_ORDER.flatMap((t) => TRACK_CONTENT[t].exam.map((e) => e(1).template)));
  registry = new Map();
  for (const make of [TRANSFORMATIONS, DIFFERENTIATION, REFRESHERS].flatMap((t) => Object.values(t))) {
    const item = describe(make, examOnly);
    if (registry.has(item.id)) throw new Error(`two question types are both called ${item.id}`);
    registry.set(item.id, item);
  }
  return registry;
}

export const allItems = (): Item[] => [...load().values()];
export const itemById = (id: string): Item | undefined => load().get(id);
export const itemsAbout = (skill: SkillCode): Item[] => allItems().filter((i) => i.target === skill);

/** Every skill some question gives evidence about, or leans on. */
export function trackedSkills(): SkillCode[] {
  return [...new Set(allItems().flatMap((i) => [i.target, ...i.supports]))];
}

/** Earlier skills that a lesson's questions lean on, and that Cadence can check directly. */
export function supportsOfLesson(track: TrackId): SkillCode[] {
  const used = new Set(itemsAbout(track).flatMap((i) => i.supports));
  return [...used].filter((s) => !isTrackId(s) && itemsAbout(s).length > 0);
}
