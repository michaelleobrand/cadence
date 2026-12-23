// What is holding this student back, and what kind of help fits. Each finding names its
// evidence, so the student can be told why, and each leads to a different action.
import { isTrackId } from '../content/ids';
import type { SlipId, TrackId } from '../content/types';
import { DAY, MASTERY, SELECT, SUPPORT_B } from './params';
import { itemById, itemsAbout } from './items';
import { type Learner, type Tally, beliefNow, stateOf } from './learner';
import { activeSuspicions, skillBehind } from './misconceptions';
import { expected, sigmoid } from './model';
import { type SkillCode, ancestors } from './skills';

export type Finding =
  /** The same mistake keeps coming back. */
  | { kind: 'habit'; slip: SlipId; skill: SkillCode; chance: number; seen: number }
  /** A mistake seen once, not yet a habit. */
  | { kind: 'watch'; slip: SlipId; skill: SkillCode; chance: number; seen: number }
  /** An earlier skill has been missed when asked directly, or its own mistake has shown up in later work. */
  | { kind: 'prerequisite'; skill: SkillCode; behind: SkillCode; works: number }
  /** Picks right answers much more reliably than it writes them. */
  | { kind: 'recognition'; skill: SkillCode; choice: Tally; written: Tally }
  /** Isolated misses by someone who can do it. */
  | { kind: 'careless'; skill: SkillCode; count: number };

/** Chance that a skill does its job inside a later question, forgetting aside. */
export const worksInSupport = (l: Learner, skill: SkillCode, now: number) => expected(beliefNow(l, skill, now), (t) => sigmoid(t - SUPPORT_B));

/** Below this an earlier skill is treated as weak; above `strong` it has recovered. The gap stops it flickering. */
export const WEAK = 0.55;
export const STRONG = 0.7;

/**
 * The earliest weak skill behind a lesson. "Weak" needs direct evidence: the skill was
 * missed when asked about by itself, or its own mistake appeared in later work. Blame for
 * unexplained misses is not enough, because several skills share it; that leads to a
 * direct question instead (see `suspect`). If a weak skill rests on another weak one, the
 * one further back comes first: fixing the later one would not hold.
 */
export function weakPrerequisite(l: Learner, skill: SkillCode, now: number): Extract<Finding, { kind: 'prerequisite' }> | null {
  const named = new Set(activeSuspicions(l.suspicions).flatMap(({ slip, x }) => { const i = itemById(x.item); return i ? [skillBehind(slip, i)] : []; }));
  const weak = [...ancestors(skill).keys()].filter((k) => {
    const s = stateOf(l, k);
    return (s.asked > s.right || named.has(k)) && itemsAbout(k).length > 0 && worksInSupport(l, k, now) < WEAK;
  });
  const roots = weak.filter((k) => { const a = ancestors(k); return !weak.some((other) => a.has(other)); });
  roots.sort((a, b) => worksInSupport(l, a, now) - worksInSupport(l, b, now) || (a < b ? -1 : 1));
  const k = roots[0];
  return k ? { kind: 'prerequisite', skill: k, behind: skill, works: worksInSupport(l, k, now) } : null;
}

/** An earlier skill that later misses keep pointing at but that has not been asked about since. */
export function suspect(l: Learner, skill: SkillCode, now: number): SkillCode | null {
  const doubt = (k: SkillCode) => stateOf(l, k).suspect * (1 - worksInSupport(l, k, now));
  const ks = [...ancestors(skill).keys()].filter((k) => stateOf(l, k).suspect >= SELECT.suspect && itemsAbout(k).length > 0);
  return ks.sort((a, b) => doubt(b) - doubt(a) || (a < b ? -1 : 1))[0] ?? null;
}

/** Log of Beta(a, b) density, up to a constant. */
const logBeta = (x: number, right: number, total: number) => right * Math.log(x) + (total - right) * Math.log(1 - x);

/**
 * Chance that this student recognises answers at least 20 points more reliably than they
 * produce them, after allowing for guessing. Uses the full uncertainty in both rates, so
 * three lucky choices are not enough.
 */
export function recognitionGap(choice: Tally, written: Tally, margin = 0.2): number {
  if (!choice.total || !written.total) return 0;
  const g = choice.guess / choice.total;
  const xs = Array.from({ length: 49 }, (_, i) => (i + 1) / 50);
  const c = xs.map((k) => Math.exp(logBeta(g + (1 - g) * k, choice.right, choice.total)));
  const w = xs.map((k) => Math.exp(logBeta(k, written.right, written.total)));
  let gap = 0; let all = 0;
  xs.forEach((kc, i) => xs.forEach((kw, j) => { const p = c[i] * w[j]; all += p; if (kc - kw > margin) gap += p; }));
  return gap / all;
}
export const RECOGNITION_SURE = 0.9;

/** Everything worth telling a student (or acting on) about one skill, most useful first. */
export function diagnose(l: Learner, skill: SkillCode, now: number): Finding[] {
  const out: Finding[] = [];
  const mine = activeSuspicions(l.suspicions).filter(({ x }) => { const i = itemById(x.item); return !!i && (i.target === skill || i.supports.includes(skill) || (isTrackId(skill) && i.home === skill)); });
  const as = (kind: 'habit' | 'watch', s: (typeof mine)[number]): Finding => ({ kind, slip: s.slip, skill: skillBehind(s.slip, itemById(s.x.item)!), chance: s.x.p, seen: s.x.seen });
  for (const s of mine) if (s.level === 'pattern') out.push(as('habit', s));
  const weak = weakPrerequisite(l, skill, now);
  if (weak) out.push(weak);
  const f = l.formats.get(skill);
  if (f && recognitionGap(f.choice, f.written) >= RECOGNITION_SURE) out.push({ kind: 'recognition', skill, choice: f.choice, written: f.written });
  for (const s of mine) if (s.level === 'watch') out.push(as('watch', s));
  const slips = l.careless.filter((c) => c.skill === skill && now - c.at < 2 * MASTERY.goldDays * DAY);
  if (slips.length >= 2) out.push({ kind: 'careless', skill, count: slips.length });
  return out;
}

/** What to work on across several lessons: habits first, then the skills behind them. */
export function focusList(l: Learner, tracks: readonly TrackId[], now: number): Finding[] {
  const seen = new Set<string>();
  const all = tracks.flatMap((t) => diagnose(l, t, now));
  const order: Finding['kind'][] = ['habit', 'prerequisite', 'recognition', 'watch', 'careless'];
  return all.filter((f) => { const k = `${f.kind}:${'slip' in f ? f.slip : f.skill}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || ('chance' in a && 'chance' in b ? b.chance - a.chance : 0));
}
