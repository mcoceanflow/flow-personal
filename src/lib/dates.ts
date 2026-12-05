/** Helpers for calendar days stored as local "YYYY-MM-DD" strings. */

const pad = (n: number) => String(n).padStart(2, '0');

export function toDayString(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromDayString(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, n: number): Date {
  const copy = new Date(d);
  copy.setDate(copy.getDate() + n);
  return copy;
}

/**
 * Hour (0-6) when a new day starts. With 4, everything between midnight and 4 a.m.
 * still belongs to the previous day: the app shows that day and completions count
 * toward it. Set from Settings via SettingsProvider.
 */
let rolloverHour = 0;

export function setDayRolloverHour(hour: number) {
  rolloverHour = hour;
}

/** "Now", shifted back by the rollover so the date part is the day you're living in. */
function logicalNow(): Date {
  return new Date(Date.now() - rolloverHour * 3_600_000);
}

export function today(): string {
  return toDayString(logicalNow());
}

export function tomorrow(): string {
  return toDayString(addDays(logicalNow(), 1));
}

/** The coming Monday (or the Monday after, if today is Monday). */
export function nextWeek(): string {
  const d = logicalNow();
  const daysUntilMonday = ((8 - d.getDay()) % 7) || 7;
  return toDayString(addDays(d, daysUntilMonday));
}

/** The day `offset` days from today (negative = past). */
export function dayFromToday(offset: number): string {
  return toDayString(addDays(logicalNow(), offset));
}

/** How many days `day` is from today (negative = past). Safe across daylight saving changes. */
export function daysFromToday(day: string): number {
  return Math.round((fromDayString(day).getTime() - fromDayString(today()).getTime()) / 86_400_000);
}

/** The day a timestamp counts toward (local time, respecting the day rollover). */
export function dayOf(iso: string): string {
  return toDayString(new Date(Date.parse(iso) - rolloverHour * 3_600_000));
}

/**
 * Timestamp to record when a task is ticked off while looking at an earlier day.
 * It lands late that evening (23:mm:ss using the current minutes and seconds), so it
 * counts for that day and several catch-up ticks keep the order they were made in.
 */
export function backdatedCompletion(day: string): string {
  const now = new Date();
  const d = fromDayString(day);
  d.setHours(23, now.getMinutes(), now.getSeconds(), now.getMilliseconds());
  return d.toISOString();
}

/** Long label for the header: "Wednesday, December 2" (adds the year if it isn't this year). */
export function formatLongDay(s: string): string {
  const date = fromDayString(s);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

/** Short, friendly label: "Today", "Tomorrow", "Yesterday", "Fri", "Dec 12". */
export function formatDay(s: string): string {
  const t = today();
  if (s === t) return 'Today';
  if (s === tomorrow()) return 'Tomorrow';
  if (s === toDayString(addDays(logicalNow(), -1))) return 'Yesterday';
  const date = fromDayString(s);
  const diff = Math.round((date.getTime() - fromDayString(t).getTime()) / 86_400_000);
  if (diff > 0 && diff < 7) return date.toLocaleDateString(undefined, { weekday: 'short' });
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}
