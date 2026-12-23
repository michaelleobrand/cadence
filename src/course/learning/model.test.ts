import { describe, expect, it } from 'vitest';
import { CARELESS, DAY, MEMORY, MISCONCEPTION } from './params';
import { type Belief, type Field, type Part, beliefIn, chanceAble, chanceAbove, chanceRight, expected, loosen, normalCdf, sigmoid, startField, update } from './model';
import { dueAt, missed, recall, remembered } from './memory';
import { activeSuspicions, gotRight, levelOf, sawSlip } from './misconceptions';
import { itemById } from './items';

const IDS = ['a', 'b', 'c'];
const field = (beliefs: Belief[], shared = 0): Field => startField(IDS.slice(0, beliefs.length), (id) => beliefs[IDS.indexOf(id)], shared);
const use = (ids: string, b = 0, recalled = 1): Part[] => [...ids].map((skill, i) => ({ skill, b: i === 0 ? b : -0.75, recall: recalled }));
const one = (mu: number, v = 2) => field([{ mu, v }]);
const after = (f: Field, parts: Part[], score: number, o: { guess?: number; weight?: number } = {}) => update(f, parts, o.guess ?? 0.02, score, o.weight ?? 1);

/** The exact answer for two skills and a whole sequence of answers, by brute force on a fine square grid. */
function exact(start: Belief[], log: [Part[], number][]) {
  const N = 141;
  const axis = (b: Belief) => Array.from({ length: N }, (_, i) => b.mu + Math.sqrt(b.v) * (-5 + (10 * i) / (N - 1)));
  const [A, B] = start.map(axis);
  let z = 0; const m = [0, 0]; const m2 = [0, 0]; let both = 0;
  for (const a of A) for (const b of B) {
    let w = Math.exp(-((a - start[0].mu) ** 2) / (2 * start[0].v) - (b - start[1].mu) ** 2 / (2 * start[1].v));
    for (const [parts, score] of log) {
      const pr = 0.02 + (1 - 0.02 - CARELESS) * parts.reduce((x, p) => x * p.recall * sigmoid((p.skill === 'a' ? a : b) - p.b), 1);
      w *= score ? pr : 1 - pr;
    }
    z += w; m[0] += w * a; m[1] += w * b; m2[0] += w * a * a; m2[1] += w * b * b;
    if (sigmoid(a) * sigmoid(b + 0.75) >= 0.65) both += w;
  }
  return { a: { mu: m[0] / z, v: m2[0] / z - (m[0] / z) ** 2 }, b: { mu: m[1] / z, v: m2[1] / z - (m[1] / z) ** 2 }, able: both / z };
}

