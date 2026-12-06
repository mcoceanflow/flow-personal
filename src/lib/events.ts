/**
 * Calendar events: types, turning repeating events into the occurrences on each day, and the
 * calendar screen's month grid and agenda. Pure functions only, so they can be unit tested.
 * Days are "YYYY-MM-DD" strings, times "HH:MM" (Supabase returns "HH:MM:SS"; both work).
 */
import { addDays, fromDayString, toDayString } from './dates';
import { occurrenceOnOrBefore, type Recurrence } from './recurrence';

/** Event repeat options: the task ones minus "N days a week". */
export type EventRecurrence = Exclude<Recurrence, { kind: 'per_week' }>;

export type CalEvent = {
  id: string;
  user_id: string;
  title: string;
  notes: string | null;
  location: string | null;
  /** The place it's at (see lib/places.ts); `location` then holds the place's name. */
  place_id?: string | null;
  /** The day it's on; for a repeating event, the first occurrence. */
  start_date: string;
  /** Null = all day. */
  start_time: string | null;
  end_time: string | null;
  recurrence: EventRecurrence | null;
  /** Repeating events: no occurrences on or after this day. */
  ended_on: string | null;
  created_at: string;
  updated_at: string;
};

export type EventPatch = Partial<
  Pick<CalEvent, 'title' | 'notes' | 'location' | 'place_id' | 'start_date' | 'start_time' | 'end_time' | 'recurrence' | 'ended_on'>
>;

/** One occurrence of a repeating event, cancelled or changed (see migration 0009). */
export type EventException = {
  id: string;
  user_id: string;
  event_id: string;
  original_date: string;
  cancelled: boolean;
  date: string | null;
  start_time: string | null;
  end_time: string | null;
  title: string | null;
  location: string | null;
  place_id?: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

/** The fields of one occurrence as the person sees and edits it. */
export type OccurrenceFields = {
  title: string;
  date: string;
  start_time: string | null;
  end_time: string | null;
  location: string | null;
  place_id: string | null;
  notes: string | null;
};

export type Occurrence = OccurrenceFields & {
  /** Stable key: event id + the day it was originally scheduled. */
  key: string;
  event: CalEvent;
  /** The day the series put it on (differs from `date` when moved). Identifies it for edits. */
  originalDate: string;
  repeating: boolean;
  /** This one was changed on its own (moved, retimed, renamed...). */
  changed: boolean;
};

/** "18:00:00" -> "18:00". */
export function hhmm(t: string | null): string | null {
  return t ? t.slice(0, 5) : null;
}

/** Whether a repeating event is scheduled on `day` (before any exceptions). */
export function isScheduledOn(e: CalEvent, day: string): boolean {
  if (day < e.start_date) return false;
  if (e.ended_on && day >= e.ended_on) return false;
  if (!e.recurrence) return day === e.start_date;
  return occurrenceOnOrBefore(e.recurrence, e.start_date, day) === day;
}

function eachDay(from: string, to: string, fn: (day: string) => void) {
  for (let d = fromDayString(from); toDayString(d) <= to; d = addDays(d, 1)) fn(toDayString(d));
}

function compareOccurrences(a: Occurrence, b: Occurrence): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  // All-day first, then by start time, then title.
  const at = a.start_time ? hhmm(a.start_time)! : '';
  const bt = b.start_time ? hhmm(b.start_time)! : '';
  if (at !== bt) return at < bt ? -1 : 1;
  return a.title.localeCompare(b.title);
}

/** Every occurrence whose (possibly moved) day is within [from, to], sorted by day and time. */
export function occurrencesBetween(
  events: CalEvent[],
  exceptions: EventException[],
  from: string,
  to: string,
): Occurrence[] {
  const byEvent = new Map<string, Map<string, EventException>>();
  for (const x of exceptions) {
    if (!byEvent.has(x.event_id)) byEvent.set(x.event_id, new Map());
    byEvent.get(x.event_id)!.set(x.original_date, x);
  }
  const out: Occurrence[] = [];
  for (const e of events) {
    const own = byEvent.get(e.id);
    const base = (originalDate: string): Occurrence => ({
      key: `${e.id}:${originalDate}`,
      event: e,
      originalDate,
      repeating: Boolean(e.recurrence),
      changed: false,
      title: e.title,
      date: originalDate,
      start_time: hhmm(e.start_time),
      end_time: hhmm(e.end_time),
      location: e.location,
      place_id: e.place_id ?? null,
      notes: e.notes,
    });
    // The series' own days, skipping any that have an exception.
    const first = e.start_date > from ? e.start_date : from;
    if (e.recurrence) {
      eachDay(first, to, (day) => {
        if (!own?.has(day) && isScheduledOn(e, day)) out.push(base(day));
      });
    } else if (e.start_date >= from && e.start_date <= to && !own?.has(e.start_date)) {
      out.push(base(e.start_date));
    }
    // Changed occurrences land on their new day, wherever they were originally.
    for (const x of own?.values() ?? []) {
      if (x.cancelled || !x.date || x.date < from || x.date > to) continue;
      if (!isScheduledOn(e, x.original_date)) continue; // orphaned (series edited or ended)
      out.push({
        ...base(x.original_date),
        changed: true,
        title: x.title ?? e.title,
        date: x.date,
        start_time: hhmm(x.start_time),
        end_time: hhmm(x.end_time),
        location: x.location,
        place_id: x.place_id ?? null,
        notes: x.notes,
      });
    }
  }
  return out.sort(compareOccurrences);
}

