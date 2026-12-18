import { createPortal } from 'react-dom';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type KeyboardEvent, type HTMLAttributes, type CSSProperties } from 'react';
import { X } from 'lucide-react';
import type { Presence } from '../state/types';
import { art, type ArtName } from '../assets/cvpArt';

export function Card({ className = '', children, as: Tag = 'section', ...rest }: { className?: string; children: ReactNode; as?: 'section' | 'div' | 'article' } & HTMLAttributes<HTMLElement>) {
  return <Tag className={`card ${className}`} {...rest}>{children}</Tag>;
}

export function CardTitle({ icon, children, aside, level = 2 }: { icon?: ReactNode; children: ReactNode; aside?: ReactNode; level?: 2 | 3 }) {
  const H = level === 2 ? 'h2' : 'h3';
  return (
    <div className="card-title">
      {icon && <span className="card-title-icon" aria-hidden="true">{icon}</span>}
      <H>{children}</H>
      {aside && <div className="card-title-aside">{aside}</div>}
    </div>
  );
}

export function ProgressBar({ value, label, className = '' }: { value: number; label: string; className?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={`progress ${className}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)}>
      <div className="progress-fill" style={{ width: `${v}%` }} />
    </div>
  );
}

export function PresenceDot({ presence }: { presence: Presence }) {
  const label = { online: 'Online', studying: 'Studying', break: 'On a break', offline: 'Offline' }[presence];
  // A real status change (never the first paint) gets one calm ring, then settles.
  const first = useRef(presence);
  const changed = first.current !== presence;
  return <span key={changed ? presence : 'initial'} className={`presence presence-${presence}${changed ? ' presence-changed' : ''}`} role="img" aria-label={label} title={label} />;
}

export function Avatar({ name, src, srcSet, size = 'md' }: { name: string; src?: string; srcSet?: string; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span className={`avatar avatar-${size}`} aria-hidden="true">
      {src ? <img src={src} srcSet={srcSet} sizes="4rem" alt="" loading="lazy" decoding="async" /> : <span className="avatar-initial">{name.slice(0, 1)}</span>}
    </span>
  );
}

/**
 * A sliding "thumb" behind the active option of a pill control. It is measured from the
 * active element, so it fits any label, and it only animates after the first measure so
 * nothing slides in from the edge when a page opens.
 */
function useThumb(items: React.MutableRefObject<(HTMLElement | null)[]>, active: number) {
  const [box, setBox] = useState<{ x: number; w: number; ready: boolean } | null>(null);
  useLayoutEffect(() => {
    const el = items.current[active];
    if (!el) { setBox(null); return; }
    const update = () => setBox((b) => ({ x: el.offsetLeft, w: el.offsetWidth, ready: b !== null }));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (el.parentElement) ro.observe(el.parentElement);
    return () => ro.disconnect();
  }, [active, items]);
  return box && box.w > 0
    ? <span className={`pill-thumb${box.ready ? ' is-ready' : ''}`} aria-hidden="true" style={{ width: box.w, transform: `translateX(${box.x}px)` }} />
    : null;
}

/** Pill tabs. Arrow keys move between tabs (roving tabindex). */
export function Tabs<T extends string>({ tabs, value, onChange, label, className = '' }: { tabs: { id: T; label: string }[]; value: T; onChange: (v: T) => void; label: string; className?: string }) {
  const refs = useRef<(HTMLElement | null)[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const active = tabs.findIndex((t) => t.id === value);
  const thumb = useThumb(refs, active);
  // On a narrow screen the row scrolls: keep the chosen tab in view.
  useEffect(() => {
    const list = listRef.current; const el = refs.current[active];
    if (!list || !el || list.scrollWidth <= list.clientWidth + 1) return;
    const calm = document.documentElement.classList.contains('reduce-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    list.scrollTo({ left: el.offsetLeft - (list.clientWidth - el.offsetWidth) / 2, behavior: calm ? 'auto' : 'smooth' });
  }, [active]);
  const onKey = (e: KeyboardEvent, i: number) => {
    let n = -1;
    if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
    if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
    if (n >= 0) { e.preventDefault(); onChange(tabs[n].id); refs.current[n]?.focus(); }
  };
  return (
    <div ref={listRef} className={`tabs ${className}`} role="tablist" aria-label={label}>
      {thumb}
      {tabs.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => { refs.current[i] = el; }}
          role="tab"
          type="button"
          aria-selected={value === t.id}
          tabIndex={value === t.id ? 0 : -1}
          className={`tab ${value === t.id ? 'is-active' : ''}`}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => onKey(e, i)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Segmented single choice, exposed as a radio group. */
export function Segmented<T extends string | number>({ options, value, onChange, label, className = '' }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label: string; className?: string }) {
  const name = useId();
  const refs = useRef<(HTMLElement | null)[]>([]);
  const thumb = useThumb(refs, options.findIndex((o) => o.value === value));
  return (
    <div className={`segmented ${className}`} role="radiogroup" aria-label={label}>
      {thumb}
      {options.map((o, i) => (
        <label key={String(o.value)} ref={(el) => { refs.current[i] = el; }} className={`segment ${o.value === value ? 'is-active' : ''}`}>
          <input type="radio" name={name} checked={o.value === value} onChange={() => onChange(o.value)} />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`toggle ${checked ? 'is-on' : ''}`} onClick={() => onChange(!checked)}>
      <span className="toggle-knob" />
    </button>
  );
}

/** A pen-drawn tick. It draws itself only when ticked by the student, not on page load. */
function HandTick({ animate }: { animate: boolean }) {
  return (
    <svg className={`hand-tick${animate ? ' is-drawing' : ''}`} viewBox="0 0 24 24" width="0.95em" height="0.95em">
      <path d="M4.2 12.9c1.6 1.2 3 2.7 4.3 4.6.3.4.8.4 1-.1 2.3-4.9 5.5-8.6 10.3-11.6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" pathLength={1} />
    </svg>
  );
}

export function CheckBox({ checked, onChange, label, shape = 'square', hideLabel }: { checked: boolean; onChange: () => void; label: ReactNode; shape?: 'square' | 'round'; hideLabel?: boolean }) {
  // Animate only boxes the person has ticked here, not ones that load already ticked.
  const [touched, setTouched] = useState(false);
  return (
    <label className={`check check-${shape}${checked ? ' is-checked' : ''}${touched ? ' is-touched' : ''}`}>
      <input type="checkbox" checked={checked} onChange={() => { setTouched(true); onChange(); }} />
      <span className="check-box" aria-hidden="true">{checked && <HandTick animate={touched} />}</span>
      <span className={hideLabel ? 'sr-only' : 'check-label'}>{label}</span>
    </label>
  );
}

export function Modal({ open, title, onClose, children, footer, wide }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const focusables = () => Array.from(el?.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])') ?? []).filter((n) => !n.hasAttribute('disabled'));
    const f0 = focusables();
    (el?.querySelector<HTMLElement>('[autofocus], input:not([type=radio]):not([type=checkbox]), select') ?? f0[1] ?? f0[0])?.focus();
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); closeRef.current(); }
      if (e.key === 'Tab') {
        const f = focusables();
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, [open]);
  if (!open) return null;
  // Rendered at the shell's root so no card or scrolling column can clip it or paint over it.
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} className={`modal paper ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label="Close dialog"><X size="1.1rem" /></button>
        <h2 id={titleId} className="modal-title">{title}</h2>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>,
    document.querySelector('.shell') ?? document.body,
  );
}

export function DemoBadge({ children = 'Demo' }: { children?: ReactNode }) {
  return <span className="demo-badge">{children}</span>;
}

/** Small stacked-coin glyph used for demo prices. */
export function CoinStack({ className = 'coin' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      {[17, 12.5, 8].map((y, i) => (
        <g key={y}>
          <path d={`M4 ${y} v2.6 c0 1.5 3.6 2.6 8 2.6 s8 -1.1 8 -2.6 V${y}`} fill="#c8913f" stroke="#7a5420" strokeWidth="1" />
          <ellipse cx="12" cy={y} rx="8" ry="2.6" fill={i === 2 ? '#f0c56c' : '#e2b155'} stroke="#7a5420" strokeWidth="1" />
        </g>
      ))}
    </svg>
  );
}

/** Supplied production artwork, served at its intrinsic aspect ratio with a 1x/2x srcset. */
export function ArtImg({ name, sizes, className, alt = '', eager, style }: { name: ArtName; sizes: string; className?: string; alt?: string; eager?: boolean; style?: CSSProperties }) {
  const a = art[name];
  return (
    <img src={a.src} srcSet={a.srcSet} sizes={sizes} width={a.width} height={a.height} alt={alt}
      aria-hidden={alt ? undefined : true} className={className} style={style}
      loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} />
  );
}