describe('proficiency', () => {
  const start = [{ mu: 0.5, v: 3 }, { mu: 1.5, v: 2 }];
  const run = (log: [Part[], number][]) => log.reduce((f, [p, s]) => after(f, p, s).field, field(start));

  it('matches the exact answer for a single question that needs two skills', () => {
    for (const score of [1, 0]) {
      const want = exact(start, [[use('ab'), score]]);
      const got = run([[use('ab'), score]]);
      for (const k of ['a', 'b'] as const) { expect(beliefIn(got, k).mu).toBeCloseTo(want[k].mu, 2); expect(beliefIn(got, k).v).toBeCloseTo(want[k].v, 1); }
    }
  });
  it('stays close to the exact answer over whole sequences, including contradictory ones', () => {
    const A = use('ab'); const B = use('b', -0.75); const easy = use('ab', -1.5);
    const logs: [Part[], number][][] = [
      [[A, 1], [A, 1], [A, 1], [A, 1], [A, 1]],
      [[A, 0], [A, 0], [B, 1], [B, 1]],
      [[A, 0], [A, 0], [B, 0], [B, 0]],
      [[easy, 1], [A, 1], [A, 0], [A, 1], [B, 1], [A, 0], [easy, 1]],
      [[A, 1], [A, 1], [A, 1], [A, 1], [A, 0], [A, 0], [A, 0], [A, 0]],
    ];
    for (const log of logs) {
      const want = exact(start, log); const got = run(log);
      for (const k of ['a', 'b'] as const) expect(Math.abs(beliefIn(got, k).mu - want[k].mu), JSON.stringify(log.map((x) => x[1]))).toBeLessThan(0.35);
      expect(Math.abs(chanceAble(got, use('ab'), 0.65) - want.able)).toBeLessThan(0.12);
    }
  });
  it('moves the blame when the other suspect is cleared', () => {
    const suspected = run([[use('ab'), 0], [use('ab'), 0]]);
    const cleared = after(after(suspected, use('b', -0.75), 1).field, use('b', -0.75), 1).field;
    expect(beliefIn(cleared, 'a').mu).toBeLessThan(beliefIn(suspected, 'a').mu - 0.1);
    const found = after(after(suspected, use('b', -0.75), 0).field, use('b', -0.75), 0).field;
    expect(beliefIn(found, 'a').mu).toBeGreaterThan(beliefIn(suspected, 'a').mu + 0.1);
  });
  it('a right answer never lowers any skill it used, and a wrong one never raises any', () => {
    for (const mu of [-2, 0, 2]) for (const other of [-2, 0, 2]) {
      const f = field([{ mu, v: 2 }, { mu: other, v: 2 }], 0.4);
      for (const k of ['a', 'b']) {
        expect(beliefIn(after(f, use('ab'), 1).field, k).mu).toBeGreaterThan(beliefIn(f, k).mu);
        expect(beliefIn(after(f, use('ab'), 0).field, k).mu).toBeLessThan(beliefIn(f, k).mu);
      }
    }
  });
  it('carries a little of what it learns to skills not in the question', () => {
    const f = field([{ mu: 0, v: 2 }, { mu: 0, v: 2 }], 0.4);
    const moved = beliefIn(after(f, use('a'), 1).field, 'b').mu;
    expect(moved).toBeGreaterThan(0.05);
    expect(moved).toBeLessThan(beliefIn(after(f, use('a'), 1).field, 'a').mu / 2);
  });
  it('learns more from a surprise than from the expected', () => {
    const move = (mu: number, score: number) => Math.abs(beliefIn(after(one(mu), use('a'), score).field, 'a').mu - mu);
    expect(move(-2, 1)).toBeGreaterThan(move(2, 1));
    expect(move(2, 0)).toBeGreaterThan(move(-2, 0));
  });
  it('blames the skill most likely to have failed', () => {
    const u = after(field([{ mu: 2, v: 0.5 }, { mu: -1.5, v: 0.5 }]), use('ab'), 0);
    expect(u.blame[1]).toBeGreaterThan(2 * u.blame[0]);
  });
  it('blames forgetting only when there has been time to forget', () => {
    expect(after(one(3), use('a', 0, 1), 0).forgot[0]).toBe(0);
    expect(after(one(3), use('a', 0, 0.5), 0).forgot[0]).toBeGreaterThan(0.7);
  });
  it('trusts a right multiple-choice answer less than a written one', () => {
    const gain = (guess: number) => beliefIn(after(one(-1), use('a'), 1, { guess }).field, 'a').mu;
    expect(gain(0.02)).toBeGreaterThan(gain(0.25) + 0.2);
  });
  it('puts half marks between wrong and right, and gives no weight no effect', () => {
    const at = (score: number, weight = 1) => beliefIn(after(one(0), use('a'), score, { weight }).field, 'a');
    expect(at(0.5).mu).toBeGreaterThan(at(0).mu);
    expect(at(0.5).mu).toBeLessThan(at(1).mu);
    expect(at(1, 0).mu).toBeCloseTo(0, 6);
    expect(at(1, 0).v).toBeCloseTo(2, 1);
  });
  it('never predicts certainty, even at the extremes', () => {
    expect(chanceRight(one(30, 0.1), use('a'), 0.02)).toBeLessThanOrEqual(1 - CARELESS + 1e-9);
    expect(chanceRight(one(-30, 0.1), use('a'), 0.25)).toBeGreaterThanOrEqual(0.25);
  });
  it('keeps the covariance valid through a thousand random answers', () => {
    let f = startField(IDS, () => ({ mu: 0.5, v: 3 }), 0.4);
    let x = 11; const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 1000; i++) {
      const parts = use(['a', 'ab', 'cab', 'bc'][Math.floor(rnd() * 4)], -1.5 + 3 * rnd(), 0.4 + 0.6 * rnd());
      f = loosen(after(f, parts, rnd() < 0.6 ? 1 : 0, { weight: rnd() < 0.2 ? 0.25 : 1 }).field, new Map(parts.map((p) => [p.skill, 0.04])), () => 3);
    }
    const at = (i: number, j: number) => f.cov[i * 3 + j];
    const det2 = at(0, 0) * at(1, 1) - at(0, 1) ** 2;
    const det3 = at(0, 0) * (at(1, 1) * at(2, 2) - at(1, 2) ** 2) - at(0, 1) * (at(0, 1) * at(2, 2) - at(1, 2) * at(0, 2)) + at(0, 2) * (at(0, 1) * at(1, 2) - at(1, 1) * at(0, 2));
    for (const d of [at(0, 0), det2, det3]) expect(d).toBeGreaterThan(0);
    for (let i = 0; i < 3; i++) { expect(at(i, i)).toBeLessThanOrEqual(3 + 1e-9); expect(Number.isFinite(f.mean[i])).toBe(true); }
  });
  it('integrates a bell curve correctly', () => {
    expect(expected({ mu: 1, v: 4 }, (t) => t)).toBeCloseTo(1, 6);
    expect(expected({ mu: 1, v: 4 }, (t) => (t - 1) ** 2)).toBeCloseTo(4, 1);
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 4);
    // One skill on its own has an exact formula to compare with.
    expect(chanceAble(one(1), use('a'), 0.65)).toBeCloseTo(chanceAbove({ mu: 1, v: 2 }, Math.log(0.65 / 0.35)), 6);
  });
});

