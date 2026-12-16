import type { ReactNode } from 'react';
import { formatClock } from '../timer/timerCore';
import { MiniRecord } from './MiniRecord';

export type CompactTimerProps = {
  remainingMs: number; // from the shared, timestamp-based timer engine
  phaseLabel: string; // Focus Session, Short Break, Long Break
  status: 'idle' | 'running' | 'paused' | 'finished';
  angle: () => number; // shared record rotation
  reduceMotion: boolean;
  variant: 'window' | 'inapp';
  busy?: boolean;
  /** End confirmation, shown in place of the controls. Null when not confirming. */
  confirm: { message: string; onCancel: () => void; onConfirm: () => void } | null;
  onToggle: () => void;
  onStop: () => void; // asks for the existing confirmation; never awards or stops directly
  onExpand: () => void; // back to the Focus screen
  onClose: () => void; // dismisses the presentation, not the session
  footer?: ReactNode;
};

function Icon({ children }: { children: ReactNode }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{children}</svg>;
}

function spokenTime(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  return `${h ? `${h} hour${h > 1 ? 's' : ''} ` : ''}${m} minute${m === 1 ? '' : 's'} ${s} second${s === 1 ? '' : 's'} remaining`;
}

export function CompactTimer(p: CompactTimerProps) {
  const running = p.status === 'running';
  const paused = p.status === 'paused';
  const active = running || paused;
  const time = formatClock(p.remainingMs);
  const state = paused ? ' · Paused' : !active ? ' · Ready' : '';
  const toggleLabel = running ? 'Pause study' : paused ? 'Resume study' : 'Start study';
  return (
    <section className={`cd-mini cd-mini--${p.variant}`} aria-label="Cadence study companion" data-running={running} data-long={time.length > 5 || undefined}>
      <header className="cd-mini__header">
        <span className="cd-mini__brand">cadence.</span>
        <div className="cd-mini__tools">
          <button type="button" className="cd-mini__icon" aria-label="Return to focus" title="Return to focus" onClick={p.onExpand} disabled={p.busy}>
            <Icon><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" /></Icon>
          </button>
          <button type="button" className="cd-mini__icon" aria-label="Close compact view" title="Close compact view" onClick={p.onClose} disabled={p.busy}>
            <Icon><path d="m6 6 12 12M18 6 6 18" /></Icon>
          </button>
        </div>
      </header>
      {p.confirm ? (
        <div className="cd-mini__confirm" role="alertdialog" aria-labelledby="cd-mini-confirm-title" aria-describedby="cd-mini-confirm-msg">
          <span className="cd-mini__confirm-title" id="cd-mini-confirm-title">End this session?</span>
          <span className="cd-mini__note" id="cd-mini-confirm-msg">{p.confirm.message}</span>
          <div className="cd-mini__confirm-actions">
            <button type="button" className="cd-mini__text-btn" onClick={p.confirm.onCancel} autoFocus>Keep studying</button>
            <button type="button" className="cd-mini__text-btn cd-mini__text-btn--primary" onClick={p.confirm.onConfirm}>End session</button>
          </div>
        </div>
      ) : (
        <div className="cd-mini__body">
          <div className="cd-mini__art"><MiniRecord angle={p.angle} spinning={running} reduceMotion={p.reduceMotion} /></div>
          <div className="cd-mini__content">
            <span className="cd-mini__phase">{paused && p.phaseLabel === 'Focus Session' ? 'Focus' : p.phaseLabel}{state}</span>
            <span className="cd-mini__time" role="timer" aria-live="off" aria-label={spokenTime(p.remainingMs)}>{time}</span>
            <div className="cd-mini__actions">
              <button type="button" className="cd-mini__action cd-mini__action--primary" data-sfx="none" disabled={p.busy} aria-label={toggleLabel} title={running ? 'Pause' : paused ? 'Resume' : 'Start'} onClick={p.onToggle}>
                <Icon>{running ? <path d="M9 6v12M15 6v12" strokeWidth="3.5" /> : <path d="m9 5 11 7-11 7z" fill="currentColor" stroke="none" />}</Icon>
              </button>
              <button type="button" className="cd-mini__action" disabled={p.busy || !active} aria-label="End session" title="End session" onClick={p.onStop}>
                <Icon><rect x="7" y="7" width="10" height="10" rx="1" fill="currentColor" stroke="none" /></Icon>
              </button>
            </div>
          </div>
        </div>
      )}
      {p.footer}
    </section>
  );
}
