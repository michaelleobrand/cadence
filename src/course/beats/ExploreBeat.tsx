// Beat 2: predict, then test the prediction by dragging a live graph onto a target.
// The gap between the guess and the result is what makes the idea stick.
import { useEffect, useRef, useState } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import type { ExploreSpec } from '../content/types';
import { type Affine, compose, sameImage } from '../engine/transform';
import { FAMILIES } from '../engine/build';
import { Graph } from '../components/Graph';
import { Rich, TexMath } from '../components/MathView';
import { expandedImage } from '../content/transformations';
import { imageOf, ruleText } from '../content/gen';
import { playSfx } from '../../audio/sfx';

const FACTORS = [1 / 4, 1 / 3, 1 / 2, 1, 2, 3, 4];
const fmt = (v: number) => (v === 0.25 ? '1/4' : Math.abs(v - 1 / 3) < 1e-9 ? '1/3' : v === 0.5 ? '1/2' : String(v));

function Stepper({ label, value, onChange, min, max, step = 1, display }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; display?: string }) {
  return (
    <div className="stepper">
      <span className="stepper-label">{label}</span>
      <button type="button" className="icon-btn" aria-label={`Decrease ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, +(value - step).toFixed(4)))} data-sfx="tap"><Minus aria-hidden="true" /></button>
      <output className="stepper-value" aria-live="polite">{display ?? String(value).replace('-', '−')}</output>
      <button type="button" className="icon-btn" aria-label={`Increase ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, +(value + step).toFixed(4)))} data-sfx="tap"><Plus aria-hidden="true" /></button>
    </div>
  );
}

