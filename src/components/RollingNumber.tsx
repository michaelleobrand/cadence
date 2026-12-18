import { useEffect, useState } from 'react';

const SEEN_KEY = 'cadence.seenStreak';

/**
 * A vintage odometer: when the value has gone up since this device last showed it,
 * the digits roll over once. Decreases (a missed day) simply show the new value,
 * with no animation or emphasis.
 */
export function RollingNumber({ value, reduceMotion, milestone }: { value: number; reduceMotion: boolean; milestone?: boolean }) {
  const [from] = useState(() => {
    const seen = Number(localStorage.getItem(SEEN_KEY));
    return Number.isFinite(seen) && seen > 0 && seen < value ? seen : value;
  });
  const [rolled, setRolled] = useState(from === value || reduceMotion);
  useEffect(() => {
    try { localStorage.setItem(SEEN_KEY, String(value)); } catch { /* private mode */ }
    if (rolled) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setRolled(true)));
    return () => cancelAnimationFrame(id);
  }, [value, rolled]);
  const digits = String(value).split('');
  const old = String(from).padStart(digits.length, ' ').split('');
  return (
    <span className={`odometer${rolled && from !== value && !reduceMotion ? ' is-rolled' : ''}${milestone && from !== value ? ' is-milestone' : ''}`} aria-label={String(value)}>
      {digits.map((d, i) => (
        <span key={i} className="odometer-wheel" aria-hidden="true">
          {old[i] !== d && !reduceMotion && from !== value ? (
            <span className="odometer-strip" style={{ transitionDelay: `${(digits.length - 1 - i) * 90}ms` }}>
              <span>{old[i] === ' ' ? '\u00a0' : old[i]}</span><span>{d}</span>
            </span>
          ) : <span>{d}</span>}
        </span>
      ))}
    </span>
  );
}