describe('memory', () => {
  const t0 = 1e12;
  const first = remembered(null, t0);
  it('falls to 90% after exactly one stability', () => {
    expect(recall(first, t0)).toBe(1);
    expect(recall(first, t0 + first.s * DAY)).toBeCloseTo(0.9, 10);
    expect(dueAt(first)).toBeCloseTo(t0 + MEMORY.first * DAY, -2);
  });
  it('spreads reviews out when each one succeeds on time', () => {
    let m = first; const gaps = [];
    for (let i = 0; i < 5; i++) { const now = dueAt(m); m = remembered(m, now); gaps.push(m.s); }
    expect(gaps.map((g) => Math.round(g))).toEqual([5, 13, 31, 78, 195]);
  });
  it('gives almost nothing for repeating it minutes later', () => {
    let m = first;
    for (let i = 1; i <= 10; i++) m = remembered(m, t0 + i * 60_000);
    expect(m.s).toBeLessThan(MEMORY.first * 1.1);
  });
  it('rewards a late success more, up to a limit', () => {
    const at = (days: number) => remembered(first, t0 + days * DAY).s;
    expect(at(6)).toBeGreaterThan(at(2));
    expect(at(400)).toBeCloseTo(MEMORY.first * (1 + MEMORY.gain * MEMORY.maxOverdue), 6);
  });
  it('shortens after forgetting, hardly at all after a careless slip, and always looks again next day', () => {
    const strong = { s: 40, at: t0, lapsed: false };
    const now = t0 + 40 * DAY;
    expect(missed(strong, now, 1)!.s).toBeCloseTo(16, 6);
    expect(missed(strong, now, 0.05)!.s).toBeGreaterThan(38);
    expect(dueAt(missed(strong, now, 0.05)!)).toBe(now + DAY);
  });
  it('survives a clock that runs backwards', () => expect(recall(first, t0 - 5 * DAY)).toBe(1));
});

describe('misconceptions', () => {
  const linear = itemById('c1-linear')!;
  const none = new Map();
  it('treats one slip as a hint and two as a habit', () => {
    const one = sawSlip(none, ['omit-inner'], linear, 1);
    expect(levelOf(one.get('omit-inner')!)).toBe('watch');
    expect(levelOf(sawSlip(one, ['omit-inner'], linear, 2).get('omit-inner')!)).toBe('pattern');
  });
  it('follows Bayes exactly for a single cause', () => {
    const { prior: p, shows, chance } = MISCONCEPTION;
    const s = 1 - (1 - chance) * (1 - shows);
    expect(sawSlip(none, ['omit-inner'], linear, 1).get('omit-inner')!.p).toBeCloseTo((p * s) / (p * s + (1 - p) * chance), 10);
  });
  it('shares suspicion between mistakes that give the same answer', () => {
    const two = sawSlip(none, ['omit-inner', 'power-coefficient'], linear, 1);
    const alone = sawSlip(none, ['omit-inner'], linear, 1).get('omit-inner')!.p;
    expect(two.get('omit-inner')!.p).toBeLessThan(alone);
    expect(two.get('omit-inner')!.p).toBeCloseTo(two.get('power-coefficient')!.p, 10);
    // Seeing one of them alone later settles it.
    const later = sawSlip(two, ['omit-inner'], linear, 2);
    expect(later.get('omit-inner')!.p).toBeGreaterThan(later.get('power-coefficient')!.p + 0.3);
  });
  it('clears a habit only through questions that could have shown it', () => {
    let s = sawSlip(sawSlip(none, ['omit-inner'], linear, 1), ['omit-inner'], linear, 2);
    const before = s.get('omit-inner')!.p;
    s = gotRight(s, itemById('p3-quot')!, new Set(['quotient-order' as const]));
    expect(s.get('omit-inner')!.p).toBe(before);
    let needed = 0;
    while (levelOf(s.get('omit-inner')!) !== 'clear') { s = gotRight(s, linear, new Set(['omit-inner' as const])); needed++; }
    expect(needed).toBeGreaterThanOrEqual(3);
    expect(needed).toBeLessThanOrEqual(5);
    expect(activeSuspicions(s)).toEqual([]);
  });
  it('is slower to accuse on multiple choice, where a wrong option may be a guess', () => {
    const mc = itemById('t1-asym')!;
    expect(sawSlip(none, ['inside-sign'], mc, 1).get('inside-sign')!.p).toBeLessThan(MISCONCEPTION.clear + 0.05);
  });
});
