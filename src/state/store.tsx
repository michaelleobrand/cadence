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

const StateCtx = createContext<AppState | null>(null);
const DispatchCtx = createContext<Dispatch<Action> | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, load);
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
