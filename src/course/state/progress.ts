// Course progress, kept apart from the rest of the app so the two never interfere.
// Pure functions only: the provider persists this to the device.
import type { RecordId, SlipId, TrackId } from '../content/types';
import { RECORD_IDS, TRACK_ORDER, recordOfTrack } from '../content/ids';

export { TRACK_ORDER };

export const DAY = 24 * 60 * 60 * 1000;
/** Replays come back after about two days, a week, then three weeks. */
export const REVIEW_DAYS = [2, 7, 21] as const;
/** A track turns gold when it survives an AI-off replay at least this long after pressing. */
export const GOLD_AFTER_DAYS = 7;

export type Mode = 'warmup' | 'practice' | 'exam' | 'prove' | 'replay' | 'soundcheck' | 'checkpoint';

export interface Attempt {
  at: number;
  track: TrackId;
  template: string;
  mode: Mode;
  correct: boolean;
  firstTry: boolean;
  hints: number;
  slip?: SlipId;
}

export interface TrackProgress {
  /** 0 not started, 1–7 the beat to resume at, 8 finished. */
  beat: number;
  startedAt?: number;
  pressedAt?: number;
  goldAt?: number;
  provedIt?: boolean;
  exam?: { got: number; of: number; at: number; confidence: number };
  review?: { stage: number; dueAt: number };
  /** Adaptive practice level, 1 to 3. */
  level: number;
  /** The student's own explanation from Teach it back: their liner note. */
  note?: string;
}

export interface SetResult { at: number; got: number; of: number; perTrack: Partial<Record<TrackId, { got: number; of: number }>> }

export interface RecordSets {
  soundcheck?: SetResult;
  checkpoint?: SetResult & { passed: boolean; best: number };
}

export interface CourseState {
  v: 1;
  tracks: Record<TrackId, TrackProgress>;
  /** Each record's Soundcheck and Checkpoint. */
  sets: Partial<Record<RecordId, RecordSets>>;
  attempts: Attempt[];
  slips: Partial<Record<SlipId, { seen: number; lastAt: number; track: TrackId }>>;
  /** Demo tool: days added to the clock, to see dust and replays. */
  offsetDays: number;
  /** Start the record player when a track starts. */
  withFocus: boolean;
}

export const emptyTrack = (): TrackProgress => ({ beat: 0, level: 1 });

export function initialCourse(): CourseState {
  return {
    v: 1,
    tracks: Object.fromEntries(TRACK_ORDER.map((id) => [id, emptyTrack()])) as Record<TrackId, TrackProgress>,
    sets: {},
    attempts: [],
    slips: {},
    offsetDays: 0,
    withFocus: true,
  };
}

export type CourseAction =
  | { type: 'beat'; track: TrackId; beat: number; now: number }
  | { type: 'level'; track: TrackId; level: number }
  | { type: 'note'; track: TrackId; note: string }
  | { type: 'attempt'; attempt: Attempt }
  | { type: 'exam'; track: TrackId; got: number; of: number; confidence: number; now: number; prove: boolean }
  | { type: 'soundcheck'; record: RecordId; result: SetResult }
  | { type: 'checkpoint'; record: RecordId; result: SetResult; pass: number }
  | { type: 'replay'; results: { track: TrackId; passed: boolean }[]; now: number }
  | { type: 'jump'; days: number }
  | { type: 'withFocus'; on: boolean }
  | { type: 'reset' }
  | { type: 'load'; state: CourseState };

const MAX_ATTEMPTS = 400;

/** Exam check: at least 2 of 3 marks presses a track; Prove it needs full marks. */
export const examPassed = (got: number, of: number, prove: boolean) => (prove ? got === of : got >= Math.ceil((of * 2) / 3));

function patchTrack(s: CourseState, id: TrackId, patch: Partial<TrackProgress>): CourseState {
  return { ...s, tracks: { ...s.tracks, [id]: { ...s.tracks[id], ...patch } } };
}

