/**
 * What the home screen shows for one day. Kept free of React so it can be tested directly.
 */
import { dayOf, formatDay, today } from './dates';
import { occurrenceOnOrBefore, weekStart, type Recurrence } from './recurrence';
import { positionOf, type Completion, type Task } from './types';

/** One row on the day's list. */
export type Entry = {
  /** Task id (rows are keyed and reordered by it). */
  id: string;
  task: Task;
  done: boolean;
  /** Date the row belongs to, for ordering; rows only reorder among the same group. */
  group: string | null;
  /** When it was ticked off (done rows), for ordering the Done list. */
  doneAt: string | null;
  /** Small line under the title, e.g. "Yesterday", "2 of 5 this week". */
  meta: string | null;
  metaTone: 'muted' | 'overdue';
  /** Subtasks (in order) and whether each is done for this day; empty for plain tasks. */
  subtasks: { task: Task; done: boolean }[];
};

export type Section = {
  key: string;
  title: string;
  data: Entry[];
  /** Open tasks can be pressed-and-held to reorder; the Done list is ordered by time. */
  reorderable: boolean;
  /** Message when empty (sections without one are hidden when empty). */
  empty?: string;
};

const NOTE = '📝';
const REPEAT = '↻';

function shortRepeat(r: Recurrence): string {
  if (r.kind === 'daily') return 'Daily';
  if (r.kind === 'weekly') return r.every === 1 ? 'Weekly' : `Every ${r.every} weeks`;
  if (r.kind === 'monthly') return 'Monthly';
  return `${r.times}× a week`;
}

const join = (parts: (string | null | false)[]) => parts.filter(Boolean).join('  ·  ') || null;

/** Completions grouped by task, for quick lookups. */
function byTask(completions: Completion[]): Map<string, Completion[]> {
  const map = new Map<string, Completion[]>();
  for (const c of completions) {
    const list = map.get(c.task_id);
    if (list) list.push(c);
    else map.set(c.task_id, [c]);
  }
  return map;
}

/**
 * How a repeating task looks on `day`: done that day, open (with the date it belongs to),
 * or not shown at all.
 */
function recurringEntry(task: Task, r: Recurrence, ticks: Completion[], day: string, isFuture: boolean): Entry | null {
  const start = task.due_date ?? '0000-01-01';
  const tickToday = ticks.find((c) => c.day === day);
  const note = task.notes ? NOTE : null;

  if (r.kind === 'per_week') {
    if (day < start && !tickToday) return null;
    const from = weekStart(day);
    const doneThisWeek = ticks.filter((c) => c.day >= from && c.day <= day).length;
    const progress = `${REPEAT} ${doneThisWeek} of ${r.times} this week`;
    if (tickToday) {
      return { id: task.id, task, done: true, group: day, doneAt: tickToday.completed_at, meta: progress, metaTone: 'muted', subtasks: [] };
    }
    if (doneThisWeek >= r.times) return null; // goal met for the week
    return { id: task.id, task, done: false, group: day, doneAt: null, meta: join([progress, note]), metaTone: 'muted', subtasks: [] };
  }

  if (tickToday) {
    return { id: task.id, task, done: true, group: day, doneAt: tickToday.completed_at, meta: null, metaTone: 'muted', subtasks: [] };
  }
  const occ = occurrenceOnOrBefore(r, start, day);
  if (!occ) return null;
  if (isFuture && occ !== day) return null; // later days only show what's scheduled on them
  // Already done for this occurrence (ticked on a day between it and now)?
  if (ticks.some((c) => c.day >= occ && c.day <= day)) return null;
  const late = occ < day;
  return {
    id: task.id,
    task,
    done: false,
    group: occ,
    doneAt: null,
    meta: join([late ? formatDay(occ) : null, `${REPEAT} ${shortRepeat(r)}`, note]),
    metaTone: late ? 'overdue' : 'muted',
    subtasks: [],
  };
}

