// The record for one topic. Each track is a band of grooves: an empty groove until it is
// played, dotted while it is still to be proven, black once pressed, dusty when a replay is
// due, gold once it survives one.
import type { TrackState } from '../state/standing';

export interface DiscTrack { title: string; state: TrackState; progress?: number }

const R = 100;

export function RecordDisc({ title, side = 'Side A', tracks, spinning, size = 'lg' }: { title: string; side?: string; tracks: DiscTrack[]; spinning?: boolean; size?: 'lg' | 'sm' }) {
  const outer = 96;
  const inner = 44;
  const band = (outer - inner) / tracks.length;
  const label = tracks.map((t, i) => `track ${i + 1}, ${t.title}: ${t.state === 'new' ? 'not started' : t.state === 'playing' ? 'in progress' : t.state === 'returning' ? 'worked through, coming back' : t.state}`).join('; ');
  return (
    <div className={`record-disc is-${size} ${spinning ? 'is-spinning' : ''}`} role="img" aria-label={`${title} record. ${label}.`}>
      <svg viewBox={`${-R} ${-R} ${R * 2} ${R * 2}`}>
        <defs>
          <radialGradient id="rd-vinyl" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#3a2a22" />
            <stop offset="100%" stopColor="#1f1612" />
          </radialGradient>
          <linearGradient id="rd-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f3d58d" />
            <stop offset="50%" stopColor="#c99a3e" />
            <stop offset="100%" stopColor="#f0cf7f" />
          </linearGradient>
          <linearGradient id="rd-sheen" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fff" stopOpacity="0" />
            <stop offset="45%" stopColor="#fff" stopOpacity="0.16" />
            <stop offset="55%" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g className="rd-spin">
          <circle r={R - 1} fill="url(#rd-vinyl)" />
          {tracks.map((t, i) => {
            const r1 = outer - i * band;
            const r0 = r1 - band + 1.6;
            const mid = (r0 + r1) / 2;
            const w = r1 - r0;
            const grooves = [0.2, 0.45, 0.7].map((f) => r0 + w * f);
            return (
              <g key={i} className={`rd-track is-${t.state}`}>
                <circle r={mid} className="rd-band" strokeWidth={w} fill="none" />
                {t.state === 'playing' && t.progress !== undefined && (
                  <circle r={mid} className="rd-progress" strokeWidth={w} fill="none" pathLength={100} strokeDasharray={`${Math.max(4, t.progress * 100)} 100`} transform="rotate(-90)" />
                )}
                {grooves.map((g, j) => <circle key={j} r={g} className="rd-groove" fill="none" />)}
                {t.state === 'dusty' && Array.from({ length: 14 }, (_, k) => {
                  const ang = (k * 137.5 + i * 41) * (Math.PI / 180);
                  const rr = r0 + ((k * 7) % 10) / 10 * w;
                  return <circle key={k} cx={Math.cos(ang) * rr} cy={Math.sin(ang) * rr} r={0.9 + (k % 3) * 0.35} className="rd-dust" />;
                })}
              </g>
            );
          })}
          <circle r={R - 1} fill="url(#rd-sheen)" className="rd-sheen" />
          <circle r={inner - 4} className="rd-label" />
          <circle r={inner - 7} className="rd-label-ring" fill="none" />
          <text className="rd-title" y={-6} textAnchor="middle">{title}</text>
          <text className="rd-side" y={9} textAnchor="middle">{side}</text>
          <circle r={2.6} className="rd-spindle" />
        </g>
      </svg>
    </div>
  );
}

export const BEATS = ['Warm-up', 'Explore', 'Learn', 'Practise', 'Catch the slip', 'Teach it back', 'Exam check'] as const;

/** Seven beats, always the same, so students learn the rhythm once. */
export function BeatBar({ beat, proving }: { beat: number; proving?: boolean }) {
  return (
    <ol className="beat-bar" aria-label="Track beats">
      {BEATS.map((b, i) => {
        const n = i + 1;
        const state = proving ? (n === 7 ? 'current' : 'skipped') : n < beat ? 'done' : n === beat ? 'current' : 'todo';
        return (
          <li key={b} className={`beat is-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="beat-dot" aria-hidden="true">{n}</span>
            <span className="beat-name">{b}</span>
          </li>
        );
      })}
    </ol>
  );
}
