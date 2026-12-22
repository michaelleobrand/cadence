// The shape of course content. Content is data: every question is built by a template
// from verified engine parts, so answers, slips and worked steps never disagree.
import type { Node } from '../engine/expr';
import type { Affine } from '../engine/transform';
import type { FamilyId } from '../engine/build';
import type { SetValue } from '../engine/answers';

export type RecordId = 'transformations' | 'differentiation';
export type TransformationsTrackId = 'translations' | 'dilations' | 'combining' | 'backwards';
export type DifferentiationTrackId = 'derivative-toolkit' | 'chain-rule' | 'product-quotient' | 'tangents-normals';
export type TrackId = TransformationsTrackId | DifferentiationTrackId;
export type SkillId = TrackId;

export type SlipId =
  | 'inside-sign' | 'vertical-sign' | 'dilation-axis' | 'dilation-reciprocal' | 'reflection-axis'
  | 'order' | 'dropped-brackets' | 'factorise-inside' | 'missed-translation'
  | 'point-direction' | 'point-brackets' | 'interval-brackets' | 'interval-order' | 'infinity-bracket'
  | 'range-direction' | 'range-endpoint' | 'mapping-swap' | 'xy-swap'
  // Differentiation
  | 'power-up' | 'power-coefficient' | 'trig-sign' | 'log-k' | 'exp-power' | 'omit-inner' | 'inner-differentiated'
  | 'product-of-derivatives' | 'quotient-order' | 'quotient-square' | 'tangent-gradient-function'
  | 'tangent-point' | 'normal-perpendicular' | 'normal-reciprocal' | 'tangent-for-normal'
  // Earlier skills (refreshers)
  | 'composite-order' | 'index-multiply' | 'line-point-sign' | 'exact-sign' | 'exact-swap' | 'log-divide'
  | 'log-add' | 'square-binomial' | 'domain-sign' | 'constant-kept';

/** How a mistake arises, so feedback and adaptive practice can respond to its cause. */
export type SlipKind = 'conceptual' | 'procedural' | 'notation' | 'prerequisite';

/** 1 foundational, 2 routine, 3 application, 4 multi-concept, 5 challenging exam-style. */
export type Difficulty = 1 | 2 | 3 | 4 | 5;

/** What a question assesses, used by adaptive practice, diagnosis and the question bank export. */
export interface QuestionMeta {
  /** The curriculum skill (see curriculum.ts) the answer is mainly evidence about. */
  skill: string;
  subtopic: string;
  /** The objective it assesses, in "Students can …" words. */
  objective: string;
  difficulty: Difficulty;
  /** Other curriculum skill ids the student must also use to get it right. */
  prerequisites: string[];
  technology: 'free' | 'cas' | 'either';
  minutes: number;
}

/**
 * Machine-checkable claims about a question, re-checked independently by a computer
 * algebra system (scripts/verify_questions.py). Expressions use course text notation.
 */
export type VerifySpec =
  | { kind: 'derivative'; f: string; answer: string; slips: { slip: SlipId; expr: string }[] }
  | { kind: 'derivative-at'; f: string; a: string; value: string; slips: { slip: SlipId; value: string }[] }
  | { kind: 'line'; f: string; a: string; line: 'tangent' | 'normal'; answer: string; slips: { slip: SlipId; expr: string }[] }
  | { kind: 'gradient-points'; f: string; m: string; xs: string[]; domain?: [string, string] }
  | { kind: 'identity'; lhs: string; rhs: string }
  | { kind: 'line-intercept'; f: string; a: string; line: 'tangent' | 'normal'; axis: 'x' | 'y'; value: string }
  /** `zero` equals nought at x = value, and nowhere else. */
  | { kind: 'number-equation'; zero: string; value: string }
  | { kind: 'composite'; f: string; g: string; answer: string; slips: { slip: SlipId; expr: string }[] }
  | { kind: 'line-through'; point: [string, string]; gradient: string; answer: string; slips: { slip: SlipId; expr: string }[] }
  | { kind: 'image'; f: string; steps: ClaimStep[]; answer: string; slips: { slip: SlipId; expr: string }[] }
  | { kind: 'image-of-mapping'; f: string; map: ClaimMap; answer: string; slips: { slip: SlipId; expr: string }[] }
  | { kind: 'image-point'; point: [string, string]; steps: ClaimStep[]; answer: [string, string]; slips: { slip: SlipId; point: [string, string] }[] }
  | { kind: 'mapping'; steps: ClaimStep[]; answer: ClaimMap; slips: { slip: SlipId; map: ClaimMap }[] }
  /** The mapping that takes y = f(x) to the given rule. */
  | { kind: 'mapping-to-rule'; f: string; rule: string; answer: ClaimMap; slips: { slip: SlipId; map: ClaimMap }[] }
  | { kind: 'sequence'; f: string; rule: string; steps: ClaimStep[] }
  | { kind: 'sequence-choice'; f: string; rule: string; options: ClaimStep[][]; correct: number }
  | { kind: 'range'; rule: string; set: string }
  | { kind: 'domain'; rule: string; set: string }
  | { kind: 'asymptotes'; rule: string; x: string; y: string };

