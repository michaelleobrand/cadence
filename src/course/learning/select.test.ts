import { describe, expect, it } from 'vitest';
import { DIAGNOSTIC, EXAM_CHECK, MASTERY, PRACTICE, SELECT } from './params';
import type { AnswerEvent } from './events';
import { type Learner, emptyLearner, judge, learnerFrom, standing, step } from './learner';
import { diagnose, recognitionGap, suspect, weakPrerequisite } from './diagnose';
import { allItems, itemById, itemsAbout } from './items';
import { type Asked, type Pick, chooseMixed, choosePractice, chooseReview, expectedGain, interleave, mix, nextInDiagnostic, nextInExam, practiceEnough, replaySkills, scoreForPractice, worthTesting } from './select';
import type { SlipId, TrackId } from '../content/types';
import { TRACK_ORDER } from '../content/ids';

const T0 = Date.UTC(2027, 1, 1);
type Row = readonly [item: string, score: number, slip?: SlipId];
let n = 0;
const event = (item: string, score: number, slip?: SlipId, o: Partial<AnswerEvent> = {}): AnswerEvent => {
  n += 1;
  return { id: `e${String(n).padStart(6, '0')}`, at: T0 + n * 60_000, track: itemById(item)!.home, item, seed: n, mode: 'practice', score, hints: 0, slip, ...o };
};
const from = (rows: readonly Row[]): Learner => learnerFrom(rows.map(([i, s, slip]) => event(i, s, slip)));
const now = () => T0 + n * 60_000;
const answer = (l: Learner, p: Pick, score: number, slip?: SlipId) => step(l, event(p.item.id, score, slip, { seed: p.seed }));
const repeat = (rows: readonly Row[], times: number) => Array.from({ length: times }, () => rows).flat();
const strong: Row[] = [['c1-linear', 1], ['c2-trans', 1], ['c3-root', 1], ['c4-nested', 1], ['c5-slope', 1]];

describe('reviewing an earlier skill', () => {
  it('shows it on a second kind of question before calling it done', () => {
    let l = emptyLearner(); const seen: string[] = [];
    for (let i = 0; i < 3; i++) { const p = chooseReview(l, 'composite', now()); seen.push(p.item.id); l = answer(l, p, 1); }
    expect(new Set(seen.slice(0, 2)).size).toBe(2);
    expect(judge(l, 'composite').missing).not.toContain('variety');
  });
  it('leaves no skill that can never be secure', () => {
    for (const skill of new Set(allItems().map((i) => i.target))) {
      let l = emptyLearner();
      for (let i = 0; i < 12; i++) l = answer(l, chooseReview(l, skill, now()), 1);
      expect(judge(l, skill), skill).toMatchObject({ secure: true });
    }
  });
});

