// The shape of course content. Content is data: every question is built by a template
// from verified engine parts, so answers, slips and worked steps never disagree.
import type { Node } from '../engine/expr';
import type { Affine } from '../engine/transform';
import type { FamilyId } from '../engine/build';
import type { SetValue } from '../engine/answers';

export type TrackId = 'translations' | 'dilations' | 'combining' | 'backwards';
export type SkillId = TrackId;

export type SlipId =
  | 'inside-sign' | 'vertical-sign' | 'dilation-axis' | 'dilation-reciprocal' | 'reflection-axis'
  | 'order' | 'dropped-brackets' | 'factorise-inside' | 'missed-translation'
  | 'point-direction' | 'point-brackets' | 'interval-brackets' | 'interval-order' | 'infinity-bracket'
  | 'range-direction' | 'range-endpoint' | 'mapping-swap' | 'xy-swap';

/** A family the engine can draw and transform, or a generic y = f(x). */
export type FamilyOrGeneric = FamilyId | 'generic';

export type Answer =
  /** A rule y = …, checked by equivalence. Lines of working are checked against `stages`. */
  | { kind: 'rule'; target: Node; stages: { node: Node; note: string }[]; slips: { slip: SlipId; node: Node }[] }
  | { kind: 'point'; target: [number, number]; slips: { slip: SlipId; point: [number, number] }[] }
  | { kind: 'range'; target: SetValue; slips: { slip: SlipId; set: SetValue }[] }
  | { kind: 'mapping'; target: Affine; slips: { slip: SlipId; map: Affine }[] }
  /** Build a sequence from cards. Any sequence that lands on the same graph is right. */
  | { kind: 'steps'; family: FamilyOrGeneric; target: Affine; slips: { slip: SlipId; map: Affine }[] }
  | { kind: 'choice'; options: string[]; correct: number; slips: (SlipId | null)[] }
  | { kind: 'number'; target: number; slips: { slip: SlipId; value: number }[] };

/** One row of a worked solution: the step, then the reason. */
export interface WorkedStep { step: string; why: string; deeper?: string }

export interface Question {
  /** Template id plus seed, unique per variant. */
  id: string;
  template: string;
  track: TrackId;
  exam: 1 | 2;
  prompt: string;
  /** Optional picture: the parent graph (and its image, once answered). */
  graph?: { family: FamilyId; map?: Affine; points?: [number, number][] };
  answer: Answer;
  /** Rungs one and two of the hint ladder; rungs three and four come from `solution`. */
  hints: [string, string];
  solution: WorkedStep[];
  /** Lines of working already filled in, for a half-done first question. */
  given?: string[];
  /** Exam marks for this question, and what each mark is for. */
  marks: number;
  marking?: string[];
}

export type Template = (seed: number) => Question;

export interface PracticeTemplate { level: 1 | 2 | 3; make: Template }

export interface ExploreSpec {
  predict: { prompt: string; options: string[]; correct: number; reveal: string };
  family: FamilyId;
  /** Which handles the student gets. */
  controls: ('h' | 'k' | 'a' | 'b' | 'flipX' | 'flipY' | 'inner' | 'shift')[];
  /** Target the student matches by dragging. */
  target: Affine;
  /** What to notice once matched. */
  notice: string;
  /** For the order lab: the two steps whose order is explored. */
  lab?: 'order' | 'factor';
}

export interface RivalSpec {
  question: string;
  lines: string[];
  /** Index of the line with the slip. */
  slipLine: number;
  slip: SlipId;
  /** Three names to choose from; the correct one is `slip`. */
  options: SlipId[];
  concession: string;
  fixLine: string;
}

export interface TeachSpec {
  prompt: string;
  points: { id: string; test: RegExp; followUp: string }[];
  model: string;
  keyRule: string;
}

export interface TrackContent {
  id: TrackId;
  number: number;
  title: string;
  idea: string;
  minutes: number;
  canDo: string;
  skill: string;
  traps: string;
  cambridge: string;
  jacaranda: string;
  warmups: Template[];
  explore: ExploreSpec;
  learn: { keyIdea: string; rule: string; example: { question: string; steps: WorkedStep[] } };
  practice: PracticeTemplate[];
  rival: RivalSpec;
  teach: TeachSpec;
  exam: [Template, Template];
}
