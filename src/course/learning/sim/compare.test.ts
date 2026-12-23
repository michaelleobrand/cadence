// A small, quick version of the published comparison (npm run compare:engines), so that a
// change that breaks the engine as a whole is caught even if every part still passes.
import { describe, expect, it } from 'vitest';
import { TIMETABLES, WORLDS, average, falsePasses, gap, meet, weakestThird } from './compare';
import { newStudent } from './course';
import { allItems } from '../items';

const rows = Array.from({ length: 12 }, (_, i) => meet(i + 1, {}, TIMETABLES.short.plan));

describe('the engine as a whole, on simulated students', () => {
  it('leaves them better prepared than the old rules did', () => {
    expect(gap(rows, (r) => r.engine.exam - r.old.exam).mean).toBeGreaterThan(0.015);
  });
  it('is no worse than a plain plan on average, and leaves fewer lessons behind', () => {
    expect(gap(rows, (r) => r.engine.exam - r.plain.exam).mean).toBeGreaterThan(-0.005);
    expect(average(rows, 'engine', 'weakest')).toBeGreaterThan(average(rows, 'plain', 'weakest'));
    expect(gap(weakestThird(rows), (r) => r.engine.exam - r.plain.exam).mean).toBeGreaterThan(-0.02);
  });
  it('rarely calls a lesson finished when the student could not really do it', () => {
    expect(falsePasses(rows, 'engine')).toBeLessThan(0.05);
    expect(falsePasses(rows, 'engine')).toBeLessThan(falsePasses(rows, 'old'));
  });
  it('gives every engine an identical student', () => {
    const [a, b] = [newStudent(5), newStudent(5)];
    expect([...a.ability]).toEqual([...b.ability]);
    expect([...a.slips]).toEqual([...b.slips]);
  });
});

describe('the assumptions that are varied', () => {
  const item = allItems().find((i) => i.id === 'c2-exam1')!;
  const T0 = Date.UTC(2027, 1, 1);
  const after = (world: (typeof WORLDS)[string]['world'], questions: number, chance = 0.5) => {
    const s = newStudent(3, world); const start = s.able('chain-rule');
    for (let i = 0; i < questions; i++) s.learn(item, { score: 1, chance }, T0 + i * 60_000);
    return { gained: s.able('chain-rule') - start, kept: s.recall('chain-rule', T0 + 20 * 864e5) };
  };
  it('each change what they say they change', () => {
    const usual = after({}, 1);
    expect(after(WORLDS.slow.world, 1).gained).toBeCloseTo(usual.gained / 2, 6);
    expect(after(WORLDS.fast.world, 1).gained).toBeCloseTo(usual.gained * 2, 6);
    expect(after(WORLDS.forgetful.world, 1).kept).toBeCloseTo(usual.kept ** 2, 6);
    expect(after(WORLDS.retentive.world, 1).kept).toBeCloseTo(usual.kept ** (1 / 3), 6);
    expect(after({}, 1, 0.95).gained).toBeLessThan(usual.gained / 3);
    expect(after(WORLDS.pitch.world, 1, 0.95).gained).toBeCloseTo(usual.gained, 6);
    expect(after(WORLDS.cramming.world, 8).gained).toBeLessThan(0.7 * after({}, 8).gained);
  });
});