describe('choosing a practice question', () => {
  it('starts easy, gets harder with success, and eases off after misses', () => {
    let l = emptyLearner();
    const first = choosePractice(l, 'translations', now());
    expect(first.item.level).toBeLessThanOrEqual(2);
    const levels = (score: number) => { let x = l; const out: number[] = []; for (let i = 0; i < 9; i++) { const p = choosePractice(x, 'translations', now()); if (p.item.target === 'translations') out.push(p.item.level); x = answer(x, p, score); } return out.slice(-4).reduce((a, b) => a + b, 0) / 4; };
    expect(levels(1)).toBeGreaterThan(levels(0) + 0.4);
    l = from([]);
    expect(choosePractice(l, 'translations', now()).item.id).toBe(first.item.id);
  });
  it('never gives the same question type twice in a row, and uses most types within ten questions', () => {
    for (const track of ['translations', 'chain-rule', 'tangents-normals'] as TrackId[]) {
      let l = emptyLearner(); const seen: string[] = [];
      for (let i = 0; i < 10; i++) { const p = choosePractice(l, track, now()); expect(p.item.id).not.toBe(seen.at(-1)); seen.push(p.item.id); l = answer(l, p, i % 4 === 3 ? 0 : 1); }
      expect(new Set(seen).size, track).toBeGreaterThanOrEqual(5);
    }
  });
  it('never uses up the exam check’s own question types in practice', () => {
    let l = emptyLearner();
    for (let i = 0; i < 30; i++) { const p = choosePractice(l, 'chain-rule', now()); expect(p.item.examOnly).toBe(false); l = answer(l, p, i % 3 ? 1 : 0); }
  });
  it('brings a repeated mistake back with a question that can catch it', () => {
    const l = from([['c1-linear', 1], ['c2-trans', 0, 'omit-inner'], ['c5-slope', 0, 'omit-inner'], ['c1-linear', 1]]);
    const p = choosePractice(l, 'chain-rule', now());
    expect(p.reason).toEqual({ code: 'probe', slip: 'omit-inner' });
    expect(p.item.catches.get('omit-inner')).toBeGreaterThan(0.5);
  });
  it('asks directly about an earlier skill that later misses keep pointing at', () => {
    const l = from(repeat([['c2-trans', 0], ['c3-root', 0], ['c1-linear', 0]], 1));
    const doubt = suspect(l, 'chain-rule', now());
    expect(doubt).not.toBeNull();
    const p = choosePractice(l, 'chain-rule', now());
    expect(p.reason).toEqual({ code: 'check', skill: doubt, forTrack: 'chain-rule' });
    expect(p.item.target).toBe(doubt);
  });
  it('drops the suspicion when the direct question goes well, and practises the skill when it does not', () => {
    const l = from(repeat([['c2-trans', 0], ['c3-root', 0], ['c1-linear', 0]], 1));
    const p = choosePractice(l, 'chain-rule', now());
    const skill = p.item.target;
    expect(suspect(answer(l, p, 1), 'chain-rule', now())).not.toBe(skill);
    let bad = answer(l, p, 0);
    const other = choosePractice(bad, 'chain-rule', now());
    expect(other.item.target).not.toBe(skill);
    bad = answer(answer(bad, other, 0), { ...p, seed: p.seed + 1 }, 0);
    expect(weakPrerequisite(bad, 'chain-rule', now())?.skill).toBe(skill);
    const next = choosePractice(answer(bad, { ...other, item: itemById('c1-linear')! }, 1), 'chain-rule', now());
    expect(['refresh', 'check']).toContain(next.reason.code);
  });
  it('scores a multiple-choice question below an equal written one', () => {
    const w = itemById('t1-point')!;
    const [a, b] = scoreForPractice(emptyLearner(), [w, { ...w, choice: true }], now());
    expect(a.item.choice).toBe(false);
    expect(b.score / a.score).toBeCloseTo(SELECT.choice, 6);
  });
  it('is the same for the same history, on any device', () => {
    const l = from(strong);
    expect(choosePractice(l, 'chain-rule', now())).toEqual(choosePractice(l, 'chain-rule', now()));
    expect(mix('a', 1)).toBe(mix('a', 1));
    expect(new Set(Array.from({ length: 200 }, (_, i) => mix('x', i))).size).toBeGreaterThan(198);
  });
  it('gives a fresh version of a question type it has used before', () => {
    let l = emptyLearner(); const seeds = new Set<string>();
    for (let i = 0; i < 25; i++) { const p = choosePractice(l, 'chain-rule', now()); const k = `${p.item.id}:${p.seed}`; expect(seeds.has(k)).toBe(false); seeds.add(k); l = answer(l, p, 1); }
  });
});

