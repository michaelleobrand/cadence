import { describe, expect, it } from 'vitest';
import { DAY, HINTED_WEIGHT } from './params';
import { type AnswerEvent, mergeEvents } from './events';
import { type Learner, emptyLearner, judge, learnerFrom, nextReview, predict, prior, recallNow, standing, step, weightOf } from './learner';
import { beliefIn } from './model';
import { itemById } from './items';
import { levelOf } from './misconceptions';

const T0 = Date.UTC(2027, 1, 1);
const ability = (l: Learner, skill: string) => beliefIn(l.field, skill).mu;
let n = 0;
/** Answers a minute apart, unless a gap is given in days. */
type Row = readonly [item: string, score: number, more?: Partial<AnswerEvent> & { gap?: number }];
function log(rows: readonly Row[], from = T0): AnswerEvent[] {
  let at = from;
  return rows.map(([item, score, o = {}]) => {
    const { gap, ...rest } = o;
    at += gap ? gap * DAY : 60_000;
    n += 1;
    return { id: `e${String(n).padStart(5, '0')}`, at, track: itemById(item)?.home ?? 'chain-rule', item, seed: n, mode: 'practice', score, hints: 0, ...rest };
  });
}
const chainRight: Row[] = [['c1-linear', 1], ['c2-trans', 1], ['c3-root', 1], ['c4-nested', 1], ['c5-slope', 1], ['c2-exam1', 1], ['c2-exam2', 1]];

describe('what an answer is worth', () => {
  const e = (o: Partial<AnswerEvent>) => ({ ...log([['c1-linear', 1]])[0], ...o });
  it('counts unaided answers in full, hinted ones a little, copied ones not at all', () => {
    expect(weightOf(e({}), false)).toBe(1);
    expect(weightOf(e({ hints: 1 }), false)).toBe(HINTED_WEIGHT);
    expect(weightOf(e({ hints: 3 }), false)).toBe(0);
    expect(weightOf(e({ opened: true }), false)).toBe(0);
    expect(weightOf(e({ score: 0, hints: 2 }), false)).toBe(1);
  });
  it('discounts the very same question answered again', () => {
    const again = [...log([['c1-linear', 1, { seed: 5 }], ['c1-linear', 1, { seed: 5 }]])];
    const different = [...log([['c1-linear', 1, { seed: 5 }], ['c1-linear', 1, { seed: 6 }]])];
    expect(ability(learnerFrom(again), 'chain-rule')).toBeLessThan(ability(learnerFrom(different), 'chain-rule'));
  });
  it('a student who opens every hint first never becomes secure', () => {
    const l = learnerFrom(log([...chainRight, ...chainRight, ...chainRight].map(([i, s]): Row => [i, s, { hints: 4 }])));
    expect(standing(l, 'chain-rule')).not.toBe('secure');
    expect(nextReview(l, 'chain-rule')).toBeNull();
  });
});

describe('belief follows the evidence', () => {
  it('becomes secure after consistent varied work, and says so only then', () => {
    let l = emptyLearner(); const secureAfter: boolean[] = [];
    for (const e of log(chainRight)) { l = step(l, e); secureAfter.push(standing(l, 'chain-rule') === 'secure'); }
    expect(secureAfter[2]).toBe(false);
    expect(secureAfter.at(-1)).toBe(true);
  });
  it('takes "secure" back when the evidence turns', () => {
    const l = learnerFrom(log([...chainRight, ...chainRight.map(([i]) => [i, 0] as Row)]));
    expect(standing(l, 'chain-rule')).toBe('learning');
  });
  it('is not secure on multiple choice alone', () => {
    const l = learnerFrom(log(Array.from({ length: 14 }, (_, i) => [i % 2 ? 't1-asym' : 't1-exam2', 1] as Row)));
    expect(judge(l, 'translations').missing).toContain('written');
    expect(standing(l, 'translations')).toBe('learning');
  });
  it('is not secure while a misconception is a habit', () => {
    const l = learnerFrom(log([...chainRight, ...chainRight, ['c1-linear', 0, { slip: 'omit-inner' }], ['c5-slope', 0, { slip: 'omit-inner' }]]));
    expect(judge(l, 'chain-rule').missing).toContain('misconception');
  });
  it('is not held back by a mistake that its own practice could never clear', () => {
    // An exam question on standard derivatives can show the quotient rule reversed, which a later lesson teaches.
    const good: Row[] = [['d1-std', 1], ['d1-power', 1], ['d1-roots', 1], ['d1-std-hard', 1], ['d1-solve', 1], ['d1-eval', 1], ['d1-exam2', 1]];
    const l = learnerFrom(log([...good, ['d1-exam1', 0, { slip: 'quotient-order' }], ['d1-exam1', 0, { slip: 'quotient-order' }], ...good]));
    expect(levelOf(l.suspicions.get('quotient-order')!)).toBe('pattern');
    expect(judge(l, 'derivative-toolkit').missing).not.toContain('misconception');
  });
  it('notices a student who has improved: early misses stop counting against them', () => {
    const early: Row[] = [['c1-linear', 0], ['c2-trans', 0], ['c3-root', 0], ['c1-linear', 0]];
    const l = learnerFrom(log([...early, ...chainRight, ...chainRight]));
    expect(judge(l, 'chain-rule').sure).toBeGreaterThan(0.75);
  });
  it('does not mistake doing questions for getting them right', () => {
    const wrong = learnerFrom(log(Array.from({ length: 40 }, (_, i) => [['c1-linear', 'c2-trans', 'c3-root', 'c4-nested', 'c5-slope'][i % 5], 0] as Row)));
    expect(judge(wrong, 'chain-rule').sure).toBeLessThan(0.02);
    const third = learnerFrom(log(Array.from({ length: 60 }, (_, i) => [['c1-linear', 'c2-trans', 'c3-root', 'c4-nested', 'c5-slope'][i % 5], i % 3 ? 0 : 1] as Row)));
    expect(judge(third, 'chain-rule').sure).toBeLessThan(0.1);
  });
  it('predicts harder questions as harder', () => {
    const l = learnerFrom(log(chainRight.slice(0, 3)));
    expect(predict(l, itemById('c1-linear')!, T0 + DAY)).toBeGreaterThan(predict(l, itemById('c4-nested')!, T0 + DAY));
  });
});

