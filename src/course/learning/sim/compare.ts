// The comparison published in docs/methods/ENGINE_COMPARISON.md: the learning engine, the
// app's old rules and a plain plan that adapts to nothing, each teaching an identical copy
// of the same simulated student. It is repeated under different assumptions about how
// people learn, because a result that needs one particular assumption is not worth much.
import { type Result, type Scenario, newStudent, runLegacy, runNew, runPlain } from './course';
import { type World, random } from './student';

export const WORLDS: Record<string, { says: string; world: Partial<World> }> = {
  usual: { says: 'The usual assumptions', world: {} },
  slow: { says: 'Each question teaches half as much', world: { learning: 0.5 } },
  fast: { says: 'Each question teaches twice as much', world: { learning: 2 } },
  forgetful: { says: 'Forgetting is twice as fast', world: { forgetting: 2 } },
  retentive: { says: 'Forgetting is three times slower', world: { forgetting: 1 / 3 } },
  pitch: { says: 'How hard a question is makes no difference to what it teaches', world: { pitch: 0 } },
  cramming: { says: 'Repeating one skill in a day quickly stops helping', world: { cramming: 0.25 } },
  tags: { says: 'Difficulty labels are mostly wrong', world: { tags: 1 } },
};

export const TIMETABLES: Record<string, { says: string; plan: Scenario }> = {
  short: { says: '20 minutes a day for 3 weeks, exam 30 days later', plan: { days: 21, minutes: 20, gap: 30 } },
  little: { says: '10 minutes a day for 3 weeks, exam 30 days later', plan: { days: 21, minutes: 10, gap: 30 } },
  long: { says: '20 minutes a day for 6 weeks, exam 3 days later', plan: { days: 42, minutes: 20, gap: 3 } },
};

export interface Row { student: number; /** Average starting ability in the lessons. */ level: number; engine: Result; old: Result; plain: Result }

export function meet(student: number, world: Partial<World>, plan: Scenario): Row {
  const s = newStudent(student, world);
  const start = [...s.ability.values()].slice(0, 8);
  return {
    student, level: start.reduce((a, b) => a + b, 0) / start.length,
    engine: runNew(s, plan),
    old: runLegacy(newStudent(student, world), plan, random(student + 99)),
    plain: runPlain(newStudent(student, world), plan, random(student + 99)),
  };
}

export interface Gap { mean: number; /** Half the width of the 95% interval. */ give: number }
export function gap(rows: readonly Row[], of: (r: Row) => number): Gap {
  const x = rows.map(of);
  const mean = x.reduce((a, b) => a + b, 0) / x.length;
  const sd = Math.sqrt(x.reduce((a, b) => a + (b - mean) ** 2, 0) / (x.length - 1));
  return { mean, give: (1.96 * sd) / Math.sqrt(x.length) };
}

export type Who = 'engine' | 'old' | 'plain';
export const average = (rows: readonly Row[], who: Who, what: 'exam' | 'weakest' | 'questions' | 'pressed') => rows.reduce((a, r) => a + r[who][what], 0) / rows.length;
/** Of the lessons called finished, the share the student could not really do that day. */
export const falsePasses = (rows: readonly Row[], who: Who) => rows.reduce((a, r) => a + r[who].wrongly, 0) / Math.max(1, rows.reduce((a, r) => a + r[who].pressed, 0));
/** The students who started weakest. */
export const weakestThird = (rows: readonly Row[]) => [...rows].sort((a, b) => a.level - b.level || a.student - b.student).slice(0, Math.floor(rows.length / 3));