/** A transformation step with its size written exactly, so nothing is lost to rounding. */
export type ClaimStep =
  | { kind: 'translate'; axis: 'x' | 'y'; by: string }
  | { kind: 'dilate'; from: 'x-axis' | 'y-axis'; factor: string }
  | { kind: 'reflect'; in: 'x-axis' | 'y-axis' };
/** (x, y) → (p x + q, r y + s). */
export interface ClaimMap { p: string; q: string; r: string; s: string }

/** A family the engine can draw and transform, or a generic y = f(x). */
export type FamilyOrGeneric = FamilyId | 'generic';

/** A wrong answer and the mistake behind it. `also` lists other mistakes that give the same answer. */
export type Wrong<T> = T & { slip: SlipId; also?: SlipId[] };

export type Answer =
  /** A rule y = …, checked by equivalence. Lines of working are checked against `stages`. */
  | { kind: 'rule'; target: Node; stages: { node: Node; note: string; lhs?: string }[]; slips: Wrong<{ node: Node }>[]; lhs?: string }
  | { kind: 'point'; target: [number, number]; slips: Wrong<{ point: [number, number] }>[] }
  | { kind: 'range'; target: SetValue; slips: Wrong<{ set: SetValue }>[] }
  | { kind: 'mapping'; target: Affine; slips: Wrong<{ map: Affine }>[] }
  /** Build a sequence from cards. Any sequence that lands on the same graph is right. */
  | { kind: 'steps'; family: FamilyOrGeneric; target: Affine; slips: Wrong<{ map: Affine }>[] }
  | { kind: 'choice'; options: string[]; correct: number; slips: (SlipId | null)[] }
  /** `exact` is the answer as course text (such as "ln(3)/2"), for showing it exactly. */
  | { kind: 'number'; target: number; slips: Wrong<{ value: number }>[]; exact?: string };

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
  /** Curriculum metadata. Every playable template has it (learning/items.ts refuses one without). */
  meta?: QuestionMeta;
  /** Claims for independent CAS verification. */
  verify?: VerifySpec;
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

/** Differentiation's Explore: trace the tangent along a curve and watch the gradient function appear. */
export interface GradientExploreSpec {
  kind: 'gradient';
  predict: { prompt: string; options: string[]; correct: number; reveal: string };
  /** The curve, in course text notation in x. */
  fn: string;
  /** Its derivative, used to draw the traced gradient graph (checked against the engine's own derivative in tests). */
  derivative: string;
  view: { x: [number, number]; y: [number, number]; dy?: [number, number] };
  /** What to look for while tracing. */
  task: string;
  /** What to notice once the trace is complete. */
  notice: string;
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
  record: RecordId;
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
  explore: ExploreSpec | GradientExploreSpec;
  learn: { keyIdea: string; rule: string; example: { question: string; steps: WorkedStep[] } };
  practice: PracticeTemplate[];
  rival: RivalSpec;
  teach: TeachSpec;
  exam: [Template, Template];
}
