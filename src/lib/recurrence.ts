/**
 * Repeating tasks. A task's due_date is its start date; `recurrence` says how it repeats.
 * All days are logical "YYYY-MM-DD" strings (see lib/dates.ts, which applies the day rollover).
 */
import { addDays, fromDayString, toDayString } from './dates';

export type Recurrence =
  /** Every day from the start date. A missed day doesn't carry over. */
  | { kind: 'daily' }
  /** Every N weeks, on the start date's weekday. */
  | { kind: 'weekly'; every: number }
  /** Every month, on the start date's day of the month (the last day in shorter months). */
  | { kind: 'monthly' }
  /** A goal of `times` days a week, on any days. Weeks run Sunday to Saturday. */
  | { kind: 'per_week'; times: number };

const DAY_MS = 86_400_000;

function daysBetween(a: string, b: string): number {
  return Math.round((fromDayString(b).getTime() - fromDayString(a).getTime()) / DAY_MS);
}

/** Sunday of the week `day` falls in (weeks run Sunday to Saturday, like the calendar). */
export function weekStart(day: string): string {
  const d = fromDayString(day);
  return toDayString(addDays(d, -d.getDay()));
}

function lastDayOfMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

/** The month's occurrence for a monthly task starting on `start`. */
function monthlyIn(start: string, year: number, month: number): string {
  const dom = Math.min(fromDayString(start).getDate(), lastDayOfMonth(year, month));
  return toDayString(new Date(year, month, dom));
}

/**
 * For weekly/monthly tasks: the latest scheduled day on or before `day`
 * (null if the task hasn't started yet).
 */
export function occurrenceOnOrBefore(r: Recurrence, start: string, day: string): string | null {
  if (day < start) return null;
  if (r.kind === 'daily') return day;
  if (r.kind === 'weekly') {
    const period = 7 * Math.max(1, r.every);
    const k = Math.floor(daysBetween(start, day) / period);
    return toDayString(addDays(fromDayString(start), k * period));
  }
  if (r.kind === 'monthly') {
    const d = fromDayString(day);
    let occ = monthlyIn(start, d.getFullYear(), d.getMonth());
    if (occ > day) {
      const prev = new Date(d.getFullYear(), d.getMonth() - 1, 1);
      occ = monthlyIn(start, prev.getFullYear(), prev.getMonth());
    }
    return occ < start ? null : occ;
  }
  return day; // per_week: every day is a possible day
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** Plain description, e.g. "Every week on Wednesday", "Every month on the 2nd", "5 days a week". */
export function describeRecurrence(r: Recurrence, start: string | null): string {
  const d = start ? fromDayString(start) : null;
  if (r.kind === 'daily') return 'Every day';
  if (r.kind === 'weekly') {
    const when = d ? ` on ${WEEKDAYS[d.getDay()]}` : '';
    return r.every === 1 ? `Every week${when}` : `Every ${r.every} weeks${when}`;
  }
  if (r.kind === 'monthly') return d ? `Every month on the ${ordinal(d.getDate())}` : 'Every month';
  return r.times === 7 ? 'Every day' : `${r.times} ${r.times === 1 ? 'day' : 'days'} a week`;
}
