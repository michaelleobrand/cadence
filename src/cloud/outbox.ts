// A small persistent queue of session operations that must reach the server
// exactly once in effect. Operations are idempotent server-side (keyed by the
// session id), so retrying after a lost response is always safe.

export type OutboxOp =
  | { kind: 'complete'; id: string; at: number; planned: number; startedAt: number }
  | { kind: 'end'; id: string; reason: 'stopped' | 'skipped' }
  | { kind: 'offline'; id: string; planned: number; startedAt: number; completedAt: number };

/** Per-session sync state shared by all tabs on this device. */
export type SyncState = 'pending' | 'server' | 'offline' | 'local' | 'queued' | 'done';

const opsKey = (uid: string) => `cadence.outbox.${uid}`;
const syncKey = (uid: string) => `cadence.sync.${uid}`;

function read<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}

export function loadOps(uid: string): OutboxOp[] { return read<OutboxOp[]>(opsKey(uid), []); }
export function pushOp(uid: string, op: OutboxOp) {
  const ops = loadOps(uid);
  if (ops.some((o) => o.kind === op.kind && o.id === op.id)) return;
  write(opsKey(uid), [...ops, op]);
}
export function removeOp(uid: string, op: OutboxOp) {
  write(opsKey(uid), loadOps(uid).filter((o) => !(o.kind === op.kind && o.id === op.id)));
}
export function replaceOp(uid: string, op: OutboxOp, next: OutboxOp) {
  write(opsKey(uid), loadOps(uid).map((o) => (o.kind === op.kind && o.id === op.id ? next : o)));
}

export function loadSync(uid: string): Record<string, SyncState> { return read<Record<string, SyncState>>(syncKey(uid), {}); }
export function setSync(uid: string, id: string, state: SyncState) {
  const m = loadSync(uid);
  m[id] = state;
  const keys = Object.keys(m);
  if (keys.length > 150) for (const k of keys.slice(0, keys.length - 150)) delete m[k];
  write(syncKey(uid), m);
}

export function clearUserQueues(uid: string) {
  try { localStorage.removeItem(opsKey(uid)); localStorage.removeItem(syncKey(uid)); } catch { /* ignore */ }
}

/** Run fn while holding a cross-tab lock when the browser supports it. */
export async function withLock<T>(name: string, fn: () => Promise<T>): Promise<T | undefined> {
  const locks = (typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined);
  if (!locks) return fn();
  return locks.request(name, { ifAvailable: true }, async (lock) => (lock ? fn() : undefined)) as Promise<T | undefined>;
}
