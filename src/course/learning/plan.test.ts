import { describe, expect, it } from 'vitest';
import { DAY, MEMORY, PLAN } from './params';
import { type Learner, emptyLearner } from './learner';
import { recall, remembered } from './memory';
import { type Block, type PlanInput, addDays, daysBetween, outlook, planDays, startOfDay, wantsReview } from './plan';
import { TRACK_ORDER } from '../content/ids';
import type { TrackId } from '../content/types';

const NOW = new Date(2027, 1, 1, 16, 0).getTime();
const EXAM = new Date(2027, 9, 26, 9, 0).getTime();
const every = (m: number) => Array(7).fill(m) as number[];

/** A learner for whom these skills are secure and were last used some days ago, with a given stability. */
function knows(rows: { skill: string; days: number; s: number; weak?: boolean }[]): Learner {
  const l = emptyLearner();
  // Weak: very little ability in it. Otherwise as assumed for a new student.
  const field = { ...l.field, mean: l.field.mean.map((m, i) => (rows.find((r) => r.skill === l.field.ids[i])?.weak ? -3 : m)) };
  return { ...l, field, skills: new Map(rows.map((r) => [r.skill, {
    at: NOW - r.days * DAY, memory: { s: r.s, at: NOW - r.days * DAY, lapsed: false },
    asked: 3, right: r.weak ? 0 : 3, blamed: 0, suspect: 0, luck: 1, secureAt: r.weak ? null : NOW - r.days * DAY, firstSecureAt: null, goldAt: null,
  }])) };
}
const input = (o: Partial<PlanInput> = {}, done: TrackId[] = []): PlanInput => ({
  learner: emptyLearner(), now: NOW, examAt: EXAM, minutes: every(20),
  lessons: TRACK_ORDER.map((track) => ({ track, beat: done.includes(track) ? 8 : 0, pressed: done.includes(track) })), ...o,
});
const kinds = (b: Block[]) => b.map((x) => x.kind);

