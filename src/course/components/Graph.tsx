// A live graph. Draws a family under any transformation, an optional dashed target,
// asymptotes and points, and reports drags so a student can move the curve by hand.
import { useId, useRef, type PointerEvent as RPointerEvent } from 'react';
import { FAMILIES, type FamilyId } from '../engine/build';
import { type Affine, IDENTITY, imageFn } from '../engine/transform';

const W = 360;
const H = 270;

export interface GraphPoint { at: [number, number]; label?: string; tone?: 'ink' | 'accent' }

export interface GraphProps {
  family: FamilyId;
  map?: Affine;
  ghost?: Affine | null;
  showParent?: boolean;
  points?: GraphPoint[];
  view?: { x: [number, number]; y: [number, number] };
  onDrag?: (d: { dx: number; dy: number; phase: 'start' | 'move' | 'end' }) => void;
  label: string;
  matched?: boolean;
  className?: string;
}

function pathFor(family: FamilyId, m: Affine, x0: number, x1: number, y0: number, y1: number, sx: (x: number) => number, sy: (y: number) => number): string {
  const f = imageFn(family, m);
  const n = 480;
  const xs: number[] = [];
  for (let i = 0; i <= n; i++) xs.push(x0 + ((x1 - x0) * i) / n);
  // Make sure endpoints of half-lines (like √x) are drawn exactly.
  if (m.q > x0 && m.q < x1) xs.push(m.q, m.q + 1e-9, m.q - 1e-9);
  xs.sort((a, b) => a - b);
  const span = y1 - y0;
  let d = '';
  let pen = false;
  let prev: number | null = null;
  for (const x of xs) {
    const y = f(x);
    if (!Number.isFinite(y) || Math.abs(y) > span * 20) { pen = false; prev = null; continue; }
    if (prev !== null && Math.abs(y - prev) > span * 2.5) pen = false; // across an asymptote
    const yy = Math.max(y0 - span * 2, Math.min(y1 + span * 2, y));
    d += `${pen ? 'L' : 'M'}${sx(x).toFixed(2)},${sy(yy).toFixed(2)}`;
    pen = true;
    prev = y;
  }
  return d;
}

export function Graph({ family, map = IDENTITY, ghost, showParent, points = [], view, onDrag, label, matched, className = '' }: GraphProps) {
  const clip = useId();
  const vx = view?.x ?? [-8, 8];
  const vy = view?.y ?? [-6, 6];
  const sx = (x: number) => ((x - vx[0]) / (vx[1] - vx[0])) * W;
  const sy = (y: number) => H - ((y - vy[0]) / (vy[1] - vy[0])) * H;
  const unitX = W / (vx[1] - vx[0]);
  const unitY = H / (vy[1] - vy[0]);
  const drag = useRef<{ x: number; y: number; scale: number } | null>(null);

  const gridX: number[] = [];
  for (let x = Math.ceil(vx[0]); x <= vx[1]; x++) gridX.push(x);
  const gridY: number[] = [];
  for (let y = Math.ceil(vy[0]); y <= vy[1]; y++) gridY.push(y);

  const asym = FAMILIES[family].asymptotes;
  const curve = pathFor(family, map, vx[0], vx[1], vy[0], vy[1], sx, sy);
  const ghostPath = ghost ? pathFor(family, ghost, vx[0], vx[1], vy[0], vy[1], sx, sy) : '';
  const parentPath = showParent ? pathFor(family, IDENTITY, vx[0], vx[1], vy[0], vy[1], sx, sy) : '';

  const onDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (!onDrag) return;
    const rect = e.currentTarget.getBoundingClientRect();
    drag.current = { x: e.clientX, y: e.clientY, scale: rect.width / W };
    e.currentTarget.setPointerCapture(e.pointerId);
    onDrag({ dx: 0, dy: 0, phase: 'start' });
  };
  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (!onDrag || !drag.current) return;
    const { x, y, scale } = drag.current;
    onDrag({ dx: (e.clientX - x) / scale / unitX, dy: -(e.clientY - y) / scale / unitY, phase: 'move' });
  };
  const onUp = (e: RPointerEvent<SVGSVGElement>) => {
    if (!onDrag || !drag.current) return;
    const { x, y, scale } = drag.current;
    drag.current = null;
    onDrag({ dx: (e.clientX - x) / scale / unitX, dy: -(e.clientY - y) / scale / unitY, phase: 'end' });
  };

  return (
    <figure className={`graph ${onDrag ? 'is-draggable' : ''} ${matched ? 'is-matched' : ''} ${className}`}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={label}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <defs>
          <clipPath id={clip}><rect x="0" y="0" width={W} height={H} rx="10" /></clipPath>
        </defs>
        <g clipPath={`url(#${clip})`}>
          <rect className="graph-bg" x="0" y="0" width={W} height={H} />
          {gridX.map((x) => <line key={`gx${x}`} className="graph-grid" x1={sx(x)} x2={sx(x)} y1={0} y2={H} />)}
          {gridY.map((y) => <line key={`gy${y}`} className="graph-grid" x1={0} x2={W} y1={sy(y)} y2={sy(y)} />)}
          <line className="graph-axis" x1={0} x2={W} y1={sy(0)} y2={sy(0)} />
          <line className="graph-axis" x1={sx(0)} x2={sx(0)} y1={0} y2={H} />
          {gridX.filter((x) => x !== 0 && x % 2 === 0 && x > vx[0] + 0.5 && x < vx[1] - 0.5).map((x) => <text key={`tx${x}`} className="graph-tick" x={sx(x)} y={Math.min(H - 4, sy(0) + 13)} textAnchor="middle">{String(x).replace('-', '−')}</text>)}
          {gridY.filter((y) => y !== 0 && y % 2 === 0 && y > vy[0] + 0.5 && y < vy[1] - 0.5).map((y) => <text key={`ty${y}`} className="graph-tick" x={Math.max(10, sx(0) - 6)} y={sy(y) + 4} textAnchor="end">{String(y).replace('-', '−')}</text>)}
          {parentPath && <path className="graph-parent" d={parentPath} />}
          {ghost && asym && (
            <g className="graph-asym is-ghost">
              <line x1={sx(ghost.q)} x2={sx(ghost.q)} y1={0} y2={H} />
              <line x1={0} x2={W} y1={sy(ghost.s)} y2={sy(ghost.s)} />
            </g>
          )}
          {ghostPath && <path className="graph-ghost" d={ghostPath} />}
          {asym && (
            <g className="graph-asym">
              <line x1={sx(map.q)} x2={sx(map.q)} y1={0} y2={H} />
              <line x1={0} x2={W} y1={sy(map.s)} y2={sy(map.s)} />
            </g>
          )}
          <path className="graph-curve" d={curve} />
          {points.map((p, i) => (
            <g key={i} className={`graph-point ${p.tone === 'accent' ? 'is-accent' : ''}`}>
              <circle cx={sx(p.at[0])} cy={sy(p.at[1])} r={4.5} />
              {p.label && <text x={sx(p.at[0]) + 7} y={sy(p.at[1]) - 7}>{p.label}</text>}
            </g>
          ))}
        </g>
      </svg>
    </figure>
  );
}
