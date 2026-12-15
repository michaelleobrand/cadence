import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, type Dispatch, type ReactNode } from 'react';
import { type CourseAction, type CourseState, DAY, courseReducer, parseSaved } from './progress';

export const COURSE_STORAGE_KEY = 'cadence.course.methods.v1';

const StateCtx = createContext<CourseState | null>(null);
const DispatchCtx = createContext<Dispatch<CourseAction> | null>(null);

function load(): CourseState {
  try { return parseSaved(window.localStorage.getItem(COURSE_STORAGE_KEY)); } catch { return parseSaved(null); }
}

export function CourseProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(courseReducer, undefined, load);
  useEffect(() => {
    try { window.localStorage.setItem(COURSE_STORAGE_KEY, JSON.stringify(state)); } catch { /* storage full or blocked: progress stays for this visit */ }
  }, [state]);
  // Another tab changed progress: follow it.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => { if (e.key === COURSE_STORAGE_KEY) dispatch({ type: 'load', state: parseSaved(e.newValue) }); };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);
  return (
    <StateCtx.Provider value={state}>
      <DispatchCtx.Provider value={dispatch}>{children}</DispatchCtx.Provider>
    </StateCtx.Provider>
  );
}

export function useCourse(): CourseState {
  const s = useContext(StateCtx);
  if (!s) throw new Error('useCourse outside CourseProvider');
  return s;
}

export function useCourseDispatch(): Dispatch<CourseAction> {
  const d = useContext(DispatchCtx);
  if (!d) throw new Error('useCourseDispatch outside CourseProvider');
  return d;
}

/** The course clock, including the demo's "jump ahead" offset. */
export function useCourseNow(): () => number {
  const { offsetDays } = useCourse();
  return useCallback(() => Date.now() + offsetDays * DAY, [offsetDays]);
}

export function useCourseState() {
  const state = useCourse();
  const dispatch = useCourseDispatch();
  const now = useCourseNow();
  return useMemo(() => ({ state, dispatch, now }), [state, dispatch, now]);
}
