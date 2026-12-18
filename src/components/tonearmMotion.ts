// Mechanical model of the Focus tonearm: where it is, how high the stylus is,
// and what it is doing. Pure and clock-driven so it can be unit tested and so
// it never touches the authoritative timer, which only supplies a target groove.

/** Explicit, observable phases of the arm. */
export type ArmState =
  | 'playing' // stylus on the record (tracking a groove, or parked on the reference pose when idle)
  | 'lifting' // cueing up off the record
  | 'movingToRest' // swinging out over the plinth
  | 'loweringToRest' // settling onto the arm rest
  | 'paused' // resting clear of the record
  | 'liftingFromRest'
  | 'returning' // swinging back to the preserved groove
  | 'lowering'; // cueing down onto the record

export type ArmGoal = 'record' | 'rest';

export interface ArmPose {
  /** Clockwise screen degrees about the pivot; 0 is the illustrated pose. */
  angle: number;
  /** 0 = stylus down (or arm settled on its rest), 1 = fully cued up. */
  lift: number;
}

/** Durations in ms. One full pause or resume is lift + swing + lower ≈ 1.25 s. */
export const ARM_TIMING = { lift: 250, lower: 250, swingMin: 650, swingMax: 850 } as const;

type Step =
  | { kind: 'lift'; from: number; to: number; t0: number; dur: number }
  | { kind: 'swing'; from: number; t0: number; dur: number; toRest: boolean }
  | { kind: 'lower'; from: number; t0: number; dur: number };

/** Sine ease: gentle start and stop for the cueing lever. */
const easeSine = (t: number) => 0.5 - 0.5 * Math.cos(Math.PI * t);
/** Minimum-jerk profile: how a damped, weighted arm naturally swings. */
const easeSwing = (t: number) => t * t * t * (10 + t * (6 * t - 15));
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

/** Swing length for an angular distance: 650-850 ms for full swings, shorter for small corrections. */
export function swingDuration(deltaDeg: number): number {
  const d = Math.abs(deltaDeg);
  if (d >= 10) return ARM_TIMING.swingMin + (ARM_TIMING.swingMax - ARM_TIMING.swingMin) * Math.min(1, (d - 10) / 28);
  return 250 + 40 * d;
}

/** Above this gap the arm is cued up and carried rather than dragged across the grooves. */
const CARRY_THRESHOLD_DEG = 4;

export class TonearmMotion {
  pose: ArmPose;
  state: ArmState;
  goal: ArmGoal;
  private step: Step | null = null;
  /** Fires when the arm enters a new phase (used for sound). */
  onState?: (state: ArmState, durationMs: number) => void;

  constructor(readonly restAngle: number, goal: ArmGoal, recordAngle: number) {
    this.goal = goal;
    this.pose = { angle: goal === 'rest' ? restAngle : recordAngle, lift: 0 };
    this.state = goal === 'rest' ? 'paused' : 'playing';
  }

  get animating(): boolean { return this.step !== null; }

  /** Jump straight to the settled pose (reduced motion, first paint). */
  snap(goal: ArmGoal, recordAngle: number): void {
    this.goal = goal;
    this.step = null;
    this.pose = { angle: goal === 'rest' ? this.restAngle : recordAngle, lift: 0 };
    this.setState(goal === 'rest' ? 'paused' : 'playing', 0);
  }

  /** Change where the arm should end up. Safe to call at any moment, any number of times. */
  setGoal(goal: ArmGoal, now: number, recordAngle: number): void {
    if (goal === this.goal) return;
    this.goal = goal;
    this.plan(now, recordAngle);
  }

  /** Advance to `now`. `recordAngle` is the live groove angle for the preserved progress. */
  update(now: number, recordAngle: number, dtSec: number): ArmPose {
    let guard = 0;
    while (this.step && guard++ < 4) {
      const s = this.step;
      const t = s.dur > 0 ? clamp01((now - s.t0) / s.dur) : 1;
      if (s.kind === 'lift') this.pose.lift = s.from + (s.to - s.from) * easeSine(t);
      else if (s.kind === 'lower') this.pose.lift = s.from * (1 - easeSine(t));
      else {
        const to = s.toRest ? this.restAngle : recordAngle;
        this.pose.angle = s.from + (to - s.from) * easeSwing(t);
      }
      if (t < 1) break;
      this.plan(s.t0 + s.dur, recordAngle);
    }
    if (!this.step && this.goal === 'record') {
      // Settled on the record: follow the groove as the session advances.
      const gap = recordAngle - this.pose.angle;
      if (Math.abs(gap) > CARRY_THRESHOLD_DEG) this.plan(now, recordAngle);
      else this.pose.angle = Math.abs(gap) < 0.005 ? recordAngle : this.pose.angle + gap * Math.min(1, dtSec * 6);
    }
    return this.pose;
  }

  /** Choose the next step from the arm's actual physical pose toward the goal. */
  private plan(now: number, recordAngle: number): void {
    const target = this.goal === 'rest' ? this.restAngle : recordAngle;
    const toRest = this.goal === 'rest';
    // With the stylus (partly) down on the record, a groove that crept on during the
    // lowering is simply followed, as in play; only a real jump is worth another carry.
    const tolerance = !toRest && this.pose.lift < 0.999 ? CARRY_THRESHOLD_DEG : 0.05;
    const atAngle = Math.abs(target - this.pose.angle) < tolerance;
    if (!atAngle && this.pose.lift < 0.999) {
      // Never swing with the stylus down: cue up first, from wherever it is.
      const dur = ARM_TIMING.lift * (1 - this.pose.lift);
      this.step = { kind: 'lift', from: this.pose.lift, to: 1, t0: now, dur };
      this.setState(this.restingNow() ? 'liftingFromRest' : 'lifting', dur);
    } else if (!atAngle) {
      const dur = swingDuration(target - this.pose.angle);
      this.step = { kind: 'swing', from: this.pose.angle, t0: now, dur, toRest };
      this.setState(toRest ? 'movingToRest' : 'returning', dur);
    } else if (this.pose.lift > 0.001) {
      const dur = ARM_TIMING.lower * this.pose.lift;
      this.step = { kind: 'lower', from: this.pose.lift, t0: now, dur };
      this.setState(toRest ? 'loweringToRest' : 'lowering', dur);
    } else {
      this.step = null;
      this.pose.lift = 0;
      if (toRest) this.pose.angle = this.restAngle;
      this.setState(toRest ? 'paused' : 'playing', 0);
    }
  }

  /** True when the arm is parked on (or just above) its rest, clear of the record. */
  private restingNow(): boolean {
    return Math.abs(this.pose.angle - this.restAngle) < 0.5;
  }

  private setState(next: ArmState, durationMs: number): void {
    if (next === this.state) return;
    this.state = next;
    this.onState?.(next, durationMs);
  }
}
