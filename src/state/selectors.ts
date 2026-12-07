import { daysBetween, startOfWeek, todayISO } from './dates';
import type { AppState, PlanEvent } from './types';

export function todaysTasks(s: AppState, today = todayISO()): PlanEvent[] {
  return s.events.filter((e) => e.date === today && e.kind === 'task');
}

export function upcomingTests(s: AppState, today = todayISO()): (PlanEvent & { days: number })[] {
  return s.events
    .filter((e) => e.kind === 'test' && daysBetween(today, e.date) >= 0)
    .map((e) => ({ ...e, days: daysBetween(today, e.date) }))
    .sort((a, b) => a.days - b.days);
}

export function sessionsThisWeek(s: AppState, today = todayISO()): number {
  const start = startOfWeek(today, s.settings.weekStart);
  return s.sessionLog.filter((l) => l.date >= start && l.date <= today).length;
}

/** Methods progress shown on Home: course progress plus today's completed Methods tasks. */
export function methodsProgress(s: AppState, today = todayISO()): number {
  const doneMethods = todaysTasks(s, today).filter((t) => t.done && t.subject === 'Methods').length;
  return Math.min(100, s.courses.methods + doneMethods * 2);
}

export function friendsOnline(s: AppState): number {
  // Simulated community count: friends online plus classmates in public rooms.
  return s.friends.filter((f) => f.presence !== 'offline').length + 9;
}

export function isReducedMotion(s: AppState): boolean {
  if (s.settings.reduceMotion === 'on') return true;
  if (s.settings.reduceMotion === 'off') return false;
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}
