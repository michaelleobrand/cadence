// Connects a student's saved course to React: opens the right one for the account, keeps
// what Cadence believes in step with the answers, and saves after each change.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AnswerEvent } from '../learning/events';
import { type Learner, emptyLearner, learnerFrom, step } from '../learning/learner';
import { type CourseAction, type CourseState, DAY, courseReducer } from './course';
import { OLD_KEY, courseKey, useAccount } from './key';
import { type Store, mergeCourse, openCourse, readSave, saveCourse } from './save';

interface Notice { dropped: number; broken: boolean; unsaved: boolean }
interface CourseCtx { state: CourseState; dispatch: (a: CourseAction) => void; learner: Learner; now: () => number; notice: Notice; dismiss: () => void }
const Ctx = createContext<CourseCtx | null>(null);

/** For when the browser blocks storage: progress lasts for this visit only. */
const nowhere: Store = { getItem: () => null, setItem: () => { throw new Error('no storage'); }, removeItem: () => {} };
function device(): Store {
  try { return window.localStorage; } catch { return nowhere; }
}

/** Works the learner out from the log, adding only the new answers when the log has simply grown. */
export function follower(): (events: readonly AnswerEvent[]) => Learner {
  let seen: readonly AnswerEvent[] = [];
  let learner = emptyLearner();
  return (events) => {
    if (events === seen) return learner;
    const grown = events.length >= seen.length && seen.every((e, i) => e === events[i]);
    learner = grown ? events.slice(seen.length).reduce(step, learner) : learnerFrom(events);
    seen = events;
    return learner;
  };
}

/** One student's course, open. The account travels with the course, so one student's work can never be saved under another's name. */
interface Open { account: string | null; state: CourseState; /** The state known to be on the device. */ saved: CourseState; notice: Notice }

function open(account: string | null): Open {
  let r;
  try { r = openCourse(device(), account); } catch { r = readSave(null); }
  return { account, state: r.state, saved: r.state, notice: { dropped: r.dropped, broken: r.broken, unsaved: false } };
}

export function CourseProvider({ children }: { children: ReactNode }) {
  const account = useAccount();
  const [held, setHeld] = useState<Open>(() => open(account));
  // Someone else signed in, or the student signed out: open that course before showing anything.
  let course = held;
  if (held.account !== account) { course = open(account); setHeld(course); }
  const { state, notice } = course;
  const dispatch = useCallback((a: CourseAction) => setHeld((h) => ({ ...h, state: courseReducer(h.state, a) })), []);
  const [follow] = useState(follower);
  const learner = useMemo(() => follow(state.events), [follow, state.events]);

  useEffect(() => {
    if (held.state === held.saved) return;
    const store = device();
    const kept = saveCourse(store, held.account, held.state);
    // "Reset progress" means all of it, old copies included.
    if (held.state.epoch > held.saved.epoch) try { for (const k of [OLD_KEY, courseKey(held.account)]) for (const end of ['.kept', '.damaged']) store.removeItem(k + end); } catch { /* nothing to remove */ }
    setHeld((h) => {
      if (h.account !== held.account) return h;
      // If another tab had saved more, take it in along with anything done here since.
      const state = kept ? mergeCourse(kept, h.state) : h.state;
      const same = state.events.length === h.state.events.length && state.epoch === h.state.epoch;
      const now = same ? h.state : state;
      return { ...h, state: now, saved: h.state === held.state ? now : held.state, notice: { ...h.notice, unsaved: kept === null } };
    });
  }, [held]);

  // Another tab saved: take in what it has.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== courseKey(account) || !e.newValue) return;
      const there = readSave(e.newValue);
      if (there.broken) return;
      setHeld((h) => {
        if (h.account !== account) return h;
        const both = mergeCourse(h.state, there.state);
        if (JSON.stringify(both) === JSON.stringify(h.state)) return h;
        // Nothing to write back if the other tab already had everything.
        return { ...h, state: both, saved: JSON.stringify(both) === JSON.stringify(there.state) ? both : h.saved };
      });
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [account]);

  const { offsetDays } = state.settings;
  /** The course clock, including the demo's "jump ahead". */
  const now = useCallback(() => Date.now() + offsetDays * DAY, [offsetDays]);
  const dismiss = useCallback(() => setHeld((h) => ({ ...h, notice: { ...h.notice, dropped: 0, broken: false } })), []);
  const value = useMemo(() => ({ state, dispatch, learner, now, notice, dismiss }), [state, dispatch, learner, now, notice, dismiss]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCourseState(): CourseCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCourseState outside CourseProvider');
  return c;
}
