import { useEffect, useRef, type ReactNode } from 'react';
import { TonearmMotion, type ArmGoal, type ArmState } from './tonearmMotion';
import woodUrl from '../assets/cvp/vinyl/focus/web/layers/stationary-wood-base.webp';
import fittingsUrl from '../assets/cvp/vinyl/focus/web/layers/stationary-pivot-and-fittings.webp';
import rimUrl from '../assets/cvp/vinyl/focus/web/layers/stationary-platter-rim.webp';
import motionUrl from '../assets/cvp/vinyl/focus/web/motion/record-motion-texture.webp';
import referenceUrl from '../assets/cvp/vinyl/focus/web/motion/reference-disc-texture.webp';
import lightingUrl from '../assets/cvp/vinyl/focus/web/layers/stationary-lighting.webp';
import labelUrl from '../assets/cvp/vinyl/focus/web/layers/replaceable-record-label.webp';
import apertureUrl from '../assets/cvp/vinyl/focus/web/motion/record-aperture.webp';
import spindleUrl from '../assets/cvp/vinyl/focus/web/layers/stationary-spindle.webp';
import armShadowUrl from '../assets/cvp/vinyl/focus/web/layers/moving-tonearm-shadow.webp';
import armUrl from '../assets/cvp/vinyl/focus/web/layers/moving-tonearm.webp';
import interiorUrl from '../assets/cvp/vinyl/focus/web/motion/master-interior-opacity.webp';

// Rig values from the supplied metadata.json (1254 x 1254 logical canvas, y down).
export const RIG = {
  size: 1254,
  record: { x: 584.25, y: 606.35 },
  pivot: { x: 1048.0, y: 269.0 },
  stylusAtZero: { x: 814.0, y: 866.0 },
  projectionY: 1.03278,
  outerDeg: -8.856984,
  innerDeg: 16.742128,
};
/**
 * Brass dial (bottom-left) in rig pixels: centre of its turned top face and the radii
 * of the engraved index mark drawn on it. The knob artwork itself never moves (its
 * spun finish is rotationally symmetric and its highlights are fixed to the light);
 * only the index mark turns.
 */
export const DIAL = { x: 185.0, y: 1032.4, faceR: 36, markInner: 13.5, markOuter: 30 };
/** Degrees of dial rotation per five minutes (one detent). */
export const DIAL_DEG_PER_STEP = 12;
/** One revolution every 5 seconds: calm enough to study beside. */
const RECORD_DEG_PER_SEC = 72;
/** Platter run-up and coast-down, in seconds from stop to full speed and back. */
const SPIN_UP_SEC = 1.1;
const SPIN_DOWN_SEC = 1.5;

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/**
 * Arm-rest angle, derived from the rig rather than picked by eye: the pivot-to-stylus
 * line turns parallel to the plinth's straight right edge (vertical in the artwork).
 * Measured against the layers, the whole arm then clears the record aperture by
 * about 24 px and stays about 41 px inside the wooden edge (1254 px canvas).
 */
export const ARM_REST_DEG = -deg(Math.atan2(RIG.pivot.x - RIG.stylusAtZero.x, RIG.stylusAtZero.y - RIG.pivot.y));

/**
 * Cast-shadow change for a fully cued-up arm. The painted shadow already sits about
 * (7, 9) px down-right of the arm (light from the upper left); lifting moves it further
 * along that direction, softens it and lightens it. Rig pixels.
 */
const LIFT_SHADOW = { dx: 6, dy: 8, opacity: 0.62 };

function stylusAt(deg: number) {
  const { pivot: p, stylusAtZero: s } = RIG;
  const vx = s.x - p.x, vy = s.y - p.y, a = rad(deg);
  return { x: p.x + vx * Math.cos(a) - vy * Math.sin(a), y: p.y + vx * Math.sin(a) + vy * Math.cos(a) };
}
/** Stylus-to-spindle distance measured in the record's own (unprojected) plane. */
function grooveRadius(deg: number) {
  const t = stylusAt(deg);
  return Math.hypot(t.x - RIG.record.x, (t.y - RIG.record.y) / RIG.projectionY);
}
const R_OUTER = grooveRadius(RIG.outerDeg);
const R_INNER = grooveRadius(RIG.innerDeg);