describe('the exam check', () => {
  const run = (l: Learner, score: (i: number) => number) => {
    const asked: Asked[] = [];
    for (;;) { const e = nextInExam(l, 'chain-rule', asked, now()); if (e.done) return { ...e, asked: asked.map((a) => a.item) }; const got = score(asked.length + 1); asked.push({ item: e.pick.item.id, right: got === 1 }); l = answer(l, e.pick, got); }
  };
  it('is short for a student who is clearly ready', () => {
    const r = run(from(repeat(strong, 2)), () => 1);
    expect(r).toMatchObject({ pass: true });
    expect(r.asked).toHaveLength(EXAM_CHECK.min);
  });
  it('asks one more question for every miss, so a pass always rests on more right than wrong', () => {
    const r = run(from(repeat(strong, 6)), (i) => (i === 1 ? 0 : 1));
    expect(r.asked.length).toBeGreaterThanOrEqual(EXAM_CHECK.min + 1);
    expect(r.pass).toBe(true);
    // Four misses in six leave no room for a pass, however good the record before.
    expect(run(from(repeat(strong, 12)), (i) => (i <= 5 ? 0 : 1)).pass).toBe(false);
  });
  it('stops early for one who is clearly not', () => {
    const r = run(from(strong.map(([i]) => [i, 0] as Row)), () => 0);
    expect(r).toMatchObject({ pass: false });
    expect(r.asked.length).toBeLessThanOrEqual(3);
  });
  it('asks more when it is not sure, never past the limit, and starts with the lesson’s own exam questions', () => {
    const r = run(from([['c1-linear', 1], ['c2-trans', 0], ['c3-root', 1]]), (i) => i % 2);
    expect(r.asked.length).toBeGreaterThan(EXAM_CHECK.min);
    expect(r.asked.length).toBeLessThanOrEqual(EXAM_CHECK.max);
    expect(r.asked.slice(0, 2)).toEqual(['c2-exam1', 'c2-exam2']);
  });
  it('is always passed by a perfect paper, however bad the practice was', () => {
    for (const track of TRACK_ORDER) {
      const own = itemsAbout(track).filter((i) => !i.examOnly);
      let l = from(repeat(own.slice(0, 5).map((i) => [i.id, 0] as Row), 2)); const asked: Asked[] = [];
      expect(judge(l, track).sure, track).toBeLessThan(MASTERY.notYet);
      for (;;) { const e = nextInExam(l, track, asked, now()); if (e.done) { expect(e, `${track} after ${asked.length}`).toMatchObject({ pass: true }); break; } asked.push({ item: e.pick.item.id, right: true }); l = step(l, event(e.pick.item.id, 1, undefined, { seed: e.pick.seed, mode: 'exam' })); }
      expect(asked.length, track).toBeLessThanOrEqual(EXAM_CHECK.max);
      // One more right answer cannot undo it.
      expect(standing(step(l, event(asked[0].item, 1, undefined, { mode: 'replay' })), track)).toBe('secure');
    }
  });
  it('is rarely passed by a run of luck', () => {
    // Six right in a row happens to a student right half the time once in 64 tries.
    const l = from([]); let x = l;
    for (let i = 0; i < 5; i++) x = step(x, event('c2-exam1', 1, undefined, { mode: 'exam' }));
    expect(x.skills.get('chain-rule')!.luck).toBeGreaterThan(MASTERY.run.chance);
    expect(step(x, event('c2-exam1', 0, undefined, { mode: 'exam' })).skills.get('chain-rule')!.luck).toBe(1);
    expect(step(x, event('c2-exam1', 1, undefined, { mode: 'exam', hints: 1 })).skills.get('chain-rule')!.luck).toBe(x.skills.get('chain-rule')!.luck);
    expect(step(x, event('c2-exam1', 1, undefined, { mode: 'practice' })).skills.get('chain-rule')!.luck).toBe(x.skills.get('chain-rule')!.luck);
  });
  it('cannot be passed by two lucky answers after a poor start', () => {
    const r = run(from(repeat([['c1-linear', 0], ['c2-trans', 0], ['c3-root', 0]], 2)), (i) => (i <= 2 ? 1 : 0));
    expect(r.pass).toBe(false);
  });
});