describe('today', () => {
  it('starts a new student on the first lesson and nothing else', () => {
    const [d] = planDays(input(), 1);
    expect(d.blocks).toEqual([expect.objectContaining({ kind: 'lesson', track: 'translations', resume: false })]);
  });
  it('puts due reviews before a new lesson, most faded first', () => {
    const learner = knows([{ skill: 'translations', days: 3, s: 2 }, { skill: 'dilations', days: 9, s: 2 }]);
    const [d] = planDays(input({ learner, minutes: every(30) }, ['translations', 'dilations']), 1);
    expect(kinds(d.blocks)).toEqual(['review', 'lesson']);
    expect(d.blocks[0]).toMatchObject({ skills: ['dilations', 'translations'] });
  });
  it('never fills more than its share of a day with reviews while lessons remain, and says what is waiting', () => {
    const skills = ['translations', 'dilations', 'combining', 'backwards', 'exact-values', 'composite', 'coordinate-geometry', 'algebra-basics'];
    const learner = knows(skills.map((skill) => ({ skill, days: 30, s: 2 })));
    const [d] = planDays(input({ learner, minutes: every(20) }, ['translations', 'dilations', 'combining', 'backwards']), 1);
    const review = d.blocks[0] as Extract<Block, { kind: 'review' }>;
    expect(review.minutes).toBeLessThanOrEqual(20 * PLAN.reviewShare + 1);
    expect(d.waiting).toBeGreaterThan(0);
    expect(d.blocks.some((b) => b.kind === 'lesson')).toBe(true);
  });
  it('refreshes a weak earlier skill before the lesson that needs it', () => {
    const done: TrackId[] = ['translations', 'dilations', 'combining', 'backwards', 'derivative-toolkit'];
    const learner = knows([...done.map((skill) => ({ skill, days: 1, s: 20 })), { skill: 'composite', days: 1, s: 20, weak: true }]);
    const [d] = planDays(input({ learner, minutes: every(40) }, done), 1);
    expect(kinds(d.blocks).slice(0, 2)).toEqual(['refresh', 'lesson']);
    expect(d.blocks[0]).toMatchObject({ skill: 'composite', forTrack: 'chain-rule' });
  });
  it('brings a lesson that is not secure back when its review is due, not before', () => {
    const learner = (s: number) => knows([{ skill: 'translations', days: 2, s, weak: true }]);
    expect(planDays(input({ learner: learner(1) }, ['translations']), 1)[0].blocks[0]).toMatchObject({ kind: 'recheck', track: 'translations' });
    expect(planDays(input({ learner: learner(20) }, ['translations']), 1)[0].blocks[0]).toMatchObject({ kind: 'lesson' });
  });
  it('calls the day done once its time is spent', () => {
    const learner = knows([{ skill: 'translations', days: 30, s: 5 }]);
    expect(planDays(input({ learner, spent: 19.8, minutes: Array(7).fill(20) }, ['translations']), 1)[0].blocks).toEqual([]);
    expect(planDays(input({ learner, spent: 0, minutes: Array(7).fill(2) }, ['translations']), 1)[0].blocks[0]).toMatchObject({ kind: 'review' });
  });
  it('checks a lesson finished before evidence was kept, instead of forgetting it', () => {
    expect(planDays(input({}, ['translations']), 1)[0].blocks[0]).toMatchObject({ kind: 'recheck', track: 'translations' });
  });
  it('goes on past a lesson that is not secure if it is good enough to build on, and waits if it is not', () => {
    // 'combining' rests on translations and dilations.
    const done: TrackId[] = ['translations', 'dilations', 'derivative-toolkit', 'chain-rule', 'product-quotient', 'tangents-normals'];
    const learner = (weak: boolean) => { const l = knows([{ skill: 'translations', days: 1, s: 20, weak }, ...done.slice(1).map((skill) => ({ skill, days: 1, s: 20 }))]); return { ...l, skills: new Map(l.skills).set('translations', { ...l.skills.get('translations')!, secureAt: null }) }; };
    expect(planDays(input({ learner: learner(false) }, done), 1)[0].blocks[0]).toMatchObject({ kind: 'lesson', track: 'combining' });
    // Nothing else is open, so the weak lesson comes back today instead of on its due day.
    expect(planDays(input({ learner: learner(true) }, done), 1)[0].blocks[0]).toMatchObject({ kind: 'recheck', track: 'translations' });
  });
  it('rechecks at most one lesson a day while there is new work', () => {
    const learner = knows(['translations', 'dilations', 'derivative-toolkit'].map((skill) => ({ skill, days: 5, s: 1 })));
    for (const s of learner.skills.values()) (s as { secureAt: number | null }).secureAt = null;
    const [d] = planDays(input({ learner, minutes: every(60) }, ['translations', 'dilations', 'derivative-toolkit']), 1);
    expect(d.blocks.filter((b) => b.kind === 'recheck')).toHaveLength(1);
    expect(d.blocks.some((b) => b.kind === 'lesson')).toBe(true);
  });
  it('remembers that a lesson was already checked again today', () => {
    // The plan is worked out afresh after every activity, so the limit has to come from the record.
    const done: TrackId[] = ['translations', 'dilations', 'derivative-toolkit'];
    const learner = knows(done.map((skill) => ({ skill, days: 5, s: 1 })));
    for (const s of learner.skills.values()) (s as { secureAt: number | null }).secureAt = null;
    const after = (at: number) => planDays(input({ learner: { ...learner, practised: new Map([['chain-rule', { n: 4, at }], ['translations', { n: 3, at }]]) }, minutes: every(40), spent: 8 }, done), 2).map((d) => d.blocks.filter((b) => b.kind === 'recheck').length);
    expect(after(NOW - 600_000)).toEqual([0, 1]);
    expect(after(NOW - DAY)[0]).toBe(1);
  });
  it('plans nothing on a day with no time, and never goes over the time given', () => {
    for (const m of [0, 5, 10, 25, 60]) for (const d of planDays(input({ minutes: every(m) }), 60)) {
      expect(d.blocks.reduce((s, b) => s + b.minutes, 0)).toBeLessThanOrEqual(m + 1e-9);
      if (m === 0) expect(d.blocks).toEqual([]);
      else expect(d.blocks.length).toBeGreaterThan(0);
    }
  });
  it('counts what was already done today', () => {
    expect(planDays(input({ spent: 20 }), 1)[0].blocks).toEqual([]);
  });
});

