// What the browser may ask the tutor for. It sends references only (which question, which
// step) plus what the student typed. The server looks the maths up for itself, so nobody
// can feed the tutor a false solution or verdict.
import type { TrackId } from '../content/types';
import { isTrackId } from '../content/ids';
import type { AnswerInput } from '../engine/check';
import type { Step } from '../engine/transform';

export type TutorAsk =
  /** The student's last line or answer was wrong. `lines` are the lines before it. */
  | { part: 'coach'; item: string; seed: number; lines: string[]; answer: AnswerInput }
  /** The student typed a question about the question they are on. */
  | { part: 'ask'; item: string; seed: number; lines: string[]; student: string }
  /** "Why this step?" in a worked example. */
  | { part: 'why'; track: TrackId; step: number }
  /** The student caught the Rival's slip. */
  | { part: 'rival'; track: TrackId }
  /** The Classmate asks about whatever an explanation missed. */
  | { part: 'followup'; track: TrackId; student: string }
  /** The Classmate turns an explanation into a liner note. */
  | { part: 'tidy'; track: TrackId; student: string }
  /** The Examiner reports on an exam check. */
  | { part: 'examiner'; answers: ExamAnswer[] };
export interface ExamAnswer { item: string; seed: number; answer: AnswerInput; working: string[] }
export type TutorPart = TutorAsk['part'];
/** A flagged reply. `about` says where it came from, without anything the student typed. */
export interface TutorReport { part: 'report'; about: string; reply: string }

export const TUTOR_LIMITS = { line: 300, lines: 12, student: 1600, answers: 8, steps: 8, reply: 900, about: 80, seed: 2 ** 31 } as const;

type Read<T> = { ok: true; value: T } | { ok: false; error: string };
const no = (error: string): { ok: false; error: string } => ({ ok: false, error });

const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function readLines(v: unknown): string[] | null {
  if (v === undefined) return [];
  if (!Array.isArray(v) || v.length > TUTOR_LIMITS.lines * 4) return null;
  // The latest lines matter most.
  return v.slice(-TUTOR_LIMITS.lines).map((l) => text(l, TUTOR_LIMITS.line)).filter((l): l is string => l !== null);
}

function readStep(v: unknown): Step | null {
  if (!isRecord(v)) return null;
  const size = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e4;
  const axis = (a: unknown): a is 'x-axis' | 'y-axis' => a === 'x-axis' || a === 'y-axis';
  if (v.kind === 'dilate' && axis(v.from) && size(v.factor)) return { kind: 'dilate', from: v.from, factor: v.factor as number };
  if (v.kind === 'reflect' && axis(v.in)) return { kind: 'reflect', in: v.in };
  if (v.kind === 'translate' && (v.axis === 'x' || v.axis === 'y') && size(v.by)) return { kind: 'translate', axis: v.axis, by: v.by as number };
  return null;
}

export function readAnswer(v: unknown): AnswerInput | null {
  if (typeof v === 'string') return text(v, TUTOR_LIMITS.line);
  if (typeof v === 'number') return Number.isInteger(v) && v >= 0 && v < 10 ? v : null;
  if (Array.isArray(v)) {
    const steps = v.length <= TUTOR_LIMITS.steps ? v.map(readStep) : [null];
    return steps.length && steps.every((s): s is Step => s !== null) ? steps : null;
  }
  if (isRecord(v)) {
    const x = text(v.x, TUTOR_LIMITS.line); const y = text(v.y, TUTOR_LIMITS.line);
    return x && y ? { x, y } : null;
  }
  return null;
}

const readSeed = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < TUTOR_LIMITS.seed ? v : null);

/** Reads a request body. Anything that is not exactly as expected is refused, never repaired. */
export function readAsk(body: unknown): Read<TutorAsk | TutorReport> {
  if (!isRecord(body)) return no('Expected a JSON object.');
  const track = typeof body.track === 'string' && isTrackId(body.track) ? body.track : null;
  const item = text(body.item, 60); const seed = readSeed(body.seed); const lines = readLines(body.lines);
  const student = text(body.student, TUTOR_LIMITS.student);
  switch (body.part) {
    case 'coach': {
      const answer = readAnswer(body.answer);
      if (!item || seed === null || !lines || answer === null) return no('The Coach needs a question and an answer.');
      return { ok: true, value: { part: 'coach', item, seed, lines, answer } };
    }
    case 'ask':
      if (!item || seed === null || !lines || !student) return no('Ask needs a question and some text.');
      return { ok: true, value: { part: 'ask', item, seed, lines, student } };
    case 'why':
      if (!track || typeof body.step !== 'number' || !Number.isInteger(body.step)) return no('Name a track and a step.');
      return { ok: true, value: { part: 'why', track, step: body.step } };
    case 'rival':
      return track ? { ok: true, value: { part: 'rival', track } } : no('Name a track.');
    case 'followup': case 'tidy':
      return track && student ? { ok: true, value: { part: body.part, track, student } } : no('The Classmate needs a track and an explanation.');
    case 'examiner': {
      if (!Array.isArray(body.answers) || !body.answers.length || body.answers.length > TUTOR_LIMITS.answers) return no('The Examiner needs the answers.');
      const answers: ExamAnswer[] = [];
      for (const a of body.answers as unknown[]) {
        if (!isRecord(a)) return no('The Examiner needs the answers.');
        const it = text(a.item, 60); const s = readSeed(a.seed); const answer = readAnswer(a.answer); const working = readLines(a.working);
        if (!it || s === null || answer === null || !working) return no('The Examiner needs the answers.');
        answers.push({ item: it, seed: s, answer, working });
      }
      return { ok: true, value: { part: 'examiner', answers } };
    }
    case 'report': {
      const reply = text(body.reply, TUTOR_LIMITS.reply); const about = text(body.about, TUTOR_LIMITS.about);
      return reply && about && /^[a-z0-9:# -]+$/i.test(about) ? { ok: true, value: { part: 'report', about, reply } } : no('Nothing to report.');
    }
    default: return no('Unknown part.');
  }
}

/** Where a reply came from, for a report. Never includes the student's words. */
export function aboutAsk(a: TutorAsk): string {
  if (a.part === 'coach' || a.part === 'ask') return `${a.part} ${a.item}#${a.seed}`;
  if (a.part === 'examiner') return `examiner ${a.answers.slice(0, 2).map((x) => `${x.item}#${x.seed}`).join(' ')}`.slice(0, TUTOR_LIMITS.about);
  return `${a.part} ${a.track}${a.part === 'why' ? ` step ${a.step}` : ''}`;
}