/** Arm angle whose projected stylus distance equals the groove radius for this progress. */
export function armAngleFor(progress: number): number {
  const target = R_OUTER - Math.max(0, Math.min(1, progress)) * (R_OUTER - R_INNER);
  let lo = RIG.outerDeg, hi = RIG.innerDeg;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    if (grooveRadius(mid) > target) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

type Layers = Record<'wood' | 'fittings' | 'rim' | 'motion' | 'reference' | 'lighting' | 'label' | 'aperture' | 'spindle' | 'armShadow' | 'arm' | 'interior', HTMLImageElement>;
const SOURCES: Record<keyof Layers, string> = {
  wood: woodUrl, fittings: fittingsUrl, rim: rimUrl, motion: motionUrl, reference: referenceUrl, lighting: lightingUrl,
  label: labelUrl, aperture: apertureUrl, spindle: spindleUrl, armShadow: armShadowUrl, arm: armUrl, interior: interiorUrl,
};
let layersPromise: Promise<Layers> | null = null;
function loadLayers(): Promise<Layers> {
  layersPromise ??= Promise.all(
    (Object.keys(SOURCES) as (keyof Layers)[]).map((k) => new Promise<[keyof Layers, HTMLImageElement]>((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve([k, img]);
      img.onerror = reject;
      img.src = SOURCES[k];
    })),
  ).then((pairs) => Object.fromEntries(pairs) as Layers);
  return layersPromise;
}

interface Props {
  spinning: boolean;
  onRecord: boolean;
  progress: number;
  reduceMotion: boolean;
  /** Dial rotation in degrees (clockwise); its index mark is drawn at this angle. */
  dialDeg?: number;
  /** Called as the tonearm enters each mechanical phase (for sound). */
  onArmState?: (state: ArmState, durationMs: number) => void;
  children?: ReactNode;
}

/**
 * The supplied illustrated turntable, composited on a canvas exactly as Integration.md
 * describes. Timer text and controls stay as live HTML laid over it (children).
 */
export function IllustratedTurntable({ spinning, onRecord, progress, reduceMotion, dialDeg = 0, onArmState, children }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paused = onRecord && !spinning;
  // The stylus plays the groove for the session's progress; whenever nothing is
  // playing (idle, paused, a finished session) the arm waits on its rest.
  const groove = armAngleFor(onRecord ? progress : 0);
  const goal: ArmGoal = spinning ? 'record' : 'rest';
  const live = useRef({ spinning, groove, goal, reduceMotion, paused, onArmState, dialDeg });
  live.current = { spinning, groove, goal, reduceMotion, paused, onArmState, dialDeg };
  const motion = useRef<{ record: number; speed: number; arm: TonearmMotion; kick: () => void; redraw?: () => void }>(null!);
  // A paused session restored on load starts with the arm already on its rest.
  motion.current ??= {
    record: 0,
    /** Platter speed as a fraction of full speed. */
    speed: 0,
    arm: new TonearmMotion(ARM_REST_DEG, goal, groove),
    kick: () => {},
  };

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const group = document.createElement('canvas');
    const gctx = group.getContext('2d')!;
    const base = document.createElement('canvas');
    /** The arm shadow pre-blurred once (downsample + smooth upscale), for the lifted state. */
    const softShadow = document.createElement('canvas');
    let layers: Layers | null = null;
    let raf = 0, last = 0, cancelled = false;

    const fit = () => {
      const px = Math.max(1, Math.round(canvas.clientWidth * Math.min(2, window.devicePixelRatio || 1)));
      if (canvas.width !== px) {
        canvas.width = canvas.height = group.width = group.height = base.width = base.height = px;
        if (layers) buildBase();
      }
    };
    const buildBase = () => {
      const b = base.getContext('2d')!;
      const k = base.width / RIG.size;
      b.setTransform(k, 0, 0, k, 0, 0);
      b.clearRect(0, 0, RIG.size, RIG.size);
      b.drawImage(layers!.wood, 0, 0);
      b.drawImage(layers!.fittings, 0, 0);
      b.drawImage(layers!.rim, 0, 0);
    };
    const buildSoftShadow = () => {
      const tiny = document.createElement('canvas');
      tiny.width = tiny.height = Math.round(RIG.size / 10);
      tiny.getContext('2d')!.drawImage(layers!.armShadow, 0, 0, tiny.width, tiny.height);
      softShadow.width = softShadow.height = Math.round(RIG.size / 2);
      const sc = softShadow.getContext('2d')!;
      sc.imageSmoothingQuality = 'high';
      sc.drawImage(tiny, 0, 0, softShadow.width, softShadow.height);
    };
    /** Engraved index line on the dial's turned face: a dark cut with a lit lower lip. */
    const drawDialMark = (angleDeg: number) => {
      const k = canvas.width / RIG.size;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.translate(DIAL.x, DIAL.y);
      ctx.rotate(rad(angleDeg));
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255, 236, 200, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(0.9, -DIAL.markInner + 0.9); ctx.lineTo(0.9, -DIAL.markOuter + 0.9); ctx.stroke();
      ctx.strokeStyle = 'rgba(46, 28, 16, 0.72)';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(0, -DIAL.markInner); ctx.lineTo(0, -DIAL.markOuter); ctx.stroke();
    };
    const armShadowAt = (pivotX: number, pivotY: number, angle: number, lift: number) => {
      const L = layers!, k = canvas.width / RIG.size;
      const place = (dx: number, dy: number) => {
        ctx.setTransform(k, 0, 0, k, 0, 0);
        ctx.translate(dx, dy);
        ctx.translate(pivotX, pivotY);
        ctx.rotate(rad(angle));
        ctx.translate(-pivotX, -pivotY);
      };
      if (lift <= 0.001) { place(0, 0); ctx.drawImage(L.armShadow, 0, 0); return; }
      const strength = 1 - (1 - LIFT_SHADOW.opacity) * lift;
      place(LIFT_SHADOW.dx * lift, LIFT_SHADOW.dy * lift);
      ctx.globalAlpha = strength * (1 - lift);
      ctx.drawImage(L.armShadow, 0, 0);
      ctx.globalAlpha = strength * lift;
      ctx.drawImage(softShadow, 0, 0, RIG.size, RIG.size);
      ctx.globalAlpha = 1;
    };
    const recordTransform = (c: CanvasRenderingContext2D, k: number, deg: number) => {
      const { x, y } = RIG.record, p = RIG.projectionY;
      c.setTransform(k, 0, 0, k, 0, 0);
      c.translate(x, y);
      c.scale(1, p);
      c.rotate(rad(deg));
      c.scale(1, 1 / p);
      c.translate(-x, -y);
    };
    const draw = () => {
      if (!layers) return;
      const L = layers, k = canvas.width / RIG.size, m = motion.current;
      const { angle, lift } = m.arm.pose;
      const atReference = m.record === 0 && angle === 0 && lift === 0;
      // Slot 4: the record group, clipped by the fixed aperture.
      gctx.setTransform(1, 0, 0, 1, 0, 0);
      gctx.globalCompositeOperation = 'source-over';
      gctx.clearRect(0, 0, group.width, group.height);
      recordTransform(gctx, k, m.record);
      gctx.drawImage(atReference ? L.reference : L.motion, 0, 0);
      gctx.setTransform(k, 0, 0, k, 0, 0);
      if (!atReference) gctx.drawImage(L.lighting, 0, 0);
      recordTransform(gctx, k, m.record);
      gctx.drawImage(L.label, 0, 0);
      gctx.setTransform(k, 0, 0, k, 0, 0);
      gctx.globalCompositeOperation = 'destination-in';
      gctx.drawImage(L.aperture, 0, 0);
      gctx.globalCompositeOperation = 'source-over';
      // Slots 1-3, then the record group, spindle and arm.
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(base, 0, 0);
      ctx.drawImage(group, 0, 0);
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.drawImage(L.spindle, 0, 0);
      drawDialMark(live.current.dialDeg);
      // The arm and its shadow turn rigidly about the fixed bearing; the plate stays put.
      armShadowAt(RIG.pivot.x, RIG.pivot.y, angle, lift);
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.translate(RIG.pivot.x, RIG.pivot.y);
      ctx.rotate(rad(angle));
      ctx.translate(-RIG.pivot.x, -RIG.pivot.y);
      ctx.drawImage(L.arm, 0, 0);
      // Slot 8: restore the master's interior alpha once.
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(L.interior, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
    };
    const frame = (t: number) => {
      raf = 0;
      const { spinning: spin, groove, goal, reduceMotion: still } = live.current;
      const m = motion.current;
      const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
      last = t;
      // Platter: a gentle run-up when playing, and a coast-down whenever it stops.
      if (still) m.speed = spin ? 1 : 0;
      else if (spin) m.speed = Math.min(1, m.speed + dt / SPIN_UP_SEC);
      else m.speed = Math.max(0, m.speed - dt / SPIN_DOWN_SEC);
      if (!still && m.speed > 0) m.record = ((m.record + RECORD_DEG_PER_SEC * m.speed * dt) % 360) || 1e-3;
      // Tonearm: the mechanical model carries it between groove and rest.
      const now = performance.now();
      if (still) m.arm.snap(goal, groove);
      else { m.arm.setGoal(goal, now, groove); m.arm.update(now, groove, dt); }
      draw();
      const platterMoving = !still && m.speed > 0;
      const armMoving = m.arm.animating || (goal === 'record' && Math.abs(m.arm.pose.angle - groove) > 0.005);
      if (platterMoving || armMoving) raf = requestAnimationFrame(frame);
      else last = 0;
    };
    motion.current.redraw = () => { if (!raf) draw(); };
    motion.current.kick = () => { if (!raf && layers) raf = requestAnimationFrame(frame); };

    loadLayers().then((l) => {
      if (cancelled) return;
      layers = l;
      fit();
      buildBase();
      buildSoftShadow();
      draw();
      motion.current.kick();
    }).catch(() => { /* leave the canvas empty; the HTML controls still work */ });
    const ro = new ResizeObserver(() => { fit(); draw(); });
    ro.observe(canvas);
    return () => { cancelled = true; ro.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, []);

  // Report arm phases to the latest listener.
  useEffect(() => {
    motion.current.arm.onState = (state, ms) => live.current.onArmState?.(state, ms);
  }, []);
  // Wake the render loop whenever playback state or progress changes.
  useEffect(() => { motion.current.kick(); }, [spinning, onRecord, progress, reduceMotion]);
  // The dial mark is static artwork: one redraw is enough.
  useEffect(() => { motion.current.redraw?.(); }, [dialDeg]);

  return (
    <div className="itt">
      <canvas ref={canvasRef} className="itt-canvas" aria-hidden="true" />
      <div className="itt-overlay">{children}</div>
    </div>
  );
}
