import { useEffect, useRef, type ReactNode } from 'react';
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
 * Arm angle when no session is playing: the approved reference pose (0°). With the
 * record also at 0° this shows the master illustration exactly, using the
 * reference-pose disc texture.
 */
const REST_DEG = 0;
/** One revolution every 5 seconds: calm enough to study beside. */
const RECORD_DEG_PER_SEC = 72;

const rad = (d: number) => (d * Math.PI) / 180;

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
  children?: ReactNode;
}

/**
 * The supplied illustrated turntable, composited on a canvas exactly as Integration.md
 * describes. Timer text and controls stay as live HTML laid over it (children).
 */
export function IllustratedTurntable({ spinning, onRecord, progress, reduceMotion, children }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const target = onRecord ? armAngleFor(progress) : REST_DEG;
  const live = useRef({ spinning, target, reduceMotion, paused: onRecord && !spinning });
  live.current = { spinning, target, reduceMotion, paused: onRecord && !spinning };
  const motion = useRef({ record: 0, arm: live.current.target, kick: () => {} });

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const group = document.createElement('canvas');
    const gctx = group.getContext('2d')!;
    const base = document.createElement('canvas');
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
      const atReference = m.record === 0 && m.arm === 0;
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
      ctx.translate(RIG.pivot.x, RIG.pivot.y);
      ctx.rotate(rad(m.arm));
      ctx.translate(-RIG.pivot.x, -RIG.pivot.y);
      ctx.drawImage(L.armShadow, 0, 0);
      ctx.drawImage(L.arm, 0, 0);
      // Slot 8: restore the master's interior alpha once.
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.globalCompositeOperation = 'destination-in';
      ctx.drawImage(L.interior, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
    };
    const frame = (t: number) => {
      raf = 0;
      const { spinning: spin, target, reduceMotion: still } = live.current;
      const m = motion.current;
      const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
      last = t;
      const idle = !live.current.paused && !spin;
      if (spin && !still) m.record = (m.record + RECORD_DEG_PER_SEC * dt) % 360 || 1e-3;
      // Back to idle: finish the current revolution, then settle on the reference pose.
      else if (idle && m.record !== 0) {
        const next = m.record + RECORD_DEG_PER_SEC * 1.5 * dt;
        m.record = still || next >= 360 ? 0 : next;
      }
      // Paused (on the record but not spinning): the arm stays exactly where it is.
      const frozen = live.current.paused;
      const gap = target - m.arm;
      if (!frozen) m.arm = still || Math.abs(gap) < 0.01 ? target : m.arm + gap * Math.min(1, dt * 4);
      draw();
      if ((spin && !still) || (!frozen && m.arm !== target) || (!live.current.paused && !spin && m.record !== 0)) raf = requestAnimationFrame(frame);
      else last = 0;
    };
    motion.current.kick = () => { if (!raf && layers) raf = requestAnimationFrame(frame); };

    loadLayers().then((l) => {
      if (cancelled) return;
      layers = l;
      fit();
      buildBase();
      draw();
      motion.current.kick();
    }).catch(() => { /* leave the canvas empty; the HTML controls still work */ });
    const ro = new ResizeObserver(() => { fit(); draw(); });
    ro.observe(canvas);
    return () => { cancelled = true; ro.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, []);

  // Wake the render loop whenever playback state or progress changes.
  useEffect(() => { motion.current.kick(); }, [spinning, onRecord, progress, reduceMotion]);

  return (
    <div className="itt">
      <canvas ref={canvasRef} className="itt-canvas" aria-hidden="true" />
      <div className="itt-overlay">{children}</div>
    </div>
  );
}