function FactorStepper({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const i = FACTORS.findIndex((f) => Math.abs(f - value) < 1e-9);
  return (
    <div className="stepper">
      <span className="stepper-label">{label}</span>
      <button type="button" className="icon-btn" aria-label={`Smaller ${label}`} disabled={i <= 0} onClick={() => onChange(FACTORS[i - 1])} data-sfx="tap"><Minus aria-hidden="true" /></button>
      <output className="stepper-value"><TexMath src={fmt(value)} /></output>
      <button type="button" className="icon-btn" aria-label={`Bigger ${label}`} disabled={i >= FACTORS.length - 1} onClick={() => onChange(FACTORS[i + 1])} data-sfx="tap"><Plus aria-hidden="true" /></button>
    </div>
  );
}

export function ExploreBeat({ spec, onNext }: { spec: ExploreSpec; onNext: () => void }) {
  const [guess, setGuess] = useState<number | null>(null);
  const [locked, setLocked] = useState(false);
  // Free controls
  const [h, setH] = useState(0);
  const [k, setK] = useState(0);
  const [a, setA] = useState(1);
  const [b, setB] = useState(1);
  const [flipX, setFlipX] = useState(false);
  const [flipY, setFlipY] = useState(false);
  // Labs
  const [shift, setShift] = useState(spec.lab === 'order' ? 3 : 0);
  const [inner, setInner] = useState(spec.lab === 'factor' ? 3 : 1);
  const dragStart = useRef<{ h: number; k: number } | null>(null);
  const [matchedOnce, setMatchedOnce] = useState(false);

  let map: Affine;
  let ghost: Affine | null = spec.target;
  let ruleNode;
  if (spec.lab === 'order') {
    // Student's order: translate first by `shift`, then dilate by 2 from the y-axis.
    map = compose([{ kind: 'translate', axis: 'x', by: shift }, { kind: 'dilate', from: 'y-axis', factor: 2 }]);
    ruleNode = imageOf(spec.family, map);
  } else if (spec.lab === 'factor') {
    map = { p: 1 / inner, q: shift / inner, r: 1, s: 0 };
    ruleNode = expandedImage(spec.family, map);
  } else {
    map = { p: (flipY ? -1 : 1) * b, q: h, r: (flipX ? -1 : 1) * a, s: k };
    ruleNode = imageOf(spec.family, map);
  }
  const matched = locked && sameImage(spec.family, map, spec.target);
  useEffect(() => {
    if (matched && !matchedOnce) {
      setMatchedOnce(true);
      playSfx('correct');
    }
  }, [matched, matchedOnce]);
  if (!locked) ghost = null;

  const canDrag = spec.controls.includes('h') && spec.controls.includes('k');
  const onDrag = canDrag && locked ? ({ dx, dy, phase }: { dx: number; dy: number; phase: 'start' | 'move' | 'end' }) => {
    if (phase === 'start') { dragStart.current = { h, k }; return; }
    const st = dragStart.current ?? { h, k };
    const nh = Math.max(-6, Math.min(6, Math.round(st.h + dx)));
    const nk = Math.max(-5, Math.min(5, Math.round(st.k + dy)));
    if (nh !== h) setH(nh);
    if (nk !== k) setK(nk);
    if (phase === 'end') dragStart.current = null;
  } : undefined;

  const p = spec.predict;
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
            <p className="part-lead">{guess === p.correct ? 'Your guess was right.' : 'Not what you guessed, which is exactly why this is worth a look.'}</p>
            <Rich as="p" text={p.reveal} />
          </div>
        )}
      </div>

      {locked && (
        <div className="lab">
          <p className="lab-task">
            {spec.lab === 'order' && 'The dashed graph is "dilate by 2 from the y-axis, then 3 right". Yours translates first, then dilates. How far should yours translate to land on the dashed graph?'}
            {spec.lab === 'factor' && 'Keep 3 in front of x. Change c in y = (3x − c)² to put the turning point at x = 2, on the dashed graph.'}
            {!spec.lab && (canDrag ? 'Drag the graph onto the dashed one. Watch the rule as you go.' : 'Use the controls to land your graph on the dashed one. Watch the rule as you go.')}
          </p>
          <div className="lab-grid">
            <Graph family={spec.family} map={map} ghost={ghost} showParent onDrag={onDrag} matched={matched} label={`Your graph: ${ruleText(ruleNode)}. Target shown dashed.`} view={spec.family === 'sqrt' ? { x: [-8, 8], y: [-5, 7] } : undefined} />
            <div className="lab-controls">
              <p className="lab-rule"><TexMath src={ruleText(ruleNode)} /></p>
              {spec.lab === 'order' && <Stepper label="Translate first by" value={shift} onChange={setShift} min={-6} max={6} step={0.5} display={`${String(shift).replace('-', '−')} units`} />}
              {spec.lab === 'factor' && (
                <>
                  <Stepper label="Number in front of x" value={inner} onChange={setInner} min={1} max={4} />
                  <Stepper label="c" value={shift} onChange={setShift} min={-9} max={9} />
                  <p className="fine">Turning point at <TexMath src={`x = ${+(shift / inner).toFixed(3)}`} /></p>
                </>
              )}
              {!spec.lab && spec.controls.includes('h') && <Stepper label="Right" value={h} onChange={setH} min={-6} max={6} />}
              {!spec.lab && spec.controls.includes('k') && <Stepper label="Up" value={k} onChange={setK} min={-5} max={5} />}
              {!spec.lab && spec.controls.includes('a') && <FactorStepper label="Factor from the x-axis" value={a} onChange={setA} />}
              {!spec.lab && spec.controls.includes('b') && <FactorStepper label="Factor from the y-axis" value={b} onChange={setB} />}
              {!spec.lab && spec.controls.includes('flipX') && <label className="lab-toggle"><input type="checkbox" checked={flipX} onChange={(e) => setFlipX(e.target.checked)} /> Reflect in the x-axis</label>}
              {!spec.lab && spec.controls.includes('flipY') && <label className="lab-toggle"><input type="checkbox" checked={flipY} onChange={(e) => setFlipY(e.target.checked)} /> Reflect in the y-axis</label>}
              {FAMILIES[spec.family].asymptotes && <p className="fine">Dashed lines are asymptotes.</p>}
            </div>
          </div>
          {matchedOnce && (
            <div className="lab-notice" role="status">
              <p className="part-lead"><Check aria-hidden="true" /> {matched ? 'Landed it.' : 'You landed it a moment ago.'}</p>
              <Rich as="p" text={spec.notice} />
            </div>
          )}
        </div>
      )}
      {locked && (
        <div className="beat-actions">
          <button type="button" className={`btn ${matchedOnce ? 'btn-primary' : 'btn-ghost'}`} onClick={onNext}>{matchedOnce ? 'Next: the key idea' : 'Skip to the key idea'}</button>
        </div>
      )}
    </section>
  );
}