export function courseReducer(s: CourseState, a: CourseAction): CourseState {
  switch (a.type) {
    case 'beat': {
      const t = s.tracks[a.track];
      return patchTrack(s, a.track, { beat: a.beat, startedAt: t.startedAt ?? a.now });
    }
    case 'level':
      return patchTrack(s, a.track, { level: Math.max(1, Math.min(3, a.level)) });
    case 'note':
      return patchTrack(s, a.track, { note: a.note });
    case 'attempt': {
      const at = a.attempt;
      const slips = at.slip ? { ...s.slips, [at.slip]: { seen: (s.slips[at.slip]?.seen ?? 0) + 1, lastAt: at.at, track: at.track } } : s.slips;
      return { ...s, attempts: [...s.attempts, at].slice(-MAX_ATTEMPTS), slips };
    }
    case 'exam': {
      const t = s.tracks[a.track];
      const passed = examPassed(a.got, a.of, a.prove);
      const exam = { got: a.got, of: a.of, at: a.now, confidence: a.confidence };
      if (!passed) return patchTrack(s, a.track, { exam });
      return patchTrack(s, a.track, {
        exam,
        beat: 8,
        pressedAt: t.pressedAt ?? a.now,
        provedIt: t.pressedAt ? t.provedIt : a.prove,
        review: t.review ?? { stage: 0, dueAt: a.now + REVIEW_DAYS[0] * DAY },
      });
    }
    case 'soundcheck':
      return { ...s, sets: { ...s.sets, [a.record]: { ...s.sets[a.record], soundcheck: a.result } } };
    case 'checkpoint': {
      const prev = s.sets[a.record]?.checkpoint;
      const passed = a.result.got >= a.result.of * a.pass;
      const best = Math.max(prev?.best ?? 0, a.result.got);
      return { ...s, sets: { ...s.sets, [a.record]: { ...s.sets[a.record], checkpoint: { ...a.result, passed: passed || !!prev?.passed, best } } } };
    }
    case 'replay': {
      let next = s;
      for (const r of a.results) {
        const t = next.tracks[r.track];
        if (!t.pressedAt) continue;
        if (r.passed) {
          const stage = Math.min((t.review?.stage ?? 0) + 1, REVIEW_DAYS.length - 1);
          const gold = t.goldAt ?? (a.now - t.pressedAt >= GOLD_AFTER_DAYS * DAY ? a.now : undefined);
          next = patchTrack(next, r.track, { review: { stage, dueAt: a.now + REVIEW_DAYS[stage] * DAY }, goldAt: gold });
        } else {
          next = patchTrack(next, r.track, { review: { stage: 0, dueAt: a.now + REVIEW_DAYS[0] * DAY } });
        }
      }
      return next;
    }
    case 'jump':
      return { ...s, offsetDays: s.offsetDays + a.days };
    case 'withFocus':
      return { ...s, withFocus: a.on };
    case 'reset':
      return { ...initialCourse(), withFocus: s.withFocus };
    case 'load':
      return a.state;
  }
}

// ---------------------------------------------------------------- reading progress

export type TrackState = 'new' | 'playing' | 'pressed' | 'dusty' | 'gold';

export function trackState(t: TrackProgress, now: number): TrackState {
  if (!t.pressedAt) return t.beat > 0 ? 'playing' : 'new';
  if (t.review && now >= t.review.dueAt) return 'dusty';
  return t.goldAt ? 'gold' : 'pressed';
}

export const isDue = (t: TrackProgress, now: number) => !!t.pressedAt && !!t.review && now >= t.review.dueAt;

export function dueTracks(s: CourseState, now: number, record?: RecordId): TrackId[] {
  return TRACK_ORDER.filter((id) => (!record || recordOfTrack(id) === record) && isDue(s.tracks[id], now));
}

export type SkillLevel = 'not-seen' | 'learning' | 'secure' | 'gold';

export interface SkillEvidence {
  level: SkillLevel;
  practice: { right: number; total: number };
  exam?: TrackProgress['exam'];
  slips: { slip: SlipId; seen: number; fixed: boolean }[];
  lastAt?: number;
}

/** "What Cadence thinks you know": evidence per skill, from the student's own attempts. */
export function skillEvidence(s: CourseState, track: TrackId): SkillEvidence {
  const t = s.tracks[track];
  const mine = s.attempts.filter((a) => a.track === track);
  const practice = mine.filter((a) => a.mode === 'practice' || a.mode === 'warmup' || a.mode === 'replay' || a.mode === 'soundcheck');
  const slipIds = [...new Set(mine.filter((a) => a.slip).map((a) => a.slip!))];
  const slips = slipIds.map((slip) => {
    const last = Math.max(...mine.filter((a) => a.slip === slip).map((a) => a.at));
    const after = mine.filter((a) => a.at > last && a.correct).length;
    return { slip, seen: mine.filter((a) => a.slip === slip).length, fixed: after >= 2 };
  });
  const level: SkillLevel = t.goldAt ? 'gold' : t.pressedAt ? 'secure' : mine.length ? 'learning' : 'not-seen';
  return {
    level,
    practice: { right: practice.filter((a) => a.correct).length, total: practice.length },
    exam: t.exam,
    slips,
    lastAt: mine.length ? mine[mine.length - 1].at : undefined,
  };
}

/** Load saved progress defensively: anything unexpected falls back to a fresh start. */
export function parseSaved(raw: string | null): CourseState {
  if (!raw) return initialCourse();
  try {
    const data = JSON.parse(raw) as Partial<CourseState> & { soundcheck?: SetResult; checkpoint?: RecordSets['checkpoint'] };
    if (data.v !== 1 || !data.tracks) return initialCourse();
    const base = initialCourse();
    const tracks = { ...base.tracks };
    for (const id of TRACK_ORDER) tracks[id] = { ...emptyTrack(), ...(data.tracks[id] ?? {}) };
    // Saves from before there was more than one record kept one Soundcheck and Checkpoint,
    // both for Transformations.
    const { soundcheck, checkpoint, ...rest } = data;
    const sets: CourseState['sets'] = {};
    for (const r of RECORD_IDS) if (data.sets?.[r]) sets[r] = data.sets[r];
    if ((soundcheck || checkpoint) && !sets.transformations) sets.transformations = { soundcheck, checkpoint };
    return {
      ...base,
      ...rest,
      tracks,
      sets,
      attempts: Array.isArray(data.attempts) ? data.attempts : [],
      slips: data.slips ?? {},
      offsetDays: Number.isFinite(data.offsetDays) ? Number(data.offsetDays) : 0,
      withFocus: data.withFocus ?? true,
    };
  } catch {
    return initialCourse();
  }
}