describe('finding a starting point', () => {
  it('prefers questions it would learn more from', () => {
    const l = from(repeat(strong, 3)); const about = new Set(['chain-rule', 'translations']);
    expect(expectedGain(l, itemById('t1-rule')!, about, now())).toBeGreaterThan(expectedGain(l, itemById('c1-linear')!, about, now()));
  });
  it('covers every lesson of a record, within its limits, without repeating a question type', () => {
    let l = emptyLearner(); const asked: string[] = [];
    for (;;) { const d = nextInDiagnostic(l, 'differentiation', asked, now()); if (d.done) break; asked.push(d.pick.item.id); l = answer(l, d.pick, asked.length % 2); }
    expect(asked.length).toBeGreaterThanOrEqual(DIAGNOSTIC.min);
    expect(asked.length).toBeLessThanOrEqual(DIAGNOSTIC.max);
    expect(new Set(asked).size).toBe(asked.length);
    expect(new Set(asked.map((i) => itemById(i)!.target)).size).toBeGreaterThanOrEqual(3);
  });
});

describe('reviews', () => {
  it('asks for a written answer', () => {
    for (const i of allItems()) { const p = chooseReview(emptyLearner(), i.target, now()); if (itemsAbout(i.target).some((x) => !x.choice && x.level >= 2)) expect(p.item.choice).toBe(false); }
  });
  it('mixes skills so none comes twice in a row when it can be avoided', () => {
    const out = interleave([['a1', 'a2', 'a3'], ['b1', 'b2'], ['c1']]);
    expect(out).toHaveLength(6);
    out.forEach((x, i) => { if (i) expect(x[0]).not.toBe(out[i - 1][0]); });
    expect(interleave([['a1', 'a2'], []])).toEqual(['a1', 'a2']);
  });
});

describe('diagnosis', () => {
  it('separates a habit from a single slip', () => {
    expect(diagnose(from([...strong, ['c1-linear', 0, 'omit-inner']]), 'chain-rule', now())).toEqual([expect.objectContaining({ kind: 'watch', slip: 'omit-inner' })]);
    expect(diagnose(from([...strong, ['c1-linear', 0, 'omit-inner'], ['c5-slope', 0, 'omit-inner']]), 'chain-rule', now())[0]).toMatchObject({ kind: 'habit', slip: 'omit-inner', skill: 'chain-rule', seen: 2 });
  });
  it('goes back to the earliest weak skill, not the nearest', () => {
    const l = from([['d1-power', 0], ['d1-std', 0], ['d1-std-hard', 0], ['r-index', 0], ['r-index', 0], ['r-index', 0], ['c3-root', 0]]);
    expect(weakPrerequisite(l, 'chain-rule', now())?.skill).toBe('index-laws');
  });
  it('does not call a skill weak that nobody has asked about', () => {
    expect(weakPrerequisite(from([['c3-root', 0], ['c1-linear', 0]]), 'chain-rule', now())).toBeNull();
  });
  it('spots recognising without producing only when the evidence is strong', () => {
    const t = (right: number, total: number, g: number) => ({ right, total, guess: g * total });
    expect(recognitionGap(t(3, 3, 0.25), t(1, 3, 0.02))).toBeLessThan(0.9);
    expect(recognitionGap(t(9, 9, 0.25), t(2, 9, 0.02))).toBeGreaterThan(0.95);
    expect(recognitionGap(t(5, 9, 0.25), t(5, 9, 0.02))).toBeLessThan(0.3);
    const l = from([...repeat([['t1-asym', 1], ['t1-exam2', 1]] as Row[], 5), ...repeat([['t1-rule', 0], ['t1-describe', 0]] as Row[], 3)]);
    expect(diagnose(l, 'translations', now()).some((f) => f.kind === 'recognition')).toBe(true);
  });
});