describe('diagnosis lands on the skill that failed', () => {
  it('a named slip from an earlier skill leaves the lesson skill alone', () => {
    const before = learnerFrom(log([['c3-root', 1], ['c1-linear', 1]]));
    const after = step(before, log([['c3-root', 0, { slip: 'power-up' }]], T0 + 3600_000)[0]);
    expect(ability(after, 'index-laws')).toBeLessThan(ability(before, 'index-laws') - 0.3);
    // Both skills share general ability, so the lesson moves a little, but far less.
    expect(ability(before, 'chain-rule') - ability(after, 'chain-rule')).toBeLessThan(0.3 * (ability(before, 'index-laws') - ability(after, 'index-laws')));
  });
  it('an unexplained miss shares the blame', () => {
    const l = learnerFrom(log([['c3-root', 0]]));
    expect(ability(l, 'chain-rule')).toBeLessThan(prior('chain-rule').mu);
    expect(ability(l, 'index-laws')).toBeLessThan(prior('index-laws').mu);
  });
  it('does not read a chain-rule weakness into a lesson that comes before the chain rule', () => {
    const l = learnerFrom(log([['d1-std', 0, { slip: 'omit-inner' }]]));
    expect(l.skills.has('chain-rule')).toBe(false);
    expect(ability(l, 'derivative-toolkit')).toBeLessThan(prior('derivative-toolkit').mu);
  });
  it('calls a single miss by a strong student careless, not a gap', () => {
    const l = learnerFrom(log([...chainRight, ...chainRight, ['c1-linear', 0]]));
    expect(l.careless).toHaveLength(1);
    expect(standing(l, 'chain-rule')).toBe('secure');
  });
});

describe('remembering across days', () => {
  const week = learnerFrom(log([...chainRight]));
  it('schedules a first review two days after the first success', () => {
    const due = nextReview(week, 'chain-rule')!;
    expect((due - T0) / DAY).toBeGreaterThan(1.9);
    expect((due - T0) / DAY).toBeLessThan(2.3);
  });
  it('fades until it is used again, and using a skill in support keeps it fresh', () => {
    const later = T0 + 10 * DAY;
    expect(recallNow(week, 'derivative-toolkit', later)).toBeLessThan(0.7);
    const used = step(week, log([['p1-exp', 1]], later)[0]);
    expect(recallNow(used, 'derivative-toolkit', later + 60_000)).toBeGreaterThan(0.99);
  });
  it('turns gold only after a real gap', () => {
    const same = learnerFrom(log([...chainRight, ...chainRight, ...chainRight]));
    expect(standing(same, 'chain-rule')).toBe('secure');
    const spaced = learnerFrom(log([...chainRight, ...chainRight, ['c4-nested', 1, { gap: 2 }], ['c5-slope', 1, { gap: 5 }], ['c3-root', 1, { gap: 12 }], ['c2-exam1', 1]]));
    expect(standing(spaced, 'chain-rule')).toBe('gold');
  });
});

describe('the log', () => {
  const events = log([...chainRight, ['c1-linear', 0, { slip: 'omit-inner' }]]);
  const same = (a: AnswerEvent[], b: AnswerEvent[]) => expect(JSON.stringify([...learnerFrom(a).skills])).toBe(JSON.stringify([...learnerFrom(b).skills]));
  it('gives the same beliefs whatever order entries arrive in, and however often', () => {
    same(events, [...events].reverse());
    same(events, mergeEvents(events.slice(0, 5), events.slice(3)));
    same(mergeEvents(events, events), events);
    expect(mergeEvents(events.slice(0, 5), events.slice(3))).toEqual(mergeEvents(events.slice(3), events.slice(0, 5)));
  });
  it('skips question types it does not know, and says how many', () => {
    const l = learnerFrom([...events, { ...events[0], id: 'zz', item: 'retired-type' }]);
    expect(l.unknown).toBe(1);
    expect(l.count).toBe(events.length);
  });
  it('reads a year of daily work quickly', () => {
    const ids = ['c1-linear', 'p1-exp', 't1-rule', 'd1-std', 't2-normal'];
    const many = log(Array.from({ length: 4000 }, (_, i) => [ids[i % 5], i % 4 ? 1 : 0] as Row));
    const t = performance.now();
    learnerFrom(many);
    expect(performance.now() - t).toBeLessThan(2000);
  });
  it('keeps every number finite under random input', () => {
    const ids = ['c1-linear', 'p5-prodchain', 't1-asym', 'r-exact', 'd1-eval', 't4-describe-neg'];
    let x = 7; const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
    const l = learnerFrom(log(Array.from({ length: 600 }, () => [ids[Math.floor(rnd() * 6)], [0, 0.5, 1][Math.floor(rnd() * 3)], { hints: Math.floor(rnd() * 5), gap: rnd() * 9 }] as Row)));
    for (const k of l.field.ids) { const b = beliefIn(l.field, k); expect(Number.isFinite(b.mu)).toBe(true); expect(b.v).toBeGreaterThan(0); expect(b.v).toBeLessThan(3.5); }
    for (const s of l.suspicions.values()) expect(levelOf(s)).toBeDefined();
  });
});