/**
 * The occurrence of `e` originally on `originalDate`, with any change applied, for the edit
 * screen. Null if there's no such occurrence or it was cancelled.
 */
export function occurrenceOf(e: CalEvent, exceptions: EventException[], originalDate: string): Occurrence | null {
  if (!isScheduledOn(e, originalDate)) return null;
  const x = exceptions.find((x) => x.event_id === e.id && x.original_date === originalDate);
  if (x?.cancelled) return null;
  const range = x?.date ?? originalDate;
  return (
    occurrencesBetween([e], x ? [x] : [], range, range).find((o) => o.originalDate === originalDate) ?? null
  );
}

/** "18:30" plus `minutes`, kept within the same day (stops at 23:59). */
export function addMinutes(t: string, minutes: number): string {
  const [h, m] = t.split(':').map(Number);
  const total = Math.min(23 * 60 + 59, h * 60 + m + minutes);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * The calendar's Flow mode: only one-off events (plans, appointments), leaving out everything
 * that repeats, including repeating ones moved to another day.
 */
export function oneOffOnly(events: CalEvent[]): CalEvent[] {
  return events.filter((e) => !e.recurrence);
}

/** Occurrences grouped by day. */
export function byDay(occurrences: Occurrence[]): Map<string, Occurrence[]> {
  const map = new Map<string, Occurrence[]>();
  for (const o of occurrences) {
    if (!map.has(o.date)) map.set(o.date, []);
    map.get(o.date)!.push(o);
  }
  return map;
}

/** First day of the month `day` is in. */
export function monthStart(day: string): string {
  const d = fromDayString(day);
  return toDayString(new Date(d.getFullYear(), d.getMonth(), 1));
}

/** First day of the month `n` months after the one `day` is in. */
export function addMonths(day: string, n: number): string {
  const d = fromDayString(day);
  return toDayString(new Date(d.getFullYear(), d.getMonth() + n, 1));
}

/** Last day of the month `day` is in. */
export function monthEnd(day: string): string {
  const d = fromDayString(day);
  return toDayString(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

/**
 * The month grid for the month `day` is in: whole Sunday-to-Saturday weeks, including the
 * neighbouring months' days that fill the first and last week.
 */
export function monthGrid(day: string): string[][] {
  const first = fromDayString(monthStart(day));
  const last = monthEnd(day);
  let d = addDays(first, -first.getDay());
  const weeks: string[][] = [];
  while (toDayString(d) <= last) {
    const week: string[] = [];
    for (let i = 0; i < 7; i++) {
      week.push(toDayString(d));
      d = addDays(d, 1);
    }
    weeks.push(week);
  }
  return weeks;
}

/**
 * Days the agenda lists: every day with something on, plus `always` (today, the selected day)
 * so tapping an empty day still has a place to scroll to. Sorted.
 */
export function agendaDays(days: Map<string, Occurrence[]>, always: string[], from: string, to: string): string[] {
  const set = new Set([...days.keys()]);
  for (const d of always) if (d >= from && d <= to) set.add(d);
  return [...set].sort();
}

/** Which listed day is at the top of the list: the last one whose header starts at or above `y`. */
export function dayAtOffset(offsets: { day: string; y: number }[], y: number): string | null {
  let found: string | null = offsets[0]?.day ?? null;
  for (const o of offsets) {
    if (o.y <= y) found = o.day;
    else break;
  }
  return found;
}

/** "6:00 PM" from "18:00". */
export function formatTime(t: string): string {
  const [h, m] = t.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** "All day", "6:00 PM", or "6:00 – 7:00 PM" / "11:00 AM – 1:00 PM". */
export function formatTimeRange(start: string | null, end: string | null): string {
  if (!start) return 'All day';
  const s = formatTime(start);
  if (!end || hhmm(end) === hhmm(start)) return s;
  const e = formatTime(end);
  const sameHalf = s.slice(-2) === e.slice(-2);
  return sameHalf ? `${s.slice(0, -3)} – ${e}` : `${s} – ${e}`;
}

/**
 * What "edit all future" does for an occurrence on `originalDate`: if it's the first one, just
 * change the series; otherwise end the old series there and start a new one.
 */
export function splitForFuture(e: CalEvent, originalDate: string): 'update' | 'split' {
  return originalDate <= e.start_date ? 'update' : 'split';
}

/**
 * Dragging the month grid up or down: which way to page (+1 = next month, for a drag up, like
 * the iPhone Calendar; -1 = previous; 0 = not far or fast enough, so it springs back).
 */
export function swipeMonthStep(translationY: number, velocityY: number): -1 | 0 | 1 {
  const far = Math.abs(translationY) > 50;
  const fast = Math.abs(velocityY) > 600 && Math.abs(translationY) > 12;
  if (!far && !fast) return 0;
  const dir = far ? translationY : velocityY;
  return dir < 0 ? 1 : -1;
}

/**
 * The days the agenda list covers: last month to six months ahead, stretched to the month on
 * screen. In Flow mode (`oneOffs` given) it stretches to every one-off event, past and future,
 * so none are left out.
 */
export function agendaRange(today: string, viewMonth: string, oneOffs?: CalEvent[]): { from: string; to: string } {
  let from = addMonths(today, -1);
  let to = monthEnd(addMonths(today, 6));
  const stretch = (day: string) => {
    if (monthStart(day) < from) from = monthStart(day);
    if (monthEnd(day) > to) to = monthEnd(day);
  };
  stretch(viewMonth);
  for (const e of oneOffs ?? []) stretch(e.start_date);
  return { from, to };
}