describe('when to stop practising', () => {
  it('needs a few questions, fewer when coming back, and never goes past the limit', () => {
    const ready = learnerFrom([...strong, ...strong].map(([i, s]) => event(i, s, undefined, { mode: 'soundcheck' })));
    expect(practiceEnough(ready, 'chain-rule', PRACTICE.min - 1)).toBe(false);
    expect(practiceEnough(ready, 'chain-rule', PRACTICE.min)).toBe(true);
    expect(practiceEnough(ready, 'chain-rule', PRACTICE.minAgain, true)).toBe(true);
    expect(practiceEnough(emptyLearner(), 'chain-rule', PRACTICE.max - 1)).toBe(false);
    expect(practiceEnough(emptyLearner(), 'chain-rule', PRACTICE.max)).toBe(true);
  });
  it('counts the lesson, not the visit, so short visits do not start it again', () => {
    const misses = (k: number) => Array.from({ length: k }, (_, i) => event(['c1-linear', 'c2-trans', 'c3-root'][i % 3], 0));
    // Five questions yesterday, and three today. Reviews of other skills in between change nothing.
    const reviews = [event('t1-rule', 1, undefined, { track: 'chain-rule', mode: 'replay' })];
    expect(practiceEnough(learnerFrom([...misses(5), ...reviews, ...misses(2)]), 'chain-rule', 2)).toBe(false);
    expect(practiceEnough(learnerFrom([...misses(5), ...reviews, ...misses(3)]), 'chain-rule', 3)).toBe(true);
    // Every visit still asks a couple, and an exam check starts a new count.
    expect(practiceEnough(learnerFrom(misses(9)), 'chain-rule', 1)).toBe(false);
    expect(practiceEnough(learnerFrom([...misses(8), event('c2-exam1', 0, undefined, { mode: 'exam' }), ...misses(3)]), 'chain-rule', 3)).toBe(false);
  });
  it('suggests the exam check only when a pass is a real chance', () => {
    expect(worthTesting(emptyLearner(), 'chain-rule')).toBe(true);
    expect(worthTesting(from(strong), 'chain-rule')).toBe(true);
    expect(worthTesting(from(repeat([['c1-linear', 0], ['c2-trans', 0]], 4)), 'chain-rule')).toBe(false);
  });
});

describe('replays', () => {
  it('ask once about each due skill, most faded first, up to the limit', () => {
    const l = from([['t1-rule', 1], ['c1-linear', 1]]);
    const later = now() + 40 * 864e5;
    const faded = replaySkills(l, ['translations', 'chain-rule', 'chain-rule', 'no-such-skill'], later);
    expect([...faded].sort()).toEqual(['chain-rule', 'translations']);
    expect(replaySkills(l, itemsAbout('chain-rule').map(() => 'chain-rule'), later)).toEqual(['chain-rule']);
    expect(replaySkills(l, ['translations', 'chain-rule', 'dilations'], later, 2)).toHaveLength(2);
  });
});

describe('mixed exam practice', () => {
  it('asks exam-level questions, starts with the weakest lesson, and never repeats a lesson at once', () => {
    let l = from([...strong, ['p3-exam1', 0], ['p3-exam2', 0]]);
    const asked: string[] = [];
    for (let i = 0; i < 6; i++) {
      const p = chooseMixed(l, ['chain-rule', 'product-quotient', 'translations'], now());
      expect(p.item.level).toBeGreaterThanOrEqual(3);
      expect(p.item.target).not.toBe(asked.at(-1));
      asked.push(p.item.target);
      l = step(l, { id: `m${i}`, at: now(), track: 'chain-rule', item: p.item.id, seed: p.seed, mode: 'replay', score: 1, hints: 0 });
    }
    const weakFirst = chooseMixed(from([...strong, ['p3-exam1', 0], ['p3-exam2', 0], ['t1-exam1', 1]]), ['chain-rule', 'product-quotient', 'translations'], now());
    expect(weakFirst.item.target).toBe('product-quotient');
  });
});
