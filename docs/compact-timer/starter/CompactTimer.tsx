import type { ReactNode } from 'react';
import './compact-timer.css';

export type CompactTimerProps = {
  remainingSeconds: number; // supplied by the existing authoritative timer engine
  phaseLabel: string; // e.g. Focus Session, Short Break, Long Break
  running: boolean;
  recordSrc: string; // existing approved vinyl artwork or supplied fallback
  busy?: boolean;
  onToggle: () => void;
  onStop: () => void; // open existing confirmation; never directly award/stop here
  onExpand: () => void; // return to opener; fullscreen only with user activation
  onClose: () => void; // dismiss presentation, not the session
};
function Icon({ children }: { children: ReactNode }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{children}</svg>;
}
export function CompactTimer(p: CompactTimerProps) {
  const total = Number.isFinite(p.remainingSeconds) ? Math.max(0, Math.ceil(p.remainingSeconds)) : 0;
  const time = `${Math.floor(total / 60).toString().padStart(2, '0')}:${(total % 60).toString().padStart(2, '0')}`;
  return <section className="cd-mini" aria-label="Cadence study companion" data-running={p.running}>
    <header className="cd-mini__header">
      <span className="cd-mini__brand">cadence.</span>
      <div className="cd-mini__tools">
        <button type="button" className="cd-mini__icon" aria-label="Return to focus" title="Return to focus" onClick={p.onExpand}><Icon><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></Icon></button>
        <button type="button" className="cd-mini__icon" aria-label="Close compact view" title="Close compact view" onClick={p.onClose}><Icon><path d="m6 6 12 12M18 6 6 18"/></Icon></button>
      </div>
    </header>
    <div className="cd-mini__body">
      <div className="cd-mini__art"><img className="cd-mini__disc" src={p.recordSrc} alt="" draggable={false}/></div>
      <div className="cd-mini__content">
        <span className="cd-mini__phase" role="status">{p.phaseLabel}{!p.running && total > 0 ? ' · Paused' : ''}</span>
        <span className="cd-mini__time" role="timer" aria-live="off" aria-label={`${Math.floor(total / 60)} minutes ${total % 60} seconds remaining`}>{time}</span>
        <div className="cd-mini__actions">
          <button type="button" className="cd-mini__action cd-mini__action--primary" disabled={p.busy || total === 0} aria-label={p.running ? 'Pause study' : 'Resume study'} title={p.running ? 'Pause' : 'Resume'} onClick={p.onToggle}><Icon>{p.running ? <><path d="M9 6v12M15 6v12" strokeWidth="3.5"/></> : <path d="m9 5 11 7-11 7z" fill="currentColor" stroke="none"/>}</Icon></button>
          <button type="button" className="cd-mini__action" disabled={p.busy || total === 0} aria-label="End session" title="End session" onClick={p.onStop}><Icon><rect x="7" y="7" width="10" height="10" rx="1" fill="currentColor" stroke="none"/></Icon></button>
        </div>
      </div>
    </div>
  </section>;
}
