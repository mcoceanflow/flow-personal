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
  /** Set on subtasks: the task this belongs to (see migration 0006). */
  parent_id?: string | null;
  created_at: string;
  updated_at: string;
};

export type TaskPatch = Partial<
  Pick<Task, 'title' | 'notes' | 'due_date' | 'completed_at' | 'position' | 'recurrence'>
>;

/** One tick of a repeating task, counted toward `day`. */
export type Completion = {
  id: string;
  user_id: string;
  task_id: string;
  day: string;
  completed_at: string;
};

/** A task's place in manual order. Falls back to creation time (same scale as the DB default). */
export function positionOf(task: Task): number {
  return task.position ?? Date.parse(task.created_at) / 1000;
}
