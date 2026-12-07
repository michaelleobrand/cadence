import { CloudOff, RefreshCw } from 'lucide-react';
import { useCloud } from '../sync';

/** A quiet corner note while offline or while sessions wait to sync. The timer keeps working either way. */
export function CloudStatus() {
  const c = useCloud();
  if (!c.active || (c.online && c.pending === 0)) return null;
  return (
    <div className="cloud-status" role="status">
      {c.online ? <RefreshCw size="1rem" aria-hidden="true" /> : <CloudOff size="1rem" aria-hidden="true" />}
      <span>{c.online ? `Saving ${c.pending} ${c.pending === 1 ? 'session' : 'sessions'}…` : 'Offline. Your timer keeps going and will sync later.'}</span>
      {c.online && <button type="button" className="link-quiet" onClick={c.flush}>Retry</button>}
    </div>
  );
}