describe('across the year', () => {
  it('teaches every lesson after the lessons it needs', () => {
    const seen: TrackId[] = [];
    for (const d of planDays(input(), 120)) for (const b of d.blocks) if (b.kind === 'lesson' && !seen.includes(b.track)) seen.push(b.track);
    expect(seen).toHaveLength(TRACK_ORDER.length);
    const at = (t: TrackId) => seen.indexOf(t);
    expect(at('combining')).toBeGreaterThan(at('dilations'));
    expect(at('chain-rule')).toBeGreaterThan(at('derivative-toolkit'));
    expect(at('tangents-normals')).toBeGreaterThan(at('chain-rule'));
  });
  it('leaves every skill at 90% recall or better on exam day', () => {
    const i = input({ minutes: every(25) });
    const memory = new Map<string, ReturnType<typeof remembered>>();
    for (const d of planDays(i, 400)) for (const b of d.blocks) {
      if (b.kind === 'review') for (const k of b.skills) memory.set(k, remembered(memory.get(k) ?? null, d.at));
      if (b.kind === 'lesson' && b.finishes) memory.set(b.track, remembered(null, d.at));
    }
    for (const t of TRACK_ORDER) expect(recall(memory.get(t)!, EXAM), t).toBeGreaterThanOrEqual(MEMORY.target - 0.005);
  });
  it('only pulls a review forward when it will last until the exam', () => {
    const m = { s: 30, at: NOW, lapsed: false };
    const at = NOW + 5 * DAY;
    expect(wantsReview(m, at, null)).toBe(false);
    expect(wantsReview(m, at, NOW + 300 * DAY)).toBe(false);
    expect(wantsReview(m, NOW + 25 * DAY, NOW + 50 * DAY)).toBe(true);
    expect(wantsReview(m, NOW + 25 * DAY, NOW + 28 * DAY)).toBe(false);
  });
  it('switches to mixed exam practice in the last three weeks', () => {
    const learner = knows(TRACK_ORDER.map((skill) => ({ skill, days: 1, s: 60 })));
    const last = planDays(input({ learner, now: addDays(EXAM, -10) }, TRACK_ORDER), 30);
    expect(last).toHaveLength(10);
    expect(last.every((d) => d.blocks.some((b) => b.kind === 'exam' || b.kind === 'review'))).toBe(true);
    expect(last.some((d) => d.blocks.some((b) => b.kind === 'exam'))).toBe(true);
  });
  it('crosses daylight saving without losing or repeating a day', () => {
    const days = planDays(input({ now: new Date(2027, 2, 25, 23, 30).getTime() }), 40).map((d) => startOfDay(d.at));
    expect(new Set(days).size).toBe(40);
    expect(daysBetween(days[0], days[39])).toBe(39);
  });
});

describe('the outlook is honest', () => {
  it('is comfortable with plenty of time', () => {
    const o = outlook(input());
    expect(o.tight).toBe(false);
    expect(o.doneBy).toBeLessThan(EXAM);
    expect(o.lessons).toBe(8);
  });
  it('says so when the time is short, with an amount that would really be enough', () => {
    const now = addDays(EXAM, -35);
    const o = outlook(input({ now, minutes: every(5) }));
    expect(o.tight).toBe(true);
    expect(o.needed).toBeGreaterThan(5);
    expect(outlook(input({ now, minutes: every(o.needed!) })).tight).toBe(false);
    expect(outlook(input({ now, minutes: every(o.needed! - 1) })).tight).toBe(true);
  });
  it('admits when no amount of time is enough', () => {
    const o = outlook(input({ now: EXAM - 3600_000, minutes: every(10) }));
    expect(o).toMatchObject({ tight: true, needed: null });
  });
  it('works without an exam date', () => expect(outlook(input({ examAt: null }))).toMatchObject({ tight: false, daysLeft: null }));
});
