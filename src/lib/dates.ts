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

export function today(): string {
  return toDayString(new Date());
}

export function tomorrow(): string {
  return toDayString(addDays(new Date(), 1));
}

/** The coming Monday (or the Monday after, if today is Monday). */
export function nextWeek(): string {
  const d = new Date();
  const daysUntilMonday = ((8 - d.getDay()) % 7) || 7;
  return toDayString(addDays(d, daysUntilMonday));
}

/** Short, friendly label: "Today", "Tomorrow", "Yesterday", "Fri", "Dec 12". */
export function formatDay(s: string): string {
  const t = today();
  if (s === t) return 'Today';
  if (s === tomorrow()) return 'Tomorrow';
  if (s === toDayString(addDays(new Date(), -1))) return 'Yesterday';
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
