// Where a course is saved, and a quick look at one without loading the course itself. The
// rest of the app uses only this file, so the course's code loads when a course is opened.
import { useAuth } from '../../cloud/auth';

const KEY = 'cadence.course.methods.v2';
export const OLD_KEY = 'cadence.course.methods.v1';
/** Each account on a shared device has its own course. null: not signed in. */
export const courseKey = (account: string | null) => (account ? `${KEY}.${account}` : KEY);

/** Whose course this is. While the account is still being checked, whoever was signed in last. */
export function useAccount(): string | null {
  const auth = useAuth();
  if (auth.userId) return auth.userId;
  if (auth.status === 'guest' || auth.status === 'disabled') return null;
  try { return window.localStorage.getItem('cadence.lastAccount'); } catch { return null; }
}

/** How many tracks have been worked through, going by the save alone. */
export function tracksDone(store: Pick<Storage, 'getItem'>, account: string | null): number {
  const count = (key: string, list: string, done: string): number => {
    try {
      const tracks = Object.values((JSON.parse(store.getItem(key) ?? '{}') as Record<string, Record<string, Record<string, unknown>>>)[list] ?? {});
      return tracks.filter((t) => !!t?.[done]).length;
    } catch { return 0; }
  };
  return Math.max(count(courseKey(account), 'lessons', 'done'), count(OLD_KEY, 'tracks', 'pressedAt'));
}
