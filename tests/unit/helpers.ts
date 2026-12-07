/// <reference types="node" />
import { mock } from 'node:test';
import { setDayRolloverHour } from '../../src/lib/dates';
import type { Completion, Task } from '../../src/lib/types';

/**
 * Freeze the clock at a local time. Tests run in the owner's zone (America/Los_Angeles) and again
 * in two others (`npm run test:zones`), so always give times as local clock times, never UTC.
 * Returns a function that unfreezes it.
 */
export function freezeAt(local: string, rolloverHour = 0) {
  mock.timers.enable({ apis: ['Date'], now: new Date(local) });
  setDayRolloverHour(rolloverHour);
  return () => {
    mock.timers.reset();
    setDayRolloverHour(0);
  };
}

/** A timestamp for a local clock time ("2026-12-02T10:00"), whatever the time zone. */
export function local(clock: string): string {
  return new Date(clock).toISOString();
}

let n = 0;
/** A task with sensible defaults; override any field. */
export function task(title: string, fields: Partial<Task> = {}): Task {
  n += 1;
  return {
    id: fields.id ?? title,
    user_id: 'u',
    title,
    notes: null,
    due_date: null,
    completed_at: null,
    position: n,
    recurrence: null,
    ended_on: null,
    parent_id: null,
    created_at: '2026-11-01T00:00:00Z',
    updated_at: '2026-11-01T00:00:00Z',
    ...fields,
  };
}

/** A tick of a repeating task (or step) on `day`, by default at 10:00 local that day. */
export function tick(taskId: string, day: string, at?: string): Completion {
  return {
    id: `${taskId}@${day}`,
    user_id: 'u',
    task_id: taskId,
    day,
    completed_at: at ?? new Date(`${day}T10:00:00`).toISOString(),
  };
}
