import { useEffect, useId, useRef } from 'react';
import type { VinylRecord } from '../state/types';
import { ArtImg } from './ui';
import { playMechanical } from '../audio/mechanical';

/**
 * Inspecting a record from the collection: the sleeve rises from its place in the crate,
 * the record eases half out so its label shows, and on close everything returns to
 * where it came from. Uses the Web Animations API (FLIP from the crate item's box).
 */
export function RecordInspector({ record, from, reduceMotion, onClose }: {
  record: VinylRecord;
  /** The crate item that was opened, to grow from and return to. */
  from: HTMLElement | null;
  reduceMotion: boolean;
  onClose: () => void;
}) {
  const titleId = useId();
  const card = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const flipFrom = () => {
    const el = card.current, src = from?.getBoundingClientRect();
    if (!el || !src) return null;
    const dst = el.getBoundingClientRect();
    const s = src.width / dst.width;
    return `translate(${src.left + src.width / 2 - (dst.left + dst.width / 2)}px, ${src.top + src.height / 2 - (dst.top + dst.height / 2)}px) scale(${s})`;
  };

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    card.current?.querySelector<HTMLElement>('button')?.focus();
    const t = flipFrom();
    if (t && !reduceMotion) {
      card.current!.animate([{ transform: t, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
      playMechanical('slide');
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    const t = flipFrom();
    if (!t || reduceMotion || !card.current) { onClose(); return; }
    const a = card.current.animate([{ transform: 'none', opacity: 1 }, { transform: t, opacity: 0.2 }], { duration: 300, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' });
    a.onfinish = onClose;
    a.oncancel = onClose;
  };

  const earned = new Date(record.earnedAt);
  return (
    <div className="inspect" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="inspect-card" ref={card}>
        <div className="inspect-art" aria-hidden="true">
          <div className="inspect-disc">
            <ArtImg name="records/collected-record" sizes="16rem" className="reward-disc-art" eager />
            <span className="reward-disc-tint" style={{ background: record.labelColor }} />
          </div>
          <div className="reward-sleeve reward-sleeve-front inspect-sleeve">
            <span className="reward-sleeve-print">{record.title}</span>
          </div>
        </div>
        <div className="inspect-body">
          <h2 id={titleId}>{record.title}</h2>
          <dl>
            <div><dt>Focus</dt><dd>{record.minutes} min{record.demo ? ' (demo length)' : ''}</dd></div>
            <div><dt>Earned</dt><dd>{earned.toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })}, {earned.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}</dd></div>
            {record.cloud && <div><dt>Saved</dt><dd>{record.cloud === 'synced' ? 'In your account' : 'Waiting to sync'}</dd></div>}
          </dl>
          <button type="button" className="btn btn-outline" onClick={close}>Back to the crate</button>
        </div>
      </div>
    </div>
  );
}
