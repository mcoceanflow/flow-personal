import type { Recurrence } from './recurrence';

export type Task = {
  id: string;
  user_id: string;
  title: string;
  notes: string | null;
  /** Calendar day as YYYY-MM-DD, or null for "someday". */
  due_date: string | null;
  completed_at: string | null;
  /**
   * Manual sort order, lowest first (see migration 0003). May be missing if that
   * migration hasn't been run yet; use `positionOf()` rather than reading it directly.
   */
  position?: number | null;
  /** How the task repeats; null/missing = a one-off task. See lib/recurrence.ts. */
  recurrence?: Recurrence | null;
  /** For repeating tasks: the day it stopped repeating (hidden from then on, history kept). */
  ended_on?: string | null;
  /** Set on subtasks: the task this belongs to (see migration 0006). */
  parent_id?: string | null;
  created_at: string;
  updated_at: string;
};

export type TaskPatch = Partial<
  Pick<Task, 'title' | 'notes' | 'due_date' | 'completed_at' | 'position' | 'recurrence' | 'ended_on'>
>;

/** One tick of a repeating task, counted toward `day`. */
export type Completion = {
  id: string;
  user_id: string;
  task_id: string;
  day: string;
  completed_at: string;
};

/**
 * New position for the task moved from index `from` to `to` in `tasks` (one list, already in
 * order): halfway between its new neighbours. Null if there's nothing to place it against.
 */
export function positionAfterMove(
  tasks: Task[],
  from: number,
  to: number,
  /** Optional: only neighbours in the same group (date) count; others are ignored. */
  groups?: (string | null)[],
): number | null {
  const order = tasks.map((_, i) => i).filter((i) => i !== from);
  order.splice(to, 0, from);
  const neighbour = (k: number) => {
    const i = order[k];
    if (i === undefined) return undefined;
    if (groups && groups[i] !== groups[from]) return undefined;
    return tasks[i];
  };
  const before = neighbour(to - 1);
  const after = neighbour(to + 1);
  if (before && after) return (positionOf(before) + positionOf(after)) / 2;
  if (before) return positionOf(before) + 1;
  if (after) return positionOf(after) - 1;
  return null;
}

/** A task's place in manual order. Falls back to creation time (same scale as the DB default). */
export function positionOf(task: Task): number {
  return task.position ?? Date.parse(task.created_at) / 1000;
}
