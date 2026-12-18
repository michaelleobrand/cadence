import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { VinylRecord } from '../state/types';
import { ArtImg } from './ui';
import { playMechanical } from '../audio/mechanical';

/**
 * The signature reward: the finished record is lifted, slid into its paper inner
 * sleeve and presented. Purely presentational: the record already exists in state
 * (awarded once by the reducer), so replaying or skipping this can never grant twice.
 */
export function RecordReward({ record, milestone, reduceMotion, onDone }: {
  record: VinylRecord;
  milestone: boolean;
  reduceMotion: boolean;
  onDone: () => void;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  // lift → slide → seat → shown. Reduced motion shows the finished sleeve at once.
  const [stage, setStage] = useState<'lift' | 'slide' | 'shown'>(reduceMotion ? 'shown' : 'lift');
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    if (reduceMotion) return;
    const slow = milestone ? 1.25 : 1;
    const timers = [
      window.setTimeout(() => { setStage('slide'); playMechanical('slide'); }, 520 * slow),
      window.setTimeout(() => playMechanical('seat'), 1240 * slow),
      window.setTimeout(() => setStage('shown'), 1300 * slow),
    ];
    return () => timers.forEach(clearTimeout);
  }, [reduceMotion, milestone]);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); done.current(); } };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  }, []);

  const date = new Date(record.earnedAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'long' });
  return (
    <div className={`reward reward-${stage}${milestone ? ' reward-milestone' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref}
      onClick={(e) => { if (e.target === e.currentTarget) onDone(); }}>
      <div className="reward-stage" aria-hidden="true">
        <div className="reward-sleeve reward-sleeve-back" />
        <div className="reward-disc">
          <ArtImg name="records/collected-record" sizes="18rem" className="reward-disc-art" eager />
          <span className="reward-disc-tint" style={{ background: record.labelColor }} />
        </div>
        <div className="reward-sleeve reward-sleeve-front">
          <span className="reward-sleeve-hole" />
          <span className="reward-sleeve-print">{record.title}</span>
          {milestone && <span className="reward-sheen" />}
        </div>
      </div>
      <div className="reward-card">
        <p className="reward-kicker">{milestone ? 'A milestone for your shelf' : 'Added to your collection'}</p>
        <h2 id={titleId} className="reward-title">{record.title}</h2>
        <p className="reward-meta">{record.minutes} min focus · {date}{record.demo ? ' · demo length' : ''}</p>
        <div className="reward-actions">
          <button type="button" className="btn btn-primary" onClick={onDone} data-autofocus>Back to study</button>
          <Link to="/progress" className="btn btn-outline" onClick={onDone}>View collection</Link>
        </div>
      </div>
      {stage !== 'shown' && <button type="button" className="reward-skip" onClick={onDone}>Skip</button>}
    </div>
  );
}
