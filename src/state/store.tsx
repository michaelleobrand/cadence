import { createContext, useContext, useEffect, useReducer, useRef, type Dispatch, type ReactNode } from 'react';
import { reducer, type Action } from './reducer';
import { createSeedState, defaultSettings, STATE_VERSION } from './seed';
import type { AppState } from './types';

export const STORAGE_KEY = 'cadence.prototype.v1';

function load(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedState();
    const parsed = JSON.parse(raw) as AppState;
    if (parsed.version !== STATE_VERSION) return createSeedState();
    // Merge new settings keys into older saves.
    return { ...parsed, settings: { ...defaultSettings, ...parsed.settings } };
  } catch {
    return createSeedState();
  }
}

/**
 * Where a state came from: something done in this tab, another open tab's change adopted
 * here, or outside (the account syncing, a reset). Sounds for outcomes such as coins or
 * a finished task list play only for what the person did, never for data arriving.
 */
export type ChangeOrigin = 'here' | 'tab' | 'outside';
const ORIGIN_OF: Partial<Record<Action['type'], ChangeOrigin>> = {
  'state/replace': 'tab',
  'cloud/hydrate': 'outside',
  'cloud/signedOut': 'outside',
  reset: 'outside',
};
const origins = new WeakMap<AppState, ChangeOrigin>();

function trackedReducer(state: AppState, action: Action): AppState {
  const next = reducer(state, action);
  const origin = ORIGIN_OF[action.type];
  if (origin && next !== state) origins.set(next, origin);
  return next;
}

export function changeOrigin(state: AppState): ChangeOrigin {
  return origins.get(state) ?? 'here';
}

const StateCtx = createContext<AppState | null>(null);
const DispatchCtx = createContext<Dispatch<Action> | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(trackedReducer, undefined, load);
  const first = useRef(true);
  const lastJson = useRef('');
  useEffect(() => {
    if (first.current) { first.current = false; }
    try {
      const json = JSON.stringify(state);
      if (json !== lastJson.current) { lastJson.current = json; localStorage.setItem(STORAGE_KEY, json); }
    } catch { /* storage full or blocked */ }
  }, [state]);
  // Keep several open tabs on one timer: adopt state another tab saved.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue || e.newValue === lastJson.current) return;
      try {
        const next = JSON.parse(e.newValue) as AppState;
        if (next.version !== STATE_VERSION) return;
        lastJson.current = e.newValue;
        dispatch({ type: 'state/replace', state: { ...next, settings: { ...defaultSettings, ...next.settings } } });
      } catch { /* ignore malformed */ }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  return (
    <StateCtx.Provider value={state}>
      <DispatchCtx.Provider value={dispatch}>{children}</DispatchCtx.Provider>
    </StateCtx.Provider>
  );
}

export function useAppState(): AppState {
  const s = useContext(StateCtx);
  if (!s) throw new Error('useAppState outside provider');
  return s;
}

export function useDispatch(): Dispatch<Action> {
  const d = useContext(DispatchCtx);
  if (!d) throw new Error('useDispatch outside provider');
  return d;
}
