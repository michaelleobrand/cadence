import { useEffect, useRef } from 'react';
import motionUrl from '../assets/cvp/vinyl/focus/web/motion/record-motion-texture.webp';
import labelUrl from '../assets/cvp/vinyl/focus/web/layers/replaceable-record-label.webp';
import lightingUrl from '../assets/cvp/vinyl/focus/web/layers/stationary-lighting.webp';
import spindleUrl from '../assets/cvp/vinyl/focus/web/layers/stationary-spindle.webp';
import { RIG } from '../components/IllustratedTurntable';

/** Same speed as the Focus turntable: one revolution every 5 seconds. */
const DEG_PER_MS = 72 / 1000;
/** Playing-surface radius in the rig's 1254 px canvas (measured from the record aperture). */
const DISC_R = 452;

type Layers = { motion: HTMLImageElement; label: HTMLImageElement; lighting: HTMLImageElement; spindle: HTMLImageElement };
let layersPromise: Promise<Layers> | null = null;
function loadLayers(): Promise<Layers> {
  const one = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
  layersPromise ??= Promise.all([one(motionUrl), one(labelUrl), one(lightingUrl), one(spindleUrl)])
    .then(([motion, label, lighting, spindle]) => ({ motion, label, lighting, spindle }));
  return layersPromise;
}

/** Crops a rig layer around the record centre into a square canvas, undoing the slight projection. */
function cropLayers(doc: Document, px: number, imgs: HTMLImageElement[]): HTMLCanvasElement {
  const c = doc.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d')!;
  const sx = RIG.record.x - DISC_R, sy = RIG.record.y - DISC_R * RIG.projectionY;
  for (const img of imgs) g.drawImage(img, sx, sy, DISC_R * 2, DISC_R * 2 * RIG.projectionY, 0, 0, px, px);
  return c;
}

interface Props {
  /** Current rotation in degrees, read every frame from the shared timer (paused = still). */
  angle: () => number;
  spinning: boolean;
  reduceMotion: boolean;
}

/**
 * The approved Focus record in miniature, built from the same layers: the grooves and
 * label turn, while the lighting and spindle stay fixed so highlights don't rotate.
 */
export function MiniRecord({ angle, spinning, reduceMotion }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ angle, spinning, reduceMotion });
  live.current = { angle, spinning, reduceMotion };
  const kick = useRef(() => {});

  useEffect(() => {
    const canvas = ref.current!;
    const doc = canvas.ownerDocument;
    const win = doc.defaultView ?? window;
    const ctx = canvas.getContext('2d')!;
    let layers: Layers | null = null;
    let disc: HTMLCanvasElement | null = null, fixed: HTMLCanvasElement | null = null;
    let raf = 0, cancelled = false;

    const fit = () => {
      const px = Math.max(1, Math.round(canvas.clientWidth * Math.min(2, win.devicePixelRatio || 1)));
      if (canvas.width !== px || !disc) {
        canvas.width = canvas.height = px;
        if (layers) {
          disc = cropLayers(doc, px, [layers.motion, layers.label]);
          fixed = cropLayers(doc, px, [layers.lighting, layers.spindle]);
        }
      }
    };
    const draw = () => {
      if (!disc || !fixed) return;
      const n = canvas.width, h = n / 2;
      const { reduceMotion: still } = live.current;
      const deg = still ? 0 : live.current.angle() % 360;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, n, n);
      ctx.save();
      ctx.beginPath();
      ctx.arc(h, h, h - 0.5, 0, Math.PI * 2);
      ctx.clip();
      ctx.translate(h, h);
      ctx.rotate((deg * Math.PI) / 180);
      ctx.drawImage(disc, -h, -h);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(fixed, 0, 0);
      ctx.restore();
    };
    const frame = () => {
      raf = 0;
      draw();
      if (live.current.spinning && !live.current.reduceMotion) raf = win.requestAnimationFrame(frame);
    };
    kick.current = () => { if (!raf && disc) raf = win.requestAnimationFrame(frame); };

    loadLayers().then((l) => {
      if (cancelled) return;
      layers = l;
      fit();
      draw();
      kick.current();
    }).catch(() => { /* the canvas stays empty; the timer text and controls still work */ });
    const RO = (win as Window & { ResizeObserver?: typeof ResizeObserver }).ResizeObserver ?? ResizeObserver;
    const ro = new RO(() => { fit(); draw(); });
    ro.observe(canvas);
    return () => { cancelled = true; ro.disconnect(); if (raf) win.cancelAnimationFrame(raf); };
  }, []);

  useEffect(() => { kick.current(); }, [spinning, reduceMotion]);

  return <canvas ref={ref} className="cd-mini__disc" aria-hidden="true" />;
}

export { DEG_PER_MS };
