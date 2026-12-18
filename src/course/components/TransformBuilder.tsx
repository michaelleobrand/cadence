// Building a sequence of transformations from cards worded the way VCAA words them.
// Any order that lands on the right graph is accepted, so the cards can be reordered.
import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { evaluate, parse } from '../engine/expr';
import { ratText } from '../engine/build';
import type { Step } from '../engine/transform';

function readNumber(text: string): number {
  try { return evaluate(parse(text)); } catch { return NaN; }
}

function NumberField({ value, onChange, label, disabled }: { value: number; onChange: (v: number) => void; label: string; disabled?: boolean }) {
  const [text, setText] = useState(() => (Number.isFinite(value) ? ratText(value) : ''));
  return (
    <input
      className={`tb-num ${Number.isFinite(readNumber(text)) ? '' : 'is-invalid'}`}
      aria-label={label}
      value={text}
      disabled={disabled}
      inputMode="text"
      spellCheck={false}
      autoComplete="off"
      onChange={(e) => { setText(e.target.value); onChange(readNumber(e.target.value)); }}
    />
  );
}

function Select<T extends string>({ value, options, onChange, label, disabled }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string; disabled?: boolean }) {
  return (
    <select className="tb-select" aria-label={label} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

const AXES = [{ value: 'x-axis' as const, label: 'x-axis' }, { value: 'y-axis' as const, label: 'y-axis' }];

function StepCard({ step, index, count, onChange, onMove, onRemove, disabled }: { step: Step; index: number; count: number; onChange: (s: Step) => void; onMove: (d: -1 | 1) => void; onRemove: () => void; disabled?: boolean }) {
  const n = index + 1;
  let body;
  if (step.kind === 'dilate') {
    body = (
      <>A dilation by a factor of <NumberField label={`Step ${n} dilation factor`} value={step.factor} onChange={(factor) => onChange({ ...step, factor })} disabled={disabled} /> from the <Select label={`Step ${n} dilation axis`} value={step.from} options={AXES} onChange={(from) => onChange({ ...step, from })} disabled={disabled} /></>
    );
  } else if (step.kind === 'reflect') {
    body = <>A reflection in the <Select label={`Step ${n} reflection axis`} value={step.in} options={AXES} onChange={(axis) => onChange({ kind: 'reflect', in: axis })} disabled={disabled} /></>;
  } else {
    const dir = step.by < 0 ? 'negative' : 'positive';
    const size = Math.abs(step.by);
    body = (
      <>A translation of <NumberField label={`Step ${n} translation distance`} value={size} onChange={(v) => onChange({ ...step, by: (dir === 'negative' ? -1 : 1) * Math.abs(v) })} disabled={disabled} /> units in the <Select label={`Step ${n} direction`} value={dir} options={[{ value: 'positive', label: 'positive' }, { value: 'negative', label: 'negative' }]} onChange={(d) => onChange({ ...step, by: (d === 'negative' ? -1 : 1) * Math.abs(step.by || 1) })} disabled={disabled} /> direction of the <Select label={`Step ${n} translation axis`} value={step.axis} options={[{ value: 'x', label: 'x' }, { value: 'y', label: 'y' }]} onChange={(axis) => onChange({ ...step, axis })} disabled={disabled} />-axis</>
    );
  }
  return (
    <li className={`tb-card is-${step.kind}`}>
      <span className="tb-index" aria-hidden="true">{n}</span>
      <div className="tb-body">{body}</div>
      {!disabled && (
        <div className="tb-actions">
          <button type="button" className="icon-btn tb-icon" aria-label={`Move step ${n} up`} disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp aria-hidden="true" /></button>
          <button type="button" className="icon-btn tb-icon" aria-label={`Move step ${n} down`} disabled={index === count - 1} onClick={() => onMove(1)}><ArrowDown aria-hidden="true" /></button>
          <button type="button" className="icon-btn tb-icon" aria-label={`Remove step ${n}`} onClick={onRemove} data-sfx="close"><X aria-hidden="true" /></button>
        </div>
      )}
    </li>
  );
}

export function TransformBuilder({ steps, onChange, disabled }: { steps: Step[]; onChange: (s: Step[]) => void; disabled?: boolean }) {
  // Keys keep each card's half-typed text stable while cards move.
  const [keys, setKeys] = useState<number[]>(() => steps.map((_, i) => i));
  const [nextKey, setNextKey] = useState(steps.length);
  const add = (st: Step) => { onChange([...steps, st]); setKeys([...keys, nextKey]); setNextKey(nextKey + 1); };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    const s = [...steps]; [s[i], s[j]] = [s[j], s[i]];
    const k = [...keys]; [k[i], k[j]] = [k[j], k[i]];
    onChange(s); setKeys(k);
  };
  const remove = (i: number) => { onChange(steps.filter((_, j) => j !== i)); setKeys(keys.filter((_, j) => j !== i)); };
  return (
    <div className="tb">
      {steps.length === 0 ? <p className="tb-empty muted">No steps yet. Add them in the order you would apply them.</p> : (
        <ol className="tb-list">
          {steps.map((st, i) => <StepCard key={keys[i] ?? i} step={st} index={i} count={steps.length} disabled={disabled} onChange={(ns) => onChange(steps.map((x, j) => (j === i ? ns : x)))} onMove={(d) => move(i, d)} onRemove={() => remove(i)} />)}
        </ol>
      )}
      {!disabled && (
        <div className="tb-add" role="group" aria-label="Add a step">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => add({ kind: 'dilate', from: 'y-axis', factor: 2 })}><Plus aria-hidden="true" /> Dilation</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => add({ kind: 'reflect', in: 'x-axis' })}><Plus aria-hidden="true" /> Reflection</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => add({ kind: 'translate', axis: 'x', by: 1 })}><Plus aria-hidden="true" /> Translation</button>
        </div>
      )}
    </div>
  );
}
