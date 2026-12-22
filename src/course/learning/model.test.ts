import { describe, expect, it } from 'vitest';
import { CARELESS, DAY, MEMORY, MISCONCEPTION } from './params';
import { type Part, chanceAbove, chanceRight, expected, normalCdf, sigmoid, update } from './model';
import { dueAt, missed, recall, remembered } from './memory';
import { activeSuspicions, gotRight, levelOf, sawSlip } from './misconceptions';
import { itemById } from './items';

const part = (mu: number, v = 2, b = 0, recalled = 1): Part => ({ belief: { mu, v }, b, recall: recalled });

/** The exact posterior for two skills, by brute force on a fine square grid. */
function exact(p: [Part, Part], guess: number, right: boolean) {
  const N = 161;
  const grid = (q: Part) => Array.from({ length: N }, (_, i) => q.belief.mu + Math.sqrt(q.belief.v) * (-5 + (10 * i) / (N - 1)));
  const [A, B] = [grid(p[0]), grid(p[1])];
  const dens = (q: Part, t: number) => Math.exp(-((t - q.belief.mu) ** 2) / (2 * q.belief.v));
  let z = 0; const m = [0, 0]; const m2 = [0, 0];
  for (const a of A) for (const b of B) {
    const pr = guess + (1 - guess - CARELESS) * p[0].recall * sigmoid(a - p[0].b) * p[1].recall * sigmoid(b - p[1].b);
    const w = dens(p[0], a) * dens(p[1], b) * (right ? pr : 1 - pr);
    z += w; m[0] += w * a; m[1] += w * b; m2[0] += w * a * a; m2[1] += w * b * b;
  }
  return [0, 1].map((k) => ({ mu: m[k] / z, v: m2[k] / z - (m[k] / z) ** 2 }));
}

describe('proficiency', () => {
  it('matches the exact two-skill answer for a single update', () => {
    for (const right of [true, false]) for (const [a, b] of [[-0.5, 0.75], [1.5, -1], [0, 0], [2, 2]]) {
      const parts: [Part, Part] = [part(a, 2, 0), part(b, 1.5, -0.75)];
      const got = update(parts, 0.02, right ? 1 : 0, 1, 0).beliefs;
      const want = exact(parts, 0.02, right);
      got.forEach((g, k) => { expect(g.mu).toBeCloseTo(want[k].mu, 2); expect(g.v).toBeCloseTo(want[k].v, 2); });
    }
  });
  it('a right answer never lowers any skill, and a wrong one never raises any', () => {
    for (const mu of [-2, 0, 2]) for (const other of [-2, 0, 2]) {
      const parts = [part(mu), part(other, 1.5, -0.75)];
      update(parts, 0.02, 1, 1, 0).beliefs.forEach((b, k) => expect(b.mu).toBeGreaterThan(parts[k].belief.mu));
      update(parts, 0.02, 0, 1, 0).beliefs.forEach((b, k) => expect(b.mu).toBeLessThan(parts[k].belief.mu));
    }
  });
  it('learns more from a surprise than from the expected', () => {
    const move = (mu: number, score: number) => Math.abs(update([part(mu)], 0.02, score, 1, 0).beliefs[0].mu - mu);
    expect(move(-2, 1)).toBeGreaterThan(move(2, 1));
    expect(move(2, 0)).toBeGreaterThan(move(-2, 0));
  });
  it('blames the skill most likely to have failed', () => {
    const u = update([part(2, 0.5), part(-1.5, 0.5, -0.75)], 0.02, 0, 1, 0);
    expect(u.blame[1]).toBeGreaterThan(2 * u.blame[0]);
    expect(2 - u.beliefs[0].mu).toBeLessThan(-1.5 - u.beliefs[1].mu + 0.5);
  });
  it('trusts a right multiple-choice answer less than a written one', () => {
    const gain = (guess: number) => update([part(-1)], guess, 1, 1, 0).beliefs[0].mu;
    expect(gain(0.02)).toBeGreaterThan(gain(0.25) + 0.2);
  });
  it('puts half marks between wrong and right, and gives no weight no effect', () => {
    const at = (score: number, w = 1) => update([part(0)], 0.02, score, w, 0).beliefs[0];
    expect(at(0.5).mu).toBeGreaterThan(at(0).mu);
    expect(at(0.5).mu).toBeLessThan(at(1).mu);
    expect(at(1, 0).mu).toBeCloseTo(0, 6);
    expect(at(1, 0).v).toBeCloseTo(2, 1);
  });
  it('never predicts certainty, even at the extremes', () => {
    expect(chanceRight([part(30, 0.1)], 0.02)).toBeLessThanOrEqual(1 - CARELESS + 1e-9);
    expect(chanceRight([part(-30, 0.1)], 0.25)).toBeGreaterThanOrEqual(0.25);
  });
  it('integrates a bell curve correctly', () => {
    expect(expected({ mu: 1, v: 4 }, (t) => t)).toBeCloseTo(1, 6);
    expect(expected({ mu: 1, v: 4 }, (t) => (t - 1) ** 2)).toBeCloseTo(4, 1);
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 4);
    expect(chanceAbove({ mu: 0, v: 1 }, 0)).toBeCloseTo(0.5, 6);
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
