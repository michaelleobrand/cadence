// Diagnosis: what the student's own attempts say about what to work on next.
// Pure functions over CourseState, so every rule here is unit-tested.
//
// Three ideas, kept deliberately simple and explainable to a student:
//  1. A slip is "open" until the student gets two questions right afterwards that could
//     have caught it. A question can catch a slip when its answer checker names that slip.
//  2. A slip's kind says what to do about it: rethink an idea (conceptual), tighten a step
//     (procedural), fix a mark (notation), or refresh an earlier skill (prerequisite).
//  3. Producing an answer is stronger evidence than recognising one. When a student is
//     reliable on multiple choice but not on answers they write, Cadence says so.
import type { Question, RecordId, SlipId, SlipKind, Template, TrackId } from '../content/types';
import { ALL_TEMPLATES as TRANSFORMATIONS } from '../content/transformations';
import { ALL_TEMPLATES as DIFFERENTIATION } from '../content/differentiation';
import { SLIPS, slipKind } from '../content/slips';
import { recordOfTrack } from '../content/ids';
import type { Attempt, CourseState } from './progress';

/** Every slip a question's checker can name. */
export function slipsOf(q: Question): SlipId[] {
  const a = q.answer;
  if (a.kind === 'choice') return a.slips.filter((s): s is SlipId => s !== null);
  return a.slips.map((s) => s.slip);
}

const SAMPLE_SEEDS = [1, 2, 3, 5, 8, 13, 21, 34];

/** The slips a template's questions can catch, over a spread of seeds. */
export function detectableSlips(make: Template): Set<SlipId> {
  const out = new Set<SlipId>();
  for (const seed of SAMPLE_SEEDS) for (const s of slipsOf(make(seed))) out.add(s);
  return out;
}

interface TemplateInfo { make: Template; catches: Set<SlipId>; choice: boolean }
let registry: Map<string, TemplateInfo> | null = null;

/** Template id → what it can catch and whether it is multiple choice. Built once, lazily. */
export function templateInfo(id: string): TemplateInfo | undefined {
  if (!registry) {
    registry = new Map();
    for (const make of [...Object.values(TRANSFORMATIONS), ...Object.values(DIFFERENTIATION)]) {
      const q = make(1);
      registry.set(q.template, { make, catches: detectableSlips(make), choice: q.answer.kind === 'choice' });
    }
  }
  return registry.get(id);
}

export interface OpenSlip {
  slip: SlipId;
  track: TrackId;
  kind: SlipKind;
  seen: number;
  lastAt: number;
  /** Curriculum skill id of the earlier skill behind a prerequisite slip. */
  cause?: string;
  /** Right answers since, on questions that could have caught it. Two closes the slip. */
  cleared: number;
}

export const CLEARS_NEEDED = 2;

/** Does this attempt count as evidence against the slip? */
function clears(a: Attempt, slip: SlipId): boolean {
  if (!a.correct) return false;
  const info = templateInfo(a.template);
  // Unknown templates (from older saves) count, so a slip can never get stuck open.
  return !info || info.catches.has(slip);
}

/** Slips the student has made that have not yet been shown to be fixed. Newest first. */
export function openSlips(s: CourseState, scope: { record?: RecordId; track?: TrackId } = {}): OpenSlip[] {
  const inScope = (t: TrackId) => (!scope.track || t === scope.track) && (!scope.record || recordOfTrack(t) === scope.record);
  const attempts = s.attempts.filter((a) => inScope(a.track));
  const bySlip = new Map<SlipId, Attempt[]>();
  for (const a of attempts) if (a.slip) bySlip.set(a.slip, [...(bySlip.get(a.slip) ?? []), a]);
  const out: OpenSlip[] = [];
  for (const [slip, made] of bySlip) {
    const last = made[made.length - 1];
    const cleared = attempts.filter((a) => a.at > last.at && clears(a, slip)).length;
    if (cleared >= CLEARS_NEEDED) continue;
    out.push({ slip, track: last.track, kind: slipKind(slip), seen: made.length, lastAt: last.at, cause: SLIPS[slip].cause, cleared });
  }
  return out.sort((a, b) => b.lastAt - a.lastAt);
}

/** Earlier skills to refresh, from open prerequisite slips, most-implicated first. */
export function refreshers(open: OpenSlip[]): { skill: string; slips: SlipId[] }[] {
  const map = new Map<string, SlipId[]>();
  for (const o of open) if (o.cause) map.set(o.cause, [...(map.get(o.cause) ?? []), o.slip]);
  return [...map].map(([skill, slips]) => ({ skill, slips })).sort((a, b) => b.slips.length - a.slips.length);
}

export interface Recognition {
  choice: { right: number; total: number };
  written: { right: number; total: number };
  /** True when recognising answers is clearly ahead of producing them. */
  gap: boolean;
}

export const RECOGNITION_MIN = 3;

/** Compares multiple-choice accuracy with written-answer accuracy on first tries. */
export function recognitionCheck(s: CourseState, track: TrackId): Recognition {
  const choice = { right: 0, total: 0 };
  const written = { right: 0, total: 0 };
  for (const a of s.attempts) {
    if (a.track !== track) continue;
    const info = templateInfo(a.template);
    if (!info) continue;
    const bucket = info.choice ? choice : written;
    bucket.total += 1;
    if (a.correct && a.firstTry && a.hints === 0) bucket.right += 1;
  }
  const rate = (b: { right: number; total: number }) => (b.total ? b.right / b.total : 0);
  const gap = choice.total >= RECOGNITION_MIN && written.total >= RECOGNITION_MIN && rate(choice) >= 0.75 && rate(choice) - rate(written) >= 0.35;
  return { choice, written, gap };
}

export interface PracticeOption { level: 1 | 2 | 3; make: Template }

/**
 * Picks the next practice question. With an open slip on this track, it prefers a template
 * (within one level) whose questions can catch that slip, so the student meets the same
 * trap again soon. Otherwise it keeps to the adaptive level. Returns the slip it targets.
 */
export function pickPractice(
  pool: PracticeOption[], level: number, avoid: string | null, seed: number, open: SlipId[],
): { option: PracticeOption; target: SlipId | null } {
  for (const slip of open) {
    const fits = pool.filter((p) => Math.abs(p.level - level) <= 1 && templateInfo(p.make(1).template)?.catches.has(slip));
    const fresh = fits.filter((p) => p.make(1).template !== avoid);
    const list = fresh.length ? fresh : fits;
    if (list.length) return { option: list[seed % list.length], target: slip };
  }
  for (let d = 0; d <= 2; d++) {
    const options = pool.filter((p) => Math.abs(p.level - level) === d);
    const fresh = options.filter((p) => p.make(1).template !== avoid);
    const list = fresh.length ? fresh : options;
    if (list.length) return { option: list[seed % list.length], target: null };
  }
  return { option: pool[0], target: null };
}
