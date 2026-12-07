// Small date helpers. All dates are local calendar days stored as YYYY-MM-DD.
export type ISODate = string;

export function toISO(d: Date): ISODate {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fromISO(s: ISODate): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayISO(now = new Date()): ISODate {
  return toISO(now);
}

export function addDays(s: ISODate, n: number): ISODate {
  const d = fromISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

/** Whole calendar days from a to b (b - a). */
export function daysBetween(a: ISODate, b: ISODate): number {
  const ms = fromISO(b).getTime() - fromISO(a).getTime();
  return Math.round(ms / 86_400_000);
}

export type WeekStart = 'monday' | 'sunday';

export function startOfWeek(s: ISODate, weekStart: WeekStart): ISODate {
  const d = fromISO(s);
  const dow = d.getDay(); // 0 Sun
  const offset = weekStart === 'monday' ? (dow + 6) % 7 : dow;
  return addDays(s, -offset);
}

export function weekdayLabels(weekStart: WeekStart): string[] {
  const mon = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return weekStart === 'monday' ? mon : ['Sun', ...mon.slice(0, 6)];
}

/** Grid of weeks (arrays of ISO or null) covering a month. */
export function monthGrid(year: number, month: number, weekStart: WeekStart): (ISODate | null)[][] {
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const dow = first.getDay();
  const lead = weekStart === 'monday' ? (dow + 6) % 7 : dow;
  const cells: (ISODate | null)[] = Array(lead).fill(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(toISO(new Date(year, month, d)));
  while (cells.length % 7) cells.push(null);
  const weeks: (ISODate | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT_MONTHS = MONTHS.map((m) => m.slice(0, 3));
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const monthName = (m: number) => MONTHS[m];
export const shortMonth = (m: number) => SHORT_MONTHS[m];

export function formatDayLabel(s: ISODate): string {
  const d = fromISO(s);
  return `${DAYS[d.getDay()]}, ${d.getDate()} ${SHORT_MONTHS[d.getMonth()]}`;
}

export function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} m` : `${h} h`;
}

export function countdownLabel(days: number): string {
  if (days === 0) return 'Today';
  if (days === 1) return '1 day';
  if (days < 0) return `${-days} days ago`;
  return `${days} days`;
}