function oneOffEntry(task: Task, day: string, isToday: boolean, isFuture: boolean): Entry | null {
  if (task.completed_at) {
    if (dayOf(task.completed_at) !== day) return null;
    return { id: task.id, task, done: true, group: task.due_date, doneAt: task.completed_at, meta: null, metaTone: 'muted', subtasks: [] };
  }
  const due = task.due_date;
  const note = task.notes ? NOTE : null;
  if (due === null) {
    // Someday tasks only appear on today's page.
    return isToday ? { id: task.id, task, done: false, group: null, doneAt: null, meta: note, metaTone: 'muted', subtasks: [] } : null;
  }
  if (isFuture ? due !== day : due > day) return null;
  return {
    id: task.id,
    task,
    done: false,
    group: due,
    doneAt: null,
    meta: join([due !== day ? formatDay(due) : null, note]),
    metaTone: due < day ? 'overdue' : 'muted',
    subtasks: [],
  };
}

const byGroupThenPosition = (a: Entry, b: Entry) =>
  (a.group ?? '9999').localeCompare(b.group ?? '9999') || positionOf(a.task) - positionOf(b.task);

/**
 * Sections for one day (never several days at once):
 * - today: that day's tasks (late ones roll forward, marked orange), Someday, Done
 * - Flow mode: only today's unfinished tasks
 * - an earlier day: what was still open then, and what got done that day
 * - a later day: what's planned for it
 */
export function buildDay(tasks: Task[], completions: Completion[], day: string, flow: boolean): Section[] {
  const t = today();
  const isToday = flow || day === t;
  const isFuture = !flow && day > t;
  const ticks = byTask(completions);

  // Subtasks live inside their parent's row, never on their own.
  const children = new Map<string, Task[]>();
  for (const task of tasks) {
    if (!task.parent_id) continue;
    const list = children.get(task.parent_id);
    if (list) list.push(task);
    else children.set(task.parent_id, [task]);
  }

  const entries: Entry[] = [];
  for (const task of tasks) {
    if (task.parent_id) continue;
    const entry = task.recurrence
      ? recurringEntry(task, task.recurrence, ticks.get(task.id) ?? [], day, isFuture)
      : oneOffEntry(task, day, isToday, isFuture);
    if (!entry) continue;
    // Stopped repeating: gone from that day on, except ticks already made (they're history).
    if (task.recurrence && task.ended_on && day >= task.ended_on && !entry.done) continue;
    const subs = (children.get(task.id) ?? []).sort((a, b) => positionOf(a) - positionOf(b));
    entry.subtasks = subs.map((sub) => ({
      task: sub,
      // Under a repeating parent, subtasks reset each day; otherwise they stay ticked.
      done: task.recurrence ? (ticks.get(sub.id) ?? []).some((c) => c.day === day) : Boolean(sub.completed_at),
    }));
    entries.push(entry);
  }

  const open = entries.filter((e) => !e.done);
  const main = open.filter((e) => e.group !== null).sort(byGroupThenPosition);
  const someday = open.filter((e) => e.group === null).sort(byGroupThenPosition);
  const done = entries
    .filter((e) => e.done)
    .sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? '')); // newest first

  const mainSection: Section = {
    key: 'day',
    title: '',
    data: main,
    reorderable: true,
    empty: flow
      ? 'All done for today. 🌿'
      : isToday
        ? undefined // the screen picks a message based on what's done
        : isFuture
          ? 'Nothing planned for this day yet.'
          : 'Nothing was left open on this day.',
  };
  if (flow) return [mainSection];

  const sections: Section[] = [mainSection];
  if (isToday) sections.push({ key: 'someday', title: 'Someday', data: someday, reorderable: true });
  sections.push({ key: 'done', title: 'Done', data: done, reorderable: false });
  return sections.filter((s) => s.data.length > 0 || s.key === 'day');
}

