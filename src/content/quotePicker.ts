import { QUOTES, type Quote, type QuoteMood } from './quotes';
import type { Phase, TimerStatus } from '../state/types';

const KEY = 'cadence.quotes.seen.v1';

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const memory = new Map<string, string>();
const fallback: Store = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => { memory.set(k, v); } };
function store(): Store {
  try { return typeof localStorage !== 'undefined' ? localStorage : fallback; } catch { return fallback; }
}

/** Which kinds of quote suit the moment on the Study page. */
export function moodsFor(phase: Phase, status: TimerStatus, justCompleted: boolean): QuoteMood[] {
  if (phase !== 'focus') return justCompleted ? ['done'] : ['rest', 'fun'];
  if (status === 'running') return ['focus', 'persist', 'curiosity', 'mistakes', 'fun'];
  if (status === 'paused') return ['persist', 'rest', 'fun'];
  return ['start', 'curiosity', 'fun'];
}

function readSeen(s: Store): string[] {
  try {
    const v: unknown = JSON.parse(s.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch { return []; }
}
function writeSeen(s: Store, ids: string[]): void {
  try { s.setItem(KEY, JSON.stringify(ids.slice(-400))); } catch { /* storage full or blocked: repeats are fine */ }
}

/**
 * A shuffled bag: picks a quote for these moods that hasn't been shown yet (remembered
 * across visits). Once every match has been seen, that set starts over. Never returns
 * `avoid` (the quote on screen) while there is another choice.
 */
export function pickQuote(moods: QuoteMood[], avoid?: string, opts: { rand?: () => number; pool?: Quote[]; storage?: Store; maxLength?: number } = {}): Quote {
  const { rand = Math.random, pool = QUOTES, storage = store(), maxLength = Infinity } = opts;
  // When space is short, only quotes that fit; if none in this mood do, the shortest in any mood.
  const fits = pool.filter((q) => q.text.length <= maxLength);
  const sized = fits.length ? fits : [...pool].sort((a, b) => a.text.length - b.text.length).slice(0, 12);
  const matches = sized.filter((q) => q.moods.some((m) => moods.includes(m)));
  const list = matches.length ? matches : sized;
  let seen = readSeen(storage);
  let fresh = list.filter((q) => !seen.includes(q.id) && q.id !== avoid);
  if (fresh.length === 0) {
    const ids = new Set(list.map((q) => q.id));
    seen = seen.filter((id) => !ids.has(id));
    fresh = list.filter((q) => q.id !== avoid);
    if (fresh.length === 0) fresh = list;
  }
  const quote = fresh[Math.min(fresh.length - 1, Math.floor(rand() * fresh.length))];
  writeSeen(storage, [...seen, quote.id]);
  return quote;
}
