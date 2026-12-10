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
  /**
   * The last day it's on, for an event that lasts several days (a trip); null = the day it
   * starts. A timed one ends at end_time on this day. Repeating ones keep this length each time.
   */
  end_date?: string | null;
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
  Pick<CalEvent, 'title' | 'notes' | 'location' | 'place_id' | 'start_date' | 'end_date' | 'start_time' | 'end_time' | 'recurrence' | 'ended_on'>
>;

/** One occurrence of a repeating event, cancelled or changed (see migration 0009). */
export type EventException = {
  id: string;
  user_id: string;
  event_id: string;
  original_date: string;
  cancelled: boolean;
  date: string | null;
  /** Last day of the changed occurrence; null = the same as `date`. */
  end_date?: string | null;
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
  /** The day it starts. */
  date: string;
  /** The day it ends (the same as `date` for a one-day event). */
  end_date: string;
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

/** `day` moved by `n` days. */
export function shiftDay(day: string, n: number): string {
  return toDayString(addDays(fromDayString(day), n));
}

/** Whole days from `a` to `b` (0 = the same day), unaffected by daylight-saving changes. */
export function daysBetween(a: string, b: string): number {
  const utc = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((utc(b) - utc(a)) / 86_400_000);
}

/** How many days after its first day an event (each occurrence of it) ends; 0 = a one-day event. */
export function spanOf(e: Pick<CalEvent, 'start_date' | 'end_date'>): number {
  return e.end_date && e.end_date > e.start_date ? daysBetween(e.start_date, e.end_date) : 0;
}

/**
 * The longest a repeating event may last (days after its first day) without running into the
 * next time it repeats: daily 0 (one day), weekly 6, every 2 weeks 13, monthly 27.
 */
export function maxSpan(recurrence: EventRecurrence | null): number {
  if (!recurrence) return Infinity;
  if (recurrence.kind === 'daily') return 0;
  if (recurrence.kind === 'weekly') return 7 * recurrence.every - 1;
  return 27;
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

/**
 * Every occurrence on any day within [from, to] (a trip that started before `from` and is
 * still going counts), sorted by the day it starts, then time.
 */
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
    const span = spanOf(e);
    const base = (originalDate: string): Occurrence => ({
      key: `${e.id}:${originalDate}`,
      event: e,
      originalDate,
      repeating: Boolean(e.recurrence),
      changed: false,
      title: e.title,
      date: originalDate,
      end_date: span ? shiftDay(originalDate, span) : originalDate,
      start_time: hhmm(e.start_time),
      end_time: hhmm(e.end_time),
      location: e.location,
      place_id: e.place_id ?? null,
      notes: e.notes,
    });
    // The series' own days, skipping any that have an exception. Look back far enough to
    // catch one that started earlier and is still going on `from`.
    const reach = shiftDay(from, -span);
    const first = e.start_date > reach ? e.start_date : reach;
    if (e.recurrence) {
      eachDay(first, to, (day) => {
        if (!own?.has(day) && isScheduledOn(e, day)) out.push(base(day));
      });
    } else if (e.start_date >= reach && e.start_date <= to && !own?.has(e.start_date)) {
      out.push(base(e.start_date));
    }
    // Changed occurrences land on their new day, wherever they were originally.
    for (const x of own?.values() ?? []) {
      const xEnd = x.date && x.end_date && x.end_date > x.date ? x.end_date : x.date;
      if (x.cancelled || !x.date || !xEnd || xEnd < from || x.date > to) continue;
      if (!isScheduledOn(e, x.original_date)) continue; // orphaned (series edited or ended)
      out.push({
        ...base(x.original_date),
        changed: true,
        title: x.title ?? e.title,
        date: x.date,
        end_date: xEnd,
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

/** Every day an occurrence is on, first to last. */
export function daysOf(o: Pick<Occurrence, 'date' | 'end_date'>): string[] {
  const out: string[] = [];
  eachDay(o.date, o.end_date > o.date ? o.end_date : o.date, (d) => out.push(d));
  return out;
}

/**
 * When an occurrence starts on `day`, for sorting a day's list: '' (top, with all-day ones)
 * when it's all day or carried on from an earlier day.
 */
function startOnDay(o: Occurrence, day: string): string {
  return o.start_time && day === o.date ? hhmm(o.start_time)! : '';
}

/**
 * Occurrences grouped by day: one that lasts several days is listed on each of them (kept
 * within [from, to] when given). Each day: all-day and carried-over first, then by time.
 */
export function byDay(occurrences: Occurrence[], from?: string, to?: string): Map<string, Occurrence[]> {
  const map = new Map<string, Occurrence[]>();
  for (const o of occurrences) {
    for (const day of daysOf(o)) {
      if ((from && day < from) || (to && day > to)) continue;
      if (!map.has(day)) map.set(day, []);
      map.get(day)!.push(o);
    }
  }
  for (const [day, list] of map) {
    list.sort((a, b) => {
      const at = startOnDay(a, day);
      const bt = startOnDay(b, day);
      if (at !== bt) return at < bt ? -1 : 1;
      if (a.date !== b.date) return a.date < b.date ? -1 : 1; // the longer-running one first
      return a.title.localeCompare(b.title);
    });
  }
  return map;
}

/** Which day of a several-day occurrence `day` is: { day: 2, of: 9 }; null for a one-day one. */
export function dayOfSpan(o: Pick<Occurrence, 'date' | 'end_date'>, day: string): { day: number; of: number } | null {
  if (o.end_date <= o.date) return null;
  return { day: daysBetween(o.date, day) + 1, of: daysBetween(o.date, o.end_date) + 1 };
}

/**
 * The time to show for an occurrence on one of its days: as usual for a one-day event; for a
 * several-day one, "All day" (all-day, or a day in the middle), the start time on the first
 * day and "Until 6:00 AM" on the last.
 */
export function timeOnDay(o: Pick<Occurrence, 'date' | 'end_date' | 'start_time' | 'end_time'>, day: string): string {
  if (o.end_date <= o.date) return formatTimeRange(o.start_time, o.end_time);
  if (!o.start_time) return 'All day';
  if (day === o.date) return formatTime(hhmm(o.start_time)!);
  if (day === o.end_date && o.end_time) return `Until ${formatTime(hhmm(o.end_time)!)}`;
  return 'All day';
}

/**
 * Events lasting several days (trips) that cover any of the days from `from` to `to`, for the
 * "During Mexico, Dec 7 – 15" note on the event screen. Leaves out the event being edited.
 */
export function tripsDuring(
  events: CalEvent[],
  exceptions: EventException[],
  from: string,
  to: string,
  editingId?: string,
): Occurrence[] {
  return occurrencesBetween(
    events.filter((e) => e.id !== editingId),
    exceptions,
    from,
    to < from ? from : to,
  ).filter((o) => o.end_date > o.date);
}

/**
 * One day's events, for the day outlook on the Tasks tab: a trip shows on each of its days,
 * all-day and carried-over first, then by time (same order as the Calendar's list).
 */
export function eventsOnDay(events: CalEvent[], exceptions: EventException[], day: string): Occurrence[] {
  return byDay(occurrencesBetween(events, exceptions, day, day), day, day).get(day) ?? [];
}

/** "Dec 7 – 15", "Dec 28 – Jan 3"; with years when it isn't all this year ("Dec 28, 2026 – Jan 3, 2027"). */
export function formatDayRange(from: string, to: string): string {
  const a = fromDayString(from);
  const b = fromDayString(to);
  const md = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const thisYear = new Date().getFullYear();
  if (a.getFullYear() !== thisYear || b.getFullYear() !== thisYear) {
    return `${md(a)}, ${a.getFullYear()} – ${md(b)}, ${b.getFullYear()}`;
  }
  if (a.getMonth() === b.getMonth()) return `${md(a)} – ${b.getDate()}`;
  return `${md(a)} – ${md(b)}`;
}

/**
 * For the month grid: on each day inside a several-day event, whether the band joins the day
 * before and the day after, so a trip reads as one stretch.
 */
export function spanBands(occurrences: Occurrence[]): Map<string, { prev: boolean; next: boolean }> {
  const map = new Map<string, { prev: boolean; next: boolean }>();
  for (const o of occurrences) {
    if (o.end_date <= o.date) continue;
    for (const day of daysOf(o)) {
      const cur = map.get(day) ?? { prev: false, next: false };
      map.set(day, { prev: cur.prev || day > o.date, next: cur.next || day < o.end_date });
    }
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
  for (const e of oneOffs ?? []) {
    stretch(e.start_date);
    if (e.end_date) stretch(e.end_date);
  }
  return { from, to };
}
