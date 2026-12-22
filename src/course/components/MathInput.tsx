// Typing maths. A plain text box (students can type 2sqrt(x-3)+1 or paste √), a live
// preview of how Cadence reads it, and a few keys for the symbols phones hide.
import { useRef, type ReactNode } from 'react';
import { InputPreview } from './MathView';

export type InputKind = 'rule' | 'expr' | 'point' | 'range' | 'number';

const KEYS: Record<InputKind, { label: string; insert: string; back?: number; aria: string }[]> = {
  rule: [
    { label: '√', insert: 'sqrt()', back: 1, aria: 'square root' },
    { label: 'x²', insert: '^2', aria: 'squared' },
    { label: 'xⁿ', insert: '^', aria: 'power' },
    { label: '( )', insert: '()', back: 1, aria: 'brackets' },
    { label: '⁄', insert: '/', aria: 'divide' },
    { label: '−', insert: '-', aria: 'minus' },
  ],
  expr: [
    { label: '( )', insert: '()', back: 1, aria: 'brackets' },
    { label: '⁄', insert: '/', aria: 'divide' },
    { label: '−', insert: '-', aria: 'minus' },
  ],
  point: [
    { label: '( , )', insert: '(, )', back: 3, aria: 'point brackets' },
    { label: '−', insert: '-', aria: 'minus' },
    { label: '⁄', insert: '/', aria: 'divide' },
  ],
  range: [
    { label: '[', insert: '[', aria: 'square bracket open' },
    { label: ']', insert: ']', aria: 'square bracket close' },
    { label: '(', insert: '(', aria: 'round bracket open' },
    { label: ')', insert: ')', aria: 'round bracket close' },
    { label: '∞', insert: '∞', aria: 'infinity' },
    { label: '∪', insert: ' ∪ ', aria: 'union, to join two intervals' },
    { label: 'ℝ', insert: 'R', aria: 'all real numbers' },
    { label: 'ℝ \\ { }', insert: 'R \\ {}', back: 1, aria: 'real numbers except' },
  ],
  number: [
    { label: '−', insert: '-', aria: 'minus' },
    { label: '⁄', insert: '/', aria: 'divide' },
  ],
};

const PLACEHOLDER: Record<InputKind, string> = {
  rule: 'e.g. (x - 3)^2 + 1',
  expr: 'e.g. 2x + 3',
  point: 'e.g. (3, -2)',
  range: 'e.g. [2, ∞)',
  number: 'e.g. 4',
};

export function MathInput({
  value, onChange, onEnter, label, kind, prefix, disabled, autoFocus, extraKeys = [], showKeys = true, previewLhs, placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  onEnter?: () => void;
  label: string;
  kind: InputKind;
  prefix?: ReactNode;
  disabled?: boolean;
  autoFocus?: boolean;
  extraKeys?: { label: string; insert: string; back?: number; aria: string }[];
  showKeys?: boolean;
  /** What the preview shows before "=" in a rule, like f'(x). Defaults to y. */
  previewLhs?: string;
  placeholder?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const insert = (text: string, back = 0) => {
    const el = ref.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = value.slice(0, start) + text + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = start + text.length - back;
      el.setSelectionRange(pos, pos);
    });
  };
  const keys = [...KEYS[kind], ...extraKeys];
  return (
    <div className={`math-input kind-${kind}`}>
      <div className="math-input-row">
        {prefix && <span className="math-input-prefix" aria-hidden="true">{prefix}</span>}
        <input
          ref={ref}
          className="math-input-field"
          aria-label={label}
          value={value}
          disabled={disabled}
          autoFocus={autoFocus}
          placeholder={placeholder ?? PLACEHOLDER[kind]}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          inputMode="text"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && onEnter) { e.preventDefault(); onEnter(); } }}
        />
      </div>
      {(kind === 'rule' || kind === 'expr') && <div className="math-input-preview" aria-live="off"><InputPreview value={value} kind={kind === 'rule' ? 'rule' : 'display'} lhs={previewLhs} /></div>}
      {showKeys && !disabled && (
        <div className="math-keys" role="group" aria-label="Maths keys">
          {keys.map((k) => (
            <button key={k.label} type="button" className="math-key" aria-label={`Insert ${k.aria}`} data-sfx="tap" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(k.insert, k.back)}>{k.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
