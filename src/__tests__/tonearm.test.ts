import { describe, expect, it } from 'vitest';
import { TonearmMotion, type ArmState } from '../components/tonearmMotion';
import { ARM_REST_DEG, armAngleFor } from '../components/IllustratedTurntable';

const REST = ARM_REST_DEG;

/** Steps the model like a 60 fps render loop. */
function run(arm: TonearmMotion, from: number, to: number, groove: number | ((t: number) => number)) {
  const g = typeof groove === 'number' ? () => groove : groove;
  let maxLiftWhileOverRecord = 1;
  for (let t = from; t <= to; t += 16) {
    arm.update(t, g(t), 0.016);
    // Any time the arm is away from the groove, the stylus must be up (never dragged).
    if (arm.goal === 'record' && Math.abs(arm.pose.angle - g(t)) > 1 && arm.pose.angle > REST + 1)
      maxLiftWhileOverRecord = Math.min(maxLiftWhileOverRecord, arm.pose.lift);
  }
  return maxLiftWhileOverRecord;
}

describe('tonearm motion', () => {
  it('rest angle sets the arm parallel to the plinth edge, clear of the playing range', () => {
    expect(REST).toBeCloseTo(-21.40, 1);
    expect(REST).toBeLessThan(armAngleFor(0));
  });

  it('pause runs lift, swing to rest, lower, in about 1.25 s, through every phase', () => {
    const groove = armAngleFor(0.5);
    const arm = new TonearmMotion(REST, 'record', groove);
    const seen: ArmState[] = [];
    arm.onState = (s) => seen.push(s);
    arm.setGoal('rest', 0, groove);
    run(arm, 0, 1200, groove);
    expect(arm.state).toBe('loweringToRest');
    run(arm, 1200, 1400, groove);
    expect(seen).toEqual(['lifting', 'movingToRest', 'loweringToRest', 'paused']);
    expect(arm.pose).toEqual({ angle: REST, lift: 0 });
  });

  it('resume returns to the groove for the preserved progress, not the start', () => {
    const arm = new TonearmMotion(REST, 'rest', 0);
    const seen: ArmState[] = [];
    arm.onState = (s) => seen.push(s);
    // The timer keeps running during the animation: the target groove moves slightly.
    const groove = (t: number) => armAngleFor(0.8 + t / 1_000_000);
    arm.setGoal('record', 0, groove(0));
    run(arm, 0, 1500, groove);
    expect(seen).toEqual(['liftingFromRest', 'returning', 'lowering', 'playing']);
    expect(arm.pose.lift).toBe(0);
    expect(arm.pose.angle).toBeCloseTo(groove(1500), 1);
    expect(Math.abs(arm.pose.angle - armAngleFor(0))).toBeGreaterThan(10);
  });

  it('rapid toggling never teleports, never swings with the stylus down, and ends settled', () => {
    const groove = armAngleFor(0.3);
    const arm = new TonearmMotion(REST, 'record', groove);
    let prev = { ...arm.pose };
    let t = 0;
    const goals = ['rest', 'record', 'rest', 'record', 'rest', 'record'] as const;
    for (const [i, g] of goals.entries()) {
      arm.setGoal(g, t, groove);
      const until = t + 90 + i * 70;
      for (; t < until; t += 16) {
        const p = arm.update(t, groove, 0.016);
        expect(Math.abs(p.angle - prev.angle)).toBeLessThan(2); // continuous motion
        expect(Math.abs(p.lift - prev.lift)).toBeLessThan(0.2);
        if (Math.abs(p.angle - prev.angle) > 1e-6) expect(p.lift).toBeGreaterThan(0.99); // swings only when lifted
        prev = { ...p };
      }
    }
    run(arm, t, t + 2000, groove);
    expect(arm.state).toBe('playing');
    expect(arm.pose.angle).toBeCloseTo(groove, 3);
    expect(arm.pose.lift).toBe(0);
  });

  it('a large jump on the record is carried, not dragged', () => {
    const start = armAngleFor(0.9);
    const arm = new TonearmMotion(REST, 'record', start);
    for (let t = 0; t <= 2000; t += 16) {
      const p = arm.update(t, 0, 0.016);
      if (Math.abs(p.angle - start) > 0.01 && Math.abs(p.angle) > 0.01) expect(p.lift).toBeGreaterThan(0.99);
    }
    expect(arm.pose.angle).toBeCloseTo(0, 3);
  });
  it('a fast session (demo length) settles once and then follows the groove', () => {
    const groove = (t: number) => armAngleFor(Math.min(1, t / 10000));
    const arm = new TonearmMotion(REST, 'rest', groove(0));
    const states: string[] = [];
    arm.onState = (st) => states.push(st);
    arm.setGoal('record', 0, groove(0));
    for (let t = 0; t <= 9000; t += 16) arm.update(t, groove(t), 0.016);
    expect(states.filter((st) => st === 'lifting' || st === 'liftingFromRest')).toHaveLength(1);
    expect(arm.state).toBe('playing');
    expect(Math.abs(arm.pose.angle - groove(9000))).toBeLessThan(1);
  });
});
