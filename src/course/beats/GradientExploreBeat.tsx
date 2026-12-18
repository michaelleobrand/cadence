// Beat 2 for calculus: predict, then slide a tangent along the curve and watch its
// gradient trace out the derivative underneath. The derivative stops being a rule to
// memorise and becomes something the student has drawn.
import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { Check } from 'lucide-react';
import type { GradientExploreSpec } from '../content/types';
import { evaluate, parse } from '../engine/expr';
import { derivative } from '../engine/calculus';
import { Rich, TexMath } from '../components/MathView';
import { playSfx } from '../../audio/sfx';

const W = 360;
const H_TOP = 220;
const H_BOT = 150;
const BUCKETS = 48;
const COVER = 0.75;

const fmt = (v: number) => (Math.abs(v) < 0.005 ? '0' : v.toFixed(2).replace(/\.?0+$/, '')).replace('-', '−');

function path(f: (x: number) => number, x0: number, x1: number, sx: (x: number) => number, sy: (y: number) => number, span: number): string {
  let d = '';
  let pen = false;
  for (let i = 0; i <= 400; i++) {
    const x = x0 + ((x1 - x0) * i) / 400;
    const y = f(x);
    if (!Number.isFinite(y) || Math.abs(y) > span * 20) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${sx(x).toFixed(2)},${sy(y).toFixed(2)}`;
    pen = true;
  }
  return d;
}

function Axes({ vx, h, sx, sy }: { vx: [number, number]; h: number; sx: (x: number) => number; sy: (y: number) => number }) {
  const stepX = vx[1] - vx[0] > 8 ? 2 : 1;
  const ticks: number[] = [];
  for (let x = Math.ceil(vx[0] / stepX) * stepX; x <= vx[1]; x += stepX) if (x !== 0) ticks.push(x);
  return (
    <>
      <rect className="graph-bg" x="0" y="0" width={W} height={h} />
      {ticks.map((x) => <line key={x} className="graph-grid" x1={sx(x)} x2={sx(x)} y1={0} y2={h} />)}
      <line className="graph-axis" x1={0} x2={W} y1={sy(0)} y2={sy(0)} />
      {vx[0] < 0 && vx[1] > 0 && <line className="graph-axis" x1={sx(0)} x2={sx(0)} y1={0} y2={h} />}
      {ticks.map((x) => <text key={`t${x}`} className="graph-tick" x={sx(x)} y={Math.min(h - 4, Math.max(12, sy(0) + 13))} textAnchor="middle">{String(x).replace('-', '−')}</text>)}
    </>
  );
}

export function GradientExploreBeat({ spec, onNext }: { spec: GradientExploreSpec; onNext: () => void }) {
  const [guess, setGuess] = useState<number | null>(null);
  const [locked, setLocked] = useState(false);
  const { f, fp, g } = useMemo(() => {
    const node = parse(spec.fn);
    const d = derivative(node);
    const gNode = parse(spec.derivative);
    return {
      f: (x: number) => evaluate(node, { x }),
      fp: (x: number) => evaluate(d, { x }),
      g: (x: number) => evaluate(gNode, { x }),
    };
  }, [spec.fn, spec.derivative]);
  const vx = spec.view.x;
  const vy = spec.view.y;
  const dy = spec.view.dy ?? vy;
  const [x, setX] = useState(vx[0] + (vx[1] - vx[0]) * 0.08);
  const [visited, setVisited] = useState<Set<number>>(() => new Set());
  const [done, setDone] = useState(false);
  const dragging = useRef(false);

  const sx = (v: number) => ((v - vx[0]) / (vx[1] - vx[0])) * W;
  const syTop = (v: number) => H_TOP - ((v - vy[0]) / (vy[1] - vy[0])) * H_TOP;
  const syBot = (v: number) => H_BOT - ((v - dy[0]) / (dy[1] - dy[0])) * H_BOT;
  const bucketOf = (v: number) => Math.max(0, Math.min(BUCKETS - 1, Math.floor(((v - vx[0]) / (vx[1] - vx[0])) * BUCKETS)));

  const moveTo = (nx: number) => {
    const clamped = Math.max(vx[0], Math.min(vx[1], nx));
    setX(clamped);
    const b = bucketOf(clamped);
    if (visited.has(b)) return;
    const next = new Set(visited);
    // Fill buckets skipped by a fast drag or a Page Up/Down key press, so the trace has no holes.
    const from = bucketOf(x);
    if (Math.abs(from - b) <= 6) for (let i = Math.min(from, b); i <= Math.max(from, b); i++) next.add(i);
    next.add(b);
    setVisited(next);
    if (!done && next.size >= BUCKETS * COVER) { setDone(true); playSfx('correct'); }
  };

  const fromPointer = (e: RPointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return vx[0] + ((e.clientX - rect.left) / rect.width) * (vx[1] - vx[0]);
  };

  const m = fp(x);
  const y = f(x);
  const c = y - m * x;
  const tangent = (t: number) => y + m * (t - x);
  const curve = path(f, vx[0], vx[1], sx, syTop, vy[1] - vy[0]);
  const reveal = path(g, vx[0], vx[1], sx, syBot, dy[1] - dy[0]);
  const trace = [...visited].sort((p, q) => p - q).map((b) => {
    const bx = vx[0] + ((b + 0.5) / BUCKETS) * (vx[1] - vx[0]);
    return { bx, by: fp(bx) };
  });
  const flat = Math.abs(m) < 0.06;
  const p = spec.predict;
  const pct = Math.round((visited.size / BUCKETS) * 100);

  return (
    <section className="beat-panel explore">
      <h2 className="beat-title">Predict, then test it</h2>
      <div className="predict">
        <Rich as="p" className="predict-q" text={p.prompt} />
        <div className="choices" role="radiogroup" aria-label="Your prediction">
          {p.options.map((opt, i) => (
            <label key={i} className={`choice ${guess === i ? 'is-picked' : ''} ${locked && i === p.correct ? 'is-right' : ''}`}>
              <input type="radio" name="predict" checked={guess === i} disabled={locked} onChange={() => setGuess(i)} />
              <span className="choice-letter" aria-hidden="true">{String.fromCharCode(65 + i)}</span>
              <Rich text={opt} />
            </label>
          ))}
        </div>
        {!locked ? (
          <button type="button" className="btn btn-primary" disabled={guess === null} onClick={() => { setLocked(true); playSfx(guess === p.correct ? 'correct' : 'tap'); }}>Lock in my guess</button>
        ) : (
          <div className={`predict-reveal ${guess === p.correct ? 'is-right' : 'is-off'}`} role="status">
            <p className="part-lead">{guess === p.correct ? 'Your guess was right. Now see why.' : 'Not what you guessed, which is exactly why this is worth a look.'}</p>
            {done && <Rich as="p" text={p.reveal} />}
            {!done && <p className="fine">Trace the curve below to find out.</p>}
          </div>
        )}
      </div>

      {locked && (
        <div className="lab gradient-lab">
          <Rich as="p" className="lab-task" text={spec.task} />
          <div className="gradient-graphs">
            <figure className="graph is-draggable">
              <svg
                viewBox={`0 0 ${W} ${H_TOP}`}
                role="img"
                aria-label={`The curve y = ${spec.fn}, with its tangent at x = ${fmt(x)}, gradient ${fmt(m)}.`}
                onPointerDown={(e) => { dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); moveTo(fromPointer(e)); }}
                onPointerMove={(e) => { if (dragging.current) moveTo(fromPointer(e)); }}
                onPointerUp={() => { dragging.current = false; }}
                onPointerCancel={() => { dragging.current = false; }}
              >
                <Axes vx={vx} h={H_TOP} sx={sx} sy={syTop} />
                <path className="graph-curve" d={curve} />
                <line className={`graph-tangent ${flat ? 'is-flat' : ''}`} x1={sx(vx[0])} y1={syTop(tangent(vx[0]))} x2={sx(vx[1])} y2={syTop(tangent(vx[1]))} />
                <g className="graph-point is-accent"><circle cx={sx(x)} cy={syTop(y)} r={6} /></g>
              </svg>
              <figcaption className="graph-caption"><TexMath src={`y = ${spec.fn}`} /></figcaption>
            </figure>
            <figure className="graph">
              <svg viewBox={`0 0 ${W} ${H_BOT}`} role="img" aria-label={`The gradients traced so far: ${pct} percent of the curve.`}>
                <Axes vx={vx} h={H_BOT} sx={sx} sy={syBot} />
                {done && <path className="graph-deriv" d={reveal} />}
                {trace.map((t, i) => Number.isFinite(t.by) && <circle key={i} className="graph-trace" cx={sx(t.bx)} cy={syBot(t.by)} r={2.6} />)}
                {Number.isFinite(m) && <circle className="graph-trace is-now" cx={sx(x)} cy={syBot(m)} r={4.5} />}
              </svg>
              <figcaption className="graph-caption">Gradient of the tangent at each x{done ? <>: it matches <TexMath src={`y = ${spec.derivative}`} /></> : ''}</figcaption>
            </figure>
          </div>
          <div className="gradient-readout">
            <label className="gradient-slider">
              <span className="stepper-label">Move the point</span>
              <input type="range" min={vx[0]} max={vx[1]} step={(vx[1] - vx[0]) / (BUCKETS * 2)} value={x} onChange={(e) => moveTo(Number(e.target.value))} aria-valuetext={`x = ${fmt(x)}, gradient ${fmt(m)}`} />
            </label>
            <dl className="gradient-values" aria-live="polite">
              <div><dt>x</dt><dd>{fmt(x)}</dd></div>
              <div><dt>gradient</dt><dd className={flat ? 'is-flat' : ''}>{fmt(m)}{flat ? ' (flat)' : ''}</dd></div>
              <div><dt>tangent</dt><dd><TexMath src={`y = ${fmt(m).replace('−', '-')}x ${c < 0 ? '-' : '+'} ${fmt(Math.abs(c))}`} /></dd></div>
            </dl>
            {!done && <p className="fine">Traced {pct}% of the curve.</p>}
          </div>
          {done && (
            <div className="lab-notice" role="status">
              <p className="part-lead"><Check aria-hidden="true" /> The trace is complete.</p>
              <Rich as="p" text={spec.notice} />
            </div>
          )}
        </div>
      )}
      {locked && (
        <div className="beat-actions">
          <button type="button" className={`btn ${done ? 'btn-primary' : 'btn-ghost'}`} onClick={onNext}>{done ? 'Next: the key idea' : 'Skip to the key idea'}</button>
        </div>
      )}
    </section>
  );
}
